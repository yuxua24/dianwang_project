from __future__ import annotations

import inspect
import json
import os
import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

import numpy as np

from .prompt import GRAPH_FIELD_SEP
from .utils import (
    load_json,
    logger,
    split_string_by_multi_markers,
    write_json,
)


DEFAULT_NUM_HYPERPLANES = 16
DEFAULT_RANDOM_SEED = 42
DEFAULT_UPDATE_MODE = "stage1"
RULES_V1_UPDATE_MODE = "rules_v1"


@dataclass
class SidecarUpdateResult:
    upsert_edges: list[dict]
    remove_edges: list[tuple[str, ...]]
    touched_labels: list[str]
    stats: dict[str, Any]
    staged_edge_state: dict[str, dict] = field(default_factory=dict)
    staged_label_index: dict[str, list[str]] = field(default_factory=dict)
    decision_log: list[dict[str, Any]] = field(default_factory=list)


class LSHSidecar:
    """
    Stage-1 sidecar for low-order hyperedge maintenance.

    This module is intentionally narrow in scope:
    - normalize low-order hyperedges
    - build a stable LSH signature with fixed hyperplanes
    - maintain sidecar state on disk
    - perform simple upsert-oriented local aggregation

    It does not write to the hypergraph directly. The main flow should:
    1. call `process_low_edges(...)`
    2. write returned delta to HyperRAG's hypergraph
    3. call `commit(...)` after graph write succeeds
    """

    def __init__(self, global_config: dict):
        self.global_config = global_config
        self.embedding_func = global_config["embedding_func"]
        self.working_dir = global_config["working_dir"]
        os.makedirs(self.working_dir, exist_ok=True)

        addon_params = global_config.get("addon_params", {}) or {}
        self.num_hyperplanes = int(
            addon_params.get("lsh_num_hyperplanes", DEFAULT_NUM_HYPERPLANES)
        )
        self.random_seed = int(
            addon_params.get("lsh_random_seed", DEFAULT_RANDOM_SEED)
        )
        self.embedding_batch_num = int(global_config.get("embedding_batch_num", 32))
        self.update_mode = str(
            addon_params.get("lsh_update_mode", DEFAULT_UPDATE_MODE)
        )
        self.embedding_dim = (
            None
            if self.update_mode == DEFAULT_UPDATE_MODE
            else self._resolve_embedding_dim(addon_params)
        )
        self.max_candidate_edges = int(
            addon_params.get("lsh_max_candidate_edges", 8)
        )
        self.candidate_hamming_radius = int(
            addon_params.get("lsh_candidate_hamming_radius", 2)
        )
        self.candidate_label_probe_limit = int(
            addon_params.get("lsh_candidate_label_probe_limit", 24)
        )
        self.entity_candidate_threshold = float(
            addon_params.get("lsh_tau_ent_candidate", 0.5)
        )
        self.merge_sem_threshold = float(
            addon_params.get("lsh_merge_sem_threshold", 0.82)
        )
        self.merge_kw_threshold = float(
            addon_params.get("lsh_merge_kw_threshold", 0.4)
        )
        self.replace_ent_threshold = float(
            addon_params.get("lsh_replace_ent_threshold", 0.8)
        )
        self.replace_sem_threshold = float(
            addon_params.get("lsh_replace_sem_threshold", 0.75)
        )
        self.keep_sem_threshold = float(
            addon_params.get("lsh_keep_sem_threshold", 0.65)
        )
        self.keep_ent_threshold = float(
            addon_params.get("lsh_keep_ent_threshold", 0.5)
        )
        self.containment_max_extra_entities = int(
            addon_params.get("lsh_containment_max_extra_entities", 1)
        )
        self.merge_subset_sem_threshold = float(
            addon_params.get(
                "lsh_merge_subset_sem_threshold",
                max(self.merge_sem_threshold, 0.84),
            )
        )
        self.replace_subset_sem_threshold = float(
            addon_params.get(
                "lsh_replace_subset_sem_threshold",
                max(self.replace_sem_threshold, 0.82),
            )
        )
        self.containment_merge_score_threshold = float(
            addon_params.get("lsh_containment_merge_score_threshold", 0.6)
        )
        self.containment_replace_score_threshold = float(
            addon_params.get("lsh_containment_replace_score_threshold", 0.4)
        )
        self.containment_prefilter_bonus = float(
            addon_params.get("lsh_containment_prefilter_bonus", 0.12)
        )

        self.hyperplanes_path = os.path.join(self.working_dir, "lsh_hyperplanes.npy")
        self.edge_state_path = os.path.join(self.working_dir, "lsh_edge_state.json")
        self.label_index_path = os.path.join(self.working_dir, "lsh_label_index.json")
        self.decision_log_path = os.path.join(
            self.working_dir, "lsh_decision_log.jsonl"
        )

        # Persisted state consists of:
        # 1. fixed hyperplanes
        # 2. per-edge label/version/active state
        # 3. label -> edge reverse index
        if self.update_mode == DEFAULT_UPDATE_MODE:
            self.hyperplanes = None
            self.edge_state = {}
            self.label_index = {}
        else:
            self.hyperplanes = self._load_or_create_hyperplanes()
            self.edge_state = self._load_edge_state()
            self.label_index = self._load_label_index()

    async def process_low_edges(
        self, low_edges: dict[tuple[str, ...], list[dict]] | list[dict]
    ) -> SidecarUpdateResult:
        normalized_input = self._normalize_low_edges(low_edges)
        if not normalized_input:
            return self._empty_result()

        if self.update_mode == DEFAULT_UPDATE_MODE:
            return self._process_low_edges_stage1_direct(low_edges, normalized_input)
        if self.update_mode == RULES_V1_UPDATE_MODE:
            return await self._process_low_edges_rules_v1(low_edges, normalized_input)
        raise ValueError(
            f"Unsupported lsh_update_mode={self.update_mode!r}; "
            f"expected {DEFAULT_UPDATE_MODE!r} or {RULES_V1_UPDATE_MODE!r}"
        )

    def _process_low_edges_stage1_direct(
        self,
        low_edges: dict[tuple[str, ...], list[dict]] | list[dict],
        normalized_input: dict[str, dict],
    ) -> SidecarUpdateResult:
        upsert_edges = [
            {
                "id_set": payload["id_set"],
                "description": payload["description"],
                "keywords": payload["keywords"],
                "source_id": payload["source_id"],
                "weight": payload["weight"],
                "level_hg": payload.get("level_hg", "Low-order Hyperedge"),
            }
            for payload in normalized_input.values()
        ]
        return SidecarUpdateResult(
            upsert_edges=upsert_edges,
            remove_edges=[],
            touched_labels=[],
            stats={
                "input_edges": self._count_input_edges(low_edges),
                "aggregated_input_edges": len(normalized_input),
                "upsert_count": len(upsert_edges),
                "remove_count": 0,
                "touched_label_count": 0,
                "direct_stage1": True,
            },
        )

    async def _process_low_edges_rules_v1(
        self,
        low_edges: dict[tuple[str, ...], list[dict]] | list[dict],
        normalized_input: dict[str, dict],
    ) -> SidecarUpdateResult:
        candidate_items = list(normalized_input.items())
        new_embeddings = await self._embed_payloads(
            [self._build_edge_repr_text(payload) for _, payload in candidate_items]
        )
        new_embedding_map = {
            edge_id: embedding
            for (edge_id, _), embedding in zip(candidate_items, new_embeddings)
        }

        staged_edge_state = self.edge_state.copy()
        staged_label_index = self.label_index.copy()
        cached_embeddings: dict[str, np.ndarray] = {}

        upsert_edges: list[dict] = []
        remove_edges: list[tuple[str, ...]] = []
        touched_labels: set[str] = set()
        bucket_hits: dict[str, int] = {}
        decision_log: list[dict[str, Any]] = []
        decision_counts = {
            "merge": 0,
            "replace_old": 0,
            "keep_both": 0,
        }

        for edge_id, new_payload in normalized_input.items():
            new_embedding = new_embedding_map[edge_id]
            new_signature = self._compute_signature(new_embedding)
            new_label = str(new_signature)

            candidate_ids = self._collect_candidate_edge_ids(
                edge_id=edge_id,
                new_payload=new_payload,
                signature=new_signature,
                label=new_label,
                staged_edge_state=staged_edge_state,
                staged_label_index=staged_label_index,
            )
            bucket_hits[new_label] = len(staged_label_index.get(new_label, []))

            scored_candidates = await self._score_candidates(
                new_payload=new_payload,
                new_embedding=new_embedding,
                candidate_ids=candidate_ids,
                staged_edge_state=staged_edge_state,
                cached_embeddings=cached_embeddings,
            )

            best_candidate = scored_candidates[0] if scored_candidates else None
            action, old_edge_id, old_payload, decision_reason = self._decide_action_by_rules(
                edge_id=edge_id,
                scored_candidates=scored_candidates,
            )

            if action == "merge" and old_payload is not None:
                final_payload = self._build_merged_payload(
                    primary_payload=old_payload,
                    secondary_payload=new_payload,
                )
                target_old_edge_id = old_edge_id
                previous_state = staged_edge_state.get(target_old_edge_id)
            elif action == "replace_old" and old_payload is not None:
                final_payload = self._build_replacement_payload(new_payload, old_payload)
                target_old_edge_id = old_edge_id
                if target_old_edge_id != edge_id:
                    removed_id_set = tuple(staged_edge_state[target_old_edge_id]["id_set"])
                    remove_edges.append(removed_id_set)
                    touched_labels.add(staged_edge_state[target_old_edge_id]["label"])
                    self._mark_edge_inactive(
                        staged_edge_state,
                        staged_label_index,
                        target_old_edge_id,
                        replaced_by=edge_id,
                    )
                    previous_state = staged_edge_state.get(edge_id)
                else:
                    previous_state = staged_edge_state.get(target_old_edge_id)
            else:
                final_payload = new_payload
                target_old_edge_id = old_edge_id
                previous_state = staged_edge_state.get(edge_id)

            final_embedding = new_embedding
            if action in {"merge", "replace_old"}:
                final_embedding = (
                    await self._embed_payloads([self._build_edge_repr_text(final_payload)])
                )[0]

            final_signature = self._compute_signature(final_embedding)
            final_label = str(final_signature)
            final_edge_id = self._edge_id(final_payload["id_set"])

            if previous_state is not None and previous_state.get("active", False):
                touched_labels.add(previous_state["label"])
                if previous_state["label"] != final_label:
                    self._remove_edge_from_label_index(
                        staged_label_index,
                        previous_state["label"],
                        final_edge_id,
                    )

            touched_labels.add(final_label)
            staged_entry = self._build_edge_state_entry(
                edge_key=final_payload["id_set"],
                payload=final_payload,
                signature=final_signature,
                label=final_label,
                previous_state=previous_state,
            )
            staged_edge_state[final_edge_id] = staged_entry
            self._add_edge_to_label_index(staged_label_index, final_label, final_edge_id)
            cached_embeddings[final_edge_id] = final_embedding

            upsert_edges.append(
                {
                    "id_set": final_payload["id_set"],
                    "description": final_payload["description"],
                    "keywords": final_payload["keywords"],
                    "source_id": final_payload["source_id"],
                    "weight": final_payload["weight"],
                    "level_hg": final_payload.get("level_hg", "Low-order Hyperedge"),
                    "signature": final_signature,
                    "label": final_label,
                }
            )

            decision_counts[action] = decision_counts.get(action, 0) + 1
            decision_log.append(
                self._build_decision_log_entry(
                    edge_id=edge_id,
                    new_payload=new_payload,
                    new_label=new_label,
                    action=action,
                    final_edge_id=final_edge_id,
                    target_old_edge_id=target_old_edge_id,
                    scored_candidates=scored_candidates,
                    used_llm=False,
                    reason_override=decision_reason,
                )
            )

        return SidecarUpdateResult(
            upsert_edges=upsert_edges,
            remove_edges=remove_edges,
            touched_labels=sorted(touched_labels),
            stats={
                "input_edges": self._count_input_edges(low_edges),
                "aggregated_input_edges": len(normalized_input),
                "upsert_count": len(upsert_edges),
                "remove_count": len(remove_edges),
                "touched_label_count": len(touched_labels),
                "bucket_hits": bucket_hits,
                "decision_counts": decision_counts,
            },
            staged_edge_state=staged_edge_state,
            staged_label_index=staged_label_index,
            decision_log=decision_log,
        )

    def commit(self, result: SidecarUpdateResult) -> None:
        if self.update_mode == DEFAULT_UPDATE_MODE:
            return
        # Commit only after the hypergraph write succeeds, otherwise sidecar
        # state can move ahead of the main graph state.
        self.edge_state = result.staged_edge_state
        self.label_index = result.staged_label_index
        self._persist_state()
        self._persist_decision_log(result.decision_log)

    def _load_or_create_hyperplanes(self) -> np.ndarray:
        if os.path.exists(self.hyperplanes_path):
            hyperplanes = np.load(self.hyperplanes_path)
            expected_shape = (
                self.num_hyperplanes,
                self.embedding_dim,
            )
            if hyperplanes.shape != expected_shape:
                raise ValueError(
                    "LSH hyperplane shape mismatch: "
                    f"expected {expected_shape}, got {hyperplanes.shape}"
                )
            return hyperplanes

        # Fixed hyperplanes are what make labels stable across update rounds.
        rng = np.random.default_rng(self.random_seed)
        hyperplanes = rng.standard_normal(
            (self.num_hyperplanes, self.embedding_dim)
        )
        np.save(self.hyperplanes_path, hyperplanes)
        logger.info(
            "Created LSH hyperplanes at %s with shape %s",
            self.hyperplanes_path,
            hyperplanes.shape,
        )
        return hyperplanes

    def _resolve_embedding_dim(self, addon_params: dict) -> int:
        configured_dim = addon_params.get("lsh_embedding_dim")
        if configured_dim is not None:
            return int(configured_dim)

        embedding_dim = getattr(self.embedding_func, "embedding_dim", None)
        if embedding_dim is None:
            raise ValueError(
                "LSHSidecar requires embedding dimension metadata. "
                "Provide addon_params['lsh_embedding_dim'] or pass an embedding_func "
                "with an 'embedding_dim' attribute."
            )
        return int(embedding_dim)

    async def _embed_payloads(self, texts: list[str]) -> np.ndarray:
        if not texts:
            return np.empty((0, self.embedding_dim))

        batches = [
            texts[i : i + self.embedding_batch_num]
            for i in range(0, len(texts), self.embedding_batch_num)
        ]
        embeddings_list = []
        for batch in batches:
            result = self.embedding_func(batch)
            if inspect.isawaitable(result):
                result = await result
            embeddings_list.append(np.asarray(result))

        return np.concatenate(embeddings_list, axis=0)

    def _load_edge_state(self) -> dict[str, dict]:
        raw_state = load_json(self.edge_state_path) or {}
        normalized_state: dict[str, dict] = {}

        for edge_id, payload in raw_state.items():
            entry = dict(payload)
            entry["edge_key"] = tuple(entry["edge_key"])
            entry["id_set"] = tuple(entry["id_set"])
            normalized_state[edge_id] = entry

        return normalized_state

    def _load_label_index(self) -> dict[str, list[str]]:
        raw_index = load_json(self.label_index_path) or {}
        normalized_index: dict[str, list[str]] = {}

        for label, edge_ids in raw_index.items():
            deduped = sorted(set(edge_ids))
            if deduped:
                normalized_index[label] = deduped

        return normalized_index

    def _persist_state(self) -> None:
        serializable_edge_state = {
            edge_id: self._serialize_edge_state_entry(entry)
            for edge_id, entry in self.edge_state.items()
        }
        serializable_label_index = {
            label: sorted(set(edge_ids))
            for label, edge_ids in self.label_index.items()
            if edge_ids
        }

        write_json(serializable_edge_state, self.edge_state_path)
        write_json(serializable_label_index, self.label_index_path)

    def _normalize_low_edges(
        self, low_edges: dict[tuple[str, ...], list[dict]] | list[dict]
    ) -> dict[str, dict]:
        aggregated: dict[str, dict] = {}

        if isinstance(low_edges, dict):
            iterable = low_edges.values()
        else:
            iterable = [[edge] for edge in low_edges]

        for records in iterable:
            if not records:
                continue

            for record in records:
                if record.get("level_hg") != "Low-order Hyperedge":
                    continue
                normalized_record = self._normalize_single_edge_record(record)
                if normalized_record is None:
                    continue
                edge_id = self._edge_id(normalized_record["id_set"])

                if edge_id in aggregated:
                    aggregated[edge_id] = self._merge_edge_payloads(
                        [aggregated[edge_id], normalized_record]
                    )
                else:
                    aggregated[edge_id] = normalized_record

        return aggregated

    def _normalize_single_edge_record(self, record: dict) -> dict | None:
        # Normalize the edge key so entity order does not matter.
        entities = record.get("entityN", [])
        if isinstance(entities, str) or not isinstance(entities, (list, tuple, set)):
            logger.warning(
                "Skip malformed low-order edge with invalid entityN: %r", entities
            )
            return None

        cleaned_entities = [
            str(entity).strip() for entity in entities if str(entity).strip()
        ]
        if not cleaned_entities:
            logger.warning("Skip malformed low-order edge with empty entityN: %r", record)
            return None

        edge_key = tuple(sorted(cleaned_entities))
        return {
            "id_set": edge_key,
            "description": self._join_unique_values([record.get("description", "")]),
            "keywords": self._join_unique_values([record.get("keywords", "")]),
            "source_id": self._join_unique_values([record.get("source_id", "")]),
            "weight": float(record.get("weight", 0.0) or 0.0),
            "level_hg": record.get("level_hg", "Low-order Hyperedge"),
        }

    def _merge_edge_payloads(self, payloads: list[dict]) -> dict:
        if not payloads:
            raise ValueError("payloads must not be empty")

        edge_key = payloads[0]["id_set"]
        for payload in payloads[1:]:
            if tuple(payload["id_set"]) != tuple(edge_key):
                raise ValueError("cannot merge payloads with different edge keys")

        return {
            "id_set": tuple(edge_key),
            "description": self._join_unique_values(
                payload["description"] for payload in payloads
            ),
            "keywords": self._join_unique_values(
                payload["keywords"] for payload in payloads
            ),
            "source_id": self._join_unique_values(
                payload["source_id"] for payload in payloads
            ),
            "weight": float(sum(payload.get("weight", 0.0) for payload in payloads)),
            "level_hg": "Low-order Hyperedge",
        }

    def _build_merged_payload(
        self,
        primary_payload: dict,
        secondary_payload: dict,
    ) -> dict:
        payloads = [primary_payload, secondary_payload]
        return {
            "id_set": tuple(primary_payload["id_set"]),
            "description": self._join_unique_values(
                payload["description"] for payload in payloads
            ),
            "keywords": self._join_unique_values(
                payload["keywords"] for payload in payloads
            ),
            "source_id": self._join_unique_values(
                payload["source_id"] for payload in payloads
            ),
            "weight": float(sum(payload.get("weight", 0.0) for payload in payloads)),
            "level_hg": primary_payload.get("level_hg", "Low-order Hyperedge"),
        }

    def _active_edge_payload(self, edge_id: str) -> dict | None:
        state = self.edge_state.get(edge_id)
        if state is None or not state.get("active", False):
            return None

        return {
            "id_set": tuple(state["id_set"]),
            "description": state.get("description", ""),
            "keywords": state.get("keywords", ""),
            "source_id": state.get("source_id", ""),
            "weight": float(state.get("weight", 0.0) or 0.0),
            "level_hg": state.get("level", "Low-order Hyperedge"),
        }

    def _state_entry_to_payload(self, state: dict) -> dict:
        return {
            "id_set": tuple(state["id_set"]),
            "description": state.get("description", ""),
            "keywords": state.get("keywords", ""),
            "source_id": state.get("source_id", ""),
            "weight": float(state.get("weight", 0.0) or 0.0),
            "level_hg": state.get("level", "Low-order Hyperedge"),
        }

    def _build_edge_repr_text(self, payload: dict) -> str:
        id_set_repr = ",".join(payload["id_set"])
        return (
            f'{payload.get("keywords", "")} [SEP] '
            f"{id_set_repr} [SEP] "
            f'{payload.get("description", "")}'
        )

    def _compute_signature(self, embedding: np.ndarray) -> int:
        normalized = np.asarray(embedding, dtype=float)
        norm = np.linalg.norm(normalized)
        if norm > 0:
            normalized = normalized / norm

        # SimHash-style signature from projections onto fixed hyperplanes.
        projections = np.dot(self.hyperplanes, normalized)
        bits = (projections > 0).astype(int)
        return int("".join(map(str, bits.tolist())), 2)

    def _build_edge_state_entry(
        self,
        edge_key: tuple[str, ...],
        payload: dict,
        signature: int,
        label: str,
        previous_state: dict | None,
    ) -> dict:
        version = 1
        if previous_state is not None:
            version = int(previous_state.get("version", 0)) + 1

        # Store a full snapshot of the current sidecar state for this edge.
        return {
            "edge_key": tuple(edge_key),
            "id_set": tuple(payload["id_set"]),
            "description": payload["description"],
            "keywords": payload["keywords"],
            "source_id": payload["source_id"],
            "weight": float(payload["weight"]),
            "signature": str(signature),
            "label": label,
            "active": True,
            "level": payload.get("level_hg", "Low-order Hyperedge"),
            "version": version,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }

    def _serialize_edge_state_entry(self, entry: dict) -> dict:
        serialized = dict(entry)
        serialized["edge_key"] = list(serialized["edge_key"])
        serialized["id_set"] = list(serialized["id_set"])
        return serialized

    def _empty_result(self) -> SidecarUpdateResult:
        return SidecarUpdateResult(
            upsert_edges=[],
            remove_edges=[],
            touched_labels=[],
            stats={
                "input_edges": 0,
                "aggregated_input_edges": 0,
                "upsert_count": 0,
                "remove_count": 0,
                "touched_label_count": 0,
                "bucket_hits": {},
                "decision_counts": {},
            },
        )

    def _add_edge_to_label_index(
        self, label_index: dict[str, list[str]], label: str, edge_id: str
    ) -> None:
        members = set(label_index.get(label, []))
        members.add(edge_id)
        label_index[label] = sorted(members)

    def _remove_edge_from_label_index(
        self, label_index: dict[str, list[str]], label: str, edge_id: str
    ) -> None:
        members = set(label_index.get(label, []))
        if edge_id not in members:
            return

        members.remove(edge_id)
        if members:
            label_index[label] = sorted(members)
        else:
            label_index.pop(label, None)

    def _join_unique_values(self, values) -> str:
        flattened: list[str] = []
        for value in values:
            if value is None:
                continue
            if isinstance(value, str):
                flattened.extend(
                    split_string_by_multi_markers(value, [GRAPH_FIELD_SEP])
                )
            else:
                flattened.append(str(value))

        # Keep the same field separator convention as the main HyperRAG flow.
        return GRAPH_FIELD_SEP.join(sorted(set(v for v in flattened if v)))

    def _edge_id(self, edge_key: tuple[str, ...]) -> str:
        return "::".join(edge_key)

    def _count_input_edges(
        self, low_edges: dict[tuple[str, ...], list[dict]] | list[dict]
    ) -> int:
        if isinstance(low_edges, dict):
            return sum(len(records) for records in low_edges.values())
        return len(low_edges)

    def _collect_candidate_edge_ids(
        self,
        edge_id: str,
        new_payload: dict,
        signature: int,
        label: str,
        staged_edge_state: dict[str, dict],
        staged_label_index: dict[str, list[str]],
    ) -> list[str]:
        candidate_ids: list[str] = []
        seen: set[str] = set()

        if edge_id in staged_edge_state and staged_edge_state[edge_id].get("active", False):
            candidate_ids.append(edge_id)
            seen.add(edge_id)

        for candidate_id in self._collect_bucket_members(
            label=label,
            staged_edge_state=staged_edge_state,
            staged_label_index=staged_label_index,
        ):
            if candidate_id in seen:
                continue
            candidate_ids.append(candidate_id)
            seen.add(candidate_id)
            if len(candidate_ids) >= self.max_candidate_edges:
                return candidate_ids

        for nearby_label in self._find_nearby_labels(
            signature=signature,
            current_label=label,
            staged_label_index=staged_label_index,
        ):
            for candidate_id in self._collect_bucket_members(
                label=nearby_label,
                staged_edge_state=staged_edge_state,
                staged_label_index=staged_label_index,
            ):
                if candidate_id in seen:
                    continue
                candidate_ids.append(candidate_id)
                seen.add(candidate_id)
                if len(candidate_ids) >= self.max_candidate_edges:
                    return candidate_ids

        entity_fallback_ids = self._find_entity_overlap_candidates(
            new_payload, staged_edge_state
        )
        for candidate_id in entity_fallback_ids:
            if candidate_id in seen:
                continue
            candidate_ids.append(candidate_id)
            seen.add(candidate_id)
            if len(candidate_ids) >= self.max_candidate_edges:
                return candidate_ids

        return candidate_ids[: self.max_candidate_edges]

    def _collect_bucket_members(
        self,
        label: str,
        staged_edge_state: dict[str, dict],
        staged_label_index: dict[str, list[str]],
    ) -> list[str]:
        members: list[str] = []
        for candidate_id in staged_label_index.get(label, []):
            state = staged_edge_state.get(candidate_id)
            if state is None or not state.get("active", False):
                continue
            members.append(candidate_id)
        return members

    def _find_nearby_labels(
        self,
        signature: int,
        current_label: str,
        staged_label_index: dict[str, list[str]],
    ) -> list[str]:
        if self.candidate_hamming_radius <= 0:
            return []

        nearby: list[tuple[int, int, str]] = []
        for candidate_label, members in staged_label_index.items():
            if candidate_label == current_label or not members:
                continue
            try:
                candidate_signature = int(candidate_label)
            except (TypeError, ValueError):
                continue
            hamming_distance = self._hamming_distance(signature, candidate_signature)
            if hamming_distance <= self.candidate_hamming_radius:
                nearby.append((hamming_distance, len(members), candidate_label))

        nearby.sort(key=lambda item: (item[0], item[1], item[2]))
        if self.candidate_label_probe_limit > 0:
            nearby = nearby[: self.candidate_label_probe_limit]
        return [candidate_label for _, _, candidate_label in nearby]

    def _find_entity_overlap_candidates(
        self,
        new_payload: dict,
        staged_edge_state: dict[str, dict],
    ) -> list[str]:
        new_entities = set(new_payload["id_set"])
        scored: list[tuple[float, str]] = []
        for candidate_id, state in staged_edge_state.items():
            if not state.get("active", False):
                continue
            old_entities = set(state["id_set"])
            score = self._jaccard_score(new_entities, old_entities)
            if score >= self.entity_candidate_threshold:
                scored.append((score, candidate_id))

        scored.sort(key=lambda item: (-item[0], item[1]))
        return [candidate_id for _, candidate_id in scored]

    async def _score_candidates(
        self,
        new_payload: dict,
        new_embedding: np.ndarray,
        candidate_ids: list[str],
        staged_edge_state: dict[str, dict],
        cached_embeddings: dict[str, np.ndarray],
    ) -> list[dict[str, Any]]:
        if not candidate_ids:
            return []

        missing_ids = [
            candidate_id
            for candidate_id in candidate_ids
            if candidate_id not in cached_embeddings
        ]
        if missing_ids:
            old_texts = [
                self._build_edge_repr_text(
                    self._state_entry_to_payload(staged_edge_state[candidate_id])
                )
                for candidate_id in missing_ids
            ]
            old_embeddings = await self._embed_payloads(old_texts)
            for candidate_id, embedding in zip(missing_ids, old_embeddings):
                cached_embeddings[candidate_id] = embedding

        scored_candidates: list[dict[str, Any]] = []
        for candidate_id in candidate_ids:
            state = staged_edge_state.get(candidate_id)
            if state is None or not state.get("active", False):
                continue
            old_payload = self._state_entry_to_payload(state)
            features = self._compute_pair_features(
                new_payload=new_payload,
                new_embedding=new_embedding,
                old_payload=old_payload,
                old_embedding=cached_embeddings[candidate_id],
            )
            scored_candidates.append(
                {
                    "edge_id": candidate_id,
                    "payload": old_payload,
                    **features,
                }
            )

        scored_candidates.sort(
            key=lambda item: (-item["prefilter_score"], item["edge_id"])
        )
        return scored_candidates

    def _compute_pair_features(
        self,
        new_payload: dict,
        new_embedding: np.ndarray,
        old_payload: dict,
        old_embedding: np.ndarray,
    ) -> dict[str, Any]:
        new_entities = set(new_payload["id_set"])
        old_entities = set(old_payload["id_set"])
        new_keywords = self._keyword_set(new_payload.get("keywords", ""))
        old_keywords = self._keyword_set(old_payload.get("keywords", ""))
        new_sources = self._source_id_set(new_payload.get("source_id", ""))
        old_sources = self._source_id_set(old_payload.get("source_id", ""))
        shared_entities = new_entities & old_entities

        s_ent = self._jaccard_score(new_entities, old_entities)
        s_sem = self._cosine_similarity(new_embedding, old_embedding)
        s_kw = self._jaccard_score(new_keywords, old_keywords)
        src_overlap = self._jaccard_score(new_sources, old_sources)
        src_gain = len(new_sources - old_sources) / max(1, len(new_sources))
        entity_overlap_coeff = self._overlap_coefficient(new_entities, old_entities)
        new_entity_coverage = len(shared_entities) / max(1, len(new_entities))
        old_entity_coverage = len(shared_entities) / max(1, len(old_entities))
        entity_size_delta = len(new_entities) - len(old_entities)
        entity_extra_count = abs(entity_size_delta)
        exact_entity_match = new_entities == old_entities
        new_is_subset_of_old = (
            bool(new_entities)
            and len(new_entities) < len(old_entities)
            and new_entities <= old_entities
        )
        old_is_subset_of_new = (
            bool(old_entities)
            and len(old_entities) < len(new_entities)
            and old_entities <= new_entities
        )
        small_containment = (
            entity_extra_count <= self.containment_max_extra_entities
            and (new_is_subset_of_old or old_is_subset_of_new)
        )
        support_new = self._simple_support_score(new_payload)
        support_old = self._simple_support_score(old_payload)
        specificity_new = self._simple_specificity_score(new_payload)
        specificity_old = self._simple_specificity_score(old_payload)
        s_sup = (support_new - support_old) / (support_new + support_old + 1e-9)
        s_spec = (specificity_new - specificity_old) / (
            abs(specificity_new) + abs(specificity_old) + 1e-9
        )
        s_contra = 0.0

        score_merge = (
            0.30 * s_ent
            + 0.30 * s_sem
            + 0.10 * s_kw
            + 0.15 * src_overlap
            + 0.15 * src_gain
            - 0.10 * s_contra
        )
        score_replace = (
            0.50 * score_merge
            + 0.25 * max(0.0, s_sup)
            + 0.25 * max(0.0, s_spec)
        )
        prefilter_score = (
            0.35 * s_ent
            + 0.30 * s_sem
            + 0.15 * s_kw
            + 0.10 * entity_overlap_coeff
            + (
                self.containment_prefilter_bonus
                if small_containment
                else 0.0
            )
        )

        return {
            "s_ent": round(float(s_ent), 6),
            "s_sem": round(float(s_sem), 6),
            "s_kw": round(float(s_kw), 6),
            "shared_entity_count": len(shared_entities),
            "entity_overlap_coeff": round(float(entity_overlap_coeff), 6),
            "new_entity_coverage": round(float(new_entity_coverage), 6),
            "old_entity_coverage": round(float(old_entity_coverage), 6),
            "entity_size_delta": entity_size_delta,
            "entity_extra_count": entity_extra_count,
            "exact_entity_match": exact_entity_match,
            "new_is_subset_of_old": new_is_subset_of_old,
            "old_is_subset_of_new": old_is_subset_of_new,
            "small_containment": small_containment,
            "src_overlap": round(float(src_overlap), 6),
            "src_gain": round(float(src_gain), 6),
            "s_sup": round(float(s_sup), 6),
            "s_spec": round(float(s_spec), 6),
            "s_contra": round(float(s_contra), 6),
            "support_new": round(float(support_new), 6),
            "support_old": round(float(support_old), 6),
            "specificity_new": round(float(specificity_new), 6),
            "specificity_old": round(float(specificity_old), 6),
            "score_merge": round(float(score_merge), 6),
            "score_replace": round(float(score_replace), 6),
            "prefilter_score": round(float(prefilter_score), 6),
        }

    def _simple_support_score(self, payload: dict) -> float:
        source_count = len(self._source_id_set(payload.get("source_id", "")))
        weight = float(payload.get("weight", 0.0) or 0.0)
        return float(np.log1p(source_count) + np.log1p(max(weight, 0.0)))

    def _simple_specificity_score(self, payload: dict) -> float:
        description_tokens = self._tokenize_text(payload.get("description", ""))
        keyword_count = len(self._keyword_set(payload.get("keywords", "")))
        return min(1.0, len(description_tokens) / 64.0) + min(
            1.0, keyword_count / 8.0
        )

    def _source_id_set(self, value: str) -> set[str]:
        return {
            part.strip()
            for part in split_string_by_multi_markers(value or "", [GRAPH_FIELD_SEP])
            if str(part).strip()
        }

    def _keyword_set(self, value: str) -> set[str]:
        keywords: set[str] = set()
        for part in split_string_by_multi_markers(value or "", [GRAPH_FIELD_SEP]):
            for keyword in re.split(r"\s*,\s*", part.strip()):
                cleaned = keyword.strip().lower()
                if cleaned:
                    keywords.add(cleaned)
        return keywords

    def _tokenize_text(self, value: str) -> list[str]:
        return re.findall(r"[A-Za-z0-9]+", (value or "").lower())

    def _jaccard_score(self, left: set[str], right: set[str]) -> float:
        if not left and not right:
            return 1.0
        union = left | right
        if not union:
            return 0.0
        return len(left & right) / len(union)

    def _overlap_coefficient(self, left: set[str], right: set[str]) -> float:
        if not left and not right:
            return 1.0
        denominator = min(len(left), len(right))
        if denominator == 0:
            return 0.0
        return len(left & right) / denominator

    def _cosine_similarity(self, left: np.ndarray, right: np.ndarray) -> float:
        left_vec = np.asarray(left, dtype=float)
        right_vec = np.asarray(right, dtype=float)
        left_norm = np.linalg.norm(left_vec)
        right_norm = np.linalg.norm(right_vec)
        if left_norm == 0 or right_norm == 0:
            return 0.0
        return float(np.dot(left_vec, right_vec) / (left_norm * right_norm))

    def _hamming_distance(self, left_signature: int, right_signature: int) -> int:
        return int((left_signature ^ right_signature).bit_count())

    def _should_merge(self, scored_candidate: dict[str, Any]) -> bool:
        if scored_candidate.get("exact_entity_match", False):
            return (
                scored_candidate["s_sem"] >= self.merge_sem_threshold
                and scored_candidate["s_kw"] >= self.merge_kw_threshold
            )

        if not scored_candidate.get("small_containment", False):
            return False

        if not scored_candidate.get("new_is_subset_of_old", False):
            return False

        return (
            scored_candidate["s_sem"] >= self.merge_subset_sem_threshold
            and scored_candidate["score_merge"]
            >= self.containment_merge_score_threshold
            and (
                scored_candidate["s_kw"] >= self.merge_kw_threshold
                or scored_candidate["src_overlap"] > 0.0
                or scored_candidate["specificity_new"]
                <= scored_candidate["specificity_old"]
            )
        )

    def _should_replace(self, scored_candidate: dict[str, Any]) -> bool:
        support_not_weaker = (
            scored_candidate["support_new"] >= scored_candidate["support_old"]
        )
        specificity_not_weaker = (
            scored_candidate["specificity_new"]
            >= scored_candidate["specificity_old"]
        )
        stronger_in_one = (
            scored_candidate["support_new"] > scored_candidate["support_old"]
            or scored_candidate["specificity_new"]
            > scored_candidate["specificity_old"]
        )

        if (
            scored_candidate["s_ent"] >= self.replace_ent_threshold
            and scored_candidate["s_sem"] >= self.replace_sem_threshold
            and support_not_weaker
            and specificity_not_weaker
            and stronger_in_one
        ):
            return True

        if not scored_candidate.get("small_containment", False):
            return False

        if not scored_candidate.get("old_is_subset_of_new", False):
            return False

        return (
            scored_candidate["s_sem"] >= self.replace_subset_sem_threshold
            and scored_candidate["score_replace"]
            >= self.containment_replace_score_threshold
            and support_not_weaker
            and specificity_not_weaker
            and stronger_in_one
        )

    def _should_keep_both(self, scored_candidate: dict[str, Any]) -> bool:
        return (
            scored_candidate["s_ent"] < self.keep_ent_threshold
            or scored_candidate["s_sem"] < self.keep_sem_threshold
        )

    def _build_replacement_payload(self, new_payload: dict, old_payload: dict) -> dict:
        return {
            "id_set": tuple(new_payload["id_set"]),
            "description": new_payload["description"],
            "keywords": self._join_unique_values(
                [new_payload.get("keywords", ""), old_payload.get("keywords", "")]
            ),
            "source_id": self._join_unique_values(
                [new_payload.get("source_id", ""), old_payload.get("source_id", "")]
            ),
            "weight": float(
                max(
                    float(new_payload.get("weight", 0.0) or 0.0),
                    float(old_payload.get("weight", 0.0) or 0.0),
                )
            ),
            "level_hg": "Low-order Hyperedge",
        }

    def _decide_action_by_rules(
        self,
        edge_id: str,
        scored_candidates: list[dict[str, Any]],
    ) -> tuple[str, str | None, dict | None, str]:
        best_candidate = scored_candidates[0] if scored_candidates else None
        action = "keep_both"
        old_edge_id = None
        old_payload = None

        if best_candidate is not None:
            old_edge_id = best_candidate["edge_id"]
            old_payload = best_candidate["payload"]

            if old_edge_id == edge_id:
                if self._should_replace(best_candidate):
                    action = "replace_old"
                else:
                    action = "merge"
            elif self._should_merge(best_candidate):
                action = "merge"
            elif self._should_replace(best_candidate):
                action = "replace_old"
            elif self._should_keep_both(best_candidate):
                action = "keep_both"
            else:
                action = "keep_both"

        return (
            action,
            old_edge_id,
            old_payload,
            self._build_decision_reason(action, best_candidate),
        )

    def _mark_edge_inactive(
        self,
        staged_edge_state: dict[str, dict],
        staged_label_index: dict[str, list[str]],
        edge_id: str,
        replaced_by: str,
    ) -> None:
        state = staged_edge_state.get(edge_id)
        if state is None or not state.get("active", False):
            return

        updated = dict(state)
        updated["active"] = False
        updated["replaced_by"] = replaced_by
        updated["updated_at"] = datetime.now(timezone.utc).isoformat()
        staged_edge_state[edge_id] = updated
        self._remove_edge_from_label_index(staged_label_index, state["label"], edge_id)

    def _build_decision_log_entry(
        self,
        edge_id: str,
        new_payload: dict,
        new_label: str,
        action: str,
        final_edge_id: str,
        target_old_edge_id: str | None,
        scored_candidates: list[dict[str, Any]],
        used_llm: bool = False,
        reason_override: str | None = None,
        llm_response: str | None = None,
    ) -> dict[str, Any]:
        top_candidate = scored_candidates[0] if scored_candidates else None
        return {
            "edge_id": edge_id,
            "new_edge_id": edge_id,
            "new_id_set": list(new_payload["id_set"]),
            "new_label": new_label,
            "action": action,
            "final_edge_id": final_edge_id,
            "target_old_edge_id": target_old_edge_id,
            "candidate_old_edge_ids": [item["edge_id"] for item in scored_candidates],
            "score_merge": top_candidate.get("score_merge") if top_candidate else None,
            "score_replace": top_candidate.get("score_replace") if top_candidate else None,
            "used_llm": used_llm,
            "reason": reason_override or self._build_decision_reason(action, top_candidate),
            "llm_response": llm_response,
            "top_candidate_features": (
                {
                    key: value
                    for key, value in top_candidate.items()
                    if key not in {"edge_id", "payload"}
                }
                if top_candidate is not None
                else {}
            ),
        }

    def _build_decision_reason(
        self, action: str, top_candidate: dict[str, Any] | None
    ) -> str:
        if top_candidate is None:
            return "no viable candidate found"
        if action == "merge":
            if top_candidate.get("new_is_subset_of_old", False):
                return "new edge is contained by the old edge and was absorbed into it"
            return "same-key or high-overlap candidate passed merge thresholds"
        if action == "replace_old":
            if top_candidate.get("old_is_subset_of_new", False):
                return "new edge strictly extends the old edge and is at least as strong"
            return "candidate passed replace thresholds and new edge is stronger"
        if top_candidate.get("small_containment", False):
            return "containment candidate found, but evidence stayed below merge/replace thresholds"
        return "candidate did not meet merge or replace thresholds"

    def _persist_decision_log(self, decision_log: list[dict[str, Any]]) -> None:
        if not decision_log:
            return
        with open(self.decision_log_path, "a", encoding="utf-8") as handle:
            for row in decision_log:
                handle.write(json.dumps(row, ensure_ascii=False) + "\n")

