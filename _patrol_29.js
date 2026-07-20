const fs = require('fs');
const path = require('path');

const dirs = [
  'C:/Users/1/WorkBuddy/2026-05-20-task-5',
  'C:/Users/1/WorkBuddy/active_meta_cognition',
  'C:/Users/1/Desktop/fw 8ii'
];
const today = '2026-06-17';

const excludeMap = {
  'C:/Users/1/WorkBuddy/2026-05-20-task-5': ['__pycache__', '.git', 'node_modules', '.workbuddy'],
  'C:/Users/1/WorkBuddy/active_meta_cognition': ['__pycache__', 'rlhf_data', '.workbuddy', '.git', 'node_modules', '__pypackages__', 'rlhf_data_test'],
  'C:/Users/1/Desktop/fw 8ii': ['node_modules', '.workbuddy', 'distill_v4_logits']
};

function listFiles(dir, excludeDirs) {
  const results = [];
  function walk(d) {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); }
    catch(e) { return; }
    for (const e of entries) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) {
        if (excludeDirs.includes(e.name)) continue;
        walk(full);
      } else {
        const stat = fs.statSync(full);
        const mtime = stat.mtime.toISOString().slice(0, 10);
        const rel = path.relative(dir, full).replace(/\\/g, '/');
        results.push({ rel, size: stat.size, mtime });
      }
    }
  }
  walk(dir);
  return results;
}

// Also check memory diaries older than 30 days
function checkOldDiaries(memoryDir) {
  const results = [];
  if (!fs.existsSync(memoryDir)) return results;
  const entries = fs.readdirSync(memoryDir, { withFileTypes: true });
  for (const e of entries) {
    if (!e.isFile()) continue;
    const m = e.name.match(/^(\d{4}-\d{2}-\d{2})\.md$/);
    if (!m) continue;
    const dateStr = m[1];
    const daysOld = Math.floor((new Date(today) - new Date(dateStr)) / 86400000);
    if (daysOld >= 30) {
      results.push({ file: e.name, daysOld });
    }
  }
  return results;
}

const results = {};

for (const d of dirs) {
  const label = d.replace('C:/Users/1/', '');
  const shortLabel = label.split('/').pop();
  const files = listFiles(d, excludeMap[d]);
  const todayFiles = files.filter(f => f.mtime === today);
  const recentFiles = files.filter(f => f.mtime >= '2026-06-15' && f.mtime !== today);
  
  // Check old diaries
  const memoryDir = path.join(d, '.workbuddy', 'memory');
  const oldDiaries = checkOldDiaries(memoryDir);
  
  results[shortLabel] = {
    total: files.length,
    todayFiles: todayFiles.map(f => f.rel),
    todaySizes: todayFiles.map(f => f.size),
    recentFiles: recentFiles.map(f => ({ rel: f.rel, size: f.size, mtime: f.mtime })),
    oldDiaries,
    latestMtime: files.length > 0 ? files.reduce((a,b) => a.mtime > b.mtime ? a : b).mtime : 'N/A'
  };
}

// Check for diary existence
function checkTodayDiary(memoryDir) {
  const f = path.join(memoryDir, today + '.md');
  return fs.existsSync(f);
}

const diaryStatus = {};
for (const d of dirs) {
  const label = d.replace('C:/Users/1/', '').split('/').pop();
  const memoryDir = path.join(d, '.workbuddy', 'memory');
  const exists = checkTodayDiary(memoryDir);
  let size = 0;
  if (exists) { size = fs.statSync(path.join(memoryDir, today + '.md')).size; }
  diaryStatus[label] = { exists, size };
}

// Check COLLAB_STATE
function checkCollabState(dir) {
  const f = path.join(dir, 'COLLAB_STATE.json');
  if (!fs.existsSync(f)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(f, 'utf8'));
    const updated = data.updated_at || data.last_updated || data.timestamp || '';
    const daysAgo = updated ? Math.floor((new Date(today) - new Date(updated)) / 86400000) : -1;
    return { updated, daysAgo };
  } catch(e) { return null; }
}

const collab = {};
for (const d of dirs) {
  const label = d.replace('C:/Users/1/', '').split('/').pop();
  collab[label] = checkCollabState(d);
}

// Extension breakdown
for (const d of dirs) {
  const shortLabel = d.replace('C:/Users/1/', '').split('/').pop();
  const files = listFiles(d, excludeMap[d]);
  const byExt = {};
  for (const f of files) {
    const ext = path.extname(f.rel) || '(none)';
    byExt[ext] = (byExt[ext] || 0) + 1;
  }
  results[shortLabel].byExt = byExt;
}

// Check distill_v4_output
const dv4 = 'C:/Users/1/Desktop/fw 8ii/distill_v4_output';
if (fs.existsSync(dv4)) {
  function countFilesRecursive(d) {
    let n = 0;
    const entries = fs.readdirSync(d, { withFileTypes: true });
    for (const e of entries) {
      if (e.isDirectory()) n += countFilesRecursive(path.join(d, e.name));
      else n++;
    }
    return n;
  }
  results['fw 8ii'].distill_v4_output_files = countFilesRecursive(dv4);
}

// Check conversation files in task-5
const convDir = 'C:/Users/1/WorkBuddy/2026-05-20-task-5/.workbuddy/memory/conversations';
if (fs.existsSync(convDir)) {
  const convFiles = fs.readdirSync(convDir).filter(f => f.endsWith('.md'));
  results['2026-05-20-task-5'].conversationFiles = convFiles;
  results['2026-05-20-task-5'].latestConv = convFiles.sort().pop();
}

// Output summary JSON
const output = {
  date: today,
  patrol: 29,
  results,
  diaryStatus,
  collab
};

console.log(JSON.stringify(output, null, 2));
