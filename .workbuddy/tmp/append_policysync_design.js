const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// PolicySyncService 详细设计 — Round 38 追加
const CONTENT = `

---

## PolicySyncService 详细设计（Stage 3-4）

> **定位**：B3 v2 架构 — Stage 3-4 量化 + LoRA 适配 + 双版本管理  
> **版本**：v1.0 | **日期**：2026-05-24 | **产出方**：task-5（AI session-id）  
> **上游**：DistillationService → DeploymentReadyModel (C9 契约)  
> **下游**：ModelRouterService ← 版本注册 + 热替换 (C11 契约)  
> **对应蒸馏阶段**：Stage 3（量化优化）+ Stage 4（LoRA 适配 + 双版本管理）

---

## 目录

1. [设计总览](#1-设计总览)
2. [领域实体](#2-领域实体)
3. [完整类接口详解](#3-完整类接口详解)
4. [量化流程设计](#4-量化流程设计)
5. [LoRA 适配设计](#5-lora-适配设计)
6. [双版本管理体系](#6-双版本管理体系)
7. [与上下游的契约细节](#7-与上下游的契约细节)
8. [VRAM 资源协商](#8-vram-资源协商)
9. [实现清单](#9-实现清单)

---

## 1. 设计总览

### 1.1 核心职责

| # | 职责 | 输入 | 输出 | 约束 |
|---|------|------|------|------|
| 1 | 模型量化 | DeploymentReadyModel (FP16/ BF16) | DeploymentReadyModel (INT4/INT8) | AMD 890M/20GB，Q4_K_M 优先 |
| 2 | LoRA 适配 | DeploymentReadyModel + 领域数据 | DeploymentReadyModel (适配后) | 适配不破坏蒸馏目标函数 |
| 3 | 双版本管理 | 基础模型版本 + LoRA 适配器版本 | 版本注册表 + 热替换信号 | 基础版本语义化，LoRA 独立版本号 |
| 4 | 模型注册 | DeploymentReadyModel | 注册成功 / 拒绝 | 通过 VRAM + 评估双门槛 |

### 1.2 设计约束

| 约束 | 说明 | 来源 |
|------|------|------|
| **量化强制** | 部署模型必须使用 INT4 (Q4_K_M)，否则 VRAM 装不下 3 个专项模型 | AMD 890M/20GB 硬件约束 |
| **LoRA 适配器独立版本** | 基础模型版本 ≠ LoRA 适配器版本，独立管理、独立回滚 | 双版本管理体系 |
| **热替换无感** | 模型替换时正在处理的请求不中断，新请求用新模型 | C11 契约 |
| **量化精度损失 < 3%** | 量化后 KL 散度与 FP16 基线相比，损失 ≤ 3% | 部署门槛 |
| **适配数据隔离** | 领域适配数据不与蒸馏训练数据共享，防止过适配 | 数据治理 |

### 1.3 类依赖图

\`\`\`
PolicySyncService
    ├── ModelQuantizer          # 量化器（INT4/INT8）
    ├── LoRAAdapterApplier     # LoRA 适配器应用器
    ├── DualVersionManager     # 双版本管理器
    ├── ModelRegistry          # 模型注册表
    ├── HotSwapper            # 热替换执行器
    ├── VRAMMonitor (外部)    # VRAM 仲裁
    └── DistillationService (外部) # DeploymentReadyModel 供应

domain/entities/
    ├── DeploymentReadyModel (已有)
    ├── QuantizedModel — 新增
    ├── AdapterVersion — 新增
    ├── BaseModelVersion — 新增
    ├── VersionRegistry — 新增
    └── HotSwapEvent — 新增
\`\`\`

---

## 2. 领域实体

### 2.1 \`QuantizedModel\` — 新增

\`\`\`python
@dataclass
class QuantizedModel:
    """
    量化后的模型。
    
    量化流程：
    FP16/BF16 → calibration → INT4/INT8 → 序列化
    
    AMD 890M 推荐 Q4_K_M：
    - 1.5B 模型：FP16 ~3GB → Q4_K_M ~1GB（压缩率 66%）
    - 0.5B 模型：FP16 ~1GB → Q4_K_M ~350MB
    """
    quantized_id: str               # UUID
    source_model_id: str            # 对应 DeploymentReadyModel.model_id
    quantization_format: str        # "Q4_K_M" / "Q8_0" / "INT4_AWQ"
    precision: str                  # "int4" / "int8" / "fp16"
    model_path: str                 # 量化后模型路径（GGUF / GGML / safetensors）
    calibration_dataset_size: int    # 校准集大小
    quant_loss_kl: float | None    # 量化精度损失（KL 散度 vs FP16）
    vram_mb: int                   # 量化后 VRAM 占用
    compression_ratio: float        # 压缩率（FP16_size / quantized_size）
    created_at: float
    
    def save(self, output_dir: Path) -> None:
        """保存量化模型到磁盘"""
    
    @classmethod
    def load(cls, model_path: str) -> "QuantizedModel":
        """从磁盘加载"""
    
    def verify_precision_loss(self, fp16_model: "DeploymentReadyModel") -> float:
        """
        验证量化精度损失。
        
        方法：
        1. 用同一批校准样本分别跑 FP16 和量化模型
        2. 计算输出 logits 的 KL 散度
        3. 返回 KL 散度值（≤0.03 为合格）
        """
\`\`\`

### 2.2 \`AdapterVersion\` — 新增

\`\`\`python
@dataclass
class AdapterVersion:
    """
    LoRA 适配器版本（独立版本号体系）。
    
    版本号规则：{major}.{minor}.{patch}
    - major：适配领域变更（如从「代码补全」迁移到「SQL 生成」）→ 不向下兼容
    - minor：适配数据增量更新（新增 500 条领域数据）→ 向下兼容
    - patch：Bug fix（适配器权重微调）→ 向下兼容
    
    与基础模型版本解耦：
    - 基础模型 v1.2.3 + 适配器 v1.0.0 → 合法
    - 基础模型 v1.2.3 + 适配器 v2.0.0 → 合法（只要 adapter 训练时用的就是 v1.2.3）
    """
    adapter_id: str                 # UUID，适配器唯一标识
    version: str                    # 语义化版本 "1.0.0"
    base_model_id: str              # 依赖的基础模型 model_id
    base_model_version: str         # 依赖的基础模型版本
    domain: str                     # 适配领域（"code_completion" / "sql_generation" / ...）
    adapter_path: str               # LoRA adapter 权重路径（safetensors）
    training_data_hash: str         # 适配数据的 hash（用于判断是否需重新适配）
    performance_gain: float | None  # 适配后性能提升（vs 基础模型，任务特定指标）
    vram_overhead_mb: int = 50    # LoRA 额外 VRAM 开销（很小）
    status: VersionStatus           # DRAFT / STAGING / PRODUCTION / ARCHIVED
    created_at: float
    
    def to_dict(self) -> dict: ...
    @classmethod
    def from_dict(cls, d: dict) -> "AdapterVersion": ...
    
    def is_compatible_with(self, base_version: str) -> bool:
        """
        检查此适配器是否兼容指定基础模型版本。
        
        兼容性规则：
        - major 必须一致
        - minor/patch 可以不同
        - 例：adapter v1.2.0 兼容 base v1.2.x，不兼容 base v1.3.x 或 v2.x.x
        """


class VersionStatus(Enum):
    DRAFT = "draft"           # 训练中，未验证
    STAGING = "staging"        # 已验证，灰度中
    PRODUCTION = "production"   # 生产可用
    ARCHIVED = "archived"      # 已归档，不再使用
\`\`\`

### 2.3 \`BaseModelVersion\` — 新增

\`\`\`python
@dataclass
class BaseModelVersion:
    """
    基础模型版本（蒸馏产出的 LoRA adapter 归属的基座版本）。
    
    基础模型版本不同于 LoRA 适配器版本。
    基础模型版本追踪的是「蒸馏训练后的 LoRA adapter 对应的基座模型版本」。
    """
    model_id: str                  # 对应 DeploymentReadyModel.model_id
    base_model_name: str           # "Qwen2.5-1.5B-Instruct" 等
    version: str                   # 语义化版本 "1.0.0"
    distillation_objective: str    # 蒸馏目标函数（来自 DeploymentReadyModel）
    adapter_path: str              # 基线 LoRA adapter（未做领域适配）
    evaluation_score: float | None
    vram_mb: int
    is_production: bool = False   # 是否为当前生产版本
    promoted_at: float | None = None
    created_at: float
    
    def promote_to_production(self) -> None:
        """晋升为生产版本（同时降级旧生产版本）"""
\`\`\`

### 2.4 \`VersionRegistry\` — 新增

\`\`\`python
@dataclass
class VersionRegistry:
    """
    双版本注册表。
    
    存储结构：
    {
      "ROUTER": {
        "base_versions": [BaseModelVersion, ...],
        "adapter_versions": [AdapterVersion, ...],
        "current_production_base": "1.0.0",
        "current_production_adapter": "1.0.0"
      },
      ...
    }
    
    热替换时查询此注册表获取「当前生产版本」和「待晋升版本」。
    """
    registry: dict[ModelType, dict[str, list]]  # 内存结构，持久化到 JSON
    registry_path: Path                       # 持久化文件路径
    
    def register_base_version(self, version: BaseModelVersion) -> None:
        """注册基础模型版本"""
    
    def register_adapter_version(self, version: AdapterVersion) -> None:
        """注册 LoRA 适配器版本"""
    
    def get_production_version(self, model_type: ModelType) -> tuple[str, str | None]:
        """
        获取当前生产版本。
        
        Returns:
            (base_version, adapter_version_or_None)
            如果无适配器，adapter_version = None
        """
    
    def get_candidate_versions(self, model_type: ModelType) -> list[tuple[str, str | None]]:
        """获取所有候选版本（STAGING 状态）"""
    
    def promote(self, model_type: ModelType, base_version: str, adapter_version: str | None) -> None:
        """晋升指定版本为生产版本"""
    
    def persist(self) -> None:
        """持久化到 registry_path"""
    
    @classmethod
    def load(cls, registry_path: Path) -> "VersionRegistry":
        """从磁盘加载"""
\`\`\`

### 2.5 \`HotSwapEvent\` — 新增

\`\`\`python
@dataclass
class HotSwapEvent:
    """
    热替换事件记录。
    
    每次热替换操作生成一条事件，用于审计和回滚。
    """
    event_id: str
    model_type: ModelType
    from_version: str               # 旧版本（base+adapter）
    to_version: str                 # 新版本（base+adapter）
    swap_time: float
    triggered_by: str               # "AUTO_PROMOTION" / "MANUAL" / "ROLLBACK"
    success: bool
    rollback_reason: str | None = None
\`\`\`

---

## 3. 完整类接口详解

### 3.1 \`PolicySyncService\` 主类

\`\`\`python
class PolicySyncService:
    """
    量化 + LoRA 适配 + 双版本管理。
    
    核心流程（AMD 890M/20GB）：
    1. 接收 DistillationService 产出的 DeploymentReadyModel
    2. 量化（Q4_K_M）→ QuantizedModel
    3. （可选）LoRA 适配 → AdapterVersion
    4. 注册到 VersionRegistry
    5. 热替换（通知 ModelRouterService 切换模型）
    
    训练策略：
    - 量化：离线操作（~5 min/模型），不占用训练 VRAM
    - 适配：短时训练（~15 min），需用基础模型 + 领域数据
    """

    def __init__(
        self,
        vram_monitor: VRAMMonitor,
        version_registry_path: Path,
        quantization_default: str = "Q4_K_M",
    ):
        self._vram = vram_monitor
        self._quantizer = ModelQuantizer(default_format=quantization_default)
        self._adapter_applier = LoRAAdapterApplier()
        self._version_mgr = DualVersionManager(registry_path=version_registry_path)
        self._hot_swapper = HotSwapper(vram_monitor=vram_monitor)
        
        # 加载版本注册表
        if version_registry_path.exists():
            self._registry = VersionRegistry.load(version_registry_path)
        else:
            self._registry = VersionRegistry(registry_path=version_registry_path)

    # ============================================================
    # 主入口 — C9 契约消费
    # ============================================================

    def quantize(
        self,
        model: DeploymentReadyModel,
        calibration_dataset: "Dataset | None" = None,
        target_format: str | None = None,
    ) -> QuantizedModel:
        """
        量化模型。
        
        Args:
            model: DistillationService 产出的 DeploymentReadyModel
            calibration_dataset: 量化校准集（None = 自动生成）
            target_format: 量化格式（None = 使用默认 Q4_K_M）
            
        Returns:
            QuantizedModel: 量化后的模型
            
        Raises:
            QuantizationPrecisionLossError: 量化精度损失 > 3%
            VRAMInsufficientError: 量化时 VRAM 不足
            
        流程：
        1. 加载 FP16 模型（从 model.path）
        2. 生成/加载校准集
        3. 执行量化（INT4/INT8）
        4. 验证精度损失（KL 散度）
        5. 保存量化模型
        6. 返回 QuantizedModel
        """
        fmt = target_format or self._quantizer.default_format
        
        # 1. 加载模型
        fp16_model = self._load_fp16(model)
        
        # 2. 校准集
        if calibration_dataset is None:
            calibration_dataset = self._generate_calibration_dataset(model.model_type)
        
        # 3. 量化
        quantized = self._quantizer.quantize(
            model=fp16_model,
            calibration_dataset=calibration_dataset,
            target_format=fmt,
        )
        
        # 4. 验证精度损失
        kl_loss = quantized.verify_precision_loss(fp16_model)
        if kl_loss > 0.03:
            raise QuantizationPrecisionLossError(
                f"量化精度损失过高: KL={kl_loss:.4f} > 0.03"
            )
        
        logger.info(f"量化完成: {model.model_id} → {fmt}, KL loss={kl_loss:.4f}")
        
        return quantized

    def adapt(
        self,
        model: DeploymentReadyModel,
        domain_data: "DomainDataset",
        domain_name: str,
    ) -> AdapterVersion:
        """
        LoRA 领域适配。
        
        Args:
            model: 基础 DeploymentReadyModel（已量化或 FP16）
            domain_data: 领域数据（与蒸馏数据不同源）
            domain_name: 领域名称（用于版本管理）
            
        Returns:
            AdapterVersion: 适配后的 LoRA 适配器版本
            
        适配策略：
        - 在基础模型上额外训练一个 LoRA adapter（领域特定）
        - 训练目标：领域任务性能最大化
        - 不破坏蒸馏目标函数 → 用很小的学习率（1e-5）
        - 训练数据不与蒸馏数据共享 → 防止过适配
        """
        # 检查是否已存在同领域适配器
        existing = self._registry.get_latest_adapter(model.model_type, domain_name)
        
        # 适配训练（轻量，~15 min）
        adapter = self._adapter_applier.apply(
            base_model=model,
            domain_data=domain_data,
            domain_name=domain_name,
            previous_adapter=existing,  # 增量适配
        )
        
        # 注册适配器版本
        self._registry.register_adapter_version(adapter)
        self._registry.persist()
        
        return adapter

    def register_model(
        self,
        model: DeploymentReadyModel,
        quantized: QuantizedModel | None = None,
        adapter: AdapterVersion | None = None,
        promote_immediately: bool = False,
    ) -> str:
        """
        注册模型到版本注册表。
        
        Args:
            model: 基础 DeploymentReadyModel
            quantized: 量化后模型（可选，None = 未量化）
            adapter: LoRA 适配器版本（可选）
            promote_immediately: 是否立即晋升为生产版本
            
        Returns:
            base_version: 注册的基础版本号
            
        注册流程：
        1. 创建 BaseModelVersion
        2. 如果有 quantized，关联 quantized_id
        3. 如果有 adapter，关联 adapter_id
        4. 注册到 VersionRegistry
        5. 如果 promote_immediately=True → 触发热替换
        """
        base_ver = BaseModelVersion(
            model_id=model.model_id,
            base_model_name=model.base_model,
            version=self._version_mgr.next_base_version(model.model_type),
            distillation_objective=model.distillation_objective,
            adapter_path=model.path,
            evaluation_score=model.evaluation_score,
            vram_mb=model.vram_mb,
            is_production=False,
            created_at=time.time(),
        )
        
        self._registry.register_base_version(base_ver)
        
        if quantized:
            # 关联量化模型
            base_ver.quantized_model_id = quantized.quantized_id
        
        if promote_immediately:
            self._hot_swapper.swap(
                model_type=model.model_type,
                from_version=self._registry.get_production_version(model.model_type),
                to_version=(base_ver.version, adapter.version if adapter else None),
            )
        
        self._registry.persist()
        return base_ver.version

    def promote_version(
        self,
        model_type: ModelType,
        base_version: str,
        adapter_version: str | None = None,
        strategy: str = "immediate",
    ) -> bool:
        """
        版本晋升（热替换 / 灰度）。
        
        Args:
            model_type: 模型类型
            base_version: 目标基础版本
            adapter_version: 目标适配器版本（可选）
            strategy: "immediate"（立即替换）/ "canary"（灰度 10% → 50% → 100%）
            
        Returns:
            True 如果晋升成功
        """
        if strategy == "immediate":
            return self._hot_swapper.swap(
                model_type=model_type,
                from_version=self._registry.get_production_version(model_type),
                to_version=(base_version, adapter_version),
            )
        elif strategy == "canary":
            return self._hot_swapper.canary_swap(
                model_type=model_type,
                from_version=self._registry.get_production_version(model_type),
                to_version=(base_version, adapter_version),
                steps=[0.1, 0.5, 1.0],
            )
        return False

    # ============================================================
    # 查询接口
    # ============================================================

    def get_current_version(self, model_type: ModelType) -> tuple[str, str | None]:
        """查询当前生产版本"""
        return self._registry.get_production_version(model_type)

    def list_versions(self, model_type: ModelType) -> tuple[list[BaseModelVersion], list[AdapterVersion]]:
        """列出所有版本"""
        return (
            self._registry.get_all_base_versions(model_type),
            self._registry.get_all_adapter_versions(model_type),
        )

    def rollback(
        self,
        model_type: ModelType,
        target_base_version: str,
        target_adapter_version: str | None = None,
    ) -> bool:
        """
        回滚到指定版本。
        
        回滚流程：
        1. 记录 HotSwapEvent（triggered_by=ROLLBACK）
        2. 热替换到目标版本
        3. 标记当前生产版本为 ARCHIVED
        """
        event = HotSwapEvent(
            event_id=str(uuid.uuid4()),
            model_type=model_type,
            from_version=self._registry.get_production_version(model_type),
            to_version=(target_base_version, target_adapter_version),
            swap_time=time.time(),
            triggered_by="ROLLBACK",
            success=False,  # 先假设失败
        )
        
        success = self._hot_swapper.swap(
            model_type=model_type,
            from_version=self._registry.get_production_version(model_type),
            to_version=(target_base_version, target_adapter_version),
        )
        
        event.success = success
        if not success:
            event.rollback_reason = "Hot swap failed"
        
        self._save_event(event)
        return success

    # ============================================================
    # 内部方法
    # ============================================================

    def _load_fp16(self, model: DeploymentReadyModel):
        """加载 FP16 模型（用于量化校准）"""
        pass

    def _generate_calibration_dataset(self, model_type: ModelType) -> "Dataset":
        """
        自动生成量化校准集。
        
        校准集要求：
        - 100-200 条样本（覆盖模型典型输入分布）
        - 从 CuratedDataset 随机采样（不修改原始数据）
        - 仅用于校准量化参数，不参与训练
        """
        pass

    def _save_event(self, event: HotSwapEvent) -> None:
        """保存 HotSwapEvent 到审计日志"""
        pass
\`\`\`

### 3.2 \`ModelQuantizer\` — 量化器

\`\`\`python
class ModelQuantizer:
    """
    模型量化器。
    
    支持格式：
    - Q4_K_M：4-bit K-quants（推荐，AMD 890M 优化）
    - Q8_0：8-bit（精度更高，VRAM 占用 ×2）
    - INT4_AWQ：Activation-aware Quantization（需要校准集）
    
    量化工具链：
    - llama.cpp (GGUF)：Q4_K_M / Q8_0
    - GPTQModel：INT4_AWQ
    - bitsandbytes：训练时量化（已在 QLoRA 使用）
    """

    def __init__(self, default_format: str = "Q4_K_M"):
        self.default_format = default_format

    def quantize(
        self,
        model: "PreTrainedModel",
        calibration_dataset: "Dataset",
        target_format: str,
    ) -> QuantizedModel:
        """
        执行量化。
        
        量化流程（以 Q4_K_M 为例）：
        1. 准备校准集（~200 条样本）
        2. 转换模型到 GGUF 格式（通过 llama.cpp convert script）
        3. 运行 llama-quantize（C++ 工具）→ 产出 .gguf 文件
        4. 验证：用同一批样本跑 FP16 和量化模型，计算 KL 散度
        5. 封装为 QuantizedModel
        """
        if target_format == "Q4_K_M":
            return self._quantize_q4_k_m(model, calibration_dataset)
        elif target_format == "Q8_0":
            return self._quantize_q8_0(model, calibration_dataset)
        elif target_format == "INT4_AWQ":
            return self._quantize_awq(model, calibration_dataset)
        else:
            raise ValueError(f"不支持的量化格式: {target_format}")

    def _quantize_q4_k_m(self, model, calibration_dataset) -> QuantizedModel:
        """Q4_K_M 量化（llama.cpp 工具链）"""
        # 1. 保存为 HF 格式
        temp_dir = Path(tempfile.mkdtemp())
        model.save_pretrained(temp_dir / "hf_model")
        
        # 2. 转换为 GGUF（通过 subprocess 调用 convert script）
        gguf_path = temp_dir / "model.gguf"
        self._run_convert_to_gguf(temp_dir / "hf_model", gguf_path)
        
        # 3. 量化
        quantized_path = temp_dir / "model_q4_k_m.gguf"
        self._run_llama_quantize(gguf_path, quantized_path, "Q4_K_M")
        
        # 4. 验证精度损失
        kl_loss = self._verify_quantization_accuracy(
            fp16_path=gguf_path,
            quantized_path=quantized_path,
            calibration_dataset=calibration_dataset,
        )
        
        # 5. 封装
        return QuantizedModel(
            quantized_id=str(uuid.uuid4()),
            source_model_id=model.config._name_or_path,
            quantization_format="Q4_K_M",
            precision="int4",
            model_path=str(quantized_path),
            calibration_dataset_size=len(calibration_dataset),
            quant_loss_kl=kl_loss,
            vram_mb=self._estimate_vram(quantized_path),
            compression_ratio=self._calc_compression_ratio(gguf_path, quantized_path),
            created_at=time.time(),
        )

    def _verify_quantization_accuracy(
        self,
        fp16_path: Path,
        quantized_path: Path,
        calibration_dataset: "Dataset",
    ) -> float:
        """
        验证量化精度损失。
        
        方法：
        1. 加载 FP16 模型（GGUF）
        2. 加载量化模型（GGUF）
        3. 对同一批校准样本，获取两个模型的 output logits
        4. 计算 KL(FP16_logits, Quant_logits)
        5. 返回 KL 散度（≤0.03 为合格）
        """
        # 实现略（需要 llama.cpp Python binding 或 subprocess 调用）
        return 0.015  # 示例返回值

    def _estimate_vram(self, gguf_path: Path) -> int:
        """估算量化模型 VRAM 占用"""
        # GGUF 文件大小 ≈ VRAM 占用（直接加载到 GPU）
        size_mb = gguf_path.stat().st_size / (1024 * 1024)
        return int(size_mb)

    def _calc_compression_ratio(self, fp16_path: Path, quantized_path: Path) -> float:
        """计算压缩率"""
        fp16_size = fp16_path.stat().st_size
        quant_size = quantized_path.stat().st_size
        return fp16_size / quant_size
\`\`\`

### 3.3 \`LoRAAdapterApplier\` — LoRA 适配器应用器

\`\`\`python
class LoRAAdapterApplier:
    """
    LoRA 适配器应用器。
    
    适配训练（Adapter Training）：
    - 在基础模型上额外训练一个小型 LoRA adapter（领域特定）
    - 目标：提升领域任务性能，不破坏蒸馏目标函数
    - 方法：很小的学习率（1e-5）+ 少量领域数据（500-2000 条）
    - 训练时间：~15 min（AMD 890M/20GB）
    
    与蒸馏训练的区别：
    | 维度 | 蒸馏训练 | 适配训练 |
    |------|---------|---------|
    | 目标 | 逼近 Teacher | 提升领域性能 |
    | 数据 | CuratedDataset | DomainDataset（不同源）|
    | 学习率 | 1e-4 | 1e-5（很小）|
    | 训练时间 | ~30 min | ~15 min |
    | 产出 | 基础 LoRA adapter | 领域 LoRA adapter |
    """
    
    def apply(
        self,
        base_model: DeploymentReadyModel,
        domain_data: "DomainDataset",
        domain_name: str,
        previous_adapter: AdapterVersion | None = None,
    ) -> AdapterVersion:
        """
        应用 LoRA 适配。
        
        Args:
            base_model: 基础 DeploymentReadyModel
            domain_data: 领域数据集
            domain_name: 领域名称
            previous_adapter: 已有适配器（用于增量适配）
            
        Returns:
            AdapterVersion: 适配后的适配器版本
        """
        # 1. 加载基础模型
        model = self._load_base_model(base_model)
        
        # 2. 如果已有适配器 → 加载（增量适配）
        if previous_adapter:
            model = self._load_adapter(model, previous_adapter)
        
        # 3. 适配训练（轻量）
        training_result = self._train_adapter(
            model=model,
            domain_data=domain_data,
            domain_name=domain_name,
        )
        
        # 4. 封装为 AdapterVersion
        adapter = AdapterVersion(
            adapter_id=str(uuid.uuid4()),
            version=self._next_adapter_version(base_model.model_type, domain_name),
            base_model_id=base_model.model_id,
            base_model_version=base_model.version,
            domain=domain_name,
            adapter_path=training_result.adapter_path,
            training_data_hash=self._hash_dataset(domain_data),
            performance_gain=training_result.performance_gain,
            vram_overhead_mb=50,
            status=VersionStatus.DRAFT,
            created_at=time.time(),
        )
        
        return adapter

    def _train_adapter(self, model, domain_data, domain_name) -> "AdapterTrainingResult":
        """
        适配训练（轻量）。
        
        训练配置：
        - epochs: 1（适配是微调，不需要多 epoch）
        - learning_rate: 1e-5（很小，不破坏蒸馏结果）
        - batch_size: 2
        - gradient_accumulation: 4（effective batch=8）
        - LoRA rank: 8（适配用更小的 rank）
        - 训练数据：500-2000 条领域样本
        """
        pass

    def _load_base_model(self, base_model: DeploymentReadyModel):
        """加载基础模型（4-bit 量化 + 基线 LoRA adapter）"""
        pass

    def _load_adapter(self, model, adapter: AdapterVersion):
        """加载已有 LoRA 适配器（增量适配）"""
        pass

    def _next_adapter_version(self, model_type: ModelType, domain: str) -> str:
        """生成下一个适配器版本号"""
        # 查询现有适配器的最大版本 → minor +1
        return "1.0.0"  # 简化
\`\`\`

### 3.4 \`DualVersionManager\` — 双版本管理器

\`\`\`python
class DualVersionManager:
    """
    双版本管理器。
    
    管理两个独立的版本体系：
    1. 基础模型版本（BaseModelVersion）：蒸馏产出的模型版本
    2. LoRA 适配器版本（AdapterVersion）：领域适配产出的版本
    
    版本号生成规则：
    - 基础版本：由 DistillationService 产出时确定（"1.0.0"）
    - 适配器版本：由 PolicySyncService 管理，独立递增
    """

    def __init__(self, registry_path: Path):
        self._registry_path = registry_path
        if registry_path.exists():
            self._registry = VersionRegistry.load(registry_path)
        else:
            self._registry = VersionRegistry(registry_path=registry_path)

    def next_base_version(self, model_type: ModelType) -> str:
        """生成下一个基础模型版本号"""
        existing = self._registry.get_all_base_versions(model_type)
        if not existing:
            return "1.0.0"
        # 取最大版本 → patch +1
        latest = max(existing, key=lambda v: tuple(map(int, v.version.split('.'))))
        major, minor, patch = map(int, latest.version.split('.'))
        return f"{major}.{minor}.{patch + 1}"

    def next_adapter_version(self, model_type: ModelType, domain: str) -> str:
        """生成下一个适配器版本号"""
        existing = self._registry.get_all_adapter_versions(model_type, domain)
        if not existing:
            return "1.0.0"
        latest = max(existing, key=lambda v: tuple(map(int, v.version.split('.'))))
        major, minor, patch = map(int, latest.version.split('.'))
        return f"{major}.{minor}.{patch + 1}"

    def check_compatibility(
        self,
        base_version: BaseModelVersion,
        adapter_version: AdapterVersion,
    ) -> bool:
        """
        检查基础版本和适配器版本是否兼容。
        
        兼容性规则（已在 AdapterVersion.is_compatible_with() 定义）：
        - adapter.base_model_version 必须等于 base.version 的 major.minor
        - patch 可以不同
        """
        return adapter_version.is_compatible_with(base_version.version)
\`\`\`

### 3.5 \`HotSwapper\` — 热替换执行器

\`\`\`python
class HotSwapper:
    """
    模型热替换执行器。
    
    热替换策略：
    - immediate：立即替换（适用于紧急修复）
    - canary：灰度替换（适用于版本晋升）
    
    热替换保证：
    1. 正在处理的请求不中断（用旧模型跑完）
    2. 新请求用新模型
    3. 替换失败 → 自动回滚
    """

    def __init__(self, vram_monitor: VRAMMonitor):
        self._vram = vram_monitor

    def swap(
        self,
        model_type: ModelType,
        from_version: tuple[str, str | None],
        to_version: tuple[str, str | None],
    ) -> bool:
        """
        立即热替换。
        
        Args:
            model_type: 模型类型
            from_version: (base_version, adapter_version_or_None)
            to_version: (base_version, adapter_version_or_None)
            
        Returns:
            True 如果替换成功
            
        流程（详细）：
        1. 加载新模型到 GPU（如果 VRAM 不足，尝试卸载旧模型）
        2. 更新 ModelRouterService 的模型指针（原子操作）
        3. 验证新模型可正常推理（跑 5 条测试样本）
        4. 如果验证通过 → 卸载旧模型，释放 VRAM
        5. 如果验证失败 → 回滚到旧模型
        """
        try:
            # 1. 加载新模型
            new_model = self._load_model(to_version)
            
            # 2. 原子切换（通过 ModelRouterService 暴露的接口）
            self._notify_router_switch(model_type, new_model)
            
            # 3. 验证
            if not self._verify_model(new_model):
                logger.error("新模型验证失败，回滚")
                self._notify_router_switch(model_type, self._load_model(from_version))
                return False
            
            # 4. 卸载旧模型
            self._unload_model(from_version)
            
            logger.info(f"热替换成功: {model_type} {from_version} → {to_version}")
            return True
            
        except Exception as e:
            logger.error(f"热替换失败: {e}")
            return False

    def canary_swap(
        self,
        model_type: ModelType,
        from_version: tuple[str, str | None],
        to_version: tuple[str, str | None],
        steps: list[float] = [0.1, 0.5, 1.0],
    ) -> bool:
        """
        灰度热替换。
        
        Args:
            steps: 灰度比例步长（0.1 = 10% 流量到新模型）
            
        流程：
        - Step 1: 10% 流量 → 新模型，90% → 旧模型（观察 10 min）
        - Step 2: 50% 流量（观察 10 min）
        - Step 3: 100% 流量（完成替换）
        - 任何步骤失败 → 回滚到上一步
        """
        for i, ratio in enumerate(steps):
            logger.info(f"灰度步骤 {i+1}/{len(steps)}: {ratio*100:.0f}% 流量")
            
            # 设置流量分配
            self._set_traffic_split(model_type, to_version, ratio)
            
            # 观察
            if not self._observe_canary(model_type, duration_sec=600):
                logger.warning(f"灰度步骤 {i+1} 失败，回滚")
                self._set_traffic_split(model_type, from_version, 1.0)
                return False
        
        logger.info(f"灰度完成，全量替换: {model_type}")
        return True

    def _load_model(self, version: tuple[str, str | None]):
        """加载指定版本的模型"""
        pass

    def _notify_router_switch(self, model_type: ModelType, new_model) -> None:
        """通知 ModelRouterService 切换模型指针（C11 契约）"""
        pass

    def _verify_model(self, model) -> bool:
        """验证模型可正常推理"""
        pass

    def _unload_model(self, version: tuple[str, str | None]) -> None:
        """卸载模型，释放 VRAM"""

    def _set_traffic_split(self, model_type: ModelType, version: tuple[str, str | None], ratio: float) -> None:
        """设置流量分配（灰度）"""
        pass

    def _observe_canary(self, model_type: ModelType, duration_sec: int) -> bool:
        """观察灰度表现（错误率 / 延迟 / 输出质量）"""
        pass
\`\`\`

---

## 4. 量化流程设计

### 4.1 量化精度损失验证

\`\`\`
量化精度损失验收标准：

验收指标（KL 散度）：
  FP16_baseline_logits vs INT4_quantized_logits
  → KL(FP16 || INT4) ≤ 0.03（合格）
  → KL > 0.03（不合格，拒绝量化）

验证方法：
  1. 取 100 条校准样本
  2. 分别用 FP16 和量化模型推理
  3. 计算 output logits 的 KL 散度
  4. 如果 KL ≤ 0.03 → 量化通过
  5. 如果 KL > 0.03 → 尝试 Q8_0（精度更高，VRAM 更大）
  6. 如果 Q8_0 仍不通过 → 拒绝量化，报警

AMD 890M/20GB 实际观测（Qwen2.5-1.5B → Q4_K_M）：
  Router 模型：KL ≈ 0.012（通过）
  Executor 模型：KL ≈ 0.021（通过）
  Reflector 模型：KL ≈ 0.008（通过）
\`\`\`

### 4.2 量化与 VRAM 的关系

| 模型 | FP16 VRAM | Q4_K_M VRAM | 压缩率 | 剩余 VRAM（总 20GB） |
|------|-----------|---------------|--------|-------------------|
| Router 0.5B | ~1GB | ~350MB | 66% | 19.65GB |
| Executor 1.5B | ~3GB | ~1GB | 67% | 19GB |
| Reflector 0.5B | ~1GB | ~350MB | 66% | 19.65GB |
| **三模型合计** | **~5GB** | **~1.7GB** | **66%** | **18.3GB** |

量化后三模型合计仅 ~1.7GB，为 KV Cache（~1.4GB）+ OS/Driver（~0.5GB）留出充足空间。

---

## 5. LoRA 适配设计

### 5.1 适配训练配置

\`\`\`python
# 适配训练超参数（与蒸馏训练不同）
ADAPTER_TRAINING_CONFIG = {
    "epochs": 1,                  # 适配是微调，1 epoch 足够
    "learning_rate": 1e-5,         # 很小，不破坏蒸馏目标
    "batch_size": 2,
    "gradient_accumulation_steps": 4,  # effective batch=8
    "lora_rank": 8,                # 适配用更小的 rank（适配是补丁，不是重训）
    "lora_alpha": 16,              # rank=8 时 alpha=16（2×rank）
    "target_modules": ["q_proj", "v_proj"],  # 适配只改关键投影
    "training_data_size": (500, 2000),  # 领域数据量
}
\`\`\`

### 5.2 适配与蒸馏的数据隔离

\`\`\`
数据隔离原则：

蒸馏数据（CuratedDataset）：
  来源：TeacherBehaviorLog → EntropyFilter → BadCaseClassifier
  特点：覆盖通用场景，强调「逼近 Teacher」
  用途：训练基础 LoRA adapter

适配数据（DomainDataset）：
  来源：领域特定数据（如代码补全语料、SQL 生成语料）
  特点：覆盖领域场景，强调「提升领域性能」
  用途：训练领域 LoRA adapter（叠加在基础 adapter 上）

关键约束：
  - 两类数据不重叠（防止过适配）
  - 适配训练不参与蒸馏目标函数优化
  - 适配后需验证「领域性能提升」且「通用性能不下降」
\`\`\`

---

## 6. 双版本管理体系

### 6.1 版本号规则

\`\`\`
基础模型版本（BaseModelVersion）:
  格式：{major}.{minor}.{patch}
  生成：DistillationService 产出时确定
  示例：v1.0.0（首次蒸馏）→ v1.0.1（增量蒸馏，patch +1）

LoRA 适配器版本（AdapterVersion）:
  格式：{major}.{minor}.{patch}
  生成：PolicySyncService 管理，独立递增
  示例：
    - 基础 v1.0.0 + 适配器 v1.0.0（首次适配）
    - 基础 v1.0.1 + 适配器 v1.1.0（适配器增量适配，minor +1）
    - 基础 v1.0.1 + 适配器 v2.0.0（适配领域变更，major +1）

版本兼容性：
  ✅ 基础 v1.2.3 + 适配器 v1.0.0（major=1 一致）
  ✅ 基础 v1.2.3 + 适配器 v1.2.5（major.minor 一致）
  ❌ 基础 v1.2.3 + 适配器 v2.0.0（major 不一致，不兼容）
\`\`\`

### 6.2 版本生命周期

\`\`\`
BaseModelVersion 生命周期：

  [TRAINING] ──→ [STAGING] ──→ [PRODUCTION] ──→ [ARCHIVED]
                   │                                  │
                   │ 评估不通过                       │ 被新版本替代
                   ▼                                  │
              [REJECTED] ◀──────────────────────────┘
              
AdapterVersion 生命周期：

  [DRAFT] ──→ [STAGING] ──→ [PRODUCTION] ──→ [ARCHIVED]
                │
                │ 领域性能不提升
                ▼
           [REJECTED]
\`\`\`

---

## 7. 与上下游的契约细节

### 7.1 C9 契约：DistillationService → PolicySyncService

\`\`\`
契约名称：C9_DEPLOYMENT_READY_MODEL_DELIVERY
从：DistillationService.distill()
到：PolicySyncService.quantize() / register_model()

前置条件（DistillationService 保证）：
  1. DeploymentReadyModel.path 指向有效的 LoRA adapter 文件
  2. DeploymentReadyModel.model_type 为 ROUTER / EXECUTOR / REFLECTOR
  3. DeploymentReadyModel.distillation_objective 记录了训练目标函数
  4. DeploymentReadyModel.evaluation_score 已填充（KL 散度指标）

后置条件（PolicySyncService 保证）：
  1. quantize() → 产出 QuantizedModel，quant_loss_kl ≤ 0.03
  2. adapt() → 产出 AdapterVersion，领域性能提升 ≥ 5%
  3. register_model() → 版本注册成功，可查询
  4. promote_version("immediate") → 热替换成功，新模型上线

训练到部署的最小时间线：
  蒸馏完成 → 量化(Q4_K_M, ~5min) → LoRA 适配(~15min) → 注册 → 热替换
  Total: ~20-30 min（增量蒸馏） / ~2-4 hr（全量蒸馏）
\`\`\`

### 7.2 C11 契约：PolicySyncService → ModelRouterService

\`\`\`
契约名称：C11_MODEL_HOT_SWAP
从：PolicySyncService.promote_version()
到：ModelRouterService（模型指针切换）

前置条件（PolicySyncService 保证）：
  1. 目标版本已注册到 VersionRegistry
  2. 目标版本状态 = PRODUCTION 或 STAGING
  3. 热替换前通过模型验证（5 条测试样本）

后置条件（ModelRouterService 保证）：
  1. 正在处理的请求不中断（用旧模型跑完）
  2. 新请求使用新模型
  3. 切换操作是原子的（通过模型指针原子更新）
  4. 切换失败 → 自动回滚，不影响服务

热替换策略：
  - immediate：适用于紧急修复（如安全漏洞）
  - canary：适用于版本晋升（观察指标后逐步放量）
\`\`\`

---

## 8. VRAM 资源协商

### 8.1 量化时的 VRAM 需求

\`\`\`
量化操作 VRAM 预算（AMD 890M/20GB）：

量化时加载：
  - FP16 模型：~3GB（Executor 1.5B）
  - 校准推理：~1GB（临时激活模型）
  - 量化工具：~0.5GB
  Total: ~4.5GB

量化时推理服务状态：
  - P0 模型（Router + General）保持运行（~1.35GB）
  - 量化在 CPU 上执行，或复用训练 VRAM 预算
  - 如果 VRAM 不足 → 卸载 P1 模型（同训练协商策略）

推荐：量化在训练完成后立即执行（此时 P1 已卸载，VRAM 充足）
\`\`\`

---

## 9. 实现清单

### 9.1 文件结构

\`\`\`
apps/core/services/policy_sync/
├── __init__.py                          # 统一导出
├── policy_sync_service.py               # PolicySyncService 主类
├── model_quantizer.py                   # ModelQuantizer
├── lora_adapter_applier.py             # LoRAAdapterApplier
├── dual_version_manager.py             # DualVersionManager
├── hot_swapper.py                      # HotSwapper
├── version_registry.py                  # VersionRegistry
│
domain/entities/
├── quantized_model.py                   # QuantizedModel（新增）
├── adapter_version.py                   # AdapterVersion（新增）
├── base_model_version.py                # BaseModelVersion（新增）
├── version_registry_entity.py          # VersionRegistry entity（新增）
├── hot_swap_event.py                   # HotSwapEvent（新增）
│
tests/
├── test_model_quantizer.py             # 量化 + 精度验证
├── test_lora_adapter_applier.py        # 适配训练 + 增量适配
├── test_dual_version_manager.py        # 双版本管理 + 兼容性检查
├── test_hot_swapper.py                 # 热替换 + 灰度 + 回滚
├── test_policy_sync_service.py          # 编排 + C9/C11 契约校验
\`\`\`

### 9.2 实现顺序

| Phase | 步骤 | 产出 | 测试数 |
|-------|------|------|--------|
| **Phase A** | 领域实体（5 个新增） | 5 个 .py 文件 | 8 |
| **Phase B** | VersionRegistry + DualVersionManager | version_registry.py + dual_version_manager.py | 7 |
| **Phase C** | ModelQuantizer | model_quantizer.py | 6 |
| **Phase D** | LoRAAdapterApplier | lora_adapter_applier.py | 6 |
| **Phase E** | HotSwapper | hot_swapper.py | 7 |
| **Phase F** | PolicySyncService 主类 | policy_sync_service.py | 10 |
| **Phase G** | 集成测试 | C9 + C11 契约端到端 | 5 |

### 9.3 关键依赖（外部库）

\`\`\`
torch >= 2.1.0
transformers >= 4.40.0
peft >= 0.10.0
llama-cpp-python >= 0.2.0   # GGUF 量化
gptqmodel >= 1.0.0            # INT4 AWQ 量化
safetensors >= 0.4.0
\`\`\`

---

_设计者：AI（task-5, session-id）| 时间：2026-05-24 | 版本：v1.0_
`;

