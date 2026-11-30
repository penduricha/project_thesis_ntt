<script setup>
import { reactive, ref, computed, nextTick } from 'vue'
import BaseModal from './BaseModal.vue'
import { t } from '../i18n/index.js'
import { COURSES, addCourse, updateCourse } from '../store.js'
import { validateSubject, normalizeSubjectName, cleanTopicName, validateTopicList } from '../services/subjectValidation.js'

const props = defineProps({ index: { type: Number, default: -1 } })
const emit = defineEmits(['close'])
const edit = props.index >= 0, old = edit ? COURSES[props.index] : null
const snapshot = edit ? { subjectId: old?.subjectId, updatedAt: old?.updatedAt } : null
const f = reactive({ id: old?.id || '', name: old?.name || '', dept: old?.dept || '', active: old ? old.active !== false : true })
const touched = reactive({ id: edit, name: false, dept: false })
let nextTopicId = 1
const chapterRows = ref([{ id: 0, value: '' }])
const topicErrors = computed(() => validateTopicList(chapterRows.value.map(row => row.value)))
const hasErrors = computed(() => Object.keys(errors.value).length > 0 || (!edit && (topicErrors.value.some(Boolean) || !chapterRows.value.some(row => cleanTopicName(row.value)))))
async function addChapter() {
  if (saving.value || chapterRows.value.length >= 100) return
  const id = nextTopicId++
  chapterRows.value.push({ id, value: '' }); dirty.value = true; apiError.value = ''
  await nextTick(); document.getElementById(`course-chapter-${id}`)?.focus()
}
async function removeChapter(index) {
  if (saving.value) return
  chapterRows.value.splice(index, 1); dirty.value = true; apiError.value = ''
  await nextTick()
  const row = chapterRows.value[Math.min(index, chapterRows.value.length - 1)]
  ;(row ? document.getElementById(`course-chapter-${row.id}`) : document.getElementById('add-course-chapter'))?.focus()
}
const saving = ref(false), dirty = ref(false), uncertain = ref(false), apiError = ref('')
const excludeIndex = computed(() => !edit ? -1 : snapshot?.subjectId == null ? props.index : COURSES.findIndex(c => c.subjectId === snapshot.subjectId))
const errors = computed(() => validateSubject({ ...f, edit }, COURSES, excludeIndex.value))
const invalid = key => touched[key] && !!errors.value[key]
function onCodeInput(event) { f.id = event.target.value; changed('id') }
function changed(key) { touched[key] = true; dirty.value = true; apiError.value = '' }
function cancel() { if (saving.value) return; if (dirty.value && !confirm(t('validation.discard'))) return; emit('close') }
async function submit() {
  if (saving.value || uncertain.value || hasErrors.value) return
  saving.value = true; apiError.value = ''
  try {
    const d = { id: f.id, name: normalizeSubjectName(f.name), dept: f.dept.trim(), active: f.active }
    const result = edit ? await updateCourse(props.index, d, snapshot) : await addCourse({ ...d, topics: chapterRows.value.map(row => cleanTopicName(row.value)).filter(Boolean) })
    if (result?.ok) { dirty.value = false; emit('close') }
    else if (!result?.abandoned) { apiError.value = result?.message || t('subject.saveFailed'); uncertain.value = !!result?.uncertain }
  } catch { apiError.value = t('subject.saveUncertain'); uncertain.value = true }
  finally { saving.value = false }
}
</script>

