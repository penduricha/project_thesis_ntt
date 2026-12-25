<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NAV, EXTRA, SUB, ICO } from './data/mock.js'
import ModalHost from './components/ModalHost.vue'
import Ico from './components/Ico.vue'
import { COURSES, S, act, busy, list, toast, notYet, isUiAdmin, loadQuestions, resetQuestionSession, runAI, removeQuestions, editQuestion, openDialog, askDeleteCourse, toastHold, toastRelease } from './store.js'
import { auth, logout } from './auth/authStore.js'
import { REQUEST_STATUS } from './auth/AdminRepository.js'
import { isOffline, net, startHealthCheck, probe } from './netStatus.js'
import { t as tr } from './i18n/index.js'

const route = useRoute(), router = useRouter()
const mq = matchMedia('(min-width:768px)')
const nav = ref(mq.matches ? 'open' : 'closed')
const amOpen = ref(false)
const desk = ref(mq.matches)
const sideBar = ref(null)
const yr = new Date().getFullYear()

const isLoginPage = computed(() => route.name === 'login')
/* 404 hiển thị "trần" (không topbar/menu) khi CHƯA đăng nhập — tránh lộ menu của ứng dụng cho
   người gõ sai link. Đã đăng nhập thì vẫn giữ khung đầy đủ để họ đi tiếp bằng menu. */
const is404 = computed(() => route.name === 'not-found')
const isBarePage = computed(() => isLoginPage.value || (is404.value && !auth.isAuthenticated))
const page = computed(() => route.name || 'dash')
const onBank = computed(() => /^(bank|course)$/.test(page.value))
const crs = computed(() => COURSES[S.ci])
const cur = computed(() => NAV.concat(EXTRA).find(n => n[0] === page.value))
const navKey = k => k === 'dash' ? 'dashboard' : k
const groupKey = k => ({ bank: 'questions', courses: 'questions', search: 'questions', review: 'ai', tasks: 'ai', moodle: 'integration', admin: 'admin', llm: 'admin' })[k]
const title = computed(() => page.value === 'course' && crs.value ? `${crs.value.id} – ${crs.value.name}` : cur.value ? tr('nav.' + navKey(page.value)) : '')
const subtitle = computed(() => page.value === 'courses' ? tr('page.coursesCount', { n: COURSES.length })
  : page.value === 'course' && crs.value ? tr('page.courseScope', { dept: crs.value.dept || tr('page.noDescription'), n: crs.value.topics.length })
    : page.value === 'admin' && auth.isAuthenticated && !auth.isDemo ? tr('admin.realUnavailable')
      : SUB[page.value] ? tr('page.' + page.value) : '')
const menu = computed(() => NAV.filter(n => !/^(admin|llm)$/.test(n[0]) || isUiAdmin()))
const showAdminUnavailableHint = computed(() => auth.isAuthenticated && !auth.isDemo)
const badge = k => (k === 'review' ? S.sug.length : k === 'tasks' ? act() : 0)
const ini = computed(() => { const w = S.name.split(' '); return (w.length > 1 ? w[0][0] + w[w.length - 1][0] : S.name.slice(0, 2)).toUpperCase() })
const shown = computed(() => (onBank.value ? list(page.value === 'course').length : 0))

