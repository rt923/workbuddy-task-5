# B3 v2 横向拉通：5 Service 接口与数据流设计

> **定位**：B3 v2 架构的横向拉通设计，定义 5 个新 Service 的接口契约与数据流
> **版本**：v1.0 | **日期**：2026-05-23 | **产出方**：task-5（架构设计）
> **前置依赖**：ModelRouterService 设计（已交付 2513bc85）
> **输入文档**：
> - B3 v2 深度解读（腾讯文档 LPfIRhesDCpR）
> - 蒸馏方法论文档（腾讯文档 LESInuzkGvsB）
> - ModelRouterService 详细设计（MODEL_ROUTER_SERVICE_DESIGN.md）

---

## 目录

1. [设计总览](#1-设计总览)
2. [5 Service 全景架构图](#2-5-service-全景架构图)
3. [蒸馏阶段 → Service 映射](#3-蒸馏阶段--service-映射)
4. [DataQualityService 详细设计](#4-dataqualityservice-详细设计)
5. [DistillationService 详细设计](#5-distillationservice-详细设计)
6. [PolicySyncService 详细设计](#6-policysyncservice-详细设计)
7. [FeedbackService 详细设计](#7-feedbackservice-详细设计)
8. [跨 Service 数据流契约](#8-跨-service-数据流契约)
9. [与 ModelRouterService 的集成](#9-与-modelrouterservice-的集成)
10. [领域实体清单](#10-领域实体清单)
11. [VRAM 资源竞争与仲裁](#11-vram-资源竞争与仲裁)
12. [闭环回路设计](#12-闭环回路设计)
13. [实现优先级与依赖关系](#13-实现优先级与依赖关系)
14. [待决策事项](#14-待决策事项)

---

## 1. 设计总览

### 1.1 设计原则

| # | 原则 | 说明 |
|---|------|------|
| P1 | 蒸馏方法论是一等约束 | Service 边界按蒸馏阶段依赖关系划分，不按运行时职责 |
| P2 | 接口先行 | 先定义接口签名和数据流，实现后补 |
| P3 | 数据质量是一等公民 | entropy_filter 作为数据入口，不是训练后置步骤 |
| P4 | 任务分解蒸馏 | 每个子任务蒸馏一个专项小模型，不做全能学生 |
| P5 | 闭环回路 | FeedbackBridge → DataCuration，数据流形成环 |
| P6 | VRAMMonitor 共享 | 独立基础设施，Router/Distill/PolicySync 共用 |

### 1.2 核心数据流

```
Teacher Behavior Log
        │
        ▼
┌─────────────────────┐
│ DataQualityService   │  Stage 0-1: 行为捕获 + 数据精选
│ (入口一等公民)        │
└─────────┬───────────┘
          │ CuratedDataset (top 20% 高信息密度样本)
          │
    ┌─────┴──────┐
    ▼            ▼
┌────────┐  ┌──────────────┐
│Feedback │  │Distillation  │  Stage 2: 蒸馏编排
│Service  │  │Service       │
└───┬────┘  └──────┬───────┘
    │              │ DeploymentReadyModel (3个专项模型)
    │              ▼
    │       ┌──────────────┐
    │       │PolicySync    │  Stage 3-4: 优化 + 适配
    │       │Service       │
    │       └──────┬───────┘
    │              │ 版本化模型+适配器
    │              ▼
    │       ┌──────────────┐
    │       │ModelRouter   │  Stage 5: 部署 + 路由
    │       │Service ★     │  (已设计，交付 2513bc85)
    │       └──────┬───────┘
    │              │ 执行结果 + BadCase
    │              ▼
    │       ┌──────────────┐
    └──────▶│FeedbackService│  Stage 6: 反馈桥接
            │(闭环回路)      │
            └──────┬────────┘
                   │ BadCaseExport
                   ▼
           DataQualityService  ← 闭环
```

---

## 2. 5 Service 全景架构图

```
┌─────────────────────────────────────────────────────────────────┐
│                    PipelineOrchestrator                          │
│                    (7 Stage 编排)                                │
└──┬──────┬──────┬──────┬──────┬──────┬──────┬──────────────────┘
   │      │      │      │      │      │      │
   ▼      ▼      ▼      ▼      ▼      ▼      ▼
┌──────┐┌──────┐┌──────┐┌──────┐┌──────┐┌──────┐┌──────┐
│Stg 0 ││Stg 1 ││Stg 2 ││Stg 3 ││Stg 4 ││Stg 5 ││Stg 6 │
│行为  ││数据  ││蒸馏  ││优化  ││LoRA  ││部署  ││反馈  │
│捕获  ││精选  ││编排  ││量化  ││适配  ││路由  ││桥接  │
└──┬───┘└──┬───┘└──┬───┘└──┬───┘└──┬───┘└──┬───┘└──┬───┘
   │       │       │       │       │       │       │
   ▼       ▼       ▼       ▼       ▼       ▼       ▼
        ┌──────────────────────────────────────────┐
        │          Service 实现映射                  │
        │                                          │
        │  Stg 0-1 → DataQualityService             │
        │  Stg 2   → DistillationService            │
        │  Stg 3-4 → PolicySyncService              │
        │  Stg 5   → ModelRouterService ★           │
        │  Stg 6   → FeedbackService                │
        └──────────────────────────────────────────┘
                          │
                  ┌───────┴───────┐
                  ▼               ▼
            ┌──────────┐   ┌──────────────┐
            │  VRAM    │   │ 共享领域实体   │
            │ Monitor  │   │ (domain/)     │
            │ (infra/) │   │              │
            └──────────┘   └──────────────┘
```

---

## 3. 蒸馏阶段 → Service 映射

| Stage | 蒸馏阶段 | Service | 输入 | 输出 | 核心方法 |
|-------|---------|---------|------|------|----------|
| 0 | TeacherBehaviorCapture | DataQualityService | UserRequest, TeacherOutput | TeacherBehaviorLog | `capture()` |
| 1 | DataCuration | DataQualityService | TeacherBehaviorLog | CuratedDataset | `curate()` |
| 2 | DistillationOrchestration | DistillationService | CuratedDataset | DeploymentReadyModel | `distill()` |
| 3 | ModelOptimization (量化) | PolicySyncService | DeploymentReadyModel | OptimizedModel | `quantize()` |
| 4 | LoRAAdaptation | PolicySyncService | OptimizedModel + DomainData | AdaptedModel | `adapt()` |
| 5 | MetaCognitionDeploy | ModelRouterService | AdaptedModel | RouteResult | `route()` ★已设计 |
| 6 | FeedbackBridge | FeedbackService | ProcessResult + RouteStats | BadCaseExport | `evaluate()` |

**注意**：DataQualityService 覆盖 Stage 0+1，PolicySyncService 覆盖 Stage 3+4。这是按数据依赖关系自然合并的，不是人为拼接。

---

## 4. DataQualityService 详细设计

### 4.1 定位

**数据入口一等公民**。将原本散落在 `distillation/entropy_filter.py` 和 `distillation/feedback_bridge.py` 中的数据精选逻辑提升为独立 Service。

核心洞察：教师数据里 80% 是冗余的，只保留「信息密度高」的样本。数据质量决定蒸馏上限。

### 4.2 职责边界

| 职责 | 说明 | 来源 |
|------|------|------|
| 行为捕获 | 记录 Teacher 模型的输入/输出/中间状态 | Stage 0 |
| 信息熵筛选 | 4 种策略筛选高信息密度样本 | entropy_filter.py |
| BadCase 分级 | 三种 BadCase 分类与信息密度关联 | feedback_bridge.py |
| 数据集构建 | 输出 CuratedDataset 供下游消费 | Stage 1 |

### 4.3 接口签名

```python
class DataQualityService:
    """数据入口一等公民：行为捕获 + 数据精选 + BadCase分级"""

    def __init__(
        self,
        entropy_filter: EntropyFilter,       # 4种信息熵筛选策略
        bad_case_classifier: BadCaseClassifier,  # 3种BadCase分类
        storage: DataStorage,                  # 持久化后端
    ):
        ...

    # === Stage 0: 行为捕获 ===

    def capture(
        self,
        request: UserRequest,
        teacher_output: TeacherOutput,
        context: dict | None = None,
    ) -> TeacherBehaviorLog:
        """
        捕获 Teacher 行为，记录完整输入/输出/中间状态。

        产出: TeacherBehaviorLog（一等公民实体）
        - 包含: input_tokens, output_logits, attention_weights, latency_ms
        - 不做筛选，全量记录
        """

    # === Stage 1: 数据精选 ===

    def curate(
        self,
        logs: list[TeacherBehaviorLog],
        strategy: FilterStrategy = FilterStrategy.COMBINED,
        top_k_ratio: float = 0.2,   # 默认保留 top 20%
        min_confidence: float = 0.0,
    ) -> CuratedDataset:
        """
        信息熵筛选 + BadCase分级，输出信息密度加权的训练样本队列。

        流程:
        1. entropy_filter.filter(logs, strategy) → 高信息密度样本
        2. bad_case_classifier.classify(logs) → BadCase分级标注
        3. 合并：高信息密度样本 + BadCase负样本（不同权重）
        4. 输出 CuratedDataset
        """

    def get_dataset(
        self,
        dataset_id: str,
    ) -> CuratedDataset | None:
        """查询已构建的数据集"""

    def get_dataset_stats(
        self,
        dataset_id: str,
    ) -> DataQualityStats:
        """数据集统计：总量/筛选率/BadCase分布/信息密度分布"""

    # === BadCase 关联 ===

    def enrich_bad_case(
        self,
        bad_case: BadCaseExport,
    ) -> CuratedDataset:
        """
        接收 FeedbackService 的 BadCase，重新精选关联样本。

        闭环入口：FeedbackService.evaluate() → BadCaseExport
        → DataQualityService.enrich_bad_case() → 增量 CuratedDataset
        """
```

### 4.4 领域实体

```python
# domain/entities/teacher_behavior_log.py
@dataclass
class TeacherBehaviorLog:
    """Teacher 行为日志（一等公民实体）"""
    log_id: str
    timestamp: float
    request: UserRequest
    teacher_output: TeacherOutput
    output_logits: dict | None         # softmax 概率分布
    attention_weights: dict | None     # 注意力权重
    latency_ms: int
    entropy_score: float | None = None  # 由 curate() 计算填充
    bad_case_type: BadCaseType | None = None

    def to_dict(self) -> dict: ...
    @classmethod
    def from_dict(cls, d: dict) -> "TeacherBehaviorLog": ...


# domain/entities/curated_dataset.py
@dataclass
class CuratedDataset:
    """精选数据集"""
    dataset_id: str
    created_at: float
    source_logs: list[str]              # 源 log_id 列表
    samples: list[CuratedSample]
    filter_strategy: FilterStrategy
    top_k_ratio: float
    total_raw: int                      # 原始总量
    total_curated: int                  # 精选后总量
    bad_case_distribution: dict[str, int]  # BadCaseType → count
    avg_entropy: float

    def to_dict(self) -> dict: ...
    @classmethod
    def from_dict(cls, d: dict) -> "CuratedDataset": ...


# domain/entities/curated_sample.py
@dataclass
class CuratedSample:
    """精选样本"""
    sample_id: str
    source_log_id: str
    input_text: str
    output_text: str
    output_logits: dict | None
    entropy_score: float
    information_density: float          # 信息密度 (0.0-1.0)
    bad_case_type: BadCaseType | None
    weight: float = 1.0                # 训练时的样本权重


# domain/entities/filter_strategy.py
class FilterStrategy(Enum):
    """信息熵筛选策略"""
    TOKEN_ENTROPY = "token_entropy"         # 单 token 信息熵
    SEQUENCE_ENTROPY = "sequence_entropy"   # 序列整体信息熵
    CONFIDENCE_GAP = "confidence_gap"       # top-1 与 top-2 概率差
    COMBINED = "combined"                   # 三者加权组合


# domain/entities/bad_case_type.py
class BadCaseType(Enum):
    """BadCase 分类"""
    HUMAN_REJECTED = "human_rejected"       # 人类否决
    OVERCONFIDENT = "overconfident"         # 高置信度但错误
    TRADE_OFF_ANOMALY = "trade_off_anomaly" # 权衡异常


# domain/entities/data_quality_stats.py
@dataclass
class DataQualityStats:
    """数据质量统计"""
    dataset_id: str
    total_raw: int
    total_curated: int
    filter_ratio: float                 # 精选率
    avg_entropy: float
    avg_information_density: float
    bad_case_distribution: dict[str, int]
    entropy_distribution: dict[str, int]  # 分桶统计
```

### 4.5 与现有代码的关系

| 现有代码 | 迁移方式 | 目标位置 |
|----------|----------|----------|
| `distillation/entropy_filter.py` | 提取为 EntropyFilter 类 | `apps/core/services/data_quality/entropy_filter.py` |
| `distillation/feedback_bridge.py` (BadCase部分) | 提取为 BadCaseClassifier | `apps/core/services/data_quality/bad_case_classifier.py` |
| `distillation/trainer.py` 中的数据加载 | 改为消费 CuratedDataset | DistillationService |

---

## 5. DistillationService 详细设计

### 5.1 定位

**专项小模型的蒸馏训练编排**。核心原则：不蒸馏整个模型，而是每个子任务蒸馏一个小模型。三个专项模型的目标函数独立。

### 5.2 职责边界

| 职责 | 说明 |
|------|------|
| 蒸馏编排 | 按任务类型编排 Router/Executor/Reflector 三个模型的蒸馏 |
| 目标函数管理 | 各模型独立目标函数（意图分布/动作分布/价值分布） |
| 训练资源调度 | 与 VRAMMonitor 协调训练时 VRAM 分配 |
| 模型产出 | 输出 DeploymentReadyModel 供下游 PolicySync 消费 |

### 5.3 接口签名

```python
class DistillationService:
    """专项小模型的蒸馏训练编排"""

    def __init__(
        self,
        vram_monitor: VRAMMonitor,
        model_registry: dict[ModelType, ModelInstance],
        trainer_config: TrainerConfig,
        storage: ModelStorage,
    ):
        ...

    def distill(
        self,
        dataset: CuratedDataset,
        target_models: list[ModelType] | None = None,  # None = 全部三个
        config: DistillationConfig | None = None,
    ) -> DistillationResult:
        """
        执行专项小模型蒸馏训练。

        流程:
        1. VRAMMonitor.reserve() 检查训练资源
        2. 按目标函数分别训练:
           - ROUTER: 意图分布 (softmax output → KL divergence)
           - EXECUTOR: 动作分布 (tool call logits → cross-entropy)
           - REFLECTOR: 价值分布 (reward signal → MSE)
        3. 输出 DeploymentReadyModel

        资源约束（AMD 890M/20GB）:
        - 训练时需独占 VRAM，暂停推理服务
        - 或：训练用 CPU/小 batch，推理服务降级
        """

    def get_distillation_status(
        self,
        job_id: str,
    ) -> DistillationJobStatus:
        """查询蒸馏任务状态"""

    def cancel_distillation(
        self,
        job_id: str,
    ) -> bool:
        """取消进行中的蒸馏任务"""

    def evaluate_student(
        self,
        model: DeploymentReadyModel,
        test_dataset: CuratedDataset,
    ) -> StudentEvaluation:
        """评估学生模型质量"""
```

### 5.4 领域实体

```python
# domain/entities/distillation_config.py
@dataclass
class DistillationConfig:
    """蒸馏训练配置"""
    teacher_model_id: str
    temperature: float = 2.0            # softmax 温度
    alpha: float = 0.7                  # hard_loss 与 soft_loss 权重
    learning_rate: float = 1e-4
    batch_size: int = 4
    epochs: int = 3
    max_seq_length: int = 2048
    quantization: str = "Q4_K_M"       # 量化格式
    use_qlora: bool = True              # 是否使用 QLoRA
    qlora_rank: int = 16                # LoRA rank


# domain/entities/distillation_result.py
@dataclass
class DistillationResult:
    """蒸馏训练结果"""
    job_id: str
    status: DistillationStatus
    produced_models: list[DeploymentReadyModel]
    training_loss: list[float]          # 每 epoch loss
    validation_loss: list[float]
    total_training_time_sec: float
    vram_peak_mb: int


class DistillationStatus(Enum):
    PENDING = "pending"
    TRAINING = "training"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


# domain/entities/deployment_ready_model.py
@dataclass
class DeploymentReadyModel:
    """可部署的模型（蒸馏产出）"""
    model_id: str
    model_type: ModelType               # ROUTER / EXECUTOR / REFLECTOR
    base_model: str                      # 基座模型名
    distillation_job_id: str
    version: str                         # 语义化版本
    path: str                            # 模型文件路径
    vram_mb: int                         # VRAM 占用
    quantization: str                    # 量化格式
    lora_adapter_id: str | None = None   # 关联的 LoRA 适配器
    distillation_objective: str          # 目标函数描述
    evaluation_score: float | None = None
    created_at: float = 0.0

    def to_dict(self) -> dict: ...
    @classmethod
    def from_dict(cls, d: dict) -> "DeploymentReadyModel": ...


# domain/entities/distillation_job_status.py
@dataclass
class DistillationJobStatus:
    """蒸馏任务状态"""
    job_id: str
    status: DistillationStatus
    current_epoch: int
    total_epochs: int
    current_loss: float
    progress_pct: float                  # 0.0 - 1.0
    estimated_remaining_sec: float
    vram_used_mb: int


# domain/entities/student_evaluation.py
@dataclass
class StudentEvaluation:
    """学生模型评估结果"""
    model_id: str
    accuracy: float
    kl_divergence: float                 # 与 teacher 的分布距离
    avg_latency_ms: int
    vram_mb: int
    task_specific_scores: dict[str, float]  # 按任务类型细分
    passed: bool                         # 是否达到部署阈值
```

### 5.5 与 VRAMMonitor 的资源协商

```
DistillationService.distill()
    │
    ├─ 1. VRAMMonitor.get_water_level()
    │     → 检查可用 VRAM
    │
    ├─ 2. if 可用 VRAM < 训练需求:
    │     → 策略 A: 请求 ModelRouterService 降级推理（卸载 P1 模型）
    │     → 策略 B: 排队等待，训练用 CPU
    │     → 策略 C: 夜间批处理
    │
    ├─ 3. VRAMMonitor.reserve(training_vram_mb)
    │     → 获取 allocation_id
    │
    ├─ 4. 执行蒸馏训练
    │
    └─ 5. VRAMMonitor.release(allocation_id)
```

---

## 6. PolicySyncService 详细设计

### 6.1 定位

**模型+LoRA适配器的版本管理与同步**。从 B3 原版的「BT/PPO/RewardModel 状态同步」扩展为：

- 管理**基础模型版本** + **领域适配器版本**（双版本体系）
- Trigger 从「手动/定时」扩展为「entropy_filter 输出 top 20% 时触发增量更新」
- 覆盖 Stage 3（量化优化）和 Stage 4（LoRA 适配）

### 6.2 职责边界

| 职责 | 说明 | Stage |
|------|------|-------|
| 量化优化 | INT4/GGUF 量化，减少 VRAM 占用 | Stage 3 |
| LoRA 适配 | QLoRA 微调，注入领域知识 | Stage 4 |
| 版本管理 | 基础模型版本 + 适配器版本 | 持续 |
| 增量更新 | entropy_filter 触发增量同步 | 持续 |
| 模型注册 | 新模型注册到 ModelRegistry | Stage 5 入口 |

### 6.3 接口签名

```python
class PolicySyncService:
    """模型+LoRA适配器的版本管理与同步"""

    def __init__(
        self,
        vram_monitor: VRAMMonitor,
        model_registry: dict[ModelType, ModelInstance],
        storage: ModelStorage,
    ):
        ...

    # === Stage 3: 量化优化 ===

    def quantize(
        self,
        model: DeploymentReadyModel,
        format: QuantizationFormat = QuantizationFormat.Q4_K_M,
    ) -> DeploymentReadyModel:
        """
        量化模型，减少 VRAM 占用。

        1.5B FP16 → 1.5B Q4: ~3GB → ~1GB
        """

    # === Stage 4: LoRA 适配 ===

    def adapt(
        self,
        model: DeploymentReadyModel,
        domain_data: CuratedDataset,
        lora_config: LoRAConfig | None = None,
    ) -> DeploymentReadyModel:
        """
        QLoRA 微调，注入领域知识。

        资源约束: QLoRA ~2GB 显存
        训练后产出带 lora_adapter_id 的新 DeploymentReadyModel
        """

    # === 版本管理 ===

    def register_model(
        self,
        model: DeploymentReadyModel,
    ) -> str:
        """注册新模型版本，返回 version_id"""

    def get_active_version(
        self,
        model_type: ModelType,
    ) -> DeploymentReadyModel | None:
        """获取当前活跃模型版本"""

    def promote_version(
        self,
        model_type: ModelType,
        version_id: str,
    ) -> bool:
        """提升版本为活跃版本（灰度切换）"""

    def rollback_version(
        self,
        model_type: ModelType,
    ) -> bool:
        """回滚到上一个版本"""

    # === 增量更新 ===

    def check_update_trigger(
        self,
        dataset: CuratedDataset,
    ) -> bool:
        """
        检查是否触发增量更新。

        触发条件:
        - 新 CuratedDataset 样本数 > 阈值
        - 信息密度均值显著变化
        - BadCase 累积超过阈值
        """

    def incremental_sync(
        self,
        dataset: CuratedDataset,
    ) -> SyncResult:
        """
        增量同步：精选数据 → 蒸馏 → 量化 → 注册。

        编排 DataQualityService + DistillationService + self 的流水线。
        """
```

### 6.4 领域实体

```python
# domain/entities/quantization_format.py
class QuantizationFormat(Enum):
    FP16 = "fp16"
    Q8_0 = "q8_0"
    Q4_K_M = "q4_k_m"
    Q4_K_S = "q4_k_s"
    INT4 = "int4"


# domain/entities/lora_config.py
@dataclass
class LoRAConfig:
    """LoRA 适配器配置"""
    rank: int = 16
    alpha: int = 32
    target_modules: list[str] = field(default_factory=lambda: [
        "q_proj", "v_proj", "k_proj", "o_proj"
    ])
    dropout: float = 0.05
    learning_rate: float = 2e-4
    epochs: int = 3
    batch_size: int = 8


# domain/entities/sync_result.py
@dataclass
class SyncResult:
    """增量同步结果"""
    sync_id: str
    triggered_at: float
    source_dataset_id: str
    distillation_job_id: str | None
    new_model_versions: list[str]       # version_id 列表
    promoted: list[ModelType]           # 已提升为活跃的模型
    status: SyncStatus


class SyncStatus(Enum):
    TRIGGERED = "triggered"
    DISTILLING = "distilling"
    QUANTIZING = "quantizing"
    ADAPTING = "adapting"
    REGISTERED = "registered"
    PROMOTED = "promoted"
    FAILED = "failed"
```

### 6.5 双版本体系

```
┌─────────────────────────────────────────────────┐
│              PolicySyncService                    │
│                                                  │
│  基础模型版本              LoRA 适配器版本         │
│  ┌──────────────┐        ┌──────────────┐       │
│  │ executor-1.5b│        │ outlet-lora-v1│       │
│  │ v1.0 (Q4_K_M)│◀───────│ rank=16      │       │
│  │ v1.1 (Q4_K_M)│        │ outlet-lora-v2│       │
│  │ v2.0 (INT4)  │◀───────│ rank=16      │       │
│  └──────────────┘        └──────────────┘       │
│                                                  │
│  活跃组合: executor-1.5b v1.1 + outlet-lora-v2   │
│  回滚到:   executor-1.5b v1.0 + outlet-lora-v1   │
└─────────────────────────────────────────────────┘
```

---

## 7. FeedbackService 详细设计

### 7.1 定位

**三条独立反馈回路 + 闭环桥接**。三种 BadCase 驱动三条独立的反馈路径，最终通过 DataQualityService 闭环回蒸馏。

### 7.2 职责边界

| 职责 | 说明 |
|------|------|
| BadCase 检测 | 从 ProcessResult / ReflectResult 中识别 BadCase |
| BadCase 分级 | HUMAN_REJECTED / OVERCONFIDENT / TRADE_OFF_ANOMALY |
| 反馈回路驱动 | 三条回路分别产出不同信号 |
| 闭环桥接 | BadCaseExport → DataQualityService.enrich_bad_case() |
| 统计监控 | BadCase 趋势、分布、根因分析 |

### 7.3 三条反馈回路

```
                    ProcessResult + ReflectResult
                              │
                              ▼
                    ┌──────────────────┐
                    │ FeedbackService   │
                    │  BadCase 检测     │
                    └──┬────┬────┬─────┘
                       │    │    │
          ┌────────────┘    │    └────────────┐
          ▼                 ▼                  ▼
  ┌───────────────┐ ┌───────────────┐ ┌───────────────┐
  │HUMAN_REJECTED │ │ OVERCONFIDENT │ │TRADE_OFF_ANOM │
  │               │ │               │ │               │
  │→ 负样本池     │ │→ logit蒸馏    │ │→ reward model │
  │  加入训练数据  │ │  损失加权     │ │  校准         │
  │  权重 = 0     │ │  ↑ 高置信度   │ │  重新标注     │
  │  (不学错误)   │ │  错误样本权重 │ │  权衡边界     │
  └───────┬───────┘ └───────┬───────┘ └───────┬───────┘
          │                 │                  │
          └────────┬────────┘                  │
                   │                           │
                   ▼                           ▼
          ┌────────────────────────────────────────┐
          │        BadCaseExport                    │
          │  (统一出口，传给 DataQualityService)     │
          └────────────────┬───────────────────────┘
                           │
                           ▼
                  DataQualityService.enrich_bad_case()
                  → 增量 CuratedDataset
                  → DistillationService.distill()
                  → PolicySyncService.incremental_sync()
                  → 闭环 ✅
```

### 7.4 接口签名

```python
class FeedbackService:
    """三条独立反馈回路 + 闭环桥接"""

    def __init__(
        self,
        data_quality_service: DataQualityService,  # 闭环入口
        bad_case_classifier: BadCaseClassifier,
        storage: FeedbackStorage,
    ):
        ...

    # === BadCase 检测与分级 ===

    def evaluate(
        self,
        process_result: ProcessResult,
        reflect_result: ReflectResult | None = None,
        human_feedback: HumanFeedback | None = None,
    ) -> BadCaseExport | None:
        """
        评估执行结果，检测 BadCase。

        检测逻辑:
        1. if human_feedback.rejected → HUMAN_REJECTED
        2. if process_result.confidence > 0.9 AND process_result.correct == False → OVERCONFIDENT
        3. if reflect_result.trade_off_anomaly → TRADE_OFF_ANOMALY
        4. else → None (非 BadCase)
        """

    # === 三条反馈回路 ===

    def handle_human_rejected(
        self,
        bad_case: BadCaseExport,
    ) -> NegativeSamplePool:
        """
        回路 1: HUMAN_REJECTED → 负样本池

        动作: 将错误输出标记为负样本，训练时权重 = 0
        目标: 学生模型不学习错误行为
        """

    def handle_overconfident(
        self,
        bad_case: BadCaseExport,
    ) -> LogitDistillationWeight:
        """
        回路 2: OVERCONFIDENT → logit 蒸馏损失加权

        动作: 提高该样本在蒸馏训练中的损失权重
        目标: 迫使学生模型在高置信度区域更谨慎
        """

    def handle_trade_off_anomaly(
        self,
        bad_case: BadCaseExport,
    ) -> RewardCalibration:
        """
        回路 3: TRADE_OFF_ANOMALY → reward model 校准

        动作: 重新标注权衡边界样本
        目标: 修正 reward model 在权衡场景下的偏好
        """

    # === 闭环桥接 ===

    def export_to_data_quality(
        self,
        bad_cases: list[BadCaseExport],
    ) -> int:
        """
        闭环：将 BadCase 导出给 DataQualityService。

        DataQualityService.enrich_bad_case(bad_case)
        → 增量 CuratedDataset
        → 触发 PolicySyncService.incremental_sync()
        """

    # === 统计监控 ===

    def get_feedback_stats(
        self,
        time_window_sec: int = 86400,  # 默认 24h
    ) -> FeedbackStats:
        """获取反馈统计：BadCase 分布、趋势、根因分析"""
```

### 7.5 领域实体

```python
# domain/entities/bad_case_export.py
@dataclass
class BadCaseExport:
    """BadCase 导出（闭环数据包）"""
    export_id: str
    timestamp: float
    bad_case_type: BadCaseType
    source_request_id: str
    original_input: str
    original_output: str
    expected_output: str | None       # 人类修正后的输出
    confidence: float
    model_used: ModelType
    feedback_loop: FeedbackLoop        # 对应的反馈回路
    suggested_action: str              # 建议修正动作
    information_density: float = 0.0   # 关联信息密度
    weight: float = 1.0               # 训练权重

    def to_dict(self) -> dict: ...
    @classmethod
    def from_dict(cls, d: dict) -> "BadCaseExport": ...


class FeedbackLoop(Enum):
    NEGATIVE_SAMPLE = "negative_sample"       # HUMAN_REJECTED
    LOGIT_WEIGHT = "logit_weight"             # OVERCONFIDENT
    REWARD_CALIBRATION = "reward_calibration" # TRADE_OFF_ANOMALY


# domain/entities/human_feedback.py
@dataclass
class HumanFeedback:
    """人类反馈"""
    request_id: str
    accepted: bool
    corrected_output: str | None = None
    comment: str | None = None
    timestamp: float = 0.0


# domain/entities/feedback_stats.py
@dataclass
class FeedbackStats:
    """反馈统计"""
    time_window_sec: int
    total_evaluations: int
    total_bad_cases: int
    bad_case_rate: float                # bad_cases / evaluations
    distribution: dict[str, int]        # BadCaseType → count
    trend: dict[str, list[tuple[float, int]]]  # 时间序列
    top_root_causes: list[str]          # 根因 TOP-N
    loop_throughput: dict[str, int]     # 各回路的处理量
```

---

## 8. 跨 Service 数据流契约

### 8.1 契约全景

```
┌─────────────┐  C7   ┌──────────────┐  C8   ┌────────────────┐
│DataQuality  │──────▶│Distillation  │──────▶│PolicySync      │
│Service      │       │Service       │       │Service         │
└──────┬──────┘       └──────────────┘       └───────┬────────┘
       ▲                                             │
       │ C13                                         │ C9
       │                                             ▼
┌──────┴──────┐                              ┌──────────────┐
│Feedback     │  C12                         │ModelRouter   │
│Service      │◀─────────────────────────────│Service ★     │
└─────────────┘                              └──────────────┘
       │                                            ▲
       │ C13 (闭环)                                 │ C10
       ▼                                            │
┌─────────────┐                              ┌──────────────┐
│DataQuality  │◀─────────────────────────────│Process       │
│Service      │         C11                  │Service (旧)  │
└─────────────┘                              └──────────────┘
```

### 8.2 契约清单

| # | 方向 | 接口 | 输入类型 | 输出类型 | 说明 |
|---|------|------|----------|----------|------|
| C7 | DataQuality → Distillation | `distill(dataset, config)` | CuratedDataset, DistillationConfig | DistillationResult | 精选数据集传给蒸馏 |
| C8 | Distillation → PolicySync | `register_model(model)` | DeploymentReadyModel | version_id | 新模型注册版本 |
| C9 | PolicySync → ModelRouter | `get_active_version(type)` | ModelType | DeploymentReadyModel | 获取活跃模型供路由 |
| C10 | ModelRouter → Process | `execute(task_intent, ctx)` | TaskIntent, dict | ProcessResult | 路由后任务执行 |
| C11 | Process → Feedback | `evaluate(process_result)` | ProcessResult | BadCaseExport \| None | 执行结果评估 |
| C12 | ModelRouter → Feedback | `evaluate(route_result, process_result)` | RouteResult, ProcessResult | BadCaseExport \| None | 路由结果评估 |
| C13 | Feedback → DataQuality | `enrich_bad_case(bad_case)` | BadCaseExport | CuratedDataset | **闭环回路** |

### 8.3 闭环数据流（完整路径）

```
用户请求
  → ModelRouterService.route() → RouteResult
  → ProcessService.execute() → ProcessResult
  → FeedbackService.evaluate() → BadCaseExport (如有)
  → DataQualityService.enrich_bad_case() → 增量 CuratedDataset
  → DistillationService.distill() → 新 DeploymentReadyModel
  → PolicySyncService.register_model() + promote_version()
  → ModelRouterService 更新活跃模型版本
  → 下次路由使用改进后的模型 ✅
```

---

## 9. 与 ModelRouterService 的集成

### 9.1 ModelRouterService 作为消费方

ModelRouterService 是 5 Service 中的**推理侧中枢**，消费上游产出的模型：

| 集成点 | 方向 | 说明 |
|--------|------|------|
| 模型版本更新 | PolicySync → Router | `get_active_version()` 获取最新模型 |
| 路由结果反馈 | Router → Feedback | 路由决策质量作为 BadCase 检测输入 |
| VRAM 资源协商 | Router ↔ Distillation | 训练时需协调推理服务降级 |
| 反思回路触发 | Router → DataQuality | 路由统计数据辅助数据精选策略调整 |

### 9.2 集成接口（在 ModelRouterService 设计基础上新增）

```python
# ModelRouterService 新增接口
class ModelRouterService:
    # ... 已有 route() / get_stats() ...

    def update_active_model(
        self,
        model_type: ModelType,
        model: DeploymentReadyModel,
    ) -> bool:
        """
        更新活跃模型版本。

        由 PolicySyncService.promote_version() 后调用。
        触发 ModelLifecycleManager 热替换：
        1. 加载新模型
        2. 切换路由表指向
        3. 等待当前请求完成
        4. 卸载旧模型
        """

    def get_route_feedback(
        self,
        time_window_sec: int = 3600,
    ) -> RouteFeedbackSummary:
        """
        输出路由反馈摘要供 FeedbackService 消费。

        包含：低置信度路由、降级路由、异常延迟路由
        """
```

---

## 10. 领域实体清单

### 10.1 新增实体（本 Service 横向拉通产出）

| # | 文件名 | 类名 | 所属 Service | 核心字段 |
|---|--------|------|-------------|----------|
| NE1 | `teacher_behavior_log.py` | TeacherBehaviorLog | DataQuality | log_id, request, teacher_output, output_logits, entropy_score |
| NE2 | `curated_dataset.py` | CuratedDataset | DataQuality | dataset_id, samples, filter_strategy, total_curated, avg_entropy |
| NE3 | `curated_sample.py` | CuratedSample | DataQuality | sample_id, entropy_score, information_density, bad_case_type, weight |
| NE4 | `filter_strategy.py` | FilterStrategy (Enum) | DataQuality | TOKEN_ENTROPY, SEQUENCE_ENTROPY, CONFIDENCE_GAP, COMBINED |
| NE5 | `bad_case_type.py` | BadCaseType (Enum) | DataQuality+Feedback | HUMAN_REJECTED, OVERCONFIDENT, TRADE_OFF_ANOMALY |
| NE6 | `data_quality_stats.py` | DataQualityStats | DataQuality | total_raw, total_curated, filter_ratio, avg_entropy |
| NE7 | `distillation_config.py` | DistillationConfig | Distillation | teacher_model_id, temperature, alpha, quantization |
| NE8 | `distillation_result.py` | DistillationResult | Distillation | job_id, produced_models, training_loss, vram_peak_mb |
| NE9 | `deployment_ready_model.py` | DeploymentReadyModel | Distillation→PolicySync | model_id, model_type, version, path, vram_mb, quantization |
| NE10 | `distillation_job_status.py` | DistillationJobStatus | Distillation | job_id, status, current_epoch, progress_pct |
| NE11 | `student_evaluation.py` | StudentEvaluation | Distillation | accuracy, kl_divergence, passed |
| NE12 | `quantization_format.py` | QuantizationFormat (Enum) | PolicySync | FP16, Q8_0, Q4_K_M, INT4 |
| NE13 | `lora_config.py` | LoRAConfig | PolicySync | rank, alpha, target_modules, learning_rate |
| NE14 | `sync_result.py` | SyncResult | PolicySync | sync_id, new_model_versions, promoted |
| NE15 | `bad_case_export.py` | BadCaseExport | Feedback | export_id, bad_case_type, feedback_loop, suggested_action |
| NE16 | `feedback_loop.py` | FeedbackLoop (Enum) | Feedback | NEGATIVE_SAMPLE, LOGIT_WEIGHT, REWARD_CALIBRATION |
| NE17 | `human_feedback.py` | HumanFeedback | Feedback | request_id, accepted, corrected_output |
| NE18 | `feedback_stats.py` | FeedbackStats | Feedback | total_bad_cases, bad_case_rate, distribution |

### 10.2 复用已有实体（ModelRouterService 设计产出）

| # | 类名 | 来源 | 使用方 |
|---|------|------|--------|
| E1 | TaskType, Priority | ModelRouter | Feedback (BadCase 关联 task_type) |
| E2 | ModelType | ModelRouter | 全部 5 Service |
| E3 | ModelState | ModelRouter | PolicySync (版本管理) |
| E4 | ModelInstance | ModelRouter | Distillation, PolicySync |
| E5 | VRAMWaterLevel | ModelRouter | Distillation (资源协商) |
| E6 | RouteResult | ModelRouter | Feedback (路由反馈) |
| E7 | ProcessResult | ModelRouter | Feedback (执行反馈) |

---

## 11. VRAM 资源竞争与仲裁

### 11.1 竞争场景

| 场景 | 竞争方 | VRAM 需求 | 仲裁策略 |
|------|--------|-----------|----------|
| 推理 + 训练同时 | Router vs Distillation | Router ~2.7GB / Distill ~4-6GB | 训练时 Router 降级为仅 P0 |
| 双模型推理 | Executor + Reflector | 各 ~1GB / ~350MB | VRAMMonitor 排队 |
| LoRA 适配训练 | PolicySync vs Router | QLoRA ~2GB | 低峰期执行 |
| 多 Agent 并发 | Router × N | 每个 ~2.7GB | PriorityTaskQueue |

### 11.2 仲裁协议

```python
# VRAM 仲裁通过 VRAMMonitor 的优先级机制实现
class VRAMAllocationPriority(IntEnum):
    INFERENCE_P0 = 0      # Router + General 常驻，不可驱逐
    INFERENCE_P1 = 1      # Executor + Reflector 按需
    TRAINING = 2          # 蒸馏/LoRA 训练
    BACKGROUND = 3        # 后台量化/评估

# VRAMMonitor.reserve() 扩展
class VRAMMonitor(ABC):
    @abstractmethod
    def reserve(
        self,
        required_mb: int,
        priority: VRAMAllocationPriority = VRAMAllocationPriority.INFERENCE_P1,
        timeout_sec: int = 0,           # 0 = 立即返回
    ) -> ReserveResult:
        """预留 VRAM，支持优先级和超时等待"""
        ...
```

---

## 12. 闭环回路设计

### 12.1 主闭环（Feedback → DataQuality → Distillation → PolicySync → Router）

```
时间线:
T0: 用户请求 → 路由 → 执行 → 结果不理想
T1: FeedbackService.evaluate() → BadCaseExport (OVERCONFIDENT)
T2: DataQualityService.enrich_bad_case() → 增量 CuratedDataset
T3: PolicySyncService.check_update_trigger() → True (累积超过阈值)
T4: PolicySyncService.incremental_sync()
    → DistillationService.distill(增量数据集)
    → PolicySyncService.quantize() + adapt()
    → PolicySyncService.register_model() + promote_version()
T5: ModelRouterService.update_active_model() → 路由表更新
T6: 下次同类请求 → 使用改进后的模型 → 结果改善 ✅
```

### 12.2 快速闭环 vs 完整闭环

| 类型 | 路径 | 耗时 | 触发条件 |
|------|------|------|----------|
| 快速闭环 | Feedback → DataQuality → 规则更新 | 分钟级 | HUMAN_REJECTED (关键词表扩充) |
| 完整闭环 | Feedback → DataQuality → Distillation → PolicySync → Router | 小时级 | BadCase 累积超阈值 |

快速闭环仅更新 IntentClassifier 的规则表，不触发重新蒸馏。
完整闭环走完蒸馏-部署-路由全链路。

### 12.3 闭环条件

| 条件 | 阈值 | 说明 |
|------|------|------|
| BadCase 累积数 | ≥ 50 个 | 触发完整闭环 |
| 信息密度偏移 | > 15% | 数据分布显著变化 |
| 路由准确率下降 | < 85% | 规则命中率过低 |
| 新领域数据量 | ≥ 200 条 | LoRA 适配训练最小数据量 |

---

## 13. 实现优先级与依赖关系

### 13.1 实现阶段

```
Phase A (基础设施补充):
  ├── VRAMMonitor.reserve() 扩展优先级参数
  ├── VRAMAllocationPriority Enum
  └── 18 个新增领域实体

Phase B (DataQualityService):
  ├── EntropyFilter 提取
  ├── BadCaseClassifier 提取
  ├── DataQualityService 主类
  └── 单元测试

Phase C (FeedbackService):
  ├── 三条反馈回路实现
  ├── BadCaseExport 导出
  ├── 闭环桥接
  └── 单元测试

Phase D (DistillationService):
  ├── 蒸馏编排逻辑
  ├── VRAM 资源协商
  ├── 模型产出
  └── 单元测试

Phase E (PolicySyncService):
  ├── 量化优化
  ├── LoRA 适配
  ├── 版本管理
  ├── 增量同步编排
  └── 单元测试

Phase F (集成):
  ├── PipelineOrchestrator 编排
  ├── ModelRouterService 集成接口
  └── 端到端闭环测试
```

### 13.2 依赖关系图

```
Phase A ──▶ Phase B ──▶ Phase C ─┐
                │                 │
                ▼                 ▼
            Phase D ──▶ Phase E ──▶ Phase F
                          ▲
                          │
                   ModelRouterService ★ (已交付)
```

- Phase B → Phase D：DistillationService 消费 CuratedDataset
- Phase C → Phase E：PolicySyncService 响应 Feedback 触发
- Phase E → Phase F：PolicySync 注册模型给 Router
- Phase B → Phase C：FeedbackService 依赖 DataQualityService 闭环

---

## 14. 待决策事项

| ID | 问题 | 选项 | 建议 | 影响范围 |
|----|------|------|------|----------|
| D21 | 闭环触发阈值（50 BadCase）是否合理？ | A) 固定 50 B) 按模型类型分别设定 C) 动态自适应 | **A→C 渐进** | FeedbackService |
| D22 | 训练与推理的 VRAM 仲裁策略？ | A) 训练时推理降级 B) 训练排队 C) 夜间批处理 | **A+B 混合** | DistillationService, VRAMMonitor |
| D23 | LoRA 适配器是否独立版本管理？ | A) 与基础模型绑定 B) 独立版本 | **B**：灵活组合 | PolicySyncService |
| D24 | BadCase 信息密度如何量化？ | A) 纯 entropy_score B) entropy + confidence_gap C) 自定义公式 | **B** | DataQualityService |
| D25 | 快速闭环是否自动执行？ | A) 全自动 B) 低风险自动 + 高风险人工 C) 全部人工 | **B**：与反思回路策略一致 | FeedbackService |
| D26 | DistillationService 是否支持增量蒸馏？ | A) 仅全量蒸馏 B) 增量蒸馏 C) 两者都支持 | **A→B 渐进** | DistillationService |
| D27 | 版本回滚粒度？ | A) 整体回滚 B) 按模型类型独立回滚 | **B** | PolicySyncService |

---

_本文档由 task-5（架构设计）产出，作为 B3 v2 横向拉通设计。_
_最后更新：2026-05-23 01:11_
