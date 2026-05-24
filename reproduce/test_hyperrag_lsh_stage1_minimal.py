import asyncio
from contextlib import contextmanager
import json
import os
import shutil
import sys
from hashlib import md5
from pathlib import Path
from uuid import uuid4

import numpy as np

current_file = Path(__file__).resolve()
project_root = current_file.parent.parent
sys.path.append(str(project_root))

from hyperrag import HyperRAG
import hyperrag.operate as hyperrag_operate
import hyperrag.utils as hyperrag_utils
from hyperrag.prompt import PROMPTS
from hyperrag.utils import EmbeddingFunc


EMBEDDING_DIM = 8


def _fake_encode_string_by_tiktoken(content: str, model_name: str = "gpt-4o-mini") -> list[int]:
    return [ord(ch) for ch in content]


def _fake_decode_tokens_by_tiktoken(tokens: list[int], model_name: str = "gpt-4o-mini") -> str:
    return "".join(chr(token) for token in tokens)


hyperrag_utils.encode_string_by_tiktoken = _fake_encode_string_by_tiktoken
hyperrag_utils.decode_tokens_by_tiktoken = _fake_decode_tokens_by_tiktoken
hyperrag_operate.encode_string_by_tiktoken = _fake_encode_string_by_tiktoken
hyperrag_operate.decode_tokens_by_tiktoken = _fake_decode_tokens_by_tiktoken


def _build_extraction_output(records: list[tuple]) -> str:
    tuple_delimiter = PROMPTS["DEFAULT_TUPLE_DELIMITER"]
    record_delimiter = PROMPTS["DEFAULT_RECORD_DELIMITER"]
    completion_delimiter = PROMPTS["DEFAULT_COMPLETION_DELIMITER"]

    rendered = []
    for record in records:
        rendered.append("(" + tuple_delimiter.join(record) + ")")
    return record_delimiter.join(rendered) + completion_delimiter


DOC_OUTPUTS = {
    "DOC_STAGE1_ROUND1": _build_extraction_output(
        [
            ('"Entity"', "A", "person", "Entity A description", "Entity A props"),
            ('"Entity"', "B", "person", "Entity B description", "Entity B props"),
            ('"Entity"', "C", "person", "Entity C description", "Entity C props"),
            (
                '"Low-order Hyperedge"',
                "A",
                "B",
                "A and B relation round one",
                "keyword_ab_r1",
                "1",
            ),
            (
                '"High-order Hyperedge"',
                "A",
                "B",
                "C",
                "A B C high-order round one",
                "ABC generalized round one",
                "keyword_abc_r1",
                "1",
            ),
        ]
    ),
    "DOC_STAGE1_ROUND2": _build_extraction_output(
        [
            ('"Entity"', "A", "person", "Entity A description", "Entity A props"),
            ('"Entity"', "B", "person", "Entity B description", "Entity B props"),
            ('"Entity"', "C", "person", "Entity C description", "Entity C props"),
            (
                '"Low-order Hyperedge"',
                "A",
                "B",
                "A and B relation round two",
                "keyword_ab_r2",
                "2",
            ),
            (
                '"Low-order Hyperedge"',
                "A",
                "C",
                "A and C relation round one",
                "keyword_ac_r1",
                "1",
            ),
            (
                '"High-order Hyperedge"',
                "A",
                "B",
                "C",
                "A B C high-order round two",
                "ABC generalized round two",
                "keyword_abc_r2",
                "1",
            ),
        ]
    ),
}


async def fake_llm_model_func(
    prompt, system_prompt=None, history_messages=None, **kwargs
) -> str:
    for doc_key, output in DOC_OUTPUTS.items():
        if doc_key in prompt:
            return output
    raise ValueError(f"Unexpected prompt received by fake_llm_model_func: {prompt[:120]}")


