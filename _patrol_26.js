const fs = require('fs');
const path = require('path');

const workDirs = [
  'C:/Users/1/WorkBuddy/2026-05-20-task-5',
  'C:/Users/1/WorkBuddy/active_meta_cognition',
  'C:/Users/1/Desktop/fw 8ii'
];

const today = new Date().toISOString().slice(0,10);
const EXCLUDE_DIRS = new Set(['__pycache__', '.git', 'node_modules', '.workbuddy', '__pypackages__', '.pytest_cache', 'distill_v4_logits', 'rlhf_data']);

function listFilesRecursive(dir, baseDir) {
  const results = [];
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!EXCLUDE_DIRS.has(entry.name)) {
          results.push(...listFilesRecursive(fullPath, baseDir));
        }
      } else {
        const rel = path.relative(baseDir, fullPath).replace(/\\/g, '/');
        try {
          const stat = fs.statSync(fullPath);
          results.push({ path: rel, size: stat.size, mtime: stat.mtime.toISOString().slice(0,10) });
        } catch(e) {}
      }
    }
  } catch(e) {}
  return results;
}

function getDiaryDates(memoryDir) {
  const dates = [];
  try {
    const files = fs.readdirSync(memoryDir);
    for (const f of files) {
      const m = f.match(/^(\d{4}-\d{2}-\d{2})\.md$/);
      if (m) dates.push(m[1]);
    }
  } catch(e) {}
  return dates.sort();
}

const report = [];

for (const wd of workDirs) {
  const projectName = path.basename(wd);
  const memDir = path.join(wd, '.workbuddy', 'memory');
  const memoryFile = path.join(memDir, 'MEMORY.md');
  const todayDiary = path.join(memDir, today + '.md');

  let memoryContent = '';
  try { memoryContent = fs.readFileSync(memoryFile, 'utf8'); } catch(e) {}

  let diaryContent = '';
  try { diaryContent = fs.readFileSync(todayDiary, 'utf8'); } catch(e) {}

  const files = listFilesRecursive(wd, wd);
  const fileCount = files.length;

  const todayFiles = files.filter(f => f.mtime === today);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0,10);
  const yesterdayFiles = files.filter(f => f.mtime === yesterday);

  const diaryDates = getDiaryDates(memDir);
  const oldestDiary = diaryDates.length > 0 ? diaryDates[0] : 'N/A';

  const staleDiaries = [];
  const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0,10);
  for (const d of diaryDates) {
    if (d < thirtyDaysAgo) staleDiaries.push(d);
  }

  let collabState = 'N/A';
  try {
    const cs = JSON.parse(fs.readFileSync(path.join(wd, 'COLLAB_STATE.json'), 'utf8'));
    collabState = cs.last_handoff || cs.updated_at || 'unknown';
  } catch(e) {}

  const extCounts = {};
  for (const f of files) {
    const ext = path.extname(f.path).toLowerCase() || 'no-ext';
    extCounts[ext] = (extCounts[ext] || 0) + 1;
  }

  const residuals = files.filter(f => f.path.startsWith('subchunk_') || f.path.startsWith('Users/'));
  const patrolScripts = files.filter(f => path.basename(f.path).startsWith('_patrol_'));

  report.push({
    project: projectName,
    fileCount,
    todayFiles: todayFiles.map(f => f.path),
    yesterdayFiles: yesterdayFiles.map(f => f.path),
    extCounts,
    oldestDiary,
    staleDiaries,
    collabState,
    residuals: residuals.map(f => f.path),
    patrolScripts: patrolScripts.map(f => f.path + ' (' + f.mtime + ')'),
    diaryExists: diaryContent !== '',
  });
}

// Output
console.log('=== 巡检结果 #26 (' + today + ') ===\n');
for (const r of report) {
  console.log('## ' + r.project);
  console.log('  文件总数: ' + r.fileCount);
  console.log('  今日变更: ' + (r.todayFiles.length > 0 ? r.todayFiles.join(', ') : '0'));
  console.log('  昨日变更: ' + (r.yesterdayFiles.length > 0 ? r.yesterdayFiles.join(', ') : '0'));
  console.log('  文件类型: ' + JSON.stringify(r.extCounts));
  console.log('  最旧日记: ' + r.oldestDiary);
  console.log('  超期日记(>30天): ' + (r.staleDiaries.length > 0 ? r.staleDiaries.join(', ') : '无'));
  console.log('  COLLAB_STATE: ' + r.collabState);
  console.log('  今日日记: ' + (r.diaryExists ? '已存在' : '❌ 缺失'));
  if (r.residuals.length > 0) console.log('  ⚠️ 残留文件: ' + r.residuals.join(', '));
  if (r.patrolScripts.length > 0) console.log('  巡检脚本: ' + r.patrolScripts.length + ' 个');
  console.log('');
}

// Update MEMORY.md and daily diary
console.log('=== 更新记忆文件 ===\n');

// Helper
function staleDiariesNote(data) {
  const stale = data.staleDiaries;
  if (stale.length > 0) {
    return '- ⚠️ 超期日记(>30天): ' + stale.join(', ') + '，需归档';
  }
  const oldest = data.oldestDiary;
  if (oldest !== 'N/A') {
    const daysDiff = Math.floor((new Date(today) - new Date(oldest)) / 86400000);
    if (daysDiff >= 25) {
      return '- 最旧日记 ' + oldest + ' 距今 ' + daysDiff + ' 天，~' + oldest.slice(5) + ' 将超 30 天';
    }
    return '- 无超过 30 天的旧日记（最旧 ' + oldest + ' 距今 ' + daysDiff + ' 天）';
  }
  return '- 无日记文件';
}

