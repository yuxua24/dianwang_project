# HyperRAG Incremental Usage And Deployment Notes

Last updated: 2026-05-07

This document describes the current runnable HyperRAG project state, the existing
modules, the incremental `rules_v1` / `stage1` workflow, evaluation scripts, and
notes for future Docker/backend deployment.

The current conclusion is:

- The core HyperRAG library is usable.
- The incremental smoke workflow is usable.
- `rules_v1` and `stage1` can both be selected through `addon_params`.
- The old Web UI/backend can be mined for ideas, but should not be treated as
  the final deployment backend.
- A production backend should wrap the core `HyperRAG` API directly.

## 1. Project Layout

Important directories and files:

```text
Hyper-RAG-main/
  hyperrag/
    hyperrag.py
    operate.py
    lsh_sidecar.py
    storage.py
    base.py
    llm.py
    prompt.py
    utils.py
  reproduce/
    smoke_hyperrag_api_incremental.py
    run_incremental_workflow.py
    test_hyperrag_lsh_stage1_minimal.py
  evaluate/
    evaluate_by_selection.py
    evaluate_by_scoring.py
  web-ui/
    backend/
    frontend/
  config_temp.py
  requirements.txt
  Results/
```

Recommended current entry points:

- Incremental smoke/build workflow:
  - `reproduce/smoke_hyperrag_api_incremental.py`
  - `reproduce/run_incremental_workflow.py`
- Core library usage:
  - `hyperrag.HyperRAG`
  - `HyperRAG.ainsert(...)`
  - `HyperRAG.aquery(...)`
- Minimal local test:
  - `reproduce/test_hyperrag_lsh_stage1_minimal.py`

## 2. Existing Core Modules

### 2.1 `hyperrag/hyperrag.py`

This file provides the main `HyperRAG` class.

Main responsibilities:

- Owns the working directory.
- Initializes persistent storage:
  - full document KV store
  - text chunk KV store
  - LLM response cache
  - entity vector DB
  - relationship vector DB
  - chunk vector DB
  - hypergraph DB
- Provides insert APIs:
  - `insert(...)`
  - `ainsert(...)`
- Provides query APIs:
  - `query(...)`
  - `aquery(...)`
- Flushes storage after insert and query.

Important behavior:

- `ainsert(...)` is the main indexing/update path.
- `aquery(...)` supports modes:
  - `hyper`
  - `hyper-lite`
  - `graph`
  - `naive`
  - `llm`

The current incremental behavior is not implemented directly in
`hyperrag.py`; it is triggered inside `operate.extract_entities(...)` during
relationship processing.

### 2.2 `hyperrag/operate.py`

This file contains most of the build/query logic.

Main responsibilities:

- Chunk text.
- Extract entities and relationships using the LLM.
- Split extracted relationships into:
  - low-order hyperedges
  - high-order hyperedges
- Write entities to the hypergraph and entity vector DB.
- Write relationships to the hypergraph and relationship vector DB.
- Build query context for entity/relation retrieval.
- Optionally augment relation retrieval with LSH sidecar state.

Incremental connection point:

- Low-order hyperedges are routed through `LSHSidecar`.
- High-order hyperedges still use the original HyperRAG merge/upsert path.
- When `rules_v1` emits `remove_edges`, `operate.py` removes the old hyperedge
  from the main hypergraph and deletes the corresponding relationship vector.

### 2.3 `hyperrag/lsh_sidecar.py`

This is the incremental low-order hyperedge maintenance module.

Main responsibilities:

- Normalize low-order hyperedges.
- Build stable LSH signatures using fixed random hyperplanes.
- Maintain sidecar state on disk.
- Decide whether a new low-order edge should:
  - merge with an old edge
  - replace an old edge
  - keep both
- Return graph deltas to `operate.py`.
- Persist sidecar state only after the main hypergraph write succeeds.

The sidecar does not directly write to the main hypergraph. It returns a
`SidecarUpdateResult`, and `operate.py` applies the actual graph/vector updates.

### 2.4 `hyperrag/storage.py`

This file provides storage implementations.

Main storage classes:

- `JsonKVStorage`
- `NanoVectorDBStorage`
- `HypergraphStorage`

Current important addition for incremental update:

- `NanoVectorDBStorage.delete(ids)` exists and calls the underlying
  `nano_vectordb` delete method.
- This is needed because `rules_v1` can replace an old low-order edge with a
  new edge, so the old relationship vector must also be removed.

