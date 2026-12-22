<script setup>
import { ref, computed, onBeforeUnmount } from 'vue'
import { t } from '../i18n/index.js'
import { useRouter } from 'vue-router'
import { LV } from '../data/mock.js'
import { COURSES, S, code, topicName, editQuestion, sessionStamp, sessionCurrent } from '../store.js'
import { qbankApi } from '../api/qbankApi.js'
import { detailToQuestion } from '../api/mappers.js'
import { resolveSampleQuery } from '../services/searchExamples.js'

const router = useRouter()
const busy = ref(false), res = ref(null)
// Examples retain Vietnamese parser input; only the sample shown in the input is translated.
const sampleQueries = [
  ['search.exampleDatabase', 'câu hỏi dễ môn cơ sở dữ liệu'],
  ['search.exampleAi', 'câu hỏi khó môn trí tuệ nhân tạo'],
  ['search.exampleNetwork', 'câu hỏi môn mạng chứa "HTTP"'],
]
const samples = computed(() => sampleQueries.map(([key, query]) => ({ key, query, label: t(key) })))
let selectedSample = null, alive = true, lastIntent = {}, runTimer = null, searchController = null, searchGeneration = 0
onBeforeUnmount(() => {
  alive = false
  searchGeneration++
  clearTimeout(runTimer)
  searchController?.abort()
  searchController = null
})
const RULES = [[/java|spring|int3306/, 'INT3306'], [/cơ sở dữ liệu|sql|mariadb|redis|int3202/, 'INT3202'], [/mạng|http|rest|int3304/, 'INT3304'], [/trí tuệ|llm|transformer|qwen|int3401/, 'INT3401'], [/triết|bas1150/, 'BAS1150']]

const useReal = () => S.dataMode === 'real'

function requestSpec(intent) {
  const params = { page: 0, size: 100, includeOptions: true }
  if (intent.keyword) params.q = intent.keyword
  const course = intent.courseCode
    ? COURSES.find((item) => String(item.id || '').toUpperCase() === intent.courseCode)
    : intent.course !== undefined ? COURSES[intent.course] : null
  if (course?.subjectId !== undefined && course?.subjectId !== null) params.subjectId = course.subjectId
  return {
    method: 'GET',
    endpoint: '/admin/questions',
    params: intent.recognized && !intent.courseUnavailable ? params : null,
    browserPostFilter: intent.level === undefined ? null : { difficulty: LV[intent.level], source: 'loaded page only' },
  }
}

function run(relax = false) {
  const displayed = (S.nl || '').trim()
  if (!displayed) {
    searchGeneration++
    clearTimeout(runTimer)
    searchController?.abort()
    searchController = null
    busy.value = false
    res.value = null
    lastIntent = {}
    S.nlKw = ''
    return
  }
  const query = resolveSampleQuery(displayed, selectedSample)
  const runId = ++searchGeneration, stamp = sessionStamp()
  clearTimeout(runTimer)
  searchController?.abort()
  searchController = null
  busy.value = true
  runTimer = setTimeout(async () => {
    if (!alive || !sessionCurrent(stamp) || runId !== searchGeneration) {
      if (runId === searchGeneration) busy.value = false
      return
    }
    analyzeRules(query, relax)
    if (useReal() && lastIntent.recognized && !lastIntent.courseUnavailable) await runReal(stamp, runId)
    else if (useReal()) busy.value = false
    if (runId === searchGeneration) busy.value = false
  }, 180)
}

