'use strict';
const fs = require('fs');
const path = require('path');

// ===== 配置 =====
const workDirs = [
  'C:/Users/1/WorkBuddy/2026-05-20-task-5',
  'C:/Users/1/WorkBuddy/active_meta_cognition',
  'C:/Users/1/Desktop/fw 8ii'
];
const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD (UTC)
const todayLocal = '2026-07-14'; // 本地日期（GMT+8 巡检日）

// 上次巡检 #41 时间：2026-07-13 17:10 GMT+8 = 2026-07-13 09:10 UTC
const lastPatrolUTC = Date.parse('2026-07-13T09:10:00Z');
// 上次巡检记录的文件数（#41 口径）
const lastCounts = { task5: 83, amc: 189, fw8ii: 135 };

// ===== 排除规则（与 #41 校准一致）=====
const skipDirs = new Set([
  '.workbuddy', 'node_modules', '.git', '__pycache__',
  'rlhf_data', 'distill_v4_output', 'distill_v4_logits', 'multimodal',
  'venv', '.venv', 'envs', 'workspace'
]);
// 二进制/数据扩展名（不计入内容文件数）
const skipExt = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.bmp', '.ico', '.webp',
  '.mp4', '.mov', '.avi', '.wav', '.mp3', '.m4a',
  '.zip', '.gz', '.tar', '.7z', '.rar',
  '.exe', '.dll', '.so', '.dylib', '.bin',
  '.safetensors', '.pt', '.onnx', '.ckpt', '.pth',
  '.pyc', '.pyo', '.class',
  '.db', '.sqlite', '.sqlite3', '.pack'
]);

function shouldSkipDir(name) {
  return skipDirs.has(name);
}
function shouldSkipFile(p) {
  const ext = path.extname(p).toLowerCase();
  return skipExt.has(ext);
}

// 递归遍历，返回 {files:[{rel,abs,mtime}], dirs:int, skipped:int}
function walk(root) {
  const result = { files: [], dirCount: 0, skipped: 0 };
  function rec(cur) {
    let entries;
    try { entries = fs.readdirSync(cur, { withFileTypes: true }); }
    catch (e) { return; }
    for (const en of entries) {
      const abs = path.join(cur, en.name);
      if (en.isDirectory()) {
        if (shouldSkipDir(en.name)) { result.skipped++; continue; }
        result.dirCount++;
        rec(abs);
      } else if (en.isFile()) {
        if (shouldSkipFile(abs)) { result.skipped++; continue; }
        let mtime;
        try { mtime = fs.statSync(abs).mtimeMs; } catch (e) { mtime = 0; }
        const rel = path.relative(root, abs);
        result.files.push({ rel, abs, mtime });
      }
    }
  }
  rec(root);
  return result;
}

// ===== 主流程 =====
const report = { todayLocal, lastPatrolUTC, dirs: {} };

workDirs.forEach((dir, idx) => {
  const key = idx === 0 ? 'task5' : idx === 1 ? 'amc' : 'fw8ii';
  const label = idx === 0 ? 'task-5' : idx === 1 ? 'active_meta_cognition' : 'fw 8ii';
  const scan = walk(dir);
  const newFiles = scan.files
    .filter(f => f.mtime > lastPatrolUTC)
    .sort((a, b) => b.mtime - a.mtime);

  // 今日日记状态
  const memDir = path.join(dir, '.workbuddy', 'memory');
  const diaryPath = path.join(memDir, todayLocal + '.md');
  const diaryExists = fs.existsSync(diaryPath);
  const memoryPath = path.join(memDir, 'MEMORY.md');
  const memoryExists = fs.existsSync(memoryPath);

  report.dirs[key] = {
    label,
    absPath: dir,
    totalFiles: scan.files.length,
    dirCount: scan.dirCount,
    skipped: scan.skipped,
    lastCount: lastCounts[key],
    delta: scan.files.length - lastCounts[key],
    newFiles: newFiles.map(f => ({
      rel: f.rel,
      sizeKB: +(fs.statSync(f.abs).size / 1024).toFixed(1),
      mtime: new Date(f.mtime).toISOString()
    })),
    newFileCount: newFiles.length,
    diaryExists,
    diaryPath,
    memoryExists
  };
});

// ===== 输出 =====
console.log('========== 巡检 #42 (' + todayLocal + ') ==========');
for (const k of ['task5', 'amc', 'fw8ii']) {
  const d = report.dirs[k];
  console.log('\n--- ' + d.label + ' ---');
  console.log('  文件总数: ' + d.totalFiles + ' (vs #41 ' + d.lastCount + ', Δ=' + (d.delta >= 0 ? '+' : '') + d.delta + ')');
  console.log('  目录数: ' + d.dirCount + ' | 跳过(排除项): ' + d.skipped);
  console.log('  今日日记(' + todayLocal + '.md): ' + (d.diaryExists ? '已存在' : '不存在 → 需创建'));
  console.log('  MEMORY.md: ' + (d.memoryExists ? '存在' : '缺失!'));
  if (d.newFiles.length) {
    console.log('  新增/变更文件 (mtime > #41, ' + d.newFiles.length + ' 个):');
    d.newFiles.forEach(f => {
      console.log('    + ' + f.rel + '  (' + f.sizeKB + 'KB, ' + f.mtime + ')');
    });
  } else {
    console.log('  新增/变更文件: 无（设计冻结维持）');
  }
}

// 写入 JSON 报告
const outPath = path.join(workDirs[0], 'inspection_result_42.json');
fs.writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf8');
console.log('\n[JSON 报告已写] ' + outPath);
