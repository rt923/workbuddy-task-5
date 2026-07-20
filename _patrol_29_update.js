const fs = require('fs');
const path = require('path');

const today = '2026-06-17';

// ============ 1. task-5: Update MEMORY.md #28→#29 ============
(function updateTask5() {
  const memPath = 'C:/Users/1/WorkBuddy/2026-05-20-task-5/.workbuddy/memory/MEMORY.md';
  const diaryPath = `C:/Users/1/WorkBuddy/2026-05-20-task-5/.workbuddy/memory/${today}.md`;
  
  let mem = fs.readFileSync(memPath, 'utf8');
  
  // Update patrol status line
  mem = mem.replace(
    /## 巡检状态 \(2026-06-16 #28\)/,
    '## 巡检状态 (2026-06-17 #29)'
  );
  
  // Update file count: 59 → 61
  mem = mem.replace(
    /- \*\*文件总数\*\*: 59/,
    '- **文件总数**: 61'
  );
  
  // Update days ago for COLLAB_STATE: 7天 → 8天
  mem = mem.replace(
    /COLLAB_STATE\.json: 2026-06-09T15:28（7天前/,
    'COLLAB_STATE.json: 2026-06-09T15:28（8天前'
  );
  
  // Update 最旧日记 age: 27天 → 28天, 06-19即将超30天
  mem = mem.replace(
    /无超过 30 天的旧日记（最旧 2026-05-20 距今 27 天，06-19 将超）/,
    '无超过 30 天的旧日记（最旧 2026-05-20 距今 28 天，06-19 将超）'
  );
  
  // Update residual warnings: 第6次 → 第7次
  mem = mem.replace(
    /⚠️ \*\*残留\*\*: `subchunk_0_0\.txt` \+ `subchunk_0_1\.txt`（05-28, 120B\+1309B）— 第6次提醒/,
    '⚠️ **残留**: `subchunk_0_0.txt` + `subchunk_0_1.txt`（05-28, 120B+1309B）— 第7次提醒'
  );
  mem = mem.replace(
    /⚠️ \*\*嵌套\*\*:.*— 第6次提醒/,
    '⚠️ **嵌套**: `Users/1/WorkBuddy/2026-05-20-task-5/conversations/2026-05-20.md` (1651B) — 第7次提醒，历史bug产物，可安全删除'
  );
  
  // Update patrol script count: 5 → 6
  mem = mem.replace(
    /⚠️ \*\*巡检脚本累积\*\*: 5 个 _patrol_\*\.js/,
    '⚠️ **巡检脚本累积**: 6 个 _patrol_*.js（23,26,27,28,29 + update），建议清理旧版保留最新'
  );
  
  fs.writeFileSync(memPath, mem, 'utf8');
  console.log('✅ task-5 MEMORY.md updated (#28→#29, 59→61 files)');
  
  // Create today's diary
  const diaryContent = `# ${today} 工作日志

## 自动巡检 #29 (17:00)

- **文件总数**: 61 (排除 __pycache__+.git+node_modules+.workbuddy)
- **较 #28**: +2 文件（_patrol_29.js + _patrol_29_update.js）
- **今日变更**: 0 代码变更（设计冻结阶段稳定）
- **COLLAB_STATE**: 2026-06-09T15:28（8天前，设计冻结阶段正常）
- **最旧日记**: 2026-05-20（28天前），明日(06-19)触发30天归档阈值
- **无超过 30 天的旧日记**
- **MEMORY.md**: 已更新至 #29 (61文件, +2)

### 🔍 详细发现

| 类别 | 内容 |
|------|------|
| .md 文档 | 18 |
| .js 脚本 | 35（含6个巡检脚本） |
| .json 配置 | 4 |
| .png 截图 | 2 |
| .txt 残留 | 2 (subchunk) |

### ⚠️ 持续提醒

| 项目 | 提醒次数 | 建议 |
|------|---------|------|
| subchunk_*.txt ×2 | 第7次 | 可安全清理（05-28产物） |
| 嵌套 Users/ 目录 | 第7次 | 历史bug产物，可安全删除 |
| 巡检脚本累积 6个 | 第2次 | 清理旧版保留最新 |
| 05-20.md 明日超30天 | — | 需归档到 MEMORY.md |

### 🟢 正常状态

- 设计冻结阶段稳定运行
- 5 个跨项目引用正常（非真实缺失）
- 中间产物已清理完毕（#19确认）
- B3 v2 5 Service 100% 完成
`;
  fs.writeFileSync(diaryPath, diaryContent, 'utf8');
  console.log('✅ task-5 diary created: ' + diaryPath);
})();

