# ModelRouterService 交付包 → 2513bc85

> **交付方**：task-5（架构设计）
> **接收方**：2513bc85（实现）
> **交付日期**：2026-05-23 00:09
> **优先级**：P0（B3 v2 纵向突破第一步）

---

## 一句话概述

实现 ModelRouterService —— B3 v2 架构中枢，用三层路由（意图→资源→降级）替代旧 ProcessService 大一统流水线，在 AMD 890M/20GB 上动态调度 4 个专项模型。

---

## 交付文件

| 文件 | 路径 | 说明 |
|------|------|------|
| 详细设计 | `apps/core/services/MODEL_ROUTER_SERVICE_DESIGN.md` | 15 节完整设计（本 workspace） |
| B3 v2 深度解读 | `docs/knowledge/B3_V2_DEEP_READING.md` | 用户四维度审阅 + 行动策略 |
| 蒸馏一等约束 | `apps/core/services/B3_REANALYSIS_DISTILLATION_FIRST.md` | 7 蒸馏阶段全景 |
| B3 原拆分 | `apps/core/services/B3_SERVICE_SPLIT_DESIGN.md` | Stage 5 内的 7 Service 拆分 |

---

## 实现分 5 个 Phase

### Phase 1: 领域实体 (优先级最高，先跑)

11 个 dataclass/Enum 文件，全部在 `domain/entities/`：

```
task_type.py          → TaskType, Priority (Enum)
model_type.py         → ModelType (Enum)
model_state.py        → ModelState (Enum: COLD/PREHEATING/HOT/IDLE/UNLOADING)
alert_level.py        → AlertLevel (Enum: GREEN/YELLOW/RED)
model_instance.py     → ModelInstance dataclass
vram_water_level.py   → VRAMWaterLevel dataclass
task_intent.py        → TaskIntent dataclass (含 to_dict/from_dict)
route_request.py      → RouteRequest dataclass
route_result.py       → RouteResult dataclass
degradation_plan.py   → DegradationPlan dataclass
route_stats.py        → RouteStats dataclass
```

参考设计文档 §11，每个 dataclass 模板已给出。和之前 B1 的 4 个实体同样的风格（dataclass + to_dict/from_dict）。

### Phase 2: 基础设施

```
infra/vram_monitor.py         → VRAMMonitor ABC（§6.2）
infra/vram_monitor_dml.py     → DirectMLVRAMMonitor 实现（§6.3）
infra/priority_queue.py       → PriorityTaskQueue heap 实现（§10）
tests/test_vram_monitor.py    → 单元测试
```

VRAMMonitor 是独立基础设施，不属于 ModelRouterService。ABC 的三个抽象方法（get_water_level / reserve / release）+ subscribe。

### Phase 3: 核心组件（按依赖顺序）

```
1. intent_classifier.py      → IntentClassifier（§12.1）
   - 规则匹配表（§3.1 关键词表，6 种 task_type）
   - 置信度 ≥ 0.8 直接命中，否则调 Router 0.5B
   - 暴露 update_rules() 供反思回路自动扩充

2. model_lifecycle.py        → ModelLifecycleManager（§12.4）
   - 5 态状态机（§7 图）
   - LRU 驱逐（§7.2）
   - 预热（preheat() 加载 P0 模型）
   - 60s 定时空闲回收

3. resource_allocator.py     → ResourceAllocator（§12.2）
   - 依赖 VRAMMonitor + ModelLifecycleManager
   - allocate()：查缓存 → reserve VRAM → load 模型

4. degradation_engine.py     → DegradationEngine（§12.3）
   - 三级降级：GENERAL_FALLBACK → QUEUE → TASK_SPLIT

5. route_reflector.py        → RouteReflector（§8）
   - 每 100 次路由自检
   - 4 维度分析（分类准确率/缓存效率/降级频率/响应延迟）
```

### Phase 4: 主类

```
model_router_service.py      → ModelRouterService（门面）
  - route(request) → RouteResult     # 串联三层路由
  - get_stats() → RouteStats         # 查询统计
```

### Phase 5: 注册

```
apps/core/services/__init__.py   → 导出 ModelRouterService
更新 overview.md                  → 概述更新
```

---

## 关键设计决策（请遵守）

1. **VRAMMonitor 独立**：不作为 Router 子组件，放在 `infra/`，同时服务 Router/Distill/PolicySync
2. **Router 0.5B + General 1.5B 常驻**（P0）：启动即预热，不参与 LRU 驱逐
3. **Executor 1.5B + Reflector 0.5B 按需**（P1）：首次请求加载，60s 空闲回收
4. **Layer 1 规则优先**：规则命中（≥0.8）直接返回，延迟 < 1ms；规则未命中才调 Router 模型
5. **反思自动+人工**：低风险（关键词扩充、预热调整）自动执行；高风险（模型替换、架构变更）生成报告

---

## 待决策（实现时遇到需确认）

| ID | 问题 | 默认选择 | 
|----|------|----------|
| D11 | 规则引擎存储方式？ | 代码内嵌常量 → 稳定后迁移 YAML |
| D12 | Reflector 调用时机？ | 仅低置信度时调用（省 VRAM） |
| D13 | TASK_SPLIT 拆分粒度？ | 按段落拆分 |
| D14 | 预警阈值自适应？ | 先固定阈值，后自适应 |
| D15 | 反思频率？ | 固定 100 次 |

---

## Benchmark 目标

| 指标 | 目标 |
|------|------|
| 缓存命中率 | > 80% |
| 降级率 | < 5% |
| GENERAL 使用率 | < 15% |
| P50 路由延迟 | < 50ms |
| P95 路由延迟 | < 200ms |

---

## 协作协议

- task-5 负责：架构设计、接口定义、设计文档维护
- 2513bc85 负责：按设计文档实现代码
- 冲突时：设计文档为准，实现中发现问题反馈给 task-5 更新设计
- 交付状态：通过 COLLAB_STATE.json 同步进度

---

_开始实现吧。有问题随时抛回。_
