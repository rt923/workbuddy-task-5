'use strict';
const fs = require('fs');
const path = require('path');

// ===== 配置（与 #44 口径一致）=====
const workDirs = [
  'C:/Users/1/WorkBuddy/2026-05-20-task-5',
  'C:/Users/1/WorkBuddy/active_meta_cognition',
  'C:/Users/1/Desktop/fw 8ii'
];
const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD (UTC)
// 上次巡检 #44 时间戳 2026-07-16 16:55 GMT+8 = 2026-07-16T08:55:00Z
const lastPatrolUTC = Date.parse('2026-07-16T08:55:00Z');

// 排除目录（按路径片段匹配）
const SKIP_DIRS = new Set([
  '.workbuddy', 'node_modules', '.git', '__pycache__', 'rlhf_data',
  '.pytest_cache', 'distill_v4_output', 'distill_v4_logits', 'ewc_checkpoints',
  'multimodal', 'dist', 'build', '.venv', 'venv', '.idea', '.vscode'
]);
// 二进制/权重扩展名（按"二进制数据"口径排除）
const BINARY_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.bmp', '.ico', '.webp', '.svg',
  '.mp3', '.mp4', '.avi', '.mov', '.mkv', '.wav', '.flac',
  '.exe', '.dll', '.so', '.dylib', '.obj',
  '.zip', '.tar', '.gz', '.7z', '.rar', '.tgz', '.bz2',
  '.safetensors', '.pt', '.pth', '.bin', '.onnx', '.ckpt', '.gguf',
  '.db', '.sqlite', '.sqlite3', '.parquet', '.npy', '.npz'
]);

function walk(dir, rel, out) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); }
  catch (e) { return; }
  for (const ent of entries) {
    if (ent.name === '.workbuddy' && ent.isDirectory()) continue; // 整树排除
    if (SKIP_DIRS.has(ent.name)) continue;
    const abs = path.join(dir, ent.name);
    const r = rel ? path.join(rel, ent.name) : ent.name;
    if (ent.isDirectory()) { walk(abs, r, out); }
    else if (ent.isFile()) {
      const ext = path.extname(ent.name).toLowerCase();
      if (BINARY_EXT.has(ext)) continue;
      let st; try { st = fs.statSync(abs); } catch (e) { continue; }
      out.push({ rel: r, mtime: st.mtimeMs, size: st.size, mtimeISO: new Date(st.mtimeMs).toISOString() });
    }
  }
}

function isPatrolInfra(rel) {
  return /(^|\/|_)(patrol|inspection|reconcile|summary|verify|result|finalize|dedup)_\d/.test(rel)
    || /inspection_(report|result)/.test(rel)
    || /_patrol_45\.js$/.test(rel);
}

const report = { generatedAt: new Date().toISOString(), today, lastPatrolUTC: new Date(lastPatrolUTC).toISOString(), projects: [] };

for (const wd of workDirs) {
  const proj = { dir: wd, exists: fs.existsSync(wd), totalContentFiles: 0, newSinceLastPatrol: [] };
  if (!proj.exists) { report.projects.push(proj); continue; }
  const files = [];
  walk(wd, '', files);
  proj.totalContentFiles = files.length;
  const newFiles = files.filter(f => f.mtime > lastPatrolUTC).sort((a, b) => b.mtime - a.mtime);
  for (const f of newFiles) {
    const infra = isPatrolInfra(f.rel);
    proj.newSinceLastPatrol.push({
      rel: f.rel, mtimeISO: f.mtimeISO, sizeKB: +(f.size / 1024).toFixed(1),
      isPatrolInfra: infra
    });
  }
  proj.newContentNonInfra = proj.newSinceLastPatrol.filter(f => !f.isPatrolInfra);
  report.projects.push(proj);
}

// 输出
console.log('=== PATROL #45 GROUND TRUTH ===');
console.log(`today=${today} lastPatrolUTC=${new Date(lastPatrolUTC).toISOString()}`);
for (const p of report.projects) {
  console.log(`\n## ${p.dir}`);
  console.log(`  exists=${p.exists} totalContentFiles=${p.totalContentFiles}`);
  console.log(`  newSinceLastPatrol(${p.newSinceLastPatrol.length}):`);
  for (const f of p.newSinceLastPatrol) {
    console.log(`    [${f.isPatrolInfra ? 'INFRA' : 'CONTENT'}] ${f.rel}  ${f.mtimeISO.slice(0,19)}  ${f.sizeKB}KB`);
  }
  console.log(`  newContentNonInfra=${p.newContentNonInfra.length}`);
}
fs.writeFileSync(path.join(workDirs[0], 'inspection_result_45.json'), JSON.stringify(report, null, 2), 'utf8');
console.log(`\nJSON written: ${path.join(workDirs[0], 'inspection_result_45.json')}`);