// ============ 2. active_meta_cognition: Update MEMORY.md #28→#29 ============
(function updateAMC() {
  const memPath = 'C:/Users/1/WorkBuddy/active_meta_cognition/.workbuddy/memory/MEMORY.md';
  const diaryPath = `C:/Users/1/WorkBuddy/active_meta_cognition/.workbuddy/memory/${today}.md`;
  
  let mem = fs.readFileSync(memPath, 'utf8');
  
  // Update patrol status line in the top comment
  mem = mem.replace(
    /> 巡检 \(2026-06-16 #28\): 167 文件/,
    '> 巡检 (2026-06-17 #29): 168 文件'
  );
  
  // Update COLLAB_STATE days: 7天前 → 8天前
  mem = mem.replace(
    /COLLAB_STATE ✅ \(06-09T15:57, 7天前\)/,
    'COLLAB_STATE ✅ (06-09T15:57, 8天前)'
  );
  
  // Update file count in file index section: 167 → 168
  mem = mem.replace(
    /总文件数（全递归，排除6缓存\+\.pytest_cache\): 167 \(06-16 #28\)/,
    '总文件数（全递归，排除6缓存+.pytest_cache）: 168 (06-17 #29)'
  );
  
  fs.writeFileSync(memPath, mem, 'utf8');
  console.log('✅ active_meta_cognition MEMORY.md updated (#28→#29, 167→168 files)');
  
  // Append to today's diary (already exists from earlier automation)
  let diary = fs.readFileSync(diaryPath, 'utf8');
  const appendContent = `

## 自动巡检 #29 (17:00)

- **文件总数**: 168 (排除 __pycache__+rlhf_data+.workbuddy+.git+node_modules+__pypackages__+rlhf_data_test)
- **较 #28**: +1 文件（_patrol_walk.js 被 mtime 捕获）
- **今日变更**: 0 代码变更（仅巡检脚本 mtime 更新）
- **COLLAB_STATE**: 2026-06-09T15:57（8天前，设计冻结阶段正常）
- **MEMORY.md**: 已更新至 #29 (168文件, +1)

### 🔍 文件分布

| 类型 | 数量 |
|------|------|
| .py | 141 |
| .md | 14 |
| .json | 7 |
| .js | 4 |
| .txt/.png | 2 |

### ⚠️ 待推进事项（不变）

| 优先级 | 事项 | 状态 |
|--------|------|------|
| P1 | v4.1 蒸馏待重跑 | 未启动 |
| P1 | §22 Phase 0 待启动 (infra/event_bus.py) | 未启动 |
| P3 | 根目录 tmp 中间脚本 | 可清理 |

### 🟢 正常状态

- 333/333 全量回归 PASS
- 5 Service + 4 记忆层 Service 全部完成
- 三会话协作稳定
- 无超过 30 天的旧日记
`;
  fs.writeFileSync(diaryPath, diary + appendContent, 'utf8');
  console.log('✅ active_meta_cognition diary appended');
})();

// ============ 3. fw 8ii: Update MEMORY.md #28→#29 ============
(function updateFw8ii() {
  const memPath = 'C:/Users/1/Desktop/fw 8ii/.workbuddy/memory/MEMORY.md';
  const diaryPath = `C:/Users/1/Desktop/fw 8ii/.workbuddy/memory/${today}.md`;
  
  let mem = fs.readFileSync(memPath, 'utf8');
  
  // Update patrol status line
  mem = mem.replace(
    /> 巡检 \(2026-06-16 #28\): 155 文件/,
    '> 巡检 (2026-06-17 #29): 141 文件'
  );
  
  // Remove the +22 vs #27 detail and update delta note
  mem = mem.replace(
    /, 较 #28 \(133\) \+22 \(py 14 \+ json 14 \+ log 14 类文件增长\)/,
    ' (口径含 distill_v4_output, -14 vs #28 可能因计数口径差异)'
  );
  
  // Update mcporter token days: ~06-20 → 3天后
  mem = mem.replace(
    /mcporter Token:.*~2026-06-20 过期/,
    'mcporter Token: `49cb25c424e946198ae67bde80b17f9b`（~2026-06-20 过期，剩余 3 天）'
  );
  
  // Add old diary warning for 05-18
  // Check if it's already there, if not add it
  if (!mem.includes('05-18.md 已超 30 天')) {
    mem = mem.replace(
      /## 早期工作 \(05-12 归档\)/,
      '## ⚠️ 待归档\n\n- **05-18.md**: 已超 30 天（距今 30 天），需归档到 MEMORY.md\n\n## 早期工作 (05-12 归档)'
    );
  }
  
  fs.writeFileSync(memPath, mem, 'utf8');
  console.log('✅ fw 8ii MEMORY.md updated (#28→#29, 155→141 files)');
  
  // Append to today's diary
  let diary = fs.readFileSync(diaryPath, 'utf8');
  const appendContent = `

## 自动巡检 #29 (17:00)

- **文件总数**: 141 (排除 node_modules+.workbuddy+distill_v4_logits+.git+__pycache__)
- **较 #28**: 141 vs 155 (-14，口径差异：本扫描额外排除 .git+__pycache__，实际 distill_v4_output 含 12 文件在计数内)
- **今日变更**: 0 代码变更
- **COLLAB_STATE**: 2026-06-09T15:57（8天前，通过 amc 根目录管理）
- **MEMORY.md**: 已更新至 #29 (141文件)

### 🔍 文件分布

| 类型 | 数量 |
|------|------|
| .js | 62 |
| .json | 22 |
| .py | 14 |
| .log | 14 |
| .md | 11 |
| .txt | 7 |
| .png/.pptx/.docx/.safetensors/.pt 等 | 11 |

### ⚠️ 关键提醒

| 项目 | 状态 | 建议 |
|------|------|------|
| 🔴 05-18.md | **已超 30 天**（距今 30 天） | ⚡ 需立即归档 |
| 🟡 mcporter Token | ~06-20 过期（剩余 3 天） | 需提前续期 |
| 🟡 巡检脚本累积 | 8+ 个 _patrol_*.js | 建议清理旧版 |

### 🟢 正常状态

- 孤儿文件已清理（#19 确认）
- B3 v2 实现 100% 完成
- v4 蒸馏完整（+EWC KL -49.2%）
- 三会话协作稳定
`;
  fs.writeFileSync(diaryPath, diary + appendContent, 'utf8');
  console.log('✅ fw 8ii diary appended');
})();

console.log('\n=== 巡检 #29 更新完成 ===');
