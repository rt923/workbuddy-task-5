// inspect_2026-06-04.js — 第16次巡检
const fs = require('fs');
const path = require('path');

const workDirs = [
  { name: 'task-5', dir: 'C:/Users/1/WorkBuddy/2026-05-20-task-5' },
  { name: 'active_meta_cognition', dir: 'C:/Users/1/WorkBuddy/active_meta_cognition' },
  { name: 'fw 8ii', dir: 'C:/Users/1/Desktop/fw 8ii' }
];
const today = '2026-06-04';
const yesterday = '2026-06-03';

// Exclude patterns
const EXCLUDE = new Set(['.workbuddy', '.git', 'node_modules', '__pycache__', '.playwright-cli', '.codebuddy', 'automations']);

function walk(dir, depth = 0) {
  const results = [];
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const e of entries) {
      if (EXCLUDE.has(e.name)) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (depth > 4) continue;
        results.push(...walk(full, depth + 1));
      } else {
        try {
          const stat = fs.statSync(full);
          results.push({
            path: full,
            name: e.name,
            size: stat.size,
            mtime: stat.mtime.toISOString().slice(0, 19),
            ext: path.extname(e.name).toLowerCase()
          });
        } catch (_) {}
      }
    }
  } catch (_) {}
  return results;
}

function categorize(files) {
  return {
    total: files.length,
    js: files.filter(f => f.ext === '.js').length,
    py: files.filter(f => f.ext === '.py').length,
    md: files.filter(f => f.ext === '.md').length,
    json: files.filter(f => f.ext === '.json').length,
    txt: files.filter(f => f.ext === '.txt').length,
    log: files.filter(f => f.ext === '.log').length,
    yml: files.filter(f => f.ext === '.yml').length,
    pt: files.filter(f => f.ext === '.pt').length,
    pyc: files.filter(f => f.ext === '.pyc').length,
    other: files.filter(f => !['.js','.py','.md','.json','.txt','.log','.yml','.pt','.pyc'].includes(f.ext)).length,
    changedToday: files.filter(f => f.mtime.slice(0, 10) === today).length,
    changedYesterday: files.filter(f => f.mtime.slice(0, 10) === yesterday).length,
    changedLast7d: files.filter(f => f.mtime.slice(0, 10) >= '2026-05-28').length
  };
}

function checkDiaries(memoryDir, projectName) {
  const result = { oldDiaries: [], missingToday: true, diaries: [] };
  try {
    const files = fs.readdirSync(memoryDir).filter(f => f.match(/^\d{4}-\d{2}-\d{2}\.md$/));
    result.diaries = files;
    result.missingToday = !files.includes(`${today}.md`);
    
    for (const f of files) {
      const d = f.replace('.md', '');
      // Check if > 30 days
      const daysDiff = Math.floor((new Date(today) - new Date(d)) / (1000 * 60 * 60 * 24));
      if (daysDiff > 30) {
        result.oldDiaries.push({ file: f, age: daysDiff });
      }
    }
  } catch (_) {}
  return result;
}

// ===== MAIN =====
const report = { date: today, projects: {} };

for (const proj of workDirs) {
  console.log(`\n=== ${proj.name} ===`);
  
  // Walk files
  const files = walk(proj.dir);
  const cat = categorize(files);
  
  // Count additional excluded dirs
  let excludedCounts = {};
  try {
    const entries = fs.readdirSync(proj.dir, { withFileTypes: true });
    for (const e of entries) {
      if (['.playwright-cli', 'node_modules', '.workbuddy', '.codebuddy'].includes(e.name) && e.isDirectory()) {
        let count = 0;
        function countFiles(d) {
          try {
            for (const x of fs.readdirSync(d, { withFileTypes: true })) {
              if (x.isDirectory()) countFiles(path.join(d, x.name));
              else count++;
            }
          } catch(_) {}
        }
        countFiles(path.join(proj.dir, e.name));
        if (count > 0) excludedCounts[e.name] = count;
      }
    }
  } catch (_) {}
  
  // Check diaries
  const memoryDir = path.join(proj.dir, '.workbuddy', 'memory');
  const diaryCheck = checkDiaries(memoryDir, proj.name);
  
  // Check COLLAB_STATE
  let collabState = null;
  try {
    const csPath = path.join(proj.dir, 'COLLAB_STATE.json');
    if (fs.existsSync(csPath)) {
      const cs = JSON.parse(fs.readFileSync(csPath, 'utf8'));
      collabState = { lastUpdate: cs.last_update || cs.updated_at || 'unknown' };
    }
  } catch (_) {}
  
  // Check MEMORY.md for tracking patterns
  let memRefs = { fileRefs: [] };
  try {
    const mp = path.join(memoryDir, 'MEMORY.md');
    if (fs.existsSync(mp)) {
      const content = fs.readFileSync(mp, 'utf8');
      // Count files mentioned in MEMORY.md (approximate)
      const fileMatches = content.match(/`([\w_\-\.\/\\]+)`/g) || [];
      memRefs.fileRefs = fileMatches.map(m => m.replace(/`/g, ''));
    }
  } catch (_) {}
  
  report.projects[proj.name] = {
    files: cat,
    excluded: excludedCounts,
    diary: diaryCheck,
    collabState,
    topLevelNames: files.map(f => f.name).slice(0, 50) // for diff
  };
  
  console.log(`  Files: ${cat.total} (js:${cat.js} py:${cat.py} md:${cat.md} json:${cat.json} other:${cat.other})`);
  console.log(`  Changed today: ${cat.changedToday}, yesterday: ${cat.changedYesterday}, last7d: ${cat.changedLast7d}`);
  console.log(`  Excluded dirs: ${JSON.stringify(excludedCounts)}`);
  console.log(`  Diaries: ${diaryCheck.diaries.length} files, missingToday=${diaryCheck.missingToday}`);
  console.log(`  Old diaries (>30d): ${diaryCheck.oldDiaries.length} — ${diaryCheck.oldDiaries.map(d => d.file).join(', ') || 'none'}`);
  if (collabState) console.log(`  COLLAB_STATE last update: ${collabState.lastUpdate}`);
}

// Save full report
const outPath = 'C:/Users/1/WorkBuddy/2026-05-20-task-5/.workbuddy/automations/automation-1779194518757/inspect_result_2026-06-04.json';
fs.writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf8');
console.log(`\nFull report saved to: ${outPath}`);
console.log('\n=== SUMMARY ===');
for (const [name, p] of Object.entries(report.projects)) {
  console.log(`  ${name}: ${p.files.total} files, changedToday=${p.files.changedToday}, missingToday=${p.diary.missingToday}, oldDiaries=${p.diary.oldDiaries.length}`);
}
