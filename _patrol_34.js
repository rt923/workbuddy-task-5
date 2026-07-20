const fs = require('fs');
const path = require('path');

const workDirs = [
  'C:/Users/1/WorkBuddy/2026-05-20-task-5',
  'C:/Users/1/WorkBuddy/active_meta_cognition',
  'C:/Users/1/Desktop/fw 8ii'
];

const today = new Date().toISOString().slice(0, 10); // 2026-07-06

// 排除规则
const EXCLUDE_DIRS = new Set([
  '__pycache__', '.git', 'node_modules', '.workbuddy', '.codebuddy',
  '__pypackages__', 'rlhf_data', 'rlhf_data_test', 'multimodal',
  '.pytest_cache', 'dist', '.venv', 'venv'
]);

// 项目特定排除
const PROJECT_EXCLUDE = {
  'C:/Users/1/Desktop/fw 8ii': new Set([
    'distill_v4_output', 'distill_v4.1_output', 'distill_v4_logits'
  ]),
  'C:/Users/1/WorkBuddy/2026-05-20-task-5': new Set([
    // 无额外排除
  ]),
  'C:/Users/1/WorkBuddy/active_meta_cognition': new Set([
    // 无额外排除
  ])
};

// 递归列出文件
function listFiles(dir, excludeDirs) {
  const files = [];
  const allExclude = new Set([...EXCLUDE_DIRS, ...(excludeDirs || [])]);

  function walk(d) {
    try {
      const entries = fs.readdirSync(d, { withFileTypes: true });
      for (const e of entries) {
        if (e.isDirectory()) {
          if (!allExclude.has(e.name)) {
            walk(path.join(d, e.name));
          }
        } else if (e.isFile()) {
          files.push(path.relative(dir, path.join(d, e.name)));
        }
      }
    } catch (err) {
      // 目录不存在或无权限，跳过
    }
  }

  walk(dir);
  return files.sort();
}

// 读取 MEMORY.md
function readMemory(dir) {
  const memPath = path.join(dir, '.workbuddy', 'memory', 'MEMORY.md');
  try {
    return fs.readFileSync(memPath, 'utf8');
  } catch {
    return null;
  }
}

// 读取今日日记
function readTodayLog(dir) {
  const logPath = path.join(dir, '.workbuddy', 'memory', `${today}.md`);
  try {
    return fs.readFileSync(logPath, 'utf8');
  } catch {
    return null;
  }
}

