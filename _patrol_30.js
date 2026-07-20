const fs = require('fs');
const path = require('path');

const workDirs = [
  'C:/Users/1/WorkBuddy/2026-05-20-task-5',
  'C:/Users/1/WorkBuddy/active_meta_cognition',
  'C:/Users/1/Desktop/fw 8ii'
];
const today = new Date().toISOString().slice(0, 10); // 2026-06-18
const excludeDirs = ['node_modules', '.git', '__pycache__', '.workbuddy', '.codebuddy',
  'distill_v4_logits', 'distill_v4_output', '.pytest_cache', '__pypackages__',
  'rlhf_data', 'rlhf_data_test', '.venv', 'venv', 'conversations'];

function walkDir(dir, base = '') {
  const results = [];
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    return results;
  }
  for (const entry of entries) {
    const relPath = base ? `${base}/${entry.name}` : entry.name;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (excludeDirs.includes(entry.name)) continue;
      results.push(...walkDir(fullPath, relPath));
    } else {
      const stat = fs.statSync(fullPath);
      results.push({
        name: entry.name,
        relPath,
        fullPath,
        size: stat.size,
        mtime: stat.mtime.toISOString().slice(0, 10)
      });
    }
  }
  return results;
}

function readMemory(dir) {
  const memPath = path.join(dir, '.workbuddy', 'memory', 'MEMORY.md');
  try {
    return fs.readFileSync(memPath, 'utf8');
  } catch (e) {
    return null;
  }
}

function readTodayLog(dir) {
  const logPath = path.join(dir, '.workbuddy', 'memory', `${today}.md`);
  try {
    return fs.readFileSync(logPath, 'utf8');
  } catch (e) {
    return null;
  }
}

function listDailyLogs(dir) {
  const memDir = path.join(dir, '.workbuddy', 'memory');
  let entries;
  try {
    entries = fs.readdirSync(memDir);
  } catch (e) {
    return [];
  }
  return entries
    .filter(f => /^\d{4}-\d{2}-\d{2}\.md$/.test(f))
    .map(f => ({ name: f, date: f.replace('.md', '') }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

function checkCollabState(dir) {
  const csPath = path.join(dir, 'COLLAB_STATE.json');
  try {
    const content = fs.readFileSync(csPath, 'utf8');
    const json = JSON.parse(content);
    const ts = json.last_updated || json.timestamp || json.updated_at || 'unknown';
    return { exists: true, timestamp: ts, raw: content.slice(0, 200) };
  } catch (e) {
    return { exists: false };
  }
}

// --- Main ---
console.log(`=== 巡检 #30 ${today} 17:00 ===\n`);

for (const dir of workDirs) {
  const shortName = dir.split('/').pop();
  console.log(`\n--- ${shortName} ---`);

  // 1. Walk files
  const files = walkDir(dir);
  console.log(`文件总数: ${files.length} (排除缓存目录)`);

  // 2. Today's changes
  const todayFiles = files.filter(f => f.mtime === today);
  console.log(`今日变更文件: ${todayFiles.length}`);
  if (todayFiles.length > 0) {
    for (const f of todayFiles.slice(0, 10)) {
      console.log(`  + ${f.relPath} (${f.size}B, ${f.mtime})`);
    }
    if (todayFiles.length > 10) console.log(`  ... 及其他 ${todayFiles.length - 10} 个`);
  }

  // 3. Recent changes (last 3 days, excluding today)
  const recentDates = [];
  for (let i = 1; i <= 3; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    recentDates.push(d.toISOString().slice(0, 10));
  }
  const recentFiles = files.filter(f => recentDates.includes(f.mtime));
  if (recentFiles.length > 0) {
    console.log(`近3天变更 (排除今日): ${recentFiles.length}`);
    for (const f of recentFiles.slice(0, 5)) {
      console.log(`  ~ ${f.relPath} (${f.mtime})`);
    }
  }

  // 4. Memory check
  const memory = readMemory(dir);
  if (memory) {
    const patrolMatch = memory.match(/巡检.*#(\d+)/);
    console.log(`MEMORY.md 巡检编号: #${patrolMatch ? patrolMatch[1] : '?'}`);
  } else {
    console.log(`MEMORY.md: 不存在`);
  }

  // 5. Today's log
  const todayLog = readTodayLog(dir);
  console.log(`今日日记 (${today}.md): ${todayLog ? '存在' : '缺失'}`);

  // 6. Daily logs list
  const logs = listDailyLogs(dir);
  console.log(`日记文件总数: ${logs.length}`);
  if (logs.length > 0) {
    console.log(`最新日记: ${logs[0].date}`);
    console.log(`最旧日记: ${logs[logs.length - 1].date}`);

    // Check for >30 day old logs
    const today30 = new Date();
    today30.setDate(today30.getDate() - 30);
    const oldLogs = logs.filter(l => new Date(l.date) < today30);
    if (oldLogs.length > 0) {
      console.log(`⚠️ 超30天旧日记: ${oldLogs.map(l => l.date).join(', ')}`);
    } else {
      console.log(`超30天旧日记: 无`);
    }
  }

  // 7. COLLAB_STATE
  const cs = checkCollabState(dir);
  if (cs.exists) {
    const daysAgo = cs.timestamp !== 'unknown'
      ? Math.floor((new Date(today) - new Date(cs.timestamp.slice(0, 10))) / 86400000)
      : '?';
    console.log(`COLLAB_STATE.json: ${cs.timestamp} (${daysAgo}天前)`);
  } else {
    console.log(`COLLAB_STATE.json: 无 (该项目可能不使用)`);
  }

  // 8. New files not in memory
  // Simple heuristic: check if file names appear in MEMORY.md
  if (memory) {
    const newFiles = todayFiles.filter(f => {
      // Skip patrol scripts and sync scripts
      if (f.name.startsWith('_patrol_') || f.name.startsWith('_sync_')) return false;
      if (f.name.startsWith('append_') || f.name.startsWith('check_')) return false;
      if (f.name.endsWith('.js') && (f.name.includes('sync') || f.name.includes('patrol'))) return false;
      return !memory.includes(f.name) && !memory.includes(f.relPath);
    });
    if (newFiles.length > 0) {
      console.log(`⚠️ 新文件未记录在 MEMORY.md: ${newFiles.length}`);
      for (const f of newFiles) {
        console.log(`  ? ${f.relPath} (${f.size}B)`);
      }
    } else {
      console.log(`新文件未记录: 无`);
    }
  }
}

console.log('\n=== 巡检完成 ===');
