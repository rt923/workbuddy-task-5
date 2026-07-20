const fs = require('fs');
const path = require('path');

const workDirs = [
  'C:/Users/1/WorkBuddy/2026-05-20-task-5',
  'C:/Users/1/WorkBuddy/active_meta_cognition',
  'C:/Users/1/Desktop/fw 8ii'
];
const today = new Date().toISOString().slice(0,10); // YYYY-MM-DD = 2026-07-20
const lastPatrol = new Date('2026-07-17T16:55:00+08:00').getTime();

// 排除规则（与 #44/#45 口径一致）
const EXCLUDE_DIRS = new Set([
  '.workbuddy','.git','node_modules','__pycache__','dist','build',
  'rlhf_data','distill_v4_output','multimodal','.venv','venv','env',
  'bin','obj','.idea','.vscode','coverage'
]);
const EXCLUDE_PREFIX = ['distill_v4_'];
const BINARY_EXT = new Set([
  'png','jpg','jpeg','gif','bmp','webp','ico','mp4','mp3','wav','avi',
  'zip','tar','gz','rar','7z','pkl','bin','onnx','pt','pth','h5','ckpt',
  'safetensors','gguf','whl','exe','dll','so','db','sqlite','pdf'
]);

function isExcludedDir(name, full) {
  if (EXCLUDE_DIRS.has(name)) return true;
  for (const p of EXCLUDE_PREFIX) if (name.startsWith(p)) return true;
  return false;
}

function walk(root) {
  const out = [];
  function rec(dir) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); }
    catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (isExcludedDir(e.name, full)) continue;
        rec(full);
      } else if (e.isFile()) {
        const ext = e.name.split('.').pop().toLowerCase();
        if (BINARY_EXT.has(ext)) continue;
        out.push(full);
      }
    }
  }
  rec(root);
  return out;
}

function rel(p, root) { return path.relative(root, p).split(path.sep).join('/'); }

const report = [];
const summary = {};

for (const wd of workDirs) {
  const label = path.basename(wd);
  report.push(`\n===== ${label} (${wd}) =====`);
  if (!fs.existsSync(wd)) { report.push('  [MISSING DIR]'); continue; }

  const files = walk(wd);
  const relFiles = files.map(f => rel(f, wd));
  summary[label] = { total: relFiles.length };
  report.push(`  可比文件数(排除.workbuddy/缓存/二进制/蒸馏输出/rlhf_data): ${relFiles.length}`);

  // MEMORY.md
  const memPath = path.join(wd, '.workbuddy', 'memory', 'MEMORY.md');
  let memExists = fs.existsSync(memPath);
  let mem = memExists ? fs.readFileSync(memPath, 'utf8') : '';
  report.push(`  MEMORY.md: ${memExists ? '存在 ('+mem.length+' chars)' : '缺失'}`);

  // 今日日记
  const diaryPath = path.join(wd, '.workbuddy', 'memory', `${today}.md`);
  let diaryExists = fs.existsSync(diaryPath);
  report.push(`  今日日记 ${today}.md: ${diaryExists ? '存在' : '缺失'}`);

  // 上次巡检日记 (07-17)
  const lastDiary = path.join(wd, '.workbuddy', 'memory', '2026-07-17.md');
  report.push(`  上次巡检日记 2026-07-17.md: ${fs.existsSync(lastDiary) ? '存在' : '缺失'}`);

  // 新文件（mtime 在 lastPatrol 之后）
  const newFiles = [];
  for (const f of files) {
    let st;
    try { st = fs.statSync(f); } catch { continue; }
    if (st.mtimeMs > lastPatrol) newFiles.push(rel(f, wd));
  }
  report.push(`  mtime 在 2026-07-17 16:55 之后的文件数: ${newFiles.length}`);
  if (newFiles.length) {
    // 分类：巡检基础设施 vs 内容
    const infra = newFiles.filter(f => /(_patrol_|inspection_|report|result|patrol_|\.json$)/i.test(f));
    const content = newFiles.filter(f => !/_patrol_|inspection_|report|result|patrol_/i.test(f) && !f.endsWith('.json'));
    report.push(`    - 巡检基础设施: ${infra.length}`);
    infra.slice(0,40).forEach(f => report.push(`        [infra] ${f}`));
    report.push(`    - 疑似内容新增: ${content.length}`);
    content.slice(0,40).forEach(f => report.push(`        [CONTENT?] ${f}`));
  }
}

console.log(report.join('\n'));
fs.writeFileSync(path.join(workDirs[0], `inspection_walk_${today}.txt`), report.join('\n'), 'utf8');
console.log('\n[done] walk written to inspection_walk_' + today + '.txt');