/** Ordinary QBank question-list API only; no worker nl_search request is made here. */
async function runReal(stamp, runId) {
  const intent = lastIntent
  const spec = requestSpec(intent)
  const controller = new AbortController()
  searchController = controller
  try {
    const page = await qbankApi.listQuestions(spec.params, { signal: controller.signal })
    if (!alive || !sessionCurrent(stamp) || runId !== searchGeneration) return
    const items = Array.isArray(page?.content) ? page.content : []
    let rows = items.map((it) => {
      const detail = {
        questionId: it.questionId, subjectId: it.subjectId, topicId: it.topicId,
        title: it.title, stem: it.stem ?? it.stemPreview ?? '',
        optionA: it.options?.[0] ?? '', optionB: it.options?.[1] ?? '',
        optionC: it.options?.[2] ?? '', optionD: it.options?.[3] ?? '',
        correctLabel: it.correctLabel ?? 'A', contentFormat: it.contentFormat ?? 'plain',
        generalFeedback: it.generalFeedback ?? '', difficulty: it.difficulty,
        status: it.status, validationStatus: it.validationStatus, source: it.source,
        updatedAt: it.updatedAt, updatedBy: null, version: it.version, revisionNo: null,
      }
      const ci = COURSES.findIndex((course) => course.subjectId === detail.subjectId)
      const course = COURSES[ci]
      const tp = course ? Math.max(0, course.topicIds.indexOf(detail.topicId)) : 0
      return detailToQuestion(detail, ci >= 0 ? ci : 0, tp)
    })
    if (intent.level !== undefined) rows = rows.filter((question) => question.l === intent.level)
    const totalValue = Number(page?.totalElements)
    const serverTotal = Number.isFinite(totalValue) && totalValue >= 0 ? totalValue : items.length
    const resultLimit = Number(spec.params?.size) || 100
    res.value = {
      ...res.value, rows, real: true, apiStatus: 'ready', apiError: '',
      loadedCount: items.length, serverTotal, resultLimit, hasMore: serverTotal > items.length,
      requestJson: JSON.stringify({
        ...spec,
        resultScope: {
          pagesLoaded: 1, loadedItems: items.length, totalItemsBeforeBrowserDifficultyFilter: serverTotal,
          difficultyFilterAppliedInBrowser: intent.level !== undefined,
        },
      }, null, 2),
    }
    S.nlKw = intent.keyword || S.nl
  } catch (error) {
    if (!alive || !sessionCurrent(stamp) || runId !== searchGeneration || controller.signal.aborted) return
    res.value = {
      ...res.value, rows: [], real: true, apiStatus: 'error', loadedCount: 0, serverTotal: 0, hasMore: false,
      apiError: error?.response?.data?.message || t('search.serverFallback'),
    }
  } finally {
    if (searchController === controller) searchController = null
  }
}

