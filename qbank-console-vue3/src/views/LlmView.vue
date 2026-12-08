<script setup>
import { reactive, ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { S, log, toast, sessionStamp, sessionCurrent } from '../store.js'
import { t } from '../i18n/index.js'
import { DEMO_MODE } from '../config.js'
import { qbankApi, apiErrorMessage } from '../api/qbankApi.js'

const slotName = i => `colab-${i + 1}`

/* ---- chuẩn hóa / kiểm tra URL ---- */
const norm = u => (u || '').trim().replace(/\/(api\/chat|health)\/?$/i, '').replace(/\/+$/, '')
function issue(u) {
  if (!u) return null
  let p; try { p = new URL(u) } catch { return ['er', t('llmState.invalidUrl')] }
  if (p.protocol !== 'https:') return ['er', t('llmState.httpsRequired')]
  if (!p.hostname.endsWith('.trycloudflare.com')) return ['wa', t('llmState.domainWarning')]
  return null
}
const hasCred = c => Boolean((c.tok && c.tok.trim()) || (!DEMO_MODE && c.hasToken))
const dirty = c => c.url !== c.sv.url || (DEMO_MODE ? c.tok !== c.sv.tok : c.tok.trim().length > 0) || c.en !== c.sv.en
const bad = c => { const x = issue(norm(c.url)); return !c.url || !!(x && x[0] === 'er') }
const isCanceled = err => err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError' || err?.name === 'AbortError'

/* ---- trạng thái hiển thị của từng ô (đèn LED, ghi chú, nút) ---- */
function calc(c) {
  const has = Boolean(c.url || c.tok || (!DEMO_MODE && c.hasToken))
  const d = dirty(c)
  const is = issue(norm(c.url))
  let led, tx
  if (c.busy) { led = 'checking'; tx = t('llmState.checking') }
  else if (!has) { led = 'empty'; tx = t('llmState.empty') }
  else if (c.ok === false) { led = 'fail'; tx = t('llmState.connectionError') }
  else if (d) { led = c.ok ? 'ok' : 'draft'; tx = c.ok ? t('llmState.readyUnsaved') : t('llmState.unsaved') }
  else { led = c.en ? 'ok' : 'off'; tx = c.en ? t('llmState.ready') : t('llmState.off') }

  let n
  if (c.note) n = [c.nk, t(c.note, { seconds: c.latency })]
  else if (c.noteText) n = [c.nk, c.noteText]
  else if (is) n = is
  else if (c.tok && c.tok.trim().length < 20) n = ['wa', t('llmState.tokenShort')]
  else if (d && S.api.on) n = ['', t('llmState.notSaved')]
  else if (!DEMO_MODE && c.hasToken && !c.tok) n = ['', t('llmState.tokenSavedHint')]
  else n = ['', '']

  const off = !S.api.on || c.busy
  const savedOnServer = !DEMO_MODE && Boolean(c.sv.url || c.hasToken)
  return {
    led,
    tx,
    n,
    tps: led === 'ok' && !d && c.tps ? c.tps + ' tok/s' : '',
    chk: off || bad(c) || !c.tok.trim(),
    sav: off || !d || bad(c) || !hasCred(c),
    clr: c.busy || !has || (savedOnServer && !S.api.on),
  }
}
const slots = computed(() => S.lm.map(calc))
const sum = computed(() => {
  const f = S.lm.filter(c => c.url && hasCred(c) && !bad(c)).length
  const b = S.lm.filter(c => c.url && hasCred(c) && bad(c)).length
  const d = S.lm.filter(c => dirty(c) && !bad(c) && hasCred(c)).length
  return {
    text: (S.api.on ? t('llmState.summaryUnsaved', { valid: f, unsaved: d }) : t('llmState.summary', { valid: f })) + (b ? t('llmState.summaryInvalid', { n: b }) : ''),
    allOff: !S.api.on || !d,
    envOff: !S.lm.some(c => c.url && c.tok && c.tok.trim() && !bad(c)),
    free: t('llmState.freeSlots', { free: S.lm.filter(c => !(c.url || c.tok || (!DEMO_MODE && c.hasToken))).length, total: S.lm.length }),
  }
})
const st = computed(() => (S.api.busy ? ['wa', t('llmState.connecting')] : S.api.on ? ['ok', t('llmState.connected')] : ['n', t('llmState.disconnected')]))

/* ---- đồng bộ slot từ NodeView của be-server-ai (không bao giờ có token) ---- */
const show = reactive({}), flash = ref([]), paste = ref(''), tg = ref('free'), workerError = ref('')
let loadController = null

function applyNodeView(i, view) {
  const c = S.lm[i]
  const url = view?.url || ''
  const en = Boolean(view?.enabled)
  const hasToken = Boolean(view?.hasToken)
  const tps = typeof view?.tokensPerSec === 'number' && view.tokensPerSec > 0 ? +view.tokensPerSec.toFixed(1) : 0
  const status = String(view?.status || '')
  const failed = status === 'COOLDOWN' || status === 'ERROR' || status === 'UNHEALTHY'
  Object.assign(c, {
    url,
    tok: '',
    hasToken,
    en,
    tps,
    status,
    busy: false,
    ok: failed ? false : null,
    note: '',
    noteText: view?.lastError ? String(view.lastError) : '',
    nk: view?.lastError ? 'er' : '',
    sv: { url, tok: '', en },
  })
  show['tk' + i] = false
}

async function loadNodes(quiet = false) {
  if (DEMO_MODE) return
  loadController?.abort()
  const controller = new AbortController()
  loadController = controller
  const stamp = sessionStamp()
  S.api.busy = true
  workerError.value = ''
  try {
    const list = await qbankApi.aiNodes({ signal: controller.signal })
    if (!sessionCurrent(stamp)) return
    const byName = new Map(Array.isArray(list) ? list.map(n => [n?.name, n]) : [])
    for (let i = 0; i < S.lm.length; i++) {
      applyNodeView(i, byName.get(slotName(i)) || null)
    }
    S.api.on = true
    if (!quiet) {
      log(t('llmState.logConnected'), 'ok')
      toast(t('llmState.serverConnected'), 'ok')
    }
  } catch (err) {
    if (isCanceled(err) || !sessionCurrent(stamp)) return
    S.api.on = false
    const msg = apiErrorMessage(err)
    workerError.value = msg
    if (!quiet) toast(msg, 'er')
  } finally {
    if (loadController === controller) loadController = null
    if (sessionCurrent(stamp)) S.api.busy = false
  }
}

onMounted(() => {
  if (!DEMO_MODE) void loadNodes(true)
})
onBeforeUnmount(() => {
  loadController?.abort()
  loadController = null
})

/* ---- thao tác (real: proxy ROLE_ADMIN qua be-web-qbank -> be-server-ai; demo: giả lập) ---- */
function set(i, f, v) {
  const c = S.lm[i]
  c[f] = v
  c.ok = null
  c.note = ''
  c.noteText = ''
  c.nk = ''
}

async function check(i) {
  const stamp = sessionStamp()
  const c = S.lm[i]
  if (DEMO_MODE) {
    c.busy = true; c.note = ''; c.noteText = ''
    setTimeout(() => {
      if (!sessionCurrent(stamp)) return
      c.busy = false; const up = S.colab; c.ok = up; c.nk = up ? 'ok' : 'er'
      c.latency = (.3 + Math.random() * .6).toFixed(1)
      c.note = up ? 'llmState.nodeHealthy' : 'llmState.nodeTimeout'
      if (up && !c.tps) c.tps = +(14 + Math.random() * 6).toFixed(1)
      log(t(up ? 'llmState.logCheckOk' : 'llmState.logCheckFailed', { n: i + 1 }), up ? 'ok' : 'er')
    }, 700 + Math.random() * 600)
    return
  }
  if (!S.api.on || bad(c) || !c.tok.trim()) return
  c.busy = true; c.note = ''; c.noteText = ''; c.nk = ''
  try {
    const res = await qbankApi.checkAiNode({ url: norm(c.url), token: c.tok.trim() })
    if (!sessionCurrent(stamp)) return
    const ms = typeof res?.latencyMs === 'number' ? res.latencyMs : 0
    c.latency = (ms / 1000).toFixed(1)
    if (res?.reachable && res?.authorized && res?.modelPresent !== false) {
      c.ok = true; c.nk = 'ok'; c.note = 'llmState.nodeHealthy'
      log(t('llmState.logCheckOk', { n: i + 1 }), 'ok')
    } else if (res?.reachable && !res?.authorized) {
      c.ok = false; c.nk = 'er'; c.note = 'llmState.nodeUnauthorized'
      log(t('llmState.logCheckFailed', { n: i + 1 }), 'er')
    } else if (res?.reachable && res?.modelPresent === false) {
      c.ok = false; c.nk = 'wa'; c.note = 'llmState.nodeModelMissing'
      log(t('llmState.logCheckFailed', { n: i + 1 }), 'wa')
    } else {
      c.ok = false; c.nk = 'er'
      if (res?.error) c.noteText = String(res.error)
      else c.note = 'llmState.nodeTimeout'
      log(t('llmState.logCheckFailed', { n: i + 1 }), 'er')
    }
  } catch (err) {
    if (!sessionCurrent(stamp)) return
    c.ok = false; c.nk = 'er'; c.noteText = apiErrorMessage(err)
    log(t('llmState.logCheckFailed', { n: i + 1 }), 'er')
  } finally {
    if (sessionCurrent(stamp)) c.busy = false
  }
}

async function save(i, quiet) {
  const c = S.lm[i]
  if (!S.api.on || bad(c) || !hasCred(c)) return 0
  if (DEMO_MODE) {
    c.url = norm(c.url); c.sv = { url: c.url, tok: c.tok, en: c.en }
    log(t('llmState.logSaved', { n: i + 1 }), 'ok')
    if (!quiet) toast(t('llmState.saved', { n: i + 1 }), 'ok')
    return 1
  }
  const stamp = sessionStamp()
  c.busy = true
  try {
    const cleanUrl = norm(c.url)
    const trimmedTok = c.tok.trim()
    const payload = {
      url: cleanUrl,
      token: trimmedTok || null,
      enabled: Boolean(c.en),
      maxConcurrency: null,
    }
    const view = await qbankApi.upsertAiNode(slotName(i), payload)
    if (!sessionCurrent(stamp)) return 0
    applyNodeView(i, view)
    log(t('llmState.logSaved', { n: i + 1 }), 'ok')
    if (!quiet) toast(t('llmState.saved', { n: i + 1 }), 'ok')
    return 1
  } catch (err) {
    if (!sessionCurrent(stamp)) return 0
    const msg = apiErrorMessage(err)
    c.nk = 'er'; c.note = ''; c.noteText = msg
    if (!quiet) toast(msg, 'er')
    return 0
  } finally {
    if (sessionCurrent(stamp)) c.busy = false
  }
}

async function saveAll() {
  let n = 0
  for (let i = 0; i < S.lm.length; i++) {
    const c = S.lm[i]
    if (dirty(c) && !bad(c) && hasCred(c)) {
      n += await save(i, 1)
    }
  }
  if (n) toast(t('llmState.savedCount', { n }), 'ok')
}

async function clear(i) {
  const c = S.lm[i]
  if (DEMO_MODE) {
    const b = { url: c.url, tok: c.tok, hasToken: c.hasToken, en: c.en, sv: { ...c.sv }, tps: c.tps }
    Object.assign(c, { url: '', tok: '', hasToken: false, en: false, sv: { url: '', tok: '', en: false }, ok: null, note: '', noteText: '', nk: '', tps: 0 })
    log(t('llmState.logRemoved', { n: i + 1 }), 'wa'); document.getElementById('lu' + i)?.focus()
    toast(t('llmState.removed', { n: i + 1 }), 'wa', t('bank.undoAction'), () => Object.assign(c, b))
    return
  }
  const savedOnServer = Boolean(c.sv.url || c.hasToken)
  if (!savedOnServer) {
    Object.assign(c, { url: '', tok: '', hasToken: false, en: false, sv: { url: '', tok: '', en: false }, ok: null, note: '', noteText: '', nk: '', tps: 0 })
    document.getElementById('lu' + i)?.focus()
    return
  }
  if (!S.api.on) return
  const stamp = sessionStamp()
  c.busy = true
  try {
    const view = await qbankApi.removeAiNode(slotName(i))
    if (!sessionCurrent(stamp)) return
    applyNodeView(i, view)
    log(t('llmState.logRemoved', { n: i + 1 }), 'wa')
    document.getElementById('lu' + i)?.focus()
    toast(t('llmState.removed', { n: i + 1 }), 'wa')
  } catch (err) {
    if (!sessionCurrent(stamp)) return
    const msg = apiErrorMessage(err)
    c.nk = 'er'; c.note = ''; c.noteText = msg
    toast(msg, 'er')
  } finally {
    if (sessionCurrent(stamp)) c.busy = false
  }
}

function conn() {
  if (!DEMO_MODE) {
    void loadNodes(false)
    return
  }
  const a = S.api
  if (a.on) { a.on = false; log(t('llmState.logDisconnected'), 'wa'); return toast(t('llmState.serverDisconnected'), 'wa') }
  a.base = a.base.trim(); a.jwt = a.jwt.trim()
  if (!/^https?:\/\//i.test(a.base)) return toast(t('llmState.invalidApi'), 'er')
  if (!a.jwt) return toast(t('llmState.tokenRequired'), 'er')
  const stamp = sessionStamp()
  a.busy = true; setTimeout(() => { if (!sessionCurrent(stamp)) return; a.busy = false; a.on = true; log(t('llmState.logConnected'), 'ok'); toast(t('llmState.serverConnected'), 'ok') }, 700)
}

function parse(text) {
  const u = [], k = []
  for (const m of text.matchAll(/URL\s*[:=]\s*(https?:\/\/[^\s"'<>]+)|(https:\/\/[a-z0-9-]+\.trycloudflare\.com)/gi)) { const x = norm((m[1] || m[2]).replace(/[),.;]+$/, '')); if (x && !u.includes(x)) u.push(x) }
  for (const m of text.matchAll(/TOKEN\s*[:=]\s*([A-Za-z0-9_\-]{16,})/gi)) if (!k.includes(m[1])) k.push(m[1])
  return u.slice(0, Math.min(u.length, k.length)).map((x, j) => ({ url: x, tok: k[j] }))
}

function fill() {
  const pr = parse(paste.value)
  if (!pr.length) return toast(t('llmState.noPair'), 'wa')
  const idx = tg.value === 'free' ? S.lm.map((c, i) => (c.url || c.tok || (!DEMO_MODE && c.hasToken) ? -1 : i)).filter(i => i >= 0) : S.lm.map((_, i) => i).slice(+tg.value), n = Math.min(pr.length, idx.length)
  if (!n) return toast(t('llmState.noFreeSlot'), 'wa')
  for (let k = 0; k < n; k++) Object.assign(S.lm[idx[k]], { url: pr[k].url, tok: pr[k].tok, en: true, ok: null, note: '', noteText: '', nk: '' })
  paste.value = ''; flash.value = idx.slice(0, n); setTimeout(() => { flash.value = [] }, 1800)
  toast(n < pr.length ? t('llmState.filledPartial', { n, total: pr.length, left: pr.length - n }) : t('llmState.filled', { n }), n < pr.length ? 'wa' : 'ok')
}

async function env() {
  const L = ['# ' + t('llmState.envHeader')], skip = []
  S.lm.forEach((c, i) => {
    if (!(c.url && c.tok && c.tok.trim())) return
    if (bad(c)) { skip.push(i + 1); return }
    const n = i + 1; L.push(`AI_NODE_${n}_URL=${norm(c.url)}`, `AI_NODE_${n}_TOKEN=${c.tok.trim()}`); if (n > 1) L.push(`AI_NODE_${n}_ENABLED=${c.en}`)
  })
  if (L.length === 1) return toast(t('llmState.noValidExport'), 'er')
  try { await navigator.clipboard.writeText(L.join('\n') + '\n'); toast(skip.length ? t('llmState.envSkipped', { nodes: skip.join(', ') }) : t('llmState.envCopied'), skip.length ? 'wa' : 'ok') }
  catch { toast(t('llmState.clipboardBlocked'), 'wa') }
}
const phPaste = computed(() => t('llmState.pasteExample'))
</script>

<template>
  <div class="lmhead">
    <section class="card" aria-labelledby="lm-t1">
      <div class="card__head"><h3 id="lm-t1">{{ $t('llm.server2') }}</h3><span class="b" :class="st[0]" role="status"><i v-if="S.api.busy" class="spin"></i>{{ st[1] }}</span></div>
      <div class="lmpills"><span class="b code n">model: {{ S.api.on ? 'qwen2.5-14b-instruct-q4_K_M' : $t('common.notConnected') }}</span><span class="b code n">mode: {{ S.api.on ? 'async · Redis queue' : '-' }}</span></div>
      <template v-if="DEMO_MODE">
        <label>{{ $t('llm.apiAddress') }}<input id="lm-base" class="mono" inputmode="url" spellcheck="false" autocomplete="off" v-model="S.api.base" :readonly="S.api.on"></label>
        <label>{{ $t('llm.tokenLabel') }}
          <div class="pw">
            <input id="lm-jwt" class="mono" :type="show['lm-jwt'] ? 'text' : 'password'" spellcheck="false" autocomplete="off" :placeholder="$t('llm.tokenRequired')" v-model="S.api.jwt" :readonly="S.api.on">
            <button class="btn sm" type="button" :aria-pressed="String(!!show['lm-jwt'])" @click="show['lm-jwt'] = !show['lm-jwt']">{{ show['lm-jwt'] ? $t('common.hide') : $t('common.show') }}</button>
          </div>
        </label>
        <button class="btn w100 lmact" :class="{ pri: !S.api.on }" :disabled="S.api.busy" @click="conn">{{ S.api.on ? $t('common.disconnect') : $t('common.connect') }}</button>
      </template>
      <template v-else>
        <p class="mut">{{ $t('llm.proxyHint') }}</p>
        <p v-if="workerError" class="slot__note er" role="alert">{{ workerError }}</p>
        <button class="btn w100 lmact" :class="{ pri: !S.api.on }" :disabled="S.api.busy" @click="conn">{{ $t('llm.reloadNodes') }}</button>
      </template>
    </section>
    <section class="card" aria-labelledby="lm-t2">
      <div class="card__head"><h3 id="lm-t2">{{ $t('llm.pasteResult') }}</h3><span class="b n" id="lm-free">{{ sum.free }}</span></div>
      <p class="mut">{{ $t('llm.pasteNodeHint') }}</p>
      <textarea id="lm-paste" class="area" spellcheck="false" autocomplete="off" :aria-label="$t('llm.resultFromColab')" :placeholder="phPaste" v-model="paste"></textarea>
      <div class="bar lmact">
        <label class="lmtg">{{ $t('dialog.fillIn') }}<select id="lm-tg" v-model="tg"><option value="free">{{ $t('dialog.firstEmpty') }}</option><option v-for="(_, i) in S.lm" :key="i" :value="String(i)">{{ $t('llm.fromLlm', { n: i + 1 }) }}</option></select></label>
        <button class="btn pri" @click="fill">{{ $t('dialog.fillInBox') }}</button>
      </div>
    </section>
  </div>
  <p class="lmwarn" :hidden="S.api.on">{{ $t('llm.notConnected') }}</p>

  <div class="rack" :aria-label="$t('llm.connectNodes')">
    <article v-for="(c, i) in S.lm" :key="i" class="slot" :class="{ flash: flash.includes(i) }" :id="'slot' + i" :data-led="slots[i].led">
      <div class="slot__rail"><div class="slot__id"><span class="led" aria-hidden="true"></span><b>LLM {{ i + 1 }}</b></div><span class="slot__st">{{ slots[i].tx }}</span><span class="slot__tps">{{ slots[i].tps }}</span></div>
      <div class="slot__body">
        <label>{{ $t('llm.serviceUrl') }}<input :id="'lu' + i" class="mono" type="url" inputmode="url" spellcheck="false" autocomplete="off" :placeholder="$t('llm.pastePlaceholder')" :value="c.url" @input="set(i, 'url', $event.target.value)"></label>
        <label>{{ $t('common.token') }}
          <div class="pw">
            <input :id="'tk' + i" class="mono" :type="show['tk' + i] ? 'text' : 'password'" spellcheck="false" autocomplete="off" :placeholder="!DEMO_MODE && c.hasToken ? $t('llm.tokenSavedPlaceholder') : $t('llm.pasteToken')" :value="c.tok" @input="set(i, 'tok', $event.target.value)">
            <button class="btn sm" type="button" :aria-pressed="String(!!show['tk' + i])" @click="show['tk' + i] = !show['tk' + i]">{{ show['tk' + i] ? $t('common.hide') : $t('common.show') }}</button>
          </div>
        </label>
        <small class="slot__note" :class="slots[i].n[0]" aria-live="polite">{{ slots[i].n[1] }}</small>
      </div>
      <div class="slot__acts">
        <label class="sw"><input type="checkbox" role="switch" :checked="c.en" @change="set(i, 'en', $event.target.checked)"><span class="sw__ui" aria-hidden="true"></span><span>{{ $t('llm.useNode') }}</span></label>
        <div class="slot__btns">
          <button class="btn sm" :disabled="slots[i].chk" @click="check(i)">{{ $t('common.check') }}</button>
          <button class="btn sm pri" :disabled="slots[i].sav" @click="save(i)">{{ $t('common.save') }}</button>
          <button class="btn sm del" :disabled="slots[i].clr" @click="clear(i)">{{ $t('common.delete') }}</button>
        </div>
      </div>
    </article>
  </div>

  <div class="lmbar">
    <span id="lm-sum" class="mut" role="status">{{ sum.text }}</span>
    <div class="bar"><button id="lm-env" class="btn" :disabled="sum.envOff" @click="env">{{ $t('llm.copyEnv') }}</button><button id="lm-all" class="btn pri" :disabled="sum.allOff" @click="saveAll">{{ $t('common.saveAll') }}</button></div>
  </div>
</template>
