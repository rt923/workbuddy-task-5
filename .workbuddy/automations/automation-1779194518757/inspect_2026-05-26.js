// inspection script for 2026-05-26
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const today = '2026-05-26';
const workDirs = [
  'C:/Users/1/WorkBuddy/2026-05-20-task-5',
  'C:/Users/1/WorkBuddy/active_meta_cognition',
  'C:/Users/1/Desktop/fw 8ii'
];

const SKIP_PATTERNS = [
  /[\\/]node_modules[\\/]/,
  /[\\/]__pycache__[\\/]/,
  /[\\/]\.git[\\/]/,
  /[\\/]\.playwright-cli[\\/]/,
  /[\\/]\.workbuddy[\\/]automations[\\/]/,
  /[\\/]\.workbuddy[\\/]scripts[\\/]/,
  /[\\/]\.codebuddy[\\/]/,
  /\.pyc$/,
  /[\\/]\.workbuddy[\\/]tmp[\\/]/,
];

function listFilesRecursive(dir, baseDir) {
  const results = [];
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const e of entries) {
      const full = path.join(dir, e.name);
      const rel = path.relative(baseDir, full).replace(/\\/g, '/');
      if (SKIP_PATTERNS.some(p => p.test(full))) continue;
      if (e.isDirectory()) {
        if (e.name.startsWith('.') && e.name !== '.workbuddy') continue;
        results.push(...listFilesRecursive(full, baseDir));
      } else {
        results.push(rel);
      }
    }
  } catch(e) {}
  return results;
}

function getFileAge(filePath) {
  try {
    const stat = fs.statSync(filePath);
    const mtime = stat.mtime;
    const todayDate = new Date(today);
    const mtimeDate = new Date(mtime.getFullYear(), mtime.getMonth(), mtime.getDate());
    if (mtimeDate.getTime() === todayDate.getTime()) return 'today';
    const diff = Math.floor((todayDate - mtimeDate) / (1000*60*60*24));
    return `${diff}d ago`;
  } catch { return 'unknown'; }
}

function extractRefsFromMemory(memoryPath) {
  const refs = [];
  try {
    const content = fs.readFileSync(memoryPath, 'utf8');
    // match backtick-quoted paths or plain file references
    const mdLink = /`([^`]+\.(md|py|js|json|txt|pptx|docx|png|html|css|yml|yaml|toml|cfg|ini|sh|ps1|bat|pdf|csv|xlsx|ipynb))`/gi;
    let m;
    while ((m = mdLink.exec(content)) !== null) {
      refs.push(m[1]);
    }
    // also match plain paths in list items
    const plainPath = /(?:^|\n)\s*[*\-]\s+\*\*([^*]+\.(md|py|js|json|txt|pptx|docx|png|html|css|yml|yaml|toml|cfg|ini|sh|ps1|bat|pdf|csv|xlsx|ipynb))\*\*/gm;
    while ((m = plainPath.exec(content)) !== null) {
      refs.push(m[1]);
    }
    // match paths in "文档" style
    const docRef = /(?:文档|文件|文档站|产出)[：:]\s*`?([^`\n]+\.(md|py|js|json|txt))`?/gm;
    while ((m = docRef.exec(content)) !== null) {
      refs.push(m[1].trim());
    }
  } catch(e) {}
  return [...new Set(refs)];
}

// === MAIN ===
const reports = {};