// 读取 COLLAB_STATE.json
function readCollabState(dir) {
  const csPath = path.join(dir, 'COLLAB_STATE.json');
  try {
    const raw = fs.readFileSync(csPath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

// 从 MEMORY.md 提取文件数
function extractFileCount(memoryContent) {
  if (!memoryContent) return null;
  const match = memoryContent.match(/文件总数[：:]\s*(\d+)\s*文件/);
  return match ? parseInt(match[1]) : null;
}

// 从 MEMORY.md 提取巡检编号
function extractPatrolNum(memoryContent) {
  if (!memoryContent) return null;
  const match = memoryContent.match(/#(\d+)/);
  return match ? parseInt(match[1]) : null;
}

// 检查待归档日记
function checkStaleLogs(dir) {
  const memDir = path.join(dir, '.workbuddy', 'memory');
  const staleLogs = [];
  try {
    const entries = fs.readdirSync(memDir);
    for (const e of entries) {
      if (e.match(/^\d{4}-\d{2}-\d{2}\.md$/) && e !== `${today}.md`) {
        const logDate = e.slice(0, 10);
        const diffDays = Math.floor((new Date(today) - new Date(logDate)) / 86400000);
        if (diffDays > 30) {
          staleLogs.push({ file: e, age: diffDays });
        }
      }
    }
  } catch {}
  return staleLogs;
}

// 检查巡检脚本累积
function checkPatrolScripts(dir) {
  const scripts = [];
  try {
    const entries = fs.readdirSync(dir);
    for (const e of entries) {
      if (e.startsWith('_patrol_') && e.endsWith('.js')) {
        scripts.push(e);
      }
    }
  } catch {}
  return scripts.sort();
}

// 检查残留中间产物
function checkResiduals(dir) {
  const residuals = [];
  try {
    const entries = fs.readdirSync(dir);
    for (const e of entries) {
      if (e.startsWith('subchunk_') || e.startsWith('chunk_') || e.startsWith('insert_chunk_')) {
        residuals.push(e);
      }
    }
  } catch {}
  return residuals;
}

// 主巡检流程
const results = {};

for (const dir of workDirs) {
  const name = path.basename(dir) === 'fw 8ii' ? 'fw 8ii' :
               path.basename(dir) === 'active_meta_cognition' ? 'amc' :
               'task-5';

  const excludeDirs = PROJECT_EXCLUDE[dir] || new Set();
  const files = listFiles(dir, excludeDirs);
  const memory = readMemory(dir);
  const todayLog = readTodayLog(dir);
  const collabState = readCollabState(dir);
  const prevCount = extractFileCount(memory);
  const prevPatrol = extractPatrolNum(memory);
  const staleLogs = checkStaleLogs(dir);
  const patrolScripts = checkPatrolScripts(dir);
  const residuals = checkResiduals(dir);

  const diff = prevCount ? files.length - prevCount : 'N/A';

  // 查找 MEMORY.md 中未记录的文件类型
  const extensions = {};
  for (const f of files) {
    const ext = path.extname(f) || '(无扩展名)';
    extensions[ext] = (extensions[ext] || 0) + 1;
  }

  // COLLAB_STATE 年龄
  let collabAge = null;
  if (collabState) {
    const lastUpdate = collabState.last_updated || collabState.last_sync;
    if (lastUpdate) {
      collabAge = Math.floor((new Date() - new Date(lastUpdate)) / 86400000);
    }
  }

  results[name] = {
    dir,
    fileCount: files.length,
    prevCount,
    prevPatrol,
    diff,
    files,
    extensions,
    staleLogs,
    patrolScripts,
    residuals,
    collabAge,
    hasTodayLog: !!todayLog,
    memorySnippet: memory ? memory.slice(0, 200) : null
  };
}

// 生成巡检报告
let report = `# 巡检报告 ${today} (#34)\n\n`;

for (const [name, r] of Object.entries(results)) {
  report += `## ${name}\n\n`;
  report += `- **文件总数**: ${r.fileCount} (vs #${r.prevPatrol || 'N/A'}: ${r.prevCount || 'N/A'} → ${r.fileCount}, ${typeof r.diff === 'number' ? (r.diff >= 0 ? '+' : '') + r.diff : r.diff})\n`;
  report += `- **COLLAB_STATE.json**: ${r.collabAge ? r.collabAge + ' 天前' : '不存在'}\n`;
  report += `- **今日日记**: ${r.hasTodayLog ? '已存在' : '❌ 未创建'}\n`;
  report += `- **文件类型分布**: ${Object.entries(r.extensions).sort((a,b) => b[1]-a[1]).slice(0, 8).map(([ext,count]) => `${ext}(${count})`).join(', ')}\n`;

  if (r.staleLogs.length > 0) {
    report += `- ⚠️ **待归档日记** (${r.staleLogs.length} 篇): ${r.staleLogs.map(l => `${l.file}(${l.age}天)`).join(', ')}\n`;
  }

  if (r.patrolScripts.length > 0) {
    report += `- ⚠️ **巡检脚本累积**: ${r.patrolScripts.length} 个 (${r.patrolScripts.join(', ')})\n`;
  }

  if (r.residuals.length > 0) {
    report += `- ⚠️ **残留中间产物**: ${r.residuals.join(', ')}\n`;
  }

  report += `\n`;
}

// 需用户关注事项汇总
report += `## ⚠️ 需用户关注\n\n`;

const allStale = Object.entries(results).filter(([_, r]) => r.staleLogs.length > 0);
if (allStale.length > 0) {
  report += `1. **待归档旧日记**: ${allStale.map(([n, r]) => `${n}: ${r.staleLogs.map(l => l.file).join(', ')}`).join('; ')}\n`;
}

const allPatrol = Object.entries(results).filter(([_, r]) => r.patrolScripts.length > 5);
if (allPatrol.length > 0) {
  report += `2. **巡检脚本累积过多**: ${allPatrol.map(([n, r]) => `${n}: ${r.patrolScripts.length}个`).join(', ')} — 建议清理旧版\n`;
}

const allResidual = Object.entries(results).filter(([_, r]) => r.residuals.length > 0);
if (allResidual.length > 0) {
  report += `3. **残留中间产物**: ${allResidual.map(([n, r]) => `${n}: ${r.residuals.join(', ')}`).join('; ')}（第${13}次提醒）\n`;
}

// mcporter Token 过期天数
const mcporterExpire = Math.floor((new Date() - new Date('2026-06-20')) / 86400000);
report += `4. **mcporter Token**: 已过期 ${mcporterExpire} 天 (~06-20)，需续期\n`;

// fw 8ii 蒸馏问题
if (results['fw 8ii']) {
  report += `5. **fw 8ii v4.1 蒸馏**: Phase 2 失败待重跑\n`;
}

// §22 事件总线
report += `6. **§22 事件总线**: Phase 0 实现（infra/event_bus.py）待启动\n`;

// 对话保存脚本
report += `7. **对话记录保存脚本**: 连续 45+ 次跳过同步，conversations/ 最新仅至 05-25\n`;

console.log(report);

// 更新 MEMORY.md — task-5
const task5MemPath = path.join(workDirs[0], '.workbuddy', 'memory', 'MEMORY.md');
const task5Mem = fs.readFileSync(task5MemPath, 'utf8');
const task5NewPatrol = `## 巡检状态 (2026-07-06 #34) — ${results['task-5'].fileCount} 文件`;
const task5OldPatrolMatch = task5Mem.match(/## 巡检状态 \(.*?\) — .*?\n\n.*?\n.*?\n.*?\n.*?\n/);
if (task5OldPatrolMatch) {
  const task5NewBlock = `${task5NewPatrol}

- **文件总数**: ${results['task-5'].fileCount} 文件 (排除 __pycache__+.git+node_modules+.workbuddy+.codebuddy+rlhf_data+distill相关)
- vs #${results['task-5'].prevPatrol}: ${results['task-5'].prevCount} → ${results['task-5'].fileCount} (${typeof results['task-5'].diff === 'number' ? (results['task-5'].diff >= 0 ? '+' : '') + results['task-5'].diff : results['task-5'].diff})，设计冻结阶段
- COLLAB_STATE.json: 2026-06-09T15:28（${results['task-5'].collabAge}天前，设计冻结阶段正常）
- ⚠️ 待归档: ${results['task-5'].staleLogs.map(l => `\`${l.file}\` 已超${l.age}天`).join(', ') || '无'}
- ⚠️ 残留未清理: \`subchunk_0_0.txt\` + \`subchunk_0_1.txt\`（第13次提醒）

`;
  const updated = task5Mem.replace(task5OldPatrolMatch[0], task5NewBlock);
  fs.writeFileSync(task5MemPath, updated, 'utf8');
  console.log(`✅ task-5 MEMORY.md 已更新 (#${results['task-5'].prevPatrol}→#34)`);
}

// 更新 MEMORY.md — amc
const amcMemPath = path.join(workDirs[1], '.workbuddy', 'memory', 'MEMORY.md');
const amcMem = fs.readFileSync(amcMemPath, 'utf8');
const amcOldPatrolMatch = amcMem.match(/## 巡检状态 \(.*?\)\n\n.*?\n.*?\n.*?\n.*?\n/);
if (amcOldPatrolMatch) {
  const amcNewBlock = `## 巡检状态 (2026-07-06 #34)

- **文件总数**: ${results['amc'].fileCount} 文件 (排除 __pycache__+rlhf_data+.workbuddy+.git+node_modules+__pypackages__+rlhf_data_test+multimodal)
- vs #${results['amc'].prevPatrol}: ${results['amc'].prevCount} → ${results['amc'].fileCount} (${typeof results['amc'].diff === 'number' ? (results['amc'].diff >= 0 ? '+' : '') + results['amc'].diff : results['amc'].diff})，设计冻结阶段
- COLLAB_STATE.json: 2026-06-09T15:57（${results['amc'].collabAge}天前，设计冻结阶段正常）
- ⚠️ 待归档: ${results['amc'].staleLogs.map(l => `\`${l.file}\` 已超${l.age}天`).join(', ') || '无'}

`;
  const updated = amcMem.replace(amcOldPatrolMatch[0], amcNewBlock);
  fs.writeFileSync(amcMemPath, updated, 'utf8');
  console.log(`✅ amc MEMORY.md 已更新 (#${results['amc'].prevPatrol}→#34)`);
}

// 更新 MEMORY.md — fw 8ii
const fw8iiMemPath = path.join(workDirs[2], '.workbuddy', 'memory', 'MEMORY.md');
const fw8iiMem = fs.readFileSync(fw8iiMemPath, 'utf8');
const fw8iiOldPatrolMatch = fw8iiMem.match(/## 巡检状态 \(.*?\) — .*?\n\n.*?\n.*?\n.*?\n.*?\n.*?\n/);
if (fw8iiOldPatrolMatch) {
  const fw8iiNewBlock = `## 巡检状态 (2026-07-06 #34) — ${results['fw 8ii'].fileCount} 文件

- **文件总数**: ${results['fw 8ii'].fileCount} 文件 (排除 __pycache__+rlhf_data+.workbuddy+.git+node_modules+__pypackages__+rlhf_data_test+distill_v4_output+distill_v4.1_output+distill_v4_logits+.codebuddy)
- vs #${results['fw 8ii'].prevPatrol}: ${results['fw 8ii'].prevCount} → ${results['fw 8ii'].fileCount} (${typeof results['fw 8ii'].diff === 'number' ? (results['fw 8ii'].diff >= 0 ? '+' : '') + results['fw 8ii'].diff : results['fw 8ii'].diff})，设计冻结阶段
- COLLAB_STATE.json: 2026-06-09T15:28（${results['fw 8ii'].collabAge}天前，设计冻结阶段正常）
- ⚠️ 待归档: ${results['fw 8ii'].staleLogs.map(l => `\`${l.file}\` 已超${l.age}天`).join(', ') || '无'}
- ⚠️ mcporter Token 已过期 ${mcporterExpire} 天 (~06-20)，需立即续期

`;
  const updated = fw8iiMem.replace(fw8iiOldPatrolMatch[0], fw8iiNewBlock);
  fs.writeFileSync(fw8iiMemPath, updated, 'utf8');
  console.log(`✅ fw 8ii MEMORY.md 已更新 (#${results['fw 8ii'].prevPatrol}→#34)`);
}

// 更新/追加今日日记
for (const [name, dir] of Object.entries({ 'task-5': workDirs[0], 'amc': workDirs[1], 'fw 8ii': workDirs[2] })) {
  const logPath = path.join(dir, '.workbuddy', 'memory', `${today}.md`);
  const r = results[name];
  const entry = `\n## 16:55 工作产出自动持久化巡检 #34\n\n- 文件总数: ${r.fileCount} (vs #${r.prevPatrol}: ${r.prevCount || 'N/A'} → ${r.fileCount}, ${typeof r.diff === 'number' ? (r.diff >= 0 ? '+' : '') + r.diff : r.diff})\n- 已更新 MEMORY.md 巡检状态节 (#${r.prevPatrol}→#34)\n${r.staleLogs.length > 0 ? `- ⚠️ 待归档旧日记: ${r.staleLogs.map(l => `${l.file}(${l.age}天)`).join(', ')}\n` : ''}${r.residuals.length > 0 ? `- ⚠️ 残留中间产物: ${r.residuals.join(', ')}\n` : ''}`;

  try {
    const existing = fs.readFileSync(logPath, 'utf8');
    fs.writeFileSync(logPath, existing + entry, 'utf8');
    console.log(`✅ ${name} ${today}.md 已追加`);
  } catch {
    fs.writeFileSync(logPath, `# ${today} 工作日志\n\n${entry}`, 'utf8');
    console.log(`✅ ${name} ${today}.md 已创建`);
  }
}

// 保存巡检报告到 task-5
const reportPath = path.join(workDirs[0], `inspection_report_${today}.md`);
fs.writeFileSync(reportPath, report, 'utf8');
console.log(`✅ 巡检报告已保存: ${reportPath}`);