### 2.5 `config_temp.py`

This file reads model configuration from environment variables.

LLM variables:

```text
HYPERRAG_LLM_BASE_URL
HYPERRAG_LLM_API_KEY
HYPERRAG_LLM_MODEL
```

Embedding variables:

```text
HYPERRAG_EMB_BASE_URL
HYPERRAG_EMB_API_KEY
HYPERRAG_EMB_MODEL
HYPERRAG_EMB_DIM
```

It also supports some OpenAI-style fallback names:

```text
OPENAI_BASE_URL
OPENAI_API_KEY
OPENAI_MODEL
```

For deployment, use environment variables instead of hard-coding credentials.

## 3. Incremental Update Technical Report

### 3.1 Goal

The incremental update flow aims to maintain a HyperRAG knowledge hypergraph
when new documents arrive, without rebuilding the whole graph from scratch.

The current implementation focuses on low-order hyperedges because they are the
most common source of duplicate, overlapping, or evolving entity relationships.

The system supports two update modes:

```text
stage1
rules_v1
```

### 3.2 `stage1`

`stage1` is the direct update baseline.

Behavior:

- Normalize low-order edges.
- Aggregate duplicate low-order edges in the current insert batch.
- Return the normalized edges for normal HyperRAG upsert.
- Do not create LSH sidecar files.
- Do not do rule-based old/new edge replacement.

State files:

- No `lsh_*` sidecar files should be created.

Role:

- Baseline for ablation.
- Useful to compare whether `rules_v1` gives better maintenance behavior than
  direct insertion.

### 3.3 `rules_v1`

`rules_v1` is the current incremental low-order hyperedge maintenance policy.

Behavior:

1. Normalize incoming low-order edges.
2. Embed each normalized low-order edge payload.
3. Compute a stable LSH signature using fixed random hyperplanes.
4. Retrieve candidate old edges from:
   - same LSH bucket
   - nearby LSH buckets by Hamming distance
   - entity-overlap fallback
5. Score candidates with interpretable features:
   - entity Jaccard similarity
   - embedding cosine similarity
   - keyword overlap
   - source overlap
   - source gain
   - support score
   - specificity score
   - containment flags
6. Decide one of:
   - `merge`
   - `replace_old`
   - `keep_both`
7. Return upsert/remove deltas.
8. Persist sidecar state only after the main hypergraph write succeeds.

Sidecar files:

```text
lsh_hyperplanes.npy
lsh_edge_state.json
lsh_label_index.json
lsh_decision_log.jsonl
```

### 3.4 Sidecar State Files

`lsh_hyperplanes.npy`

- Fixed random hyperplanes.
- Created once per working directory.
- Reused across update rounds.
- Ensures stable LSH signatures across incremental updates.

`lsh_edge_state.json`

- Main sidecar edge state.
- Stores edge id, entity set, description, keywords, weight, label, active flag,
  version, and update time.
- Inactive old edges can remain here after replacement.

`lsh_label_index.json`

- Reverse index:

```text
label -> list[edge_id]
```

- Used to find old edges in the same or nearby LSH buckets.

`lsh_decision_log.jsonl`

- Append-only decision log.
- Records each low-order maintenance decision and candidate feature summary.
- Useful for debugging, auditing, and later technical reporting.

### 3.5 Update Modes

The mode is controlled by:

```python
addon_params = {
    "lsh_update_mode": "rules_v1",
}
```

or:

```python
addon_params = {
    "lsh_update_mode": "stage1",
}
```

The smoke runner already exposes this as:

```bash
--mode rules_v1
--mode stage1
```

### 3.6 Low-Order Edge Pipeline

The low-order update pipeline is:

```text
raw documents
  -> chunking
  -> LLM entity/relation extraction
  -> low-order/high-order split
  -> low-order edges sent to LSHSidecar
  -> SidecarUpdateResult returned
  -> remove old main-graph edges if needed
  -> delete old relationship vectors if needed
  -> upsert final low-order edge payloads
  -> commit sidecar state
```

High-order edges are not maintained by `rules_v1` in the current design. They
continue through the original HyperRAG high-order merge/upsert path.

### 3.7 `SidecarUpdateResult`

The sidecar returns:

```python
SidecarUpdateResult(
    upsert_edges=[...],
    remove_edges=[...],
    touched_labels=[...],
    stats={...},
    staged_edge_state={...},
    staged_label_index={...},
    decision_log=[...],
)
```

