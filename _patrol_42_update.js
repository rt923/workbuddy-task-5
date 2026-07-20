'use strict';
const fs = require('fs');
const path = require('path');

function read(p) {
  return fs.readFileSync(p, 'utf8');
}
function write(p, c) {
  fs.writeFileSync(p, c, 'utf8');
  console.log('[WRITE] ' + p);
}
// 精确替换（必须命中一次，避免静默失败）
function replaceOnce(content, oldStr, newStr, label) {
  const n = content.split(oldStr).length - 1;
  if (n !== 1) {
    throw new Error('替换失败 [' + label + ']: 命中 ' + n + ' 次（期望 1）');
  }
  return content.replace(oldStr, newStr);
}

const base = 'C:/Users/1/WorkBuddy';
const dirs = {
  task5: base + '/2026-05-20-task-5',
  amc: base + '/active_meta_cognition',
  fw8ii: 'C:/Users/1/Desktop/fw 8ii'
};
const today = '2026-07-14';
const ts = '2026-07-14 16:55 (GMT+8)';

// ===================== task-5 =====================
{
  const memP = path.join(dirs.task5, '.workbuddy/memory/MEMORY.md');
  let c = read(memP);

  // 巡检状态头
  c = replaceOnce(c,
    '## 巡检状态 (2026-07-13 #41) — 83 文件\n' +
    '- **文件总数**: 83 文件（排除 .workbuddy/缓存/二进制数据/蒸馏输出目录）\n' +
    '- vs #40: 85 → 83 (-2) [口径校准：统一排除 .workbuddy+蒸馏/缓存数据目录，非文件删除]\n' +
    '- 巡检时间: 2026-07-13 17:10 (GMT+8)\n' +
    '- 设计冻结维持：本次仅巡检产物与 mtime 触碰，无新增内容文件',
    '## 巡检状态 (2026-07-14 #42) — 87 文件\n' +
    '- **文件总数**: 87 文件（排除 .workbuddy/缓存/二进制数据/蒸馏输出目录）\n' +
    '- vs #41: 83 → 87 (+4) [+3 内容文件(架构即未来 OCR 交叉解读/精读笔记/overview) +1 巡检脚本]\n' +
    '- 巡检时间: ' + ts + '\n' +
    '- 设计冻结打破：今日新增《架构即未来》研读交付（OCR 全本 659 页 + 交叉解读 + 三章精读笔记）',
    'task5-header');

  // 知识资产：补充架构即未来文件
  c = replaceOnce(c,
    '## 知识资产\n\n' +
    '- **模型能力搬运方法谱系**: 6 条方法（蒸馏/量化/剪枝/LoRA+投机解码/知识提取），AMD 890M/20GB 战术：QLoRA + INT4 量化\n' +
    '- **B3 v2 深度解读**: 腾讯文档 LPfIRhesDCpR\n' +
    '- **蒸馏方法论文档**: 腾讯文档 LESInuzkGvsB',
    '## 知识资产\n\n' +
    '- **模型能力搬运方法谱系**: 6 条方法（蒸馏/量化/剪枝/LoRA+投机解码/知识提取），AMD 890M/20GB 战术：QLoRA + INT4 量化\n' +
    '- **B3 v2 深度解读**: 腾讯文档 LPfIRhesDCpR\n' +
    '- **蒸馏方法论文档**: 腾讯文档 LESInuzkGvsB\n' +
    '- **《架构即未来》全本 OCR + 交叉解读** (2026-07-14): `架构即未来_研读与交叉解读.md`(AKF 三脚凳/扩展立方体↔B3 v2 五-Service 映射) + `架构即未来_精读笔记_第13_19_28章.md`(第13/19/28章精读，可靠性治理铁三角) + `overview.md`(概览)',
    'task5-knowledge');

  // 追加 #42 巡检发现
  c += '\n## 2026-07-14 巡检发现 #42\n' +
    '- 上次巡检: #41 (2026-07-13 17:10 GMT+8)，本巡检验证至 ' + ts + '\n' +
    '- 口径: 延续 #41（严格排除 .workbuddy 整树 + 缓存/二进制数据/蒸馏输出目录）\n' +
    '- 实际文件数: 87（vs #41 83, +4）\n' +
    '- 新增/变更内容文件（3 个，mtime 今日，均未在 #41 记录 → 已补录至「知识资产」）:\n' +
    '  - [内容] 架构即未来_研读与交叉解读.md (9KB, 7/14) — 《架构即未来》↔人类社会×B3 v2 交叉解读\n' +
    '  - [内容] 架构即未来_精读笔记_第13_19_28章.md (24.6KB, 7/14) — 第13/19/28章逐段精读\n' +
    '  - [内容] overview.md (1.7KB, 7/14) — OCR+交叉解读概览\n' +
    '  - [infra] _patrol_42.js (4.5KB, 7/14) — 本次巡检脚本\n' +
    '- 关联里程碑: 同日本会话完成 B3 v2 全量验证 603 passed（见 2026-07-14.md 与 MEMORY「B3 v2 架构」节）\n' +
    '- ⚠️ 超30天日记（10 篇，建议归档后删除）: 2026-05-31 / 06-02~06-05 / 06-07 / 06-09~06-12.md\n';

  write(memP, c);

  // 今日日记追加巡检记录
  const diaryP = path.join(dirs.task5, '.workbuddy/memory', today + '.md');
  let d = read(diaryP);
  d += '\n## 巡检 #42（自动化，16:55）\n' +
    '- 文件数 87（vs #41 83, +4）；新增 3 个《架构即未来》内容文件已补录 MEMORY「知识资产」节\n' +
    '- 关联：B3 v2 全量 603 passed 实盘确认 / 《架构即未来》全本 OCR(659页) 已落盘\n';
  write(diaryP, d);
}