for (const workDir of workDirs) {
  const name = path.basename(workDir);
  console.log(`\n=== ${name} ===`);
  
  const memoryPath = path.join(workDir, '.workbuddy', 'memory', 'MEMORY.md');
  const diaryPath = path.join(workDir, '.workbuddy', 'memory', `${today}.md`);
  
  // Check existence
  const memoryExists = fs.existsSync(memoryPath);
  const diaryExists = fs.existsSync(diaryPath);
  
  console.log(`  MEMORY.md: ${memoryExists ? 'EXISTS' : 'MISSING'}`);
  console.log(`  ${today}.md: ${diaryExists ? 'EXISTS' : 'MISSING'}`);
  
  // List actual files
  const actualFiles = listFilesRecursive(workDir, workDir);
  const sourceFiles = actualFiles.filter(f => !f.startsWith('.workbuddy/'));
  const memoryFiles = actualFiles.filter(f => f.startsWith('.workbuddy/memory/'));
  
  console.log(`  Total files (filtered): ${actualFiles.length}`);
  console.log(`  Source files: ${sourceFiles.length}`);
  console.log(`  Memory files: ${memoryFiles.length}`);
  
  // Extract refs from MEMORY.md
  const refs = memoryExists ? extractRefsFromMemory(memoryPath) : [];
  
  // Check which refs exist as actual files
  const refsFound = [];
  const refsMissing = [];
  for (const ref of refs) {
    // strip leading paths, try multiple resolutions
    const candidates = [
      ref,
      ref.replace(/^.*[\\/]apps[\\/]/, 'apps/'),
      ref.replace(/^.*[\\/]docs[\\/]/, 'docs/'),
      ref.replace(/^.*[\\/]services[\\/]/, 'apps/core/services/'),
      path.basename(ref),
    ];
    let found = false;
    for (const c of candidates) {
      if (sourceFiles.includes(c) || sourceFiles.some(f => f.endsWith(c))) {
        refsFound.push(ref);
        found = true;
        break;
      }
    }
    if (!found) refsMissing.push(ref);
  }
  
  // Check orphan files (not in MEMORY and not diary/conversation)
  const allRefText = memoryExists ? fs.readFileSync(memoryPath, 'utf8') : '';
  const orphanFiles = sourceFiles.filter(f => {
    const basename = path.basename(f);
    // skip obvious temp stuff
    if (basename === 'COLLAB_STATE.json') return true; // always track
    if (allRefText.includes(basename)) return false;
    if (allRefText.includes(f)) return false;
    return true;
  });
  
  // Check old diaries (>30 days) in memory/
  const oldDiaries = [];
  if (memoryExists) {
    const memDir = path.join(workDir, '.workbuddy', 'memory');
    try {
      const entries = fs.readdirSync(memDir);
      for (const e of entries) {
        const diaryMatch = e.match(/^(\d{4}-\d{2}-\d{2})\.md$/);
        if (diaryMatch) {
          const diaryDate = new Date(diaryMatch[1]);
          const ageDays = Math.floor((new Date(today) - diaryDate) / (1000*60*60*24));
          if (ageDays > 30) {
            oldDiaries.push({ file: e, age: ageDays });
          }
        }
      }
    } catch(e) {}
  }
  
  reports[name] = {
    memoryExists,
    diaryExists,
    totalFiles: actualFiles.length,
    sourceFiles: sourceFiles.length,
    memoryFiles: memoryFiles.length,
    refsTotal: refs.length,
    refsFound: refsFound.length,
    refsMissing,
    orphanCount: orphanFiles.length,
    orphanFiles: orphanFiles.slice(0, 20),
    oldDiaries,
  };
  
  console.log(`  REFS: ${refs.length} total, ${refsFound.length} found, ${refsMissing.length} MISSING`);
  console.log(`  Orphan files: ${orphanFiles.length}`);
  if (refsMissing.length > 0) {
    refsMissing.slice(0,10).forEach(r => console.log(`    MISSING: ${r}`));
  }
  if (oldDiaries.length > 0) {
    oldDiaries.forEach(d => console.log(`    OLD DIARY: ${d.file} (${d.age} days old)`));
  }
}

// Generate report
const reportLines = [
  `# 工作空间巡检报告 — ${today}`,
  `> 自动化任务：automation-1779194518757（第8次执行）`,
  ``,
];