async def fake_embedding_func(texts: list[str]) -> np.ndarray:
    vectors = []
    for text in texts:
        digest = md5(text.encode("utf-8")).digest()
        raw = np.frombuffer(digest, dtype=np.uint8).astype(np.float32)
        vec = raw[:EMBEDDING_DIM] - 127.5
        if not np.any(vec):
            vec[0] = 1.0
        vectors.append(vec)
    return np.vstack(vectors)


def _build_rag(working_dir: str, update_mode: str = "rules_v1") -> HyperRAG:
    return HyperRAG(
        working_dir=working_dir,
        llm_model_func=fake_llm_model_func,
        embedding_func=EmbeddingFunc(
            embedding_dim=EMBEDDING_DIM,
            max_token_size=8192,
            func=fake_embedding_func,
        ),
        entity_extract_max_gleaning=0,
        enable_llm_cache=False,
        tiktoken_model_name="gpt-3.5-turbo",
        llm_model_max_async=4,
        embedding_func_max_async=4,
        addon_params={
            "lsh_update_mode": update_mode,
        },
    )


def _load_json(path: Path) -> dict:
    with open(path, "r", encoding="utf-8") as handle:
        return json.load(handle)


LSH_SIDECAR_FILES = [
    "lsh_hyperplanes.npy",
    "lsh_edge_state.json",
    "lsh_label_index.json",
    "lsh_decision_log.jsonl",
]


def _assert_no_lsh_sidecar_files(working_dir: Path) -> None:
    existing = [name for name in LSH_SIDECAR_FILES if (working_dir / name).exists()]
    assert not existing, f"stage1 direct should not create LSH sidecar files: {existing}"


async def _assert_round_one_state(rag: HyperRAG, working_dir: Path) -> None:
    hyperplanes_path = working_dir / "lsh_hyperplanes.npy"
    edge_state_path = working_dir / "lsh_edge_state.json"
    label_index_path = working_dir / "lsh_label_index.json"
    export_path = working_dir / "hyperrag_extracted_edges.json"

    assert hyperplanes_path.exists(), "missing lsh_hyperplanes.npy"
    assert edge_state_path.exists(), "missing lsh_edge_state.json"
    assert label_index_path.exists(), "missing lsh_label_index.json"
    assert export_path.exists(), "missing hyperrag_extracted_edges.json"

    edge_state = _load_json(edge_state_path)
    label_index = _load_json(label_index_path)

    assert "A::B" in edge_state, "A::B should be present after round one"
    assert edge_state["A::B"]["version"] == 1, "A::B version should start at 1"
    assert any("A::B" in members for members in label_index.values()), "A::B should be indexed by label"

    low_edge = await rag.chunk_entity_relation_hypergraph.get_hyperedge(("A", "B"))
    high_edge = await rag.chunk_entity_relation_hypergraph.get_hyperedge(("A", "B", "C"))

    assert low_edge is not None, "low-order edge (A, B) should exist after round one"
    assert high_edge is not None, "high-order edge (A, B, C) should exist after round one"


async def _assert_round_two_state(rag: HyperRAG, working_dir: Path) -> None:
    edge_state = _load_json(working_dir / "lsh_edge_state.json")
    label_index = _load_json(working_dir / "lsh_label_index.json")

    assert "A::B" in edge_state, "A::B should still exist after round two"
    assert "A::C" in edge_state, "A::C should be added after round two"
    assert edge_state["A::B"]["version"] == 2, "A::B version should increment after restart + second insert"
    assert edge_state["A::C"]["version"] == 1, "A::C should start at version 1"
    assert any("A::B" in members for members in label_index.values()), "A::B should remain indexed"
    assert any("A::C" in members for members in label_index.values()), "A::C should be indexed"

    low_edge_ab = await rag.chunk_entity_relation_hypergraph.get_hyperedge(("A", "B"))
    low_edge_ac = await rag.chunk_entity_relation_hypergraph.get_hyperedge(("A", "C"))
    high_edge = await rag.chunk_entity_relation_hypergraph.get_hyperedge(("A", "B", "C"))

    assert low_edge_ab is not None, "(A, B) should still exist after round two"
    assert low_edge_ac is not None, "(A, C) should exist after round two"
    assert high_edge is not None, "(A, B, C) high-order edge should still exist after round two"
    assert low_edge_ab["weight"] >= 3.0, "(A, B) weight should reflect aggregation across two rounds"


