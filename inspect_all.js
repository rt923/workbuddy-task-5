const fs = require('fs');
const path = require('path');

const today = new Date().toISOString().slice(0, 10); // 2026-05-30

const workDirs = [
  {
    name: 'task-5',
    path: 'C:/Users/1/WorkBuddy/2026-05-20-task-5',
    memoryDir: 'C:/Users/1/WorkBuddy/2026-05-20-task-5/.workbuddy/memory'
  },
  {
    name: 'active_meta_cognition',
    path: 'C:/Users/1/WorkBuddy/active_meta_cognition',
    memoryDir: 'C:/Users/1/WorkBuddy/active_meta_cognition/.workbuddy/memory'
  },
  {
    name: 'fw_8ii',
    path: 'C:/Users/1/Desktop/fw 8ii',
    memoryDir: 'C:/Users/1/Desktop/fw 8ii/.workbuddy/memory'
  }
];

const IGNORE_DIRS = new Set(['node_modules', '.git', '__pycache__', '.workbuddy', '.playwright-cli', 'venv', 'env', 'dist', 'build', '.next', '.turbo']);
const IGNORE_SUFFIX = new Set(['.pyc', '.pyo', '.o', '.obj', '.dll', '.exe', '.pdb', '.lock', '.log']);
const IGNORE_PREFIX = new Set(['.', '~']);

function shouldIgnore(filePath, baseDir) {
  const rel = path.relative(baseDir, filePath);
  const parts = rel.split(path.sep);
  // Skip dirs in IGNORE_DIRS
  for (let i = 0; i < parts.length; i++) {
    if (IGNORE_DIRS.has(parts[i])) return true;
  }
  const basename = path.basename(filePath);
  for (const p of IGNORE_PREFIX) {
    if (basename.startsWith(p) && !basename.startsWith('.workbuddy')) return true;
  }
  const ext = path.extname(filePath);
  if (IGNORE_SUFFIX.has(ext)) return true;
  return false;
}

function listFilesRecursive(dir, baseDir, maxDepth = 20) {
  const results = [];
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const e of entries) {
      const fullPath = path.join(dir, e.name);
      if (shouldIgnore(fullPath, baseDir)) continue;
      if (e.isDirectory()) {
        const rel = path.relative(baseDir, fullPath);
        if (rel.split(path.sep).length > maxDepth) continue;
        results.push({ path: fullPath, name: e.name, type: 'dir', relative: rel, mtime: null });
        results.push(...listFilesRecursive(fullPath, baseDir, maxDepth));
      } else if (e.isFile()) {
        try {
          const stat = fs.statSync(fullPath);
          results.push({ path: fullPath, name: e.name, type: 'file', relative: path.relative(baseDir, fullPath).replace(/\\/g, '/'), mtime: stat.mtime.toISOString().slice(0, 10), size: stat.size });
        } catch (e2) {
          results.push({ path: fullPath, name: e.name, type: 'file', relative: path.relative(baseDir, fullPath).replace(/\\/g, '/'), mtime: 'error', size: 0 });
        }
      }
    }
  } catch(e) {
    results.push({ error: `Cannot read ${dir}: ${e.message}` });
  }
  return results;
}

function readFileSafe(p) {
  try { return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; }
  catch(e) { return `[ERROR: ${e.message}]`; }
}

// ===== MAIN =====
const output = {};

