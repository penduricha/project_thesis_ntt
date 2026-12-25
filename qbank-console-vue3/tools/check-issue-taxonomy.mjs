import assert from 'node:assert/strict'
import { canonicalIssueType, suggestionsToUi } from '../src/api/mappers.js'

assert.equal(canonicalIssueType('presentation'), 'grammar')
assert.equal(canonicalIssueType(' Presentation '), 'grammar')
assert.equal(canonicalIssueType('style'), 'style')

const question = { id: 7, text: 'This phrase is unclear?', o: ['A', 'B', 'C', 'D'] }
const ui = suggestionsToUi([{
  issueType: 'presentation',
  issueLabel: 'Trình bày / diễn đạt (legacy)',
  targetField: 'stem',
  originalText: 'phrase',
  spanStart: 5,
  spanEnd: 11,
  proposedText: 'wording',
  explanation: 'Diễn đạt cần rõ hơn.',
  suggestedDifficulty: 3,
}], question, 'task-legacy')

assert.equal(ui.tx, 'This wording is unclear?')
assert.deepEqual(ui.is, [{ k: 'grammar', d: 'Diễn đạt cần rõ hơn.' }])
console.log('Issue taxonomy frontend compatibility checks passed')
