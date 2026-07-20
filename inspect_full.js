const fs = require('fs');
const path = require('path');

const today = new Date().toISOString().slice(0, 10); // 2026-05-25
const workDirs = [
  { name: 'task-5', dir: 'C:/Users/1/WorkBuddy/2026-05-20-task-5', skipPatterns: ['node_modules', '.git', '__pycache__', '.workbuddy'] },
  { name: 'active_meta_cognition', dir: 'C:/Users/1/WorkBuddy/active_meta_cognition', skipPatterns: ['node_modules', '.git', '__pycache__', '.workbuddy'] },
  { name: 'fw 8ii', dir: 'C:/Users/1/Desktop/fw 8ii', skipPatterns: ['node_modules', '.git', '__pycache__', '.workbuddy'] }
];

const results = {};

function scanDir(dirPath, skipPatterns, maxDepth = 10) {
  const files = [];
  function walk(currentPath, depth) {
    if (depth > maxDepth) return;
    try {
      const entries = fs.readdirSync(currentPath, { withFileTypes: true });
      for (const entry of entries) {
        if (skipPatterns.some(p => entry.name === p || entry.name.endsWith('.pyc'))) continue;
        const full = path.join(currentPath, entry.name);
        const rel = path.relative(dirPath, full).replace(/\\/g, '/');
        try {
          const stat = fs.statSync(full);
          files.push({
            name: entry.name,
            path: rel,
            fullPath: full,
            isDir: entry.isDirectory(),
            size: stat.size,
            mtime: stat.mtime.toISOString()
          });
        } catch (e) { /* skip inaccessible */ }
        if (entry.isDirectory()) {
          walk(full, depth + 1);
        }
      }
    } catch (e) { /* skip */ }
  }
  walk(dirPath, 0);
  return files;
}

function readMemoryFile(memPath) {
  try { return fs.readFileSync(memPath, 'utf8'); } catch (e) { return null; }
}

function extractFileRefs(memContent) {
  // Extract file paths referenced in markdown: `path/to/file` or file.ext mentions
  const backtickFiles = [];
  const regex = /`([^`]*\.[a-zA-Z0-9]+)`/g;
  let m;
  while ((m = regex.exec(memContent)) !== null) {
    backtickFiles.push(m[1]);
  }
  return [...new Set(backtickFiles)].filter(f => f.includes('/') || f.includes('.'));
}

function checkMissingFiles(fileRefs, allFiles) {
  const existing = new Set(allFiles.map(f => f.path));
  return fileRefs.filter(ref => {
    // Check if any file matches this ref (fuzzy)
    return !allFiles.some(f => f.path === ref || f.path.endsWith(ref) || f.name === path.basename(ref));
  });
}

// === MAIN ===
for (const ws of workDirs) {
  console.log(`\n=== 扫描: ${ws.name} (${ws.dir}) ===`);
  
  const memDir = path.join(ws.dir, '.workbuddy', 'memory');
  const memoryPath = path.join(memDir, 'MEMORY.md');
  const todayDiaryPath = path.join(memDir, `${today}.md`);
  
  const memoryContent = readMemoryFile(memoryPath);
  const todayDiaryContent = readMemoryFile(todayDiaryPath);
  
  // List all diary files
  let diaryFiles = [];
  try { diaryFiles = fs.readdirSync(memDir).filter(f => f.match(/^\d{4}-\d{2}-\d{2}\.md$/)).sort(); } catch (e) {}
  
  // Scan all files
  const allFiles = scanDir(ws.dir, ws.skipPatterns);
  
  // Extract referenced files from memory
  const fileRefs = memoryContent ? extractFileRefs(memoryContent) : [];
  const missingRefs = checkMissingFiles(fileRefs, allFiles);
  
  // Find files not referenced in memory (that look like code/docs)
  const codeFiles = allFiles.filter(f => !f.isDir && f.name.match(/\.(js|py|md|json|txt|yml|yaml|toml|cfg|ini|sh|bat|ps1|html|css|svg)$/));
  const newFiles = codeFiles.filter(f => {
    return memoryContent ? !memoryContent.includes(f.name) : true;
  });
  
  // Check yesterday's diary
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const yesterdayDiaryPath = path.join(memDir, `${yesterday}.md`);
  const yesterdayDiaryExists = diaryFiles.includes(`${yesterday}.md`);
  
  // Check for old diaries (>30 days) that haven't been archived
  const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000);
  const oldDiaries = diaryFiles.filter(f => {
    const dateStr = f.replace('.md', '');
    return new Date(dateStr) < thirtyDaysAgo && f !== `${today}.md`;
  });
  
  results[ws.name] = {
    memoryExists: !!memoryContent,
    todayDiaryExists: !!todayDiaryContent,
    diaryFiles,
    totalFiles: allFiles.filter(f => !f.isDir).length,
    totalDirs: allFiles.filter(f => f.isDir).length,
    codeFiles: codeFiles.length,
    fileRefs: fileRefs.length,
    missingRefs,
    newFiles: newFiles.slice(0, 30),
    newFilesCount: newFiles.length,
    yesterdayDiaryExists,
    oldDiaries,
    topLevel: allFiles.filter(f => !f.path.includes('/'))
  };
}

// Output JSON for processing
console.log('\n=== RESULTS ===');
console.log(JSON.stringify(results, null, 2));