for (const wd of workDirs) {
  console.log(`\n===== SCANNING: ${wd.name} (${wd.path}) =====`);

  // 1. Read memory files
  const memPath = path.join(wd.memoryDir, 'MEMORY.md');
  const todayPath = path.join(wd.memoryDir, `${today}.md`);
  const memContent = readFileSafe(memPath);
  const todayContent = readFileSafe(todayPath);

  console.log(`  MEMORY.md: ${memContent ? `exists (${memContent.length} chars)` : 'MISSING'}`);
  console.log(`  ${today}.md: ${todayContent ? `exists (${todayContent.length} chars)` : 'MISSING'}`);

  // 2. List all files
  const allFiles = listFilesRecursive(wd.path, wd.path);
  const filesOnly = allFiles.filter(f => f.type === 'file');
  const dirs = allFiles.filter(f => f.type === 'dir');

  // Group by mtime
  const byDate = {};
  for (const f of filesOnly) {
    if (!byDate[f.mtime]) byDate[f.mtime] = [];
    byDate[f.mtime].push(f.relative);
  }

  // Today's new files
  const todayFiles = (byDate[today] || []).filter(f => {
    // filter out .workbuddy/memory/
    return !f.startsWith('.workbuddy/');
  });
  const newToday = todayFiles.length;

  // Yesterday
  const yesterday = new Date(new Date().getTime() - 86400000).toISOString().slice(0, 10);
  const yesterdayFiles = (byDate[yesterday] || []).filter(f => !f.startsWith('.workbuddy/'));

  // Check if MEMORY.md references match actual files
  const memRefs = [];
  if (memContent) {
    // Extract markdown links and file references
    const refPatterns = [
      /`([^`]+\.(?:md|py|js|json|txt|yml|yaml|toml|csv|html|css|png|jpg|gif|pdf))`/g,
    ];
    for (const pat of refPatterns) {
      let m;
      while ((m = pat.exec(memContent)) !== null) {
        memRefs.push(m[1]);
      }
    }
  }

  // Check missing refs
  const missingRefs = [];
  if (memContent) {
    const fileNames = new Set(filesOnly.map(f => f.relative));
    for (const ref of [...new Set(memRefs)]) {
      if (ref.includes('/') || ref.includes('\\')) {
        // Absolute/relative path - check if exists
        const absPath = path.resolve(wd.path, ref);
        if (!fs.existsSync(absPath)) {
          missingRefs.push(ref);
        }
      } else {
        // Just filename - check if any file matches
        const found = [...fileNames].some(n => n.endsWith(ref));
        if (!found) missingRefs.push(ref);
      }
    }
  }

  // 3. Check orphan files (not in .workbuddy, not referenced in MEMORY.md)
  const knownPatterns = ['inspect_', 'save_', 'append_', 'chunk_', 'insert_chunk_', 'auto_save_', 'create_diaries', 'update_memory', 'COLLAB_STATE', 'list_conv'];
  const orphanFiles = filesOnly.filter(f => {
    if (f.relative.startsWith('.workbuddy/')) return false;
    if (f.relative.includes('node_modules/')) return false;
    // Check if mentioned in MEMORY.md
    if (memContent && memContent.includes(path.basename(f.relative))) return false;
    // Check if it's a known intermediate artifact
    if (knownPatterns.some(p => path.basename(f.relative).startsWith(p))) return false;
    return true;
  });

  // Check for old diaries
  let oldDiaries = [];
  try {
    const files = fs.readdirSync(wd.memoryDir);
    oldDiaries = files.filter(f => {
      return /^\d{4}-\d{2}-\d{2}\.md$/.test(f) && f !== `${today}.md`;
    }).sort().reverse();
  } catch(e) {}

  // Check if yesterday's diary archived
  const yesterdayDiaryPath = path.join(wd.memoryDir, `${yesterday}.md`);
  const hasYesterdayDiary = fs.existsSync(yesterdayDiaryPath);

  output[wd.name] = {
    totalFiles: filesOnly.length,
    totalDirs: dirs.length - filesOnly.filter(f => f.relative.startsWith('.workbuddy/')).length,
    newToday,
    yesterdayFiles: yesterdayFiles.map(f => f),
    orphanFiles: orphanFiles.map(f => `  ${f.relative} (${f.mtime}, ${(f.size/1024).toFixed(1)}KB)`),
    missingRefs,
    oldDiaries: oldDiaries.map(d => d.replace('.md', '')),
    hasYesterdayDiary,
    hasMemory: !!memContent,
    hasTodayDiary: !!todayContent,
    todayDiarySize: todayContent ? todayContent.length : 0,
    memSize: memContent ? memContent.length : 0
  };

  console.log(`  Files: ${filesOnly.length} total, ${newToday} new today, ${yesterdayFiles.length} yesterday`);
  console.log(`  Orphan files: ${orphanFiles.length}`);
  console.log(`  Missing MEMORY refs: ${missingRefs.length}`);
  console.log(`  Old diaries (>30d): ${oldDiaries.filter(d => d < '2026-04-30').length}`);
}

// ===== OUTPUT JSON =====
fs.writeFileSync(
  'C:/Users/1/WorkBuddy/2026-05-20-task-5/inspection_result.json',
  JSON.stringify(output, null, 2),
  'utf8'
);
console.log('\n===== JSON written to inspection_result.json =====');
console.log(JSON.stringify(output, null, 2));
