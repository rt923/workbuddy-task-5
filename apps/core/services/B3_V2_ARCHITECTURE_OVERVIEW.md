# B3 V2 架构总览 — 5 Service 蒸馏链路全景图

> 版本: 1.0 | 日期: 2026-06-09 | 状态: 设计阶段 100% 完成，ModelRouterService 实现完成
> 项目: active_meta_cognition (主动式元认知AI系统)

---

## §1 设计哲学

B3 V2 采用**蒸馏一等约束**架构——从系统设计第一天起，知识蒸馏不是可选优化，而是架构存在的基石。所有 Service 围绕"从 Teacher 模型向 Student 模型搬运能力"这一核心目标组织。

三大设计原则：

1. **专项优于全能** — 4 个专项小模型 (0.5B/1.5B) 替代 1 个通用大模型，按任务意图路由
2. **闭环即架构** — 反馈回路不是补丁，是蒸馏管道的呼吸机制：BadCase → 数据精选 → 再蒸馏 → 部署
3. **VRAM 即货币** — 20GB VRAM 是最稀缺资源，所有设计决策必须通过 VRAM 预算审计

---

## §2 架构全景图

```
┌─────────────────────────────────────────────────────────────────────┐
│                        用户请求 (UserRequest)                        │
└───────────────────────────┬─────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────────────┐
│                     ModelRouterService (Stage 5)                     │
│  ┌──────────────┐   ┌───────────────┐   ┌───────────────────┐      │
│  │IntentClassify │→│ResourceAllocate│→│DegradationEngine   │      │
│  │(Layer 1 意图) │   │(Layer 2 资源) │   │(Layer 3 降级)     │      │
│  └──────────────┘   └───────────────┘   └───────────────────┘      │
│         │                    │                     │                │
│         ▼                    ▼                     ▼                │
│  TaskIntent          RouteResult          DegradationPlan           │
│  (路由意图)           (分配结果)            (降级策略)               │
└───────┬──────────────────────┬──────────────────────┬───────────────┘
        │                      │                      │
        ▼                      ▼                      ▼
   ┌─────────┐          ┌───────────┐          ┌───────────┐
   │ Router   │          │ Executor   │          │ Reflector │
   │ 0.5B P0  │          │ 1.5B P1   │          │ 0.5B P1   │
   └─────────┘          └───────────┘          └───────────┘
   (常驻~350MB)         (按需~1GB)             (按需~350MB)
        │                      │                      │
        └──────────┬───────────┘                      │
                   ▼                                  │
            ProcessResult                             │
                   │                                  │
                   ▼                                  ▼
┌─────────────────────────────────────────────────────────────────────┐
│                      FeedbackService (Stage 6)                       │
│  ┌──────────────────┐  ┌───────────────┐  ┌────────────────────┐   │
│  │BadCaseDetector    │→│LoopRouter     │→│ClosedLoopCoordinator│   │
│  │(P1~P3 优先级检测)│  │(3回路路由)    │  │(6态状态机)          │   │
│  └──────────────────┘  └───────────────┘  └────────────────────┘   │
│         │                     │                      │              │
│         ▼                     ▼                      ▼              │
│  HUMAN_REJECTED        OVERCONFIDENT         TRADE_OFF_ANOMALY     │
│  (快速闭环,分钟级)     (完整闭环,小时级)     (实验性,默认关闭)      │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ C13 闭环桥接
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    DataQualityService (Stage 0-1)                    │
│  ┌──────────────┐   ┌──────────────┐   ┌──────────────────┐       │
│  │capture()     │→│EntropyFilter  │→│BadCaseClassifier  │       │
│  │(全量记录)    │   │(4策略筛选)   │   │(3类分类)          │       │
│  └──────────────┘   └──────────────┘   └──────────────────┘       │
│         │                                            │              │
│         ▼                                            ▼              │
│  TeacherBehaviorLog                           BadCaseType           │
│  (含output_logits~1.5MB/条)                    权重映射             │
│         │                                            │              │
│         └──────────────────┬─────────────────────────┘              │
│                            ▼                                        │
│                     CuratedDataset                                  │
│                  (精选训练数据集)                                    │
└───────────────────────────────┬─────────────────────────────────────┘
                                │ C7 契约
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│                   DistillationService (Stage 2)                      │
│  ┌───────────────┐  ┌───────────────┐  ┌───────────────────┐      │
│  │RouterDistiller │  │ExecutorDistill│  │ReflectorDistiller │      │
│  │KL(T=2,α=0.7)  │  │WeightedCE     │  │MSE Value          │      │
│  └───────────────┘  └───────────────┘  └───────────────────┘      │
│         │                    │                      │              │
│         ▼                    ▼                      ▼              │
│  Router 0.5B          Executor 1.5B          Reflector 0.5B       │
│  Student模型          Student模型            Student模型           │
│         │                    │                      │              │
│         └────────────────────┼──────────────────────┘              │
│                              ▼                                      │
│                   DeploymentReadyModel × 3                          │
│              (含 LoRA adapter + 配置元数据)                          │
│                                                                      │
│  QLoRA: rank=16, α=32, 4-bit NF4, batch=4, grad_accum=2           │
│  VRAM: 训练 ~7.4GB (推理降级时)                                     │
│  OOM: batch 4→2→1 自动降级 + gradient_accumulation 补偿            │
└───────────────────────────────┬─────────────────────────────────────┘
                                │ C9 契约
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│                   PolicySyncService (Stage 3-4)                      │
│  ┌──────────────┐   ┌────────────────┐   ┌─────────────────┐      │
│  │ModelQuantizer │→│LoRAAdapterAppl │→│DualVersionManager│      │
│  │(INT4量化)     │   │(领域适配训练)  │   │(双版本管理)      │      │
│  └──────────────┘   └────────────────┘   └─────────────────┘      │
│         │                    │                      │              │
│         ▼                    ▼                      ▼              │
│  QuantizedModel       AdapterVersion         BaseModelVersion      │
│  (Q4_K_M ~1GB)        (领域适配)              (蒸馏产出)           │
│         │                    │                      │              │
│         └────────────────────┼──────────────────────┘              │
│                              ▼                                      │
│  ┌──────────────────────────────────────────┐                      │
│  │           HotSwapper                      │                      │
│  │  immediate: 原子切换(紧急修复)            │                      │
│  │  canary: 10%→50%→100%灰度(版本晋升)      │                      │
│  └──────────────────────────────────────────┘                      │
│                                                                      │
│  量化: Q4_K_M, KL≤0.03验收, FP16 3GB→INT4 1GB (压缩率66%)        │
│  适配: rank=8, α=16, 1 epoch, lr=1e-5, 500~2000条领域样本         │
│  三模型量化后合计: ~1.7GB (Router 350MB + Executor 1GB + Ref 350MB)│
└───────────────────────────────┬─────────────────────────────────────┘
                                │ 模型注册 + 热替换
                                ▼
                        ModelRouterService
                        (模型版本更新)
```

