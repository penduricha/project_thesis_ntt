# Thesis evaluation: data, annotation, and reproducible scoring

## Evidence status (do not overstate)

- The 300-question, expert-annotated dataset described in the proposal is **not present in this repository**. It must be collected with faculty consent; question content and annotation files should remain in approved, access-controlled storage, not Git.
- No E1–E8 thesis experiment was run from the proposal dataset in this change. `evaluation/results/` contains no thesis result. The JSON template is not a run record.
- `server-ai-worker/src/main/resources/demo/` contains synthetic demonstration data; it is not a substitute for expert labels, a held-out test set, or annotation agreement.
- E1 code now has a reproducible offline runner. It has unit tests only; these do not establish accuracy or meet any proposal target.
- All proposal thresholds remain hypotheses/targets until a valid run record references approved human annotations, execution artifacts, and input hashes.

## Proposed 300-item sample (proposal §4.1.1 / Table 4.1)

| Primary sampling group | Course 1 | Course 2 | Natural questions | Controlled injected variants | Total | DEV | TEST |
|---|---:|---:|---:|---:|---:|---:|---:|
| Clean / no issue | 45 | 45 | 90 | 0 | 90 | 30 | 60 |
| Spelling | 22 | 23 | 15 | 30 | 45 | 15 | 30 |
| Grammar / expression | 23 | 22 | 20 | 25 | 45 | 15 | 30 |
| Stem–answer logic | 30 | 30 | 20 | 40 | 60 | 20 | 40 |
| Poor distractor | 30 | 30 | 30 | 30 | 60 | 20 | 40 |
| **Total** | **150** | **150** | **175** | **125** | **300** | **100** | **200** |

`--strict-proposal` checks every Table 4.1 margin, including the exact course × primary-group cells above, DEV/TEST × group quotas, natural/injected counts, and two 150-item course totals. Since the course IDs are opaque, it accepts either mapping of the two course columns to the two IDs. These are planning quotas and may need documented adjustment to the available, consented source material; a documented deviation must not be labelled a strict match. Without `--strict-proposal`, the evaluator accepts smaller fixtures for software tests. Every item needs one primary sampling group for stratification, while annotations may include more than one issue label.

## Collection and annotation protocol

1. Obtain written permission from instructors for questions from at least two courses. Exclude upcoming or restricted examination content. Assign opaque `item_id`, `course_id`, and `source_group_id`; keep the identity/key map outside this repository. Record whether a question is natural or an intentionally injected variant. Never put credentials, student data, live exam questions, or private Moodle URLs in run metadata.
2. Build controlled variants only from a confirmed clean source question. Inject one prespecified primary flaw per variant and preserve the same `source_group_id` as its source. Put all versions of a source group in the same DEV or TEST split. Lock the stratified split before model runs; do not use TEST examples in prompts or tuning.
3. A subject instructor verifies `correct_label` before logic annotation. Each question has exactly four non-empty options (A–D) and one correct answer.
4. Two trained annotators independently mark each of the four binary labels for every question: `spelling`, `grammar`, `logic`, and `distractor`. They work from the same codebook, do not see model output or each other's labels, and record an evidence span plus a short rationale in `evidence_json` where applicable.
   - **Spelling:** a Vietnamese orthographic/typographical error in the stem or an option (including tone/diacritic errors); do not treat specialist vocabulary or an unfamiliar name alone as an error.
   - **Grammar / expression:** grammatical or wording defect that impairs correctness, clarity, or unambiguous interpretation; stylistic preference alone is not enough.
   - **Logic:** inconsistency between the stem, options, and instructor-verified answer; ambiguity or absence of a uniquely defensible correct answer.
   - **Distractor:** an option is duplicated, implausible, overlapping/equivalent to the key, or otherwise fails to function as a credible incorrect alternative. Record the reason; option length alone is a cue, not proof of an error.
5. Calculate binary Cohen's kappa for each category across all 300 items **before** adjudication. The proposal target is κ ≥ 0.70 per category. If a category misses the target, review examples, revise the codebook, retrain, and relabel according to the protocol; report the initial value and any re-annotation rather than hiding it.
6. A third subject expert adjudicates disagreements and writes `adjudicated-gold.csv`. Retain both raw annotator files and the adjudication audit trail in restricted storage. Do not derive gold by majority vote without expert review.
7. For every true-positive model alert, two subject experts independently and blindly assess the suggested edit. A safe suggestion must preserve the verified answer, intended meaning, and four-option format. A third expert adjudicates disagreement. Keep those suggestion-quality judgements separately; the scoring script below measures detection labels only.
8. Report natural and injected questions separately, alongside counts. Report the exact inclusion/exclusion flow, missing/invalid records, category counts, and any deviations from Table 4.1.

## Local file schemas

Copy the empty headers in `evaluation/templates/` to a private data directory (ignored by Git):

