# HyperRAG 项目交接展示报告

更新时间：2026-05-08

本文档用于支撑一次项目交接展示。建议把它拆成 PPT 使用：前半部分讲 RAG 和 Hypergraph RAG 的背景，后半部分讲当前代码、增量更新实现、可运行流程、部署注意事项和后续工作。

## 1. 交接目标

本次交接的目标不是只展示实验现象，而是让接手者理解：

- RAG 要解决什么问题。
- 为什么普通 RAG 可能不够。
- 为什么引入图结构和超图结构。
- 当前 HyperRAG 项目中已有的能力是什么。
- 本项目新增的低阶超边增量更新流程做了什么。
- 当前哪些入口已经可用。
- 后续如果做后端封装和 Docker 部署，需要注意什么。

一句话概括当前项目状态：

> 当前项目已经具备可运行的 HyperRAG 构建、查询和低阶超边增量更新能力，其中 `rules_v1` 是当前主要增量维护策略，`stage1` 是直接增量写入对照基线。

## 2. RAG 基础介绍

### 2.1 RAG 是什么

RAG，全称 Retrieval-Augmented Generation，即检索增强生成。

它的基本思想是：

1. 用户提出问题。
2. 系统从外部知识库中检索相关内容。
3. 将检索到的内容作为上下文提供给大语言模型。
4. 大语言模型基于问题和上下文生成回答。

RAG 的核心价值是让模型回答时不只依赖参数记忆，而是能够利用外部知识库。

### 2.2 普通 RAG 的典型流程

普通 RAG 通常包括以下步骤：

```text
原始文档
  -> 文本切分
  -> 向量化
  -> 向量数据库存储
  -> 用户问题向量化
  -> Top-K 相似文本检索
  -> 拼接上下文
  -> LLM 生成回答
```

主要组件包括：

- 文档加载器
- 文本切分器
- embedding 模型
- 向量数据库
- 检索器
- 大语言模型

### 2.3 RAG 的优势

RAG 相比直接调用 LLM 有明显优势：

- 能接入私有知识库。
- 能降低幻觉。
- 能更新知识而不必重新训练模型。
- 能提供一定程度的可追溯上下文。
- 能把模型能力和业务数据结合起来。

### 2.4 普通 RAG 的局限

普通 RAG 也有一些天然问题：

- 只按文本块相似度检索，容易忽略实体关系。
- 文档切块后，上下文结构被打散。
- 多跳问题需要跨多个实体或事实，普通 Top-K 检索不稳定。
- 检索结果可能包含相关片段，但缺少结构化关系。
- 增量更新时，新旧知识之间的关系难以维护。

因此，在复杂知识场景下，只靠文本块向量检索往往不够。

## 3. 从 RAG 到 Graph RAG

### 3.1 Graph RAG 的动机

Graph RAG 希望解决普通 RAG 只检索文本片段、不理解关系结构的问题。

它会从文档中抽取：

- 实体
- 实体属性
- 实体之间的关系

然后构建图结构：

```text
实体 = 节点
关系 = 边
```

查询时不仅看文本相似度，还可以沿着图结构检索相关实体和关系。

### 3.2 Graph RAG 的优势

Graph RAG 适合：

- 多实体问题
- 多跳推理问题
- 知识关联密集的领域
- 需要解释实体关系的问答

它可以让检索结果从“相似文本块”变成“相关实体和关系网络”。

### 3.3 Graph RAG 的不足

普通图结构通常是 pairwise 的，也就是一条边连接两个实体。

但真实知识里经常存在超过两个实体共同参与的关系，比如：

- 某个医生、疾病、治疗方案、证据来源之间的关系。
- 某个实验、药物、症状、病人群体之间的共同关联。
- 某个事件中多个角色、地点、时间、动作共同构成的事实。

如果强行拆成两两关系，可能损失高阶语义。

这就是引入 Hypergraph RAG 的原因。

## 4. Hypergraph RAG 介绍

### 4.1 超图是什么

普通图中，一条边连接两个节点。

超图中，一条超边可以连接多个节点。

```text
普通图边：
A -- B

超图超边：
{A, B, C, D}
```

超图更适合表达多实体共同参与的关系。

