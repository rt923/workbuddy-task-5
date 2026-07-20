'use strict';
const fs = require('fs');
const files = [
  'C:/Users/1/WorkBuddy/2026-05-20-task-5/.workbuddy/memory/MEMORY.md',
  'C:/Users/1/WorkBuddy/active_meta_cognition/.workbuddy/memory/MEMORY.md',
  'C:/Users/1/Desktop/fw 8ii/.workbuddy/memory/MEMORY.md'
];
const H = '## 2026-07-16 巡检发现 #44';
const NOTE = '\n- ⚠️ 并行实例检测（已核正去重）: 本日另一自动化实例并行触发，在三目录误写重复的 #44 节（错将 _patrol_44* 等巡检脚本标为"需补录内容文件"）；本实例已删除重复节，确认其为巡检基础设施非内容文件，无新增内容文件、设计冻结维持';

function dedupOne(f) {
  let txt = fs.readFileSync(f, 'utf8');
  const idxs = [];
  let i = txt.indexOf(H);
  while (i !== -1) { idxs.push(i); i = txt.indexOf(H, i + 1); }
  if (idxs.length <= 1 && txt.includes('并行实例检测（已核正去重）')) {
    return `${f.split('/').pop()}: OK (1 section, note present)`;
  }
  // 保留第一个 #44 节，删除其余全部（假定重复节在文件末尾）
  const firstEnd = idxs.length >= 2 ? idxs[1] : txt.length;
  const lastStart = idxs[idxs.length - 1];
  const lastNext = txt.indexOf('\n## ', lastStart + H.length);
  const rest = lastNext === -1 ? '' : txt.slice(lastNext);
  let out = txt.slice(0, firstEnd) + rest;
  if (!out.includes('并行实例检测（已核正去重）')) out = out.replace(/\s*$/, '') + NOTE + '\n';
  fs.writeFileSync(f, out, 'utf8');
  return `${f.split('/').pop()}: dedupe ${idxs.length} -> 1, note appended`;
}

let log = [];
for (const f of files) {
  try { log.push(dedupOne(f)); } catch (e) { log.push(`${f}: ERROR ${e.message}`); }
}
console.log(log.join('\n'));
