const fs = require('fs');
const path = require('path');

const workDirs = [
  'C:/Users/1/WorkBuddy/2026-05-20-task-5',
  'C:/Users/1/WorkBuddy/active_meta_cognition',
  'C:/Users/1/Desktop/fw 8ii'
];

const today = new Date().toISOString().slice(0,10);
const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0,10);

const EXCLUDE_DIRS = new Set(['.git', 'node_modules', '__pycache__', '.workbuddy', '.pytest_cache', 'dist', '.next', '.cache', 'rlhf_data']);

function walkDir(dir, base) {
  let files = [];
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const e of entries) {
      if (EXCLUDE_DIRS.has(e.name)) continue;
      const full = path.join(dir, e.name);
      const rel = path.relative(base, full).split(path.sep).join('/');
      if (e.isDirectory()) {
        files = files.concat(walkDir(full, base));
      } else {
        try {
          const stat = fs.statSync(full);
          files.push({ rel, size: stat.size, mtime: stat.mtime.toISOString().slice(0,10) });
        } catch(_) {}
      }
    }
  } catch(_) {}
  return files;
}

const results = [];

for (const wd of workDirs) {
  const projName = path.basename(wd);
  const memDir = path.join(wd, '.workbuddy', 'memory');
  const memFile = path.join(memDir, 'MEMORY.md');
  const todayDiary = path.join(memDir, today + '.md');

  let memContent = '';
  try { memContent = fs.readFileSync(memFile, 'utf8'); } catch(_) {}

  let todayDiaryContent = '';
  try { todayDiaryContent = fs.readFileSync(todayDiary, 'utf8'); } catch(_) {}

  const yesterdayDiary = path.join(memDir, yesterday + '.md');
  let yesterdayDiaryContent = '';
  try { yesterdayDiaryContent = fs.readFileSync(yesterdayDiary, 'utf8'); } catch(_) {}

  const files = walkDir(wd, wd);
  const fileCount = files.length;

  const todayFiles = files.filter(f => f.mtime === today);
  const yesterdayFiles = files.filter(f => f.mtime === yesterday);

  const residuals = files.filter(f =>
    f.rel.startsWith('subchunk_') ||
    f.rel.includes('/conversations/') ||
    f.rel === 'nul' ||
    f.rel.endsWith('.ps1')
  );

  const patrolScripts = files.filter(f => f.rel.startsWith('_patrol_'));

  let oldDiaries = [];
  try {
    const diaryFiles = fs.readdirSync(diaryDir).filter(f => /^\d{4}-\d{2}-\d{2}\.md$/.test(f));
    const cutoff = new Date(Date.now() - 30*86400000).toISOString().slice(0,10);
    oldDiaries = diaryFiles.filter(f => f.replace('.md','') < cutoff);
  } catch(_) {}

  const collabFile = path.join(wd, 'COLLAB_STATE.json');
  let collabAge = null;
  try {
    const cs = JSON.parse(fs.readFileSync(collabFile, 'utf8'));
    if (cs.last_handoff || cs.updated_at) {
      const lastDate = cs.last_handoff || cs.updated_at;
      collabAge = Math.floor((Date.now() - new Date(lastDate).getTime()) / 86400000);
    }
  } catch(_) {}

  results.push({
    projName, wd,
    fileCount, todayFiles: todayFiles.map(f=>f.rel), yesterdayFiles: yesterdayFiles.map(f=>f.rel),
    residuals: residuals.map(f=>f.rel), patrolScripts: patrolScripts.map(f=>f.rel),
    oldDiaries, collabAge,
    hasMemory: memContent.length > 0,
    hasTodayDiary: todayDiaryContent.length > 0,
    hasYesterdayDiary: yesterdayDiaryContent.length > 0,
    memSize: memContent.length
  });
}

console.log('=== 巡检结果 #28 (' + today + ') ===\n');
for (const r of results) {
  console.log('## ' + r.projName);
  console.log('文件总数: ' + r.fileCount);
  console.log('今日变更: ' + (r.todayFiles.length === 0 ? '0' : r.todayFiles.join(', ')));
  console.log('昨日变更: ' + (r.yesterdayFiles.length === 0 ? '0' : r.yesterdayFiles.join(', ')));
  console.log('MEMORY.md: ' + (r.hasMemory ? r.memSize + ' bytes' : 'MISSING'));
  console.log('今日日记: ' + (r.hasTodayDiary ? 'exists' : 'MISSING'));
  console.log('昨日日记: ' + (r.hasYesterdayDiary ? 'exists' : 'MISSING'));
  console.log('COLLAB_STATE 年龄: ' + (r.collabAge !== null ? r.collabAge + ' 天' : 'N/A'));
  console.log('残留文件: ' + (r.residuals.length === 0 ? '0' : r.residuals.join(', ')));
  console.log('巡检脚本: ' + r.patrolScripts.length + ' 个');
  console.log('超30天日记: ' + (r.oldDiaries.length === 0 ? '0' : r.oldDiaries.join(', ')));
  console.log('');
}

const outPath = path.join(workDirs[0], 'inspection_result_28.json');
fs.writeFileSync(outPath, JSON.stringify(results, null, 2), 'utf8');
console.log('JSON 结果已写入: ' + outPath);
