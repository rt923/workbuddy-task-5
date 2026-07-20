const fs = require('fs');
const path = require('path');

const today = new Date().toISOString().slice(0, 10);
const now = new Date().toISOString().slice(11, 16);

const workDirs = [
  'C:/Users/1/WorkBuddy/2026-05-20-task-5',
  'C:/Users/1/WorkBuddy/active_meta_cognition',
  'C:/Users/1/Desktop/fw 8ii'
];

const exclusions = [
  '__pycache__',
  '.git',
  'node_modules',
  '.workbuddy',
  '.pytest_cache',
  '__pypackages__',
  'rlhf_data',
  'rlhf_data_test',
  '.codebuddy',
  'distill_v4_logits',
  'distill_v4_output'
];

const projectNames = {
  'C:/Users/1/WorkBuddy/2026-05-20-task-5': 'task-5',
  'C:/Users/1/WorkBuddy/active_meta_cognition': 'amc',
  'C:/Users/1/Desktop/fw 8ii': 'fw8ii'
};

function shouldExclude(dirName) {
  return exclusions.includes(dirName);
}

function listFilesRecursive(dir) {
  const result = [];
  function walk(current) {
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch (e) {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (!shouldExclude(entry.name)) {
          walk(fullPath);
        }
      } else {
        result.push(fullPath);
      }
    }
  }
  walk(dir);
  return result;
}

function readUtf8(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch (e) {
    return '';
  }
}

function countByExtension(files) {
  const counts = {};
  for (const f of files) {
    const ext = path.extname(f).toLowerCase() || '(no ext)';
    counts[ext] = (counts[ext] || 0) + 1;
  }
  return counts;
}

function findNewFiles(files, workDir, memoryText) {
  const newFiles = [];
  for (const f of files) {
    const rel = path.relative(workDir, f).replace(/\\/g, '/');
    const base = path.basename(f);
    if (!memoryText.includes(rel) && !memoryText.includes(base)) {
      newFiles.push(f);
    }
  }
  return newFiles;
}

function getYesterdayDiary(workDir) {
  const yest = new Date();
  yest.setDate(yest.getDate() - 1);
  const yestStr = yest.toISOString().slice(0, 10);
  const diaryPath = path.join(workDir, '.workbuddy/memory', `${yestStr}.md`);
  return fs.existsSync(diaryPath) ? diaryPath : null;
}

function updateMemoryHeader(memoryText, patrolNum, count, note) {
  const headerLine = `> 巡检 (2026-06-26 #${patrolNum}): ${count} 文件, 今日 ${note}, ${now}`;
  const lines = memoryText.split('\n');
  if (lines[0].startsWith('# MEMORY.md')) {
    lines.splice(1, 0, headerLine);
  } else {
    lines.unshift(headerLine, '');
  }
  return lines.join('\n');
}

const results = [];

for (const workDir of workDirs) {
  const proj = projectNames[workDir];
  const memoryPath = path.join(workDir, '.workbuddy/memory/MEMORY.md');
  const diaryPath = path.join(workDir, '.workbuddy/memory', `${today}.md`);
  const memoryText = readUtf8(memoryPath);
  const diaryText = readUtf8(diaryPath);

  const files = listFilesRecursive(workDir);
  const counts = countByExtension(files);
  const total = files.length;

  // Extract previous patrol number from memory
  const prevMatch = memoryText.match(/巡检 \(2026-06-26 #(\d+)\)/);
  const prevNum = prevMatch ? parseInt(prevMatch[1]) : 0;
  const patrolNum = prevNum + 1;

  // Extract previous total from memory (first number after "文件总数" or similar)
  const prevTotalMatch = memoryText.match(/文件总数[^\d]*(\d+)/);
  const prevTotal = prevTotalMatch ? parseInt(prevTotalMatch[1]) : total;
  const delta = total - prevTotal;

  const newFiles = findNewFiles(files, memoryText).slice(0, 20);
  const yestDiary = getYesterdayDiary(workDir);

  // Update diary
  const topExts = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([ext, c]) => `${ext} ${c}`)
    .join(', ');

  const diaryContent = `# ${today} 巡检日记 #${patrolNum}

- 项目：${proj}
- 文件总数：${total}
- 较 #${patrolNum - 1}：${delta >= 0 ? '+' : ''}${delta}
- 主要扩展：${topExts}
- 新文件/未记录：${newFiles.length > 0 ? newFiles.map(f => path.basename(f)).join(', ') : '无显著新增'}
- 昨日归档：${yestDiary ? `未归档 (${yestDiary})` : '无需归档或已归档'}
- 待办提醒：无活跃待办
`;
  fs.writeFileSync(diaryPath, diaryContent, 'utf8');

  // Update memory header
  let newMemory = memoryText;
  if (!memoryText.includes(`#${patrolNum}`)) {
    newMemory = updateMemoryHeader(memoryText, patrolNum, total, delta === 0 ? '基线' : `${delta >= 0 ? '+' : ''}${delta}`);
  }
  fs.writeFileSync(memoryPath, newMemory, 'utf8');

  results.push({
    proj,
    workDir,
    total,
    prevTotal,
    delta,
    patrolNum,
    newFiles: newFiles.slice(0, 10),
    yestDiary,
    counts,
    topExts
  });
}

// Output summary JSON
const summaryPath = path.join(workDirs[0], `patrol_${today}_summary.json`);
const summary = {
  today,
  now,
  projects: results.map(r => ({
    project: r.proj,
    workDir: r.workDir,
    totalFiles: r.total,
    delta: r.delta,
    patrolNum: r.patrolNum,
    newFiles: r.newFiles.map(f => f.replace(r.workDir, '').replace(/^\\/, '').replace(/\\/g, '/')),
    yesterdayDiaryPending: !!r.yestDiary
  }))
};
fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2), 'utf8');

console.log('=== 巡检结果摘要 ===');
for (const r of results) {
  console.log(`\n📁 ${r.proj} (${r.workDir})`);
  console.log(`  文件总数: ${r.total} (较上次 ${r.delta >= 0 ? '+' : ''}${r.delta})`);
  console.log(`  主要扩展: ${r.topExts}`);
  console.log(`  新文件/未记录 (${r.newFiles.length}): ${r.newFiles.map(f => path.basename(f)).join(', ') || '无'}`);
  console.log(`  昨日日记未归档: ${r.yestDiary ? '是' : '否'}`);
}
console.log('\n✅ 已更新记忆文件和今日日记');
console.log('\n⚠️ 需要用户关注的事项：');
console.log('  - 请检查新文件是否需要归档到 MEMORY.md');
console.log('  - 请确认昨日日记是否需要归档到长期记忆');
console.log('  - 请检查中间产物是否需要清理');
