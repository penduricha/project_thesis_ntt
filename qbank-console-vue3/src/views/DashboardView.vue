<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { COURSES, S, act, clearFilters, logKey, logText, loadDashboard } from '../store.js'
import { locale } from '../i18n/index.js'
const router = useRouter()
// Dashboard ưu tiên số liệu thật của GET /dashboard/summary (cache Redis 30s) khi đã ghép backend;
// chưa ghép / demo thì tính từ mảng câu hỏi mẫu như cũ.
const dash = computed(() => S.dashboard)
const isReal = computed(() => S.dataMode === 'real')
const total = computed(() => (dash.value ? dash.value.totalActive : S.q.length))
const okC = computed(() => (dash.value ? (dash.value.byValidation?.clean ?? 0) : S.q.filter(x => x.st === 'ok').length))
const pct = computed(() => (total.value ? Math.round(okC.value / total.value * 100) : 0))
const sugC = computed(() => (dash.value ? dash.value.pendingSuggestions : S.sug.length))
const actC = computed(() => (dash.value ? dash.value.runningTasks : act()))
const archived = computed(() => dash.value?.totalArchived ?? 0)
const totalTopics = computed(() => COURSES.reduce((a, c) => a + c.topics.length, 0))
const activityItems = computed(() => isReal.value ? S.activity : S.log)
const dashboardRefreshing = computed(() => isReal.value && (S.dashboardStatus === 'loading' || S.activityStatus === 'loading'))
const now = computed(() => isReal.value && S.activityUpdatedAt ? formatTimestamp(S.activityUpdatedAt) : '')
const summaryUpdatedAt = computed(() => isReal.value && S.dashboardUpdatedAt ? formatTimestamp(S.dashboardUpdatedAt) : '')
function formatTimestamp(value) {
  if (value === null || value === undefined || value === '') return ''
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return String(value || '')
  const code = locale.code === 'zh' ? 'zh-CN' : locale.code
  try { return new Intl.DateTimeFormat(code, { dateStyle: 'short', timeStyle: 'short' }).format(date) }
  catch { return date.toLocaleString() }
}
const activityTime = item => isReal.value ? formatTimestamp(item?.at) : (item?.[0] || '')
const activityMessage = item => isReal.value ? (item?.message || '') : logText(item?.[1])
const activityTone = item => {
  if (!isReal.value) return item?.[2] || 'info'
  if (/FAILED/.test(item?.type || '')) return 'er'
  if (/REJECTED|ARCHIVED/.test(item?.type || '')) return 'wa'
  if (/CREATED|RESTORED|ACCEPTED/.test(item?.type || '')) return 'ok'
  return 'info'
}
const activityKey = (item, index) => isReal.value
  ? `${item?.type || 'activity'}-${item?.refId || ''}-${item?.at || index}`
  : `${item?.[0] || 'log'}-${index}`
const toBank = () => { clearFilters(); router.push('/bank') }
const toOk = () => { clearFilters(); S.f.s = 'ok'; router.push('/bank') }
// Ở chế độ thật, trạng thái dịch vụ do backend/Server 2 quyết định: không cho bật/tắt giả lập.
const toggleColab = () => {
  if (S.dataMode === 'real') return
  S.colab = !S.colab; logKey(S.colab ? 'activity.llmReconnected' : 'activity.llmPaused', {}, S.colab ? 'ok' : 'er')
}
</script>