### 4.2 HyperRAG 的核心思想

HyperRAG 将知识组织成超图：

- 实体作为顶点。
- 低阶超边表示较简单的实体关系。
- 高阶超边表示多个实体共同构成的复杂关系。
- 查询时同时利用实体、关系和超图结构进行检索。

在当前项目中，HyperRAG 的目标是让 RAG 不只依赖文本相似度，而是利用超图中的实体和高阶关系提升检索质量。

### 4.3 HyperRAG 的典型流程

当前项目中的 HyperRAG 流程可以概括为：

```text
文档输入
  -> 文本切分
  -> LLM 抽取实体和超边
  -> 构建超图数据库
  -> 构建实体向量库
  -> 构建关系向量库
  -> 查询时检索实体和关系
  -> 组织上下文
  -> LLM 生成回答
```

### 4.4 当前项目中的超边类型

当前实现中主要区分：

- Low-order Hyperedge
- High-order Hyperedge

低阶超边通常表达较简单的实体关系，是当前增量更新重点维护的对象。

高阶超边继续走原始 HyperRAG 的合并和写入逻辑，目前不由新增的 LSH sidecar 维护。

## 5. 当前项目整体结构

项目核心目录：

```text
Hyper-RAG-main/
  hyperrag/
  reproduce/
  evaluate/
  web-ui/
  docs/
  Results/
  config_temp.py
```

### 5.1 `hyperrag/`

这是核心库目录。

主要文件：

- `hyperrag.py`
- `operate.py`
- `lsh_sidecar.py`
- `storage.py`
- `base.py`
- `llm.py`
- `prompt.py`
- `utils.py`

职责：

- 提供 HyperRAG 类。
- 负责文档插入和查询。
- 负责实体、关系和超边抽取。
- 管理 KV、向量数据库和超图数据库。
- 接入本项目新增的增量更新逻辑。

### 5.2 `reproduce/`

这是当前最可靠的可运行入口目录。

关键文件：

- `smoke_hyperrag_api_incremental.py`
- `run_incremental_workflow.py`
- `test_hyperrag_lsh_stage1_minimal.py`

职责：

- 验证增量流程。
- 提供 `rules_v1` / `stage1` 运行入口。
- 提供最小化本地测试。

### 5.3 `evaluate/`

这是评估脚本目录。

关键文件：

- `evaluate_by_selection.py`
- `evaluate_by_scoring.py`

职责：

- 使用 LLM judge 做选择式评估。
- 使用 LLM judge 做打分式评估。

当前这两个脚本还是原始评估脚本，需要按固定目录准备输入文件。

### 5.4 `web-ui/`

这是原始 Web UI 相关目录。

它包含：

- FastAPI 后端
- React 前端
- 文件上传
- 图可视化
- 设置管理

当前判断：

- 可参考其中部分后端思路。
- 不建议直接作为最终增量部署后端。
- 后续部署建议新建更干净的 backend-only 服务。

## 6. 已有 HyperRAG 工作流

### 6.1 文档插入

核心 API：

```python
await rag.ainsert(["document text"])
```

主要过程：

1. 计算文档 ID。
2. 过滤已存在文档。
3. 对文档切块。
4. 将 chunk 写入 chunk 向量库。
5. 调用 LLM 抽取实体和关系。
6. 写入超图。
7. 写入实体向量库和关系向量库。
8. 持久化所有存储。

### 6.2 查询

核心 API：

```python
await rag.aquery("question", QueryParam(mode="hyper"))
```

支持模式：

- `hyper`
- `hyper-lite`
- `graph`
- `naive`
- `llm`

对于当前增量项目，推荐优先使用：

```text
mode="hyper"
```

## 7. 本项目新增增量更新工作

这一部分是交接重点。

### 7.1 为什么要做增量更新

原始 HyperRAG 更接近一次性构建知识库：

```text
全部文档 -> 抽取实体/超边 -> 构建完整超图
```

但实际部署中，知识库通常会持续更新：

- 新文档不断进入。
- 旧实体关系可能被新信息补充。
- 某些低阶关系需要合并。
- 某些旧关系可能被更完整的新关系替代。

如果每次都 full rebuild，成本高、速度慢，也不适合服务化部署。

