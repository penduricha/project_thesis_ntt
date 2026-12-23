# Thesis evaluation: data, annotation, and reproducible scoring

## Evidence status (do not overstate)

- The 300-question, expert-annotated dataset described in the proposal is **not present in this repository**. It must be collected with faculty consent; question content and annotation files should remain in approved, access-controlled storage, not Git.
- No E1–E8 thesis experiment was run from the proposal dataset in this change. `evaluation/results/` contains no thesis result. The JSON template is not a run record.
- `server-ai-worker/src/main/resources/demo/` contains synthetic demonstration data; it is not a substitute for expert labels, a held-out test set, or annotation agreement.
- E1 code now has a reproducible offline runner. It has unit tests only; these do not establish accuracy or meet any proposal target.
- All proposal thresholds remain hypotheses/targets until a valid run record references approved human annotations, execution artifacts, and input hashes.

## Proposed 300-item sample (proposal §4.1.1 / Table 4.1)

| Primary sampling group | Natural questions | Controlled injected variants | Total | DEV | TEST |
|---|---:|---:|---:|---:|---:|
| Clean / no issue | 90 | 0 | 90 | 30 | 60 |
| Spelling | 15 | 30 | 45 | 15 | 30 |
| Grammar / expression | 20 | 25 | 45 | 15 | 30 |
| Stem–answer logic | 20 | 40 | 60 | 20 | 40 |
| Poor distractor | 30 | 30 | 60 | 20 | 40 |
| **Total** | **175** | **125** | **300** | **100** | **200** |

The proposal also targets two different courses with 150 items each. These are planning quotas and may need documented adjustment to the available, consented source material. `--strict-proposal` checks the table above and the two-course quota; without that flag, the evaluator accepts smaller fixtures for software tests. Every item needs one primary sampling group for stratification, while annotations may include more than one issue label.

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
- **E2–E4:** model modes/prompting exist in the worker, but no DEV selection or locked TEST experiment was recorded here.
- **E5–E7:** no comparable model/runtime, stability, or concurrency experiment with recorded TEST evidence is present here.
- **E8:** the UI path is currently deterministic rule-based search, not connected to the worker `nl_search` task. No 50-query gold set or accuracy result is recorded.

No E1–E8 outcome or proposal threshold is marked achieved in this repository by this evaluation scaffold.