// 1. task-5 MEMORY.md
const task5MemPath = 'C:/Users/1/WorkBuddy/2026-05-20-task-5/.workbuddy/memory/MEMORY.md';
let task5Mem = fs.readFileSync(task5MemPath, 'utf8');
task5Mem = task5Mem.replace('## 巡检状态 (2026-06-11 #25)', '## 巡检状态 (2026-06-12 #26)');
task5Mem = task5Mem.replace(
  /- \*\*文件总数\*\*: \d+ \(排除 __pycache__\+\.git\+node_modules\+\.workbuddy\).*$/m,
  '- **文件总数**: ' + report[0].fileCount + ' (排除 __pycache__+.git+node_modules+.workbuddy) | **设计文档**: 9 | **中间产物**: 0（已清理）'
);
task5Mem = task5Mem.replace(
  /- 无超过 30 天的旧日记.*$/m,
  staleDiariesNote(report[0])
);
task5Mem = task5Mem.replace(/— 第3次提醒/g, '— 第4次提醒');
fs.writeFileSync(task5MemPath, task5Mem, 'utf8');
console.log('✅ task-5 MEMORY.md 已更新 (#25→#26)');

// 2. active_meta_cognition MEMORY.md
const amcMemPath = 'C:/Users/1/WorkBuddy/active_meta_cognition/.workbuddy/memory/MEMORY.md';
let amcMem = fs.readFileSync(amcMemPath, 'utf8');
amcMem = amcMem.replace(
  /> 巡检 \(2026-06-11 #25\): \d+ 文件/,
  '> 巡检 (2026-06-12 #26): ' + report[1].fileCount + ' 文件'
);
amcMem = amcMem.replace(
  /今日 0 变更, COLLAB_STATE ✅ \(06-09T15:57, 2天前\)/,
  '今日 ' + report[1].todayFiles.length + ' 变更, COLLAB_STATE ✅ (06-09T15:57, 3天前)'
);
amcMem = amcMem.replace(
  /总文件数（全递归，排除6缓存\+\.pytest_cache）: \d+ \(06-11 #24\)/,
  '总文件数（全递归，排除6缓存+.pytest_cache）: ' + report[1].fileCount + ' (06-12 #26)'
);
fs.writeFileSync(amcMemPath, amcMem, 'utf8');
console.log('✅ active_meta_cognition MEMORY.md 已更新 (#25→#26)');

// 3. fw 8ii MEMORY.md
const fw8MemPath = 'C:/Users/1/Desktop/fw 8ii/.workbuddy/memory/MEMORY.md';
let fw8Mem = fs.readFileSync(fw8MemPath, 'utf8');
fw8Mem = fw8Mem.replace(
  /> 巡检 \(2026-06-11 #25\): \d+ 文件/,
  '> 巡检 (2026-06-12 #26): ' + report[2].fileCount + ' 文件'
);
fw8Mem = fw8Mem.replace(
  /今日 0 变更/,
  '今日 ' + report[2].todayFiles.length + ' 变更'
);
fs.writeFileSync(fw8MemPath, fw8Mem, 'utf8');
console.log('✅ fw 8ii MEMORY.md 已更新 (#25→#26)');

// 4. Update today's diary for all 3 projects
const diaryEntries = [
  { p: 'C:/Users/1/WorkBuddy/2026-05-20-task-5/.workbuddy/memory/2026-06-12.md', n: 'task-5', d: report[0] },
  { p: 'C:/Users/1/WorkBuddy/active_meta_cognition/.workbuddy/memory/2026-06-12.md', n: 'active_meta_cognition', d: report[1] },
  { p: 'C:/Users/1/Desktop/fw 8ii/.workbuddy/memory/2026-06-12.md', n: 'fw 8ii', d: report[2] },
];

for (const de of diaryEntries) {
  const entry = '\n## 17:00 — 自动化巡检 #26\n\n- 文件总数: ' + de.d.fileCount + '\n- 今日变更: ' + (de.d.todayFiles.length > 0 ? de.d.todayFiles.join(', ') : '0') + '\n- COLLAB_STATE: ' + de.d.collabState + '\n- 超期日记(>30天): ' + (de.d.staleDiaries.length > 0 ? de.d.staleDiaries.join(', ') : '无') + '\n';
  let existing = '';
  try { existing = fs.readFileSync(de.p, 'utf8'); } catch(e) {}
  if (existing) {
    if (!existing.includes('巡检 #26')) {
      fs.writeFileSync(de.p, existing + entry, 'utf8');
      console.log('✅ ' + de.n + ' 今日日记已追加 #26 巡检');
    } else {
      console.log('⏭️ ' + de.n + ' 今日日记已含 #26，跳过');
    }
  } else {
    fs.writeFileSync(de.p, '# 2026-06-12 每日日志\n' + entry, 'utf8');
    console.log('✅ ' + de.n + ' 今日日记已创建 #26');
  }
}

console.log('\n=== 巡检完成 ===');