因此本项目新增了低阶超边增量维护逻辑。

### 7.2 当前支持的两种模式

当前支持：

```text
stage1
rules_v1
```

### 7.3 `stage1` 模式

`stage1` 是直接增量写入基线。

特点：

- 不创建 LSH sidecar 文件。
- 不做复杂新旧关系判断。
- 只做当前批次内的低阶边规范化和聚合。
- 适合作为对照组。

作用：

- 用来说明直接增量写入的效果。
- 与 `rules_v1` 对比，验证规则维护是否有价值。

### 7.4 `rules_v1` 模式

`rules_v1` 是当前主要增量维护策略。

核心思想：

> 使用 LSH sidecar 找到可能相关的旧低阶边，再用规则判断新边应该合并、替换旧边，还是保留为新边。

它不是简单地把新边全部插入，而是维护新旧低阶边之间的关系。

### 7.5 LSH sidecar 的作用

LSH sidecar 是一个旁路状态系统，不直接写主超图。

它负责：

- 维护低阶超边状态。
- 为低阶边计算稳定签名。
- 用 label/bucket 快速找到候选旧边。
- 记录决策日志。
- 返回需要写入或删除的超边变化。

主图写入仍由 `operate.py` 完成。

### 7.6 `rules_v1` 更新流程

完整流程：

```text
新文档进入
  -> 文本切分
  -> LLM 抽取实体和超边
  -> 区分低阶边和高阶边
  -> 低阶边进入 LSHSidecar
  -> 低阶边规范化
  -> 生成 embedding
  -> 计算 LSH signature
  -> 从 sidecar 状态中找候选旧边
  -> 计算候选分数
  -> 决策 merge / replace_old / keep_both
  -> 返回 upsert_edges / remove_edges
  -> operate.py 修改主超图和关系向量库
  -> 主图写入成功后 commit sidecar 状态
```

### 7.7 决策类型

`merge`

- 新边与旧边表达的是同一个或高度重叠的关系。
- 将新旧描述、关键词、来源和权重合并。

`replace_old`

- 新边比旧边更完整或更强。
- 删除旧主图边。
- 删除旧关系向量。
- 新边作为最终关系写入。

`keep_both`

- 新旧边不够相似，或证据不足以合并/替换。
- 新边和旧边同时保留。

### 7.8 sidecar 状态文件

`rules_v1` 会生成：

```text
lsh_hyperplanes.npy
lsh_edge_state.json
lsh_label_index.json
lsh_decision_log.jsonl
```

含义：

- `lsh_hyperplanes.npy`：固定随机超平面，用于稳定 LSH 签名。
- `lsh_edge_state.json`：当前低阶边状态。
- `lsh_label_index.json`：label 到 edge id 的倒排索引。
- `lsh_decision_log.jsonl`：增量决策日志。

这些文件必须和主图数据一起持久化。

### 7.9 与主图的一致性

sidecar 不直接写主图，原因是要避免 sidecar 状态领先于主图。

正确顺序是：

```text
sidecar 计算 staged state
  -> operate.py 写主图和关系向量库
  -> 写入成功
  -> sidecar commit
  -> sidecar 状态落盘
```

这保证了低阶边维护状态尽量和主图状态同步。

### 7.10 当前实现已经验证的点

当前已验证：

- `lsh_sidecar.py` 可以通过编译。
- `stage1` 最小流程可以运行。
- `rules_v1` 最小流程可以运行。
- `rules_v1` 能在第二轮插入后恢复 sidecar 状态。
- `rules_v1` 会生成 LSH sidecar 文件。
- `stage1` 不生成 LSH sidecar 文件。
- 旧关系向量删除接口已经暴露。

## 8. 当前使用方式

### 8.1 配置模型

当前读取：

```text
config_temp.py
```

推荐通过环境变量配置：

```powershell
$env:HYPERRAG_LLM_BASE_URL='your-llm-base-url'
$env:HYPERRAG_LLM_API_KEY='your-llm-api-key'
$env:HYPERRAG_LLM_MODEL='your-llm-model'

$env:HYPERRAG_EMB_BASE_URL='your-embedding-base-url'
$env:HYPERRAG_EMB_API_KEY='your-embedding-api-key'
$env:HYPERRAG_EMB_MODEL='your-embedding-model'
$env:HYPERRAG_EMB_DIM='1024'
```

