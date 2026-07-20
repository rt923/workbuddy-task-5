const { execSync } = require('child_process');

// Step 1: Get last operable position
const getPosArgs = JSON.stringify({ file_id: "LpoXmiLedEBK" });
const escapedPos = getPosArgs.replace(/"/g, '\\"');
const posResult = execSync(`mcporter call tencent-docs doc.get_last_operable_pos --args "${escapedPos}"`, {
  shell: 'cmd.exe', encoding: 'utf8', maxBuffer: 50*1024*1024, timeout: 30000
});
const posData = JSON.parse(posResult);
const index = posData.result?.index || posData.index || 0;
const version = posData.result?.version || posData.version || 0;
console.log('Position:', index, 'Version:', version);

// Step 2: Prepare round 25 content
const round25 = `

---

## 第25轮 2026-05-23 01:11

**用户**：继续横向拉通其他 4 个新 Service（DataQuality / Distillation / PolicySync / Feedback）

**AI（task-5）**：

横向拉通设计完成，写入 \`B3_V2_CROSS_SERVICE_DESIGN.md\`（14节）。

### 5 Service 总览

| Service | 蒸馏阶段 | 核心职责 |
|---------|---------|---------|
| DataQualityService | Stage 0-1 | 行为捕获 + 信息熵筛选 + BadCase分级（数据入口一等公民） |
| DistillationService | Stage 2 | 3个专项小模型蒸馏编排（意图分布/动作分布/价值分布） |
| PolicySyncService | Stage 3-4 | 量化优化 + LoRA适配 + 双版本管理 + 增量更新触发 |
| ModelRouterService ★ | Stage 5 | 三层路由（已设计，交付2513bc85） |
| FeedbackService | Stage 6 | 三条独立反馈回路 + 闭环桥接回DataQuality |

### 关键设计决策

1. **数据流闭环**：Feedback → DataQuality → Distillation → PolicySync → Router → Feedback
2. **快速闭环**（分钟级）：HUMAN_REJECTED → 规则表扩充（不触发重蒸馏）
3. **完整闭环**（小时级）：BadCase累积≥50 → 增量蒸馏 → 量化 → 注册 → 热替换
4. **VRAM仲裁**：VRAMAllocationPriority（P0常驻 > P1按需 > TRAINING > BACKGROUND）
5. **双版本体系**：基础模型版本 + LoRA适配器版本独立管理

### 新增18个领域实体

TeacherBehaviorLog / CuratedDataset / CuratedSample / FilterStrategy / BadCaseType / DataQualityStats / DistillationConfig / DistillationResult / DeploymentReadyModel / DistillationJobStatus / StudentEvaluation / QuantizationFormat / LoRAConfig / SyncResult / BadCaseExport / FeedbackLoop / HumanFeedback / FeedbackStats

### 实现阶段

Phase A(实体+基础设施) → B(DataQuality) → C(Feedback) → D(Distillation) → E(PolicySync) → F(集成)

### 跨Service契约13条

C7-C13 覆盖完整数据流，C13 为闭环关键锁点（Feedback → DataQuality）

**产出**：\`apps/core/services/B3_V2_CROSS_SERVICE_DESIGN.md\`
`;

// Step 3: Insert markdown
const markdownBase64 = Buffer.from(round25).toString('base64');
const insertArgs = {
  file_id: "LpoXmiLedEBK",
  index: index,
  base64_markdown: markdownBase64,
  version_info: version
};

const jsonStr = JSON.stringify(insertArgs);
const escaped = jsonStr.replace(/"/g, '\\"');

const insertCmd = `mcporter call tencent-docs doc.insert_markdown --args "${escaped}"`;
console.log('Inserting...');

const insertResult = execSync(insertCmd, {
  shell: 'cmd.exe', encoding: 'utf8', maxBuffer: 50*1024*1024, timeout: 60000
});
console.log('Insert result:', insertResult.substring(0, 500));
