const fs = require('fs');
const path = require('path');

const workDirs = [
  'C:/Users/1/WorkBuddy/2026-05-20-task-5',
  'C:/Users/1/WorkBuddy/active_meta_cognition',
  'C:/Users/1/Desktop/fw 8ii'
];

const today = new Date().toISOString().slice(0,10);
const todayDate = new Date(today);

// 找到上次巡检日期（最新 daily log 日期）
function findLastPatrolDate(dir) {
  const memDir = path.join(dir, '.workbuddy', 'memory');
  if (!fs.existsSync(memDir)) return null;
  const files = fs.readdirSync(memDir).filter(f => /^\d{4}-\d{2}-\d{2}\.md$/.test(f));
  if (files.length === 0) return null;
  files.sort();
  return files[files.length - 1].replace('.md', '');
}

function listFiles(dir, baseDepth = 0, maxDepth = 6) {
  const result = [];
  if (!fs.existsSync(dir)) return result;
  try {
    const items = fs.readdirSync(dir, { withFileTypes: true });
    for (const item of items) {
      if (item.name.startsWith('.git')) continue;
      if (item.name === 'node_modules') continue;
      if (item.name === '__pycache__') continue;
      if (item.name === '.workbuddy' && baseDepth > 0) continue;
      if (item.name === 'conversations' && baseDepth > 0) continue;
      const full = path.join(dir, item.name);
      const stat = fs.statSync(full);
      if (item.isDirectory()) {
        if (baseDepth < maxDepth) {
          result.push(...listFiles(full, baseDepth + 1, maxDepth));
        }
      } else {
        result.push({
          path: full,
          rel: path.relative(dir, full),
          size: stat.size,
          mtime: stat.mtime.toISOString(),
          name: item.name
        });
      }
    }
  } catch (e) {}
  return result;
}

const out = {};
for (const wd of workDirs) {
  const lastPatrol = findLastPatrolDate(wd);
  const lastDate = lastPatrol ? new Date(lastPatrol) : new Date(0);
  const files = listFiles(wd);
  
  // 找出上次巡检后新增的文件
  const newFiles = files.filter(f => {
    const mtime = new Date(f.mtime);
    return mtime > lastDate;
  }).sort((a, b) => b.mtime.localeCompare(a.mtime));
  
  // 找出最近7天变动的文件
  const sevenDaysAgo = new Date(todayDate.getTime() - 7 * 24 * 60 * 60 * 1000);
  const recentFiles = files.filter(f => new Date(f.mtime) > sevenDaysAgo)
    .sort((a, b) => b.mtime.localeCompare(a.mtime));
  
  out[wd] = {
    lastPatrol,
    newFilesSinceLastPatrol: newFiles.map(f => ({ rel: f.rel, mtime: f.mtime, size: f.size })),
    recentFilesLast7Days: recentFiles.slice(0, 30).map(f => ({ rel: f.rel, mtime: f.mtime, size: f.size })),
    newFileCount: newFiles.length,
    totalFileCount: files.length
  };
}

const outPath = 'C:/Users/1/WorkBuddy/2026-05-20-task-5/.workbuddy/automations/automation-1779194518757/new_files_check.json';
fs.writeFileSync(outPath, JSON.stringify(out, null, 2), 'utf8');
console.log(`Output: ${outPath}`);
console.log('\nLast patrol dates:');
for (const wd of workDirs) {
  console.log(`  ${wd}: ${out[wd].lastPatrol} (new files since: ${out[wd].newFileCount})`);
}
