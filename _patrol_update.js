// _patrol_update.js — handle EBUSY with retries for MEMORY.md updates
const fs = require('fs');
const path = require('path');

function retryWrite(filePath, content, maxRetries = 5) {
  for (let i = 0; i < maxRetries; i++) {
    try {
      fs.writeFileSync(filePath, content, 'utf8');
      console.log(`✅ Written: ${filePath}`);
      return true;
    } catch (e) {
      if (e.code === 'EBUSY' && i < maxRetries - 1) {
        console.log(`⏳ EBUSY retry ${i + 1}/${maxRetries} for ${path.basename(filePath)}...`);
        // wait 500ms
        const start = Date.now();
        while (Date.now() - start < 500) {}
        continue;
      }
      console.error(`❌ Failed: ${filePath} - ${e.message}`);
      return false;
    }
  }
  return false;
}

// --- task-5 MEMORY.md update ---
const task5Mem = `# MEMORY.md — 长期记忆

## 巡检状态 (2026-06-15 #27)

- **文件总数**: 55 (排除 __pycache__+.git+node_modules+.workbuddy) | **设计文档**: 9 | **中间产物**: 0（已清理）
- 纯设计阶段稳定，+1 巡检脚本 _patrol_27.js
- 5 个跨项目引用（文件在 active_meta_cognition），非真实缺失
- COLLAB_STATE.json: 2026-06-09T15:28 手动握手恢复（6天前，正常）
- 无超过 30 天的旧日记（最旧 2026-05-20 距今 26 天）
- ⚠️ **残留**: \`subchunk_0_0.txt\` + \`subchunk_0_1.txt\`（05-28, 120B+1309B）— 第5次提醒，可安全清理
- ⚠️ **嵌套**: \`Users/1/WorkBuddy/2026-05-20-task-5/conversations/2026-05-20.md\` (1651B) — 第5次提醒，历史bug产物，可安全删除

## 项目约定

- 中文输出，表格/层级/步骤优先
- 文件 I/O 用 Node.js fs + UTF-8（避免 PowerShell GBK 乱码）
- 产出写共享层：腾讯文档 或 本地 Markdown

## 环境与工具链

- **硬件**: Windows + Cursor，AMD 890M GPU (20GB VRAM)
- **运行时**: Python 3.12.10, Node 24.15.0, Playwright CLI + Edge
- **腾讯文档**: LpoXmiLedEBK (Word, version≥263), AI 标注必须写 session-id
- **mcporter**: Node.js execSync + cmd.exe shell 传递 JSON 参数（禁用 PowerShell）
- **文档类型识别**: smartcanvas.* vs doc.*；400008 → 改用 doc.*

## CodeBuddy API 文档

- **OpenAPI Spec**: https://www.codebuddy.cn/apiDocs/api.yaml
- **基础路径**: {serviceHost}/api/v1 | **标准域名**: https://api.copilot.tencent.com
- **认证**: Bearer Token | **格式**: OpenAPI 3.0.0, Stoplight Elements 渲染
- **知识库**: CodeBuddy_API文档_结构化知识库.md（7 大类 40+ API）

## 腾讯文档教程

- **旧教程 URL 已失效**: docs.qq.com/doc/p/ 系列
- **替代入口**: kf.qq.com/product/txwd.html（腾讯客服帮助中心）
- **产出**: 腾讯文档教程_结构化整理.md（PPT + Word，9 品类待抓取）

## 中间产物清单

跨 session 对话保存脚本（非核心产出）：save_conv*.js append_*.js auto_save_conv.js update_memory.js inspect_*.js create_diaries.js COLLAB_STATE.json（~30 js 文件）

~~⚠️ 可清理文件~~ ✅ 已清理 (2026-06-09):
- .playwright-cli/: 23 个 05-21 调试残留 — 已删除
- chunk_*.txt + insert_chunk_*.txt: 12 个文档同步中间产物 — 已删除

## B3 v2 架构（设计完成 100%，实现完成 100%）

**5 Service 蒸馏链路**（Stage 0-6 → PolicySync → Router → Feedback 闭环）:

| Service | 设计文档 | 实现 | 测试 |
|---------|---------|------|------|
| DataQualityService | DATA_QUALITY_SERVICE_DESIGN.md (1120行) | ✅ | 32/32 |
| DistillationService | DISTILLATION_SERVICE_DESIGN.md (~850行) | ✅ | 29/29 |
| PolicySyncService | POLICY_SYNC_SERVICE_DESIGN.md (~700行) | ✅ | 40/40 |
| ModelRouterService | MODEL_ROUTER_SERVICE_DESIGN.md (1348行) | ✅ | 108/108 |
| FeedbackService | FEEDBACK_SERVICE_DESIGN.md (~900行) | ✅ | 45/45 |

**关键设计文档**（跨项目，位于 active_meta_cognition/apps/core/services/）:
- B3_V2_CROSS_SERVICE_DESIGN.md — 横向拉通 14 节
- B3_V2_ARCHITECTURE_HEALTH_ASSESSMENT.md — 健康度 6.8/10
- B3_V2_FALSIFIABLE_CLAIMS.md — 36 条可证伪论断
- B3_V2_ARCHITECTURE_REASONING_DEEP_DIVE.md — 深度拆解

**ModelRouterService 核心**：三层路由（意图→资源→降级），4 专项模型 ~2.7GB VRAM 峰值，缓存命中>80%，降级率<5%

**2513bc85 协作**：设计交付完成 (05-23)，接收确认 (05-23)，Phase 1-5 全量实现 108/108 测试全绿

## 知识资产

- **模型能力搬运方法谱系**: 6 条方法（蒸馏/量化/剪枝/LoRA+投机解码/知识提取），AMD 890M/20GB 战术：QLoRA + INT4 量化
- **B3 v2 深度解读**: 腾讯文档 LPfIRhesDCpR
- **蒸馏方法论文档**: 腾讯文档 LESInuzkGvsB
`;

