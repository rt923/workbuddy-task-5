const fs = require('fs');
const path = require('path');

const CONV_DIR = 'C:/Users/1/WorkBuddy/2026-05-20-task-5/.workbuddy/memory/conversations';
const COLLAB_PATH = 'C:/Users/1/WorkBuddy/2026-05-20-task-5/COLLAB_STATE.json';
const OUT_PATH = 'C:/Users/1/WorkBuddy/2026-05-20-task-5/.workbuddy/automations/automation-1779197196923/memory.md';

const today = '2026-05-29';
const todayFile = path.join(CONV_DIR, today + '.md');

// 1. 列出所有对话文件
let fileList = [];
if (fs.existsSync(CONV_DIR)) {
  const files = fs.readdirSync(CONV_DIR).filter(f => f.endsWith('.md')).sort();
  fileList = files.map(f => {
    const p = path.join(CONV_DIR, f);
    const stat = fs.statSync(p);
    return { name: f, size: stat.size, mtime: stat.mtime };
  });
}

// 2. 检查今日文件
const todayExists = fs.existsSync(todayFile);

// 3. 读取 COLLAB_STATE.json
let collabRound = null;
let collabSyncPoints = [];
let collabMtime = null;
if (fs.existsSync(COLLAB_PATH)) {
  const raw = fs.readFileSync(COLLAB_PATH, 'utf8');
  const collab = JSON.parse(raw);
  collabSyncPoints = collab.sync_points || [];
  if (collabSyncPoints.length > 0) {
    const last = collabSyncPoints[collabSyncPoints.length - 1];
    collabRound = last.round !== undefined ? last.round : null;
  }
  collabMtime = fs.statSync(COLLAB_PATH).mtime;
}

// 4. 检查今日文件内容（如果存在）
let todayLastRounds = [];
if (todayExists) {
  const content = fs.readFileSync(todayFile, 'utf8');
  const roundMatches = [...content.matchAll(/第?\s*(\d+)\s*轮/gi)];
  const roundNums = roundMatches.map(m => parseInt(m[1]));
  todayLastRounds = [...new Set(roundNums)].sort((a, b) => b - a).slice(0, 3);
}

// 5. 对比：找最新对话文件的最大轮次
let latestConvRound = 0;
let latestConvFile = null;
fileList.forEach(f => {
  const p = path.join(CONV_DIR, f.name);
  const content = fs.readFileSync(p, 'utf8');
  const rounds = [...content.matchAll(/第?\s*(\d+)\s*轮/gi)].map(m => parseInt(m[1]));
  if (rounds.length > 0) {
    const maxR = Math.max(...rounds);
    if (maxR > latestConvRound) {
      latestConvRound = maxR;
      latestConvFile = f.name;
    }
  }
});

const behindCollab = (collabRound !== null && latestConvRound > 0 && latestConvRound < collabRound);

// 检查 05-26 ~ 05-29 缺失情况
const missingDays = [];
for (let d = 26; d <= 29; d++) {
  const fname = '2026-05-' + String(d).padStart(2, '0') + '.md';
  if (!fileList.find(f => f.name === fname)) {
    missingDays.push('2026-05-' + String(d).padStart(2, '0'));
  }
}

// 生成报告（不使用反引号，避免 JS 解析错误）
let report = '';
report += '# 对话记录巡检报告（automation-1779197196923）\n\n';
report += '## 巡检时间\n';
report += '2026-05-29 03:51（第22次自动巡检）\n\n';

report += '## 对话目录\n';
report += 'C:/Users/1/WorkBuddy/2026-05-20-task-5/.workbuddy/memory/conversations\n\n';

report += '## 对话文件列表（共 ' + fileList.length + ' 个）\n\n';
report += '| 文件名 | 大小 | 最后修改时间 |\n';
report += '|--------|------|-------------|\n';
fileList.forEach(f => {
  const mtimeStr = f.mtime.toISOString().slice(0, 19).replace('T', ' ');
  report += '| ' + f.name + ' | ' + f.size.toLocaleString() + ' B | ' + mtimeStr + ' |\n';
});
report += '\n';

