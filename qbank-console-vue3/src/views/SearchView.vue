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
let selectedSample = null, alive = true, lastIntent = {}
onBeforeUnmount(() => { alive = false })
const RULES = [[/java|spring|int3306/, 0], [/cơ sở dữ liệu|sql|mariadb|redis|int3202/, 1], [/mạng|http|rest|int3304/, 2], [/trí tuệ|llm|transformer|qwen|int3401/, 3], [/triết|bas1150/, 4]]

const useReal = () => S.dataMode === 'real'

function requestSpec(intent) {
  const params = { page: 0, size: 100, includeOptions: true }
  if (intent.keyword) params.q = intent.keyword
  if (intent.course !== undefined) {
    const subjectId = COURSES[intent.course]?.subjectId
    if (subjectId !== undefined && subjectId !== null) params.subjectId = subjectId
  }
  return {
    method: 'GET',
    endpoint: '/admin/questions',
    params: intent.recognized ? params : null,
    browserPostFilter: intent.level === undefined ? null : { difficulty: LV[intent.level], source: 'loaded page only' },
  }
}

function run(relax = false) {
  const displayed = (S.nl || '').trim(); if (!displayed) return
  const query = resolveSampleQuery(displayed, selectedSample)
  busy.value = true
  const stamp = sessionStamp()
  setTimeout(async () => {
    if (!alive || !sessionCurrent(stamp)) { busy.value = false; return }
    analyzeRules(query, relax)
    if (useReal() && lastIntent.recognized) await runReal(stamp)
    busy.value = false
  }, 180)
}

/** Ordinary QBank question-list API only; no worker nl_search request is made here. */
async function runReal(stamp) {
  const intent = lastIntent
  const spec = requestSpec(intent)
  try {
    const page = await qbankApi.listQuestions(spec.params)
    if (!alive || !sessionCurrent(stamp)) return
    const items = page?.content || []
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
    res.value = {
      ...res.value, rows, real: true,
      total: page?.totalElements ?? rows.length,
      requestJson: JSON.stringify({ ...spec, resultScope: 'difficulty filter applied in browser to this page' }, null, 2),
    }
    S.nlKw = intent.keyword || S.nl
  } catch (error) {
    if (!alive || !sessionCurrent(stamp)) return
    res.value = { ...res.value, real: false, apiError: error?.response?.data?.message || t('search.serverFallback') }
  }
}

function analyzeRules(query, relax) {
  const normalized = query.toLowerCase()
  const filters = {}
  RULES.forEach(([pattern, courseIndex]) => {
    if (filters.course === undefined && pattern.test(normalized)) filters.course = courseIndex
  })
  if (!relax) {
    filters.level = /khó/.test(normalized) ? 2
      : /dễ/.test(normalized) ? 0
        : /trung bình/.test(normalized) ? 1 : undefined
  }
  const keywordMatch = query.match(/chứa\s+[“"]?([^”"]+)[”"]?/i)
  if (keywordMatch) filters.keyword = keywordMatch[1].trim()
  const recognized = filters.course !== undefined || filters.level !== undefined || !!filters.keyword
  lastIntent = { ...filters, recognized }

  const rows = recognized
    ? S.q.filter((question) =>
      (filters.course === undefined || question.c === filters.course)
      && (filters.level === undefined || question.l === filters.level)
      && (!filters.keyword || (question.text + question.o.join(' ')).toLowerCase().includes(filters.keyword.toLowerCase())))
    : []
  const filterView = {
    parser: 'deterministic-client-rules',
    recognized,
    filters: {
      course: filters.course === undefined ? null : `${COURSES[filters.course].id} – ${COURSES[filters.course].name}`,
      difficulty: filters.level === undefined ? null : LV[filters.level],
      contains: filters.keyword || null,
    },
  }
  const requestView = useReal()
    ? requestSpec(lastIntent)
    : { source: 'local demo question array', serverRequest: false, localFilters: filterView.filters }
  res.value = {
    rows, kw: filters.keyword || '', hasLevel: filters.level !== undefined,
    unrecognized: !recognized, filterJson: JSON.stringify(filterView, null, 2),
    requestJson: JSON.stringify(requestView, null, 2), real: false,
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
      <button id="nl-btn" class="btn pri" :disabled="busy" @click="run()"><template v-if="busy"><i class="spin"></i>{{ $t('search.parsingRules') }}</template><template v-else>{{ $t('search.analyzeAndSearch') }}</template></button>
    </div>
    <div class="chips"><button v-for="item in samples" :key="item.key" type="button" class="chip" @click="sample(item)">{{ item.label }}</button></div>
    <small>{{ $t('search.supportedPatterns') }}</small>
  </div>

  <div id="nlr">
    <div v-if="!res" class="empty-box"><p class="mut">{{ $t('search.placeholder') }}</p></div>
    <template v-else>
      <div class="cols">
        <div class="card"><h3>{{ $t('search.step1') }}</h3><pre class="codeblock">{{ res.filterJson }}</pre><small>{{ $t('search.allowedFields') }}</small></div>
        <div class="card"><h3>{{ $t('search.step2') }}</h3><pre class="codeblock">{{ res.requestJson }}</pre><small>{{ $t('search.requestScope') }}</small></div>
      </div>
      <div class="card">
        <p v-if="res.unrecognized" class="mut" role="status">{{ $t('search.unsupported') }}</p>
        <h3>{{ $t('search.step3Header', { n: res.rows.length }) }}</h3>
        <p v-if="res.real" class="mut" style="margin:.15rem 0 .6rem;font-size:var(--fs-sm)">
          {{ $t('search.fromSpring') }} <code>GET /admin/questions</code>.
        </p>
        <p v-else-if="!useReal()" class="mut" style="margin:.15rem 0 .6rem;font-size:var(--fs-sm)">
          {{ $t('search.localDemo') }}
        </p>
        <p v-if="res.apiError" class="err" style="margin:.15rem 0 .6rem;font-size:var(--fs-sm)">{{ res.apiError }}</p>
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
        <div v-else-if="!res.unrecognized" class="empty-box">
          <p class="mut">{{ $t('search.noMatch') }}</p>
          <div class="bar">
            <button v-if="res.hasLevel" class="btn sm pri" @click="run(true)">{{ $t('search.difficultyRelax') }}</button>
            <button class="btn sm" @click="byKeyword">{{ $t('search.keywordSearch') }}</button>
          </div>
        </div>
        <div v-else class="bar">
          <button class="btn sm" @click="byKeyword">{{ $t('search.keywordSearch') }}</button>
        </div>
      </div>
    </template>
  </div>
</template>
