'use strict';
const fs = require('fs');
const path = require('path');

const BASE = 'C:/Users/1/WorkBuddy/2026-05-20-task-5';
const CONV_DIR = path.join(BASE, '.workbuddy/memory/conversations');
const COLLAB = path.join(BASE, 'COLLAB_STATE.json');
const TODAY = '2026-07-10';
const TODAY_FILE = path.join(CONV_DIR, TODAY + '.md');

function fileSize(p) {
  try { const s = fs.statSync(p); return s.size; } catch (e) { return null; }
}
function mtime(p) {
  try { const s = fs.statSync(p); return s.mtime.toISOString().replace('T', ' ').slice(0, 19); } catch (e) { return null; }
}

// Step 1+2: list all conversation files
let files = [];
try {
  files = fs.readdirSync(CONV_DIR)
    .filter(f => f.endsWith('.md'))
    .map(f => ({ name: f, size: fileSize(path.join(CONV_DIR, f)), mtime: mtime(path.join(CONV_DIR, f)) }))
    .sort((a, b) => a.name.localeCompare(b.name));
} catch (e) {
  console.log('READ_ERROR conversations dir:', e.message);
  process.exit(0);
}

console.log('=== 对话文件清单 ===');
files.forEach(f => console.log(`${f.name}\t${f.size}B\t${f.mtime}`));
console.log(`文件总数: ${files.length}`);

// Step 3: today file exists?
const todayExists = fs.existsSync(TODAY_FILE);
console.log(`\n=== 今天文件 (${TODAY}.md) ===`);
console.log(todayExists ? '✅ 存在' : '❌ 缺失');

// Step 4: if exists read last 3 rounds (tail)
if (todayExists) {
  try {
    const content = fs.readFileSync(TODAY_FILE, 'utf8');
    const lines = content.split('\n');
    const tail = lines.slice(-40).join('\n');
    console.log('\n--- 今天文件尾部内容（末段）---');
    console.log(tail);
  } catch (e) {
    console.log('读取今天文件失败:', e.message);
  }
}

// COLLAB_STATE.json latest round
let collabMaxRound = null, collabMaxTime = null;
try {
  const cs = JSON.parse(fs.readFileSync(COLLAB, 'utf8'));
  let max = -1;
  if (cs.sync_points && Array.isArray(cs.sync_points)) {
    for (const sp of cs.sync_points) {
      const r = parseInt(sp.round, 10);
      if (!isNaN(r) && r > max) { max = r; collabMaxRound = r; collabMaxTime = sp.timestamp; }
    }
  }
  if (cs.rounds && Array.isArray(cs.rounds)) {
    for (const r of cs.rounds) {
      const rv = parseInt(r.round ?? r.id, 10);
      if (!isNaN(rv) && rv > max) { max = rv; collabMaxRound = rv; collabMaxTime = r.timestamp; }
    }
  }
  if (cs.completed && Array.isArray(cs.completed)) {
    for (const c of cs.completed) {
      const rv = parseInt(c.round ?? c.id, 10);
      if (!isNaN(rv) && rv > max) { max = rv; collabMaxRound = rv; collabMaxTime = c.timestamp; }
    }
  }
  console.log('\n=== COLLAB_STATE.json ===');
  console.log('全局最大 round:', collabMaxRound, collabMaxTime || '');
} catch (e) {
  console.log('读取 COLLAB_STATE.json 失败:', e.message);
}

// Determine max round documented in conversation files
let convMaxRound = -1;
for (const f of files) {
  const m = f.name.match(/^(\d{4})-(\d{2})-(\d{2})\.md$/);
  if (m) {
    // parse inner round markers if any; here we just note date. Real round coverage is in content,
    // but task only requires today-file comparison. We rely on documented max from prior patrol.
  }
}
console.log('\n=== 同步状态判定 ===');
if (!todayExists) {
  if (collabMaxRound !== null) {
    console.log(`今天文件缺失。COLLAB_STATE 最新 Round ${collabMaxRound}（${collabMaxTime||''}）。`);
    console.log('按规则：仅记录提醒，不执行任何写入。');
  }
}