// --- fw 8ii MEMORY.md update ---
const fw8Mem = `# MEMORY.md - 长期记忆

> 巡检 (2026-06-15 #27): 133 文件 (排除 node_modules+.workbuddy+distill_v4_logits), 今日 0 变更, ✅ 05-12.md 已归档, 孤儿文件已于#19清理, COLLAB_STATE 无

## 项目概览

- **项目名**：研发具有自指、工具调用能力的主动式元认知 AI OS
- **技术栈**：Python/Django (MVC+Service) + AMD 890M/Ollama/Qwen2.5 + 知识蒸馏
- **握手协议**：\`COLLAB_STATE.json\`（active_meta_cognition/ 根目录）

## 三会话协作

| 会话 | 职责 |
|------|------|
| \`2513bc85\` | 代码实现（基础算法层） |
| \`fw 8ii\` | Service落地+蒸馏推进 |
| \`2026-05-20-task-5\` | 架构设计+团队能力提升 |

## 腾讯文档

- 架构手册: LfmqltpNrXeZ / 对话记录: LpoXmiLedEBK
- mcporter Token: \`49cb25c424e946198ae67bde80b17f9b\`（~2026-06-20 过期）
- 写入规范：\`doc.insert_markdown\` + \`base64_markdown\`，Node.js spawnSync

## 铁律

1. GBK 预防：中文文件读写用 Node.js \`fs('utf8')\`，禁 PowerShell
2. 每轮持久化：完成后追加 YYYY-MM-DD.md + 实质性对话追加到文档
3. 文件互斥：同一文件同一时间只允许一个会话写入

## 已完成（截至 2026-05-31）

**基础算法层**：元认知四阶段+RLHF v2+自指映射+三层防御+信息熵+feedback_bridge+蒸馏v3
**架构层**：P0/P1评估+§18-§21设计+B3拆分（7 Service）
**ModelRouterService**：Phase 1-5（21文件，108/108）
**B3 v2 MVC+Service**：7 Service+4 新 Service，231/231 全量回归
**蒸馏 v4**：Phase 1-3完成，v4+EWC（KL -49.2% vs v3），v4 noEWC 基线完成
**P1 依赖注入**：ServiceContainer + MetaCognitionService改造，31测试/218回归
**H1 错误隔离**：8 API try/except + _safe_call，35测试/333回归
**记忆层**：MemoryService+ConflictService+VersionService+KnowledgeExtraction，142/142回归
**§21 自主决策引擎**：Phase 1-4 全部完成
**§22 事件总线**：Phase 1-3 完成（12 topic，5 Phase 渐进迁移）

## 待推进

- **近期**：§22 Phase 4（EventBus→AutonomousEngine集成）
- **中期**：v5 NAS超参搜索 / §22 Phase 5（全面事件驱动）
- **远期**：v6 群体记忆共享 / 自主记忆管理 / AI OS化

## 蒸馏训练配置

- v3：\`C:\\Users\\1\\LLM\\Distilled\\distill_train_v3.py\`，KL -19.7%
- v4：\`distill_train_v4.py\`，TEMP=2.0, ALPHA=0.7, LR=1e-4
  - 教师logits：\`distill_v4_logits/\`（22个.pt，~3.1GB）
  - 输出：\`distill_v4_output/\`（model.safetensors ~3GB fp16 + ewc_checkpoints/）
  - v4+EWC结果：6 epochs，Loss 6.34→1.55，KL 7.10→1.83（-49.2%）
  - v4 noEWC结果：6 epochs，KL 7.10→3.48，Phase 3 avg KL=3.33

## 关键文件索引

- 设计：\`design_021_*.md\` / \`design_022_*.md\` / \`tech_roadmap_research_archive.md\`
- 蒸馏：\`distill_train_v4.py\` / \`distill_v4_output/\` / \`launch_v4_*.py\`
- 同步：\`sync_auto_*.js\` / \`sync_rounds_*.py\` / \`check_new_rounds.js\`
- 巡检：\`_patrol_*.js\` / \`verify_sync.py\`

## 早期工作 (05-12 归档)

- **五步迭代多角色调研**：三重压缩闭环策略（知识蒸馏→AWQ量化→GGUF通用化），9位权威专家5轮迭代
- 核心洞见：暗知识守恒定理、量化感知蒸馏(QAD)、数据排他协议优先于技术壁垒
- 生成3张可视化图表（架构图/研究架构图/财务模型）+ 可信度证据升级

## ~~⚠️ 待清理孤儿文件~~ ✅ 已清理 (2026-06-09)

4 个孤儿文件已删除：\`pii_call.ps1\` / \`cd CUsers1...txt\` / \`本文档基于\` / \`nul\`
`;

