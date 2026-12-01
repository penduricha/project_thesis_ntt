<script setup>
import { ref, computed, nextTick } from 'vue'
import BaseModal from './BaseModal.vue'
import { COURSES, S, isUiAdmin, loadQuestions, renameTopic, sessionCurrent, sessionStamp, topicNeedsRefresh, toast, useRealApi } from '../store.js'
import { cleanTopicName, validateTopicList } from '../services/subjectValidation.js'
import { t } from '../i18n/index.js'

const props = defineProps({ ci: Number })
const emit = defineEmits(['close'])
const initial = COURSES[props.ci]
const subjectId = initial?.subjectId
const title = initial ? t('topics.title', { id: initial.id, name: initial.name }) : ''
const stamp = sessionStamp()
const rows = ref([])
const editing = ref(null), draft = ref(''), error = ref(''), notice = ref('')
const busy = ref(false), needsRefresh = ref(topicNeedsRefresh(subjectId))
const canEdit = computed(() => useRealApi() && isUiAdmin() && S.dataMode === 'real' && subjectId != null)
const dirty = computed(() => editing.value !== null && draft.value !== rows.value.find(r => r.key === editing.value)?.name)

function syncRows() {
  const course = subjectId == null ? COURSES[props.ci] : COURSES.find(c => c.subjectId === subjectId)
  if (!course) return false
  rows.value = course.topics.map((name, i) => ({ key: course.topicIds[i] ?? `demo-${i}`, id: course.topicIds[i], name }))
  return true
}
syncRows()
async function edit(row) {
  if (!canEdit.value || busy.value || needsRefresh.value || row.id == null) return
  editing.value = row.key; draft.value = row.name; error.value = ''; notice.value = ''
  await nextTick()
  document.getElementById(`topic-edit-${row.key}`)?.focus()
}
function cancel() { editing.value = null; draft.value = ''; error.value = '' }
function close() {
  if (dirty.value && !window.confirm(t('validation.discard'))) return
  emit('close')
}
async function save(row) {
  if (busy.value || editing.value !== row.key || needsRefresh.value || !canEdit.value) return
  const value = cleanTopicName(draft.value)
  if (!value) { error.value = t('topics.nameRequired'); return }
  const names = rows.value.map(r => r.key === row.key ? value : r.name)
  const index = rows.value.findIndex(r => r.key === row.key)
  // Duplicate validation reports the later row; check against all other rows as well.
  if (rows.value.some(r => r.key !== row.key && cleanTopicName(r.name).toLowerCase() === value.toLowerCase())) {
    error.value = t('topics.duplicate'); return
  }
  const invalid = validateTopicList(names)[index]
  if (invalid) { error.value = t(invalid); return }
  if (value === row.name) { cancel(); return }
  busy.value = true; error.value = ''; notice.value = ''
  try {
    const result = await renameTopic(subjectId, row.id, row.name, value)
    if (!sessionCurrent(stamp) || result.abandoned) return
    if (result.refresh) needsRefresh.value = true
    if (!result.ok) { error.value = result.message || t('topics.saveFailed'); return }
    editing.value = null; draft.value = ''
    if (!result.refresh && !syncRows()) { needsRefresh.value = true; notice.value = t('topics.reloadRequired'); return }
    notice.value = result.message || t('topics.renamed')
    if (!result.refresh) toast(t('topics.renamed'), 'ok')
  } finally { busy.value = false }
}
async function reload() {
  if (busy.value) return
  busy.value = true; error.value = ''; notice.value = ''
  try {
    const ok = await loadQuestions()
    if (!sessionCurrent(stamp)) return
    if (!ok || !syncRows()) { needsRefresh.value = true; error.value = t('topics.reloadFailed'); return }
    needsRefresh.value = false; cancel(); notice.value = t('topics.reloaded')
  } finally { busy.value = false }
}
</script>

<template>
  <BaseModal :title="title" :dirty="dirty" :locked="busy" footer-style="grid-template-columns:1fr" @close="emit('close')">
    <p class="topic-intro">{{ $t('topics.editHint') }}</p>
    <p v-if="!canEdit" class="topic-info" role="status">{{ $t('topics.realOnly') }}</p>
    <div v-if="needsRefresh" class="topic-info" role="status">
      <span>{{ $t('topics.reloadRequired') }}</span>
      <button type="button" class="btn sm" :disabled="busy" @click="reload">{{ $t('topics.reload') }}</button>
    </div>
    <p v-if="notice" class="topic-notice" role="status">{{ notice }}</p>
    <p v-if="error && editing === null" class="fe" role="alert">{{ error }}</p>
    <div v-if="rows.length" class="topic-list-mgr">
      <div v-for="(row, idx) in rows" :key="row.key" class="topic-row">
        <label :for="`topic-edit-${row.key}`">{{ $t('course.chapterNumber', { n: idx + 1 }) }}</label>
        <div class="topic-controls">
          <input :id="`topic-edit-${row.key}`" :value="editing === row.key ? draft : row.name" maxlength="150" autocomplete="off"
                 :disabled="editing !== row.key || busy || needsRefresh" :aria-invalid="editing === row.key && error ? 'true' : null"
                 :aria-describedby="editing === row.key && error ? 'topic-edit-error' : null"
                 @input="draft = $event.target.value; error = ''" @keydown.enter.prevent.stop="save(row)">
          <template v-if="editing === row.key">
            <button type="button" class="btn pri sm" :disabled="busy || needsRefresh" @click="save(row)">{{ busy ? $t('topics.saving') : $t('common.save') }}</button>
            <button type="button" class="btn sm" :disabled="busy" @click="cancel">{{ $t('common.cancel') }}</button>
          </template>
          <button v-else type="button" class="btn sm" :disabled="!canEdit || busy || needsRefresh || editing !== null || row.id == null" @click="edit(row)">{{ $t('common.edit') }}</button>
        </div>
        <small v-if="editing === row.key && error" id="topic-edit-error" class="fe" role="alert">{{ error }}</small>
      </div>
    </div>
    <p v-else class="topic-info">{{ $t('topics.empty') }}</p>
    <template #footer><button type="button" class="btn pri" :disabled="busy" @click="close">{{ $t('common.done') }}</button></template>
  </BaseModal>
</template>

<style scoped>
.topic-intro { color: var(--text-muted); line-height: 1.5; margin: 0 0 1rem; }
.topic-list-mgr { display: flex; flex-direction: column; gap: 1rem; }
.topic-row label { display: block; margin-bottom: .35rem; font-weight: 600; }
.topic-controls { display: flex; align-items: stretch; gap: .5rem; }
.topic-controls input { flex: 1 1 auto; min-width: 0; width: 100%; }
.topic-controls input:disabled { opacity: 1; color: var(--text-muted); cursor: default; }
.topic-controls button { flex: 0 0 auto; }
.topic-row small { display: block; margin-top: .35rem; }
.topic-info { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: .5rem; margin: 0 0 1rem; line-height: 1.5; color: var(--text-muted); }
.topic-notice { margin: 0 0 1rem; color: var(--primary-ink); }
@media (max-width: 480px) { .topic-controls { flex-wrap: wrap; } .topic-controls input { flex-basis: 100%; } }
</style>