---

## §3 6 Stage 数据流

```
Stage 0          Stage 1           Stage 2          Stage 3-4         Stage 5         Stage 6
━━━━━━━━        ━━━━━━━━          ━━━━━━━━         ━━━━━━━━━━        ━━━━━━━━        ━━━━━━━━
捕获             筛选              蒸馏              量化+部署         路由执行         反馈闭环

UserRequest      TeacherBehavior   CuratedDataset   DeploymentReady  RouteResult     BadCaseExport
+ TeacherOutput  Log (全量)        (精选)           Model × 3        +ProcessResult  (3类)

DataQuality      DataQuality       Distillation     PolicySync       ModelRouter     Feedback
Service          Service           Service          Service          Service         Service
  │                │                 │                │                │                │
  │ capture()      │ curate()        │ distill()      │ register()     │ route()        │ evaluate()
  │                │                 │                │ +quantize()    │ +execute()     │ +enrich()
  │                │                 │                │ +adapt()       │                │
  ▼                ▼                 ▼                ▼                ▼                ▼
BehaviorLog      CuratedDataset    ReadyModel       VersionedModel   ProcessResult   ClosedLoop
(~1.5MB/条)      (top 20%)         +LoRA adapter    +HotSwap         (用户可见)       → 再蒸馏
                                                    +Canary
```

