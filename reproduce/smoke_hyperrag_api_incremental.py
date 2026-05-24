import argparse
import asyncio
import json
import sys
from datetime import datetime
from pathlib import Path

import numpy as np

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.append(str(PROJECT_ROOT))

from config_temp import EMB_API_KEY, EMB_BASE_URL, EMB_DIM, EMB_MODEL
from config_temp import LLM_API_KEY, LLM_BASE_URL, LLM_MODEL
from hyperrag import HyperRAG, QueryParam
from hyperrag.llm import openai_complete_if_cache, openai_embedding
import hyperrag.operate as hyperrag_operate
import hyperrag.utils as hyperrag_utils
from hyperrag.utils import EmbeddingFunc


UPDATE_MODES = ("rules_v1", "stage1")
SIDECAR_MODES = {"rules_v1"}
SIDECAR_FILES = [
    "lsh_edge_state.json",
    "lsh_label_index.json",
    "lsh_hyperplanes.npy",
    "lsh_decision_log.jsonl",
]


def _fake_encode_string_by_tiktoken(content: str, model_name: str = "gpt-4o-mini") -> list[int]:
    return [ord(ch) for ch in content]


def _fake_decode_tokens_by_tiktoken(tokens: list[int], model_name: str = "gpt-4o-mini") -> str:
    return "".join(chr(token) for token in tokens)


hyperrag_utils.encode_string_by_tiktoken = _fake_encode_string_by_tiktoken
hyperrag_utils.decode_tokens_by_tiktoken = _fake_decode_tokens_by_tiktoken
hyperrag_operate.encode_string_by_tiktoken = _fake_encode_string_by_tiktoken
hyperrag_operate.decode_tokens_by_tiktoken = _fake_decode_tokens_by_tiktoken


DOC_ROUND_1 = """
Alice Chen founded QuantumSeed Lab in Paris in 2024.
Bob Lin advises Alice Chen on clinical knowledge graph maintenance.
QuantumSeed Lab uses a small hypergraph to connect clinicians, evidence, and update decisions.
"""

DOC_ROUND_2 = """
Alice Chen still directs QuantumSeed Lab, while Bob Lin now leads the graph maintenance workflow.
Clara Wu audits QuantumSeed Lab updates and reviews whether old entity relations should be merged or kept separate.
"""


async def llm_model_func(prompt, system_prompt=None, history_messages=None, **kwargs) -> str:
    return await openai_complete_if_cache(
        LLM_MODEL,
        prompt,
        system_prompt=system_prompt,
        history_messages=history_messages or [],
        api_key=LLM_API_KEY,
        base_url=LLM_BASE_URL,
        **kwargs,
    )


async def embedding_func(texts: list[str]) -> np.ndarray:
    return await openai_embedding(
        texts,
        model=EMB_MODEL,
        api_key=EMB_API_KEY,
        base_url=EMB_BASE_URL,
    )


def build_rag(working_dir: Path, update_mode: str) -> HyperRAG:
    addon_params = {
        "lsh_update_mode": update_mode,
    }
    if update_mode in SIDECAR_MODES:
        addon_params.update(
            {
                "lsh_candidate_hamming_radius": 2,
                "lsh_candidate_label_probe_limit": 24,
                "lsh_containment_max_extra_entities": 1,
                "lsh_merge_subset_sem_threshold": 0.84,
                "lsh_replace_subset_sem_threshold": 0.82,
                "lsh_containment_merge_score_threshold": 0.60,
                "lsh_containment_replace_score_threshold": 0.40,
            }
        )

    return HyperRAG(
        working_dir=str(working_dir),
        llm_model_func=llm_model_func,
        embedding_func=EmbeddingFunc(
            embedding_dim=EMB_DIM,
            max_token_size=8192,
            func=embedding_func,
        ),
        entity_extract_max_gleaning=0,
        enable_llm_cache=True,
        llm_model_max_async=1,
        embedding_func_max_async=1,
        embedding_batch_num=4,
        tiktoken_model_name="gpt-3.5-turbo",
        addon_params=addon_params,
    )


