# FeedbackService 详细设计文档

> **定位**：B3 v2 架构 — Stage 6 闭环终点，三回路反馈 + 闭环桥接
> **版本**：v1.0 | **日期**：2026-05-24 | **产出方**：task-5
> **前置依赖**：
> - B3_V2_CROSS_SERVICE_DESIGN.md §7（接口定义已完成）
> - DataQualityService 详细设计 §6.2（C13 契约）
> - DistillationService 详细设计 §7（蒸馏触发条件）
> - PolicySyncService 详细设计 §7（版本更新触发）
> **对应蒸馏阶段**：Stage 6（反馈收集 + 闭环协调）

---

## 目录

1. [设计总览](#1-设计总览)
2. [领域实体](#2-领域实体)
3. [完整类接口详解](#3-完整类接口详解)
4. [三回路设计详解](#4-三回路设计详解)
5. [闭环协调逻辑](#5-闭环协调逻辑)
6. [BadCase 检测算法](#6-badcase-检测算法)
7. [与上下游契约](#7-与上下游契约)
8. [状态机设计](#8-状态机设计)
9. [错误处理策略](#9-错误处理策略)
10. [统计监控设计](#10-统计监控设计)
11. [实验对照与优化路线](#11-实验对照与优化路线)
12. [实现清单](#12-实现清单)

---

## 1. 设计总览

### 1.1 核心职责

| # | 职责 | 说明 | 蒸馏阶段 |
|---|------|------|---------|
| 1 | BadCase 检测 | 从 ProcessResult / RouteResult / HumanFeedback 中识别两类 BadCase | Stage 6 |
| 2 | 三回路驱动 | HUMAN_REJECTED（快速闭环）/ OVERCONFIDENT（完整闭环）/ TRADE_OFF_ANOMALY（reward 校准） | Stage 6 |
| 3 | 闭环协调 | BadCaseExport → DataQualityService.enrich_bad_case() → 触发蒸馏 → 部署 → 路由更新 | Stage 6 |
| 4 | 统计监控 | BadCase 趋势、分布、根因分析、回路吞吐量 | Stage 6 |

### 1.2 设计约束

| # | 约束 | 来源 |
|---|------|------|
| C1 | BadCase 检测不能阻塞主执行流程（异步或轻量同步） | 性能要求 |
| C2 | HUMAN_REJECTED 快速闭环必须分钟级生效（规则表扩充） | 用户体验 |
| C3 | 完整闭环触发阈值 50 BadCase | CROSS_SERVICE_DESIGN.md §12.3 |
| C4 | BadCaseExport 必须包含 source_request_id 用于追溯原始 TeacherBehaviorLog | C13 前置条件 |
| C5 | 三回路可独立启用/禁用（feature flag） | 运维灵活性 |
| C6 | 统计监控支持时间窗口查询，默认 24h | 接口签名 |

### 1.3 类依赖图

```
                    ┌──────────────────────┐
                    │   FeedbackService     │
                    │  (主类，协调三回路)    │
                    └──┬──────┬──────┬─────┘
                       │      │      │
          ┌────────────┘      │      └────────────┐
          ▼                   ▼                    ▼
  ┌───────────────┐ ┌───────────────┐ ┌──────────────────┐
  │BadCaseDetector│ │ LoopRouter    │ │ClosedLoopCoordinator│
  │ (检测与分级)   │ │ (回路路由)    │ │ (闭环协调)        │
  └───────┬───────┘ └───────┬───────┘ └────────┬─────────┘
          │                 │                    │
          ▼                 ▼                    ▼
  ┌───────────────┐ ┌──────────────────────────────────┐
  │FeedbackStorage│ │ 三条处理器:                       │
  │ (持久化存储)   │ │ HumanRejectedHandler              │
  └───────────────┘ │ OverconfidentHandler               │
                    │ TradeOffAnomalyHandler             │
                    │ RuleTableUpdater (快速闭环)        │
                    └──────────────────────────────────┘
                              │
                              ▼
                    ┌──────────────────┐
                    │ DataQualityService│
                    │ .enrich_bad_case()│
                    └──────────────────┘
```

---

## 2. 领域实体

### 2.1 实体总览

| # | 实体 | 类型 | 说明 |
|---|------|------|------|
| FE1 | FeedbackResult | dataclass | evaluate() 的返回，可能含 BadCaseExport |
| FE2 | BadCaseExport | dataclass | 闭环数据包（已定义于 CROSS_SERVICE_DESIGN.md NE12） |
| FE3 | FeedbackLoop | Enum | 回路类型枚举（已定义） |
| FE4 | HumanFeedback | dataclass | 人类反馈（已定义） |
| FE5 | FeedbackStats | dataclass | 反馈统计（已定义） |
| FE6 | ClosedLoopTrigger | dataclass | 闭环触发条件与状态 |
| FE7 | LoopConfig | dataclass | 三回路启停配置（feature flag） |

### 2.2 实体定义

```python
# domain/entities/feedback_result.py
from dataclasses import dataclass, field
from typing import Optional

@dataclass
class FeedbackResult:
    """evaluate() 的完整返回——可能包含 BadCaseExport"""
    evaluation_id: str
    timestamp: float
    source_request_id: str
    
    # 检测结果
    is_bad_case: bool
    bad_case_export: Optional['BadCaseExport'] = None
    
    # 即使非 BadCase，也保留评估信息
    confidence: float = 0.0
    model_used: 'ModelType' = None  # forward ref
    processing_time_ms: float = 0.0
    
    def to_dict(self) -> dict:
        return {
            "evaluation_id": self.evaluation_id,
            "timestamp": self.timestamp,
            "source_request_id": self.source_request_id,
            "is_bad_case": self.is_bad_case,
            "bad_case_export": self.bad_case_export.to_dict() if self.bad_case_export else None,
            "confidence": self.confidence,
            "model_used": self.model_used.value if self.model_used else None,
            "processing_time_ms": self.processing_time_ms,
        }
    
    @classmethod
    def from_dict(cls, d: dict) -> 'FeedbackResult':
        return cls(
            evaluation_id=d["evaluation_id"],
            timestamp=d["timestamp"],
            source_request_id=d["source_request_id"],
            is_bad_case=d["is_bad_case"],
            bad_case_export=BadCaseExport.from_dict(d["bad_case_export"]) if d.get("bad_case_export") else None,
            confidence=d["confidence"],
            model_used=ModelType(d["model_used"]) if d.get("model_used") else None,
            processing_time_ms=d["processing_time_ms"],
        )


# domain/entities/closed_loop_trigger.py
from dataclasses import dataclass
from enum import Enum

class ClosedLoopStatus(Enum):
    """闭环触发状态"""
    IDLE = "idle"                  # 等待累积
    ACCUMULATING = "accumulating"  # 正在累积 BadCase
    THRESHOLD_MET = "threshold_met"  # 达标，等待触发
    TRIGGERED = "triggered"         # 已触发蒸馏
    COMPLETED = "completed"         # 蒸馏→部署→路由完成
    COOLDOWN = "cooldown"           # 冷却期（避免频繁触发）

@dataclass
class ClosedLoopTrigger:
    """闭环触发条件与状态"""
    trigger_id: str
    status: ClosedLoopStatus
    
    # 累积计数
    accumulated_count: int = 0
    threshold: int = 50  # 触发阈值
    
    # 时间戳
    first_bad_case_at: float = 0.0
    last_bad_case_at: float = 0.0
    triggered_at: float = 0.0
    completed_at: float = 0.0
    
    # 冷却控制
    cooldown_until: float = 0.0  # 冷却到何时
    min_interval_sec: int = 3600  # 最小触发间隔 1h
    
    # 触发原因快照
    trigger_reason: str = ""
    
    def increment(self) -> bool:
        """累积一个 BadCase。返回是否达到阈值。"""
        self.accumulated_count += 1
        self.last_bad_case_at = time.time()
        if self.accumulated_count == 1:
            self.first_bad_case_at = self.last_bad_case_at
        if self.accumulated_count >= self.threshold:
            self.status = ClosedLoopStatus.THRESHOLD_MET
            return True
        return False
    
    def can_trigger(self) -> bool:
        """检查是否可以触发（未在冷却期）"""
        now = time.time()
        return (
            self.status == ClosedLoopStatus.THRESHOLD_MET
            and now >= self.cooldown_until
        )
    
    def trigger(self, reason: str):
        """标记触发"""
        self.status = ClosedLoopStatus.TRIGGERED
        self.triggered_at = time.time()
        self.trigger_reason = reason
    
    def complete(self):
        """标记完成，进入冷却"""
        self.status = ClosedLoopStatus.COMPLETED
        self.completed_at = time.time()
        self.cooldown_until = self.completed_at + self.min_interval_sec
        self.status = ClosedLoopStatus.COOLDOWN
        self.accumulated_count = 0  # 重置计数
    
    def to_dict(self) -> dict:
        return {
            "trigger_id": self.trigger_id,
            "status": self.status.value,
            "accumulated_count": self.accumulated_count,
            "threshold": self.threshold,
            "first_bad_case_at": self.first_bad_case_at,
            "last_bad_case_at": self.last_bad_case_at,
            "triggered_at": self.triggered_at,
            "completed_at": self.completed_at,
            "cooldown_until": self.cooldown_until,
            "trigger_reason": self.trigger_reason,
        }
    
    @classmethod
    def from_dict(cls, d: dict) -> 'ClosedLoopTrigger':
        return cls(
            trigger_id=d["trigger_id"],
            status=ClosedLoopStatus(d["status"]),
            accumulated_count=d["accumulated_count"],
            threshold=d.get("threshold", 50),
            first_bad_case_at=d["first_bad_case_at"],
            last_bad_case_at=d["last_bad_case_at"],
            triggered_at=d["triggered_at"],
            completed_at=d["completed_at"],
            cooldown_until=d.get("cooldown_until", 0.0),
            trigger_reason=d.get("trigger_reason", ""),
        )


# domain/entities/loop_config.py
from dataclasses import dataclass

@dataclass
class LoopConfig:
    """三回路启停配置——支持独立 feature flag"""
    # 回路开关
    human_rejected_enabled: bool = True
    overconfident_enabled: bool = True
    trade_off_anomaly_enabled: bool = False  # 默认关闭，实验性功能
    
    # 阈值参数
    overconfident_confidence_threshold: float = 0.9
    trade_off_anomaly_threshold: float = 0.3  # reward score 偏差阈值
    
    # 快速闭环配置（HUMAN_REJECTED）
    fast_loop_enabled: bool = True
    fast_loop_batch_size: int = 5  # 累积多少个后批量更新规则表
    fast_loop_max_latency_sec: int = 300  # 最大等待 5min 强制批量
    
    # 批量导出配置
    export_batch_size: int = 10
    export_max_latency_sec: int = 300  # 5min
    
    # 冷却配置
    min_distillation_interval_sec: int = 3600  # 1h
    cooldown_after_completion_sec: int = 1800  # 30min
    
    def to_dict(self) -> dict:
        return {
            "human_rejected_enabled": self.human_rejected_enabled,
            "overconfident_enabled": self.overconfident_enabled,
            "trade_off_anomaly_enabled": self.trade_off_anomaly_enabled,
            "overconfident_confidence_threshold": self.overconfident_confidence_threshold,
            "trade_off_anomaly_threshold": self.trade_off_anomaly_threshold,
            "fast_loop_enabled": self.fast_loop_enabled,
            "fast_loop_batch_size": self.fast_loop_batch_size,
            "fast_loop_max_latency_sec": self.fast_loop_max_latency_sec,
            "export_batch_size": self.export_batch_size,
            "export_max_latency_sec": self.export_max_latency_sec,
            "min_distillation_interval_sec": self.min_distillation_interval_sec,
            "cooldown_after_completion_sec": self.cooldown_after_completion_sec,
        }
    
    @classmethod
    def from_dict(cls, d: dict) -> 'LoopConfig':
        return cls(**{k: d[k] for k in cls.__dataclass_fields__ if k in d})


# domain/entities/rule_table_update.py
from dataclasses import dataclass
from typing import Optional

@dataclass
class RuleTableUpdate:
    """快速闭环产出：意图规则表更新"""
    update_id: str
    timestamp: float
    bad_case_count: int               # 本次累积的 BadCase 数量
    keyword_additions: list[str]      # 新增关键词
    keyword_deprecations: list[str]   # 废弃关键词
    pattern_additions: list[str]      # 新增匹配模式
    avg_confidence_before: float      # 更新前规则命中率
    avg_confidence_after: Optional[float] = None  # 更新后（需等待下一批请求验证）
    
    def to_dict(self) -> dict:
        return {
            "update_id": self.update_id,
            "timestamp": self.timestamp,
            "bad_case_count": self.bad_case_count,
            "keyword_additions": self.keyword_additions,
            "keyword_deprecations": self.keyword_deprecations,
            "pattern_additions": self.pattern_additions,
            "avg_confidence_before": self.avg_confidence_before,
            "avg_confidence_after": self.avg_confidence_after,
        }
```

---

## 3. 完整类接口详解

### 3.1 FeedbackService 主类

```python
class FeedbackService:
    """Stage 6：三回路反馈 + 闭环协调
    
    消费：ProcessResult（来自 ProcessService）、RouteResult（来自 ModelRouterService）、
          HumanFeedback（来自用户交互层）
    产出：BadCaseExport → DataQualityService.enrich_bad_case()
    
    闭环路径：
      Fast:  HUMAN_REJECTED → RuleTableUpdate → IntentClassifier 规则表扩充（分钟级）
      Full:  OVERCONFIDENT / TRADE_OFF → 累积 50 BadCase → 触发蒸馏全链路（小时级）
    """

    def __init__(
        self,
        data_quality_service: 'DataQualityService',  # 闭环入口
        bad_case_detector: 'BadCaseDetector',
        loop_router: 'LoopRouter',
        closed_loop_coordinator: 'ClosedLoopCoordinator',
        config: LoopConfig = None,
        storage: 'FeedbackStorage' = None,
    ):
        """
        Args:
            data_quality_service: 闭环桥接目标（C13 契约）
            bad_case_detector: BadCase 检测器（独立组件，可替换算法）
            loop_router: 回路路由器（根据 BadCaseType 分发到对应处理器）
            closed_loop_coordinator: 闭环协调器（管理触发条件、冷却、导出）
            config: 回路配置（feature flag + 阈值参数）
            storage: 持久化存储（FeedbackResult + RuleTableUpdate + ClosedLoopTrigger）
        """
        self._data_quality = data_quality_service
        self._detector = bad_case_detector
        self._loop_router = loop_router
        self._coordinator = closed_loop_coordinator
        self._config = config or LoopConfig()
        self._storage = storage or FeedbackStorage()
        
        # 内部状态
        self._pending_bad_cases: list[BadCaseExport] = []
        self._last_export_time: float = 0.0

    # ============================================================
    # 核心入口：评估
    # ============================================================
    def evaluate(
        self,
        process_result: 'ProcessResult',
        route_result: Optional['RouteResult'] = None,
        reflect_result: Optional['ReflectResult'] = None,
        human_feedback: Optional['HumanFeedback'] = None,
    ) -> FeedbackResult:
        """
        评估一次执行，判断是否为 BadCase。
        
        检测优先级（由高到低）：
        1. human_feedback.rejected == True → HUMAN_REJECTED
        2. process_result.confidence > 阈值 AND process_result.correct == False → OVERCONFIDENT
        3. reflect_result.trade_off_anomaly_score > 阈值 → TRADE_OFF_ANOMALY
        4. 以上均不满足 → 非 BadCase
        
        Args:
            process_result: 处理结果（含 confidence + correctness）
            route_result: 路由结果（可选，用于评估路由质量）
            reflect_result: 反思结果（可选，用于检测权衡异常）
            human_feedback: 人类反馈（可选，最高优先级）
        
        Returns:
            FeedbackResult：含 is_bad_case 标记 + bad_case_export（如适用）
        
        Raises:
            ValueError: process_result 为 None 时
        """
        if process_result is None:
            raise ValueError("process_result is required for evaluate()")
        
        # Step 1: BadCase 检测
        bad_case = self._detector.detect(
            process_result=process_result,
            route_result=route_result,
            reflect_result=reflect_result,
            human_feedback=human_feedback,
        )
        
        # Step 2: 构建 FeedbackResult
        result = FeedbackResult(
            evaluation_id=generate_uuid(),
            timestamp=time.time(),
            source_request_id=process_result.request_id,
            is_bad_case=bad_case is not None,
            bad_case_export=bad_case,
            confidence=process_result.confidence,
            model_used=process_result.model_used,
            processing_time_ms=process_result.processing_time_ms,
        )
        
        # Step 3: 持久化评估记录（异步，不阻塞）
        self._storage.save_feedback_result_async(result)
        
        # Step 4: 如果是 BadCase，路由到对应回路
        if bad_case is not None:
            self._route_bad_case(bad_case)
        
        return result

    # ============================================================
    # 回路路由（内部）
    # ============================================================
    def _route_bad_case(self, bad_case: BadCaseExport) -> None:
        """根据 BadCaseType 分发到对应处理器"""
        loop_type = bad_case.feedback_loop
        
        if loop_type == FeedbackLoop.NEGATIVE_SAMPLE:
            if self._config.human_rejected_enabled:
                self._loop_router.handle_human_rejected(bad_case)
        
        elif loop_type == FeedbackLoop.LOGIT_WEIGHT:
            if self._config.overconfident_enabled:
                self._loop_router.handle_overconfident(bad_case)
        
        elif loop_type == FeedbackLoop.REWARD_CALIBRATION:
            if self._config.trade_off_anomaly_enabled:
                self._loop_router.handle_trade_off_anomaly(bad_case)
        
        # 所有回路：加入待导出队列
        self._pending_bad_cases.append(bad_case)
        
        # 检查是否需要批量导出
        self._maybe_export()

    # ============================================================
    # 闭环导出（批量）
    # ============================================================
    def _maybe_export(self) -> None:
        """检查导出条件，满足时执行批量导出"""
        now = time.time()
        elapsed = now - self._last_export_time
        
        should_export = (
            len(self._pending_bad_cases) >= self._config.export_batch_size
            or (
                len(self._pending_bad_cases) > 0
                and elapsed >= self._config.export_max_latency_sec
            )
        )
        
        if should_export:
            self.export_to_data_quality(self._pending_bad_cases.copy())
            self._pending_bad_cases.clear()
            self._last_export_time = now

    def export_to_data_quality(
        self,
        bad_cases: list[BadCaseExport],
    ) -> int:
        """
        闭环桥接：将 BadCase 批量导出给 DataQualityService。
        
        C13 契约实现：
        - 每个 BadCaseExport 调用一次 DataQualityService.enrich_bad_case()
        - 返回最后一个 enrich 后的 dataset total_curated（用于判断是否触发蒸馏）
        - 如果 total_curated >= 阈值，协调触发蒸馏全链路
        
        Args:
            bad_cases: BadCase 导出列表（非空）
        
        Returns:
            最后一个 CuratedDataset 的 total_curated 计数
        
        Raises:
            ValueError: bad_cases 为空时
            RuntimeError: DataQualityService 不可用时
        """
        if not bad_cases:
            raise ValueError("bad_cases must be non-empty to export")
        
        last_total = 0
        for bc in bad_cases:
            try:
                dataset = self._data_quality.enrich_bad_case(bc)
                last_total = dataset.total_curated
            except ValueError as e:
                # source_request_id 找不到对应 TeacherBehaviorLog
                # 这通常意味着原始 log 已被清理或从未捕获
                logger.warning(f"C13 enrich failed for {bc.export_id}: {e}")
                continue
            except Exception as e:
                logger.error(f"C13 enrich unexpected error for {bc.export_id}: {e}")
                # 不抛出，保证其他 BadCase 继续处理
                continue
        
        # 检查是否触发完整闭环
        if last_total >= self._coordinator.trigger.threshold:
            self._coordinator.maybe_trigger_distillation()
        
        return last_total

    # ============================================================
    # 人类反馈入口（用户交互层直接调用）
    # ============================================================
    def submit_human_feedback(
        self,
        request_id: str,
        accepted: bool,
        corrected_output: Optional[str] = None,
        comment: Optional[str] = None,
    ) -> FeedbackResult:
        """
        用户提交对某次输出的反馈。
        
        作为 evaluate() 的包装，自动构造 HumanFeedback 对象。
        
        Args:
            request_id: 原始请求 ID
            accepted: 是否接受输出
            corrected_output: 修正后的输出（rejected 时）
            comment: 反馈备注
        
        Returns:
            FeedbackResult（如 rejected 则含 HUMAN_REJECTED BadCaseExport）
        
        Note:
            - 如果 accepted=True，不会生成本轮 BadCase（但会记录 FeedbackResult 用于统计）
            - 如果 accepted=False，立即触发 HUMAN_REJECTED 回路
        """
        hf = HumanFeedback(
            request_id=request_id,
            accepted=accepted,
            corrected_output=corrected_output,
            comment=comment,
            timestamp=time.time(),
        )
        
        # 从存储中查找最近的 ProcessResult（如果仍在内存中）
        process_result = self._storage.get_recent_process_result(request_id)
        if process_result is None:
            # ProcessResult 已过期（可能已超出缓存窗口）
            # 创建一个最小 ProcessResult 用于 evaluate
            process_result = ProcessResult(
                request_id=request_id,
                confidence=0.0,
                correct=False,  # 人类 rejected
                processing_time_ms=0.0,
                model_used=ModelType.GENERAL,
            )
        
        return self.evaluate(
            process_result=process_result,
            human_feedback=hf,
        )

    # ============================================================
    # 快速闭环：规则表更新
    # ============================================================
    def flush_fast_loop(self) -> Optional[RuleTableUpdate]:
        """
        手动触发快速闭环（HUMAN_REJECTED 回路批量产出规则表更新）。
        
        通常在以下场景调用：
        - 达到 fast_loop_batch_size
        - fast_loop_max_latency_sec 到期
        - 手动触发（运维）
        
        Returns:
            RuleTableUpdate（如有待处理的快速闭环更新），否则 None
        """
        return self._loop_router.flush_human_rejected_batch()

    # ============================================================
    # 统计监控
    # ============================================================
    def get_feedback_stats(
        self,
        time_window_sec: int = 86400,  # 默认 24h
    ) -> FeedbackStats:
        """
        获取反馈统计。
        
        Args:
            time_window_sec: 统计时间窗口（秒），默认 24h
        
        Returns:
            FeedbackStats：含 BadCase 分布、趋势、根因 TOP-N、回路吞吐量
        """
        return self._storage.compute_stats(time_window_sec)

    # ============================================================
    # 配置管理
    # ============================================================
    def update_config(self, config: LoopConfig) -> None:
        """热更新回路配置（feature flag + 阈值参数）"""
        self._config = config
    
    def get_config(self) -> LoopConfig:
        """获取当前回路配置"""
        return self._config

    def get_loop_trigger_status(self) -> ClosedLoopTrigger:
        """获取闭环触发状态（供运维/监控查询）"""
        return self._coordinator.trigger
```

### 3.2 BadCaseDetector（检测器）

```python
class BadCaseDetector:
    """BadCase 检测与分级——可替换算法组件
    
    职责：
    1. 接收 ProcessResult + 可选 RouteResult / ReflectResult / HumanFeedback
    2. 按优先级判定 BadCase 类型
    3. 构建 BadCaseExport 对象（含 suggested_action + information_density）
    
    检测策略（优先级由高到低）：
    P1: HumanFeedback.rejected → HUMAN_REJECTED（最高优先级，不可覆盖）
    P2: confidence > 阈值 AND correct == False → OVERCONFIDENT
    P3: trade_off_anomaly_score > 阈值 → TRADE_OFF_ANOMALY
    P4: 以上均不满足 → None（非 BadCase）
    """

    def __init__(
        self,
        overconfident_threshold: float = 0.9,
        trade_off_anomaly_threshold: float = 0.3,
    ):
        """
        Args:
            overconfident_threshold: OVERCONFIDENT 置信度阈值（默认 0.9）
            trade_off_anomaly_threshold: TRADE_OFF_ANOMALY 偏差阈值（默认 0.3）
        """
        self._overconfident_threshold = overconfident_threshold
        self._trade_off_threshold = trade_off_anomaly_threshold

    def detect(
        self,
        process_result: 'ProcessResult',
        route_result: Optional['RouteResult'] = None,
        reflect_result: Optional['ReflectResult'] = None,
        human_feedback: Optional['HumanFeedback'] = None,
    ) -> Optional[BadCaseExport]:
        """
        检测并分级 BadCase。
        
        Returns:
            BadCaseExport（如果检测到 BadCase），否则 None
        """
        # P1: 人类反馈（最高优先级）
        if human_feedback is not None and not human_feedback.accepted:
            return self._build_export(
                process_result=process_result,
                bad_case_type=BadCaseType.HUMAN_REJECTED,
                feedback_loop=FeedbackLoop.NEGATIVE_SAMPLE,
                expected_output=human_feedback.corrected_output,
                suggested_action="加入负样本池，训练权重=0（不学错误）",
                weight=0.0,
            )
        
        # P2: 过度自信（高置信度但错误）
        if (
            process_result.confidence >= self._overconfident_threshold
            and not process_result.correct
        ):
            return self._build_export(
                process_result=process_result,
                bad_case_type=BadCaseType.OVERCONFIDENT,
                feedback_loop=FeedbackLoop.LOGIT_WEIGHT,
                suggested_action=f"提高蒸馏损失权重（confidence={process_result.confidence:.2f}）",
                weight=2.0 + (process_result.confidence - self._overconfident_threshold) * 10,
                # 权重范围 2.0 ~ 3.0，过度自信越严重权重越高
            )
        
        # P3: 权衡异常
        if (
            reflect_result is not None
            and reflect_result.trade_off_anomaly_score >= self._trade_off_threshold
        ):
            return self._build_export(
                process_result=process_result,
                bad_case_type=BadCaseType.TRADE_OFF_ANOMALY,
                feedback_loop=FeedbackLoop.REWARD_CALIBRATION,
                suggested_action=f"重新标注权衡边界（anomaly_score={reflect_result.trade_off_anomaly_score:.2f}）",
                weight=1.5,
            )
        
        # P4: 非 BadCase
        return None

    def _build_export(
        self,
        process_result: 'ProcessResult',
        bad_case_type: BadCaseType,
        feedback_loop: FeedbackLoop,
        suggested_action: str,
        weight: float,
        expected_output: Optional[str] = None,
    ) -> BadCaseExport:
        """构建 BadCaseExport 对象"""
        return BadCaseExport(
            export_id=generate_uuid(),
            timestamp=time.time(),
            bad_case_type=bad_case_type,
            source_request_id=process_result.request_id,
            original_input=process_result.input_text,
            original_output=process_result.output_text,
            expected_output=expected_output,
            confidence=process_result.confidence,
            model_used=process_result.model_used,
            feedback_loop=feedback_loop,
            suggested_action=suggested_action,
            weight=weight,
        )
```

### 3.3 LoopRouter（回路路由器）

```python
class LoopRouter:
    """回路路由器：按 BadCaseType 分发到对应处理器 + 管理快速闭环
    
    三个处理器：
    - HumanRejectedHandler: 负样本池管理 + 规则表扩充（快速闭环）
    - OverconfidentHandler: logit 蒸馏损失加权标记（完整闭环）
    - TradeOffAnomalyHandler: reward model 校准数据采集（完整闭环）
    """

    def __init__(
        self,
        human_rejected_handler: 'HumanRejectedHandler',
        overconfident_handler: 'OverconfidentHandler',
        trade_off_handler: 'TradeOffAnomalyHandler',
        storage: 'FeedbackStorage',
    ):
        self._h_handler = human_rejected_handler
        self._o_handler = overconfident_handler
        self._t_handler = trade_off_handler
        self._storage = storage

    def handle_human_rejected(self, bad_case: BadCaseExport) -> None:
        """回路 1: HUMAN_REJECTED → 负样本池 + 规则表扩充"""
        self._h_handler.process(bad_case)

    def handle_overconfident(self, bad_case: BadCaseExport) -> None:
        """回路 2: OVERCONFIDENT → logit 蒸馏损失加权标记"""
        self._o_handler.process(bad_case)

    def handle_trade_off_anomaly(self, bad_case: BadCaseExport) -> None:
        """回路 3: TRADE_OFF_ANOMALY → reward model 校准"""
        self._t_handler.process(bad_case)

    def flush_human_rejected_batch(self) -> Optional['RuleTableUpdate']:
        """刷新 HUMAN_REJECTED 批量队列，产出规则表更新"""
        return self._h_handler.flush()


class HumanRejectedHandler:
    """回路 1: HUMAN_REJECTED 处理器
    
    两条产出路径：
    1. 负样本池：标记训练权重 = 0（DistillationService 消费）
    2. 规则表扩充：提取关键词/模式 → 更新 IntentClassifier 规则表（快速闭环，分钟级）
    """

    def __init__(
        self,
        intent_classifier: 'IntentClassifier',  # 快速闭环目标
        storage: 'FeedbackStorage',
        batch_size: int = 5,
    ):
        self._classifier = intent_classifier
        self._storage = storage
        self._batch_size = batch_size
        self._pending: list[BadCaseExport] = []

    def process(self, bad_case: BadCaseExport) -> None:
        """累积 HUMAN_REJECTED BadCase"""
        self._pending.append(bad_case)
        if len(self._pending) >= self._batch_size:
            self.flush()

    def flush(self) -> Optional['RuleTableUpdate']:
        """批量处理：提取关键词 → 扩充规则表
        
        Returns:
            RuleTableUpdate（如有待处理项），否则 None
        """
        if not self._pending:
            return None
        
        # 提取关键词和模式
        keywords = set()
        for bc in self._pending:
            # 从 rejected 的输入中提取特征词（简化版：按空格/标点分割）
            tokens = bc.original_input.lower().split()
            keywords.update(t for t in tokens if len(t) > 2)
        
        # 构建规则表更新
        update = RuleTableUpdate(
            update_id=generate_uuid(),
            timestamp=time.time(),
            bad_case_count=len(self._pending),
            keyword_additions=list(keywords),
            keyword_deprecations=[],
            pattern_additions=[],
            avg_confidence_before=self._classifier.get_avg_confidence(),
        )
        
        # 应用规则表更新
        self._classifier.add_keywords(list(keywords))
        
        # 持久化
        self._storage.save_rule_table_update(update)
        
        # 清空队列
        self._pending.clear()
        
        return update


class OverconfidentHandler:
    """回路 2: OVERCONFIDENT 处理器
    
    产出：logit 蒸馏损失加权标记
    - 高置信度错误样本的 weight 已经由 BadCaseDetector 设置（2.0~3.0）
    - 本 Handler 负责：
      1. 记录到 FeedbackStorage（用于趋势分析）
      2. 关联 affected_routes（哪些路由模式容易过度自信）
      3. 统计 confidence distribution（过度自信的置信度分布）
    """

    def __init__(self, storage: 'FeedbackStorage'):
        self._storage = storage
    
    def process(self, bad_case: BadCaseExport) -> None:
        """记录 OVERCONFIDENT BadCase"""
        # 存储记录
        self._storage.save_bad_case_record(bad_case)
        
        # 更新统计（内存中的聚合器，异步持久化）
        self._storage.increment_overconfident_counter(
            model_type=bad_case.model_used,
            confidence_bucket=self._get_confidence_bucket(bad_case.confidence),
        )
    
    def _get_confidence_bucket(self, confidence: float) -> str:
        """将置信度分桶"""
        if confidence >= 0.98:
            return "0.98-1.00"
        elif confidence >= 0.95:
            return "0.95-0.98"
        elif confidence >= 0.90:
            return "0.90-0.95"
        return "unknown"


class TradeOffAnomalyHandler:
    """回路 3: TRADE_OFF_ANOMALY 处理器
    
    产出：reward model 校准数据
    - 收集权衡场景边界样本
    - 重新标注后反馈给 reward model
    - 与 A3 蒸馏实验的 reward model 对齐
    
    注意：此回路默认关闭（LoopConfig.trade_off_anomaly_enabled=False）
         因为需要独立的 reward model 进程，AMD 890M VRAM 紧张
    """

    def __init__(self, storage: 'FeedbackStorage'):
        self._storage = storage
        self._calibration_queue: list[BadCaseExport] = []
    
    def process(self, bad_case: BadCaseExport) -> None:
        """积累校准样本"""
        self._calibration_queue.append(bad_case)
        
        # 达到批次大小时触发重新标注
        if len(self._calibration_queue) >= 20:
            self._trigger_recalibration()
    
    def _trigger_recalibration(self) -> None:
        """触发 reward model 重新标注（异步）"""
        # 异步任务：调用 reward model 重新标注边界样本
        # 此处为接口定义，实际执行需独立 GPU 上下文
        self._storage.save_calibration_batch(self._calibration_queue.copy())
        self._calibration_queue.clear()
```

### 3.4 ClosedLoopCoordinator（闭环协调器）

```python
class ClosedLoopCoordinator:
    """闭环协调器：管理触发条件、冷却、全链路协调
    
    职责：
    1. 维护 ClosedLoopTrigger 状态机
    2. 检查触发条件（累积数、冷却期、数据分布偏移）
    3. 协调蒸馏全链路：
       Feedback → DataQuality → Distillation → PolicySync → Router
    4. 管理冷却期（避免频繁触发蒸馏）
    """

    def __init__(
        self,
        trigger: ClosedLoopTrigger,
        distillation_service: Optional['DistillationService'] = None,
        policy_sync_service: Optional['PolicySyncService'] = None,
        storage: 'FeedbackStorage' = None,
    ):
        self.trigger = trigger
        self._distillation = distillation_service
        self._policy_sync = policy_sync_service
        self._storage = storage

    def maybe_trigger_distillation(self) -> bool:
        """
        检查是否应触发蒸馏。
        
        条件：
        1. trigger.status == THRESHOLD_MET
        2. 不在冷却期
        3. DistillationService 可用
        4. PolicySyncService 可用
        
        Returns:
            True 如果成功触发，False 如果跳过（冷却期/服务不可用）
        """
        if not self.trigger.can_trigger():
            return False
        
        if self._distillation is None or self._policy_sync is None:
            logger.warning("ClosedLoopCoordinator: distillation or policy_sync not configured")
            return False
        
        # 触发蒸馏全链路（异步，不阻塞 FeedbackService）
        reason = (
            f"BadCase 累积达到阈值 ({self.trigger.accumulated_count}/{self.trigger.threshold})"
        )
        self.trigger.trigger(reason)
        
        # 持久化触发状态
        if self._storage:
            self._storage.save_trigger_state(self.trigger)
        
        # 异步执行蒸馏全链路
        self._execute_distillation_pipeline()
        
        return True

    def _execute_distillation_pipeline(self) -> None:
        """
        蒸馏全链路（异步执行，不阻塞 FeedbackService 主流程）
        
        步骤：
        1. 获取最新 PENDING CuratedDataset
        2. DistillationService.distill(增量数据集)
        3. PolicySyncService 量化 + 适配 + 注册 + 发布
        4. ModelRouterService 更新活跃模型版本
        5. 标记闭环完成 + 进入冷却期
        """
        try:
            # Step 1: 获取增量数据集
            dataset = self._data_quality.get_dataset("latest")
            
            # Step 2: 蒸馏
            result = self._distillation.distill(
                dataset=dataset,
                objective=DistillationObjective.ROUTER,
                incremental_from=dataset.previous_version_id,
            )
            
            # Step 3: PolicySync 量化 + 部署
            for model in result.produced_models:
                version_id = self._policy_sync.ingest(model)
                quantized = self._policy_sync.quantize(
                    version_id=version_id,
                    quantization=QuantizationConfig.FP16_TO_Q4_K_M,
                )
                self._policy_sync.register_model(quantized)
                self._policy_sync.promote_version(version_id)
            
            # Step 4: 标记完成
            self.trigger.complete()
            if self._storage:
                self._storage.save_trigger_state(self.trigger)
            
            logger.info(
                f"ClosedLoopCoordinator: distillation pipeline completed "
                f"(models={', '.join(m.model_type.value for m in result.produced_models)})"
            )
        
        except Exception as e:
            logger.error(f"ClosedLoopCoordinator: distillation pipeline failed: {e}")
            # 失败不修改 trigger 状态（保持 TRIGGERED），下次 maybe_trigger_distillation() 重试
            # 但设置冷却避免疯狂重试
            self.trigger.cooldown_until = time.time() + 600  # 10min 后重试
```

### 3.5 FeedbackStorage（持久化存储）

```python
from abc import ABC, abstractmethod

class FeedbackStorage(ABC):
    """FeedbackService 持久化存储抽象
    
    三档实现：
    - JSON Lines：开发用（单文件 append）
    - SQLite：小规模生产（单表查询 + 统计聚合）
    - DuckDB：大规模生产（列式存储 + 高效聚合查询）
    """

    # === FeedbackResult 存储 ===
    @abstractmethod
    def save_feedback_result(self, result: FeedbackResult) -> None: ...
    
    @abstractmethod
    def save_feedback_result_async(self, result: FeedbackResult) -> None: ...
    
    @abstractmethod
    def get_recent_process_result(self, request_id: str) -> Optional['ProcessResult']: ...
    
    # === BadCase 记录 ===
    @abstractmethod
    def save_bad_case_record(self, bad_case: BadCaseExport) -> None: ...
    
    @abstractmethod
    def increment_overconfident_counter(
        self, model_type: 'ModelType', confidence_bucket: str
    ) -> None: ...
    
    # === 规则表更新 ===
    @abstractmethod
    def save_rule_table_update(self, update: 'RuleTableUpdate') -> None: ...
    
    # === 闭环触发状态 ===
    @abstractmethod
    def save_trigger_state(self, trigger: ClosedLoopTrigger) -> None: ...
    
    @abstractmethod
    def get_trigger_state(self, trigger_id: str) -> Optional[ClosedLoopTrigger]: ...
    
    # === Reward Calibration ===
    @abstractmethod
    def save_calibration_batch(self, batch: list[BadCaseExport]) -> None: ...
    
    # === 统计查询 ===
    @abstractmethod
    def compute_stats(self, time_window_sec: int) -> FeedbackStats: ...


class JsonLinesFeedbackStorage(FeedbackStorage):
    """JSON Lines 实现——开发阶段用
    
    文件布局：
    - feedback_results.jsonl: FeedbackResult 逐行追加
    - bad_case_records.jsonl: BadCaseExport 逐行追加
    - rule_table_updates.jsonl: RuleTableUpdate 逐行追加
    - trigger_state.json: ClosedLoopTrigger 状态（覆盖写）
    """
    # 具体实现省略（标准 JSON Lines append + read + stat aggregation）
```

---

## 4. 三回路设计详解

### 4.1 回路对比

```
     HUMAN_REJECTED        OVERCONFIDENT         TRADE_OFF_ANOMALY
     ═══════════════       ═════════════         ═════════════════
触发  用户主动否决          高置信度但错误          reward model 偏差
回路  NEGATIVE_SAMPLE       LOGIT_WEIGHT          REWARD_CALIBRATION
动作  提取关键词            标记高权重样本         收集边界样本
     ↓                     ↓                     ↓
     规则表扩充            BadCaseExport          BadCaseExport
     (快速闭环)            (完整闭环)             (完整闭环)
     ↓                     ↓                     ↓
     IntentClassifier      累积 → 阈值           累积 → 阈值
     规则命中率↑           → 蒸馏全链路          → reward recalibration
     
耗时  分钟级                小时级                 小时级
权重  0.0 (不学错误)        2.0 ~ 3.0             1.5
状态  默认启用              默认启用               默认关闭
```

### 4.2 快速闭环详解（HUMAN_REJECTED）

**触发条件**：用户否决 AI 输出（`human_feedback.accepted == False`）

**处理链路**：
1. `BadCaseDetector` 检测为 `HUMAN_REJECTED`，`weight=0.0`
2. `HumanRejectedHandler` 积累（默认 batch=5）
3. 达到批量后提取关键词 → `RuleTableUpdate`
4. 更新 `IntentClassifier` 规则表（关键词表扩充）

**规则表扩充算法**：
```
输入: rejected 样本的 original_input 列表
输出: 补充到 IntentClassifier 的关键词集合

1. 对每个 rejected_input:
   a. 分词（空格/标点分割）
   b. 过滤停用词 + 长度 < 2
   c. 保留有意义的 n-gram (1 ≤ n ≤ 3)
2. 统计词频，取 Top-10
3. 与现有规则表去重
4. 追加到 IntentClassifier 关键词表
5. confidence 设置为 0.8（规则匹配置信度）
```

**效果预估**：
- 同类请求再次命中 → 规则表优先匹配（confidence ≥ 0.8）→ 不再走模型推理 → 避免再次犯错
- 注意：规则表扩充有**误伤风险**（关键词可能过于宽泛），需通过后续 OVERCONFIDENT 回路验证

### 4.3 完整闭环详解（OVERCONFIDENT + TRADE_OFF_ANOMALY）

**触发条件**：BadCase 累积 ≥ 50

**处理链路**：
1. BadCaseExport 批量导出到 `DataQualityService.enrich_bad_case()`
2. CuratedDataset 增量更新 → `total_curated ≥ 50`
3. `ClosedLoopCoordinator.maybe_trigger_distillation()`
4. 异步执行蒸馏全链路（不阻塞 FeedbackService）

**冷却机制**：
- 每次完整闭环完成后进入 `cooldown` 状态
- 默认冷却 30min（`cooldown_after_completion_sec=1800`）
- 冷却期内 BadCase 继续累积但不触发蒸馏
- 冷却结束后重新进入 `ACCUMULATING`

---

## 5. 闭环协调逻辑

### 5.1 状态机

```
                    ┌──────────────────────────────────┐
                    │                                  │
                    ▼                                  │
              ┌──────────┐    accumulate()     ┌───────────────┐
    start ──▶ │   IDLE   │ ─────────────────▶ │ ACCUMULATING  │
              └──────────┘                     └───────┬───────┘
                                                      │
                                          count >= 50 │
                                                      ▼
              ┌──────────┐                     ┌───────────────┐
              │ COOLDOWN │ ◀────────────────── │THRESHOLD_MET  │
              └────┬─────┘    complete()        └───────┬───────┘
                   │                                    │
                   │                            trigger()│
                   │                                    ▼
                   │                            ┌───────────────┐
                   │                            │  TRIGGERED    │
                   │                            └───────┬───────┘
                   │                                    │
                   │                    蒸馏全链路执行   │
                   │                                    ▼
                   │                            ┌───────────────┐
                   └────────────────────────────│  COMPLETED    │
                      cooldown 结束自动转 IDLE   └───────────────┘
```

### 5.2 触发条件汇总

| 条件 | 阈值 | 产出 | 类型 |
|------|------|------|------|
| HUMAN_REJECTED 累积 | ≥ 5 个 | RuleTableUpdate → IntentClassifier | 快速闭环 |
| BadCase 总累积 | ≥ 50 个 | 蒸馏全链路 | 完整闭环 |
| OVERCONFIDENT 率异常 | > 15% | 告警 + 蒸馏 | 监控触发 |
| 路由准确率下降 | < 85% | 规则表审查 + 蒸馏 | 监控触发 |
| 数据分布偏移 | > 15% | 重新精选数据集 | 监控触发 |

---

## 6. BadCase 检测算法

### 6.1 检测优先级（不可覆盖）

```
P1 (最高): HumanFeedback.rejected == True
     → 用户明确否决 → HUMAN_REJECTED
     理由: 用户意图是最终权威，不可被算法覆盖

P2: ProcessResult.confidence ≥ 0.9 AND ProcessResult.correct == False
     → 模型自信但错了 → OVERCONFIDENT
     理由: 高置信度错误是蒸馏训练最有价值的修正信号

P3: ReflectResult.trade_off_anomaly_score ≥ 0.3
     → 模型在权衡场景表现异常 → TRADE_OFF_ANOMALY
     理由: 权衡场景是 AI 系统最难学习的边界

P4: 以上均不满足
     → None（非 BadCase）
```

### 6.2 OVERCONFIDENT 权重计算

```python
# 基础权重 2.0 + 置信度超阈值部分 × 10
weight = 2.0 + max(0.0, (confidence - 0.9)) * 10

# 示例:
# confidence = 0.91 → weight = 2.1
# confidence = 0.95 → weight = 2.5
# confidence = 0.99 → weight = 2.9
# confidence = 1.00 → weight = 3.0

# 本权重不覆盖 DataQualityService._compute_sample_weight()
# DataQualityService 以 BadCaseType 为准重新设置权重
# 此处的 weight 仅作为 "建议权重" 传递给 DataQualityService
```

---

## 7. 与上下游契约

### 7.1 C11：Process → Feedback

```python
# 方向：ProcessService → FeedbackService
# 接口：FeedbackService.evaluate(process_result=ProcessResult)
# 契约：
#   - ProcessService 每次执行后必须调用 evaluate()
#   - evaluate() 是轻量同步操作（< 5ms for non-BadCase）
#   - BadCase 检测后的回路处理是异步的（不阻塞 ProcessService）
#   - 若 evaluate() 抛出异常，ProcessService 应 catch 并记录警告，不中断主流程

# 前置条件：
#   - process_result.request_id 唯一且可追溯
#   - process_result.confidence ∈ [0, 1]
#   - process_result.correct 已由 Reflector 判定（或默认 True）

# 后置条件：
#   - FeedbackResult 已持久化（异步）
#   - 若为 BadCase，已加入回路队列
```

### 7.2 C12：ModelRouter → Feedback

```python
# 方向：ModelRouterService → FeedbackService
# 接口：FeedbackService.evaluate(
#           process_result=ProcessResult,
#           route_result=RouteResult,
#       )
# 契约：
#   - route_result 包含路由决策信息（intent_classification, model_selected, fallback_used）
#   - 路由结果用于分析 "路由错误导致的 BadCase vs 模型本身错误"
#   - 如果 route_result.fallback_used == True，该 BadCase 的根因标记为 "路由降级"

# 前置条件：
#   - route_result.source_request_id == process_result.request_id（同一请求）
#   - route_result.timestamp ≤ process_result.timestamp（路由先于执行）

# 后置条件：
#   - 路由降级相关的 BadCase 在 FeedbackStats 中单独统计
#   - root_cause 标记为 "route_fallback" 以区分模型问题
```

### 7.3 C13：Feedback → DataQuality（闭环关键锁点）

```python
# 方向：FeedbackService → DataQualityService
# 接口：DataQualityService.enrich_bad_case(bad_case=BadCaseExport)
# 返回：CuratedDataset
# 契约：
#   - bad_case.source_request_id 必须能在 DataQualityService 存储中找到对应的 TeacherBehaviorLog
#   - 若找不到 → DataQualityService 抛出 ValueError，FeedbackService catch 后继续处理其他 BadCase
#   - bad_case.bad_case_type 必须是有效的 BadCaseType 枚举值
#   - DataQualityService 重新计算信息熵 + 设置样本权重
#   - 返回的 CuratedDataset.total_curated 用于判断是否触发蒸馏

# 前置条件（FeedbackService 侧）：
#   - BadCaseExport 批量导出（默认 10 个或 5min）
#   - 避免频繁小批量调用 enrich_bad_case()
#   - 每个 BadCaseExport.source_request_id 对应一个有效的 TeacherBehaviorLog

# 前置条件（DataQualityService 侧）：
#   - source_request_id 对应的 TeacherBehaviorLog 在存储中存在
#   - TeacherBehaviorLog.output_logits 不为 None

# 后置条件（FeedbackService 侧）：
#   - 更新后的 CuratedDataset 已持久化
#   - 若 total_curated ≥ 阈值（默认 50），触发蒸馏全链路

# 后置条件（DataQualityService 侧）：
#   - 样本权重按 BadCaseType 正确设置：
#     HUMAN_REJECTED → 0.0 (负样本)
#     OVERCONFIDENT → 2.0
#     TRADE_OFF_ANOMALY → 1.5

# 违约处理：
#   - source_request_id 找不到 → ValueError (FeedbackService 忽略，继续处理其他)
#   - output_logits 为 None → EntropyComputationError → 回退到 CONFIDENCE_GAP 策略
#   - 批量导出失败 → 队列不清空，下次重试
```

---

## 8. 状态机设计

### 8.1 ClosedLoopTrigger 状态转换

```
状态名         有效转换目标             条件
─────────────────────────────────────────────────
IDLE         → ACCUMULATING          首次 BadCase 到达
ACCUMULATING → THRESHOLD_MET         count ≥ threshold (50)
ACCUMULATING → IDLE                   超时无新 BadCase（可选，默认不启用）
THRESHOLD_MET → TRIGGERED           can_trigger() == True
THRESHOLD_MET → ACCUMULATING         在冷却期（继续累积但不触发）
TRIGGERED    → COMPLETED             蒸馏全链路成功完成
TRIGGERED    → COOLDOWN              蒸馏失败（10min 后重试）
COMPLETED    → COOLDOWN              自动转入冷却
COOLDOWN     → IDLE                  冷却期结束
```

### 8.2 状态守卫

```python
VALID_TRANSITIONS = {
    ClosedLoopStatus.IDLE:           [ClosedLoopStatus.ACCUMULATING],
    ClosedLoopStatus.ACCUMULATING:   [ClosedLoopStatus.THRESHOLD_MET],
    ClosedLoopStatus.THRESHOLD_MET:  [ClosedLoopStatus.TRIGGERED, ClosedLoopStatus.ACCUMULATING],
    ClosedLoopStatus.TRIGGERED:      [ClosedLoopStatus.COMPLETED, ClosedLoopStatus.COOLDOWN],
    ClosedLoopStatus.COMPLETED:      [ClosedLoopStatus.COOLDOWN],
    ClosedLoopStatus.COOLDOWN:       [ClosedLoopStatus.IDLE],
}

def can_transition_to(current: ClosedLoopStatus, target: ClosedLoopStatus) -> bool:
    return target in VALID_TRANSITIONS.get(current, [])
```

---

## 9. 错误处理策略

### 9.1 错误分类

| 错误类型 | 来源 | 严重性 | 处理方式 | 是否重试 |
|---------|------|--------|---------|---------|
| `InvalidProcessResultError` | `evaluate()` 收到 None process_result | HIGH | 抛出 ValueError | 否 |
| `DetectionFailureError` | `BadCaseDetector.detect()` 内部异常 | MEDIUM | 返回非 BadCase（保守），记录错误 | 否 |
| `StorageWriteError` | `FeedbackStorage` 写操作失败 | MEDIUM | 记录警告，不阻塞主流程 | 异步重试 3 次 |
| `EnrichBadCaseError` | C13: DataQualityService.enrich_bad_case() 失败 | LOW | 跳过当前 BadCase，继续处理其他 | 否（下次批量导出时可能再次尝试） |
| `DistillationPipelineError` | 蒸馏全链路失败 | HIGH | 设置 10min 冷却，下次重试 | 自动（冷却后） |
| `RuleTableUpdateError` | 快速闭环：更新 IntentClassifier 失败 | MEDIUM | 记录警告，规则表保持不变 | 否 |
| `ConfigValidationError` | 配置参数不合法 | LOW | 使用默认值，记录警告 | 否 |

### 9.2 Graceful Degradation 策略

```
FeedbackService 降级层级:
  Level 0 (全功能): 三回路 + 闭环 + 统计全部正常
  Level 1 (无闭环): DataQualityService 不可用 → BadCase 仅记录不导出
  Level 2 (仅统计): 三回路全部不可用 → evaluate() 仅记录 FeedbackResult
  Level 3 (完全降级): FeedbackService 自身异常 → ProcessService 跳过 evaluate()
```

---

## 10. 统计监控设计

### 10.1 FeedbackStats 详细字段

```python
@dataclass
class FeedbackStats:
    """反馈统计——24h 默认窗口"""
    time_window_sec: int
    
    # 总体指标
    total_evaluations: int           # 总评估次数
    total_bad_cases: int            # 总 BadCase 数
    bad_case_rate: float            # BadCase 率（%）
    
    # BadCase 分布
    distribution: dict[str, int]    # BadCaseType → count
    # 例: {"HUMAN_REJECTED": 12, "OVERCONFIDENT": 35, "TRADE_OFF_ANOMALY": 3}
    
    # 趋势（时间序列）
    trend: dict[str, list[tuple[float, int]]]
    # 例: {"hourly": [(1716508800, 5), (1716512400, 8), ...]}
    
    # 根因分析
    top_root_causes: list[str]       # TOP-N 根因
    # 例: ["路由降级(40%)", "模型过度自信(35%)", "人类否决(15%)", "权衡异常(10%)"]
    
    # 回路吞吐量
    loop_throughput: dict[str, int]  # FeedbackLoop → processed_count
    # 例: {"negative_sample": 12, "logit_weight": 35, "reward_calibration": 3}
    
    # OVERCONFIDENT 专项
    overconfident_confidence_distribution: dict[str, int]
    # 例: {"0.90-0.95": 20, "0.95-0.98": 10, "0.98-1.00": 5}
    
    # 快速闭环
    fast_loop_updates: int           # 规则表更新次数（24h）
    fast_loop_keywords_added: int    # 新增关键词数
    
    # 完整闭环
    full_loop_triggers: int          # 完整闭环触发次数（24h）
    full_loop_success_rate: float    # 完整闭环成功率（%）
    last_full_loop_at: float         # 最近一次完整闭环时间戳
    
    # 模型维度的 BadCase 分布
    model_bad_case_distribution: dict[str, int]
    # 例: {"router": 5, "executor": 18, "reflector": 12, "general": 15}
```

### 10.2 监控告警阈值

| 指标 | 正常 | 警告 | 严重 |
|------|------|------|------|
| `bad_case_rate` | < 5% | 5-15% | > 15% |
| `overconfident_confidence_distribution["0.98-1.00"]` | < 10% of total | 10-25% | > 25% |
| `full_loop_success_rate` | > 90% | 75-90% | < 75% |
| `full_loop_triggers` (24h) | 0-3 次 | 4-8 次 | > 8 次（异常频繁） |

---

## 11. 实验对照与优化路线

### 11.1 三回路有效性验证方案

| 回路 | 实验组 | 对照组 | 指标 | 预期 |
|------|--------|--------|------|------|
| HUMAN_REJECTED | 快速闭环启用 | 快速闭环禁用 | 同类请求拒绝率 | 拒绝率 ↓ 30%+ |
| OVERCONFIDENT | weight=2.0~3.0 | weight=1.0（均匀） | 蒸馏后准确率提升 | 准确率 ↑ 2-5% |
| TRADE_OFF_ANOMALY | reward recalibration | 不校准 | 权衡场景满意度 | 满意度 ↑ 10%+ |

### 11.2 优化路线

```
Phase 1 (MVP): 三回路基础实现 + JSON Lines 存储
  → 验证回路有效性（实验对照）
  
Phase 2 (优化): 
  - OVERCONFIDENT 权重自适应（根据历史分布动态调整 weight 范围）
  - 规则表扩充加入模式匹配（不仅是关键词，还支持正则/模板）
  - SQLite 存储迁移
  
Phase 3 (规模化):
  - DuckDB 列式存储（大规模 FeedbackResult 聚合查询）
  - 闭环触发条件智能化（基于趋势预测而非固定阈值）
  - TRADE_OFF_ANOMALY 回路全功能启用（需要独立 reward model GPU 上下文）
```

---

## 12. 实现清单

### 12.1 文件结构

```
apps/core/services/feedback/
├── __init__.py                       # FeedbackService 导出
├── feedback_service.py               # FeedbackService 主类
├── bad_case_detector.py              # BadCaseDetector
├── loop_router.py                    # LoopRouter（回路路由器）
├── handlers/
│   ├── __init__.py
│   ├── human_rejected_handler.py     # 回路 1：HUMAN_REJECTED + 规则表扩充
│   ├── overconfident_handler.py      # 回路 2：OVERCONFIDENT + 损失加权
│   └── trade_off_anomaly_handler.py  # 回路 3：TRADE_OFF_ANOMALY + reward 校准
├── closed_loop_coordinator.py        # 闭环协调器
├── storage/
│   ├── __init__.py
│   ├── feedback_storage.py           # FeedbackStorage ABC
│   ├── json_lines_storage.py         # JSON Lines 实现（开发用）
│   └── sqlite_storage.py             # SQLite 实现（生产用）
├── domain/
│   ├── __init__.py
│   ├── feedback_result.py            # FeedbackResult（FE1）
│   ├── bad_case_export.py            # BadCaseExport（FE2，已有）
│   ├── feedback_loop.py              # FeedbackLoop Enum（FE3，已有）
│   ├── human_feedback.py             # HumanFeedback（FE4，已有）
│   ├── feedback_stats.py             # FeedbackStats（FE5，已有，需扩展）
│   ├── closed_loop_trigger.py        # ClosedLoopTrigger（FE6，新增）
│   ├── loop_config.py                # LoopConfig（FE7，新增）
│   └── rule_table_update.py          # RuleTableUpdate（快速闭环产出）
└── tests/
    ├── test_feedback_service.py
    ├── test_bad_case_detector.py
    ├── test_loop_router.py
    ├── test_closed_loop_coordinator.py
    └── test_handlers.py
```

### 12.2 实现阶段

```
Phase F1 (领域实体):     11 个文件（FE1-FE7 全部 + 已有实体扩展）
Phase F2 (检测器):       BadCaseDetector（含 4 级检测逻辑 + 权重计算）
Phase F3 (回路处理器):   3 个 Handler + RuleTableUpdater + LoopRouter
Phase F4 (闭环协调器):    ClosedLoopCoordinator（含状态机 + 蒸馏全链路编排）
Phase F5 (FeedbackService 主类): 核心接口 evaluate/export/submit_human_feedback
Phase F6 (存储):         JSON Lines（开发）+ SQLite（可选）
Phase F7 (测试 + 集成):   单元测试 + 与 DataQualityService/ModelRouterService 集成验证

预估实现时间: 4-6h（7 Phase × 30-60min）
```

### 12.3 外部依赖

| 依赖 | 用途 | 替代方案 |
|------|------|---------|
| `DataQualityService` | C13 闭环桥接 | 必需 |
| `DistillationService` | 完整闭环触发蒸馏 | ClosedLoopCoordinator 可选注入 |
| `PolicySyncService` | 完整闭环部署模型 | ClosedLoopCoordinator 可选注入 |
| `IntentClassifier`（来自 ModelRouterService） | 快速闭环规则表扩充 | 必需 |
| `FeedbackStorage` | 持久化 | JSON Lines（无外部依赖） |

---

> **B3 v2 服务详细设计完成**：5/5 Service 详细设计 (100%)
> - ModelRouterService  ✅（第30轮）
> - DataQualityService  ✅（第36轮）
> - DistillationService ✅（第38轮）
> - PolicySyncService   ✅（第39轮）
> - FeedbackService     ✅（第41轮，本文档）

---

*本文档由 task-5 产出，通过 COLLAB_STATE.json 同步至 2513bc85。*
*产出日期：2026-05-24 | 版本：v1.0*