**闭环路径**: Stage 6 → Stage 1 (C13) → Stage 2 → Stage 3-4 → Stage 5

---

## §4 接口契约清单

7 条跨 Service 契约，是系统集成的唯一可信来源：

| 编号 | 方向 | 接口 | 输入 | 输出 | 性质 |
|------|------|------|------|------|------|
| **C7** | DataQuality → Distillation | `distill(dataset, config)` | CuratedDataset, DistillationConfig | DistillationResult | 同步，阻塞训练 |
| **C8** | Distillation → PolicySync | `register_model(model)` | DeploymentReadyModel | version_id | 异步，注册即返回 |
| **C9** | PolicySync → ModelRouter | `get_active_version(type)` | ModelType | DeploymentReadyModel | 同步，缓存热路径 |
| **C10** | ModelRouter → Process | `execute(task_intent, ctx)` | TaskIntent, dict | ProcessResult | 同步，核心路径 |
| **C11** | Process → Feedback | `evaluate(process_result)` | ProcessResult | BadCaseExport \| None | 异步，不阻塞 |
| **C12** | ModelRouter → Feedback | `evaluate(route, process)` | RouteResult, ProcessResult | BadCaseExport \| None | 异步，不阻塞 |
| **C13** | **Feedback → DataQuality** | `enrich_bad_case(bad_case)` | BadCaseExport | CuratedDataset | **闭环关键路径** |

**C13 闭环条件**（触发完整蒸馏链路）：
- BadCase 累积 ≥ 50 条
- 信息密度偏移 > 15%
- 路由准确率 < 85%
- 新领域数据 ≥ 200 条

---

## §5 领域实体总览

5 Service 共引入 **25 个新增领域实体** + **7 个复用实体** = **32 个**

### 复用实体（来自 ModelRouterService 基础层）

| 实体 | 类型 | 来源 |
|------|------|------|
| TaskType / Priority | Enum | 基础 |
| ModelType | Enum | 基础 |
| ModelState | Enum (5态) | 基础 |
| AlertLevel | Enum | 基础 |
| ModelInstance | Dataclass | 基础 |
| VRAMWaterLevel | Dataclass | 基础 |
| RouteResult | Dataclass | 基础 |

### 新增实体按 Service 分布

| Service | 新增实体数 | 关键实体 |
|---------|-----------|---------|
| DataQuality | 6 | TeacherBehaviorLog, CuratedDataset, CuratedSample, FilterStrategy, BadCaseType, DataQualityStats |
| Distillation | 5 | DistillationConfig, DistillationResult, DeploymentReadyModel, DistillationJobStatus, StudentEvaluation |
| PolicySync | 5 | QuantizedModel, AdapterVersion, BaseModelVersion, VersionRegistry, HotSwapEvent |
| ModelRouter | 10 | TaskIntent, ModelType, ModelState, AlertLevel, ModelInstance, VRAMWaterLevel, RouteRequest, RouteResult, DegradationPlan, RouteStats |
| Feedback | 7 | FeedbackResult, ClosedLoopTrigger, ClosedLoopStatus, LoopConfig, RuleTableUpdate, HumanFeedback, FeedbackStats |

---

## §6 VRAM 预算全景（AMD 890M / 20GB）

### 推理模式（稳态）

| 组件 | VRAM 占用 | 优先级 | 加载策略 |
|------|-----------|--------|---------|
| Router 0.5B (Q4_K_M) | ~350 MB | P0 常驻 | 启动加载 |
| General 1.5B (Q4_K_M) | ~1 GB | P0 常驻 | 启动加载 |
| Executor 1.5B (Q4_K_M) | ~1 GB | P1 按需 | 60s 空闲卸载 |
| Reflector 0.5B (Q4_K_M) | ~350 MB | P1 按需 | 60s 空闲卸载 |
| **峰值合计** | **~2.72 GB** | — | 剩余 17.28 GB |

### 训练模式（推理降级）