function analyzeRules(query, relax) {
  const normalized = query.toLowerCase()
  const filters = {}
  const matchedCourseRule = RULES.find(([pattern]) => pattern.test(normalized))
  const courseCode = matchedCourseRule?.[1] || null
  const realMode = useReal()
  const courseIndex = courseCode
    ? COURSES.findIndex((course) => String(course.id || '').toUpperCase() === courseCode)
    : -1
  const course = courseIndex >= 0 ? COURSES[courseIndex] : null
  const courseUnavailable = !!courseCode && (!course || (realMode && course.subjectId == null))
  if (courseIndex >= 0 && !courseUnavailable) filters.course = courseIndex

  const requestedLevel = /khó/.test(normalized) ? 2
    : /dễ/.test(normalized) ? 0
      : /trung bình/.test(normalized) ? 1 : undefined
  if (!relax) filters.level = requestedLevel

  const keywordMatch = query.match(/chứa\s+[“"]?([^”"]+)[”"]?/i)
  if (keywordMatch) filters.keyword = keywordMatch[1].trim()
  const relaxedDifficulty = !!(relax && requestedLevel !== undefined)
  const recognized = !!courseCode || filters.level !== undefined || !!filters.keyword || relaxedDifficulty
  lastIntent = { ...filters, courseCode, courseUnavailable, recognized, relaxedDifficulty }

  const localRows = recognized && !courseUnavailable
    ? S.q.filter((question) =>
      (filters.course === undefined || question.c === filters.course)
      && (filters.level === undefined || question.l === filters.level)
      && (!filters.keyword || (question.text + question.o.join(' ')).toLowerCase().includes(filters.keyword.toLowerCase())))
    : []
  const rows = realMode ? [] : localRows
  const readableFilters = {
    course: courseCode
      ? courseUnavailable ? courseCode : `${course.id} – ${course.name}`
      : null,
    difficulty: filters.level === undefined ? null : t('difficulty.' + filters.level),
    contains: filters.keyword || null,
  }
  const filterView = {
    parser: 'deterministic-client-rules',
    recognized,
    courseUnavailable,
    relaxedDifficulty,
    filters: readableFilters,
  }
  const requestView = realMode
    ? requestSpec(lastIntent)
    : { source: 'local demo question array', serverRequest: false, localFilters: readableFilters }
  res.value = {
    rows, kw: filters.keyword || '', filters: readableFilters, relaxedDifficulty, courseUnavailable,
    hasLevel: filters.level !== undefined, unrecognized: !recognized,
    filterJson: JSON.stringify(filterView, null, 2), requestJson: JSON.stringify(requestView, null, 2),
    real: realMode, apiStatus: realMode && recognized && !courseUnavailable ? 'loading' : realMode ? 'idle' : 'ready',
    apiError: '', loadedCount: rows.length, serverTotal: rows.length, resultLimit: 100, hasMore: false,
  }
  S.nlKw = filters.keyword || query
}

/* Highlight safely as text segments; no v-html. */
function hl(text, keyword) {
  if (!keyword) return [{ t: text, m: false }]
  const re = new RegExp('(' + keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi')
  return text.split(re).map((part, i) => ({ t: part, m: i % 2 === 1 })).filter((part) => part.t)
}
const sample = (item) => { selectedSample = item; S.nl = item.label; run() }
const byKeyword = () => { S.f.q = S.nlKw; S.f.page = 1; router.push('/bank') }
</script>

<template>
  <div class="card">
    <h3>{{ $t('search.askNatural') }}</h3>
    <p class="mut">{{ $t('search.flow') }}</p>
    <div class="bar">
      <input id="nl" class="grow" :aria-label="$t('search.questionLabel')" :placeholder="$t('search.examplePlaceholder')" v-model="S.nl" @keydown.enter="run()">
      <button id="nl-btn" class="btn pri" :disabled="busy" @click="run()"><template v-if="busy"><i class="spin"></i>{{ $t('search.searching') }}</template><template v-else>{{ $t('search.analyzeAndSearch') }}</template></button>
    </div>
    <div class="chips"><button v-for="item in samples" :key="item.key" type="button" class="chip" @click="sample(item)">{{ item.label }}</button></div>
    <small>{{ $t('search.supportedPatterns') }}</small>
  </div>

  <div id="nlr">
    <div v-if="!res" class="empty-box"><p class="mut">{{ $t('search.placeholder') }}</p></div>
    <template v-else>
      <div class="cols search-explain">
        <section class="card" :aria-label="$t('search.step1')">
          <h3>{{ $t('search.step1') }}</h3>
          <div v-if="res.filters.course || res.filters.difficulty || res.filters.contains || res.relaxedDifficulty" class="filter-summary">
            <span v-if="res.filters.course" class="filter-pill"><b>{{ $t('search.filterCourse') }}:</b> {{ res.filters.course }}</span>
            <span v-if="res.filters.difficulty" class="filter-pill"><b>{{ $t('search.filterDifficulty') }}:</b> {{ res.filters.difficulty }}</span>
            <span v-if="res.filters.contains" class="filter-pill"><b>{{ $t('search.filterContains') }}:</b> “{{ res.filters.contains }}”</span>
            <span v-if="res.relaxedDifficulty" class="filter-pill filter-pill--notice">{{ $t('search.relaxedDifficulty') }}</span>
          </div>
          <p v-else class="mut">{{ $t('search.noActiveFilters') }}</p>
          <details class="search-technical">
            <summary>{{ $t('search.technicalDetails') }}</summary>
            <pre class="codeblock">{{ res.filterJson }}</pre>
          </details>
        </section>
        <section class="card" :aria-label="$t('search.step2')">
          <h3>{{ $t('search.step2') }}</h3>
          <p v-if="res.courseUnavailable" class="mut search-source">{{ $t('search.courseUnavailableNoRequest') }}</p>
          <p v-else-if="res.real && !res.unrecognized" class="mut search-source">{{ $t('search.fromSpring') }} <code>GET /admin/questions</code>.</p>
          <p v-else-if="res.real" class="mut search-source">{{ $t('search.noRequestSent') }}</p>
          <p v-else class="mut search-source">{{ $t('search.localDemo') }}</p>
          <details class="search-technical">
            <summary>{{ $t('search.technicalDetails') }}</summary>
            <pre class="codeblock">{{ res.requestJson }}</pre>
          </details>
        </section>
      </div>
      <div class="card">
        <p v-if="res.courseUnavailable" class="err" role="alert">{{ $t('search.courseUnavailable') }}</p>
        <p v-else-if="res.unrecognized" class="mut" role="status">{{ $t('search.unsupported') }}</p>
        <h3>{{ $t('search.step3Header', { n: res.rows.length }) }}</h3>
        <template v-if="res.real && res.apiStatus === 'ready' && !res.unrecognized && !res.courseUnavailable">
          <p class="mut search-result-scope">
            {{ $t(res.filters.difficulty ? 'search.resultScopeDifficulty' : 'search.resultScope', { shown: res.rows.length, loaded: res.loadedCount, total: res.serverTotal }) }}
          </p>
          <p v-if="res.hasMore" class="search-result-warning" role="note">{{ $t('search.moreResults', { limit: res.resultLimit }) }}</p>
        </template>
        <div v-if="res.apiError" class="search-error" role="alert">
          <p class="err">{{ res.apiError }}</p>
          <button class="btn sm" :disabled="busy" @click="run(res.relaxedDifficulty)">{{ $t('common.retry') }}</button>
        </div>
        <div v-if="res.rows.length" class="tw">
          <table>
            <thead><tr><th>{{ $t('common.code') }}</th><th>{{ $t('bank.content') }}</th><th>{{ $t('course.topics') }}</th><th>{{ $t('bank.level') }}</th></tr></thead>
            <tbody>
              <tr v-for="question in res.rows" :key="question.id" class="clickable" tabindex="0" @click="editQuestion(question.id)" @keydown.enter="editQuestion(question.id)">
                <td><b>{{ code(question) }}</b></td>
                <td><template v-for="(part, i) in hl(question.text, res.kw)" :key="i"><mark v-if="part.m">{{ part.t }}</mark><template v-else>{{ part.t }}</template></template></td>
                <td><b>{{ COURSES[question.c]?.id }}</b> · {{ COURSES[question.c]?.name }}<small>{{ topicName(question.c, question.tp) }}</small></td>
                <td><span class="b" :class="['ok', '', 'er'][question.l]">{{ $t('difficulty.' + question.l) }}</span></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-else-if="res.real && res.apiStatus === 'loading' && !res.courseUnavailable" class="empty-box" role="status">
          <i class="spin" aria-hidden="true"></i><p class="mut">{{ $t('search.searching') }}</p>
        </div>
        <div v-else-if="!res.apiError && !res.unrecognized && !res.courseUnavailable" class="empty-box">
          <p class="mut">{{ $t('search.noMatch') }}</p>
          <div class="bar">
            <button v-if="res.hasLevel" class="btn sm pri" @click="run(true)">{{ $t('search.difficultyRelax') }}</button>
            <button class="btn sm" @click="byKeyword">{{ $t('search.keywordSearch') }}</button>
          </div>
        </div>
        <div v-else-if="res.unrecognized || res.courseUnavailable" class="bar">
          <button class="btn sm" @click="byKeyword">{{ $t('search.keywordSearch') }}</button>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.search-explain{align-items:stretch}
.search-explain>.card{min-width:0}
.filter-summary{display:flex;flex-wrap:wrap;gap:.5rem}
.filter-pill{display:inline-flex;flex-wrap:wrap;align-items:baseline;gap:.25rem;padding:.35rem .65rem;border:1px solid var(--border);border-radius:999px;background:var(--tile);color:var(--text);font-size:var(--fs-sm);overflow-wrap:anywhere}
.filter-pill--notice{border-color:var(--warning-border);background:var(--warning-soft);color:var(--warning-strong)}
.search-technical{padding-top:.75rem;border-top:1px solid var(--border)}
.search-technical summary{color:var(--primary-ink);font-size:var(--fs-sm);font-weight:600;cursor:pointer}
.search-technical[open]{display:grid;gap:.65rem}
.search-technical .codeblock{max-height:18rem;white-space:pre-wrap;overflow-wrap:anywhere}
.search-source{margin:0;line-height:1.5;overflow-wrap:anywhere}
.search-result-scope{margin:.25rem 0 0;font-size:var(--fs-sm)}
.search-result-warning{margin:0;padding:.55rem .75rem;border:1px solid var(--warning-border);border-radius:var(--radius);background:var(--warning-soft);color:var(--warning-strong);font-size:var(--fs-sm)}
.search-error{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.75rem}
.search-error .err{min-width:0;overflow-wrap:anywhere}
@media(max-width:520px){.search-error{align-items:flex-start;flex-direction:column}}
</style>