const go = k => router.push('/' + k)
const toggleNav = () => {
  nav.value = nav.value === 'open' ? 'closed' : 'open'
  if (nav.value === 'open' && !mq.matches) requestAnimationFrame(() => (document.querySelector('#menu .nv.on') || document.querySelector('#menu .nv'))?.focus())
}
const focusView = () => { const v = document.getElementById('view'); if (v) { v.tabIndex = -1; v.focus() } }
const showSel = computed(() => onBank.value && S.sel.size > 0)
/* v10: thanh chọn không che hàng cuối – body.has-sel + biến --sideBar-h */
function fitSel() {
  const sb = sideBar.value
  if (!sb) {
    // The bare login/404 routes unmount the shell (and this ref) while S.sel may be reset.
    // Do not leave the body-level layout class/padding behind for the next authenticated route.
    document.body.classList.remove('has-sel')
    document.documentElement.style.removeProperty('--sideBar-h')
    return
  }
  const visible = !sb.hidden
  document.body.classList.toggle('has-sel', visible)
  if (visible) document.documentElement.style.setProperty('--sideBar-h', sb.offsetHeight + 'px')
  else document.documentElement.style.removeProperty('--sideBar-h')
}
watch(showSel, () => nextTick(fitSel))
watch(amOpen, v => { if (v) nextTick(() => document.querySelector('#am .acct__item')?.focus()) })
function menuKey(e) {
  const it = [...document.querySelectorAll('#am .acct__item')], i = it.indexOf(document.activeElement); let n = -1
  if (e.key === 'ArrowDown') n = (i + 1) % it.length; else if (e.key === 'ArrowUp') n = (i - 1 + it.length) % it.length
  else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = it.length - 1
  if (n >= 0) { e.preventDefault(); it[n].focus() }
}

function bulk(k) {
  if (!S.sel.size) return toast(tr('selection.pick'), 'wa')
  k === 'ai' ? runAI([...S.sel]) : go('moodle')
}
function bulkDel() {
  const ids = [...S.sel].filter(id => !busy({ id }))
  if (!ids.length) return toast(tr('selection.busy'), 'er')
  openDialog('confirm', { title: tr('selection.deleteTitle', { n: ids.length }), text: tr('selection.deleteDescription'), cancel: tr('selection.keep'), ok: tr('selection.deleteButton', { n: ids.length }), danger: true, action: () => removeQuestions(ids) })
}
function undo() { const cb = S.toast.cb; S.toast.on = false; cb && cb() }

const loggingOut = ref(false)
async function doLogout() {
  if (loggingOut.value) return
  loggingOut.value = true
  amOpen.value = false
  try {
    const status = await logout()
    if (status === REQUEST_STATUS.OK) {
      S.sel.clear()
      await router.push('/login')
    } else {
      toast(tr('auth.logoutFailed'), 'er')
    }
  } catch {
    toast(tr('auth.logoutNoNetwork'), 'er')
  } finally {
    loggingOut.value = false
  }
}
// Đồng bộ tên/vai trò thật từ backend vào store dùng chung (App.vue + các view đang đọc S.name/S.role)
watch(() => auth.adminName, (v) => { S.name = v || '' }, { immediate: true })
watch(() => auth.role, (v) => { S.role = v || null }, { immediate: true })
watch([isUiAdmin, () => route.name], ([allowed, name]) => {
  if (!allowed && /^(admin|llm)$/.test(name || '')) void router.replace('/dash')
})

let booted = false
watch(() => route.fullPath, async () => {
  if (!route.name) return
  amOpen.value = false
  if (!mq.matches) nav.value = 'closed'
  scrollTo(0, 0)
  await nextTick()
  // Trang đăng nhập tự đặt tiêu đề riêng; nếu ghép theo mẫu ' · QBank Console' thì
  // route login không có title -> tab trình duyệt hiện ' · QBank Console' (dư dấu chấm).
  if (booted) { const h = document.getElementById('ttl'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }) } }
  booted = true
}, { immediate: true })

watch([isLoginPage, is404, title, () => tr('auth.submit')], () => {
  document.title = isLoginPage.value ? tr('auth.submit') : is404.value ? `${tr('error.notFound')} · QBank Console` : title.value ? `${title.value} · QBank Console` : 'QBank Console'
}, { immediate: true })

