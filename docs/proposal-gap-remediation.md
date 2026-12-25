# Proposal-gap remediation status

**Reviewed:** 2026-12-10 (UTC) · **Branch:** `arena/6157512f-project-thesis-ntt`

This note supersedes the outdated feature-status tables in `docs/review-current-state.md` for the gaps listed below. It does not convert proposal hypotheses into results. The original request contained items 1–4; item 5 was blank and has not been inferred.

## 1. Natural-language search: scoped honestly as rule-based

The Vue search screen remains a small deterministic browser-side parser. This change did **not** claim or implement a Vue → Spring → AI-worker `nl_search` workflow. The worker has an `nl_search` task/parser, but the normal QBank list API path used by the Vue screen is not that workflow.

The UI now says this explicitly in all six supported locales and no longer fabricates a model-returned JSON/SQL pipeline. It shows the actual extracted rule filter and, in real mode, the ordinary `GET /admin/questions` request parameters. The parser recognizes configured subject aliases, the Vietnamese difficulty words `dễ` / `trung bình` / `khó`, and a phrase following `chứa`; other wording may be ignored. Subject and explicit keyword filters are sent to the QBank API. Difficulty is applied in the browser only to the loaded page (page 0, at most 100 rows), so results are deliberately not represented as a complete server-side semantic search. Unsupported requests do not trigger an LLM call.

**Status:** implemented scope clarification; end-to-end worker search remains unimplemented and is not claimed.

## 2. Moodle exchange: existing file flow only

The current UI communicates the implemented scope: manual Moodle XML file handling in the browser. XML is parsed client-side; in real mode, imported questions are sent to the QBank question-import API, not directly to a Moodle server. XML export is generated and downloaded in the browser. The page now states that direct Moodle Web Services synchronization, persistent Moodle connection profiles, and server-side exchange logs are not implemented.

JPA entity/repository scaffolding for Moodle profile/exchange tables exists, but the inspected runtime paths do not provide the corresponding profile/settings and exchange-log workflows. The code and UI therefore do not claim native Moodle integration or persistent exchange auditing.

**Status:** existing manual file flow retained and accurately labelled; native workflows/persistent settings/logs remain future work.

## 3. Evaluation data, annotation, execution, and results

`evaluation/README.md` records the proposal's 300-item distribution and DEV/TEST split, the consent/privacy requirements, annotation rules, independent labels, pre-adjudication Cohen's κ, expert adjudication, suggestion-safety review, metrics, bootstrap and McNemar procedure. `evaluation/tools/evaluate_proposal.py` validates inputs and writes metrics plus input hashes; `evaluation/tools/test_evaluate_proposal.py` tests that code using explicitly synthetic unit fixtures. `evaluation/tools/run_e1_baseline.py` and a Gradle JavaExec entry point provide an offline E1 prediction path.

No faculty-supplied, consented, expert-annotated 300-question dataset was available to add or score. It is intentionally not fabricated or committed; the private-data directory is ignored by Git. No proposal-data E1–E8 run or result is recorded. Synthetic demo metrics remain demo-only. The E1–E8 outcomes and all proposal thresholds remain **not measured / not achieved** until a valid dataset, annotations, execution records, and provenance are supplied and reviewed.

**Status:** protocol and evaluator scaffold added; dataset collection, annotation, actual runs, suggestion-safety review, and result records remain pending. No target is presented as achieved.

## 4. E1 rule baseline and Compose resource target

### E1

The production preflight now contains the proposal's three E1 rule families: a conservative exact Vietnamese syllable dictionary lookup, duplicate-choice detection, and option-length outlier detection. The length cue is explicitly defined as a choice at least 2× the median and at least 20 Unicode code points longer. The separate `checkE1()` path excludes additional production guards (empty fields and answer leakage) from E1 scoring. A pinned LibreOffice word list is included with the upstream GPL-2.0 notice and license.

The dictionary check only examines tokens with Vietnamese-specific letters/diacritics; it is not a full Hunspell implementation and does not suggest corrections. Names/domain terms can be flagged, while unaccented/missing-tone typos can be missed. Treat these as baseline alerts to score—not proof of error. E1 unit tests were added, but Java tests/build were **not run**: this sandbox has no JDK compiler, and the worker Gradle wrapper could not fetch Gradle 8.10.2 from `services.gradle.org` under the available network access. A runtime-only JRE is not sufficient; this note does not claim Java tests passed. The unit tests do not establish E1 quality.

### Compose

`deploy/README.md` now states that the development Compose configuration declares no container CPU/RAM limits and has no recorded representative resource measurement. `MaxRAMPercentage` is not a stack-level cap. Consequently, the proposal's aggregate `<26 GB` target is **unverified**, not met.

**Status:** E1 implementation and run harness added; full E1 experiment not run. Compose resource target documented as unverified; limits and measurement remain future work.

## 5. Canonical issue taxonomy and legacy data

The scored classes remain `spelling`, `grammar`, `logic`, and `distractor`; `grammar` is displayed as **“Ngữ pháp và diễn đạt”**. Reads from the worker, QBank APIs, the review UI, the Python evaluator, and the optional SQL confusion view normalize legacy `presentation` values to `grammar`. The `presentation` and `style` database codes/records are retained; `style` is forced to non-scoring, including when an older database still marks it evaluated. The idempotent `be-web-qbank/sql/2026-12-10-05-issue-taxonomy-compat.sql` aligns existing databases without deleting records.

Deployment scope was verified against `deploy/docker-compose.yml` and `deploy/backend/Dockerfile.ai`: the integrated Compose `ai_worker` builds `be-server-ai`; `server-ai-worker/` is the separate optional demo/sandbox worker for `ntt_demo_llm`, not the integrated deployment worker. The taxonomy compatibility changes are mirrored there to keep its demo API/evaluator consistent; no deployment wiring was changed.

The evaluator accepts legacy `presentation` columns/rows, merges duplicate binary labels with OR, rejects duplicate prediction cells after alias normalization, and ignores `style` for scoring. Unit tests cover alias handling and the legacy-style exclusion. The evaluator suite passes **8 tests**; the Vue taxonomy compatibility check, syntax check (**82 files**), and production build pass. The build retains Vite's existing large-chunk warning (about 556 kB minified main bundle). Java tests were added but remain unrun because there is no JDK compiler, and the Gradle wrapper cannot download its distribution under the current network access.

**Status:** taxonomy alignment implemented with compatibility reads; no data/results are invented.

## Files changed for this remediation

- Search truth-in-advertising: `qbank-console-vue3/src/views/SearchView.vue` and six locale files.
- Manual Moodle scope: `MoodleView.vue`, `ImportDialog.vue`, `CourseQuestionImport.vue`, six locale files.
- E1: `be-server-ai/.../RulePreflightChecker.java`, `VietnameseSpellingDictionary.java`, `AiResultParser.java`, unit tests, and `runE1Baseline` batch tooling.
- Evaluation scaffold/protocol: `evaluation/`.
- Taxonomy compatibility: `be-web-qbank/sql/2026-11-19-02-business-tables.sql`, `be-web-qbank/sql/2026-11-19-03-eval-tables.sql`, `be-web-qbank/sql/2026-12-10-05-issue-taxonomy-compat.sql`, QBank API utilities/tests, the integrated `be-server-ai/` worker, the optional demo `server-ai-worker/`, and QBank Console locale/mapping files.
- Deployment resource note: `deploy/README.md`.

Existing pending refresh-idempotency work in the mobile and Spring auth files has been left untouched.