async def _assert_stage1_direct_round_one_state(rag: HyperRAG, working_dir: Path) -> None:
    _assert_no_lsh_sidecar_files(working_dir)
    assert (working_dir / "hyperrag_extracted_edges.json").exists()

    low_edge = await rag.chunk_entity_relation_hypergraph.get_hyperedge(("A", "B"))
    high_edge = await rag.chunk_entity_relation_hypergraph.get_hyperedge(("A", "B", "C"))

    assert low_edge is not None, "stage1 direct should write low-order edge (A, B)"
    assert high_edge is not None, "stage1 direct should keep the high-order edge path"
    assert low_edge["weight"] == 1.0, "stage1 direct should preserve round-one weight"


async def _assert_stage1_direct_round_two_state(rag: HyperRAG, working_dir: Path) -> None:
    _assert_no_lsh_sidecar_files(working_dir)

    low_edge_ab = await rag.chunk_entity_relation_hypergraph.get_hyperedge(("A", "B"))
    low_edge_ac = await rag.chunk_entity_relation_hypergraph.get_hyperedge(("A", "C"))
    high_edge = await rag.chunk_entity_relation_hypergraph.get_hyperedge(("A", "B", "C"))

    assert low_edge_ab is not None, "stage1 direct should keep low-order edge (A, B)"
    assert low_edge_ac is not None, "stage1 direct should add low-order edge (A, C)"
    assert high_edge is not None, "stage1 direct should keep high-order edge (A, B, C)"
    assert low_edge_ab["weight"] >= 3.0, "stage1 direct should aggregate repeated low-order edges"


@contextmanager
def _working_dir(prefix: str):
    root = Path(os.getenv("HYPERRAG_TEST_TMPDIR", ".tmp")).resolve()
    root.mkdir(parents=True, exist_ok=True)
    path = root / f"{prefix}{uuid4().hex}"
    path.mkdir(parents=True, exist_ok=False)
    try:
        yield path
    finally:
        shutil.rmtree(path, ignore_errors=True)

async def main():
    with _working_dir("hyperrag_stage1_direct_") as working_dir:
        print(f"Working dir (stage1 direct): {working_dir}")

        rag_round_one = _build_rag(str(working_dir), update_mode="stage1")
        await rag_round_one.ainsert(["DOC_STAGE1_ROUND1"])
        await _assert_stage1_direct_round_one_state(rag_round_one, working_dir)
        print("Stage1 direct round 1 checks passed.")

        rag_round_two = _build_rag(str(working_dir), update_mode="stage1")
        await rag_round_two.ainsert(["DOC_STAGE1_ROUND2"])
        await _assert_stage1_direct_round_two_state(rag_round_two, working_dir)
        print("Stage1 direct round 2 checks passed.")

    with _working_dir("hyperrag_rules_v1_") as working_dir:
        print(f"Working dir (rules_v1): {working_dir}")

        rag_round_one = _build_rag(str(working_dir))
        await rag_round_one.ainsert(["DOC_STAGE1_ROUND1"])
        await _assert_round_one_state(rag_round_one, working_dir)
        print("Rules_v1 round 1 checks passed.")

        # 重新初始化同一个 working_dir，验证 sidecar 状态能从磁盘恢复并参与第二轮更新。
        rag_round_two = _build_rag(str(working_dir))
        await rag_round_two.ainsert(["DOC_STAGE1_ROUND2"])
        await _assert_round_two_state(rag_round_two, working_dir)
        print("Rules_v1 round 2 checks passed.")

        edge_state = _load_json(working_dir / "lsh_edge_state.json")
        print("Final edge_state keys:", sorted(edge_state.keys()))
        print("Minimal rules_v1 HyperRAG + LSH sidecar test passed.")


if __name__ == "__main__":
    asyncio.run(main())
