# B3 v2 架构健康度评估报告

> **评估框架**：Well-Architected 六支柱（映射到软件架构维度）
> **评估对象**：B3 v2 5 Service 蒸馏管道架构
> **评估范围**：ModelRouterService + DataQualityService + DistillationService + PolicySyncService + FeedbackService
> **数据来源**：设计文档（`MODEL_ROUTER_SERVICE_DESIGN.md` + `B3_V2_CROSS_SERVICE_DESIGN.md`）
> **评估人**：ArchQ（task-5）
> **评估时间**：2026-05-23 22:04
> **声明**：本评估仅基于设计文档分析，不涉及云资源扫描数据

---

## 总览：六支柱健康度

| 支柱 | 评分 | 状态 | 一句话 |
|------|------|------|--------|
| 🔧 卓越运营 | **7.0/10** | 🟡 良好 | 监控埋点充分，缺乏运维自动化与统一日志 |
| 🛡️ 安全 | **3.0/10** | 🔴 严重不足 | 设计层面完全空白，无任何安全机制 |
| 🔄 可靠性 | **7.5/10** | 🟡 良好 | 降级和恢复路径清晰，单点故障未解决 |
| ⚡ 性能效率 | **8.5/10** | 🟢 优秀 | 专项模型+路由+缓存+Batch设计完整 |
| 💰 成本优化 | **8.0/10** | 🟢 优秀 | VRAM预算精密，数据精选策略成熟 |
| 🌱 可持续性 | **7.0/10** | 🟡 良好 | 契约清晰、版本管理到位，测试策略缺失 |

**综合评分：6.8/10** — 架构骨架健康，但安全性是 P0 缺陷，可靠性和运维存在可弥补短板。

---

## 一、🔧 卓越运营（Operational Excellence）— 7.0/10 🟡

### 已具备的能力

| 能力 | 实现方式 | 质量 |
|------|----------|------|
| 路由监控 | `RouteStats`（total_routes, cache_hits, degradations, p50/p95） | ✅ 完善 |
| 反思自检 | `RouteReflector` 每 100 次路由自检（4 维度） | ✅ 设计清晰 |
| VRAM 告警 | `VRAMMonitor` 三层预警（GREEN/YELLOW/RED）+ 订阅机制 | ✅ 架构正确 |
| 反馈统计 | `FeedbackStats`（BadCase 分布、趋势、根因分析） | ✅ 结构化 |
| 蒸馏进度 | `DistillationJobStatus`（epoch/progress/estimated_remaining） | ✅ 可观测 |
| 数据质量 | `DataQualityStats`（filter_ratio, entropy_distribution） | ✅ 完善 |

### 缺失与风险

| # | 风险项 | 影响 | 优先级 |
|---|--------|------|--------|
| **OE-1** | **无结构化日志策略** | 跨 Service 调用链无法追踪，故障定位靠猜 | 🔴 P0 |
| **OE-2** | **无健康检查端点** | PipelineOrchestrator 无法感知下游 Service 是否存活 | 🔴 P0 |
| **OE-3** | **无分布式追踪** | 一个请求经过 Router → Process → Feedback → DataQuality 全链路，没有 trace_id 串联 | 🟡 P1 |
| **OE-4** | **反思回路阈值硬编码** | `check_interval=100` 写死在构造函数，不可热更新 | 🟢 P2 |
| **OE-5** | **无运维 API** | 没有触发蒸馏、查询状态、手动降级的对外接口 | 🟡 P1 |
| **OE-6** | **VRAMMonitor 告警仅内存通知** | 三级预警依赖 subscriber callback，如果 callback 失败 → 静默丢失 | 🟡 P1 |

### 建议

```
Phase 1（本周）: 为所有 Service 加统一 health check 接口 + request_id 追踪
Phase 2（本月）: 结构化日志（JSON Lines）+ 日志级别规范
Phase 3（本季）: 运维 API + 反思阈值可配置化
```

---

## 二、🛡️ 安全（Security）— 3.0/10 🔴

### 已具备的能力

| 能力 | 状态 |
|------|------|
| 输入验证 | IntentClassifier 对输入做关键词匹配，但无任何恶意输入防御 |
| 其他所有安全维度 | **完全空白** |

### 缺失与风险（全部 P0）