for (const [name, r] of Object.entries(reports)) {
  reportLines.push(`## ${name}`);
  reportLines.push('');
  reportLines.push(`| 指标 | 值 |`);
  reportLines.push(`|------|-----|`);
  reportLines.push(`| MEMORY.md | ${r.memoryExists ? '✅' : '❌ MISSING'} |`);
  reportLines.push(`| ${today}.md | ${r.diaryExists ? '✅' : '❌ MISSING（将创建）'} |`);
  reportLines.push(`| 文件总数 | ${r.totalFiles} |`);
  reportLines.push(`| 源代码文件 | ${r.sourceFiles} |`);
  reportLines.push(`| 记忆文件 | ${r.memoryFiles} |`);
  reportLines.push(`| MEMORY.md 引用数 | ${r.refsTotal} |`);
  reportLines.push(`| 引用命中 | ${r.refsFound} |`);
  reportLines.push(`| 引用缺失 | ${r.refsMissing.length} |`);
  reportLines.push(`| 新增未记录文件 | ${r.orphanCount} |`);
  if (r.oldDiaries.length > 0) {
    reportLines.push(`| 超过30天旧日记 | ${r.oldDiaries.length} |`);
  }
  reportLines.push('');
  
  if (r.refsMissing.length > 0) {
    reportLines.push('### ⚠️ MEMORY.md 中引用但文件不存在');
    r.refsMissing.slice(0, 10).forEach(ref => {
      reportLines.push(`- \`${ref}\``);
    });
    if (r.refsMissing.length > 10) {
      reportLines.push(`- ... 还有 ${r.refsMissing.length - 10} 个`);
    }
    reportLines.push('');
  }
  
  if (r.orphanCount > 0) {
    reportLines.push('### 📄 新增未记录文件（前20个）');
    r.orphanFiles.forEach(f => {
      const fullPath = path.join(workDirs[Object.keys(reports).indexOf(name)], f);
      const age = getFileAge(fullPath);
      reportLines.push(`- \`${f}\` (${age === 'today' ? '🆕 今日' : age})`);
    });
    if (r.orphanCount > 20) {
      reportLines.push(`- ... 还有 ${r.orphanCount - 20} 个`);
    }
    reportLines.push('');
  }
  
  if (r.oldDiaries.length > 0) {
    reportLines.push('### 📅 超过30天的旧日记');
    r.oldDiaries.forEach(d => {
      reportLines.push(`- \`${d.file}\` (${d.age} 天)`);
    });
    reportLines.push('');
  }
}

reportLines.push('---');
reportLines.push(`**巡检时间**: ${new Date().toISOString()}`);
reportLines.push(`**使用工具**: Node.js fs + UTF-8（避免 GBK 陷阱）`);

// Write report
const reportPath = path.join(workDirs[0], '.workbuddy', 'automations', 'automation-1779194518757', `inspection_report_${today}.md`);
fs.writeFileSync(reportPath, reportLines.join('\n'), 'utf8');
console.log(`\n✅ Report written to: ${reportPath}`);

// Create/update today's diary for each project
for (const workDir of workDirs) {
  const diaryPath = path.join(workDir, '.workbuddy', 'memory', `${today}.md`);
  const name = path.basename(workDir);
  const r = reports[name];
  
  if (!fs.existsSync(diaryPath)) {
    // Create new diary
    const diaryContent = [
      `# ${today} 工作日记`,
      '',
      `> 自动化巡检（automation-1779194518757，第8次执行）`,
      '',
      `## 巡检摘要`,
      '',
      `- 文件总数: ${r.totalFiles}`,
      `- 源代码文件: ${r.sourceFiles}`,
      `- 新增未记录文件: ${r.orphanCount}`,
      `- MEMORY.md 引用缺失: ${r.refsMissing.length}`,
      '',
      `---`,
      `*由 automation-1779194518757 自动生成*`,
      '',
    ].join('\n');
    fs.writeFileSync(diaryPath, diaryContent, 'utf8');
    console.log(`✅ Created diary: ${diaryPath}`);
  } else {
    // Append inspection summary
    let existing = fs.readFileSync(diaryPath, 'utf8');
    if (!existing.includes('巡检摘要')) {
      const append = [
        '',
        `## 巡检摘要 (${new Date().toISOString()})`,
        '',
        `- 文件总数: ${r.totalFiles}`,
        `- 新增未记录文件: ${r.orphanCount}`,
        `- MEMORY.md 引用缺失: ${r.refsMissing.length}`,
        '',
      ].join('\n');
      fs.writeFileSync(diaryPath, existing + append, 'utf8');
      console.log(`✅ Updated diary: ${diaryPath}`);
    }
  }
}

// Final summary
console.log('\n=== SUMMARY ===');
console.log(`task-5: ${reports['2026-05-20-task-5'].sourceFiles} source files, ${reports['2026-05-20-task-5'].orphanCount} orphans, ${reports['2026-05-20-task-5'].refsMissing.length} missing refs`);
console.log(`active_meta_cognition: ${reports['active_meta_cognition'].sourceFiles} source files, ${reports['active_meta_cognition'].orphanCount} orphans, ${reports['active_meta_cognition'].refsMissing.length} missing refs`);
console.log(`fw 8ii: ${reports['fw 8ii'].sourceFiles} source files, ${reports['fw 8ii'].orphanCount} orphans, ${reports['fw 8ii'].refsMissing.length} missing refs`);
