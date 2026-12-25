const STORAGE_KEY = 'qbank-ui-preferences-v1'
const DEFAULTS = Object.freeze({ notifyTasks: true, confirmDelete: true })
const KEYS = Object.keys(DEFAULTS)

function normalized(value) {
  const result = { ...DEFAULTS }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return result
  for (const key of KEYS) {
    if (typeof value[key] === 'boolean') result[key] = value[key]
  }
  return result
}

/** Read the small, non-sensitive UI preferences from this browser only. */
export function loadUiPreferences(storage) {
  try {
    const target = storage === undefined ? globalThis.localStorage : storage
    const raw = target?.getItem(STORAGE_KEY)
    return raw ? normalized(JSON.parse(raw)) : { ...DEFAULTS }
  } catch {
    // Private browsing policies, disabled storage, or malformed saved JSON fall back safely.
    return { ...DEFAULTS }
  }
}

/** Persist only the known boolean preferences; never place account or question data here. */
export function saveUiPreferences(value, storage) {
  try {
    const target = storage === undefined ? globalThis.localStorage : storage
    if (!target || typeof target.setItem !== 'function') return false
    target.setItem(STORAGE_KEY, JSON.stringify(normalized(value)))
    return true
  } catch {
    // The current session can still use the selected value; caller reports it was not persisted.
    return false
  }
}
