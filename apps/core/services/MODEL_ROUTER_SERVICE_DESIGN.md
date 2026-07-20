# ModelRouterService 详细设计

> **定位**：B3 v2 架构中枢，替代旧 ProcessService 大一统流水线
> **版本**：v1.0 | **日期**：2026-05-23 | **交付**：2513bc85 实现

---

## 目录

1. [设计背景](#1-设计背景)
2. [架构定位](#2-架构定位)
3. [三层路由架构](#3-三层路由架构)
4. [专项模型注册表](#4-专项模型注册表)
5. [VRAM 预算与调度](#5-vram-预算与调度)
6. [VRAMMonitor 独立基础设施](#6-vrammonitor-独立基础设施)
7. [模型生命周期状态机](#7-模型生命周期状态机)
8. [反思回路](#8-反思回路)
9. [跨 Service 数据流契约](#9-跨-service-数据流契约)
10. [PriorityTaskQueue 优先级排队](#10-prioritytaskqueue-优先级排队)
11. [领域实体 Dataclass](#11-领域实体-dataclass)
12. [核心组件接口](#12-核心组件接口)
13. [Benchmark 目标](#13-benchmark-目标)
14. [待决策事项](#14-待决策事项)
15. [实现清单](#15-实现清单)

---

## 1. 设计背景

### 1.1 为什么需要 ModelRouterService？

旧 ProcessService 是大一统流水线：无论任务类型、无论模型负载、无论资源状态，都走同一条路径。这在以下场景下产生问题：

| 问题 | 表现 | 根因 |
|------|------|------|
| 资源浪费 | 简单分类任务也加载 7B 模型 | 无意图感知路由 |
| VRAM 溢出 | 多 Agent 并发时 OOM | 无资源感知调度 |
| 响应延迟 | 高峰期排队 30s+ | 无降级策略 |
| 模型冗余 | 一个全能模型做所有事 | 违背第一性原理（专项优于全能） |

### 1.2 与蒸馏方法论的对齐

蒸馏方法论第一性原理的核心洞察是「**任务分解蒸馏优于单个全能模型**」。ModelRouterService 将这个原则落地到推理侧：

- **蒸馏侧**（DistillationOrchestrationService）：产出多个专项学生模型
- **路由侧**（ModelRouterService）：按任务意图动态调度专项模型

两者形成「产-用」闭环。

---

## 2. 架构定位

```
                      ┌──────────────────────────────┐
                      │   PipelineOrchestrator        │
                      └──────────┬───────────────────┘
                                 │
              ┌──────────────────┼──────────────────┐
              ▼                  ▼                   ▼
     ┌────────────────┐ ┌──────────────┐ ┌──────────────────┐
     │ Stage 1-4      │ │ ModelRouter  │ │ Stage 6          │
     │ (蒸馏链路)      │ │ Service ★    │ │ (FeedbackBridge)  │
     └────────────────┘ └──────┬───────┘ └──────────────────┘
                               │
                    ┌──────────┼──────────┐
                    ▼          ▼          ▼
              ┌──────────┐ ┌────────┐ ┌──────────────┐
              │ Process  │ │Reflect │ │ MultiAgent   │
              │ Service  │ │Service │ │ Service      │
              └──────────┘ └────────┘ └──────────────┘
                               │
                    ┌──────────┴──────────┐
                    ▼                     ▼
              ┌──────────┐        ┌──────────────┐
              │  VRAM    │        │ ModelLife-   │
              │ Monitor  │        │ cycleManager │
              └──────────┘        └──────────────┘
```

**关键设计决策：**
- ModelRouterService 是 Stage 5 (MetaCognitionDeploy) 的核心组件
- VRAMMonitor 独立于 ModelRouterService，同时服务 Router/Distillation/PolicySync
- ModelLifecycleManager 是 Router 的子组件，管理 4 个专项模型的生命周期

---

## 3. 三层路由架构

```
UserRequest
    │
    ▼
┌─────────────────────────────────────────────────────┐
│ Layer 1: 意图分类 (IntentClassifier)                  │
│ ┌─────────────────┐   ┌──────────────────────────┐  │
│ │ 规则匹配引擎      │──▶│ Router 模型 (0.5B, 350MB) │  │
│ │ confidence ≥ 0.8 │   │ 降级兜底                   │  │
│ └─────────────────┘   └──────────────────────────┘  │
│ → 输出: TaskIntent (task_type, confidence)          │
└──────────────────────┬──────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────┐
│ Layer 2: 资源分配 (ResourceAllocator)                 │
│ ┌─────────────┐  ┌───────────┐  ┌───────────────┐  │
│ │ VRAMMonitor │─▶│ 缓存命中？ │─▶│ 可用→加载模型  │  │
│ │ 水位查询     │  │ 是→直接返回│  │ 不足→触发降级  │  │
│ └─────────────┘  └───────────┘  └───────────────┘  │
│ → 输出: RouteResult (model_id, from_cache, vram_used)│
└──────────────────────┬──────────────────────────────┘
                       │ (资源不足时)
                       ▼
┌─────────────────────────────────────────────────────┐
│ Layer 3: 降级策略 (DegradationEngine)                 │
│                                                     │
│ 优先级: GENERAL_FALLBACK → QUEUE → TASK_SPLIT       │
│                                                     │
│ L3.1 GENERAL_FALLBACK: 用 General 1.5B 兜底         │
│ L3.2 QUEUE: 加入优先级队列，等待资源释放              │
│ L3.3 TASK_SPLIT: 拆分子任务，分批执行                │
│                                                     │
│ → 输出: DegradationPlan (strategy, estimated_wait)   │
└─────────────────────────────────────────────────────┘
```

### 3.1 Layer 1 意图分类详情

**规则匹配引擎**（关键词表，confidence ≥ 0.8 直接命中）：

| task_type | 关键词 | 目标模型 | 优先级 |
|-----------|--------|----------|--------|
| CODE_GENERATION | 生成代码/写函数/实现 | Executor 1.5B | HIGH |
| CODE_REVIEW | 审查/检查/review/代码问题 | Reflector 0.5B | MEDIUM |
| ARCHITECTURE | 架构/设计/重构/拆分 | Executor 1.5B | HIGH |
| DEBUG | 报错/修复/调试/bug | Reflector 0.5B | HIGH |
| QUESTION | 什么是/如何/为什么/解释 | General 1.5B | LOW |
| CHAT | 闲聊/你好/天气 | General 1.5B | LOW |

**Router 模型降级逻辑**：当规则匹配 confidence < 0.8 时，调用 Router 0.5B 小模型分类。

### 3.2 Layer 2 资源分配详情

```
ResourceAllocator.allocate(task_intent) → RouteResult:
  1. VRAMMonitor.get_water_level()
  2. if model in ModelCache:
       return RouteResult(from_cache=True)
  3. required_vram = model_registry[task_intent.target_model].vram
  4. if VRAMMonitor.reserve(required_vram):
       ModelLifecycleManager.load(task_intent.target_model)
       return RouteResult(from_cache=False)
  5. else:
       return None  # 触发 Layer 3 降级
```

### 3.3 Layer 3 降级策略详情

| 策略 | 条件 | 动作 | 用户感知 |
|------|------|------|----------|
| GENERAL_FALLBACK | General 1.5B 可用 | 用通用模型代替专项模型 | 质量略降，不阻塞 |
| QUEUE | General 也不可用 | 入 PriorityTaskQueue | 显示排队序号 |
| TASK_SPLIT | 任务可拆分 | 拆分子任务逐个执行 | 分步返回结果 |

---

## 4. 专项模型注册表

**AMD 890M / 20GB VRAM 场景下的 4 个专项模型：**

| model_id | 基座 | 大小 | VRAM 占用 | 用途 | 预热优先级 |
|----------|------|------|-----------|------|-----------|
| router-0.5b | Qwen2.5-0.5B-Instruct | 0.5B | ~350MB | 意图分类兜底 | P0（常驻） |
| executor-1.5b | Qwen2.5-1.5B-Instruct | 1.5B | ~1GB | 代码生成/架构 | P1（按需） |
| reflector-0.5b | Qwen2.5-0.5B-Instruct | 0.5B | ~350MB | 代码审查/调试 | P1（按需） |
| general-1.5b | Qwen2.5-1.5B-Instruct | 1.5B | ~1GB | 通用问答/兜底 | P0（常驻） |

```python
# model_registry.py
MODEL_REGISTRY = {
    ModelType.ROUTER: ModelInstance(
        model_id="router-0.5b",
        base="Qwen2.5-0.5B-Instruct",
        vram_mb=350,
        preheat_priority=0,  # P0 常驻
        max_batch_size=1,
        supported_tasks=[TaskType.INTENT_CLASSIFICATION],
    ),
    ModelType.EXECUTOR: ModelInstance(
        model_id="executor-1.5b",
        base="Qwen2.5-1.5B-Instruct",
        vram_mb=1024,
        preheat_priority=1,  # P1 按需
        max_batch_size=4,
        supported_tasks=[TaskType.CODE_GENERATION, TaskType.ARCHITECTURE],
    ),
    ModelType.REFLECTOR: ModelInstance(
        model_id="reflector-0.5b",
        base="Qwen2.5-0.5B-Instruct",
        vram_mb=350,
        preheat_priority=1,
        max_batch_size=1,
        supported_tasks=[TaskType.CODE_REVIEW, TaskType.DEBUG],
    ),
    ModelType.GENERAL: ModelInstance(
        model_id="general-1.5b",
        base="Qwen2.5-1.5B-Instruct",
        vram_mb=1024,
        preheat_priority=0,
        max_batch_size=8,
        supported_tasks=[TaskType.QUESTION, TaskType.CHAT, TaskType.FALLBACK],
    ),
}
```

---

## 5. VRAM 预算与调度

### 5.1 预算表

| 场景 | Router | General | Executor | Reflector | 总计 | 剩余 |
|------|--------|---------|----------|-----------|------|------|
| 空闲 | 350MB | 1024MB | 0 | 0 | 1.35GB | 18.65GB |
| 代码生成 | 350MB | 1024MB | 1024MB | 0 | 2.40GB | 17.60GB |
| 代码审查 | 350MB | 1024MB | 0 | 350MB | 1.72GB | 18.28GB |
| 峰值 | 350MB | 1024MB | 1024MB | 350MB | 2.72GB | 17.28GB |

### 5.2 调度策略

```
调度优先级: HIGH > MEDIUM > LOW
队列策略:   PriorityTaskQueue (heapq 实现)
驱逐策略:   LRU (最近最少使用)
预热策略:   P0 模型启动即加载; P1 模型首次请求时加载
回收策略:   60s 空闲超时卸载 P1 模型
```

---

## 6. VRAMMonitor 独立基础设施

### 6.1 定位

VRAMMonitor 是**独立基础设施组件**，不属于 ModelRouterService，同时服务多个消费者：

- ModelRouterService：路由决策时查询水位
- DistillationService：蒸馏训练前检查资源
- PolicySyncService：策略同步时预检查

### 6.2 抽象设计 (ABC)

```python
# vram_monitor.py
from abc import ABC, abstractmethod
from enum import Enum

class AlertLevel(Enum):
    GREEN = "green"    # 剩余 > 50%，正常
    YELLOW = "yellow"  # 剩余 20-50%，警告
    RED = "red"        # 剩余 < 20%，危险

class VRAMWaterLevel:
    total_mb: int
    used_mb: int
    free_mb: int
    alert_level: AlertLevel
    timestamp: float

class VRAMMonitor(ABC):
    @abstractmethod
    def get_water_level(self) -> VRAMWaterLevel:
        """查询当前 VRAM 水位"""
        ...

    @abstractmethod
    def reserve(self, required_mb: int) -> bool:
        """预留 VRAM，成功返回 True"""
        ...

    @abstractmethod
    def release(self, allocation_id: str) -> None:
        """释放已分配的 VRAM"""
        ...

    @abstractmethod
    def subscribe(self, callback, alert_level: AlertLevel) -> str:
        """订阅水位告警，返回 subscription_id"""
        ...
```

### 6.3 DirectML 实现

```python
# vram_monitor_dml.py
class DirectMLVRAMMonitor(VRAMMonitor):
    def __init__(self, total_vram_mb: int = 20480):
        self._total = total_vram_mb
        self._allocations: dict[str, int] = {}  # allocation_id → mb
        self._subscribers: dict[str, tuple] = {}

    def get_water_level(self) -> VRAMWaterLevel:
        used = sum(self._allocations.values())
        free = self._total - used
        pct = free / self._total
        alert = (
            AlertLevel.RED if pct < 0.2
            else AlertLevel.YELLOW if pct < 0.5
            else AlertLevel.GREEN
        )
        return VRAMWaterLevel(
            total_mb=self._total,
            used_mb=used,
            free_mb=free,
            alert_level=alert,
            timestamp=time.time()
        )

    def reserve(self, required_mb: int) -> bool:
        level = self.get_water_level()
        if level.free_mb < required_mb:
            return False
        aid = str(uuid4())
        self._allocations[aid] = required_mb
        # 触发订阅回调
        self._notify(level)
        return True  # 返回 aid 通过 out 参数或返回值

    def release(self, allocation_id: str) -> None:
        self._allocations.pop(allocation_id, None)

    def _notify(self, level: VRAMWaterLevel) -> None:
        for cb, min_level in self._subscribers.values():
            if self._level_rank(level.alert_level) >= self._level_rank(min_level):
                cb(level)
```

### 6.4 三层预警

| 级别 | 阈值 | 触发动作 |
|------|------|----------|
| GREEN | 剩余 > 50% | 正常调度，无限制 |
| YELLOW | 剩余 20-50% | 停止预热新模型，优先使用缓存 |
| RED | 剩余 < 20% | 拒绝新请求入队，触发模型卸载，仅保留 P0 |

---

## 7. 模型生命周期状态机

```
    ┌──────────┐
    │  COLD    │  模型未加载，VRAM=0
    └────┬─────┘
         │ load()
         ▼
    ┌──────────┐
    │PREHEATING│  加载中，VRAM 分配中
    └────┬─────┘
         │ on_ready()
         ▼
    ┌──────────┐    使用完毕(无等待)     ┌──────────┐
    │   HOT    │◄───────────────────────▶│   IDLE   │
    └────┬─────┘   reuse()              └────┬─────┘
         │ 60s 空闲超时                       │
         │ 或 LRU 驱逐                        │
         ▼                                    │
    ┌──────────┐                              │
    │UNLOADING │  卸载中，释放 VRAM            │
    └────┬─────┘                              │
         │ on_unloaded()                      │
         ▼                                    │
    ┌──────────┐◄─────────────────────────────┘
    │  COLD    │
    └──────────┘
```

### 7.1 状态转换规则

| 转换 | 触发条件 | 动作 |
|------|----------|------|
| COLD → PREHEATING | load() 调用 | 分配 VRAM，加载模型权重 |
| PREHEATING → HOT | on_ready() | 标记可用，加入 active_models |
| HOT → IDLE | 无等待请求 | 启动 60s 空闲计时器 |
| IDLE → HOT | 新请求到达 | 取消计时器，直接复用 |
| IDLE → UNLOADING | 60s 超时 / LRU 驱逐 | 开始卸载流程 |
| HOT → UNLOADING | LRU 驱逐（紧急） | 等待当前请求完成 → 卸载 |
| UNLOADING → COLD | on_unloaded() | 释放 VRAM，标记不可用 |

### 7.2 LRU 驱逐策略

```python
class ModelLifecycleManager:
    def _evict_if_needed(self, required_mb: int) -> list[ModelType]:
        """LRU 驱逐：卸载最久未使用的非 P0 模型"""
        evicted = []
        free = self._vram_monitor.get_water_level().free_mb

        if free >= required_mb:
            return evicted

        # 按 last_used 升序排列 IDLE 模型
        candidates = sorted(
            [m for m in self._models.values() if m.state == ModelState.IDLE],
            key=lambda m: m.last_used_at
        )

        for model in candidates:
            if model.preheat_priority > 0:  # 不驱逐 P0
                self.unload(model.model_type)
                evicted.append(model.model_type)
                free += model.vram_mb
                if free >= required_mb:
                    break

        return evicted
```

---

## 8. 反思回路

### 8.1 触发条件

每 **100 次路由** 执行一次自检：

```python
class RouteReflector:
    def __init__(self, check_interval: int = 100):
        self._counter = 0
        self._check_interval = check_interval

    def maybe_reflect(self, route_result: RouteResult, actual_outcome: dict):
        self._counter += 1
        if self._counter % self._check_interval != 0:
            return None  # 不触发

        return self._analyze_recent_routes()
```

### 8.2 自检维度

| 维度 | 指标 | 异常阈值 | 动作 |
|------|------|----------|------|
| 分类准确率 | 规则命中率 | < 70% | 扩充关键词表 |
| 缓存效率 | 缓存命中率 | < 80% | 调整预热策略 |
| 降级频率 | 降级路由占比 | > 5% | 检查模型加载策略 |
| 响应延迟 | P95 延迟 | > 5s | 优化队列调度 |

### 8.3 修正策略

| 修正类型 | 风险等级 | 执行方式 |
|----------|----------|----------|
| 关键词表扩充 | 低 | 自动执行 + 日志记录 |
| 预热策略调整 | 低 | 自动执行 + 通知 |
| 模型替换决策 | 中 | 生成建议 → 人工审核 |
| 架构变更 | 高 | 生成报告 → 人工审核 |

---

## 9. 跨 Service 数据流契约

6 条接口契约连接 ModelRouterService 与上下游：

```
                    ┌──────────────────────────┐
                    │    ModelRouterService      │
                    └──┬───┬───┬───┬───┬───┬──┘
                       │   │   │   │   │   │
          ┌────────────┘   │   │   │   │   └────────────┐
          ▼                ▼   ▼   ▼   ▼                ▼
    ┌──────────┐  ┌──────────┐ ┌──────┐ ┌──────┐ ┌──────────────┐
    │ Process  │  │Reflector │ │Feed- │ │Data- │ │VRAMMonitor   │
    │ Service  │  │Service   │ │back  │ │Curat │ │(基础设施)     │
    └──────────┘  └──────────┘ │Svc   │ │Svc   │ └──────────────┘
                               └──────┘ └──────┘
```

### 9.1 契约清单

| # | 方向 | 接口 | 数据类型 | 说明 |
|---|------|------|----------|------|
| C1 | Router → Process | `execute(task_intent, context)` | TaskIntent → ProcessResult | 路由后的任务执行 |
| C2 | Router → Reflector | `reflect(process_result)` | ProcessResult → ReflectResult | 执行结果的反思评估 |
| C3 | Reflector → Feedback | `submit_bad_case(reflect_result)` | ReflectResult → BadCaseExport | BadCase 上报 |
| C4 | Feedback → DataCuration | `enrich_dataset(bad_case_export)` | BadCaseExport → CuratedDataset | 闭环回蒸馏 |
| C5 | Router → VRAMMonitor | `get_water_level()` / `reserve(mb)` / `release(aid)` | VRAMWaterLevel | 资源查询与分配 |
| C6 | PipelineOrchestrator → Router | `route(request)` | RouteRequest → RouteResult | 顶层入口 |

### 9.2 契约数据格式

```python
# C1: Router → Process
class TaskIntent:
    task_type: TaskType
    confidence: float          # 0.0-1.0
    target_model: ModelType
    priority: Priority         # HIGH/MEDIUM/LOW
    context: dict              # 原始请求上下文

class ProcessResult:
    task_id: str
    output: str
    model_used: ModelType
    latency_ms: int
    vram_peak_mb: int
    from_cache: bool

# C2: Router → Reflector
class ReflectResult:
    original_result: ProcessResult
    quality_score: float       # 0.0-1.0
    issues: list[str]
    suggestions: list[str]
    is_bad_case: bool
    bad_case_type: BadCaseType | None
```

---

## 10. PriorityTaskQueue 优先级排队

```python
# priority_queue.py
import heapq
from dataclasses import dataclass, field
from enum import IntEnum

class Priority(IntEnum):
    HIGH = 0
    MEDIUM = 1
    LOW = 2

@dataclass(order=True)
class QueuedTask:
    priority: Priority
    enqueued_at: float = field(compare=True)
    task_id: str = field(compare=False)
    task_intent: TaskIntent = field(compare=False)

class PriorityTaskQueue:
    def __init__(self, max_size: int = 100):
        self._heap: list[QueuedTask] = []
        self._max_size = max_size

    def enqueue(self, task: QueuedTask) -> bool:
        if len(self._heap) >= self._max_size:
            return False
        heapq.heappush(self._heap, task)
        return True

    def dequeue(self) -> QueuedTask | None:
        if not self._heap:
            return None
        return heapq.heappop(self._heap)

    def peek(self) -> QueuedTask | None:
        return self._heap[0] if self._heap else None

    @property
    def size(self) -> int:
        return len(self._heap)
```

**排队策略**：
- 同优先级按入队时间排序（FIFO within same priority）
- 最大队列长度 100，超出返回资源不足
- HIGH 优先级可插队（heapq 保证）

---

## 11. 领域实体 Dataclass

需新建的 9 个 dataclass（存于 `domain/entities/`）：

| # | 文件名 | 类名 | 核心字段 |
|---|--------|------|----------|
| E1 | `task_intent.py` | `TaskIntent` | task_type, confidence, target_model, priority, context |
| E2 | `model_type.py` | `ModelType` (Enum) | ROUTER, EXECUTOR, REFLECTOR, GENERAL |
| E3 | `model_state.py` | `ModelState` (Enum) | COLD, PREHEATING, HOT, IDLE, UNLOADING |
| E4 | `alert_level.py` | `AlertLevel` (Enum) | GREEN, YELLOW, RED |
| E5 | `model_instance.py` | `ModelInstance` | model_id, base, vram_mb, preheat_priority, max_batch_size, supported_tasks |
| E6 | `vram_water_level.py` | `VRAMWaterLevel` | total_mb, used_mb, free_mb, alert_level, timestamp |
| E7 | `route_request.py` | `RouteRequest` | request_id, raw_input, user_id, timestamp |
| E8 | `route_result.py` | `RouteResult` | request_id, task_intent, model_used, from_cache, vram_allocated, degradation |
| E9 | `degradation_plan.py` | `DegradationPlan` | strategy (Enum), estimated_wait_ms, fallback_model |
| E10 | `route_stats.py` | `RouteStats` | total_routes, cache_hits, degradations, avg_latency_ms, p95_latency_ms |

### 11.1 完整实现模板

```python
# domain/entities/task_intent.py
from dataclasses import dataclass, field
from enum import Enum, IntEnum

class TaskType(Enum):
    CODE_GENERATION = "code_generation"
    CODE_REVIEW = "code_review"
    ARCHITECTURE = "architecture"
    DEBUG = "debug"
    QUESTION = "question"
    CHAT = "chat"

class Priority(IntEnum):
    HIGH = 0
    MEDIUM = 1
    LOW = 2

class ModelType(Enum):
    ROUTER = "router"
    EXECUTOR = "executor"
    REFLECTOR = "reflector"
    GENERAL = "general"

@dataclass
class TaskIntent:
    task_type: TaskType
    confidence: float          # 0.0 - 1.0
    target_model: ModelType
    priority: Priority = Priority.MEDIUM
    context: dict = field(default_factory=dict)

    def to_dict(self) -> dict:
        return {
            "task_type": self.task_type.value,
            "confidence": self.confidence,
            "target_model": self.target_model.value,
            "priority": int(self.priority),
            "context": self.context,
        }

    @classmethod
    def from_dict(cls, d: dict) -> "TaskIntent":
        return cls(
            task_type=TaskType(d["task_type"]),
            confidence=d["confidence"],
            target_model=ModelType(d["target_model"]),
            priority=Priority(d["priority"]),
            context=d.get("context", {}),
        )
```

---

## 12. 核心组件接口

### 12.1 IntentClassifier（意图分类器）

```python
# intent_classifier.py
class IntentClassifier:
    """Layer 1: 意图分类"""

    def __init__(self, rule_table: dict[str, list[tuple[str, float]]] | None = None):
        self._rule_table = rule_table or DEFAULT_RULE_TABLE

    def classify(self, raw_input: str) -> TaskIntent:
        """规则匹配 → confidence ≥ 0.8 直接返回，否则降级 Router 模型"""
        ...

    def update_rules(self, new_rules: dict) -> None:
        """反思回路自动扩充关键词表"""
        ...
```

### 12.2 ResourceAllocator（资源分配器）

```python
# resource_allocator.py
class ResourceAllocator:
    """Layer 2: 资源分配"""

    def __init__(self, vram_monitor: VRAMMonitor, lifecycle: "ModelLifecycleManager"):
        self._vram = vram_monitor
        self._lifecycle = lifecycle

    def allocate(self, task_intent: TaskIntent) -> RouteResult | None:
        """
        1. 查缓存 → 命中直接返回
        2. VRAMMonitor.reserve() → 成功则加载模型
        3. 失败 → 返回 None（触发 Layer 3）
        """
        ...
```

### 12.3 DegradationEngine（降级引擎）

```python
# degradation_engine.py
class DegradationEngine:
    """Layer 3: 降级策略"""

    def __init__(self, queue: PriorityTaskQueue, general_model: ModelInstance):
        self._queue = queue
        self._general = general_model

    def plan(self, task_intent: TaskIntent, water_level: VRAMWaterLevel) -> DegradationPlan:
        """
        优先级: GENERAL_FALLBACK → QUEUE → TASK_SPLIT
        """
        ...
```

### 12.4 ModelLifecycleManager（模型生命周期管理器）

```python
# model_lifecycle.py
class ModelLifecycleManager:
    """管理 4 个专项模型的生命周期"""

    def __init__(self, model_registry: dict, vram_monitor: VRAMMonitor):
        self._models: dict[ModelType, ModelInstance] = {}
        self._registry = model_registry
        self._vram = vram_monitor
        self._idle_timer: dict[ModelType, threading.Timer] = {}

    def load(self, model_type: ModelType) -> bool: ...
    def unload(self, model_type: ModelType) -> None: ...
    def get(self, model_type: ModelType) -> ModelInstance | None: ...
    def preheat(self) -> None:
        """启动预热：加载所有 P0 模型"""
        ...

    def _start_idle_timer(self, model_type: ModelType) -> None:
        """60s 空闲后自动卸载"""
        ...
```

---

## 13. Benchmark 目标

| 指标 | 目标值 | 测量方法 | 告警阈值 |
|------|--------|----------|----------|
| 缓存命中率 | > 80% | cache_hits / total_routes | < 70% |
| 降级率 | < 5% | degradations / total_routes | > 10% |
| GENERAL 使用率 | < 15% | general_routes / total_routes | > 25% |
| P50 路由延迟 | < 50ms | RouteStats.avg_latency_ms | > 100ms |
| P95 路由延迟 | < 200ms | RouteStats.p95_latency_ms | > 500ms |
| 分类准确率 | > 90% | 规则命中 + Router 模型正确 / total | < 80% |
| VRAM 利用率 | 60-80% | used / total | > 90% (危险) |

---

## 14. 待决策事项

| ID | 问题 | 选项 | 建议 | 影响范围 |
|----|------|------|------|----------|
| D11 | 规则引擎是否独立可配置？ | A) YAML 配置文件 B) 代码内嵌常量 C) 数据库存储 | **B→A 渐进**：先用常量快速验证，稳定后迁移 YAML | IntentClassifier |
| D12 | Reflector 调用时机？ | A) 每次执行后 B) 采样 10% C) 仅低置信度时 | **C**：节省 VRAM | 反思回路 |
| D13 | TASK_SPLIT 拆分粒度？ | A) 按句子 B) 按段落 C) 按语义块 | **B**：平衡粒度与上下文 | DegradationEngine |
| D14 | 预警阈值是否自适应？ | A) 固定阈值 B) 基于历史负载自适应 | **A→B 渐进**：先固定，收集数据后自适应 | VRAMMonitor |
| D15 | 反思频率（100次）是否合理？ | A) 固定 100 B) 动态（错误率自适应） | **A→B**：固定 100 起步 | RouteReflector |

---

## 15. 实现清单

### Phase 1: 领域实体 (1-2h)

- [ ] `domain/entities/task_type.py` — TaskType, Priority Enum
- [ ] `domain/entities/model_type.py` — ModelType Enum
- [ ] `domain/entities/model_state.py` — ModelState Enum
- [ ] `domain/entities/alert_level.py` — AlertLevel Enum
- [ ] `domain/entities/model_instance.py` — ModelInstance dataclass
- [ ] `domain/entities/vram_water_level.py` — VRAMWaterLevel dataclass
- [ ] `domain/entities/task_intent.py` — TaskIntent dataclass
- [ ] `domain/entities/route_request.py` — RouteRequest dataclass
- [ ] `domain/entities/route_result.py` — RouteResult dataclass
- [ ] `domain/entities/degradation_plan.py` — DegradationPlan dataclass
- [ ] `domain/entities/route_stats.py` — RouteStats dataclass
- [ ] `domain/entities/__init__.py` — 更新导出

### Phase 2: 基础设施 (1-2h)

- [ ] `infra/vram_monitor.py` — VRAMMonitor ABC
- [ ] `infra/vram_monitor_dml.py` — DirectMLVRAMMonitor 实现
- [ ] `infra/priority_queue.py` — PriorityTaskQueue (heapq)
- [ ] `tests/test_vram_monitor.py` — VRAMMonitor 单元测试

### Phase 3: 核心组件 (2-3h)

- [ ] `apps/core/services/intent_classifier.py` — IntentClassifier + 规则表
- [ ] `apps/core/services/model_lifecycle.py` — ModelLifecycleManager + 状态机
- [ ] `apps/core/services/resource_allocator.py` — ResourceAllocator
- [ ] `apps/core/services/degradation_engine.py` — DegradationEngine
- [ ] `apps/core/services/route_reflector.py` — RouteReflector + 自检

### Phase 4: ModelRouterService 主类 (1-2h)

- [ ] `apps/core/services/model_router_service.py` — ModelRouterService 门面
- [ ] `apps/core/services/model_router_service.py::route()` — 串联三层路由
- [ ] `apps/core/services/model_router_service.py::get_stats()` — 路由统计
- [ ] `tests/test_model_router_service.py` — 集成测试

### Phase 5: 注册与集成 (0.5-1h)

- [ ] `apps/core/services/__init__.py` — 导出 ModelRouterService
- [ ] `apps/core/services/overview.md` — 更新概述
- [ ] 与 PipelineOrchestrator 的集成点

---

## 附录 A: 文件结构总览

```
apps/core/services/
├── __init__.py
├── overview.md
├── MODEL_ROUTER_SERVICE_DESIGN.md      ← 本文档
├── model_router_service.py             ← Phase 4 产出
├── intent_classifier.py                ← Phase 3 产出
├── model_lifecycle.py                  ← Phase 3 产出
├── resource_allocator.py               ← Phase 3 产出
├── degradation_engine.py               ← Phase 3 产出
├── route_reflector.py                  ← Phase 3 产出
│
domain/entities/
├── __init__.py
├── task_type.py                        ← Phase 1 产出
├── model_type.py                       ← Phase 1 产出
├── model_state.py                      ← Phase 1 产出
├── alert_level.py                      ← Phase 1 产出
├── model_instance.py                   ← Phase 1 产出
├── vram_water_level.py                 ← Phase 1 产出
├── task_intent.py                      ← Phase 1 产出
├── route_request.py                    ← Phase 1 产出
├── route_result.py                     ← Phase 1 产出
├── degradation_plan.py                 ← Phase 1 产出
├── route_stats.py                      ← Phase 1 产出
│
infra/
├── vram_monitor.py                     ← Phase 2 产出
├── vram_monitor_dml.py                 ← Phase 2 产出
├── priority_queue.py                   ← Phase 2 产出
│
tests/
├── test_vram_monitor.py                ← Phase 2 产出
├── test_model_router_service.py        ← Phase 4 产出
```

---

## 附录 B: 关键决策记录

| 决策 | 内容 | 理由 | 日期 |
|------|------|------|------|
| VRAMMonitor 独立 | 不作为 Router 子组件 | 同时服务 Router/Distill/PolicySync | 2026-05-22 |
| Router 模型常驻 | Router 0.5B 和 General 1.5B 为 P0 | 路由和兜底是最小可用集 | 2026-05-22 |
| 60s 空闲回收 | IDLE 60s 后自动卸载 P1 模型 | 平衡响应速度与 VRAM 效率 | 2026-05-22 |
| 规则优先 + 模型降级 | Layer 1 先用规则，不够再用 Router 模型 | 规则延迟 < 1ms，模型延迟 ~50ms | 2026-05-22 |
| 反思自动+人工 | 低风险自动修正，高风险人工审核 | 安全可控 | 2026-05-22 |

---

_本文档由 task-5（架构设计）产出，交付 2513bc85（实现）执行。_
_最后更新：2026-05-23 00:09_
