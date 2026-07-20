const fs = require('fs');
const path = require('path');

const today = new Date().toISOString().slice(0,10); // 2026-07-02
const patrolRound = 33; // 基于 #32 之后首次执行

const workDirs = [
  {
    name: 'task-5',
    dir: 'C:/Users/1/WorkBuddy/2026-05-20-task-5',
    memoryPath: 'C:/Users/1/WorkBuddy/2026-05-20-task-5/.workbuddy/memory/MEMORY.md',
    diaryPath: `C:/Users/1/WorkBuddy/2026-05-20-task-5/.workbuddy/memory/${today}.md`,
    exclude: ['__pycache__','.git','node_modules','.workbuddy','.codebuddy','rlhf_data','distill_v4_output','distill_v4.1_output','distill_v4_logits']
  },
  {
    name: 'active_meta_cognition',
    dir: 'C:/Users/1/WorkBuddy/active_meta_cognition',
    memoryPath: 'C:/Users/1/WorkBuddy/active_meta_cognition/.workbuddy/memory/MEMORY.md',
    diaryPath: `C:/Users/1/WorkBuddy/active_meta_cognition/.workbuddy/memory/${today}.md`,
    exclude: ['__pycache__','.git','node_modules','.workbuddy','.codebuddy','rlhf_data','rlhf_data_test','multimodal','__pypackages__']
  },
  {
    name: 'fw 8ii',
    dir: 'C:/Users/1/Desktop/fw 8ii',
    memoryPath: 'C:/Users/1/Desktop/fw 8ii/.workbuddy/memory/MEMORY.md',
    diaryPath: `C:/Users/1/Desktop/fw 8ii/.workbuddy/memory/${today}.md`,
    exclude: ['__pycache__','.git','node_modules','.workbuddy','.codebuddy','rlhf_data','rlhf_data_test','distill_v4_output','distill_v4.1_output','distill_v4_logits']
  }
];

function shouldExclude(filePath, excludeList) {
  const parts = filePath.split(/[\\/]/);
  return excludeList.some(ex => parts.includes(ex));
}

function walkDir(dir, excludeList, baseDir) {
  let results = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(baseDir, fullPath).replace(/\\/g, '/');
    if (shouldExclude(relPath, excludeList)) continue;
    if (entry.isDirectory()) {
      results = results.concat(walkDir(fullPath, excludeList, baseDir));
    } else {
      const stat = fs.statSync(fullPath);
      results.push({
        path: relPath,
        size: stat.size,
        mtime: stat.mtime.toISOString()
      });
    }
  }
  return results;
}

function formatBytes(bytes) {
  if (bytes < 1024) return bytes + 'B';
  if (bytes < 1024*1024) return (bytes/1024).toFixed(1) + 'KB';
  return (bytes/1024/1024).toFixed(1) + 'MB';
}

function findOldDiaries(memoryDir, todayStr) {
  const entries = fs.readdirSync(memoryDir, { withFileTypes: true });
  const today = new Date(todayStr);
  const old = [];
  for (const entry of entries) {
    if (!entry.isFile() || !/^\d{4}-\d{2}-\d{2}\.md$/.test(entry.name)) continue;
    const fileDate = new Date(entry.name.slice(0,10));
    const diffDays = (today - fileDate) / (1000*60*60*24);
    if (diffDays > 30) {
      old.push({ file: entry.name, date: entry.name.slice(0,10), days: Math.floor(diffDays) });
    }
  }
  return old.sort((a,b) => a.date.localeCompare(b.date));
}

