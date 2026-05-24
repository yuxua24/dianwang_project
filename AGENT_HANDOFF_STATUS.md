# HyperRAG Agent Handoff Status

Last updated: 2026-04-27

## Scope

This handoff note tracks the current paper-oriented HyperRAG incremental
experiment line.

Active mainline:

- `pathology-static`

Historical / not current mainline:

- Wikipedia revision experiments
  - These are no longer the default workflow because the revision dataset and
    question design created too much noise for the current paper goal.

Next generalization line:

- `neurology`
- one additional low-cost dataset, currently `multihop-rag` is preferred

## Current Goal

Use the already-built pathology libraries and judged answer outputs to support a
paper-ready main comparison and ablation on `pathology-static`:

1. `rules_v1`
2. `stage1`
3. original HyperRAG `full_rebuild`
4. no-aggregation / direct-insert weak baseline when implemented

Then run generalization experiments where `rules_v1` is compared directly
against `full_rebuild` across datasets and answer models. `stage1` is mainly a
pathology ablation baseline and is not required on every generalization dataset
unless extra budget is available.

## Paper Experiment Logic

The current experiment design separates ablation from generalization.

- Main ablation:
  - dataset: `pathology-static`
  - methods: `rules_v1`, `full_rebuild`, `stage1`, and no-aggregation /
    direct-insert weak baseline when implemented
  - purpose: test whether the low-order hyperedge maintenance rules are useful
- Cross-dataset generalization:
  - datasets: `pathology-static`, `neurology`, and preferably `multihop-rag`
  - methods: `rules_v1` vs `full_rebuild`
  - purpose: test whether incremental maintenance preserves answer quality
    comparable to full rebuild across domains
- Cross-answer-model generalization:
  - dataset: `pathology-static`
  - methods: `rules_v1` vs `full_rebuild`
  - answer models: existing Doubao 1.5 Lite and MiniMax M2.7, plus two more if
    budget allows
  - judge: common Doubao judge

Preferred wording:

- `rules_v1` preserves answer quality comparable to `full_rebuild` across
  datasets and answer models while avoiding full graph reconstruction cost.

Avoid absolute claims such as proving there is "no difference" unless final
evidence supports that stronger statement.

## Current Pathology Artifact Reality

Three pathology libraries already exist:

- `rules_v1`
  - `/home/chen/hyper-erarag_new/Results/Published/HyperRAG_pathology-static_LSH_20_80`
- `stage1`
  - `/home/chen/hyper-erarag_new/Results/Published/HyperRAG_pathology-static_LSH_20_80_stage1`
- original HyperRAG full rebuild
  - `/home/chen/hyper-erarag_new/Results/HyperRAG_pathology-static_ORIGINAL_FULL_REBUILD_ONESHOT_20260411_113454`

Current split:

- `20_80`
- build: first `20%`
- incremental: remaining `80%`

## Evaluation Policy

Formal paper metrics:

- 5D LLM scoring
- 8D pairwise LLM selection

Do not use direct substring matching or token recall as formal metrics. They are
debugging/sanity checks only.

Judge evaluator:

- `/home/chen/hyper-erarag_new/reproduce/evaluate_results_by_judge.py`

5D dimensions:

- `Comprehensiveness`
- `Diversity`
- `Empowerment`
- `Logical`
- `Readability`

8D dimensions:

- `Comprehensiveness`
- `Empowerment`
- `Accuracy`
- `Relevance`
- `Coherence`
- `Clarity`
- `Logical`
- `Flexibility`

Current common judge:

- Doubao endpoint `ep-20260323183302-p4pml`

Answer models already used:

- Doubao 1.5 Lite / Volcengine Ark endpoint
- MiniMax M2.7

## Main Result Buckets

### MiniMax Answers Rejudged By Doubao

Root:

- `/home/chen/hyper-erarag_new/Results/rejudge_doubao_from_minimax_20260424_103731`

Subsets:

- `static100_20260422`
- `repeat4/rep01`
- `repeat4/rep02`
- `multihop50_batch1_20260423`

Coverage:

- nominal judged samples: `350`
- approximate unique questions: `320`

Use this as a main-table candidate because it uses MiniMax as answer model and
Doubao as the common judge.

### Doubao Answers Judged By Doubao

Roots:

- `/home/chen/hyper-erarag_new/Results/judge_eval_pathology_volc_repeat2_100_hi128_20260424_040858`
- `/home/chen/hyper-erarag_new/Results/judge_eval_pathology_multihop_3batch_full_20260424_042639`

Coverage:

- nominal judged samples: `350`
- approximate unique questions: `338`

Use this as the corresponding Doubao-answer-model result bucket.

### Combined Main Coverage

Across the two answer-model buckets:

- nominal judged samples: about `700`
- approximate unique pathology questions: about `568`

Do not pool these blindly. Report by answer model and question-set family.

## Appendix / Sanity Candidates

These may be useful later, but should not be used as the main result core.

- `/home/chen/hyper-erarag_new/Results/judge_eval_pathology_600_selection_20260420_103531`
  - `600` questions
  - only `rules_v1 vs full_rebuild`
  - 8D average `0.5219`
  - older format, large-sample sanity only

- `/home/chen/hyper-erarag_new/Results/judge_eval_pathology_rules_vs_stage1_100_20260421_080255`
  - `100` questions
  - only `rules_v1 vs stage1`
  - 8D average `0.4738`
  - older and less favorable; useful for robustness/appendix context

- `/home/chen/hyper-erarag_new/Results/judge_eval_pathology_smoke_20260420_100839`
  - `50` question smoke check
  - `rules_v1 vs full_rebuild`
  - 8D average `0.5525`
  - smoke-test only

## Neurology Status

Corpus:

- `/home/chen/hyper-erarag_new/Data/neurology/neurology.jsonl`
- `12369` rows

Candidate QA pool:

- `/home/chen/hyper-erarag_new/Data/neurology/accepted_qa_1800_all.jsonl`
- `1800` accepted candidate questions
- not yet final; still needs additional model-assisted cleaning/review

Next neurology work:

1. Clean/review the QA candidate pool.
2. Build comparable `rules_v1` and `full_rebuild` libraries.
3. Treat `stage1` as optional for neurology, not required for the current
   generalization claim.
4. Generate answers with the fixed answer model selected for cross-dataset
   comparison.
5. Judge with the same 5D/8D protocol.

## Additional Dataset Candidate

Preferred third generalization dataset:

- `/home/chen/hyper-erarag_new/Data/multihop-rag`
- corpus: `609` rows
- questions: `2556` rows
- rationale: low-cost, news / multi-hop style, clearly different from medical
  pathology and neurology

Appendix/sanity candidate:

- `/home/chen/hyper-erarag_new/Data/tkgqa-mini-200`
- corpus: `200` rows
- questions: `90` rows
- rationale: cheap and time-aware, but likely too small for a main
  generalization table

## Working Rule

- Prefer reusing existing pathology artifacts and judged outputs.
- Do not rebuild or run long API-consuming evaluations automatically unless the
  user explicitly asks.
- Keep answer model, judge model, question subset, and method label explicit in
  every result summary.