| 阶段 | VRAM 占用 | 说明 |
|------|-----------|------|
| 卸载 P1 模型 | 回收 ~1.35 GB | Executor + Reflector |
| 基座 4-bit 量化 | ~1 GB | Qwen2.5-1.5B NF4 |
| LoRA adapter | ~0.1 GB | rank=16 |
| Optimizer (8-bit AdamW) | ~4 GB | bitsandbytes |
| Activations | ~2 GB | gradient_accumulation=2 |
| Teacher logits cache | ~0.3 GB | 预计算，只读 |
| **训练合计** | **~7.4 GB** | 剩余推理 P0: ~12.6 GB ✅ |

### 量化模式

| 阶段 | VRAM 占用 | 说明 |
|------|-----------|------|
| FP16 源模型 | ~3 GB | 1.5B 模型 |
| 校准数据 | ~1 GB | 128 样本 |
| 工具开销 | ~0.5 GB | llama.cpp / GPTQModel |
| **量化合计** | **~4.5 GB** | 建议训练后立即执行 |

### VRAM 仲裁优先级

```
INFERENCE_P0 (0) — Router + General: 不可驱逐
INFERENCE_P1 (1) — Executor + Reflector: 按需加载/卸载
TRAINING (2)      — 蒸馏/LoRA 训练: 可被 P0 抢占
BACKGROUND (3)    — 后台量化/评估: 最低优先
```

### 三层水位预警

| 级别 | 阈值 | 动作 |
|------|------|------|
| 🟢 GREEN | 剩余 > 50% | 正常调度 |
| 🟡 YELLOW | 剩余 20-50% | 停止预热，优先缓存 |
| 🔴 RED | 剩余 < 20% | 拒绝入队，卸载非 P0，仅保留 P0 |

---

## §7 降级策略全景

### ModelRouterService 3 层降级

| 层级 | 策略 | 条件 | 用户感知 |
|------|------|------|---------|
| Layer 3a | **GENERAL_FALLBACK** | 专项模型不可用，General 可用 | 质量略降，即时响应 |
| Layer 3b | **QUEUE** | General 也不可用 | 显示排队序号 |
| Layer 3c | **TASK_SPLIT** | 任务可拆分 | 分步返回 |

### FeedbackService 4 级降级

| 级别 | 能力 | 条件 |
|------|------|------|
| Level 0 | 全功能 (3 回路 + 闭环 + 统计) | 正常 |
| Level 1 | 无闭环 (仅记录不导出) | DataQuality 不可用 |
| Level 2 | 仅统计 (记录 FeedbackResult) | 3 回路不可用 |
| Level 3 | 完全降级 (跳过 evaluate) | Feedback 自身异常 |

### DistillationService OOM 恢复

| 尝试 | batch_size | gradient_accumulation | 说明 |
|------|-----------|----------------------|------|
| 第 1 次 | 4 | 2 | 默认配置 |
| 第 2 次 | 2 | 4 | 减半 batch，翻倍 accum |
| 第 3 次 | 1 | 8 | 最小 batch，最大 accum |
| 放弃 | — | — | batch=1 仍 OOM，记录错误 |

### PolicySyncService 热替换失败回滚

| 模式 | 失败策略 |
|------|---------|
| immediate | 原子切换失败 → 回滚到旧版本，日志告警 |
| canary | 灰度阶段异常率超标 → 自动回滚，剩余流量走旧版本 |

---

## §8 闭环机制详解

### 3 条反馈回路

| 回路 | 触发条件 | 动作 | 延迟 | 默认状态 |
|------|---------|------|------|---------|
| **回路 1: 快速闭环** | HumanFeedback.rejected | 负样本池 + IntentClassifier 规则表扩充 | 分钟级 | ✅ 启用 |
| **回路 2: 完整闭环** | confidence≥0.9 AND correct=False | logit 蒸馏损失加权 (weight 2.0→3.0) | 小时级 | ✅ 启用 |
| **回路 3: 实验闭环** | trade_off_anomaly_score≥0.3 | reward model 校准数据采集 | 小时级 | ❌ 关闭 |

### ClosedLoopCoordinator 状态机

```
IDLE → ACCUMULATING → THRESHOLD_MET → TRIGGERED → COMPLETED → COOLDOWN → IDLE
                                          │
                                     失败 → COOLDOWN(10min)
```