// ===================== active_meta_cognition =====================
{
  const memP = path.join(dirs.amc, '.workbuddy/memory/MEMORY.md');
  let c = read(memP);

  // §22 事件总线：补充实现落地
  c = replaceOnce(c,
    '## §22 事件总线 (5/27 设计完成)\n' +
    '- 设计文件 `design_022_event_bus.md` (~500行)\n' +
    '- 审计 33 隐式通信点 → 12 核心 topic + 通配符订阅 + 中间件链\n' +
    '- 5 Phase 渐进迁移，纯 Python 零依赖，同步优先，与 §21 双向集成（最长关键路径）',
    '## §22 事件总线 (5/27 设计完成 → 2026-07-14 实现落地)\n' +
    '- 设计文件 `design_022_event_bus.md` (~500行)\n' +
    '- 审计 33 隐式通信点 → 12 核心 topic + 通配符订阅 + 中间件链\n' +
    '- 5 Phase 渐进迁移，纯 Python 零依赖，同步优先，与 §21 双向集成（最长关键路径）\n' +
    '- ✅ **实现已落地 (2026-07-14 验证)**: `apps/core/infra/event_bus.py` 已实现；测试 `tests/test_event_bus.py` + `test_event_bus_phase1.py` + `test_event_bus_phase2_3.py`（Phase 1 + Phase 2-3）全部纳入 603 全量回归',
    'amc-eventbus');

  // 全量回归基线：333 → 603
  c = replaceOnce(c,
    '- 333/333 PASS (5/27)：187 (B3 V2) + 142 (记忆层) + 35 (错误隔离) − 1 (既有无关)\n' +
    '- ⚠️ 7/13 新增 3 测试套件后未重跑，状态待确认',
    '- **603/603 PASS (2026-07-14 实盘确认)**：B3 V2 5 Service + 记忆层 + 错误隔离 + §22 事件总线 + §21 自主决策引擎 全量转绿（连续两次稳定）\n' +
    '- 历史基线 333/333 PASS (5/27) → 经 7/13–7/14 补 ModelRouter 测试 + 修 2 生产 bug + 修跨文件 torch mock 污染 + 根 conftest.py，升至 603',
    'amc-baseline');

  // 文件索引：补充新测试/实现
  c = replaceOnce(c,
    '- 运行时数据: rlhf_data/（建议定期清理）；巡检脚本 _patrol_*.js 累积 19 个（建议清理旧版）',
    '- §22 事件总线实现: apps/core/infra/event_bus.py + tests/test_event_bus.py / test_event_bus_phase1.py / test_event_bus_phase2_3.py\n' +
    '- §21 自主决策引擎测试: tests/test_autonomous_engine.py (52KB)\n' +
    '- H1 错误隔离测试: tests/test_error_isolation.py；根 conftest.py（抑制跨文件 torch mock 污染）\n' +
    '- 运行时数据: rlhf_data/（建议定期清理）；.pytest_cache/（建议定期清理）；巡检脚本 _patrol_*.js 累积 19+ 个（建议清理旧版）',
    'amc-fileindex');

  // 巡检历史索引：延伸到 #42
  c = replaceOnce(c,
    '- 项目内巡检 #36(178文件,7/8) → #40/#41(189文件,7/13)：7/13 设计冻结打破，6 文件实质改动',
    '- 项目内巡检 #36(178文件,7/8) → #40/#41(189文件,7/13) → #42(197文件,7/14)：7/14 §22 事件总线+§21 自主决策引擎测试落地，全量 603 PASS 实盘确认',
    'amc-patrolidx');

  write(memP, c);

  // 今日日记追加
  const diaryP = path.join(dirs.amc, '.workbuddy/memory', today + '.md');
  let d = read(diaryP);
  d += '\n## 巡检 #42（自动化，16:55）\n' +
    '- 文件数 197（vs #41 189, +8）；新增 6 个测试/配置（event_bus×3 + autonomous_engine + error_isolation + 根 conftest.py），已补录 MEMORY\n' +
    '- 里程碑校正：MEMORY「全量回归基线」333/333 → 603/603（2026-07-14 实盘确认）；§22 事件总线「Phase 0 待启动」→ 已实现并测试\n';
  write(diaryP, d);
}