| # | 风险项 | 影响 |
|---|--------|------|
| **SE-1** | **无认证机制** | 任何调用方可以直接调用 ModelRouterService.route()，无身份验证 |
| **SE-2** | **无授权机制** | 蒸馏训练、模型热替换、版本回滚等敏感操作无权限控制 |
| **SE-3** | **无 Prompt 注入防御** | UserRequest 直接传给学生模型推理，无注入检测 |
| **SE-4** | **模型文件无完整性校验** | `DeploymentReadyModel.path` 指向磁盘文件，无 checksum 验证 |
| **SE-5** | **无密钥管理** | Teacher 模型 API key（如调用外部 API）存储方式未定义 |
| **SE-6** | **蒸馏数据无隐私保护** | `TeacherBehaviorLog` 记录完整输入输出，可能包含敏感信息 |
| **SE-7** | **BadCaseExport 无脱敏** | 包含 original_input / original_output / expected_output 明文 |

### 严重性评估

安全是**当前架构的最大短板**。以当前设计直接部署，面临以下场景：

- 任意调用方可以触发蒸馏训练 → VRAM 耗尽 → 推理服务瘫痪
- 恶意 Prompt 注入 → 学生模型学习错误行为 → 闭环放大
- 模型文件被替换 → 热加载恶意模型 → 输出不可控

### 建议

```
Phase 1（本周，不可跳过）:
  - 最小权限：蒸馏/版本变更操作加 token 认证
  - Prompt 注入检测：规则过滤（注入模式关键词）+ 长度/特殊字符限制
  - 模型文件 SHA256 校验

Phase 2（本月）:
  - RBAC 三级角色（Admin/Operator/Viewer）
  - 数据脱敏管道（TeacherBehaviorLog/BadCaseExport）
  - 密钥管理（环境变量 / Secret Manager）
```

---

## 三、🔄 可靠性（Reliability）— 7.5/10 🟡

### 已具备的能力

| 能力 | 实现方式 | 质量 |
|------|----------|------|
| 故障降级 | `DegradationEngine` 三级（GENERAL_FALLBACK → QUEUE → TASK_SPLIT） | ✅ 设计完善 |
| VRAM 保护 | `VRAMMonitor.reserve()` 防止 OOM，RED 级别拒绝入队 | ✅ 核心守护 |
| 模型生命周期 | `ModelLifecycleManager` 状态机（COLD→HOT→IDLE→UNLOADING） | ✅ 状态清晰 |
| 版本回滚 | `PolicySyncService.rollback_version()` 支持按模型类型独立回滚 | ✅ 灵活 |
| 反思闭环 | 每 100 次路由自检，低风险自动修正 | ✅ 持续改进 |
| LRU 驱逐 | P0 模型不可驱逐，P1 按 last_used 排序 | ✅ 正确设计 |

### 缺失与风险

| # | 风险项 | 影响 | 优先级 |
|---|--------|------|--------|
| **RE-1** | **ModelRouterService 是单点故障** | Router 宕机 → 所有推理服务中断，无冗余路由节点 | 🔴 P0 |
| **RE-2** | **VRAMMonitor 无持久化状态** | 进程重启后 `self._allocations` 丢失，已加载模型映射断裂 | 🔴 P0 |
| **RE-3** | **无重试机制** | Layer 2 资源分配失败直接降级，没有短暂重试 | 🟡 P1 |
| **RE-4** | **PriorityTaskQueue 无持久化** | 排队中的任务在进程重启后丢失 | 🟡 P1 |
| **RE-5** | **闭环回路无断路器** | BadCaseExport → DataQuality → Distillation 链路上如果某步骤失败，没有重试/跳过/告警策略 | 🟡 P1 |
| **RE-6** | **60s 空闲回收可能引起抖动** | 请求间隔刚好 >60s → 模型频繁加载/卸载 → 延迟波动 | 🟡 P1 |
| **RE-7** | **蒸馏训练失败无回退** | `DistillationResult.status=FAILED` 后没有清理/回滚策略 | 🟢 P2 |
| **RE-8** | **无灾备/跨节点设计** | 所有模型、数据、状态都在单节点，无可恢复性设计 | 🟡 P1 |

### 关键架构反模式：ModelRouterService 单点

```
当前:
  所有请求 → ModelRouterService（唯一） → 下游

风险:
  Router 进程崩溃 → 整个 MetaCognitionAI 系统不可用
  RTO = 进程重启时间（可能 30s+）
  RPO = 内存队列中所有等待任务
```

### 建议

```
Phase 1（本周）:
  - VRAMMonitor 状态持久化（JSON 文件 / SQLite）
  - 蒸馏失败回滚策略

Phase 2（本月）:
  - Router 多实例 + 负载均衡（最简单：round-robin）
  - 闭环回路断路器 + 重试
  - PriorityTaskQueue 持久化

Phase 3（本季）:
  - 动态空闲超时（基于历史请求频率自适应）
  - 跨节点灾备规划
```

