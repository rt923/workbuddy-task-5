'use strict';
const fs = require('fs');
const files = [
  'C:/Users/1/WorkBuddy/2026-05-20-task-5/.workbuddy/memory/MEMORY.md',
  'C:/Users/1/WorkBuddy/active_meta_cognition/.workbuddy/memory/MEMORY.md',
  'C:/Users/1/Desktop/fw 8ii/.workbuddy/memory/MEMORY.md'
];
const H = '## 2026-07-16 巡检发现 #44';
const NOTE = '\n- ⚠️ 并行实例检测（已核正去重）: 本日另一自动化实例并行触发，在三目录误写重复的 #44 节（错将 _patrol_44* 等巡检脚本标为"需补录内容文件"）；本实例已删除重复节，确认其为巡检基础设施非内容文件，无新增内容文件、设计冻结维持';

function fix(f) {
  let t = fs.readFileSync(f, 'utf8');
  let idxs = []; let i = t.indexOf(H);
  while (i !== -1) { idxs.push(i); i = t.indexOf(H, i + 1); }
  if (idxs.length > 1) {
    const firstEnd = idxs[1];
    const lastStart = idxs[idxs.length - 1];
    const lastNext = t.indexOf('\n## ', lastStart + H.length);
    const rest = lastNext === -1 ? '' : t.slice(lastNext);
    t = t.slice(0, firstEnd) + rest;
  }
  if (!t.includes('并行实例检测（已核正去重）')) t = t.replace(/\s*$/, '') + NOTE + '\n';
  fs.writeFileSync(f, t, 'utf8');
  const v = fs.readFileSync(f, 'utf8');
  return { sections: (v.match(new RegExp(H, 'g')) || []).length, note: v.includes('并行实例检测（已核正去挖重）') || v.includes('并行实例检测（已核正去重）'), bad: v.includes('新生成内容文件（MEMORY.md 需补录）') };
}
for (const f of files) { console.log(f.split('/').pop(), JSON.stringify(fix(f))); }
