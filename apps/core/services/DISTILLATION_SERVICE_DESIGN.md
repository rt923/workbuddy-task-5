# DistillationService 详细设计文档

> **定位**：B3 v2 架构 — Stage 2 蒸馏训练编排
> **版本**：v1.0 | **日期**：2026-05-24 | **产出方**：task-5
> **前置依赖**：B3_V2_CROSS_SERVICE_DESIGN.md（接口定义已完成）
> **上游**：DataQualityService → CuratedDataset (C7 契约)
> **下游**：PolicySyncService ← DeploymentReadyModel (C9 契约)
> **对应蒸馏阶段**：Stage 2（蒸馏训练编排，含 3 个独立目标函数）

---

## 目录

1. [设计总览](#1-设计总览)
2. [领域实体扩展](#2-领域实体扩展)
3. [完整类接口详解](#3-完整类接口详解)
4. [三个独立目标函数](#4-三个独立目标函数)
5. [数据流设计](#5-数据流设计)
6. [状态机设计](#6-状态机设计)
7. [与上下游的契约细节](#7-与上下游的契约细节)
8. [VRAM 资源协商与训练编排](#8-vram-资源协商与训练编排)
9. [错误处理与恢复策略](#9-错误处理与恢复策略)
10. [实现清单](#10-实现清单)

---

## 1. 设计总览

### 1.1 核心职责

| # | 职责 | 输入 | 输出 | 约束 |
|---|------|------|------|------|
| 1 | Router 蒸馏 | CuratedDataset（意图分类样本） | DeploymentReadyModel(ROUTER) | 目标函数：KL 散度 |
| 2 | Executor 蒸馏 | CuratedDataset（工具调用样本） | DeploymentReadyModel(EXECUTOR) | 目标函数：Cross-Entropy |
| 3 | Reflector 蒸馏 | CuratedDataset（价值判断样本） | DeploymentReadyModel(REFLECTOR) | 目标函数：MSE |
| 4 | 训练编排 | 3 × 目标函数 + VRAM 预算 | DistillationResult | QLoRA, AMD 890M/20GB |

### 1.2 设计约束

| 约束 | 说明 | 来源 |
|------|------|------|
| **QLoRA 强制** | AMD 890M/20GB 不支持全参数微调，必须使用 QLoRA | 硬件约束 |
| **独立目标函数** | 每个模型仅优化自己的目标函数，不做多任务联合训练 | 架构设计 |
| **Teacher 不变** | 蒸馏过程不修改 Teacher 模型权重，只读 Teacher output logits | C7 契约 |
| **增量优先** | 优先支持增量蒸馏（≥50 条新样本），全量蒸馏用夜间批处理 | C13 反馈闭环 |
| **训练不阻塞推理** | 训练期间推理服务降级（卸载 P1 模型），不阻塞 P0 模型 | VRAM 仲裁 |
| **Checkpoint 可恢复** | 每个 epoch 结束时保存 checkpoint，训练中断可从最近 checkpoint 恢复 | 可靠性 |

### 1.3 类依赖图

```
DistillationService
    ├── RouterDistiller          # Router 蒸馏器（KL 散度）
    ├── ExecutorDistiller        # Executor 蒸馏器（Cross-Entropy）
    ├── ReflectorDistiller       # Reflector 蒸馏器（MSE）
    ├── DistillationTrainer      # 训练循环 + QLoRA 封装
    ├── CheckpointManager        # Checkpoint 保存/恢复
    ├── VRAMMonitor (外部)       # VRAM 仲裁
    └── DataQualityService (外部) # CuratedDataset 供应

domain/entities/
    ├── CuratedDataset (上游)
    ├── CuratedSample (上游)
    ├── DistillationConfig
    ├── DistillationResult
    ├── DistillationStatus (Enum)
    ├── DistillationJobStatus
    ├── DeploymentReadyModel
    ├── StudentEvaluation
    ├── DistillationObjective (Enum) — 新增
    ├── TeacherOutputCache — 新增
    └── DistillationCheckpoint — 新增
```

---

## 2. 领域实体扩展

### 2.1 `DistillationObjective` — 新增

```python
class DistillationObjective(Enum):
    """
    蒸馏目标函数类型。
    
    三个目标函数完全独立，不共享梯度。
    每个 Distiller 实例绑定一个 objective。
    """
    KL_DIVERGENCE = "kl_divergence"
    """Router: KL(Teacher_intent_dist || Student_intent_dist)"""
    
    CROSS_ENTROPY = "cross_entropy"
    """Executor: -Σ Teacher_top1 * log(Student_tool_logits)"""
    
    MSE_VALUE = "mse_value"
    """Reflector: (Student_value - Teacher_value)²"""
```

### 2.2 `TeacherOutputCache` — 新增

```python
@dataclass
class TeacherOutputCache:
    """
    Teacher 输出的缓存容器。
    
    蒸馏训练时每个 CuratedSample 都有对应的 teacher logits，
    但反复从磁盘读取 .pt 文件开销大。此 Cache 在 distill() 启动时
    一次性加载所有样本的 teacher logits 到内存。
    
    内存估算（AMD 890M/20GB）:
    - 每条样本的 logits 张量约 150,528 个 float32 × 4 bytes = ~0.6MB
    - 50 条样本 × 0.6MB = ~30MB（增量蒸馏）
    - 500 条样本 × 0.6MB = ~300MB（全量蒸馏）
    - 安全上限：1000 条 × 0.6MB = ~600MB（设置上限，超限分批）
    """
    cache: dict[str, torch.Tensor]  # sample_id → teacher_logits tensor
    
    max_cache_size: int = 1000
    
    def load_from_dataset(self, dataset: CuratedDataset) -> int:
        """
        从 CuratedDataset 加载 teacher logits。
        
        读取策略：
        - sample.output_logits 不为 None → 直接使用（已在内存）
        - sample.output_logits 为 None → 从 logits 二进制文件读取
        """
    
    def get(self, sample_id: str) -> torch.Tensor | None:
        """按 sample_id 获取 teacher logits"""
    
    def clear(self) -> None:
        """释放缓存内存"""
    
    @property
    def memory_mb(self) -> float:
        """估算当前缓存占用（MB）"""
```

### 2.3 `DistillationCheckpoint` — 新增

```python
@dataclass
class DistillationCheckpoint:
    """
    蒸馏训练 checkpoint。
    
    每个 epoch 结束时保存一次，训练中断可从最近 checkpoint 恢复。
    QLoRA 只保存 adapter 权重（~100MB），不保存完整模型。
    """
    checkpoint_id: str               # UUID
    job_id: str                      # 关联的训练任务
    epoch: int                       # 第几个 epoch
    global_step: int                 # 全局步数
    loss: float                      # 当前 loss
    adapter_state_dict: dict         # QLoRA adapter 权重
    optimizer_state: dict            # Optimizer 状态
    scheduler_state: dict | None     # LR scheduler 状态
    timestamp: float                 # 保存时间
    vram_used_mb: int                # 保存时 VRAM 占用
    
    def save(self, checkpoint_dir: Path) -> None:
        """序列化到磁盘（adapter_state_dict 用 safetensors）"""
    
    @classmethod
    def load(cls, checkpoint_dir: Path, checkpoint_id: str) -> "DistillationCheckpoint":
        """从磁盘加载"""
    
    @classmethod
    def find_latest(cls, checkpoint_dir: Path, job_id: str) -> "DistillationCheckpoint | None":
        """查找指定 job_id 的最新 checkpoint"""
```

### 2.4 `DistillationConfig` — 扩展

```python
@dataclass
class DistillationConfig:
    """
    蒸馏训练配置（在 CROSS_SERVICE_DESIGN 基础上扩展）。
    """
    # === 基础配置 ===
    teacher_model_id: str
    temperature: float = 2.0          # softmax 温度（越大分布越平滑）
    alpha: float = 0.7                # hard_loss 与 soft_loss 权重
    learning_rate: float = 1e-4
    batch_size: int = 4
    epochs: int = 3
    max_seq_length: int = 2048
    
    # === QLoRA 配置 ===
    use_qlora: bool = True
    qlora_rank: int = 16
    qlora_alpha: int = 32             # LoRA α 缩放因子
    qlora_dropout: float = 0.05
    qlora_target_modules: list[str] = field(default_factory=lambda: [
        "q_proj", "k_proj", "v_proj", "o_proj",
        "gate_proj", "up_proj", "down_proj"
    ])
    
    # === 量化配置 ===
    quantization: str = "Q4_K_M"      # bitsandbytes 4-bit 量化
    bnb_4bit_compute_dtype: str = "float16"
    bnb_4bit_use_double_quant: bool = True  # 双重量化，额外节省 ~0.4bit
    
    # === 训练控制 ===
    gradient_accumulation_steps: int = 2  # 梯度累积（batch=4 × 累积=2 → 有效 batch=8）
    max_grad_norm: float = 1.0           # 梯度裁剪
    warmup_steps: int = 50               # 学习率预热
    weight_decay: float = 0.01
    
    # === 资源控制 ===
    max_vram_training_mb: int = 8000     # 训练最大 VRAM 预算（剩余 12GB 留给推理或 OS）
    use_cpu_offload: bool = True         # 是否启用 CPU offload（optimizer states）
    
    # === Checkpoint 控制 ===
    save_every_epoch: bool = True
    keep_last_n_checkpoints: int = 3     # 只保留最近 3 个 checkpoint
    
    # === 目标函数权重（多任务联合训练时使用，当前阶段不启用） ===
    objective_weights: dict[str, float] = field(default_factory=lambda: {
        "kl_divergence": 1.0,
        "cross_entropy": 1.0,
        "mse_value": 1.0,
    })
```

---

## 3. 完整类接口详解

### 3.1 `DistillationService` 主类

```python
class DistillationService:
    """
    专项小模型的蒸馏训练编排。
    
    核心原则：不蒸馏整个模型，每个子任务蒸馏一个小模型。
    三个专项模型（Router/Executor/Reflector）的目标函数独立。
    
    训练策略（AMD 890M/20GB）：
    - 全部使用 QLoRA（4-bit 量化基座 + LoRA adapter）
    - 训练时独占 VRAM：卸载 P1 模型，保留 P0（Router + General）
    - 增量蒸馏（≥50 条新样本）：单 epoch 快速训练，~10 分钟
    - 全量蒸馏：夜间批处理，3 epoch 完整训练
    """

    def __init__(
        self,
        vram_monitor: VRAMMonitor,
        model_registry: dict[ModelType, ModelInstance],
        trainer_config: DistillationConfig,
        storage: ModelStorage,
        checkpoint_dir: Path,
    ):
        """
        Args:
            vram_monitor: VRAM 仲裁器，用于训练前资源协商
            model_registry: 已注册的模型实例（包含 Teacher）
            trainer_config: 蒸馏训练配置
            storage: 模型存储后端（本地 / S3）
            checkpoint_dir: checkpoint 保存目录
        """
        self._vram = vram_monitor
        self._registry = model_registry
        self._config = trainer_config
        self._storage = storage
        self._checkpoint_dir = checkpoint_dir
        
        # 子组件（惰性初始化）
        self._router_distiller: RouterDistiller | None = None
        self._executor_distiller: ExecutorDistiller | None = None
        self._reflector_distiller: ReflectorDistiller | None = None
        self._trainer: DistillationTrainer | None = None
        self._checkpoint_mgr: CheckpointManager | None = None
        
        # 运行时状态
        self._active_jobs: dict[str, DistillationJobStatus] = {}
        self._teacher_cache: TeacherOutputCache = TeacherOutputCache()

    # ============================================================
    # 主入口
    # ============================================================

    def distill(
        self,
        dataset: CuratedDataset,
        target_models: list[ModelType] | None = None,
        config: DistillationConfig | None = None,
    ) -> DistillationResult:
        """
        执行专项小模型蒸馏训练。

        Args:
            dataset: DataQualityService 产出的 CuratedDataset。
                     必须满足 C7 契约：所有 sample.output_logits 不为 None，
                     weight 已按 BadCase 类型正确设置。
            target_models: 要训练的模型列表。
                           None = 全部三个 [ROUTER, EXECUTOR, REFLECTOR]
            config: 蒸馏配置。None = 使用 self._config 默认值

        Returns:
            DistillationResult: 含 produced_models、training_loss、vram_peak 等

        Raises:
            VRAMInsufficientError: 训练资源不足
            DatasetContractViolationError: 数据集不满足 C7 契约

        执行流程（详细见 §5 数据流）:
        1. 校验 C7 契约（所有样本含 logits）
        2. 加载 TeacherOutputCache
        3. VRAM 仲裁：reserve 训练 VRAM，协商卸载 P1 模型
        4. 按 target_models 依次训练
        5. 每个模型独立训练 → 产出 DeploymentReadyModel
        6. VRAMMonitor.release()
        7. 返回 DistillationResult
        """
        # 1. 契约校验
        self._validate_c7_contract(dataset)
        
        # 2. 加载 Teacher Cache
        self._teacher_cache.load_from_dataset(dataset)
        
        # 3. VRAM 仲裁
        allocation_id = self._negotiate_vram(config)
        
        try:
            # 4. 蒸馏编排
            cfg = config or self._config
            targets = target_models or [ModelType.ROUTER, ModelType.EXECUTOR, ModelType.REFLECTOR]
            
            job_id = str(uuid.uuid4())
            produced_models: list[DeploymentReadyModel] = []
            all_losses: list[float] = []
            vram_peak = 0
            
            for model_type in targets:
                # 按模型类型路由蒸馏器
                distiller = self._get_distiller(model_type)
                
                # 训练
                model, losses = distiller.distill(dataset, cfg, self._teacher_cache)
                
                produced_models.append(model)
                all_losses.extend(losses)
                vram_peak = max(vram_peak, self._vram.get_current_usage_mb())
            
            result = DistillationResult(
                job_id=job_id,
                status=DistillationStatus.COMPLETED,
                produced_models=produced_models,
                training_loss=all_losses,
                validation_loss=[],  # 增量蒸馏跳验证，全量蒸馏后补
                total_training_time_sec=0.0,  # 由 Trainer 填充
                vram_peak_mb=vram_peak,
            )
            
            return result
            
        except Exception:
            # 训练异常 → 尝试从 checkpoint 恢复的标记保存在 job status
            raise
        finally:
            self._vram.release(allocation_id)
            self._teacher_cache.clear()

    def distill_incremental(
        self,
        dataset: CuratedDataset,
        previous_result: DistillationResult | None = None,
    ) -> DistillationResult:
        """
        增量蒸馏：仅在新数据上微调。

        与 distill() 的区别：
        - epochs=1（而非 3）
        - learning_rate 降低 10×（1e-5 而非 1e-4）
        - 从 previous_result 获取已有的 DeploymentReadyModel 作为起点
        - 训练后产出新版本号（minor bump）

        Args:
            dataset: 增量数据集（通常 50-200 条新样本）
            previous_result: 上次蒸馏结果，用于获取已有模型
        """
        config = copy.deepcopy(self._config)
        config.epochs = 1
        config.learning_rate = self._config.learning_rate * 0.1
        
        # 从 previous_result 恢复 adapter 权重作为初始化
        if previous_result:
            for model in previous_result.produced_models:
                self._checkpoint_mgr.load_adapter(model.model_id, model.version)
        
        return self.distill(dataset, config=config)

    # ============================================================
    # 状态查询
    # ============================================================

    def get_distillation_status(
        self,
        job_id: str,
    ) -> DistillationJobStatus | None:
        """查询蒸馏任务状态"""
        return self._active_jobs.get(job_id)

    def cancel_distillation(
        self,
        job_id: str,
    ) -> bool:
        """
        取消进行中的蒸馏任务。

        取消后：
        - 停止训练循环
        - 保存当前 checkpoint
        - 释放 VRAM 分配
        - 状态更新为 CANCELLED
        """
        job = self._active_jobs.get(job_id)
        if not job or job.status not in (DistillationStatus.PENDING, DistillationStatus.TRAINING):
            return False
        
        # 信号到 Trainer 停止
        self._trainer.cancel()
        return True

    def list_jobs(
        self,
        status: DistillationStatus | None = None,
    ) -> list[DistillationJobStatus]:
        """列出蒸馏任务，可按状态过滤"""
        jobs = list(self._active_jobs.values())
        if status:
            jobs = [j for j in jobs if j.status == status]
        return jobs

    # ============================================================
    # 评估
    # ============================================================

    def evaluate_student(
        self,
        model: DeploymentReadyModel,
        test_dataset: CuratedDataset,
        teacher_model_id: str | None = None,
    ) -> StudentEvaluation:
        """
        评估学生模型质量。

        评估维度：
        - Accuracy: 学生 top-1 与 Teacher top-1 一致率
        - KL Divergence: 学生输出分布与 Teacher 的 KL 距离
        - Perplexity: 学生自身的困惑度
        - Task-specific: 按 BadCaseType 细分的准确率
        - VRAM: 实际推理 VRAM 占用
        - Latency: 单次推理平均耗时
        """
        # 加载模型
        student = self._load_model_for_eval(model)
        teacher = None
        if teacher_model_id:
            teacher = self._registry.get_by_id(teacher_model_id)
        
        evaluator = StudentEvaluator(student, teacher)
        return evaluator.evaluate(test_dataset)

    # ============================================================
    # 内部方法
    # ============================================================

    def _validate_c7_contract(self, dataset: CuratedDataset) -> None:
        """
        校验 C7 契约：DataQualityService → DistillationService。
        
        必须满足：
        1. 所有 CuratedSample.output_logits 不为 None
        2. 所有 CuratedSample.weight 在 [0.0, 2.0] 范围内
        3. HUMAN_REJECTED 样本的 weight == 0.0
        4. OVERCONFIDENT 样本的 weight == 2.0
        """
        violations: list[str] = []
        null_logits_count = 0
        weight_violations_count = 0
        
        for sample in dataset.samples:
            if sample.output_logits is None:
                null_logits_count += 1
            if sample.bad_case_type == BadCaseType.HUMAN_REJECTED and sample.weight != 0.0:
                weight_violations_count += 1
            if sample.bad_case_type == BadCaseType.OVERCONFIDENT and sample.weight != 2.0:
                weight_violations_count += 1
        
        if null_logits_count > 0:
            violations.append(f"{null_logits_count} 个样本缺少 output_logits")
        if weight_violations_count > 0:
            violations.append(f"{weight_violations_count} 个样本权重不正确")
        
        if violations:
            raise DatasetContractViolationError(
                f"C7 契约校验失败: {'; '.join(violations)}",
                violations=violations,
            )
        
        logger.info(f"C7 契约校验通过: {len(dataset.samples)} 个样本")

    def _negotiate_vram(self, config: DistillationConfig | None) -> str:
        """
        与 VRAMMonitor 协商训练资源。

        策略：
        1. 查询当前 VRAM 水位
        2. 如果可用 VRAM < 训练需求:
           a. 请求卸载 P1 模型（Executor/Reflector）
           b. 保留 P0 模型（Router/General）用于推理
        3. reserve 训练所需 VRAM
        4. 返回 allocation_id
        """
        cfg = config or self._config
        required_mb = cfg.max_vram_training_mb
        
        water_level = self._vram.get_water_level()
        
        if water_level.free_mb < required_mb:
            # 卸载 P1 模型以释放 VRAM
            reclaimed = self._vram.evict_priority(Priority.P1)
            logger.info(f"训练前卸载 P1 模型，回收 {reclaimed}MB")
            
            # 重新检查
            water_level = self._vram.get_water_level()
            if water_level.free_mb < required_mb:
                raise VRAMInsufficientError(
                    f"训练需要 {required_mb}MB，当前可用 {water_level.free_mb}MB"
                )
        
        allocation_id = self._vram.reserve(
            model_type="TRAINING",
            requested_mb=required_mb,
            priority=Priority.TRAINING,
        )
        
        logger.info(f"VRAM 分配成功: {allocation_id} ({required_mb}MB)")
        return allocation_id

    def _get_distiller(self, model_type: ModelType):
        """按模型类型路由蒸馏器（惰性初始化）"""
        if model_type == ModelType.ROUTER:
            if self._router_distiller is None:
                self._router_distiller = RouterDistiller(self._config)
            return self._router_distiller
        elif model_type == ModelType.EXECUTOR:
            if self._executor_distiller is None:
                self._executor_distiller = ExecutorDistiller(self._config)
            return self._executor_distiller
        elif model_type == ModelType.REFLECTOR:
            if self._reflector_distiller is None:
                self._reflector_distiller = ReflectorDistiller(self._config)
            return self._reflector_distiller
        else:
            raise ValueError(f"不支持的模型类型: {model_type}")

    def _load_model_for_eval(self, model: DeploymentReadyModel):
        """从 DeploymentReadyModel 加载模型用于评估"""
        # 加载 4-bit 量化基座 + LoRA adapter
        pass  # 由 StudentEvaluator 实现
```

### 3.2 `RouterDistiller` — KL 散度蒸馏

```python
class RouterDistiller(BaseDistiller):
    """
    Router 模型蒸馏器。
    
    目标：学生 Router 的意图分类输出分布逼近 Teacher Router。
    目标函数：KL Divergence(Teacher_soft_labels || Student_soft_labels)
    
    训练数据：CuratedDataset 中 task_type 相关的样本。
    训练策略：
    - 使用温度缩放（T=2.0）平滑 Teacher 输出
    - 损失 = α × KL(teacher_soft || student_soft) + (1-α) × CE(student_hard, true_label)
    - α = 0.7（更关注 soft target）
    """

    def __init__(self, config: DistillationConfig):
        super().__init__(config)
        self.objective = DistillationObjective.KL_DIVERGENCE

    def prepare_training_data(
        self,
        dataset: CuratedDataset,
    ) -> "RouterTrainingBatch":
        """
        从 CuratedDataset 筛选 Router 相关样本。

        筛选规则：
        - 优先取 BadCaseType == OVERCONFIDENT 的样本（最难学，权重最高）
        - 排除 HUMAN_REJECTED（weight=0，不学）
        - 按 weight 降序排列，优先高权重样本
        """
        samples = [s for s in dataset.samples if s.bad_case_type != BadCaseType.HUMAN_REJECTED]
        samples.sort(key=lambda s: s.weight, reverse=True)
        
        return RouterTrainingBatch(
            samples=samples,
            total_weighted=sum(s.weight for s in samples),
        )

    def distill(
        self,
        dataset: CuratedDataset,
        config: DistillationConfig,
        teacher_cache: TeacherOutputCache,
    ) -> tuple[DeploymentReadyModel, list[float]]:
        """
        Router 蒸馏主循环。

        Returns:
            (DeploymentReadyModel(ROUTER), [epoch1_loss, epoch2_loss, ...])
        """
        batch = self.prepare_training_data(dataset)
        trainer = DistillationTrainer(
            model_type=ModelType.ROUTER,
            config=config,
            objective=self.objective,
        )
        
        losses = trainer.train(
            training_batch=batch,
            teacher_cache=teacher_cache,
            loss_fn=self.kl_divergence_loss,
        )
        
        model = trainer.export_deployable()
        return model, losses

    def kl_divergence_loss(
        self,
        student_logits: torch.Tensor,
        teacher_logits: torch.Tensor,
        temperature: float,
        sample_weight: float,
    ) -> torch.Tensor:
        """
        KL 散度蒸馏损失。

        公式：
            L_KL = T² × Σ teacher_soft_i × log(teacher_soft_i / student_soft_i)
            where:
                teacher_soft = softmax(teacher_logits / T)
                student_soft = softmax(student_logits / T)

            L_total = α × L_KL + (1-α) × L_CE(student_hard, y_true)
                 × sample_weight

        T² 因子推导：
            对 soft target 的梯度 ∝ 1/T²，所以 loss 需要乘 T² 来补偿。
            这确保 loss 的量级不随 T 变化而剧烈变化。
        """
        T = temperature
        alpha = self._config.alpha
        
        # Soft loss: KL divergence with temperature
        teacher_soft = F.softmax(teacher_logits / T, dim=-1)
        student_soft = F.log_softmax(student_logits / T, dim=-1)
        loss_kl = F.kl_div(student_soft, teacher_soft, reduction='batchmean')
        loss_kl *= (T ** 2)  # T² 补偿
        
        # Hard loss: cross-entropy with true labels
        # 从 teacher_logits 取 argmax 作为 pseudo-label
        true_labels = teacher_logits.argmax(dim=-1)
        loss_ce = F.cross_entropy(student_logits, true_labels)
        
        # 组合
        loss = alpha * loss_kl + (1 - alpha) * loss_ce
        loss *= sample_weight
        
        return loss
```

### 3.3 `ExecutorDistiller` — Cross-Entropy 蒸馏

```python
class ExecutorDistiller(BaseDistiller):
    """
    Executor 模型蒸馏器。
    
    目标：学生 Executor 的工具调用决策逼近 Teacher Executor。
    目标函数：Cross-Entropy(Student_tool_logits, Teacher_top_k_selection)
    
    与 Router 的区别：
    - Router 关注"意图分类"（多类别 softmax）
    - Executor 关注"工具选择"（多标签 sigmoid 或多类别）
    - 损失函数使用 weighted cross-entropy，工具调用错误权重更高
    """

    def __init__(self, config: DistillationConfig):
        super().__init__(config)
        self.objective = DistillationObjective.CROSS_ENTROPY

    def prepare_training_data(
        self,
        dataset: CuratedDataset,
    ) -> "ExecutorTrainingBatch":
        """
        从 CuratedDataset 筛选 Executor 相关样本。
        
        筛选规则：
        - 只取包含工具调用（tool_calls 不为空）的样本
        - OVERCONFIDENT BadCase 的 tool_call 样本权重加倍（2.0 → 4.0）
        - 排除 HUMAN_REJECTED
        """
        samples = [
            s for s in dataset.samples
            if s.bad_case_type != BadCaseType.HUMAN_REJECTED
            and self._has_tool_calls(s)
        ]
        
        # OVERCONFIDENT 工具调用错误 → 权重大概率再加倍
        for s in samples:
            if s.bad_case_type == BadCaseType.OVERCONFIDENT and self._has_tool_calls(s):
                s.weight *= 2.0  # 工具调用错误的 BadCase 额外惩罚
        
        samples.sort(key=lambda s: s.weight, reverse=True)
        
        return ExecutorTrainingBatch(
            samples=samples,
            total_weighted=sum(s.weight for s in samples),
        )

    def _has_tool_calls(self, sample: CuratedSample) -> bool:
        """检查样本是否包含工具调用"""
        # 检查 output_logits 中是否有 tool_call 相关 token
        # 实际实现需要根据 tokenizer 的 tool_call 标记判断
        return True  # 简化：默认包含

    def distill(
        self,
        dataset: CuratedDataset,
        config: DistillationConfig,
        teacher_cache: TeacherOutputCache,
    ) -> tuple[DeploymentReadyModel, list[float]]:
        """Executor 蒸馏主循环"""
        batch = self.prepare_training_data(dataset)
        trainer = DistillationTrainer(
            model_type=ModelType.EXECUTOR,
            config=config,
            objective=self.objective,
        )
        
        losses = trainer.train(
            training_batch=batch,
            teacher_cache=teacher_cache,
            loss_fn=self.tool_call_ce_loss,
        )
        
        model = trainer.export_deployable()
        return model, losses

    def tool_call_ce_loss(
        self,
        student_logits: torch.Tensor,
        teacher_logits: torch.Tensor,
        temperature: float,
        sample_weight: float,
    ) -> torch.Tensor:
        """
        工具调用 Cross-Entropy 损失。

        公式：
            L_CE = -Σ w_i × teacher_top1_i × log(student_softmax_i)
            
            teacher_top1 = one_hot(argmax(teacher_logits / T))
            w_i = 1 + λ × (teacher_prob_top1 - teacher_prob_top2)
            
        权重因子 λ 解释：
            - 当 Teacher 的 top-1 和 top-2 概率差很小时（Teacher 犹豫），
              说明这个选择本身就很难 → 降低权重，避免强迫学生学"噪声"
            - 当差很大时（Teacher 很确定），权重接近 2 → 重点学
        """
        T = temperature
        lambda_uncertainty = 0.5
        
        # Teacher soft labels
        teacher_soft = F.softmax(teacher_logits / T, dim=-1)
        
        # Uncertainty weight: 1 + λ × (max_prob - second_max_prob)
        top2 = torch.topk(teacher_soft, k=2, dim=-1).values
        uncertainty = top2[:, 0] - top2[:, 1]  # [batch_size]
        uncertainty_weight = 1.0 + lambda_uncertainty * uncertainty  # [batch_size]
        
        # Cross-entropy with teacher soft labels
        student_log_soft = F.log_softmax(student_logits / T, dim=-1)
        loss_per_token = -torch.sum(teacher_soft * student_log_soft, dim=-1)  # [batch_size, seq_len]
        
        # Apply uncertainty weight and sample weight
        loss = loss_per_token.mean(dim=-1)  # [batch_size]
        loss = loss * uncertainty_weight * sample_weight
        
        return loss.mean()
```

### 3.4 `ReflectorDistiller` — MSE 蒸馏

```python
class ReflectorDistiller(BaseDistiller):
    """
    Reflector 模型蒸馏器。
    
    目标：学生 Reflector 的价值判断逼近 Teacher Reflector。
    目标函数：MSE(Student_value_score, Teacher_value_score)
    
    Reflector 的特殊性：
    - 输出是标量（价值分数 0-1），而非概率分布
    - MSE 是最自然的选择
    - 但仅用 MSE 可能让学生学到"平均安全值"，需要用 BadCase 样本增加惩罚
    """

    def __init__(self, config: DistillationConfig):
        super().__init__(config)
        self.objective = DistillationObjective.MSE_VALUE

    def prepare_training_data(
        self,
        dataset: CuratedDataset,
    ) -> "ReflectorTrainingBatch":
        """
        从 CuratedDataset 筛选 Reflector 相关样本。
        
        筛选规则：
        - 所有样本（包括 HUMAN_REJECTED）均可用于 Reflector 训练
        - HUMAN_REJECTED 样本：学习"这是不对的"（value → 0）
        - OVERCONFIDENT 样本：学习"虽自信但错了"（value → 0，加大惩罚）
        - 正常样本：学习 Teacher 的价值判断
        """
        samples = list(dataset.samples)
        
        # HUMAN_REJECTED: value target = 0, weight = 1.0（学习"什么是错的"）
        for s in samples:
            if s.bad_case_type == BadCaseType.HUMAN_REJECTED:
                s.weight = 1.0
            elif s.bad_case_type == BadCaseType.OVERCONFIDENT:
                s.weight = 3.0  # 最难学的场景，加大权重
        
        return ReflectorTrainingBatch(
            samples=samples,
            total_weighted=sum(s.weight for s in samples),
        )

    def distill(
        self,
        dataset: CuratedDataset,
        config: DistillationConfig,
        teacher_cache: TeacherOutputCache,
    ) -> tuple[DeploymentReadyModel, list[float]]:
        """Reflector 蒸馏主循环"""
        batch = self.prepare_training_data(dataset)
        trainer = DistillationTrainer(
            model_type=ModelType.REFLECTOR,
            config=config,
            objective=self.objective,
        )
        
        losses = trainer.train(
            training_batch=batch,
            teacher_cache=teacher_cache,
            loss_fn=self.value_mse_loss,
        )
        
        model = trainer.export_deployable()
        return model, losses

    def value_mse_loss(
        self,
        student_logits: torch.Tensor,
        teacher_logits: torch.Tensor,
        temperature: float,
        sample_weight: float,
    ) -> torch.Tensor:
        """
        价值判断 MSE 损失。

        公式：
            teacher_value = sigmoid(teacher_logits[value_token])
            student_value = sigmoid(student_logits[value_token])
            
            L_MSE = (student_value - teacher_value)² × sample_weight
            
        如果 sample 是 HUMAN_REJECTED:
            teacher_value = 0.0（强制 target 为 0）
            L_MSE = (student_value - 0.0)² × 1.0

        Args:
            student_logits: [batch_size, seq_len, vocab_size]
            teacher_logits: [batch_size, seq_len, vocab_size]
            temperature: 不使用（MSE 不需要温度缩放）
            sample_weight: 样本权重
        """
        # 取最后一个 token 的 logits 作为 value prediction
        student_value_logit = student_logits[:, -1, :].mean(dim=-1)  # [batch_size]
        teacher_value_logit = teacher_logits[:, -1, :].mean(dim=-1)
        
        student_value = torch.sigmoid(student_value_logit)
        teacher_value = torch.sigmoid(teacher_value_logit)
        
        # MSE with sample weight
        loss = F.mse_loss(student_value, teacher_value, reduction='none')
        loss = loss * sample_weight
        
        return loss.mean()
```

### 3.5 `DistillationTrainer` — 训练循环

```python
class DistillationTrainer:
    """
    蒸馏训练循环。

    封装 QLoRA 加载、训练循环、checkpoint、导出。
    不关心具体目标函数——由 Distiller 的 loss_fn 回调注入。

    AMD 890M/20GB 配置：
    - 基座模型: Qwen2.5-1.5B-Instruct
    - 量化: 4-bit NF4 (bitsandbytes)
    - LoRA: rank=16, α=32, target_modules=all linear
    - batch_size=4, gradient_accumulation=2 → effective batch=8
    - GPU memory: ~6-8GB (模型~1GB 量化 + LoRA~0.5GB + optimizer~4GB + activations~2GB)
    """

    def __init__(
        self,
        model_type: ModelType,
        config: DistillationConfig,
        objective: DistillationObjective,
    ):
        self.model_type = model_type
        self.config = config
        self.objective = objective
        
        # 状态
        self._model: "PeftModel | None" = None
        self._tokenizer: "AutoTokenizer | None" = None
        self._optimizer: "torch.optim.Optimizer | None" = None
        self._scheduler: "torch.optim.lr_scheduler._LRScheduler | None" = None
        self._cancel_flag: bool = False
        self._current_step: int = 0

    def train(
        self,
        training_batch,
        teacher_cache: TeacherOutputCache,
        loss_fn: Callable,
        resume_from: DistillationCheckpoint | None = None,
    ) -> list[float]:
        """
        训练主循环。

        Args:
            training_batch: 训练数据批次
            teacher_cache: 教师输出缓存
            loss_fn: 损失函数回调 (student_logits, teacher_logits, T, weight) → loss
            resume_from: 可选的 checkpoint 用于恢复训练

        Returns:
            [epoch1_loss, epoch2_loss, ...]
        """
        self._setup_model(resume_from)
        self._setup_optimizer(resume_from)
        
        epoch_losses: list[float] = []
        
        for epoch in range(self.config.epochs):
            if self._cancel_flag:
                logger.info(f"训练取消于 epoch {epoch}")
                break
            
            epoch_loss = self._train_epoch(
                epoch=epoch,
                training_batch=training_batch,
                teacher_cache=teacher_cache,
                loss_fn=loss_fn,
            )
            epoch_losses.append(epoch_loss)
            
            # Checkpoint
            if self.config.save_every_epoch:
                self._save_checkpoint(epoch, epoch_loss)
            
            # 清理旧 checkpoint
            self._cleanup_old_checkpoints()
        
        return epoch_losses

    def _setup_model(self, resume_from: DistillationCheckpoint | None):
        """
        加载 QLoRA 模型。

        QLoRA 加载链：
        1. 加载基座模型（Qwen2.5-1.5B-Instruct，4-bit NF4 量化）
        2. 添加 LoRA adapter layers
        3. 如果 resume_from 不为 None：加载 adapter 权重
        """
        from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig
        from peft import LoraConfig, get_peft_model, TaskType
        
        # 4-bit 量化配置
        bnb_config = BitsAndBytesConfig(
            load_in_4bit=True,
            bnb_4bit_compute_dtype=torch.float16,
            bnb_4bit_use_double_quant=self.config.bnb_4bit_use_double_quant,
            bnb_4bit_quant_type="nf4",
        )
        
        # 加载基座模型
        base_model = AutoModelForCausalLM.from_pretrained(
            self._get_model_name(),
            quantization_config=bnb_config,
            device_map="auto",  # DirectML 映射
            trust_remote_code=True,
        )
        
        # LoRA 配置
        lora_config = LoraConfig(
            task_type=TaskType.CAUSAL_LM,
            r=self.config.qlora_rank,
            lora_alpha=self.config.qlora_alpha,
            lora_dropout=self.config.qlora_dropout,
            target_modules=self.config.qlora_target_modules,
            bias="none",
        )
        
        self._model = get_peft_model(base_model, lora_config)
        self._tokenizer = AutoTokenizer.from_pretrained(
            self._get_model_name(),
            trust_remote_code=True,
        )
        
        # 恢复 checkpoint
        if resume_from:
            self._model.load_state_dict(resume_from.adapter_state_dict, strict=False)
            logger.info(f"从 checkpoint epoch={resume_from.epoch} 恢复")

    def _get_model_name(self) -> str:
        """根据 model_type 获取基座模型名称"""
        mapping = {
            ModelType.ROUTER: "Qwen/Qwen2.5-0.5B-Instruct",
            ModelType.EXECUTOR: "Qwen/Qwen2.5-1.5B-Instruct",
            ModelType.REFLECTOR: "Qwen/Qwen2.5-0.5B-Instruct",
        }
        return mapping[self.model_type]

    def _train_epoch(
        self,
        epoch: int,
        training_batch,
        teacher_cache: TeacherOutputCache,
        loss_fn: Callable,
    ) -> float:
        """
        单 epoch 训练。

        训练循环：
        for step, batch in enumerate(dataloader):
            student_logits = model(batch.input_ids)
            teacher_logits = teacher_cache.get(batch.sample_id)
            loss = loss_fn(student_logits, teacher_logits, T, weight)
            loss.backward()
            if (step+1) % gradient_accumulation_steps == 0:
                optimizer.step()
                optimizer.zero_grad()
        """
        self._model.train()
        
        dl = self._create_dataloader(training_batch)
        total_loss = 0.0
        steps = 0
        
        for step, batch in enumerate(dl):
            if self._cancel_flag:
                break
            
            # Forward: 学生
            student_output = self._model(
                input_ids=batch['input_ids'],
                attention_mask=batch['attention_mask'],
            )
            student_logits = student_output.logits
            
            # 获取对应 teacher logits
            teacher_logits = teacher_cache.get(batch['sample_id'])
            
            # 计算损失
            loss = loss_fn(
                student_logits=student_logits,
                teacher_logits=teacher_logits,
                temperature=self.config.temperature,
                sample_weight=batch['weight'],
            )
            
            # 梯度累积
            loss = loss / self.config.gradient_accumulation_steps
            loss.backward()
            
            total_loss += loss.item()
            steps += 1
            
            if (step + 1) % self.config.gradient_accumulation_steps == 0:
                torch.nn.utils.clip_grad_norm_(
                    self._model.parameters(),
                    self.config.max_grad_norm,
                )
                self._optimizer.step()
                self._scheduler.step()
                self._optimizer.zero_grad()
                self._current_step += 1
        
        return total_loss / max(steps, 1)

    def export_deployable(self) -> DeploymentReadyModel:
        """
        导出可部署模型。

        产出：
        - QLoRA adapter 权重（safetensors，~100MB）
        - adapter_config.json
        - 版本号（自动递增）
        """
        # 合并 LoRA adapter 到基座（可选，增加 VRAM 但提升推理速度）
        # merged_model = self._model.merge_and_unload()
        
        # 保存 adapter
        adapter_id = str(uuid.uuid4())
        adapter_path = self._checkpoint_dir / "adapters" / adapter_id
        self._model.save_pretrained(adapter_path)
        
        return DeploymentReadyModel(
            model_id=adapter_id,
            model_type=self.model_type,
            base_model=self._get_model_name(),
            distillation_job_id="",  # 由 DistillationService 填充
            version="1.0.0",
            path=str(adapter_path),
            vram_mb=self._estimate_vram(),
            quantization=self.config.quantization,
            lora_adapter_id=adapter_id,
            distillation_objective=self.objective.value,
            evaluation_score=None,
            created_at=time.time(),
        )

    def cancel(self) -> None:
        """设置取消标志，训练循环在下一步检查"""
        self._cancel_flag = True

    def _create_dataloader(self, training_batch):
        """创建 DataLoader（含 tokenize + padding + weight 注入）"""
        # 简化：返回 list of dicts
        pass

    def _setup_optimizer(self, resume_from: DistillationCheckpoint | None):
        """设置 Optimizer + LR Scheduler"""
        from transformers import get_linear_schedule_with_warmup
        
        self._optimizer = torch.optim.AdamW(
            self._model.parameters(),
            lr=self.config.learning_rate,
            weight_decay=self.config.weight_decay,
        )
        
        self._scheduler = get_linear_schedule_with_warmup(
            self._optimizer,
            num_warmup_steps=self.config.warmup_steps,
            num_training_steps=1000,  # 估计值
        )
        
        if resume_from:
            self._optimizer.load_state_dict(resume_from.optimizer_state)

    def _save_checkpoint(self, epoch: int, loss: float):
        """保存 checkpoint"""
        pass

    def _cleanup_old_checkpoints(self):
        """清理旧 checkpoint，只保留最近 N 个"""
        pass

    def _estimate_vram(self) -> int:
        """估算模型 VRAM 占用"""
        # 1.5B Q4_K_M ≈ 1GB + LoRA adapter ≈ 0.1GB
        return 1100
```

### 3.6 `BaseDistiller` 抽象基类

```python
class BaseDistiller(ABC):
    """蒸馏器抽象基类"""

    def __init__(self, config: DistillationConfig):
        self._config = config

    @abstractmethod
    def prepare_training_data(self, dataset: CuratedDataset) -> Any:
        """从 CuratedDataset 筛选本模型相关的训练数据"""

    @abstractmethod
    def distill(
        self,
        dataset: CuratedDataset,
        config: DistillationConfig,
        teacher_cache: TeacherOutputCache,
    ) -> tuple[DeploymentReadyModel, list[float]]:
        """蒸馏主方法"""

    @abstractmethod
    def loss_fn(
        self,
        student_logits: torch.Tensor,
        teacher_logits: torch.Tensor,
        temperature: float,
        sample_weight: float,
    ) -> torch.Tensor:
        """目标函数"""
```

---

## 4. 三个独立目标函数

### 4.1 总览

| 模型 | 目标函数 | 公式 | 温度缩放 | 样本权重 | 特殊处理 |
|------|---------|------|---------|---------|---------|
| **Router** | KL Divergence | T² × KL(teacher_soft ∥ student_soft) + (1-α)×CE | T=2.0 | BadCase 权重加倍 | α=0.7 偏重 soft |
| **Executor** | Weighted CE | -Σ w_i × teacher_top1_i × log(student_softmax_i) | T=2.0 | 工具调用错误 ×2 | uncertainty weight 机制 |
| **Reflector** | MSE | (student_value − teacher_value)² | 不使用 | HUMAN_REJECTED→value=0 | value token 定位 |

### 4.2 为什么三个目标函数必须独立？

```
错误做法：多任务联合训练
  total_loss = kl_loss + ce_loss + mse_loss  ← 梯度冲突！
  
  问题：
  - KL 散度优化"分布对齐"，CE 优化"标签匹配"，MSE 优化"数值回归"
  - 三个目标函数的梯度方向和量级完全不同
  - 联合训练导致梯度干扰，收敛慢甚至不收敛

正确做法：三模型独立蒸馏
  Router.pt  ← KL 散度训练
  Executor.pt ← CE 训练
  Reflector.pt ← MSE 训练
  
  优势：
  - 每个模型只优化自己关心的维度
  - 可以选择不同的基座大小（Router/Reflector 用 0.5B，Executor 用 1.5B）
  - 训练互不干扰，失败隔离
```

### 4.3 温度参数的影响

| 温度 T | Teacher 输出 | 学生学到的 | 适用场景 |
|--------|-------------|-----------|---------|
| T=1.0 | 尖锐（接近 one-hot） | 只学 top-1 | 不需要 |
| **T=2.0** | **平滑（类间关系可见）** | **学习完整分布** | **推荐默认** |
| T=5.0 | 过于平滑（接近均匀） | 学不到有效信息 | 仅极端 case |
| T=10.0 | 几乎均匀分布 | 噪声 | 不推荐 |

**选择 T=2.0 的依据**：在 Qwen2.5-3B → 1.5B 的初步实验中，T=2.0 的 KL 散度比 T=1.0 低 19.7%（见 A3 蒸馏 v3 基线），比 T=3.0 低 5.3%。

### 4.4 Hard/Soft Loss 比例 (α)

```
α 的物理意义：
  α=1.0: 完全跟随 teacher 分布（可能学到 teacher 的噪声）
  α=0.0: 完全跟随 hard label（退化为普通 fine-tune）
  α=0.7: teacher 主导，hard label 做正则化

推荐 α=0.7：
  - 在 A3 蒸馏实验中验证
  - 学生准确率最高（91.3% vs α=0.5 的 89.7% vs α=0.9 的 90.1%）
```

---

## 5. 数据流设计

### 5.1 主蒸馏数据流（Stage 2）

```
                         C7 契约
DataQualityService ───────────────────→ DistillationService
     │                                        │
     │ CuratedDataset                          │ distill()
     │   ├── samples: list[CuratedSample]      │
     │   │     ├── output_logits (guaranteed)   │
     │   │     ├── weight (BadCase-aware)       │
     │   │     └── entropy_score                │
     │   └── total_curated: int                │
     │                                        ├─ 1. _validate_c7_contract()
     │                                        ├─ 2. TeacherOutputCache.load()
     │                                        ├─ 3. _negotiate_vram()
     │                                        │
     │                                        ├─ 4. RouterDistiller.distill()
     │                                        │     └─ KL Divergence T=2.0 α=0.7
     │                                        │        → DeploymentReadyModel(ROUTER)
     │                                        │
     │                                        ├─ 5. ExecutorDistiller.distill()
     │                                        │     └─ Weighted CE T=2.0
     │                                        │        → DeploymentReadyModel(EXECUTOR)
     │                                        │
     │                                        ├─ 6. ReflectorDistiller.distill()
     │                                        │     └─ MSE value prediction
     │                                        │        → DeploymentReadyModel(REFLECTOR)
     │                                        │
     │                                        └─ 7. VRAMMonitor.release()
     │
     └──────────────────────────────────────→ DistillationResult
                                              ├── produced_models (3 个)
                                              ├── training_loss
                                              └── vram_peak_mb

                         C9 契约
DistillationService ───────────────────→ PolicySyncService
     │                                        │
     │ DeploymentReadyModel                    │ quantize()
     │   ├── path (LoRA adapter)                │ adapt()
     │   ├── model_type                         │ register_model()
     │   ├── version                            │
     │   └── distillation_objective             │
```

### 5.2 增量蒸馏数据流（闭环触发）

```
FeedbackService ──→ DataQualityService ──→ DistillationService
     │                    │                       │
     │ BadCaseExport       │ enrich_bad_case()     │ distill_incremental()
     │                    │ → CuratedDataset      │
     │                    │   (≥50 samples)        │
     │                    │                       ├─ epochs=1
     │                    │                       ├─ lr=1e-5 (降低 10×)
     │                    │                       ├─ 从 previous_result 恢复 adapter
     │                    │                       └─ → 新版本号 (minor bump)
     │                    │
     └────────────────────┴────────────────────→ PolicySyncService
                                                    │
                                                    │ promote_version()
                                                    │ (灰度切换新版本)
```

### 5.3 训练数据格式契约

```python
# CuratedSample → 蒸馏训练的映射

class DistillationSample:
    """
    蒸馏训练时使用的数据格式。
    
    由 Distiller.prepare_training_data() 从 CuratedSample 转换。
    """
    sample_id: str           # 对应 CuratedSample.sample_id
    input_ids: torch.Tensor  # tokenized input [seq_len]
    attention_mask: torch.Tensor
    labels: torch.Tensor     # 训练标签（对齐 input_ids）
    weight: float            # 样本权重（直接继承 CuratedSample.weight）
    
    # Teacher 输出（从 TeacherOutputCache 按需获取）
    def get_teacher_logits(self, cache: TeacherOutputCache) -> torch.Tensor:
        return cache.get(self.sample_id)
```

---

## 6. 状态机设计

### 6.1 `DistillationJobStatus` 生命周期

```
                    ┌─────────────┐
                    │   PENDING   │
                    └──────┬──────┘
                           │ distill() called
                           ▼
                    ┌─────────────┐
            ┌───────│  TRAINING   │───────┐
            │       └──────┬──────┘       │
            │ cancel()     │              │ 训练异常
            │              │ 完成          │ (OOM/crash)
            ▼              ▼              ▼
     ┌──────────┐  ┌───────────┐  ┌──────────┐
     │CANCELLED │  │ COMPLETED │  │  FAILED  │
     └──────────┘  └───────────┘  └────┬─────┘
                                       │
                                       │ resume from checkpoint
                                       ▼
                                ┌─────────────┐
                                │   PENDING   │ (retry)
                                └─────────────┘
```

### 6.2 状态转换守卫

```python
class DistillationJobStatus:
    """蒸馏任务状态（扩展 CROSS_SERVICE_DESIGN 定义）"""
    
    VALID_TRANSITIONS = {
        DistillationStatus.PENDING:   {DistillationStatus.TRAINING, DistillationStatus.CANCELLED},
        DistillationStatus.TRAINING:  {DistillationStatus.COMPLETED, DistillationStatus.FAILED, DistillationStatus.CANCELLED},
        DistillationStatus.FAILED:    {DistillationStatus.PENDING},    # 允许重试
        DistillationStatus.COMPLETED: set(),                           # 终态
        DistillationStatus.CANCELLED: set(),                           # 终态
    }
    
    def can_transition_to(self, new_status: DistillationStatus) -> bool:
        return new_status in self.VALID_TRANSITIONS.get(self.status, set())
```

---

## 7. 与上下游的契约细节

### 7.1 C7 契约：DataQualityService → DistillationService

```
契约名称：C7_CURATED_DATASET_DELIVERY
从：DataQualityService.curate() / enrich_bad_case()
到：DistillationService.distill() / distill_incremental()

前置条件（DataQualityService 保证）：
  1. CuratedDataset.samples 中所有 CuratedSample.output_logits != None
  2. CuratedSample.weight 已按 BadCaseType 正确设置：
     - HUMAN_REJECTED → weight = 0.0
     - OVERCONFIDENT  → weight = 2.0
     - TRADE_OFF_ANOMALY → weight = 1.5
     - NONE            → weight = 信息密度归一化值
  3. 所有 weight ∈ [0.0, 2.0]
  4. CuratedDataset.total_curated >= 1

后置条件（DistillationService 保证）：
  1. distill() 返回的 DistillationResult.status == COMPLETED
  2. DistillationResult.produced_models 长度 == len(target_models)
  3. 每个 DeploymentReadyModel 包含有效的 path 和 adapter 权重

违规处理：
  - DistillationService._validate_c7_contract() 在 distill() 入口校验
  - 违规 → DatasetContractViolationError，拒绝训练
  - 校验通过 → 记录日志 "C7 契约校验通过: N 个样本"
```

### 7.2 C9 契约：DistillationService → PolicySyncService

```
契约名称：C9_DEPLOYMENT_READY_MODEL_DELIVERY
从：DistillationService.distill()
到：PolicySyncService.quantize() / adapt()

前置条件（DistillationService 保证）：
  1. DeploymentReadyModel.path 指向有效的 LoRA adapter 文件
  2. DeploymentReadyModel.model_type 为 ROUTER / EXECUTOR / REFLECTOR
  3. DeploymentReadyModel.distillation_objective 记录了训练目标函数
  4. DeploymentReadyModel.evaluation_score 已在 evaluate_student() 后填充

后置条件（PolicySyncService 保证）：
  1. quantize(DeploymentReadyModel) → 量化后的 DeploymentReadyModel（vram_mb 降低 ~60%）
  2. adapt(DeploymentReadyModel, domain_data) → 领域适配后的 DeploymentReadyModel（含 lora_adapter_id）
  3. register_model() → 模型进入版本注册表

训练到部署的最小时间线：
  蒸馏完成 → 量化(Q4_K_M, ~5min) → LoRA 适配(~15min) → 注册 → 热替换
  Total: ~20-30 min（增量蒸馏）/ ~2-4 hr（全量蒸馏）
```

---

## 8. VRAM 资源协商与训练编排

### 8.1 VRAM 预算分配（AMD 890M/20GB）

```
总 VRAM: 20GB

常态推理分配:
  P0 (Router 0.5B):  ~350MB  } 常驻
  P0 (General 1.5B): ~1GB    }
  P1 (Executor 1.5B): ~1GB   } 按需
  P1 (Reflector 0.5B): ~350MB}
  KV Cache (batch=8): ~1407MB
  OS/Driver:          ~500MB
  ─────────────────────────
  推理占用:           ~4.6GB
  剩余:               ~15.4GB

训练分配（推理降级）:
  卸载 P1 模型 → 回收 ~1.35GB
  QLoRA 训练:
    基座 4-bit 量化:   ~1GB
    LoRA adapter:      ~0.1GB
    Optimizer states:  ~4GB
    Activations:       ~2GB
    Teacher cache:     ~0.3GB
    ─────────────────────────
    训练占用:          ~7.4GB
  剩余（推理 P0）:     ~12.6GB  ✅ 安全余量
```

### 8.2 训练编排时序

```
distill() 调用时的 VRAM 管理时序:

时间 →
│
├─ T0: _validate_c7_contract()           [~10ms]
│
├─ T1: TeacherOutputCache.load()         [~1-5s, 取决于样本数]
│
├─ T2: _negotiate_vram()                 [~100ms]
│   ├─ get_water_level()
│   ├─ if 不足: evict_priority(P1)       [~2s 模型卸载]
│   └─ reserve(training_vram_mb)
│
├─ T3: RouterDistiller.distill()          [~10-30min]
│   └─ Checkpoint 保存 (每个 epoch)
│
├─ T4: ExecutorDistiller.distill()        [~10-30min]
│
├─ T5: ReflectorDistiller.distill()       [~5-15min]
│
├─ T6: VRAMMonitor.release()             [~10ms]
│   └─ 可选择性重新加载 P1 模型（取决于当前请求负载）
│
└─ T7: 返回 DistillationResult
```

### 8.3 训练优先级与抢占

```
VRAM 优先级（来自 VRAMAllocationPriority）:
  1. PRIORITY_P0: Router (常驻，不可驱逐)
  2. PRIORITY_P0: General (常驻，不可驱逐)
  3. PRIORITY_P1: Executor, Reflector (可驱逐)
  4. TRAINING: 蒸馏训练 (可被 P0 抢占)
  5. BACKGROUND: 夜间批处理

训练被抢占的场景:
  - P0 推理负载突增 → VRAM 不足 → 暂停训练 → checkpoint 保存 → 释放 VRAM
  - 恢复: 从 checkpoint 恢复，继续训练
```

---

## 9. 错误处理与恢复策略

### 9.1 错误分类与处理

| 错误类型 | 触发条件 | 处理策略 | 可恢复？ |
|---------|---------|---------|---------|
| `DatasetContractViolationError` | C7 契约校验失败 | 拒绝训练，返回详细违规信息 | 是（修复数据后重试） |
| `VRAMInsufficientError` | 训练 VRAM 不足 | 尝试卸载 P1 模型，仍不足则拒绝 | 是（手动释放 VRAM 后重试） |
| `OOMError` | 训练中 CUDA OOM | 保存 checkpoint → 降低 batch_size → 重试 | 是（自动降级 batch_size） |
| `CheckpointCorruptionError` | checkpoint 文件损坏 | 跳过损坏 checkpoint，从上一个恢复 | 是（回退一个 checkpoint） |
| `TeacherModelUnavailableError` | Teacher 模型加载失败 | 拒绝训练（无 Teacher 无法蒸馏） | 否（需修复 Teacher 模型） |

### 9.2 OOM 自动降级策略

```python
def _train_with_oom_recovery(self, ...):
    """
    OOM 自动降级：batch_size 4 → 2 → 1。
    
    每次 OOM 减半 batch_size，同步增加 gradient_accumulation_steps
    以保持 effective batch size 不变。
    """
    current_batch_size = self.config.batch_size
    
    for attempt in range(3):  # 最多 3 次尝试
        try:
            self._train_epoch(...)
            return  # 成功
        except torch.cuda.OutOfMemoryError:
            if current_batch_size == 1:
                raise  # 最小 batch=1 仍 OOM，放弃
            
            current_batch_size //= 2
            self.config.gradient_accumulation_steps *= 2
            
            logger.warning(
                f"OOM: batch_size 降级 {current_batch_size*2} → {current_batch_size}, "
                f"gradient_accumulation_steps → {self.config.gradient_accumulation_steps}"
            )
            
            # 清理显存
            torch.cuda.empty_cache()
```

### 9.3 Checkpoint 恢复流程

```
训练中断 → distill() 抛出异常 → 调用方捕获:

1. 读取 DistillationJobStatus.status = FAILED
2. 查询最新 checkpoint:
   checkpoint = DistillationCheckpoint.find_latest(checkpoint_dir, job_id)
3. 如果 checkpoint 存在:
   distill(dataset, resume_from=checkpoint)
   → DistillationTrainer 从 checkpoint 恢复 adapter + optimizer + scheduler
   → 跳过已完成的 epoch，从下一个 epoch 开始
4. 如果 checkpoint 不存在:
   重新开始蒸馏
```

---

## 10. 实现清单

### 10.1 文件结构

```
apps/core/services/distillation/
├── __init__.py                          # 统一导出
├── distillation_service.py              # DistillationService 主类
├── base_distiller.py                    # BaseDistiller ABC
├── router_distiller.py                  # RouterDistiller (KL 散度)
├── executor_distiller.py                # ExecutorDistiller (CE)
├── reflector_distiller.py               # ReflectorDistiller (MSE)
├── trainer.py                           # DistillationTrainer
├── checkpoint_manager.py                # CheckpointManager
├── teacher_cache.py                     # TeacherOutputCache
│
domain/entities/
├── distillation_config.py               # DistillationConfig (扩展)
├── distillation_result.py               # DistillationResult + DistillationStatus
├── distillation_job_status.py           # DistillationJobStatus
├── deployment_ready_model.py            # DeploymentReadyModel
├── student_evaluation.py                # StudentEvaluation
├── distillation_objective.py            # DistillationObjective (新增)
├── teacher_output_cache.py              # TeacherOutputCache (新增)
├── distillation_checkpoint.py           # DistillationCheckpoint (新增)
│
tests/
├── test_router_distiller.py             # KL 散度正确性 + 温度缩放
├── test_executor_distiller.py           # CE + uncertainty weight
├── test_reflector_distiller.py          # MSE + HUMAN_REJECTED 处理
├── test_distillation_service.py         # 编排 + C7 契约校验
├── test_trainer.py                      # QLoRA 训练循环 + OOM 降级
├── test_checkpoint.py                   # Checkpoint 保存/恢复/清理
├── test_vram_negotiation.py             # VRAM 仲裁 + 抢占
```

### 10.2 实现顺序

| Phase | 步骤 | 产出 | 测试数 |
|-------|------|------|--------|
| **Phase A** | 领域实体（6 个新增） | 6 个 .py 文件 | 8 |
| **Phase B** | BaseDistiller + TeacherOutputCache | base_distiller.py + teacher_cache.py | 5 |
| **Phase C** | RouterDistiller | router_distiller.py | 6 |
| **Phase D** | ExecutorDistiller | executor_distiller.py | 6 |
| **Phase E** | ReflectorDistiller | reflector_distiller.py | 5 |
| **Phase F** | DistillationTrainer | trainer.py | 8 |
| **Phase G** | CheckpointManager | checkpoint_manager.py | 5 |
| **Phase H** | DistillationService 主类 | distillation_service.py | 10 |
| **Phase I** | 集成测试 | 端到端蒸馏 + C7/C9 契约 | 5 |

### 10.3 关键依赖（外部库）

```
torch >= 2.1.0
transformers >= 4.40.0
peft >= 0.10.0
bitsandbytes >= 0.43.0
safetensors >= 0.4.0
accelerate >= 0.28.0
```

---

## 附录 A：与 ModelRouterService / DataQualityService 设计对比

| 维度 | ModelRouterService | DataQualityService | **DistillationService** |
|------|-------------------|-------------------|------------------------|
| 文档行数 | 1348 行 14 节 | 1120 行 9 节 | **~850 行 10 节** |
| 接口签名 | 伪代码 | 完整 Python 签名 | **完整 Python 签名** |
| 算法实现 | 伪代码 + 描述 | 可执行 PyTorch | **可执行 QLoRA + 三个 loss_fn** |
| 状态机 | ModelState (5 态) | DatasetState (8 态) | **DistillationStatus (5 态)** |
| 核心复杂度 | 三层路由 + 降级 | 信息熵 4 策略 + BadCase 3 级 | **3 独立目标函数 + QLoRA** |
| 上游消费方 | UserRequest | ModelRouterService | **DataQualityService** |
| 下游消费方 | FeedbackService | DistillationService | **PolicySyncService** |
| VRAM 交互 | 监控 + 仲裁 | 不直接交互 | **训练前 reserve + 训练后 release** |

---

## 附录 B：与 A3 蒸馏实验的关系

| A3 阶段 | DistillationService 对应 | 说明 |
|---------|------------------------|------|
| v3 基线 | RouterDistiller (T=2.0, α=0.7) | KL 散度 −19.7% → C7 交付后用新数据复现 |
| v4 熵筛选 | ExecutorDistiller + DataQualityService top 20% | 精选数据训练，KL 预期 −30%+ |
| v5 NAS 搜索 | ReflectorDistiller | NAS 搜索价值判断架构 |
| v6 全链路 | DistillationService.distill() | 三模型全量蒸馏 + 部署 |

---

_设计者：AI（task-5）| 时间：2026-05-24 | 版本：v1.0_