---

## 四、⚡ 性能效率（Performance Efficiency）— 8.5/10 🟢

### 已具备的能力

| 能力 | 实现方式 | 质量 |
|------|----------|------|
| 专项模型 | 4 个模型按任务意图路由（Router 0.5B / Executor 1.5B / Reflector 0.5B / General 1.5B） | ✅ 核心优化 |
| 模型缓存 | Layer 2 缓存命中检查，预热 P0 常驻 | ✅ 减少加载延迟 |
| 优先级排队 | `PriorityTaskQueue`（heapq），HIGH 可插队 | ✅ 关键路径优先 |
| VRAM 预算 | 峰值 2.72GB / 剩余 17.28GB，精确预算表 | ✅ 精密控制 |
| 规则优先 | Layer 1 规则匹配延迟 < 1ms，Router 模型降级 ~50ms | ✅ 快路径优化 |
| 量化压缩 | Q4_K_M 量化（3GB → 1GB），QLoRA ~2GB | ✅ 空间换效率 |
| Benchmark | 完整的 8 项指标（命中率/降级率/延迟/准确率等） | ✅ 可量化 |

### 缺失与风险

| # | 风险项 | 影响 | 优先级 |
|---|--------|------|--------|
| **PE-1** | **Batching 未实现** | `max_batch_size` 定义了但代码未体现，并发请求串行处理 | 🟡 P1 |
| **PE-2** | **无异步流水线** | 路由 → 执行 → 反思 全程同步，阻塞等待 | 🟡 P1 |
| **PE-3** | **缓存策略简单** | 仅检查模型是否加载，无推理结果缓存（相同输入重复推理） | 🟢 P2 |
| **PE-4** | **Layer 2 无排队预测** | 不预判等待时间，用户看不到 ETA | 🟢 P2 |

### 建议

```
Phase 1（本月）:
  - General 1.5B 的 Batch 推理（max_batch_size=8 已定义）
  - Router → Process → Reflect 异步化（asyncio / threading）

Phase 2（本季）:
  - 推理结果 LRU 缓存（输入 hash → 输出）
  - 队列等待 ETA 预估
```

---

## 五、💰 成本优化（Cost Optimization）— 8.0/10 🟢

### 已具备的能力

| 能力 | 实现方式 | 质量 |
|------|----------|------|
| VRAM 精细管理 | 预算表精确到 MB，三级预警 | ✅ 核心能力 |
| 空闲回收 | 60s 无请求自动卸载 P1 模型 | ✅ 自动资源释放 |
| LRU 驱逐 | 按 last_used 排序，不驱逐 P0 | ✅ 智能策略 |
| 数据精选 | entropy_filter 剔除 80% 冗余数据 | ✅ 训练成本优化 |
| 共享基础设施 | VRAMMonitor 多 Service 共用 | ✅ 减少重复 |
| 量化压缩 | Q4_K_M / INT4 减少模型体积 | ✅ 降低 VRAM 需求 |

### 缺失与风险

| # | 风险项 | 影响 | 优先级 |
|---|--------|------|--------|
| **CO-1** | **无资源使用计量** | 不知道每个请求、每个模型的实际 VRAM 分钟消耗 | 🟡 P1 |
| **CO-2** | **无闲置成本评估** | P0 模型常驻 1.35GB，但没有评估这份"固定支出"的 ROI | 🟢 P2 |
| **CO-3** | **蒸馏训练无成本预估** | 蒸馏启动前不报告"本次蒸馏预计消耗 X MB·小时" | 🟢 P2 |

### 建议

```
Phase 1（本月）:
  - RouteStats 新增 per_model_vram_seconds 字段
  - 蒸馏训练启动前打印 VRAM 预估
```

---

## 六、🌱 可持续性（Sustainability）— 7.0/10 🟡

### 已具备的能力

| 能力 | 实现方式 | 质量 |
|------|----------|------|
| 清晰契约 | 13 条跨 Service 接口契约（C7-C13 + C1-C6） | ✅ 解耦基础 |
| 版本管理 | 双版本体系（基础模型 + LoRA 适配器独立版本） | ✅ 可演进 |
| 领域实体 | 18 个新增 dataclass/Enum，结构化数据传递 | ✅ 类型安全 |
| 阶段依赖 | 6 Phase 实现顺序（A→F），依赖关系图清晰 | ✅ 可增量交付 |
| 待决策清单 | 12 个待决策事项（D11-D15 + D21-D27）均标注默认选择 | ✅ 不阻塞实现 |

### 缺失与风险