- `manifest.csv`: `item_id,source_group_id,course_id,split,sampling_group,source_kind,stem,option_a,option_b,option_c,option_d,correct_label`
- one file per annotator: `item_id,annotator_id,spelling,grammar,logic,distractor,evidence_json` (labels are `0`/`1`; use pseudonymous, stable annotator IDs. Every row in a file must use one ID, and the two annotator files must have distinct IDs.)
- `adjudicated-gold.csv`: one row per item, with the four final binary issue labels
- `predictions.csv`: one row for every selected item × issue class, including explicit zero predictions
- run metadata: copy `run-metadata.example.json`, replace every placeholder, and record scenario/configuration/hardware/runtime details. Do not copy secrets or private endpoints.

`source_group_id` prevents leakage across splits. The evaluator rejects missing/duplicate item labels, missing prediction cells, invalid binary labels, invalid answer keys, empty stems/options, split leakage, and (with `--strict-proposal`) quota deviations. For backward compatibility, a legacy `presentation` annotation column or prediction row is normalized to `grammar`; if both forms are present, binary labels are merged with OR and duplicate prediction cells are rejected. Legacy `style` columns/rows are ignored and never scored. New templates and outputs use `grammar`. For AI runs, record at minimum the model and digest, runtime/Ollama version, prompt/config version, temperature, seed, `num_ctx`, `num_predict`, concurrency, hardware, and run start/end times in metadata. The evaluator records SHA-256 hashes of input files in its JSON result.

## E1 baseline execution

E1 is isolated from the extra empty-field and answer-leak production guards. It contains only the three proposal rules: conservative Vietnamese dictionary lookup, duplicate choices, and an extreme option-length cue. The current length heuristic flags a longest option only when it is at least 2× the median length and at least 20 Unicode code points longer. The dictionary checker only considers tokens containing Vietnamese-specific letters/diacritics; it is exact syllable membership, not Hunspell correction. Unknown words can be names or domain terms, and missing-diacritic/unaccented errors can be missed. Treat findings as candidate alerts, not truth.

The pinned word list is GPL-2.0; its notice and full license are in `be-server-ai/src/main/resources/dictionaries/`. Review licensing obligations for any redistribution of the worker/image.

After putting the approved manifest and labels in private storage, run:

```bash
python3 evaluation/tools/run_e1_baseline.py \
  --manifest evaluation/private-data/manifest.csv \
  --split TEST \
  --out evaluation/private-data/E1-test-predictions.csv
```

This requires JDK 17+ and the `be-server-ai` Gradle wrapper/dependencies. The command creates rule predictions only; it does not produce evaluation metrics or expert results.

## E2–E4: DEV few-shot, isolated preflight, and run provenance

`be-server-ai` provides the opt-in `thesis-eval` Spring profile. It disables `rule_preflight`, defaults to `question_check_mode=zero`, and uses `num_ctx=4096` for both question checks and `nl_search`. The normal deployment profile still has its production settings; do not treat Java defaults or deploy configuration as evidence that a particular runtime used them. For a k=3 or k=5 run, explicitly set `question_check_mode=few` or `few_cot`, `few_shot_source=dev-file`, the requested `few_shot_count`, and the file path visible to the worker process. The profile fails if a requested k is unavailable; it never clamps k or falls back to built-in examples.

The experiment file is prepared only from curator-supplied DEV item IDs and output objects. This tool does not generate a dataset, annotations, gold labels, adjudication, model predictions, or metrics:

```bash
python3 evaluation/tools/prepare_dev_few_shot.py \\
  --manifest evaluation/private-data/manifest.csv \\
  --spec evaluation/private-data/dev-few-shot-spec.json \\
  --count 3 \\
  --out evaluation/private-data/dev-few-shot-k3.json
```

Use `--count 5` for k=5. The private spec must contain exactly k selected IDs and expert-curated question-check outputs. The preparer checks each ID against the manifest, rejects TEST rows and repeated source groups, copies the actual manifest input fields (not question text supplied in the spec), validates the output schema, maps legacy `presentation` to `grammar`, and embeds the manifest SHA-256. `evaluation/templates/dev-few-shot-spec.example.json` is empty; no DEV selections or labels were created here. Keep both files in restricted storage (`evaluation/private-data/` is ignored by Git).

For a directly launched worker, activate the profile and pass the environment values to the Java process (the example values below describe configuration, not an executed run):

```bash
export SPRING_PROFILES_ACTIVE=thesis-eval
export AI_LLM_QUESTION_CHECK_MODE=few
export AI_LLM_FEW_SHOT_COUNT=3
export AI_LLM_FEW_SHOT_SOURCE=dev-file
export AI_LLM_FEW_SHOT_FILE=/restricted/path/dev-few-shot-k3.json
export AI_OLLAMA_NUM_CTX=4096
```