def load_json(path: Path) -> dict:
    with path.open("r", encoding="utf-8") as handle:
        return json.load(handle)


def load_extracted_edge_count(working_dir: Path) -> int:
    extracted_edges_path = working_dir / "hyperrag_extracted_edges.json"
    if not extracted_edges_path.exists():
        raise AssertionError("Missing hyperrag_extracted_edges.json")
    data = load_json(extracted_edges_path)
    return len(data.get("edges", []))


def summarize_workflow(working_dir: Path, update_mode: str) -> dict:
    required_paths = [
        working_dir / "hypergraph_chunk_entity_relation.hgdb",
        working_dir / "vdb_entities.json",
        working_dir / "vdb_relationships.json",
        working_dir / "hyperrag_extracted_edges.json",
    ]
    missing_required = [path.name for path in required_paths if not path.exists()]
    if missing_required:
        raise AssertionError(f"Missing workflow artifacts: {missing_required}")

    summary = {
        "mode": update_mode,
        "working_dir": str(working_dir),
        "extracted_edge_count": load_extracted_edge_count(working_dir),
        "sidecar_enabled": update_mode in SIDECAR_MODES,
    }

    if update_mode == "stage1":
        existing_sidecar = [
            name for name in SIDECAR_FILES if (working_dir / name).exists()
        ]
        if existing_sidecar:
            raise AssertionError(
                f"stage1 direct should not create LSH sidecar files: {existing_sidecar}"
            )
        return summary

    edge_state_path = working_dir / "lsh_edge_state.json"
    label_index_path = working_dir / "lsh_label_index.json"
    hyperplanes_path = working_dir / "lsh_hyperplanes.npy"

    missing = [
        str(path.name)
        for path in [edge_state_path, label_index_path, hyperplanes_path]
        if not path.exists()
    ]
    if missing:
        raise AssertionError(f"Missing sidecar artifacts: {missing}")

    edge_state = load_json(edge_state_path)
    label_index = load_json(label_index_path)
    if not edge_state:
        raise AssertionError("lsh_edge_state.json is empty; no low-order edges were maintained")

    summary.update(
        {
            "edge_count": len(edge_state),
            "active_edge_ids": sorted(
                edge_id for edge_id, state in edge_state.items() if state.get("active", False)
            ),
            "label_count": len(label_index),
        }
    )
    return summary


async def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--working-dir",
        default="",
        help="Optional output directory. Defaults to Results/api_incremental_<mode>_<timestamp>.",
    )
    parser.add_argument(
        "--mode",
        choices=UPDATE_MODES,
        default="rules_v1",
        help="Low-order edge update mode. Use stage1 for direct no-LSH updates.",
    )
    parser.add_argument("--query", action="store_true", help="Also run one small query after insert.")
    args = parser.parse_args()
    update_mode = args.mode

    if args.working_dir:
        working_dir = Path(args.working_dir)
    else:
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        working_dir = PROJECT_ROOT / "Results" / f"api_incremental_{update_mode}_{timestamp}"
    working_dir.mkdir(parents=True, exist_ok=True)

    print(f"Working dir: {working_dir}")
    print(f"Update mode: {update_mode}")
    print(f"LLM model: {LLM_MODEL}")
    print(f"Embedding model: {EMB_MODEL} dim={EMB_DIM}")

    rag_round_1 = build_rag(working_dir, update_mode)
    await rag_round_1.ainsert([DOC_ROUND_1])
    print("Round 1 insert finished.")

    rag_round_2 = build_rag(working_dir, update_mode)
    await rag_round_2.ainsert([DOC_ROUND_2])
    print("Round 2 incremental insert finished.")

    summary = summarize_workflow(working_dir, update_mode)
    print("Workflow summary:")
    print(json.dumps(summary, ensure_ascii=False, indent=2))

    if args.query:
        result = await rag_round_2.aquery(
            "What changed in QuantumSeed Lab's graph maintenance workflow?",
            QueryParam(mode="hyper", top_k=5),
        )
        print("Query result:")
        print(result)


if __name__ == "__main__":
    asyncio.run(main())