Important fields:

- `upsert_edges`: final low-order edge payloads to write into the main graph.
- `remove_edges`: old edge keys to remove from the main graph.
- `staged_edge_state`: next sidecar state, persisted only after graph write.
- `staged_label_index`: next LSH label index.
- `decision_log`: append-only audit/debug records.

### 3.8 Relationship Vector Deletion

When `rules_v1` replaces an old edge with a new edge:

1. The old hyperedge is removed from the main hypergraph.
2. Its relationship vector id is computed using:

```python
compute_mdhash_id(str(sorted(edge_key)), prefix="rel-")
```

3. That vector id is deleted from `relationships_vdb`.

This keeps:

- main hypergraph
- sidecar state
- relationship vector DB

closer to consistency.

### 3.9 Query-Time LSH Augmentation

`operate.py` also contains query-time LSH augmentation logic.

If enabled by configuration and sidecar files exist, query-time relation
retrieval can use the sidecar to add extra relation edges from LSH-nearby
buckets.

Required sidecar files:

```text
lsh_hyperplanes.npy
lsh_edge_state.json
lsh_label_index.json
```

This is a defensive/enhancement layer, not the primary update mechanism.

### 3.10 Current Known Limitations

The current incremental implementation is usable, but these limitations matter
for production:

- No file-level lock around sidecar state writes.
- Concurrent inserts into the same `working_dir` can race.
- Sidecar state writes are not atomic temp-file replacements yet.
- Candidate retrieval can return early before entity-overlap fallback is fully
  considered.
- `edge_id` currently uses a joined entity string; a hash-based edge id would be
  safer.
- Low-order edge entity count validation can be stricter.
- Inactive edge states can accumulate over long-running deployments.

Recommended production fixes:

1. Add per-working-dir insert lock.
2. Add atomic JSON write for sidecar state.
3. Merge all candidates before truncating to `max_candidate_edges`.
4. Replace joined edge ids with stable hash ids.
5. Add periodic sidecar compaction or snapshot cleanup.

## 4. Current Runnable Workflow

### 4.1 Environment Setup

From the project root:

```powershell
cd C:\Users\Lenovo\Desktop\hyper\Hyper-RAG-main
```

On Windows, set UTF-8 environment variables before running scripts:

```powershell
$env:PYTHONIOENCODING='utf-8'
$env:PYTHONUTF8='1'
```

Configure APIs:

```powershell
$env:HYPERRAG_LLM_BASE_URL='your-llm-base-url'
$env:HYPERRAG_LLM_API_KEY='your-llm-api-key'
$env:HYPERRAG_LLM_MODEL='your-llm-model'

$env:HYPERRAG_EMB_BASE_URL='your-embedding-base-url'
$env:HYPERRAG_EMB_API_KEY='your-embedding-api-key'
$env:HYPERRAG_EMB_MODEL='your-embedding-model'
$env:HYPERRAG_EMB_DIM='1024'
```

### 4.2 Compile Check

```powershell
..\.tools\python-3.12.10\python.exe -m py_compile hyperrag\lsh_sidecar.py
```

Optional broader check:

```powershell
..\.tools\python-3.12.10\python.exe -m py_compile `
  hyperrag\lsh_sidecar.py `
  hyperrag\operate.py `
  hyperrag\hyperrag.py
```

### 4.3 Minimal Local Test

This test uses fake LLM and fake embedding functions.

```powershell
$env:PYTHONIOENCODING='utf-8'
$env:PYTHONUTF8='1'
..\.tools\python-3.12.10\python.exe reproduce\test_hyperrag_lsh_stage1_minimal.py
```

Expected result:

```text
Stage1 direct round 1 checks passed.
Stage1 direct round 2 checks passed.
Rules_v1 round 1 checks passed.
Rules_v1 round 2 checks passed.
Minimal rules_v1 HyperRAG + LSH sidecar test passed.
```

### 4.4 Run `rules_v1`

```powershell
$env:PYTHONIOENCODING='utf-8'
$env:PYTHONUTF8='1'
..\.tools\python-3.12.10\python.exe reproduce\smoke_hyperrag_api_incremental.py `
  --mode rules_v1 `
  --query
```

or:

```powershell
..\.tools\python-3.12.10\python.exe reproduce\run_incremental_workflow.py `
  --mode rules_v1 `
  --query