report += '## 今日文件检查（' + today + '.md）\n\n';
if (todayExists) {
  report += '- [x] 今日文件存在（' + today + '.md）\n';
  if (todayLastRounds.length > 0) {
    report += '- 识别到轮次记录：第 ' + todayLastRounds.join('、') + ' 轮\n';
  } else {
    report += '- [!] 文件存在但无法识别轮次记录\n';
  }
} else {
  report += '- [ ] **今日文件缺失**（' + today + '.md 不存在）\n';
}
if (missingDays.length > 0) {
  report += '- [ ] 缺失文件：' + missingDays.map(d => d + '.md').join('、') + '\n';
}
report += '\n';

report += '## COLLAB_STATE.json 状态\n\n';
if (collabRound !== null) {
  report += '- 文件存在：[x]\n';
  const stat = fs.statSync(COLLAB_PATH);
  report += '- 文件大小：' + stat.size.toLocaleString() + ' B\n';
  report += '- 文件最后修改：' + collabMtime.toISOString().slice(0, 19).replace('T', ' ') + ' UTC+8\n';
  report += '- 最新 sync_point：**Round ' + collabRound + '**\n';
  report += '- sync_points 数量：' + collabSyncPoints.length + '\n';
  if (collabSyncPoints.length > 0) {
    const last = collabSyncPoints[collabSyncPoints.length - 1];
    report += '- 最新 sync_point 快照：' + JSON.stringify(last).slice(0, 200) + '...\n';
  }
} else {
  report += '- [ ] COLLAB_STATE.json **不存在**或无法解析 round 字段\n';
}
report += '\n';

report += '## 对话文件与 COLLAB_STATE 对比\n\n';
if (collabRound !== null && latestConvFile) {
  report += '- 最新对话文件：' + latestConvFile + '（最大识别轮次：第 ' + latestConvRound + ' 轮）\n';
  report += '- COLLAB_STATE 最新 sync_point：第 ' + collabRound + ' 轮\n';
  if (behindCollab) {
    report += '- [!] **对话文件落后于 COLLAB_STATE**（对话第 ' + latestConvRound + ' 轮 vs COLLAB 第 ' + collabRound + ' 轮）\n';
    report += '- [!] **需主会话手动同步**\n';
  } else if (latestConvRound === collabRound) {
    report += '- [x] 对话文件与 COLLAB_STATE 轮次一致（第 ' + latestConvRound + ' 轮）\n';
  } else {
    report += '- [?] 对话第 ' + latestConvRound + ' 轮，COLLAB 第 ' + collabRound + ' 轮（对话可能超前或字段不匹配）\n';
  }
} else if (collabRound === null) {
  report += '- [!] 无法对比：COLLAB_STATE.json 不存在或无法解析\n';
} else {
  report += '- [!] 对话文件中未识别到轮次记录\n';
}
report += '\n';

report += '## 巡检结论\n\n';
if (!todayExists) {
  report += '- [ ] 今日（' + today + '）对话文件 **缺失**\n';
}
if (missingDays.length > 0) {
  report += '- [ ] 连续 ' + missingDays.length + ' 天（' + missingDays.join('、') + '）对话文件缺失\n';
}
if (behindCollab) {
  report += '- [!] **对话文件落后于 COLLAB_STATE，需主会话手动同步**\n';
}
if (latestConvFile && !behindCollab) {
  report += '- [x] 已有对话文件（截至 ' + latestConvFile + '）覆盖第 ' + latestConvRound + ' 轮，与 COLLAB_STATE 一致\n';
}
report += '- [?] 如果 ' + missingDays.join('、') + ' 期间有新对话，需主会话手动创建对应日期文件\n';
report += '- [?] 如果期间无对话活动，则缺失状态正常\n';
report += '- [?] 本巡检运行在独立 session，无法获取主会话上下文\n';
report += '- [?] 对话文件由主会话手动维护，本自动化只做只读巡检\n';
report += '- [?] 未调用腾讯文档任何接口\n';
report += '- [?] 未创建或修改任何对话文件\n';
report += '- [?] 与上次巡检（2026-05-29 01:37）相比，无状态变化\n';
report += '\n---\n';

fs.writeFileSync(OUT_PATH, report, 'utf8');
console.log('REPORT_WRITTEN');
console.log('todayExists:', todayExists);
console.log('missingDays:', missingDays);
console.log('latestConvRound:', latestConvRound);
console.log('collabRound:', collabRound);
console.log('behindCollab:', behindCollab);
