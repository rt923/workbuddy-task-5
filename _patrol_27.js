// _patrol_27.js — 2026-06-15 patrol script
const fs = require('fs');
const path = require('path');

const workDirs = [
  'C:/Users/1/WorkBuddy/2026-05-20-task-5',
  'C:/Users/1/WorkBuddy/active_meta_cognition',
  'C:/Users/1/Desktop/fw 8ii'
];
const today = new Date().toISOString().slice(0, 10); // 2026-06-15
const EXCLUDE_DIRS = ['__pycache__', '.git', 'node_modules', '.workbuddy',
  'distill_v4_logits', 'rlhf_data', '__pypackages__', '.pytest_cache', 'rlhf_data_test'];

function isExcluded(filePath, baseDir) {
  const rel = path.relative(baseDir, filePath);
  const parts = rel.split(path.sep);
  return parts.some(p => EXCLUDE_DIRS.includes(p));
}

function listFiles(dir) {
  const results = [];
  function walk(d) {
    try {
      const entries = fs.readdirSync(d, { withFileTypes: true });
      for (const e of entries) {
        const full = path.join(d, e.name);
        if (e.isDirectory()) {
          if (!EXCLUDE_DIRS.includes(e.name)) {
            walk(full);
          }
        } else {
          if (!isExcluded(full, dir)) {
            results.push(full);
          }
        }
      }
    } catch (err) {
      // skip inaccessible
    }
  }
  walk(dir);
  return results;
}

function getMemoryPath(wd) { return path.join(wd, '.workbuddy', 'memory', 'MEMORY.md'); }
function getDiaryPath(wd) { return path.join(wd, '.workbuddy', 'memory', `${today}.md`); }

function getLastDiaryDate(wd) {
  const memDir = path.join(wd, '.workbuddy', 'memory');
  try {
    const files = fs.readdirSync(memDir).filter(f => /^\d{4}-\d{2}-\d{2}\.md$/.test(f));
    files.sort();
    if (files.length > 0) {
      return files[files.length - 1].replace('.md', '');
    }
  } catch (e) {}
  return null;
}

function countByType(files, baseDir) {
  const counts = {};
  for (const f of files) {
    const ext = path.extname(f).toLowerCase() || '(none)';
    counts[ext] = (counts[ext] || 0) + 1;
  }
  return counts;
}

const report = [];
const summaries = [];