const onDoc = e => { if (!e.target.closest('.acct')) amOpen.value = false }
const onMq = e => { desk.value = e.matches; nav.value = e.matches ? 'open' : 'closed' }
const onKey = e => {
  if (e.key === 'Escape' && amOpen.value) { amOpen.value = false; document.getElementById('ab')?.focus() }
  const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && String(e.key).toLowerCase() === 'z' && !typing && S.toast.cb && S.toast.on) { e.preventDefault(); undo() }
  if (e.key === 'Escape' && !mq.matches && nav.value === 'open' && !S.dlg.kind) { nav.value = 'closed'; document.getElementById('mt')?.focus() }
  if (e.key === '/' && onBank.value && !typing) { e.preventDefault(); document.getElementById('q-srch')?.focus() }
  if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && !S.dlg.kind) {
    if (e.key === '?') { e.preventDefault(); openDialog('keys') }
    else if (e.key === 'n' && onBank.value) { e.preventDefault(); editQuestion(0, page.value === 'course' ? { c: S.ci, tp: S.f.tp !== '' ? +S.f.tp : 0, courseScoped: true } : {}) }
  }
}
/* ---------- Theo dõi Spring bằng WebSocket ----------
   Socket heartbeat đi qua API_BASE và giữ kết nối tới backend cả ở trang login;
   banner chỉ đổi trạng thái khi nhận ready/pong hoặc socket bị đứt, không dựa vào HTTP polling. */
let stopHealth = null, resizeObserver = null
watch(sideBar, sb => {
  // The shell is absent on login/unauthenticated 404 routes, so observe the bar when it is mounted later too.
  resizeObserver?.disconnect()
  resizeObserver = null
  if (window.ResizeObserver && sb) {
    resizeObserver = new ResizeObserver(fitSel)
    resizeObserver.observe(sb)
  }
  nextTick(fitSel)
}, { flush: 'post' })
onMounted(() => {
  document.addEventListener('click', onDoc); document.addEventListener('keydown', onKey); mq.addEventListener('change', onMq)
  stopHealth = startHealthCheck()
})

// Chỉ tải dữ liệu sau khi biết chắc đã đăng nhập (đừng gọi API qbank khi còn ở trang /login),
// và tải lại đúng một lần mỗi khi trạng thái đăng nhập chuyển sang true.
watch(() => [auth.isAuthenticated, auth.adminId, auth.isDemo], ([ok, adminId], _old, onCleanup) => {
  resetQuestionSession()
  if (!ok || adminId == null) return
  S.name = auth.adminName || ''
  S.role = auth.role || null
  const controller = new AbortController()
  onCleanup(() => { controller.abort(); resetQuestionSession() })
  void loadQuestions({ signal: controller.signal })
}, { immediate: true, flush: 'sync' })
onBeforeUnmount(() => {
  document.removeEventListener('click', onDoc); document.removeEventListener('keydown', onKey); mq.removeEventListener('change', onMq)
  stopHealth?.()
  resizeObserver?.disconnect()
  document.body.classList.remove('has-sel')
  document.documentElement.style.removeProperty('--sideBar-h')
})

/* Nút "Thử lại": kiểm tra lại ngay thay vì đợi nhịp 30 giây, rồi nạp lại dữ liệu
   đang thiếu. Nhờ vậy người dùng không phải F5. */
const retrying = ref(false)
async function retryConnection() {
  if (retrying.value) return
  retrying.value = true
  try {
    await probe()
    if (!isOffline.value && auth.isAuthenticated) await loadQuestions()
  } finally { retrying.value = false }
}
</script>