Windows 下建议加：

```powershell
$env:PYTHONIOENCODING='utf-8'
$env:PYTHONUTF8='1'
```

### 8.2 运行最小测试

```powershell
cd C:\Users\Lenovo\Desktop\hyper\Hyper-RAG-main

$env:PYTHONIOENCODING='utf-8'
$env:PYTHONUTF8='1'
..\.tools\python-3.12.10\python.exe reproduce\test_hyperrag_lsh_stage1_minimal.py
```

### 8.3 运行 `rules_v1`

```powershell
..\.tools\python-3.12.10\python.exe reproduce\smoke_hyperrag_api_incremental.py --mode rules_v1 --query
```

输出目录：

```text
Results/api_incremental_rules_v1_<timestamp>/
```

### 8.4 运行 `stage1`

```powershell
..\.tools\python-3.12.10\python.exe reproduce\smoke_hyperrag_api_incremental.py --mode stage1 --query
```

输出目录：

```text
Results/api_incremental_stage1_<timestamp>/
```

### 8.5 指定工作目录

```powershell
..\.tools\python-3.12.10\python.exe reproduce\smoke_hyperrag_api_incremental.py `
  --mode rules_v1 `
  --working-dir Results\my_rules_v1_run `
  --query
```

注意：

- `rules_v1` 和 `stage1` 不要共用同一个目录。
- 不同实验方法要分开目录。
- 同一个目录不要并发插入。

## 9. 评估部分

当前有两个评估脚本。

### 9.1 Selection 评估

文件：

```text
evaluate/evaluate_by_selection.py
```

评估维度：

- Comprehensiveness
- Empowerment
- Accuracy
- Relevance
- Coherence
- Clarity
- Logical
- Flexibility

输入：

- 方法 A 的回答 JSON。
- 方法 B 的回答 JSON。

输出：

- LLM judge 对每个维度选择 Answer 1 或 Answer 2。

### 9.2 Scoring 评估

文件：

```text
evaluate/evaluate_by_scoring.py
```

评估维度：

- Comprehensiveness
- Diversity
- Empowerment
- Logical
- Readability

输入：

- 问题文件。
- 参考文档文件。
- 回答文件。

输出：

- 每个维度的分数。

### 9.3 当前评估脚本限制

当前评估脚本还不是完全工程化的 CLI 工具。

它们默认依赖：

```text
my_config.py
caches/<data_name>/...
```

后续建议改成命令行参数：

```text
--result-a
--result-b
--label-a
--label-b
--question-file
--reference-file
--output
--judge-model
```

这样更适合自动化评估和 Docker 部署。

## 10. 交接时需要强调的当前状态

当前可以确定：

- 核心 HyperRAG 可用。
- 低阶边增量维护已经接入核心插入流程。
- `rules_v1` 是当前主要增量策略。
- `stage1` 是直接增量 baseline。
- 增量 smoke 流程已经能跑通。
- 文档、向量库、超图和 sidecar 状态都会写到 working directory。

当前还不应该过度承诺：

- 还不是完整生产后端。
- 还没有完善并发写保护。
- 评估脚本还需要 CLI 化。
- Docker 部署还需要单独封装 backend。

## 11. Docker 和后续部署注意事项

### 11.1 推荐部署方式

不建议直接部署旧 `web-ui/backend`。

建议新建一个 backend-only 服务，直接包装：

```python
HyperRAG.ainsert(...)
HyperRAG.aquery(...)
```

推荐 API：

```text
POST /instances
POST /insert
POST /query
GET  /status
GET  /healthz
```

### 11.2 Docker volume

必须持久化 working directory。

例如：

```text
/data/hyperrag
```

需要持久化的文件：

- `kv_store_*.json`
- `vdb_*.json`
- `hypergraph_*.hgdb`
- `lsh_*.json`
- `lsh_hyperplanes.npy`
- `HyperRAG.log`

### 11.3 环境变量

API key 必须从环境变量读取，不要写进镜像。

示例：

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

### 11.4 并发控制

最重要的部署限制：

> 同一个 working directory 同一时间只能有一个 insert/update。

原因：

- sidecar 状态是 read-modify-write。
- 主图写入和向量库写入需要保持顺序。
- 并发写可能导致状态覆盖。

建议：

- 每个 `instance_id` 维护一个 async lock。
- insert 串行执行。
- query 可以读取最后一次提交后的状态。

### 11.5 安全注意事项

部署时不要暴露：

- API key
- 任意文件路径
- 任意目录写入
- 原始内部工作目录

需要做：

- 鉴权
- 限制上传大小
- 校验 `instance_id`
- 防止路径穿越
- 日志脱敏

## 12. 后续工作建议

优先级从高到低：

1. 做 backend-only FastAPI 服务。
2. 给每个 working directory 加 insert lock。
3. 给 sidecar JSON 写入加原子写。
4. 把 evaluate 脚本改成 CLI 参数。
5. 增加 Dockerfile 和 docker-compose。
6. 对 `rules_v1` 做更多数据集 smoke。
7. 增加 sidecar 状态压缩或清理机制。

## 13. PPT 建议结构

建议拆成 14 页左右。

### Slide 1：项目交接标题

标题：

```text
HyperRAG 增量更新项目交接
```

内容：

- 项目背景
- 当前状态
- 交接目标

### Slide 2：什么是 RAG

讲：

- 检索增强生成
- 外部知识库 + LLM
- 降低幻觉，支持私有知识

### Slide 3：普通 RAG 流程

放流程图：

```text
文档 -> 切块 -> 向量化 -> 检索 -> 上下文 -> LLM
```

### Slide 4：普通 RAG 的问题

讲：

- 缺少结构关系
- 多跳问题弱
- 文档切块破坏语义
- 增量更新不稳定

### Slide 5：Graph RAG 动机

讲：

- 实体作为节点
- 关系作为边
- 检索实体关系网络

### Slide 6：为什么需要 Hypergraph RAG

讲：

- 普通图只能表达两两关系
- 超图能表达多实体共同关系
- 更适合复杂知识场景

### Slide 7：HyperRAG 当前流程

放流程：

```text
文档 -> LLM 抽取实体/超边 -> 超图 + 向量库 -> 查询
```

### Slide 8：当前项目结构

列目录：

- `hyperrag/`
- `reproduce/`
- `evaluate/`
- `docs/`
- `Results/`

### Slide 9：为什么做增量更新

讲：

- full rebuild 成本高
- 知识库持续变化
- 新旧关系需要维护

### Slide 10：两种增量模式

对比：

| 模式 | 作用 | 是否使用 LSH | 用途 |
|---|---|---|---|
| stage1 | 直接增量写入 | 否 | baseline |
| rules_v1 | 规则维护低阶边 | 是 | 当前主方法 |

### Slide 11：rules_v1 技术流程

放流程：

```text
低阶边 -> embedding -> LSH -> 候选旧边 -> 规则打分 -> merge/replace/keep
```

### Slide 12：sidecar 状态文件

讲：

- `lsh_hyperplanes.npy`
- `lsh_edge_state.json`
- `lsh_label_index.json`
- `lsh_decision_log.jsonl`

### Slide 13：当前可运行方式

放命令：

```powershell
python reproduce\smoke_hyperrag_api_incremental.py --mode rules_v1 --query
python reproduce\smoke_hyperrag_api_incremental.py --mode stage1 --query
```

### Slide 14：部署和后续工作

讲：

- backend-only 服务
- Docker volume
- 环境变量管理 key
- insert lock
- 原子写
- 评估脚本 CLI 化

## 14. 交接口径总结

可以这样总结：

> 当前工作在原 HyperRAG 的基础上，增加了面向低阶超边的增量维护能力。系统通过 LSH sidecar 为新低阶边检索候选旧边，并使用规则判断 merge、replace_old 或 keep_both，从而避免每次知识更新都进行完整重建。当前 `rules_v1` 和 `stage1` 都可以通过 smoke runner 运行，核心流程已经可用；下一阶段重点是后端服务化、并发控制、Docker 持久化和评估脚本工程化。

