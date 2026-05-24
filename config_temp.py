# -*- coding: utf-8 -*-

import os


def _read_str_env(*names: str, default: str = "") -> str:
    for name in names:
        value = os.getenv(name)
        if value is not None and value.strip():
            return value.strip()
    return default


def _read_int_env(name: str, default: int) -> int:
    value = os.getenv(name)
    if value is None or not value.strip():
        return default
    return int(value.strip())


LLM_BASE_URL = _read_str_env(
    "HYPERRAG_LLM_BASE_URL",
    "OPENAI_BASE_URL",
    default="https://ark.cn-beijing.volces.com/api/v3",
)
LLM_API_KEY = _read_str_env(
    "HYPERRAG_LLM_API_KEY",
    "OPENAI_API_KEY",
    default="",
)
LLM_MODEL = _read_str_env(
    "HYPERRAG_LLM_MODEL",
    "OPENAI_MODEL",
    default="ep-20260323183302-p4pml",
)

EMB_BASE_URL = _read_str_env(
    "HYPERRAG_EMB_BASE_URL",
    default="https://api.siliconflow.cn/v1/",
)
EMB_API_KEY = _read_str_env(
    "HYPERRAG_EMB_API_KEY",
    default="",
)
EMB_MODEL = _read_str_env(
    "HYPERRAG_EMB_MODEL",
    default="BAAI/bge-m3",
)
EMB_DIM = _read_int_env("HYPERRAG_EMB_DIM", 1024)