for (const wd of workDirs) {
  const name = path.basename(wd);
  const allFiles = listFiles(wd);
  const typeCounts = countByType(allFiles, wd);
  const total = allFiles.length;

  const memPath = getMemoryPath(wd);
  const memExists = fs.existsSync(memPath);
  let memContent = '';
  if (memExists) memContent = fs.readFileSync(memPath, 'utf8');

  const diaryPath = getDiaryPath(wd);
  const diaryExists = fs.existsSync(diaryPath);

  const lastDiary = getLastDiaryDate(wd);

  // Check MEMORY.md for file count
  const fileCountMatch = memContent.match(/文件总数[：:]\s*(\d+)/);
  const memFileCount = fileCountMatch ? parseInt(fileCountMatch[1]) : null;

  // Check patrol number
  const patrolMatch = memContent.match(/#(\d+)\)/);
  const memPatrolNum = patrolMatch ? parseInt(patrolMatch[1]) : null;

  // Check for COLLAB_STATE
  const collabPath = path.join(wd, 'COLLAB_STATE.json');
  const collabExists = fs.existsSync(collabPath);
  let collabInfo = 'N/A';
  if (collabExists) {
    try {
      const cs = JSON.parse(fs.readFileSync(collabPath, 'utf8'));
      collabInfo = cs.last_handoff || cs.updated || cs.last_sync || 'present but no date field';
    } catch (e) { collabInfo = 'parse error'; }
  }

  summary = {
    name,
    total,
    memFileCount,
    memPatrolNum,
    typeCounts,
    diaryExists,
    lastDiary,
    collabExists,
    collabInfo,
    wd
  };

  // Find stale files (new files not in MEMORY.md)
  const knownFiles = new Set();
  // Extract filenames from MEMORY.md
  const mdFnameRegex = /[`\*]?([\w-]+\.(md|js|py|json|txt|png|pptx|docx|html|css|pdf))[`\*]?/gi;
  let m;
  while ((m = mdFnameRegex.exec(memContent)) !== null) {
    knownFiles.add(m[1]);
  }

  const newFiles = allFiles.filter(f => {
    const fname = path.basename(f);
    return !knownFiles.has(fname);
  });

  summary.newFileCount = newFiles.length;
  summary.newFiles = newFiles.map(f => path.relative(wd, f)).slice(0, 20);

  // Check for >30 day old diaries
  const memDir = path.join(wd, '.workbuddy', 'memory');
  const oldDiaries = [];
  try {
    const dfiles = fs.readdirSync(memDir).filter(f => /^\d{4}-\d{2}-\d{2}\.md$/.test(f));
    for (const df of dfiles) {
      const d = new Date(df.replace('.md', ''));
      const daysAgo = Math.floor((Date.now() - d.getTime()) / 86400000);
      if (daysAgo > 30) {
        oldDiaries.push({ file: df, daysAgo });
      }
    }
  } catch (e) {}
  summary.oldDiaries = oldDiaries;

  // Check COLLAB_STATE days
  let collabDaysAgo = null;
  if (collabExists && collabInfo !== 'N/A' && collabInfo !== 'present but no date field' && collabInfo !== 'parse error') {
    const cd = new Date(collabInfo);
    if (!isNaN(cd.getTime())) {
      collabDaysAgo = Math.floor((Date.now() - cd.getTime()) / 86400000);
    }
  }
  summary.collabDaysAgo = collabDaysAgo;

  summaries.push(summary);

  report.push(`## ${name}`);
  report.push(`- **路径**: ${wd}`);
  report.push(`- **文件总数**: ${total} (排除 __pycache__+.git+node_modules+.workbuddy+rlhf_data+distill_v4_logits 等)`);
  report.push(`- **MEMORY.md 记录数**: ${memFileCount || '(未记录)'} (${memFileCount === total ? '✅ 一致' : `❌ 差异 ${total - memFileCount}`})`);
  report.push(`- **巡逻编号**: 记录 #${memPatrolNum || '?'} → 实际 #27`);
  report.push(`- **今日日记**: ${diaryExists ? '✅ 已存在' : '❌ 不存在（将创建）'}`);
  report.push(`- **最近日记**: ${lastDiary || '无'}`);
  report.push(`- **COLLAB_STATE**: ${collabInfo}${collabDaysAgo !== null ? ` (${collabDaysAgo}天前)` : ''}`);
  report.push(`- **文件类型分布**: ${Object.entries(typeCounts).map(([k,v]) => `${k}: ${v}`).join(', ')}`);
  if (newFiles.length > 0) {
    report.push(`- **未记录新文件**: ${newFiles.length} 个`);
    for (const nf of newFiles.slice(0, 10)) {
      report.push(`  - \`${nf}\``);
    }
    if (newFiles.length > 10) report.push(`  - ... 还有 ${newFiles.length - 10} 个`);
  }
  if (oldDiaries.length > 0) {
    report.push(`- ⚠️ **超过30天旧日记**: ${oldDiaries.map(d => `${d.file} (${d.daysAgo}天)`).join(', ')}`);
  }
  report.push('');
}

// Write report
const reportPath = path.join(workDirs[0], `inspection_report_${today}.md`);
const header = `# 巡检报告 — ${today} (#27)\n\n> 自动化执行时间: ${new Date().toISOString()}\n\n`;
fs.writeFileSync(reportPath, header + report.join('\n'), 'utf8');

// Write summaries JSON
const jsonPath = path.join(workDirs[0], `inspection_result_${today}.json`);
fs.writeFileSync(jsonPath, JSON.stringify({ date: today, patrolNum: 27, summaries }, null, 2), 'utf8');

// Output to stdout for logging
console.log(JSON.stringify({ date: today, patrolNum: 27, summaries }, null, 2));