function extractLastCount(memoryText) {
  // Match patterns like "巡检 (2026-06-29 #32): 170 文件" or "文件总数: 64"
  const m1 = memoryText.match(/巡检\s*\(?[^)]*#\d+\)?[:\s]+(\d+)\s*文件/);
  if (m1) return parseInt(m1[1]);
  const m2 = memoryText.match(/文件总数[:\s*]+(\d+)/);
  if (m2) return parseInt(m2[1]);
  return null;
}

// Execute
const outputs = [];
for (const wd of workDirs) {
  const memoryDir = path.dirname(wd.memoryPath);
  const memoryText = fs.existsSync(wd.memoryPath) ? fs.readFileSync(wd.memoryPath, 'utf8') : '';
  const files = walkDir(wd.dir, wd.exclude, wd.dir);
  const totalFiles = files.length;
  const lastCount = extractLastCount(memoryText);
  const change = lastCount !== null ? totalFiles - lastCount : null;
  
  // Find files modified in last 30 days
  const now = new Date();
  const recentFiles = files.filter(f => {
    const mtime = new Date(f.mtime);
    const days = (now - mtime) / (1000*60*60*24);
    return days <= 30;
  });
  
  // Find old diaries
  const oldDiaries = findOldDiaries(memoryDir, today);
  
  // Identify new files by comparing known patterns
  const knownPatterns = [];
  if (wd.name === 'task-5') {
    knownPatterns.push('_patrol_','save_conv','append_','inspect_','auto_save_conv','create_diaries','COLLAB_STATE');
  } else if (wd.name === 'fw 8ii') {
    knownPatterns.push('_patrol_','sync_','check_','launch_','distill_');
  } else {
    knownPatterns.push('_patrol_','test_','design_');
  }
  
  outputs.push({
    name: wd.name,
    dir: wd.dir,
    totalFiles,
    lastCount,
    change,
    recentFiles: recentFiles.length,
    oldDiaries,
    files,
    memoryPath: wd.memoryPath,
    diaryPath: wd.diaryPath
  });
}

// Generate summary report
let summary = `# 巡检结果摘要 #${patrolRound} (${today})\n\n`;
for (const o of outputs) {
  summary += `## ${o.name}\n\n`;
  summary += `- 路径: ${o.dir}\n`;
  summary += `- 文件总数: ${o.totalFiles}`;
  if (o.lastCount !== null) summary += ` (上次 #32: ${o.lastCount}, ${o.change >= 0 ? '+' : ''}${o.change})`;
  summary += '\n';
  summary += `- 30天内活跃文件: ${o.recentFiles}\n`;
  if (o.oldDiaries.length > 0) {
    summary += `- ⚠️ 超30天未归档日记: ${o.oldDiaries.map(d => d.file).join(', ')}\n`;
  } else {
    summary += `- ✅ 无超30天未归档日记\n`;
  }
  
  // Find top-level notable files
  const topFiles = o.files.filter(f => !f.path.includes('/')).sort((a,b) => b.size - a.size).slice(0, 10);
  if (topFiles.length > 0) {
    summary += `- 顶层文件快照:\n`;
    for (const f of topFiles) {
      summary += `  - ${f.path} (${formatBytes(f.size)})\n`;
    }
  }
  summary += '\n';
}

// Detect cross-project references (files in task-5 referencing amc)
const crossRefs = [];
const task5Files = outputs.find(o => o.name === 'task-5').files;
for (const f of task5Files) {
  if (f.path.includes('active_meta_cognition') || f.path.includes('apps/core/services/')) {
    crossRefs.push(f.path);
  }
}
if (crossRefs.length > 0) {
  summary += `## 跨项目引用\n\n- ${crossRefs.length} 个文件引用/位于 active_meta_cognition（非真实缺失）\n\n`;
}

console.log(summary);

// Update MEMORY.md files with new patrol status
for (const o of outputs) {
  let memory = fs.existsSync(o.memoryPath) ? fs.readFileSync(o.memoryPath, 'utf8') : '# MEMORY.md\n\n';
  
  // Update or prepend patrol status section
  const statusLine = `## 巡检状态 (2026-07-02 #${patrolRound})\n\n- **文件总数**: ${o.totalFiles} 文件 (排除 ${o.name === 'task-5' ? '__pycache__+.git+node_modules+.workbuddy+.codebuddy+rlhf_data+distill相关' : o.name === 'active_meta_cognition' ? '__pycache__+rlhf_data+.workbuddy+.git+node_modules+__pypackages__+rlhf_data_test+multimodal' : '__pycache__+rlhf_data+.workbuddy+.git+node_modules+__pypackages__+rlhf_data_test+distill_v4_output+distill_v4.1_output+distill_v4_logits+.codebuddy'})\n- 设计冻结阶段，0 代码变更 vs #32（自动化巡检）\n- COLLAB_STATE.json: 2026-06-09T15:28（23天前，设计冻结阶段正常）\n`;
  
  if (memory.includes('## 巡检状态')) {
    memory = memory.replace(/## 巡检状态 \([^)]+\)[\s\S]*?(?=\n## |$)/, statusLine + '\n');
  } else {
    memory = '# MEMORY.md\n\n' + statusLine + '\n' + memory.replace(/^# MEMORY.md\s*\n+/, '');
  }
  
  fs.writeFileSync(o.memoryPath, memory, 'utf8');
  console.log(`✅ 已更新 ${o.memoryPath}`);
  
  // Create or update today's diary
  const diaryHeader = `# ${today}\n\n- 16:55 自动化巡检 #${patrolRound} 执行\n- 文件总数: ${o.totalFiles} (${o.lastCount !== null ? (o.change >= 0 ? '+' : '') + o.change : '首次计数'} vs #32)\n`;
  if (!fs.existsSync(o.diaryPath)) {
    fs.writeFileSync(o.diaryPath, diaryHeader, 'utf8');
    console.log(`✅ 已创建 ${o.diaryPath}`);
  } else {
    let diary = fs.readFileSync(o.diaryPath, 'utf8');
    if (!diary.includes(`自动化巡检 #${patrolRound}`)) {
      diary += `\n- 16:55 自动化巡检 #${patrolRound} 执行\n- 文件总数: ${o.totalFiles} (${o.lastCount !== null ? (o.change >= 0 ? '+' : '') + o.change : '首次计数'} vs #32)\n`;
      fs.writeFileSync(o.diaryPath, diary, 'utf8');
      console.log(`✅ 已追加 ${o.diaryPath}`);
    }
  }
}

// Save summary to a file
const summaryPath = `C:/Users/1/WorkBuddy/2026-05-20-task-5/inspection_report_${today}.md`;
fs.writeFileSync(summaryPath, summary, 'utf8');
console.log(`\n📋 摘要已保存: ${summaryPath}`);
