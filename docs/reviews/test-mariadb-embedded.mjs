import { createServer } from '@adrianfalleiro/mariadb-wasm';
import { readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import assert from 'node:assert/strict';
if (!process.argv[2]) throw new Error('Usage: node check.mjs /path/to/be-web-admin/sql');
const root = resolve(process.argv[2]) + sep;

const s = await createServer();
try {
 const c=await s.connect();
 try {
  const q=async(sql,p=[]) => (await (p.length ? c.execute(sql,p) : c.query(sql)))[0];
  const fail=async(label,sql,p=[])=>{try{await q(sql,p);throw Error(label+' unexpectedly accepted')}catch(e){if(e.message.includes('unexpectedly accepted'))throw e;console.log('PASS rejects',label,':',e.message.split('\n')[0])}};
  const script=async(name)=>{const txt=readFileSync(root+name,'utf8').replace(/^\s*--.*$/gm,'');for(const sql of txt.split(';').map(x=>x.trim()).filter(Boolean))await q(sql)};
  console.log('Engine',await q('SELECT VERSION() AS version'));
  await q('CREATE DATABASE isolated_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');await q('USE isolated_test');
  await q('CREATE TABLE ntt_admins (admin_id BIGINT NOT NULL PRIMARY KEY) ENGINE=InnoDB');
  await q('CREATE TABLE ntt_totp_credentials (credential_id BIGINT NOT NULL PRIMARY KEY) ENGINE=InnoDB');
  await script('2026-11-18-chat-tables.sql');await script('2026-11-18-chat-tables.sql');console.log('PASS chat migration twice');
  await script('2026-11-23-totp-enrollment-fences.sql');await script('2026-11-23-totp-confirm-receipts.sql');await script('2026-11-23-totp-recovery-code-sets.sql');await script('2026-11-23-totp-recovery-code-sets.sql'); console.log('PASS proposed TOTP migration create, recovery repeated');
  await q('INSERT INTO ntt_admins VALUES (1),(2)');await q('INSERT INTO ntt_totp_credentials VALUES (101)');
  await q("INSERT INTO ntt_chat_conversations (id,type,direct_key,created_at) VALUES (1,'DIRECT','1_2',NOW(6))");
  await fail('unique direct key',"INSERT INTO ntt_chat_conversations (id,type,direct_key,created_at) VALUES (2,'DIRECT','1_2',NOW(6))");
  await fail('invalid type',"INSERT INTO ntt_chat_conversations (id,type,created_at) VALUES (3,'INVALID',NOW(6))");
  await fail('missing owner FK',"INSERT INTO ntt_chat_conversations (id,type,owner_id,created_at) VALUES (3,'GROUP',999,NOW(6))");
  await q("INSERT INTO ntt_chat_members (conversation_id,admin_id,joined_at) VALUES (1,1,NOW(6)),(1,2,NOW(6))");
  await fail('missing member FK',"INSERT INTO ntt_chat_members (conversation_id,admin_id,joined_at) VALUES (1,999,NOW(6))");
  const id='12345678-1234-4234-8234-123456789abc', text='Xin chào Việt Nam 👋🌏';
  await q('INSERT INTO ntt_chat_messages (conversation_id,sender_id,client_msg_id,content,created_at) VALUES (1,1,?,?,NOW(6))',[id,text]);
  assert.equal((await q('SELECT content FROM ntt_chat_messages'))[0].content,text);console.log('PASS UTF-8 Vietnamese and emoji');
  await fail('duplicate client message',"INSERT INTO ntt_chat_messages (conversation_id,sender_id,client_msg_id,content,created_at) VALUES (1,1,?,'duplicate',NOW(6))",[id]);
  await fail('delete parent with children', 'DELETE FROM ntt_chat_conversations WHERE id=1');
  await q('START TRANSACTION'); await q("INSERT INTO ntt_chat_messages (conversation_id,sender_id,client_msg_id,content,created_at) VALUES (1,2,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','rollback',NOW(6))");await q('ROLLBACK');assert.equal(Number((await q('SELECT COUNT(*) AS n FROM ntt_chat_messages'))[0].n),1);console.log('PASS transaction rollback');
  await q('DELETE FROM ntt_chat_messages WHERE conversation_id=1 AND sender_id=1 AND client_msg_id=?',[id]);await q("INSERT INTO ntt_chat_messages (conversation_id,sender_id,client_msg_id,content,created_at) VALUES (1,1,?,'replay',NOW(6))",[id]); console.log('OBSERVED same client_msg_id accepted after hard delete (SQL level)');
  const gen='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  await q("INSERT INTO ntt_totp_enrollment_fences VALUES (1,?,'ACTIVATED',101,NOW(6))",[gen]);await fail('duplicate enrollment fence','INSERT INTO ntt_totp_enrollment_fences VALUES (1,?,\'ACTIVATED\',101,NOW(6))',[gen]);
  await q("INSERT INTO ntt_totp_confirm_receipts VALUES (1,101,?,UNHEX(REPEAT('11',32)),UNHEX(REPEAT('22',32)),NOW(6),NOW(6))",[gen]);
  await q("INSERT INTO ntt_totp_recovery_sets VALUES (?,1,101,'ACTIVE',NOW(6),NOW(6))",[gen]);await q("INSERT INTO ntt_totp_recovery_codes VALUES (?,UNHEX(REPEAT('33',32)),NULL)",[gen]);
  await q('DELETE FROM ntt_totp_credentials WHERE credential_id=101');
  assert.equal(Number((await q('SELECT COUNT(*) AS n FROM ntt_totp_confirm_receipts'))[0].n),0);assert.equal(Number((await q('SELECT COUNT(*) AS n FROM ntt_totp_recovery_sets'))[0].n),0);assert.equal(Number((await q('SELECT COUNT(*) AS n FROM ntt_totp_recovery_codes'))[0].n),0);console.log('PASS TOTP receipt and recovery cascade');
 } finally {await c.close()}
} finally {await s.close()}