For Compose, use the opt-in `deploy/docker-compose.thesis-eval-fewshot.yml` overlay and set `AI_LLM_FEW_SHOT_HOST_FILE` to the approved private file; it mounts the file read-only at `/run/ai-eval/dev-few-shot.json`. The `AI_LLM_QUESTION_CHECK_MODE` and `AI_LLM_FEW_SHOT_COUNT` values select E3/E4 and k; the overlay defaults are `few` and `3`.

The worker task `params_json` records the selected mode, preflight flag, k, source, opaque DEV item/source-group IDs, manifest hash, and a per-task prompt SHA-256. The prompt hash includes the current question, so treat task records as restricted data. For E2 (`zero`), no few-shot file is loaded. E1 remains a separate offline rule run. The normal built-in examples are retained for deployment compatibility but have no DEV provenance and must not be used as E3 examples.

The proposal specifies `num_ctx=4096` for comparisons. If a real k=5 prompt demonstrably exceeds that context, an 8192 exception must be applied consistently to every compared scenario and recorded; `AI_OLLAMA_NUM_CTX` controls both worker task types. Configuration alone does not prove the runtime value or show that a prompt fit within context.

## Performance and Compose resource harnesses (not results)

`evaluation/tools/benchmark_ai_worker.py` can submit a private input file to a trusted internal worker, poll task completion, and record client wall time plus worker inference/config/provenance fields. It deliberately stores no question text, model result, labels, or detection metrics. It requires `AI_INTERNAL_TOKEN` in the process environment and an explicit `--acknowledge-private-worker` flag. Run it only against the approved private worker, write artifacts to restricted storage, and compare `--max-inflight` values only in a controlled run with a documented configuration. It has not been run here and does not establish E5, a latency target, or model quality.

For Compose, see the read-only snapshot harness and the explicit limit/measurement caveat in `deploy/README.md`. It samples current Docker stats; it is not a peak or concurrent-load benchmark. The Compose resource target remains unverified.

## E8 integration boundary

The current SearchView path is deterministic and browser-only. The worker supports `nl_search`, but the existing question-check job routes use database-backed `SubjectScope` and require a related question for lecturer access. Sending an unscoped search task from the browser or exposing the worker directly would bypass that boundary. This change therefore does **not** connect E8. A safe connection needs a QBank server endpoint that derives the actor's allowed subjects from the database, constrains the catalog and final question query to that scope, and authorizes task/result polling independently of UI-supplied IDs. No E8 query set, execution, or result is created here.

## Metrics / run

The standard-library evaluator computes per-class TP/FP/FN/TN, Precision, Recall and F1; four-class Macro-F1; pooled Micro-F1; clean-question false-alarm rate with Wilson 95% interval; binary Cohen's κ per class before adjudication; natural/injected breakdown; and a 95% Macro-F1 bootstrap interval resampling `source_group_id` clusters (default 1,000 replicates). When `--compare-predictions` is supplied it also calculates paired-group bootstrap CI for the Macro-F1 difference and two-sided exact McNemar tests on paired item×issue correctness decisions.

Example after a real, adjudicated run:

```bash
python3 evaluation/tools/evaluate_proposal.py \
  --manifest evaluation/private-data/manifest.csv \
  --annotator-a evaluation/private-data/annotator-a.csv \
  --annotator-b evaluation/private-data/annotator-b.csv \
  --adjudicated-gold evaluation/private-data/adjudicated-gold.csv \
  --predictions evaluation/private-data/E1-test-predictions.csv \
  --metadata evaluation/private-data/E1-test-run-metadata.json \
  --split TEST --strict-proposal \
  --bootstrap-iterations 1000 --seed 42 \
  --out evaluation/results/E1-test.json
```

Use a fresh, unique `run_id` and actual metadata for each scenario/split. Keep DEV tuning runs distinct from the locked TEST run. Store model outputs, the approved data version, the adjudication trail, and the generated JSON together in controlled storage. A result JSON alone does not prove that labels were expert-validated or that a run followed protocol; review provenance before reporting it.

## E1–E8 status

- **E1:** implementation and offline batch runner exist; unit tests are not dataset execution. No proposal-dataset result is recorded.
- **E2–E4:** the opt-in profile now separates rule preflight and can load k=3/k=5 examples with DEV provenance; no DEV selection, locked TEST execution, or threshold result was recorded here.
- **E5–E7:** no comparable model/runtime, stability, or concurrency experiment with recorded TEST evidence is present here.
- **E8:** the UI path remains deterministic rule-based search. Worker connection is deliberately deferred until a server-side subject-scoped task/result path is implemented. No 50-query gold set or accuracy result is recorded.

No E1–E8 outcome or proposal threshold is marked achieved in this repository by this evaluation scaffold.