// --- task-5 diary append ---
const task5DiaryPath = 'C:/Users/1/WorkBuddy/2026-05-20-task-5/.workbuddy/memory/2026-06-15.md';
let task5Diary = '';
try {
  task5Diary = fs.readFileSync(task5DiaryPath, 'utf8');
} catch (e) {
  task5Diary = '# 2026-06-15 工作日志\n';
}
if (!task5Diary.includes('巡检 #27')) {
  task5Diary += '\n## 自动化巡检 #27 (17:08)\n\n';
  task5Diary += '- **文件总数**: 55 (排除缓存目录)\n';
  task5Diary += '- **变更**: +1 巡检脚本 _patrol_27.js\n';
  task5Diary += '- **COLLAB_STATE**: 2026-06-09T15:28 (6天前)\n';
  task5Diary += '- **残留提醒**: subchunk_*.txt + 嵌套Users/ 第5次提醒\n';
  task5Diary += '- 状态: 纯设计阶段稳定，无代码变更\n';
}

// Execute writes
console.log('=== Writing MEMORY.md files ===');
retryWrite('C:/Users/1/WorkBuddy/2026-05-20-task-5/.workbuddy/memory/MEMORY.md', task5Mem);
retryWrite('C:/Users/1/Desktop/fw 8ii/.workbuddy/memory/MEMORY.md', fw8Mem);
retryWrite(task5DiaryPath, task5Diary);

console.log('\n=== Done ===');
