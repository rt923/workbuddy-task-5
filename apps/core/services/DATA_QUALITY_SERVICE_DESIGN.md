# DataQualityService 详细设计文档

> **定位**：B3 v2 架构 — Stage 0-1 入口一等公民
> **版本**：v1.0 | **日期**：2026-05-24 | **产出方**：task-5
> **前置依赖**：B3_V2_CROSS_SERVICE_DESIGN.md（接口定义已完成）
> **对应蒸馏阶段**：Stage 0（行为捕获）+ Stage 1（数据精选）

---

## 目录

1. [设计总览](#1-设计总览)
2. [完整类接口详解](#2-完整类接口详解)
3. [数据流设计](#3-数据流设计)
4. [核心算法详解](#4-核心算法详解)
5. [状态机设计](#5-状态机设计)
6. [与 DistillationService / FeedbackService 的契约细节](#6-与-distillationservice--feedbackservice-的契约细节)
7. [错误处理策略](#7-错误处理策略)
8. [存储设计](#8-存储设计)
9. [实现清单](#9-实现清单)

---

## 1. 设计总览

### 1.1 核心职责

| # | 职责 | 蒸馏阶段 | 输入 | 输出 |
|---|------|---------|------|------|
| 1 | 行为捕获 | Stage 0 | UserRequest + TeacherOutput | TeacherBehaviorLog |
| 2 | 信息熵筛选 | Stage 1 | list[TeacherBehaviorLog] | CuratedDataset |
| 3 | BadCase 分级 | Stage 1 | TeacherBehaviorLog + ProcessResult | BadCaseType |
| 4 | 数据集管理 | Stage 1 | dataset_id | CuratedDataset + DataQualityStats |

### 1.2 设计约束

| 约束 | 说明 |
|------|------|
| **信息密度优先** | 80% 数据是冗余的，只保留 top 20% 高信息密度样本 |
| **全量记录，按需筛选** | Stage 0 全量写入，Stage 1 才做筛选 |
| **BadCase 作为负样本** | HUMAN_REJECTED 样本权重 = 0（不学错误） |
| **闭环入口** | FeedbackService → `enrich_bad_case()` → 增量 CuratedDataset |

### 1.3 类依赖图

```
DataQualityService
    ├── EntropyFilter           # 4 种信息熵筛选策略
    ├── BadCaseClassifier       # 3 种 BadCase 分类
    ├── DataStorage            # 持久化后端（JSON Lines / SQLite）
    └── DataQualityStats      # 统计计算

domain/entities/
    ├── TeacherBehaviorLog
    ├── CuratedDataset
    ├── CuratedSample
    ├── FilterStrategy (Enum)
    ├── BadCaseType (Enum)
    └── DataQualityStats
```

---

## 2. 完整类接口详解

### 2.1 `EntropyFilter` 类

```python
class EntropyFilter:
    """
    信息熵筛选器：4 种策略量化"教师输出中包含多少可学信息"。
    
    核心洞察：
    - 高熵 = 教师"犹豫不决" → 学生可学空间大
    - 低熵 = 教师"很度自信" → 学生学不到新东西（已经在 teacher 决策边界内）
    - 但极低熵 + 错误 = OVERCONFIDENT BadCase（最需要学的样本）
    """

    def __init__(self, config: EntropyFilterConfig | None = None):
        self.config = config or EntropyFilterConfig()
        # 预计算缓存：避免对相同 logits 重复计算 softmax
        self._softmax_cache: dict[str, list[float]] = {}

    # ============================================================
    # 策略 1: Token-level 信息熵
    # ============================================================
    def token_entropy(
        self,
        output_logits: dict[int, list[float]],
        temperature: float = 1.0,
    ) -> list[float]:
        """
        逐 token 计算信息熵，产出每个 token 位置的"不确定性"。
        
        公式：
            H(t) = - Σ p_i(t) * log2(p_i(t))
            where p_i = softmax(logits_i / temperature)
        
        解读：
        - H(t) 高 → 该位置多个 token 概率接近 → 教师"犹豫"
        - H(t) 低 → 某个 token 概率接近 1.0 → 教师"很度自信"
        
        返回：
            list[float]，长度 = sequence_length
            每个元素是该 token 位置的信息熵（bits）
        """

    def token_entropy_mean(
        self,
        output_logits: dict[int, list[float]],
    ) -> float:
        """
        序列平均 token 熵：整句话的"犹豫程度"。
        
        用途：
        - 高均值 → 教师对整句话都不确定 → 学生可学空间大
        - 低均值 → 教师整句话都很自信 → 可能不是最佳训练样本
        """

    # ============================================================
    # 策略 2: Sequence-level 信息熵（整序列分布的熵）
    # ============================================================
    def sequence_entropy(
        self,
        output_logits: dict[int, list[float]],
    ) -> float:
        """
        将整条序列的 logits 合并为一个概率分布，计算该分布的熵。
        
        与 token_entropy_mean 的区别：
        - token_entropy_mean: 每个位置独立算，再平均 → 关注"局部犹豫"
        - sequence_entropy: 整序列一个分布 → 关注"全局犹豫"
        
        例：
        - "生成排序函数" → 高序列熵（多种实现方式）
        - "计算 1+1" → 低序列熵（只有一种正确答案）
        
        高序列熵样本 = 教师有多种合理响应 → 学生需学"权衡能力"
        """

    # ============================================================
    # 策略 3: Confidence Gap（top-1 与 top-2 概率差）
    # ============================================================
    def confidence_gap(
        self,
        output_logits: dict[int, list[float]],
    ) -> list[float]:
        """
        每个 token 位置：top-1 概率 - top-2 概率。
        
        解读：
        - Gap 大 → 教师很确定（top-1 远胜 top-2）
        - Gap 小 → 教师在 top-1 和 top-2 之间犹豫
        
        与信息熵的关系：
        - 高熵 ≠ 高 Gap（高熵可能是多峰分布，Gap 也大）
        - 低熵 + 低 Gap = 危险信号（教师"伪自信"，实际在猜）
        """

    def confidence_gap_mean(
        self,
        output_logits: dict[int, list[float]],
    ) -> float:
        """序列平均 Confidence Gap"""

    # ============================================================
    # 策略 4: 组合策略（默认）
    # ============================================================
    def combined_score(
        self,
        output_logits: dict[int, list[float]],
        weights: tuple[float, float, float] = (0.4, 0.3, 0.3),
    ) -> float:
        """
        加权组合三种策略，产出 0-1 标准化分数。
        
        参数：
            weights = (w_token_entropy, w_sequence_entropy, w_confidence_gap)
            默认 (0.4, 0.3, 0.3)
        
        标准化：
            每种策略先 min-max 归一化到 [0, 1]
            再加权求和
        
        返回：
            0.0 = 低信息密度（教师很自信，学生学不到新东西）
            1.0 = 高信息密度（教师犹豫，学生有很大可学空间）
        """

    # ============================================================
    # 批量筛选（核心 API）
    # ============================================================
    def filter(
        self,
        logs: list[TeacherBehaviorLog],
        strategy: FilterStrategy = FilterStrategy.COMBINED,
        top_k_ratio: float = 0.2,
        min_score: float = 0.0,
    ) -> list[tuple[TeacherBehaviorLog, float]]:
        """
        对一批 TeacherBehaviorLog 计算信息密度分数，返回高分样本。
        
        流程：
        1. 对每个 log 计算信息密度分数（根据 strategy）
        2. 按分数降序排列
        3. 取 top_k_ratio 比例的样本
        4. min_score 作为绝对阈值（可选）
        
        返回：
            list of (TeacherBehaviorLog, score)
            仅包含被选中的样本及其分数
        """

    def compute_scores(
        self,
        logs: list[TeacherBehaviorLog],
        strategy: FilterStrategy = FilterStrategy.COMBINED,
    ) -> list[float]:
        """
        仅计算分数，不筛选。用于统计分析。
        
        返回：
            list[float]，与 logs 一一对应
        """
```

### 2.2 `BadCaseClassifier` 类

```python
class BadCaseClassifier:
    """
    BadCase 三级分类器。
    
    分类依据（按优先级）：
    1. HUMAN_REJECTED：人类明确否决 → 最高优先级
    2. OVERCONFIDENT：高置信度（>0.9）但结果错误
    3. TRADE_OFF_ANOMALY：反思回路检测到权衡异常
    4. NONE：非 BadCase
    """

    def __init__(self, config: BadCaseClassifierConfig | None = None):
        self.config = config or BadCaseClassifierConfig()
        # OVERCONFIDENT 的置信度阈值（默认 0.9）
        self.overconfident_threshold = self.config.overconfident_threshold

    def classify(
        self,
        log: TeacherBehaviorLog,
        process_result: ProcessResult | None = None,
        reflect_result: ReflectResult | None = None,
        human_feedback: HumanFeedback | None = None,
    ) -> BadCaseType:
        """
        对单条 TeacherBehaviorLog 进行 BadCase 分类。
        
        判断优先级（从高到低）：
        1. human_feedback.rejected → HUMAN_REJECTED
        2. process_result 存在 且 confidence > threshold 且结果错误 → OVERCONFIDENT
        3. reflect_result.trade_off_anomaly → TRADE_OFF_ANOMALY
        4. 以上都不满足 → BadCaseType.NONE
        """

    def classify_batch(
        self,
        logs: list[TeacherBehaviorLog],
        process_results: list[ProcessResult | None],
        reflect_results: list[ReflectResult | None] = [],
        human_feedbacks: list[HumanFeedback | None] = [],
    ) -> list[BadCaseType]:
        """批量分类"""

    # ============================================================
    # 每个分类的判定细节（对内）
    # ============================================================
    def _is_human_rejected(
        self,
        human_feedback: HumanFeedback | None,
    ) -> bool:
        """人类明确点击"拒绝" """

    def _is_overconfident(
        self,
        log: TeacherBehaviorLog,
        process_result: ProcessResult,
    ) -> bool:
        """
        高置信度但错误。
        
        判定条件（同时满足）：
        1. process_result.confidence > self.overconfident_threshold（默认 0.9）
        2. process_result.correct == False（有 Ground Truth 时）
           或 process_result.human_rejected == True（无 GT 时）
        
        特殊规则：
        - 如果 sample 的信息熵也高 → 教师"自信但错误" = 极高风险样本
        - 如果 sample 的信息熵低 → 可能只是偶然错误，风险较低
        """

    def _is_trade_off_anomaly(
        self,
        log: TeacherBehaviorLog,
        reflect_result: ReflectResult,
    ) -> bool:
        """
        权衡异常：反思回路检测到"教师做了权衡，但结果不理想"。
        
        判定条件：
        1. reflect_result.has_trade_off == True
        2. reflect_result.trade_off_quality < 0.5（低质量权衡）
        3. process_result 最终未被采纳或人类否决
        """
```

### 2.3 `DataQualityService` 主类

```python
class DataQualityService:
    """
    数据入口一等公民：Stage 0（行为捕获）+ Stage 1（数据精选）。
    
    核心流程：
    capture() → [存储 TeacherBehaviorLog]
              → curate() → [熵筛选 + BadCase 分级] → CuratedDataset
              → [下游消费] DistillationService.distill(dataset)
    
    闭环：
    FeedbackService.export_to_data_quality(bad_cases)
              → enrich_bad_case() → 增量 CuratedDataset
    """

    def __init__(
        self,
        entropy_filter: EntropyFilter,
        bad_case_classifier: BadCaseClassifier,
        storage: DataStorage,
        config: DataQualityConfig | None = None,
    ):
        self.entropy_filter = entropy_filter
        self.bad_case_classifier = bad_case_classifier
        self.storage = storage
        self.config = config or DataQualityConfig()
        # 内存缓存：最近 N 条 log（避免频繁读存储）
        self._log_cache: collections.OrderedDict[str, TeacherBehaviorLog] = \
            collections.OrderedDict()
        self._cache_max_size = self.config.log_cache_max_size  # 默认 1000

    # ============================================================
    # Stage 0: 行为捕获
    # ============================================================
    def capture(
        self,
        request: UserRequest,
        teacher_output: TeacherOutput,
        context: dict | None = None,
    ) -> TeacherBehaviorLog:
        """
        捕获 Teacher 行为，记录完整输入/输出/中间状态。
        
        不做事先筛选，全量记录。筛选是 Stage 1 curate() 的职责。
        
        记录内容：
        - request: 用户原始请求
        - teacher_output: Teacher 模型的完整输出
        - output_logits: 各 token 位置的 logits（用于计算信息熵）
        - attention_weights: 注意力权重（可选，大模型可能不导出）
        - latency_ms: 推理延迟
        - timestamp: 精确时间戳（用于时序分析）
        
        存储：
        - 持久化到 storage（异步，不阻塞主流程）
        - 同时写入 _log_cache（内存缓存）
        
        返回：
            构建好的 TeacherBehaviorLog 对象（含 log_id）
        """
        log = TeacherBehaviorLog(
            log_id=generate_uuid(),
            timestamp=time.time(),
            request=request,
            teacher_output=teacher_output,
            output_logits=teacher_output.logits,   # 从输出中提取
            attention_weights=teacher_output.attention_weights,  # 可选
            latency_ms=teacher_output.latency_ms,
            entropy_score=None,   # Stage 1 才计算
            bad_case_type=None,   # Stage 1 才分类
        )
        # 异步持久化（不阻塞）
        asyncio.create_task(self._persist_log_async(log))
        # 内存缓存
        self._update_cache(log)
        return log

    async def _persist_log_async(self, log: TeacherBehaviorLog):
        """异步持久化 TeacherBehaviorLog"""
        try:
            self.storage.append_log(log)
        except Exception as e:
            # 持久化失败不中断主流程，但需记录
            logger.error(f"Failed to persist log {log.log_id}: {e}")

    def _update_cache(self, log: TeacherBehaviorLog):
        """更新内存缓存（LRU）"""
        self._log_cache[log.log_id] = log
        if len(self._log_cache) > self._cache_max_size:
            self._log_cache.popitem(last=False)

    # ============================================================
    # Stage 1: 数据精选
    # ============================================================
    def curate(
        self,
        logs: list[TeacherBehaviorLog] | None = None,
        dataset_id: str | None = None,
        strategy: FilterStrategy = FilterStrategy.COMBINED,
        top_k_ratio: float = 0.2,
        min_confidence: float = 0.0,
        include_bad_cases: bool = True,  # 是否包含 BadCase 负样本
    ) -> CuratedDataset:
        """
        信息熵筛选 + BadCase 分级，输出信息密度加权的训练样本队列。
        
        完整流程：
        1. 加载 logs（如未传入，从 storage 加载最近 N 条）
        2. 计算信息熵分数（EntropyFilter.filter()）
        3. BadCase 分级（BadCaseClassifier.classify_batch()）
        4. 合并：
           - 高信息密度样本（top k%）：weight = 信息密度分数
           - BadCase 负样本（HUMAN_REJECTED）：weight = 0（不学错误）
           - BadCase 正样本（OVERCONFIDENT）：weight = 2.0（重点学）
        5. 构建 CuratedDataset
        6. 持久化 Dataset
        
        参数：
            logs: 待筛选的日志列表。为 None 时自动从 storage 加载
            dataset_id: 如果指定，追加到已有数据集（增量更新）
            include_bad_cases: 是否将 BadCase 加入数据集
        
        返回：
            CuratedDataset 对象
        """
        # Step 1: 加载数据
        if logs is None:
            logs = self.storage.load_recent_logs(
                limit=self.config.curate_batch_size  # 默认 1000
            )
        
        if not logs:
            raise ValueError("No logs available for curation")

        # Step 2: 信息熵筛选
        scored_logs = self.entropy_filter.filter(
            logs=logs,
            strategy=strategy,
            top_k_ratio=top_k_ratio,
            min_score=min_confidence,
        )
        # scored_logs: list of (TeacherBehaviorLog, score)

        # Step 3: BadCase 分级
        process_results = [self._get_process_result(log) for log in logs]
        bad_case_types = self.bad_case_classifier.classify_batch(
            logs=logs,
            process_results=process_results,
        )

        # Step 4: 构建 CuratedSample 列表
        samples: list[CuratedSample] = []
        for (log, entropy_score), bct in zip(scored_logs, bad_case_types):
            # 计算样本权重
            weight = self._compute_sample_weight(
                entropy_score=entropy_score,
                bad_case_type=bct,
            )
            sample = CuratedSample(
                sample_id=generate_uuid(),
                source_log_id=log.log_id,
                input_text=log.request.text,
                output_text=log.teacher_output.text,
                output_logits=log.output_logits,
                entropy_score=entropy_score,
                information_density=entropy_score,  # 暂时用熵分数代替
                bad_case_type=bct,
                weight=weight,
            )
            # 是否包含此样本
            if bct == BadCaseType.NONE or include_bad_cases:
                samples.append(sample)

        # Step 5: 构建数据集
        dataset = CuratedDataset(
            dataset_id=dataset_id or generate_uuid(),
            created_at=time.time(),
            source_logs=[log.log_id for log in logs],
            samples=samples,
            filter_strategy=strategy,
            top_k_ratio=top_k_ratio,
            total_raw=len(logs),
            total_curated=len(samples),
            bad_case_distribution=self._count_bad_cases(bad_case_types),
            avg_entropy=sum(s.entropy_score for s in samples) / max(len(samples), 1),
        )

        # Step 6: 持久化
        self.storage.save_dataset(dataset)

        return dataset

    def _compute_sample_weight(
        self,
        entropy_score: float,
        bad_case_type: BadCaseType,
    ) -> float:
        """
        根据信息密度和 BadCase 类型计算训练样本权重。
        
        规则：
        - 高信息密度 + 非 BadCase：weight = 信息密度分数（0-1）
        - OVERCONFIDENT BadCase：weight = 2.0（重点学习"教师自信但错了"的样本）
        - HUMAN_REJECTED BadCase：weight = 0.0（不学习错误输出）
        - TRADE_OFF_ANOMALY：weight = 1.5（学习权衡能力）
        """
        if bad_case_type == BadCaseType.HUMAN_REJECTED:
            return 0.0
        elif bad_case_type == BadCaseType.OVERCONFIDENT:
            return 2.0
        elif bad_case_type == BadCaseType.TRADE_OFF_ANOMALY:
            return 1.5
        else:
            # 非 BadCase：权重 = 信息密度
            return max(0.1, entropy_score)  # 最低 0.1，避免权重为 0

    # ============================================================
    # 数据集查询
    # ============================================================
    def get_dataset(self, dataset_id: str) -> CuratedDataset | None:
        """查询已构建的数据集"""
        return self.storage.load_dataset(dataset_id)

    def get_dataset_stats(
        self,
        dataset_id: str,
    ) -> DataQualityStats:
        """数据集统计"""
        dataset = self.get_dataset(dataset_id)
        if dataset is None:
            raise ValueError(f"Dataset {dataset_id} not found")
        return DataQualityStats.from_dataset(dataset)

    def list_datasets(self) -> list[dict[str, Any]]:
        """列出所有已构建的数据集（摘要）"""
        return self.storage.list_datasets()

    # ============================================================
    # 闭环入口：FeedbackService → DataQualityService
    # ============================================================
    def enrich_bad_case(
        self,
        bad_case: BadCaseExport,
    ) -> CuratedDataset:
        """
        接收 FeedbackService 的 BadCase，重新精选关联样本。
        
        闭环流程：
        1. 根据 bad_case.source_request_id 找到原始 TeacherBehaviorLog
        2. 重新计算该 log 的信息熵（可能因 EntropyFilter 参数更新而变化）
        3. 将 BadCase 样本加入 CuratedDataset
           - HUMAN_REJECTED → 权重 0（负样本）
           - OVERCONFIDENT → 权重 2.0（重点学）
        4. 如果 CuratedDataset 已有 dataset_id，做增量更新
        5. 返回更新后的 CuratedDataset
        
        触发下游：
           调用方（通常是 FeedbackService 或 PipelineOrchestrator）
           应检查更新后的数据集大小，如果超过阈值
           → 触发 DistillationService.distill()
        
        返回：
            更新后的 CuratedDataset
        """
        # Step 1: 找到原始 log
        source_log = self.storage.load_log(bad_case.source_request_id)
        if source_log is None:
            raise ValueError(
                f"Source log {bad_case.source_request_id} not found"
            )

        # Step 2: 重新计算信息熵
        new_entropy = self.entropy_filter.combined_score(
            output_logits=source_log.output_logits,
        )

        # Step 3: 构建 CuratedSample（BadCase 标注）
        sample = CuratedSample(
            sample_id=generate_uuid(),
            source_log_id=source_log.log_id,
            input_text=source_log.request.text,
            output_text=bad_case.expected_output or source_log.teacher_output.text,
            output_logits=source_log.output_logits,
            entropy_score=new_entropy,
            information_density=new_entropy,
            bad_case_type=bad_case.bad_case_type,
            weight=self._compute_sample_weight(
                new_entropy, bad_case.bad_case_type
            ),
        )

        # Step 4: 增量更新数据集
        # 查找是否有"待增量"的数据集（最新构建的、尚未用于训练的）
        pending_dataset = self.storage.get_latest_pending_dataset()
        if pending_dataset is None:
            # 创建新数据集
            pending_dataset = CuratedDataset(
                dataset_id=generate_uuid(),
                created_at=time.time(),
                source_logs=[source_log.log_id],
                samples=[sample],
                filter_strategy=FilterStrategy.COMBINED,
                top_k_ratio=0.2,
                total_raw=1,
                total_curated=1,
                bad_case_distribution={bad_case.bad_case_type.value: 1},
                avg_entropy=new_entropy,
            )
        else:
            # 追加到现有数据集
            pending_dataset.samples.append(sample)
            pending_dataset.total_curated += 1
            pending_dataset.avg_entropy = (
                pending_dataset.avg_entropy * (pending_dataset.total_curated - 1)
                + new_entropy
            ) / pending_dataset.total_curated

        # Step 5: 持久化
        self.storage.save_dataset(pending_dataset)

        return pending_dataset

    # ============================================================
    # 辅助方法
    # ============================================================
    def _get_process_result(
        self, log: TeacherBehaviorLog,
    ) -> ProcessResult | None:
        """根据 log_id 查找关联的 ProcessResult（从 storage 或缓存）"""
        return self.storage.load_process_result(log.log_id)

    def _count_bad_cases(
        self, types: list[BadCaseType],
    ) -> dict[str, int]:
        """统计 BadCase 分布"""
        dist: dict[str, int] = {}
        for t in types:
            if t != BadCaseType.NONE:
                dist[t.value] = dist.get(t.value, 0) + 1
        return dist
```

---

## 3. 数据流设计

### 3.1 主数据流（Stage 0 → Stage 1 → Stage 2）

```
用户请求
  │
  ▼
┌─────────────────────────────┐
│  Teacher 模型推理             │
│  (Qwen2.5-3B-Instruct)    │
│  产出: output_logits        │
│        attention_weights     │
│        latency_ms            │
└─────────────┬───────────────┘
              │
              ▼
  DataQualityService.capture()
              │
              ├──▶ 持久化 TeacherBehaviorLog（异步）
              │
              ▼
  [存储层: JSON Lines / SQLite]
              │
              │  （累积到足够样本，或定时触发）
              ▼
  DataQualityService.curate()
              │
              ├─1. EntropyFilter.filter() → 信息密度分数
              ├─2. BadCaseClassifier.classify_batch() → BadCase 类型
              ├─3. 合并：高信息密度样本 + BadCase（加权）
              └─4. 输出 CuratedDataset
                          │
                          ▼
            DistillationService.distill(dataset)
                          │
                          ▼
            DeploymentReadyModel（3 个专项模型）
```

### 3.2 闭环数据流（Stage 6 → Stage 0-1）

```
ModelRouterService 执行推理
  │
  ▼
ProcessResult + RouteStats
  │
  ▼
FeedbackService.evaluate()
  │
  ├── 非 BadCase → 结束
  │
  └── BadCase → BadCaseExport
                  │
                  ▼
        FeedbackService.export_to_data_quality(bad_cases)
                  │
                  ▼
        DataQualityService.enrich_bad_case(bad_case)
                  │
                  ├── 找到原始 TeacherBehaviorLog
                  ├── 重新计算信息熵
                  ├── 构建 CuratedSample（BadCase 标注 + 权重）
                  └── 增量更新 CuratedDataset
                                │
                                ▼
              数据集大小 > 阈值？
                                │
                        ┌───────┴───────┐
                        │               │
                     否 │               │ 是
                        │               ▼
                        │    DistillationService.distill(增量数据集)
                        │               │
                        │               ▼
                        │    PolicySyncService.incremental_sync()
                        │               │
                        │               ▼
                        │    新模型版本注册 → ModelRouterService 热替换
                        │               │
                        │               ▼
                        │    下次推理使用改进后模型 ✅
                        │
                        ▼
                     继续等待新 BadCase
```

### 3.3 数据格式契约

| 数据类型 | 格式 | 存储方式 | 大小估算 |
|---------|------|---------|---------|
| TeacherBehaviorLog | JSON | JSON Lines（追加写） | ~50KB/log（含 logits） |
| CuratedDataset | JSON | 独立文件 | ~100KB-10MB（取决于样本数） |
| CuratedSample.output_logits | dict[int, list[float]] | 可选存储（占用大） | ~1.5MB/logits（全 vocab） |

**关键设计决策**：
- `output_logits` 极大（~1.5MB per sample，151k vocab size）
- 存储策略：`TeacherBehaviorLog` 存元数据（不含 logits）；logits 单独存二进制（`.pt` 或 `.npy`）
- `CuratedSample.output_logits` 训练时按需加载（懒加载）

---

## 4. 核心算法详解

### 4.1 信息熵计算（数值稳定版）

```python
import torch
import torch.nn.functional as F

def compute_token_entropy(
    logits: torch.Tensor,  # shape: (seq_len, vocab_size)
    temperature: float = 1.0,
) -> torch.Tensor:
    """
    逐 token 计算信息熵（数值稳定版）。
    
    数值稳定技巧：
    - 用 log_softmax 而非 softmax + log（避免 exp 溢出）
    - 用 F.kl_div 的 log_target 模式（避免显式计算 log）
    
    返回：
        Tensor of shape (seq_len,)，每个元素是该位置的熵（bits）
    """
    # logits: (seq_len, vocab_size)
    # log_probs: (seq_len, vocab_size)
    log_probs = F.log_softmax(logits / temperature, dim=-1)
    
    # probs: (seq_len, vocab_size)
    probs = torch.exp(log_probs)
    
    # 熵：- Σ p * log2(p) = - Σ p * (log_e(p) / log_e(2))
    # 用自然对数计算，再除以 ln(2) 转换到 bits
    entropy = -torch.sum(probs * log_probs, dim=-1) / torch.log(torch.tensor(2.0))
    
    return entropy  # (seq_len,)
```

### 4.2 组合分数标准化

```python
def normalize_combined_score(
    token_entropy: float,      # 已归一化到 [0, 1]（按历史统计）
    sequence_entropy: float,    # 已归一化
    confidence_gap: float,      # 已归一化
    weights: tuple[float, float, float] = (0.4, 0.3, 0.3),
) -> float:
    """
    组合三种策略，产出 0-1 标准化信息密度分数。
    
    归一化方式：
    - 在线归一化：维护 running min/max（类似 BatchNorm）
    - 或离线归一化：每天重新计算分位数
    
    返回：
        0.0 = 低信息密度
        1.0 = 高信息密度
    """
    w_te, w_se, w_cg = weights
    score = w_te * token_entropy + w_se * sequence_entropy + w_cg * confidence_gap
    return max(0.0, min(1.0, score))
```

### 4.3 样本权重策略

| BadCase 类型 | 权重 | 理由 |
|-------------|------|------|
| `NONE`（非 BadCase） | `max(0.1, 信息密度)` | 信息密度高的样本更重要 |
| `OVERCONFIDENT` | `2.0` | 重点学习"教师自信但错了" |
| `TRADE_OFF_ANOMALY` | `1.5` | 学习权衡能力 |
| `HUMAN_REJECTED` | `0.0` | **不学习错误输出**（负样本） |

**蒸馏训练时的损失函数**：

```python
def distillation_loss(
    student_logits: Tensor,
    teacher_logits: Tensor,
    sample_weights: Tensor,  # shape: (batch_size,)
    temperature: float = 2.0,
    alpha: float = 0.7,
) -> Tensor:
    """
    带样本权重的蒸馏损失。
    
    Loss = α * KL(teacher || student) + (1-α) * CE(student, ground_truth)
    
    样本权重应用到 KL 散度：
    weighted_kl = (sample_weights * kl_per_sample).mean()
    """
    # KL 散度（带权重）
    teacher_probs = F.softmax(teacher_logits / temperature, dim=-1)
    student_log_probs = F.log_softmax(student_logits / temperature, dim=-1)
    
    kl_per_sample = F.kl_div(
        student_log_probs, teacher_probs,
        reduction='none', log_target=False,
    ).sum(dim=-1)  # (batch_size,)
    
    weighted_kl = (sample_weights * kl_per_sample).mean()
    
    # Hard label loss（如果有 ground truth）
    # ...
    
    return alpha * weighted_kl + (1 - alpha) * hard_loss
```

---

## 5. 状态机设计

### 5.1 `CuratedDataset` 生命周期

```
CREATED ──▶ CURATING ──▶ READY ──▶ IN_USE ──▶ DEPLETED
   │            │                            │
   │            └──▶ FAILED（筛选失败）     └──▶ ARCHIVED（归档）
   │
   └──▶ PENDING（等待更多数据，增量模式）
```

| 状态 | 说明 | 触发条件 |
|-------|------|---------|
| `CREATED` | 数据集对象已创建，尚未开始筛选 | `curate()` 调用开始时 |
| `CURATING` | 正在执行信息熵筛选 + BadCase 分级 | 筛选算法运行中 |
| `READY` | 筛选完成，可供下游消费 | `curate()` 成功返回 |
| `IN_USE` | 正在被 DistillationService 使用 | `distill(dataset)` 开始时 |
| `DEPLETED` | 训练已消耗所有 epoch | 训练完成 |
| `PENDING` | 增量模式：等待更多 BadCase | `enrich_bad_case()` 调用后 |
| `FAILED` | 筛选过程出错 | 任意异常 |
| `ARCHIVED` | 已归档（长期存储） | 训练完成后 7 天 |

### 5.2 状态转换 API

```python
class CuratedDataset:
    # ... 字段定义见 CROSS_SERVICE_DESIGN.md ...
    
    def can_transition_to(self, new_state: DatasetState) -> bool:
        """状态转换守卫"""
        transitions = {
            DatasetState.CREATED: [DatasetState.CURATING, DatasetState.FAILED],
            DatasetState.CURATING: [DatasetState.READY, DatasetState.FAILED],
            DatasetState.READY: [DatasetState.IN_USE, DatasetState.ARCHIVED],
            DatasetState.IN_USE: [DatasetState.DEPLETED, DatasetState.READY],  # 可重复使用
            DatasetState.DEPLETED: [DatasetState.ARCHIVED],
            DatasetState.PENDING: [DatasetState.CURATING, DatasetState.ARCHIVED],
            DatasetState.FAILED: [DatasetState.CREATING],  # 可重试
            DatasetState.ARCHIVED: [],  # 终态
        }
        return new_state in transitions.get(self.state, [])
```

---

## 6. 与 DistillationService / FeedbackService 的契约细节

### 6.1 与 DistillationService 的契约（C7）

```python
# DataQualityService 侧
def curate(...) -> CuratedDataset:
    """
    输出 CuratedDataset，供 DistillationService 消费。
    
    DistillationService 依赖的字段：
    - dataset.samples: list[CuratedSample] → 训练样本
    - sample.input_text / output_text → 训练输入输出
    - sample.output_logits → 蒸馏目标（Teacher 的 logits）
    - sample.weight → 训练时样本权重
    
    契约保证：
    1. 所有 sample.output_logits 不为 None（训练必需）
    2. sample.weight 已正确设置（BadCase 权重策略）
    3. dataset.avg_entropy 反映整体信息密度
    
    如果不满足 → DistillationService.distill() 应拒绝并报错
    """

# DistillationService 侧
def distill(
    self,
    dataset: CuratedDataset,
    ...
) -> DistillationResult:
    """
    消费 CuratedDataset。
    
    校验：
    - dataset.state == READY
    - len(dataset.samples) >= 50（最小训练集大小）
    - 所有 sample.output_logits 不为 None
    """
```

### 6.2 与 FeedbackService 的契约（C13）

```python
# FeedbackService 侧
def export_to_data_quality(
    self,
    bad_cases: list[BadCaseExport],
) -> int:
    """
    将 BadCase 导出给 DataQualityService。
    
    每批导出（避免频繁小批量）：
    - 累积到 10 个 BadCase 或 5 分钟超时
    - 批量调用 enrich_bad_case()
    """

# DataQualityService 侧
def enrich_bad_case(
    self,
    bad_case: BadCaseExport,
) -> CuratedDataset:
    """
    闭环入口。
    
    契约保证：
    1. bad_case.source_request_id 必须能找到对应的 TeacherBehaviorLog
    2. 返回的 CuratedDataset 包含此 BadCase 的样本
    3. 样本权重按 BadCase 类型正确设置
    
    触发下游：
    返回的数据集如果 total_curated > 阈值（默认 50）
    → 调用方应触发 DistillationService.distill()
    """
```

---

## 7. 错误处理策略

### 7.1 错误分类与处理

| 错误类型 | 来源 | 处理方式 | 是否重试 |
|---------|------|---------|---------|
| `LogPersistenceError` | `capture()` 异步持久化 | 记日志，不中断主流程 | 否（尽力而为） |
| `InsufficientDataError` | `curate()` | 返回空数据集，等待更多数据 | 否（等数据积累） |
| `InvalidLogError` | `enrich_bad_case()` | 抛出 ValueError，由调用方处理 | 否（数据问题） |
| `StorageConnectionError` | 任意存储操作 | 重试 3 次，指数退避 | 是（最多 3 次） |
| `EntropyComputationError` | `EntropyFilter` | 回退到 CONFIDENCE_GAP 策略 | 否（换策略） |

### 7.2 部分失败处理

```python
def curate(...) -> CuratedDataset:
    """
    部分失败处理：
    - 如果部分 log 的 logits 缺失 → 跳过这些 log，继续处理其余
    - 如果 BadCase 分类失败 → 标记为 NONE，继续
    - 如果存储失败 → 返回内存中的数据集（不持久化），记警告日志
    """
```

---

## 8. 存储设计

### 8.1 存储接口

```python
class DataStorage(ABC):
    """
    数据存储抽象接口。
    
    实现选项：
    - JSONLinesStorage：JSON Lines 格式（人类可读，适合小规模）
    - SQLiteStorage：SQLite（支持查询，适合中规模）
    - DucKDBStorage：DucKDB（分析友好，适合大规模）
    """

    @abstractmethod
    def append_log(self, log: TeacherBehaviorLog) -> None:
        """追加一条 TeacherBehaviorLog（JSON Lines 追加写）"""

    @abstractmethod
    def load_log(self, log_id: str) -> TeacherBehaviorLog | None:
        """按 ID 加载单条 log"""

    @abstractmethod
    def load_recent_logs(self, limit: int) -> list[TeacherBehaviorLog]:
        """加载最近 N 条 log"""

    @abstractmethod
    def save_dataset(self, dataset: CuratedDataset) -> None:
        """保存 CuratedDataset"""

    @abstractmethod
    def load_dataset(self, dataset_id: str) -> CuratedDataset | None:
        """加载 CuratedDataset"""

    @abstractmethod
    def list_datasets(self) -> list[dict[str, Any]]:
        """列出所有数据集（摘要）"""

    @abstractmethod
    def get_latest_pending_dataset(self) -> CuratedDataset | None:
        """获取最新的 PENDING 状态数据集（用于增量更新）"""
```

### 8.2 存储实现建议（小规模 → 中规模）

| 阶段 | 存储方式 | 说明 |
|------|---------|------|
| 开发/测试 | JSON Lines | 人类可读，方便调试 |
| 小规模生产 | SQLite | 支持查询，单文件部署 |
| 大规模生产 | DucKDB | OLAP 查询，支持 Parquet 导出 |

---

## 9. 实现清单

### 9.1 文件结构

```
apps/core/services/data_quality/
├── __init__.py
├── data_quality_service.py      # DataQualityService 主类
├── entropy_filter.py            # EntropyFilter（4 种策略）
├── bad_case_classifier.py       # BadCaseClassifier（3 种分类）
├── storage.py                  # DataStorage 接口 + JSONLines/SQLite 实现
├── config.py                 # DataQualityConfig + EntropyFilterConfig
├── entities.py               # 重新导出 domain/entities（便利导入）
└── tests/
    ├── test_entropy_filter.py
    ├── test_bad_case_classifier.py
    ├── test_data_quality_service.py
    └── test_storage.py
```

### 9.2 实现顺序（依赖关系）

```
1. domain/entities/               ← 已有（CROSS_SERVICE_DESIGN.md 定义）
2. config.py                      ← 无依赖
3. storage.py                     ← 依赖 domain/entities
4. entropy_filter.py              ← 无外部依赖（纯算法）
5. bad_case_classifier.py         ← 依赖 domain/entities
6. data_quality_service.py        ← 依赖 3+4+5
7. tests/                         ← 依赖 4+5+6
```

### 9.3 测试策略

| 测试类型 | 覆盖目标 | 工具 |
|---------|---------|------|
| 单元测试 | EntropyFilter 4 种策略计算正确性 | pytest |
| 单元测试 | BadCaseClassifier 3 种分类逻辑 | pytest |
| 集成测试 | capture() → curate() → dataset 完整性 | pytest + 临时存储 |
| 闭环测试 | enrich_bad_case() → 增量数据集 | pytest |
| 性能测试 | 1000 条 log 的 curate() 耗时 | pytest-benchmark |

---

_本文档由 task-5 产出，作为 DataQualityService 详细设计。_
_前置文档：B3_V2_CROSS_SERVICE_DESIGN.md（接口定义）_
_下一步：DistillationService 详细设计（消耗 CuratedDataset）_