// ===================== fw 8ii =====================
{
  const memP = path.join(dirs.fw8ii, '.workbuddy/memory/MEMORY.md');
  let c = read(memP);

  c = replaceOnce(c,
    '## 巡检状态 (2026-07-13 #41) — 135 文件\n' +
    '- **文件总数**: 135 文件（排除 .workbuddy/缓存/二进制数据/蒸馏输出目录）\n' +
    '- vs #40: 147 → 135 (-12) [口径校准：统一排除 .workbuddy+蒸馏/缓存数据目录，非文件删除]\n' +
    '- 巡检时间: 2026-07-13 17:10 (GMT+8)\n' +
    '- 设计冻结维持：本次仅巡检产物与 mtime 触碰，无新增内容文件',
    '## 巡检状态 (2026-07-14 #42) — 145 文件\n' +
    '- **文件总数**: 145 文件（排除 .workbuddy/缓存/二进制数据/蒸馏输出目录）\n' +
    '- vs #41: 135 → 145 (+10) [口径校准延续；实质内容无新增，增量为巡检/同步基础设施]\n' +
    '- 巡检时间: ' + ts + '\n' +
    '- 设计冻结维持：本次仅巡检产物与 mtime 触碰，无新增内容文件',
    'fw8ii-header');

  c += '\n## 2026-07-14 巡检发现 #42\n' +
    '- 上次巡检: #41 (2026-07-13 17:10 GMT+8)，本巡检验证至 ' + ts + '\n' +
    '- 口径: 延续 #41（严格排除 .workbuddy 整树 + 缓存/二进制数据/蒸馏输出目录）\n' +
    '- 实际文件数: 145（vs #41 135, +10）；自 #41 无新增内容文件（mtime 窗口 0 命中），+10 为口径/基础设施累积\n' +
    '- 今日日记 2026-07-14.md 此前缺失 → 本次创建\n' +
    '- ⚠️ 超30天日记（10 篇，建议归档后删除）: 2026-05-31 / 06-01~06-05 / 06-09~06-12.md\n';

  write(memP, c);

  // 创建今日日记（不存在）
  const diaryP = path.join(dirs.fw8ii, '.workbuddy/memory', today + '.md');
  const diaryContent = '# 2026-07-14 工作日志\n\n' +
    '## 巡检 #42（自动化，16:55）\n' +
    '- 文件数 145（vs #41 135, +10）；设计冻结维持，自 #41 无新增内容文件\n' +
    '- 跨项目同步：amc §22 事件总线已实现并测试(603 PASS)；task-5 新增《架构即未来》研读三件套\n' +
    '- 待用户关注：mcporter Token 过期 ~24 天(06-20) 待续期；10 篇超30天日记待归档\n';
  write(diaryP, diaryContent);
}

console.log('\n[DONE] 三项目 MEMORY.md + 今日日记更新完成');
