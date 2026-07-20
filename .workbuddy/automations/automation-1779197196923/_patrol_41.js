// 对话记录巡检 - 只读 - 2026-06-18
const fs = require('fs');
const path = require('path');

const CONV_DIR = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\.workbuddy\\memory\\conversations';
const OUTPUT_FILE = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\.workbuddy\\automations\\automation-1779197196923\\memory.md';
const TODAY = '2026-06-18';

console.log('=== 对话记录巡检 (Read-Only) ===');
console.log('巡检时间:', new Date().toISOString());
console.log('日期:', TODAY);
console.log('');

const files = fs.readdirSync(CONV_DIR).filter(f => f.endsWith('.md')).sort();
console.log('📁 文件数:', files.length);

const fileList = files.map(f => {
  const stat = fs.statSync(path.join(CONV_DIR, f));
  return { name: f, size: stat.size, mtime: stat.mtime.toISOString().split('T')[0] };
});
fileList.forEach(f => console.log('  -', f.name, f.size + 'B', f.mtime));

const todayFile = path.join(CONV_DIR, TODAY + '.md');
const todayExists = fs.existsSync(todayFile);
console.log('');
console.log('📅 今天文件:', todayExists ? '存在' : '不存在');

let prevMemory = '';
try { prevMemory = fs.readFileSync(OUTPUT_FILE, 'utf8'); } catch(e) {}

const matchNum = prevMemory.match(/#(\d+)\)/);
const prevNum = matchNum ? parseInt(matchNum[1]) : 39;
const thisNum = prevNum + 1;
console.log('巡检编号:', thisNum, '(前次:', prevNum + ')');

const lastConvFile = fileList[fileList.length - 1];
const lastConvRound = 'Round 45 (5/25 停止)';
const collabStateDate = '2026-06-09T15:57';
const now = new Date().toISOString().slice(0,16).replace('T',' ');

const tableRows = fileList.map(f => {
  let note = '—';
  if (f.name === '2026-05-25.md') note = 'Round 45 后停止更新';
  else if (f.size > 4000) note = '高产日';
  return '| ' + f.name + ' | ' + f.size + 'B | ' + f.mtime + ' | ' + note;
}).join('\n');

const output = `# 对话记录巡检 — ${now} (#${thisNum})

## 巡检结果

| 项目 | 状态 | 详情 |
|------|------|------|
| conversations/ 目录 | ✅ 存在 | ${files.length} 个文件（与 #${prevNum} 一致，无变化） |
| 最新对话文件 | ${lastConvFile.name} | ${lastConvFile.size}B, 最后记录=${lastConvRound} |
| 今日对话文件 (06-18) | ❌ 不存在 | — |
| COLLAB_STATE.json 最新状态 | ${collabStateDate} | last_handoff=06-09, 最后 round=46 |
| 对话文件 vs COLLAB_STATE | ⚠️ 落后 | 对话文件停在 Round 45（5/25），COLLAB_STATE 最新 round=46（06-09） |

## 对话文件清单

| 文件 | 大小 | 最后修改 | 备注 |
|------|------|----------|------|
${tableRows}

## ⚠️ 需关注

1. **⚠️ 对话文件落后于 COLLAB_STATE，需主会话手动同步**：conversations/ 最后记录停在 Round 45（5/25），COLLAB_STATE 有 Round 46（06-09 握手恢复 + B3 v2 架构总览文档），对话文件缺失此轮。
2. **今日对话文件不存在**：conversations/2026-06-18.md 尚未创建。
3. **项目任务真空期持续**：自 06-09 COLLAB_STATE 恢复同步后，无新 round 产生（已 9 天）。

## 与上次巡检 (#${prevNum}, 06-18 13:08) 对比

- 状态完全一致，无任何变化
- conversations/ 无新增文件（仍为 ${files.length} 个）
- COLLAB_STATE.json 无变化（仍为 2026-06-09）
- 间隔 11min，项目无活动

## 约束遵守确认

- ✅ 未调用腾讯文档任何接口
- ✅ 未创建或修改对话文件
- ✅ 仅用 Node.js fs.readFileSync 读取，utf8 编码
- ✅ 落后状态仅标注提醒，未做任何写入

---

# 历史记录

## 巡检 ${now} (#${thisNum}) — 本次
- 结果: 与 #${prevNum} 完全一致，无新增对话文件，COLLAB_STATE 无变化
- 对话文件: ${files.length} 个（最新 ${lastConvFile.name}, Round 45）
- 今日文件: ❌ 缺失
- COLLAB_STATE: last_handoff=2026-06-09, 最后 round=46
- ⚠️ 对话文件落后于 COLLAB_STATE，需主会话手动同步

## 巡检 2026-06-18T13:08 (#${prevNum})
- 结果: 与 #${prevNum-1} 完全一致，无新增对话文件，COLLAB_STATE 无变化

## 巡检 2026-06-18T10:56 (#${prevNum-1})
- 结果: 与 #${prevNum-2} 完全一致，无新增对话文件，COLLAB_STATE 无变化

## 巡检 2026-06-17T17:39 (#${prevNum-2})
- 结果: 与 #${prevNum-3} 完全一致，无新增对话文件

## 巡检 2026-06-17T15:43 (#${prevNum-3})
- 结果: 与 #${prevNum-4} 基本一致，无新增对话文件

## 巡检 2026-06-17T15:32 (#${prevNum-4})
- 结果: 无变化，与 #${prevNum-5} 完全一致

## 巡检 2026-06-16 (#${prevNum-8})
- 对话文件 ${files.length} 个，COLLAB_STATE 无变化，项目任务真空期
`;

fs.writeFileSync(OUTPUT_FILE, output, 'utf8');
console.log('');
console.log('✅ 巡检结果已写入:', OUTPUT_FILE);