```

Expected output directory:

```text
Results/api_incremental_rules_v1_<timestamp>/
```

Expected files:

```text
hypergraph_chunk_entity_relation.hgdb
hyperrag_extracted_edges.json
kv_store_full_docs.json
kv_store_text_chunks.json
kv_store_llm_response_cache.json
vdb_chunks.json
vdb_entities.json
vdb_relationships.json
lsh_hyperplanes.npy
lsh_edge_state.json
lsh_label_index.json
lsh_decision_log.jsonl
HyperRAG.log
```

### 4.5 Run `stage1`

```powershell
$env:PYTHONIOENCODING='utf-8'
$env:PYTHONUTF8='1'
..\.tools\python-3.12.10\python.exe reproduce\smoke_hyperrag_api_incremental.py `
  --mode stage1 `
  --query
```

Expected output directory:

```text
Results/api_incremental_stage1_<timestamp>/
```

`stage1` should not create `lsh_*` sidecar files.

### 4.6 Specify Working Directory

```powershell
..\.tools\python-3.12.10\python.exe reproduce\smoke_hyperrag_api_incremental.py `
  --mode rules_v1 `
  --working-dir Results\my_rules_v1_run `
  --query
```

Important:

- Do not mix `rules_v1` and `stage1` in the same working directory.
- Do not use the same working directory for concurrent inserts.
- For comparable experiments, keep separate directories:

```text
Results/my_dataset_rules_v1/
Results/my_dataset_stage1/
Results/my_dataset_full_rebuild/
```

## 5. Programmatic Usage

The current simplest programmatic entry is the helper in
`reproduce/smoke_hyperrag_api_incremental.py`.

```python
from pathlib import Path

from hyperrag import QueryParam
from reproduce.smoke_hyperrag_api_incremental import build_rag


async def main():
    working_dir = Path("Results/my_rules_v1_app")
    rag = build_rag(working_dir, "rules_v1")

    await rag.ainsert([
        "First batch of documents.",
    ])

    # Reusing the same working directory simulates a later incremental update.
    rag = build_rag(working_dir, "rules_v1")
    await rag.ainsert([
        "Second batch of updated documents.",
    ])

    answer = await rag.aquery(
        "What changed?",
        QueryParam(mode="hyper", top_k=5),
    )
    print(answer)
```

For `stage1`:

```python
rag = build_rag(Path("Results/my_stage1_app"), "stage1")
```

For deployment, it is better to build a small factory function that mirrors
`build_rag(...)` but reads all configuration from environment variables.

## 6. Evaluation Workflow

The current `evaluate/` scripts are the original HyperRAG evaluation scripts.
They are usable, but they are not yet rewritten around the new incremental
working directories.

### 6.1 Selection Evaluation

Script:

```text
evaluate/evaluate_by_selection.py
```

Purpose:

- Compare two answer files.
- Ask an LLM judge to choose the better answer on eight criteria:
  - Comprehensiveness
  - Empowerment
  - Accuracy
  - Relevance
  - Coherence
  - Clarity
  - Logical
  - Flexibility

Default expected files:

```text
caches/mix/response/hyper_2_stage_result.json
caches/mix/response/naive_2_stage_result.json
```

Expected answer format:

```json
[
  {
    "query": "question text",
    "result": "answer text"
  }
]
```

Run:

```powershell
$env:PYTHONIOENCODING='utf-8'
$env:PYTHONUTF8='1'
..\.tools\python-3.12.10\python.exe evaluate\evaluate_by_selection.py
```

Output:

```text
caches/mix/evalation/selection_2_stage_question_hyper_vs_naive.json
```

Note:

- The script imports `my_config.py`, not `config_temp.py`.
- Create `my_config.py` before running:

```python
LLM_BASE_URL = "your-judge-base-url"
LLM_API_KEY = "your-judge-api-key"
LLM_MODEL = "your-judge-model"
```

### 6.2 Scoring Evaluation

Script:

```text
evaluate/evaluate_by_scoring.py
```

Purpose:

- Score one answer file against reference documents.
- Uses five criteria:
  - Comprehensiveness
  - Diversity
  - Empowerment
  - Logical
  - Readability

Default expected files:

```text
caches/mix/questions/2_stage.json
caches/mix/questions/2_stage_ref.json
caches/mix/response/naive_2_stage_result.json
```

Run:

```powershell
$env:PYTHONIOENCODING='utf-8'
$env:PYTHONUTF8='1'
..\.tools\python-3.12.10\python.exe evaluate\evaluate_by_scoring.py
```

Output:

```text
caches/mix/evalation/scoring_2_stage_question.json
```

### 6.3 Recommended Evaluation Refactor

For the incremental project, the evaluation scripts should eventually be
refactored to accept CLI arguments:

```text
--result-a
--result-b
--label-a
--label-b
--question-file
--reference-file
--output
--judge-base-url
--judge-api-key
--judge-model
```

This avoids editing script constants for every experiment and makes Docker/job
execution much cleaner.

## 7. Existing Backend Reuse Assessment

The repository includes:

```text
web-ui/backend/main.py
web-ui/frontend/
```

The existing backend has useful ideas:

- FastAPI route layout.
- Per-database HyperRAG instance cache.
- File upload and embedding workflow.
- WebSocket progress/log streaming.

But for the incremental deployment path, do not directly treat it as the final
backend because:

- It was built around the Web UI.
- It mixes many concerns:
  - DB visualization
  - file management
  - model settings
  - logging
  - upload workflow
  - QA workflow
- It does not currently expose `rules_v1` / `stage1` cleanly as first-class API
  options.
- A deployment backend should be smaller and explicit.

Recommended backend shape:

```text
POST /instances
POST /insert
POST /query
GET  /status
GET  /artifacts/{instance_id}
```

Minimum request fields:

```json
{
  "instance_id": "pathology_rules_v1",
  "working_dir": "data/pathology_rules_v1",
  "update_mode": "rules_v1"
}
```

Insert request:

```json
{
  "instance_id": "pathology_rules_v1",
  "documents": ["..."]
}
```

Query request:

```json
{
  "instance_id": "pathology_rules_v1",
  "question": "...",
  "mode": "hyper",
  "top_k": 5
}
```

## 8. Docker Deployment Notes

### 8.1 What Should Be Containerized

For the incremental service, containerize only the backend first:

```text
HyperRAG core library
small FastAPI backend
persistent working_dir volume
model/API configuration via env vars
```

The frontend can be added later if needed.

### 8.2 Required Volumes

The container must persist working directories.

Recommended volume layout:

```text
/app
/data/hyperrag
```

Mount:

```yaml
volumes:
  - ./data/hyperrag:/data/hyperrag
```

All `working_dir` paths should live under `/data/hyperrag`.

Why:

- `kv_store_*.json` must persist.
- `vdb_*.json` must persist.
- `hypergraph_*.hgdb` must persist.
- `lsh_*` sidecar files must persist.
- Without persistence, every container restart loses the graph.

### 8.3 Required Environment Variables

Example:

```yaml
environment:
  HYPERRAG_LLM_BASE_URL: "${HYPERRAG_LLM_BASE_URL}"
  HYPERRAG_LLM_API_KEY: "${HYPERRAG_LLM_API_KEY}"
  HYPERRAG_LLM_MODEL: "${HYPERRAG_LLM_MODEL}"
  HYPERRAG_EMB_BASE_URL: "${HYPERRAG_EMB_BASE_URL}"
  HYPERRAG_EMB_API_KEY: "${HYPERRAG_EMB_API_KEY}"
  HYPERRAG_EMB_MODEL: "${HYPERRAG_EMB_MODEL}"
  HYPERRAG_EMB_DIM: "${HYPERRAG_EMB_DIM:-1024}"
  PYTHONIOENCODING: "utf-8"
  PYTHONUTF8: "1"
```

Do not bake API keys into the image.

### 8.4 Concurrency

This is the most important deployment constraint.

Current rule:

```text
Only one insert/update should run at a time for one working_dir.
```

Why:

- `lsh_edge_state.json` and `lsh_label_index.json` are read-modify-write state
  files.
- Concurrent inserts can overwrite each other.
- Relationship vector DB and hypergraph writes also need ordered consistency.

Backend recommendation:

- Maintain an async lock per `instance_id` or per `working_dir`.
- Queries can run concurrently if no insert is active.
- Inserts should be serialized per working directory.

Example policy:

```text
same working_dir:
  insert: serialized
  query: allowed when no insert, or served from last committed state

different working_dir:
  can run independently
```

### 8.5 Atomic Writes

Current sidecar JSON writes use normal JSON file writes.

For production, use atomic writes:

```text
write to file.tmp
fsync
rename file.tmp -> file
```

Files that should use atomic writes:

