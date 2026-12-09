// Tests the actual repository SQL on an isolated MariaDB WASM instance, not Spring/JDBC.
// MARIADB_WASM_MODULE must point to an installed @adrianfalleiro/mariadb-wasm entry point.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
const modulePath = process.env.MARIADB_WASM_MODULE
if (!modulePath) throw new Error('Set MARIADB_WASM_MODULE to the mariadb-wasm module entry')
const { createServer } = await import(pathToFileURL(modulePath).href)
const src = readFileSync('src/main/java/com/example/server_ai_worker/repository/jpa/AiTaskRepository.java', 'utf8')
function query(method, overrides = {}) {
  const m = [...src.matchAll(/@Query\(nativeQuery = true, value = """([\s\S]*?)"""\)\s*(?:int|List<String>)\s+(\w+)\(/g)].find(x => x[2] === method)
  assert.ok(m, method)
  const params = { id: "'job'", claim: "'A'", sec: '10', max: '5', code: "'ERR'", msg: "'err'", result: "'{}'", raw: 'NULL', model: 'NULL', modelDigest: 'NULL', runtimeVersion: 'NULL', promptVersion: "'v1'", params: "'{}'", usage: 'NULL', ms: '1', valid: 'NULL', ...overrides }
  return m[1].trim().replace(/:([a-zA-Z][a-zA-Z0-9]*)/g, (_, name) => { assert.ok(Object.hasOwn(params, name), name); return params[name] })
}
const db = await createServer()
try {
  const c = await db.connect()
  try {
    const q = async sql => (await c.query(sql))[0]
    await q('CREATE DATABASE fencing_test'); await q('USE fencing_test')
    await q(`CREATE TABLE ntt_ai_tasks (task_id CHAR(36) PRIMARY KEY, status VARCHAR(20), attempt_count INT, started_at DATETIME(6), finished_at DATETIME(6), error_code VARCHAR(50), error_message VARCHAR(500), result_json LONGTEXT, raw_response LONGTEXT, is_json_valid BIT, model_name VARCHAR(100), model_digest CHAR(64), runtime_version VARCHAR(30), prompt_version VARCHAR(30), params_json LONGTEXT, usage_json LONGTEXT, inference_ms INT) ENGINE=InnoDB`)
    const migration = readFileSync('../be-web-qbank/src/main/resources/db/migration/V11__ai_claim_fencing.sql', 'utf8').replace(/^\s*--.*$/gm, '').trim()
    await q(migration)
    await q('CREATE TABLE ntt_ai_suggestions (task_id CHAR(36), seq_no INT, PRIMARY KEY(task_id,seq_no)) ENGINE=InnoDB')
    await q("INSERT INTO ntt_ai_tasks(task_id,status,attempt_count) VALUES ('job','pending',1)")
    const changed = async (method, params = {}) => { await q(query(method, params)); return Number((await q('SELECT ROW_COUNT() AS n'))[0].n) }
    const state = async () => (await q("SELECT status,claim_token,attempt_count FROM ntt_ai_tasks WHERE task_id='job'"))[0]
    assert.equal(await changed('claim'), 1)
    await q("UPDATE ntt_ai_tasks SET started_at=UTC_TIMESTAMP(6)-INTERVAL 11 SECOND WHERE task_id='job'")
    assert.equal(await changed('requeueExpired'), 1)
    assert.equal(await changed('claim', {claim:"'B'"}), 1)
    for (const method of ['markSucceeded','markFailed','requeue','requeueWithoutAttempt','requeueOnShutdown','retryInPlace']) {
      assert.equal(await changed(method), 0, `stale A must not ${method} on B`)
    }
    assert.equal((await state()).claim_token, 'B')
    // Sweeper selected an old row, but retry refreshed the deadline before its UPDATE.
    await q("UPDATE ntt_ai_tasks SET started_at=UTC_TIMESTAMP(6)-INTERVAL 11 SECOND WHERE task_id='job'")
    assert.equal(await changed('retryInPlace', {claim:"'B'"}), 1)
    assert.equal(await changed('requeueExpired'), 0)
    assert.equal(await changed('failExpired'), 0)
    // Model the service transaction: a suggestion constraint failure rolls success back.
    await q("INSERT INTO ntt_ai_suggestions VALUES ('job',1)")
    await q('START TRANSACTION')
    assert.equal(await changed('markSucceeded', {claim:"'B'"}), 1)
    await assert.rejects(q("INSERT INTO ntt_ai_suggestions VALUES ('job',1)"))
    await q('ROLLBACK')
    assert.equal((await state()).status, 'running')
    assert.equal((await state()).claim_token, 'B')
    await q("DELETE FROM ntt_ai_suggestions WHERE task_id='job'")
    await q('START TRANSACTION')
    assert.equal(await changed('markSucceeded', {claim:"'B'"}), 1)
    await q("INSERT INTO ntt_ai_suggestions VALUES ('job',1)")
    await q('COMMIT')
    assert.equal((await state()).status, 'succeeded')
    assert.equal(await changed('markFailed', {claim:"'B'"}), 0)
    // Exhausted expired attempt becomes failed, but not if its timestamp is fresh.
    await q("INSERT INTO ntt_ai_tasks(task_id,status,claim_token,attempt_count,started_at) VALUES ('exhausted','running','C',5,UTC_TIMESTAMP(6))")
    assert.equal(await changed('failExpired', {id:"'exhausted'"}), 0)
    await q("UPDATE ntt_ai_tasks SET started_at=UTC_TIMESTAMP(6)-INTERVAL 11 SECOND WHERE task_id='exhausted'")
    assert.equal(await changed('failExpired', {id:"'exhausted'"}), 1)
    assert.equal((await q("SELECT status FROM ntt_ai_tasks WHERE task_id='exhausted'"))[0].status, 'failed')
    console.log('MariaDB WASM: claim fencing, stale sweep predicates, transaction rollback and success passed (not Spring/JDBC)')
  } finally { await c.close() }
} finally { await db.close() }