- 冷却期: 30min (避免频繁触发蒸馏)
- 阈值: 50 BadCase 累积
- 批量导出: 10 个/5min (C13 契约)

### 完整闭环触发链路

```
FeedbackService.evaluate()
  → BadCaseDetector.detect()           # 检测 BadCase
  → LoopRouter.route()                 # 选择回路
  → ClosedLoopCoordinator.trigger()    # 累积+触发判断
  → DataQualityService.enrich_bad_case()  # C13 桥接
  → DistillationService.distill()      # 重新蒸馏
  → PolicySyncService.register_model() # 注册新模型
  → ModelRouterService.hot_swap()      # 热替换上线
```

---

## §9 服务依赖关系矩阵

| Service ↓ 依赖 → | DataQuality | Distillation | PolicySync | ModelRouter | Feedback |
|-------------------|:-----------:|:------------:|:----------:|:-----------:|:--------:|
| **DataQuality**   | — | C7(产出) | — | — | C13(消费) |
| **Distillation**  | C7(消费) | — | C9(产出) | — | 闭环触发 |
| **PolicySync**    | — | C9(消费) | — | C11(热替换) | — |
| **ModelRouter**   | 间接 | — | C9(消费) | — | C12(产出) |
| **Feedback**      | C13(产出) | 闭环触发 | 闭环部署 | C11/C12(消费) | — |

**依赖方向**: DataQuality ← Feedback (C13 闭环) 是唯一的反向依赖，构成闭环。

**实现顺序** (按依赖拓扑):

```
Phase A: 基础设施 (VRAMMonitor, 领域实体)
Phase B: DataQualityService (无上游依赖)
Phase C: FeedbackService (依赖 DataQuality)
Phase D: DistillationService (依赖 DataQuality)
Phase E: PolicySyncService (依赖 Distillation)
Phase F: ModelRouterService (依赖 PolicySync) + 集成验证
```

---

## §10 健康度评估摘要

> 详细评估见 B3_V2_ARCHITECTURE_HEALTH_ASSESSMENT.md

| 支柱 | 评分 | 一句话 |
|------|------|--------|
| 卓越运营 | 7.0/10 | 监控充分，运维自动化缺失 |
| 安全 | 3.0/10 ⚠️ | 设计层面完全空白 |
| 可靠性 | 7.5/10 | 降级路径清晰，单点故障未解 |
| 性能效率 | 8.5/10 ✨ | 专项模型+路由+缓存完整 |
| 成本优化 | 8.0/10 ✨ | VRAM 预算精密，数据精选成熟 |
| 可持续性 | 7.0/10 | 契约清晰，测试策略缺失 |
| **综合** | **6.8/10** | |

### P0 风险 Top 5

| # | 风险 | 影响 |
|---|------|------|
| R1 | 安全全面空白 | 无认证/授权/注入防御 |
| R2 | ModelRouter 单点故障 | Router 宕机 = 系统瘫痪 |
| R3 | 无健康检查+追踪日志 | 故障不可感知不可定位 |
| R4 | VRAMMonitor 状态不持久 | 重启后映射丢失 |
| R5 | 无测试策略 | 5 Service 无质量保障 |

---

## §11 实现状态

| Service | 设计文档 | 设计行数 | 实现 | 测试 |
|---------|---------|---------|------|------|
| ModelRouterService | MODEL_ROUTER_SERVICE_DESIGN.md | ~1,348 | ✅ Phase 1-5 | 108/108 PASS |
| DataQualityService | DATA_QUALITY_SERVICE_DESIGN.md | ~1,120 | ⏳ 待启动 | — |
| DistillationService | DISTILLATION_SERVICE_DESIGN.md | ~850 | ⏳ 待启动 | — |
| PolicySyncService | POLICY_SYNC_SERVICE_DESIGN.md | ~700 | ⏳ 待启动 | — |
| FeedbackService | FEEDBACK_SERVICE_DESIGN.md | ~900 | ⏳ 待启动 | — |

**设计总行数**: ~4,918 行 (不含横向拉通/健康度/可证伪论断等分析文档)

