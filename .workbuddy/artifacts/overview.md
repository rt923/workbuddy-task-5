# DistillationService 详细设计 — 交付概要

## 产出

**文件**：`apps/core/services/DISTILLATION_SERVICE_DESIGN.md`（~850 行，10 节 + 2 附录）

## 三大目标函数

| 模型 | 目标函数 | 温度 | 特殊机制 |
|------|---------|------|---------|
| Router | KL 散度（T² 补偿 + α=0.7） | T=2.0 | A3 实验验证，KL 降低 19.7% |
| Executor | Weighted CE + Uncertainty | T=2.0 | Teacher 不确定时降低权重 |
| Reflector | MSE（HUMAN_REJECTED→0） | N/A | 学习"什么是错的" |

## 核心机制

- **QLoRA**：rank=16, Q4_K_M 双重量化，effective batch=8
- **VRAM**：训练 7.4GB，推理降级至 P0 保留 12.6GB 余量
- **OOM 恢复**：batch_size 4→2→1 自动降级 + gradient_accumulation 补偿
- **Checkpoint**：每 epoch 保存 LoRA adapter(~100MB)，中断可恢复

## B3 v2 整体进度

```
设计完成度：3/5 Service 详细设计(60%) ← 本轮更新
实现完成度：ModelRouter Phase 1-2/5(整体8%)
```

**下一项**：PolicySyncService 详细设计（P1）