```text
lsh_edge_state.json
lsh_label_index.json
kv_store_*.json
```

The append-only decision log is less risky but still should be flushed
carefully in production.

### 8.6 Health Checks

Backend health checks should verify:

- process is alive
- configured LLM and embedding variables exist
- working root is writable
- optional: one embedding test call

Suggested routes:

```text
GET /healthz
GET /readyz
```

`/healthz`:

- no external model call
- confirms service is alive

`/readyz`:

- checks configuration
- checks storage volume
- optionally checks provider connectivity

### 8.7 Image Build Notes

Important packages:

```text
fastapi
uvicorn
numpy
nano-vectordb
openai
tiktoken
hypergraph-db
```

Use a normal Python image:

```dockerfile
FROM python:3.12-slim
```

Recommended runtime command:

```bash
uvicorn backend.main:app --host 0.0.0.0 --port 8000
```

For Windows-developed files, keep UTF-8:

```dockerfile
ENV PYTHONIOENCODING=utf-8
ENV PYTHONUTF8=1
```

### 8.8 Suggested Docker Compose Sketch

```yaml
services:
  hyperrag-backend:
    build:
      context: .
      dockerfile: Dockerfile
    ports:
      - "8000:8000"
    environment:
      PYTHONIOENCODING: "utf-8"
      PYTHONUTF8: "1"
      HYPERRAG_LLM_BASE_URL: "${HYPERRAG_LLM_BASE_URL}"
      HYPERRAG_LLM_API_KEY: "${HYPERRAG_LLM_API_KEY}"
      HYPERRAG_LLM_MODEL: "${HYPERRAG_LLM_MODEL}"
      HYPERRAG_EMB_BASE_URL: "${HYPERRAG_EMB_BASE_URL}"
      HYPERRAG_EMB_API_KEY: "${HYPERRAG_EMB_API_KEY}"
      HYPERRAG_EMB_MODEL: "${HYPERRAG_EMB_MODEL}"
      HYPERRAG_EMB_DIM: "${HYPERRAG_EMB_DIM:-1024}"
    volumes:
      - ./data/hyperrag:/data/hyperrag
    restart: unless-stopped
```

### 8.9 Security Notes

Do not expose:

- raw API keys
- full working directory paths
- arbitrary file reads
- arbitrary file writes

For public or team deployment:

- add authentication
- restrict upload size
- restrict document file types
- validate `instance_id`
- prevent path traversal in `working_dir`
- log request ids rather than full documents

## 9. Recommended Next Engineering Steps

1. Keep `reproduce/smoke_hyperrag_api_incremental.py` as the regression smoke
   workflow.
2. Add a small backend-only service that wraps the core library.
3. Add per-working-dir insert locks.
4. Add atomic sidecar state writes.
5. Refactor evaluation scripts to accept CLI arguments.
6. Add Dockerfile and docker-compose for backend-only deployment.
7. Add a short README section linking to this document.

## 10. Quick Command Reference

Compile:

```powershell
$env:PYTHONIOENCODING='utf-8'
$env:PYTHONUTF8='1'
..\.tools\python-3.12.10\python.exe -m py_compile hyperrag\lsh_sidecar.py
```

Minimal test:

```powershell
$env:PYTHONIOENCODING='utf-8'
$env:PYTHONUTF8='1'
..\.tools\python-3.12.10\python.exe reproduce\test_hyperrag_lsh_stage1_minimal.py
```

Run `rules_v1`:

```powershell
$env:PYTHONIOENCODING='utf-8'
$env:PYTHONUTF8='1'
..\.tools\python-3.12.10\python.exe reproduce\smoke_hyperrag_api_incremental.py --mode rules_v1 --query
```

Run `stage1`:

```powershell
$env:PYTHONIOENCODING='utf-8'
$env:PYTHONUTF8='1'
..\.tools\python-3.12.10\python.exe reproduce\smoke_hyperrag_api_incremental.py --mode stage1 --query
```

Selection evaluation:

```powershell
$env:PYTHONIOENCODING='utf-8'
$env:PYTHONUTF8='1'
..\.tools\python-3.12.10\python.exe evaluate\evaluate_by_selection.py
```

Scoring evaluation:

```powershell
$env:PYTHONIOENCODING='utf-8'
$env:PYTHONUTF8='1'
..\.tools\python-3.12.10\python.exe evaluate\evaluate_by_scoring.py
```