| # | 风险项 | 影响 | 优先级 |
|---|--------|------|--------|
| **SU-1** | **无测试策略** | 两份设计文档均未定义单元测试/集成测试/Benchmark 测试的覆盖目标 | 🔴 P0 |
| **SU-2** | **无文档标准** | 设计文档已产出，但代码级文档（docstring 规范、API 文档生成）未定义 | 🟡 P1 |
| **SU-3** | **双版本体系的版本冲突策略未定义** | 基础模型 v2.0 是否兼容 LoRA v1.x？不兼容时如何处理？ | 🟡 P1 |
| **SU-4** | **EntropyFilter/BadCaseClassifier 提取后旧代码清理策略缺失** | 从 `distillation/` 提取到 Service 后，旧位置代码是删除/废弃标记/保留？ | 🟢 P2 |
| **SU-5** | **18 个新领域实体的序列化格式未统一** | 部分有 `to_dict/from_dict`，部分没有，没有统一的 `Serializable` 基类 | 🟢 P2 |

### 建议

```
Phase 1（本周）:
  - 测试策略：单元测试覆盖率 > 80%，集成测试覆盖 13 条跨 Service 契约
  - docstring 规范（Google Style）

Phase 2（本月）:
  - 版本兼容矩阵
  - 旧代码 deprecation 计划
  - 统一 Serializable ABC
```

---

## 架构风险总览（按优先级排序）

| # | 风险 | 支柱 | 严重度 | 一句话 |
|---|------|------|--------|--------|
| 🔴 **R1** | **安全全面空白**（无认证/授权/注入防御/加密） | 🛡️ 安全 | **P0 紧急** | 7 项安全缺失，是当前最大短板 |
| 🔴 **R2** | **ModelRouterService 单点故障** | 🔄 可靠性 | **P0 紧急** | Router 宕机 = 系统瘫痪，RTO 30s+ |
| 🔴 **R3** | **无健康检查 + 无追踪日志** | 🔧 卓越运营 | **P0 紧急** | 故障不可感知、不可定位 |
| 🔴 **R4** | **VRAMMonitor 状态不持久** | 🔄 可靠性 | **P0 紧急** | 重启后已分配 VRAM 映射丢失 |
| 🔴 **R5** | **无测试策略** | 🌱 可持续性 | **P0 紧急** | 5 Service 无任何质量保障 |
| 🟡 **R6** | **闭环回路无断路器** | 🔄 可靠性 | P1 重要 | Feedback→Distillation 链路上失败不可控 |
| 🟡 **R7** | **60s 空闲回收抖动** | 🔄 可靠性 | P1 重要 | 请求间隔 >60s 时频繁加载/卸载 |
| 🟡 **R8** | **Batching 未实现** | ⚡ 性能效率 | P1 重要 | 并发请求串行处理 |
| 🟡 **R9** | **无运维 API** | 🔧 卓越运营 | P1 重要 | 蒸馏/回滚等操作只能通过代码触发 |
| 🟡 **R10** | **无异步流水线** | ⚡ 性能效率 | P1 重要 | 全链路同步阻塞 |
| 🟢 **R11** | **推理结果无缓存** | ⚡ 性能效率 | P2 优化 | 相同输入重复推理 |
| 🟢 **R12** | **无资源计量** | 💰 成本优化 | P2 优化 | 不知道谁用了多少 VRAM |

---

## 优化路线图

### 阶段 1：止血（本周，P0）

1. **安全最小集**：token 认证 + Prompt 注入防御 + 模型文件 SHA256
2. **Health Check**：每个 Service 加 `/health` 接口
3. **Request ID**：全链路 trace_id 追踪
4. **VRAMMonitor 持久化**：JSON/SQLite 存储分配状态
5. **测试策略声明**：单元测试 80%+，集成测试覆盖 13 条契约

### 阶段 2：加固（本月，P1）

6. **Router 多实例**：至少 2 个 Router 实例 + round-robin
7. **闭环断路器**：BadCaseExport → DataQuality 链路重试+熔断
8. **自适应空闲回收**：基于历史请求频率动态调整超时
9. **Batching 实现**：General 1.5B 批量推理
10. **运维 API**：触发蒸馏/查询状态/手动降级
11. **异步化**：Router → Process → Reflect 异步流水线

### 阶段 3：精益（本季，P2）

12. **推理结果缓存**
13. **资源计量与成本归因**
14. **版本兼容矩阵**
15. **旧代码 deprecation 计划**

---

_评估完成。以上所有分析和建议均基于已完成的 B3 v2 设计文档，不包含编造的云资源数据。_
_ArchQ（task-5）| 2026-05-23 22:04_