**分析文档** (补充):

| 文档 | 行数 | 性质 |
|------|------|------|
| B3_V2_CROSS_SERVICE_DESIGN.md | ~1,200 | 横向拉通 14 节 |
| B3_V2_ARCHITECTURE_HEALTH_ASSESSMENT.md | ~400 | 健康度 6 支柱 |
| B3_V2_FALSIFIABLE_CLAIMS.md | ~900 | 36 条可证伪论断 |
| B3_V2_ARCHITECTURE_REASONING_DEEP_DIVE.md | ~1,400 | 深度因果链拆解 |

---

## §12 关键设计决策记录

| # | 决策 | 理由 | 替代方案 |
|---|------|------|---------|
| D1 | 4 专项模型替代 1 通用模型 | VRAM 效率 ×3，延迟 -60% | 单模型+动态卸载 |
| D2 | QLoRA 强制全参数训练 | 890M/20GB 不支持全参数微调 | 全参数+多 GPU |
| D3 | 3 目标函数独立训练 | 避免梯度冲突，可独立调参 | 多任务联合训练 |
| D4 | 规则优先+模型降级 | 规则延迟 <1ms vs 模型 ~50ms | 纯模型分类 |
| D5 | 60s 空闲回收 P1 | 平衡响应速度与 VRAM | 固定加载/按需冷启动 |
| D6 | INT4 强制量化 | 3 模型 FP16 需 ~9GB，INT4 仅 ~1.7GB | FP16 + 1 模型 |
| D7 | BadCase 权重 0.0 (HUMAN_REJECTED) | 负样本不学，只扩充规则表 | 负样本加权 |
| D8 | canary 灰度热替换 | 降低版本升级风险 | immediate-only |
| D9 | 冷却期 30min | 避免蒸馏链路频繁触发 | 无冷却 |
| D10 | C13 批量导出 10 个/5min | 避免数据精选服务过载 | 实时导出 |

---

## §13 Benchmark 目标

| 指标 | 目标 | 来源 Service |
|------|------|-------------|
| 缓存命中率 | > 80% | ModelRouter |
| 降级率 | < 5% | ModelRouter |
| GENERAL 使用率 | < 15% | ModelRouter |
| P50 路由延迟 | < 50ms | ModelRouter |
| P95 路由延迟 | < 200ms | ModelRouter |
| 意图分类准确率 | > 90% | ModelRouter |
| VRAM 利用率 | 60-80% | 全局 |
| 量化 KL 损失 | ≤ 0.03 | PolicySync |
| BadCase 检出率 | > 70% | Feedback |
| 闭环触发到完成 | < 2h | 全局 |
| 数据精选信息增益 | > 3× (vs 随机采样) | DataQuality |

---

## §14 文件索引

| 文件 | 路径 | 性质 |
|------|------|------|
| ModelRouterService 设计 | apps/core/services/MODEL_ROUTER_SERVICE_DESIGN.md | 详细设计 |
| DataQualityService 设计 | apps/core/services/DATA_QUALITY_SERVICE_DESIGN.md | 详细设计 |
| DistillationService 设计 | apps/core/services/DISTILLATION_SERVICE_DESIGN.md | 详细设计 |
| PolicySyncService 设计 | apps/core/services/POLICY_SYNC_SERVICE_DESIGN.md | 详细设计 |
| FeedbackService 设计 | apps/core/services/FEEDBACK_SERVICE_DESIGN.md | 详细设计 |
| 横向拉通设计 | apps/core/services/B3_V2_CROSS_SERVICE_DESIGN.md | 跨 Service 集成 |
| 健康度评估 | apps/core/services/B3_V2_ARCHITECTURE_HEALTH_ASSESSMENT.md | 质量评估 |
| 可证伪论断 | apps/core/services/B3_V2_FALSIFIABLE_CLAIMS.md | 验证框架 |
| 深度推理拆解 | apps/core/services/B3_V2_ARCHITECTURE_REASONING_DEEP_DIVE.md | 因果链分析 |
| **本文档** | apps/core/services/B3_V2_ARCHITECTURE_OVERVIEW.md | **全景总览** |