<template>
  <!-- Keep the backend outage notice visible on login/404 pages too; Spring may stop
       before the authenticated QBank shell has mounted. -->
  <Transition name="net-banner">
    <div v-if="isOffline || net.showRecoveryNotice" class="net-banner" :inert="S.dlg.kind ? '' : undefined"
      :class="{ 'net-banner--success': !isOffline }" :role="isOffline ? 'alert' : 'status'">
      <span class="net-banner__dot" aria-hidden="true"></span>
      <b>{{ isOffline ? $t('net.offline') : $t('net.backOnline') }}</b>
      <span v-if="isOffline" class="net-banner__hint">{{ $t('net.offlineHint') }}</span>
      <button v-if="isOffline" type="button" class="btn sm net-banner__btn" :disabled="retrying" @click="retryConnection">
        {{ retrying ? $t('net.retrying') : $t('common.retry') }}
      </button>
    </div>
  </Transition>
  <RouterView v-if="isBarePage" />
  <template v-else>
  <a href="#view" class="skip" :inert="S.dlg.kind ? '' : undefined" @click.prevent="focusView">{{ $t('common.skipNav') }}</a>
  <div v-if="auth.isDemo" class="demo-banner" role="status">{{ $t('brand.demoBanner') }}</div>
  <div id="app" class="shell" :data-nav="nav" :inert="S.dlg.kind ? '' : undefined">
    <header class="topbar">
      <button class="topbar__toggle" id="mt" :aria-label="$t('dialog.openMenu')" :aria-expanded="String(nav === 'open')" aria-controls="side" @click="toggleNav">
        <!--
          3 gạch vẽ bằng SVG chứ không bằng 3 thẻ <span> như trước.
          Lý do: với <span> (height:2px, gap:5px trong khung 44px) chiều cao nội dung là 16px,
          căn giữa còn dư 14px ⇒ mỗi thanh rơi vào toạ độ nửa pixel và trình duyệt vẽ thanh
          thứ ba mảnh hơn hai thanh kia (đo trên ảnh chụp: 3px–3px–2px). Toạ độ nguyên trong
          SVG luôn cho ba gạch dày bằng nhau ở mọi mức zoom và mọi tỉ lệ màn hình.
        -->
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
      </button>
      <RouterLink to="/dash" class="logo-link">
        <span class="logo-badge">QB</span>
        <span class="logo-text"><strong>{{ $t('brand.name') }}</strong><span>{{ $t('brand.sub') }}</span></span>
      </RouterLink>
      <div class="acct" id="acct-wrap" @focusout="e => { if (!e.currentTarget.contains(e.relatedTarget)) amOpen = false }">
        <button class="acct__btn" id="ab" aria-haspopup="menu" :aria-expanded="String(amOpen)" aria-controls="am" :aria-label="$t('admin.accountMenu')" @click="amOpen = !amOpen" @keydown.down.prevent="amOpen = true"><span class="av js-av">{{ ini }}</span><span class="acct__chev" aria-hidden="true"></span></button>
        <div class="acct__menu" id="am" role="menu" :aria-label="$t('nav.accountMenu')" :hidden="!amOpen" @keydown="menuKey">
          <div class="acct__head"><div class="who"><span class="av av--lg js-av">{{ ini }}</span><div><b id="acn">{{ S.name }}</b><small id="acr">{{ auth.role === 'admin' ? $t('admin.roleAdmin') : auth.role === 'gv' ? $t('admin.roleLecturer') : '—' }}</small></div></div></div>
          <button role="menuitem" class="acct__item" @click="go('account')">{{ $t('nav.account') }}</button>
          <button role="menuitem" class="acct__item" @click="go('settings')">{{ $t('nav.settings') }}</button>
          <button role="menuitem" class="acct__item" @click="amOpen = false; openDialog('keys')">{{ $t('dialog.shortcuts') }}</button>
          <div class="acct__sep" role="separator"></div>
          <button role="menuitem" class="acct__item out" :disabled="loggingOut" @click="doLogout">{{ loggingOut ? $t('common.loggingOut') : $t('common.logout') }}</button>
        </div>
      </div>
    </header>

    <aside class="sidebar" id="side">
      <nav id="menu" :aria-label="$t('admin.function')">
        <template v-for="([k, g], i) in menu" :key="k">
          <p v-if="i && g !== menu[i - 1][1]" class="nav-group">{{ $t('nav.group.' + groupKey(k)) }}</p>
          <button type="button" class="nv" :class="{ on: k === page || (k === 'courses' && page === 'course') }" @click="go(k)">
            <Ico :d="ICO[k]" />
            <span class="nv__label"><span>{{ $t('nav.' + navKey(k)) }}</span><small v-if="k === 'admin' && showAdminUnavailableHint" class="nv__hint">{{ $t('admin.unavailableShort') }}</small></span>
            <em v-if="badge(k)" :aria-label="badge(k) + $t('common.newCount')">{{ badge(k) }}</em>
          </button>
        </template>
      </nav>
    </aside>
    <div class="scrim" @click="nav = 'closed'"></div>

    <main class="content" :inert="nav === 'open' && !desk ? '' : undefined">
      <div class="page">
        <div id="crumb">
          <div v-if="page === 'course' && crs" class="crumb-bar"><button type="button" @click="go('courses')">{{ $t('nav.backCourses') }}</button><span>/</span><span><b>{{ crs.id }}</b> · {{ crs.name }}</span></div>
        </div>
        <!-- Trang 404 không có tiêu đề/phụ đề và không có nút hành động nào ở đây, nên bỏ hẳn
             khối này: trước đây nó vẫn chiếm chỗ (h1 rỗng + margin-bottom 1.25rem), làm khối 404
             bị đẩy lệch xuống thay vì nằm giữa vùng nội dung. -->
        <div v-if="!is404" class="page__head">
          <div><h1 class="page__title" id="ttl">{{ title }}</h1><p class="page__sub" id="sub">{{ subtitle }}</p></div>
          <div id="pact">
            <button v-if="page === 'dash'" class="btn pri" @click="editQuestion(0)">{{ $t('bank.addQuestion') }}</button>
            <button v-else-if="page === 'courses' && isUiAdmin()" class="btn pri" @click="openDialog('course', { index: -1 })">{{ $t('course.addCourse') }}</button>
            <template v-else-if="page === 'course' && isUiAdmin()">
              <button class="btn sm" @click="openDialog('course', { index: S.ci })">{{ $t('course.editCourse') }}</button>
              <button v-if="crs?.active !== false" class="btn sm dan" @click="askDeleteCourse(S.ci, () => go('courses'))">{{ $t('subject.archiveButton') }}</button>
            </template>
            <button v-else-if="page === 'moodle'" class="btn pri" @click="openDialog('import')">{{ $t('bank.importMoodle') }}</button>
          </div>
        </div>
        <div id="view"><RouterView /></div>
      </div>
      <footer class="foot">{{ $t('brand.footer', { year: yr }) }}</footer>
    </main>
  </div>

  <div id="sideBar" ref="sideBar" :hidden="!showSel" :inert="S.dlg.kind ? '' : undefined">
    <b id="sn">{{ $t('bank.selectedCount', { n: S.sel.size }) }}</b>
    <div class="sel-acts">
      <button class="btn sm" id="sb-all" @click="list(page === 'course').forEach(q => S.sel.add(q.id))">{{ $t('common.selectAll') }} {{ shown }}</button>
      <button class="btn sm pri" @click="bulk('ai')">{{ $t('nav.group.ai') }}</button>
      <button class="btn sm" @click="bulk('xml')">{{ $t('common.export') }} <span class="x-long">Moodle </span>XML</button>
      <button class="btn sm dan" @click="bulkDel" :aria-label="$t('bank.deleteSelected')">{{ $t('common.delete') }}</button>
      <button class="btn sm" @click="S.sel.clear()">{{ $t('common.clearAll') }}</button>
    </div>
  </div>

  <ModalHost />

  <div id="toast" role="status" aria-live="polite" :inert="S.dlg.kind ? '' : undefined" :class="S.toast.on ? ['on', S.toast.tone] : ''" @click="S.toast.on = false" @mouseenter="toastHold" @focusin="toastHold" @mouseleave="toastRelease" @focusout="toastRelease">
    <span>{{ S.toast.msg }}</span>
    <button v-if="S.toast.label && S.toast.cb" type="button" title="Ctrl+Z" aria-keyshortcuts="Control+Z" @click.stop="undo">{{ S.toast.label }}</button>
  </div>
  </template>
</template>