<template>
  <BaseModal :title="edit ? $t('course.editTitle') : $t('course.addTitle')" :dirty="dirty" :locked="saving" @close="emit('close')">
    <label>{{ $t('course.code') }} <span style="color:var(--danger-strong)">*</span>
      <input id="f-cid" maxlength="30" :placeholder="$t('course.exampleCode')" autocomplete="off" :value="f.id" :disabled="saving" :class="{ invalid: invalid('id') }" :aria-invalid="invalid('id') ? 'true' : null" aria-describedby="subject-code-hint subject-code-error" @input="onCodeInput" @blur="touched.id = true">
      <small id="subject-code-hint">{{ $t('subject.codeHint') }}</small>
      <small v-if="invalid('id')" id="subject-code-error" class="fe" role="alert">{{ $t(errors.id) }}</small>
    </label>
    <label>{{ $t('course.name') }} <span style="color:var(--danger-strong)">*</span>
      <input id="f-cn" maxlength="200" :placeholder="$t('course.exampleName')" autocomplete="off" v-model="f.name" :disabled="saving" :data-af="edit ? '' : undefined" :class="{ invalid: invalid('name') }" :aria-invalid="invalid('name') ? 'true' : null" aria-describedby="subject-name-hint subject-name-error" @input="changed('name')" @blur="touched.name = true">
      <small id="subject-name-hint">{{ $t('subject.nameHint') }}</small>
      <small v-if="invalid('name')" id="subject-name-error" class="fe" role="alert">{{ $t(errors.name) }}</small>
    </label>
    <label>{{ $t('course.description') }}
      <textarea id="f-cdept" rows="3" maxlength="500" :placeholder="$t('course.descPlaceholder')" v-model="f.dept" :disabled="saving" :class="{ invalid: invalid('dept') }" :aria-invalid="invalid('dept') ? 'true' : null" aria-describedby="subject-description-error" @input="changed('dept')" @blur="touched.dept = true"></textarea>
      <small id="f-dlen" style="text-align:right;margin-top:.25rem">{{ f.dept.length }}/500</small>
      <small v-if="invalid('dept')" id="subject-description-error" class="fe" role="alert">{{ $t(errors.dept) }}</small>
    </label>
    <section v-if="!edit" class="chapter-fields" aria-labelledby="course-chapters-label" aria-describedby="course-chapters-hint">
      <div class="chapter-fields__heading">
        <div>
          <h4 id="course-chapters-label">{{ $t('course.chaptersOptional') }}</h4>
          <p id="course-chapters-hint">{{ $t('course.chaptersHint') }}</p>
        </div>
      </div>
      <div v-for="(row, index) in chapterRows" :key="row.id" class="chapter-fields__row">
        <div class="chapter-fields__input">
          <label :for="`course-chapter-${row.id}`">{{ $t('course.chapterNumber', { n: index + 1 }) }}</label>
          <div class="chapter-fields__control">
            <input :id="`course-chapter-${row.id}`" maxlength="150" autocomplete="off"
                   :placeholder="$t('course.chapterPlaceholder', { n: index + 1 })" v-model="row.value"
                   :disabled="saving" :class="{ invalid: topicErrors[index] }"
                   :aria-invalid="topicErrors[index] ? 'true' : null"
                   :aria-describedby="topicErrors[index] ? `course-chapter-error-${row.id}` : 'course-chapters-hint'"
                   @input="dirty = true; apiError = ''">
            <button type="button" class="btn chapter-fields__remove" :disabled="saving"
                    :aria-label="$t('course.removeChapter', { n: index + 1 })" @click="removeChapter(index)">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M18 6 6 18M6 6l12 12"/></svg>
            </button>
          </div>
          <small v-if="topicErrors[index]" :id="`course-chapter-error-${row.id}`" class="fe" role="alert">{{ $t(topicErrors[index]) }}</small>
        </div>
      </div>
      <button id="add-course-chapter" type="button" class="btn pri chapter-fields__add" :disabled="saving || chapterRows.length >= 100" @click="addChapter">
        {{ $t('course.addChapter') }}
      </button>
      <small v-if="chapterRows.length >= 100">{{ $t('course.chaptersLimit') }}</small>
    </section>
    <label class="qall"><input type="checkbox" id="f-cact" v-model="f.active" :disabled="saving" @change="dirty = true"> {{ $t('tfa.active') }}</label>
    <p v-if="apiError" id="f-e" class="err" role="alert">{{ apiError }}</p>
    <template #footer>
      <button class="btn" :disabled="saving" @click="cancel">{{ $t('common.cancel') }}</button>
      <button class="btn pri" :disabled="saving || uncertain || hasErrors" @click="submit">{{ saving ? $t('common.saving') : edit ? $t('course.update') : $t('course.saveCourse') }}</button>
    </template>
  </BaseModal>
</template>

<style scoped>
.chapter-fields { display: flex; flex-direction: column; gap: .75rem; }
.chapter-fields__heading h4 { margin: 0; }
.chapter-fields__heading p { margin: .25rem 0 0; color: var(--text-muted); font-size: .875rem; line-height: 1.45; }
.chapter-fields__input { min-width: 0; }
.chapter-fields__input label { display: block; margin-bottom: .35rem; }
.chapter-fields__control { display: flex; align-items: stretch; gap: .625rem; }
.chapter-fields__control input { flex: 1; width: 100%; min-width: 0; height: 2.75rem; }
.chapter-fields__input small { display: block; margin-top: .3rem; }
.chapter-fields__remove { flex: 0 0 2.875rem; width: 2.875rem; padding: 0; }
.chapter-fields__remove svg { width: 1.125rem; height: 1.125rem; }
.chapter-fields__add { align-self: flex-start; }
</style>
