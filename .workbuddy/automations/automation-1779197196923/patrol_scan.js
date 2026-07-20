const fs = require('fs');
const path = require('path');
const dir = 'C:/Users/1/WorkBuddy/2026-05-20-task-5/.workbuddy/memory/conversations/';
const files = fs.readdirSync(dir).filter(f => f.endsWith('.md')).sort();
let total = 0;
const roundRe = /第\s*(\d+)\s*轮|[Rr]ound\s*(\d+)/g;
let maxRound = 0;
const rows = [];
for (const f of files) {
  const fp = path.join(dir, f);
  const buf = fs.readFileSync(fp);
  const size = buf.length;
  total += size;
  const txt = buf.toString('utf8');
  const rounds = new Set();
  let m;
  while ((m = roundRe.exec(txt)) !== null) {
    const r = parseInt(m[1] || m[2], 10);
    if (!isNaN(r)) rounds.add(r);
  }
  for (const r of rounds) if (r > maxRound) maxRound = r;
  const sorted = [...rounds].sort((a,b)=>a-b);
  const range = sorted.length ? sorted.join(',') : '-';
  const mt = fs.statSync(fp).mtime.toISOString().replace('T',' ').slice(0,19);
  rows.push({f, size, mt, range});
}
const today = '2026-07-16.md';
const todayPath = path.join(dir, today);
const todayExists = fs.existsSync(todayPath);
let collabRound = null, collabTime = null;
try {
  const cs = JSON.parse(fs.readFileSync('C:/Users/1/WorkBuddy/2026-05-20-task-5/COLLAB_STATE.json','utf8'));
  let max = 0, t = null;
  const scan = (obj) => {
    if (!obj || typeof obj !== 'object') return;
    if (typeof obj.round === 'number' && obj.round > max) { max = obj.round; t = obj.timestamp || obj.time || t; }
    for (const k of Object.keys(obj)) scan(obj[k]);
  };
  scan(cs);
  collabRound = max; collabTime = t;
} catch(e) { collabRound = 'ERR:'+e.message; }

console.log('=== conversations/ 目录扫描 ===');
for (const r of rows) console.log(r.size + 'B\t' + r.mt + '\t' + r.f + '\t轮次:' + r.range);
console.log('文件总数: ' + files.length + '  总大小: ' + total + 'B');
console.log('对话文件最大轮次: ' + maxRound);
console.log('');
console.log('今天文件 ' + today + ': ' + (todayExists ? '存在' : '缺失'));
console.log('COLLAB_STATE 最新 round: ' + collabRound + '  (' + (collabTime||'无时间戳') + ')');
const sync = (maxRound === collabRound);
console.log('轮次同步: ' + (sync ? '同步 (对话' + maxRound + ' == COLLAB ' + collabRound + ')' : '对话文件落后于 COLLAB_STATE，需主会话手动同步 (对话' + maxRound + ' vs COLLAB ' + collabRound + ')'));