<template>
  <div class="grid">
    <button type="button" class="card stat" @click="toBank">
      <span class="mut">{{ $t('dash.totalQuestions') }}</span>
      <b :class="total ? '' : 'zero'">{{ total }}</b>
      <span class="stat__sub">{{ $t('dash.courseSummary', { n: COURSES.length, m: totalTopics }) }}<template v-if="archived">{{ $t('dash.archivedCount', { n: archived }) }}</template></span>
    </button>
    <button type="button" class="card stat" @click="toOk">
      <span class="mut">{{ $t('bank.verified') }}</span>
      <b :class="okC ? '' : 'zero'">{{ okC }}</b>
      <span class="stat__sub">{{ $t('dash.questionSummary', { n: total, p: pct }) }}</span>
    </button>
    <button type="button" class="card stat" @click="router.push('/review')">
      <span class="mut">{{ $t('ai.pendingProposals') }}</span>
      <b :class="sugC ? '' : 'zero'">{{ sugC }}</b>
      <span class="stat__sub">{{ sugC ? sugC + $t('dash.pendingReview') : $t('dash.noPendingSug') }}</span>
    </button>
    <button type="button" class="card stat" @click="router.push('/tasks')">
      <span class="mut">{{ $t('ai.aiRunning') }}</span>
      <b :class="actC ? '' : 'zero'">{{ actC }}</b>
      <span class="stat__sub">{{ actC ? actC + $t('dash.queueCount') : $t('dash.queueIdle') }}</span>
    </button>
  </div>

  <div v-if="isReal && S.dashboardStatus === 'loading' && !dash" class="dash-state" role="status">
    <i class="spin" aria-hidden="true"></i>{{ $t('dash.loadingSummary') }}
  </div>
  <div v-else-if="isReal && S.dashboardStatus === 'error'" class="dash-state dash-state--error" role="alert">
    <span>{{ S.dashboardError || $t('dash.summaryLoadFailed') }}</span>
    <button class="btn sm" :disabled="dashboardRefreshing" @click="loadDashboard()">{{ $t('common.retry') }}</button>
  </div>

  <p v-if="isReal && S.dashboardStatus === 'ready' && summaryUpdatedAt" class="mut dash-updated" role="status">
    {{ $t('dash.summaryUpdatedAt', { t: summaryUpdatedAt }) }}
  </p>

  <div class="cols dashcols">
    <div class="card">
      <h3>{{ $t('llm.inferenceService') }}</h3>
      <div class="flow-box">{{ $t('brand.stack') }} <span>→</span> {{ $t('brand.server1') }} <span>→</span> {{ $t('ai.taskTable') }} <span>→</span> {{ $t('brand.server2') }} <span>→</span> {{ $t('llm.brandMark') }}</div>
      <div class="two_fa svc" :class="S.colab ? 'two_fa--on' : 'two_fa--off'">
        <div>
          <p class="two_fa__status"><span>{{ $t('llm.llmStatus') }}</span><span class="b" :class="S.colab ? 'ok' : 'er'">{{ S.colab ? $t('dash.running') : $t('dash.disconnected') }}</span></p>
          <p class="two_fa__desc">{{ S.colab ? $t('dash.ready') : $t('dash.aiDown') }}</p>
        </div>
        <div>
          <button class="btn" :class="S.colab ? '' : 'pri'" :disabled="S.dataMode === 'real'" @click="toggleColab">{{ S.colab ? $t('dash.pauseConnection') : $t('dash.reconnect') }}</button>
          <small style="margin-top:.35rem;text-align:center">{{ S.dataMode === 'real' ? $t('dash.serverReported') : $t('dash.simulateOutage') }}</small>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card__head">
        <h3>{{ $t('dash.activity') }}</h3>
        <div class="activity-meta">
          <small v-if="isReal && now" class="mut">{{ $t('dash.updatedAt', { t: now }) }}</small>
          <small v-else-if="!isReal" class="mut">{{ $t('dash.demoActivity') }}</small>
          <button v-if="isReal" class="btn sm" :disabled="dashboardRefreshing" @click="loadDashboard()">
            <i v-if="dashboardRefreshing" class="spin" aria-hidden="true"></i>{{ dashboardRefreshing ? $t('dash.refreshing') : $t('dash.refresh') }}
          </button>
        </div>
      </div>
      <div v-if="isReal && S.activityStatus === 'error' && activityItems.length" class="dash-state dash-state--error" role="alert">
        <span>{{ S.activityError || $t('dash.activityLoadFailed') }}</span>
        <button class="btn sm" :disabled="dashboardRefreshing" @click="loadDashboard()">{{ $t('common.retry') }}</button>
      </div>
      <div v-if="isReal && S.activityStatus === 'loading' && !activityItems.length" class="empty-box" role="status" style="padding:1.5rem">
        <i class="spin" aria-hidden="true"></i><p class="mut">{{ $t('dash.loadingActivity') }}</p>
      </div>
      <ul v-else-if="activityItems.length" class="lg">
        <li v-for="(item, i) in activityItems" :key="activityKey(item, i)">
          <span class="dot" :class="activityTone(item)"></span>
          <div><span class="mut">{{ activityTime(item) }}</span> · {{ activityMessage(item) }}</div>
        </li>
      </ul>
      <div v-else-if="isReal && S.activityStatus === 'error'" class="empty-box" role="alert" style="padding:1.5rem">
        <p class="mut">{{ S.activityError || $t('dash.activityLoadFailed') }}</p>
        <button class="btn sm pri" :disabled="dashboardRefreshing" @click="loadDashboard()">{{ $t('common.retry') }}</button>
      </div>
      <div v-else class="empty-box" style="padding:1.5rem">
        <p class="mut">{{ $t('dash.noActivity') }}</p>
        <button class="btn sm pri" @click="router.push('/bank')">{{ $t('ai.sendFirst') }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.dash-updated{margin:.35rem 0;font-size:var(--fs-xs)}
.dash-state{display:flex;align-items:center;justify-content:space-between;gap:.75rem;padding:.75rem 1rem;border:1px solid var(--border);border-radius:var(--radius);background:var(--surface);color:var(--text-muted);font-size:var(--fs-sm)}
.dash-state--error{border-color:var(--danger-border);background:var(--danger-soft);color:var(--danger-strong)}
.dash-state .btn{flex:none}
.activity-meta{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:.5rem}
.activity-meta small{font-size:var(--fs-xs)}
@media(max-width:520px){.dash-state{align-items:flex-start;flex-direction:column}.activity-meta{justify-content:flex-start}}
</style>