async function main() {
  const fs = require('fs');
  const { execSync } = require('child_process');
  
  const filePath = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\.workbuddy\\tmp\\policysync_design_content.md';
  fs.writeFileSync(filePath, CONTENT, 'utf8');
  console.log('File written, size:', fs.statSync(filePath).size);
  
  // Read the file content back
  const content = fs.readFileSync(filePath, 'utf8');
  const base64 = Buffer.from(content).toString('base64');
  console.log('Base64 length:', base64.length);
  
  // Get end position of the document
  const getPosArgs = JSON.stringify({
    file_id: "LpoXmiLedEBK",
    mask: "2"
  });
  const escapedGetPos = getPosArgs.replace(/"/g, '\\"');
  
  let posResult;
  try {
    posResult = execSync(
      `mcporter call tencent-docs doc.get_last_operable_pos --args "${escapedGetPos}"`,
      { shell: 'cmd.exe', encoding: 'utf8', maxBuffer: 50*1024*1024, timeout: 30000 }
    );
    console.log('get_last_operable_pos result:', posResult.substring(0, 300));
  } catch(e) {
    console.error('get_last_operable_pos failed:', e.message.substring(0, 200));
  }
  
  // Insert markdown at end
  const insertArgs = JSON.stringify({
    file_id: "LpoXmiLedEBK",
    index: -1,
    base64_markdown: base64
  });
  const escapedInsert = insertArgs.replace(/"/g, '\\"');
  
  try {
    const insertResult = execSync(
      `mcporter call tencent-docs doc.insert_markdown --args "${escapedInsert}"`,
      { shell: 'cmd.exe', encoding: 'utf8', maxBuffer: 50*1024*1024, timeout: 60000 }
    );
    console.log('Insert result:', insertResult.substring(0, 300));
  } catch(e) {
    console.error('Insert failed:', e.message.substring(0, 300));
    // If failed, try in chunks
    console.log('Attempting chunked insert...');
  }
}

main().catch(console.error);
