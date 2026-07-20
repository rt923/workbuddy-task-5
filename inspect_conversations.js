// 巡检脚本：扫描对话记录目录
const fs = require('fs');
const path = require('path');

const conversationsDir = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\.workbuddy\\memory\\conversations\\';
const today = '2026-06-16';
const result = { sections: [] };

// 1. 列出目录
result.sections.push({ title: '1. 目录文件列表', lines: [] });
let files = [];
try {
  files = fs.readdirSync(conversationsDir).filter(f => f.endsWith('.md')).sort();
} catch (e) {
  result.sections[0].lines.push('目录不存在或读取失败: ' + e.message);
}

const fileInfo = files.map(f => {
  const fp = path.join(conversationsDir, f);
  const st = fs.statSync(fp);
  return { name: f, size: st.size, mtime: st.mtime.toISOString() };
});
fileInfo.forEach(f => result.sections[0].lines.push('  ' + f.name + '  ' + f.size + 'B  ' + f.mtime));
if (fileInfo.length === 0) {
  result.sections[0].lines.push('  (目录为空)');
}

// 2. 检查今天文件
result.sections.push({ title: '2. 今日文件检查', lines: [] });
const todayFile = today + '.md';
const todayExists = files.includes(todayFile);
result.sections[1].lines.push('今日文件: ' + todayFile + ' -> ' + (todayExists ? '存在' : '缺失'));

// 3. 读取 COLLAB_STATE.json
result.sections.push({ title: '3. COLLAB_STATE.json', lines: [] });
const collabPath = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\.workbuddy\\memory\\COLLAB_STATE.json';
let collab = null;
try {
  collab = JSON.parse(fs.readFileSync(collabPath, 'utf8'));
  result.sections[2].lines.push('  最新 round: ' + collab.round);
  result.sections[2].lines.push('  时间: ' + collab.timestamp);
  result.sections[2].lines.push('  last_session: ' + (collab.last_session || collab.session_id || 'N/A'));
  if (collab.sessions) {
    collab.sessions.forEach(s => result.sections[2].lines.push('  - ' + s.session_id + ': round=' + s.round + ' (' + s.timestamp + ')'));
  }
} catch (e) {
  result.sections[2].lines.push('COLLAB_STATE.json 读取失败: ' + e.message);
}

// 4. 读取今日最后 3 轮
result.sections.push({ title: '4. 今日对话文件最后内容', lines: [] });
if (todayExists) {
  const content = fs.readFileSync(path.join(conversationsDir, todayFile), 'utf8');
  const lines = content.split('\n');
  result.sections[3].lines.push('总行数: ' + lines.length);
  const roundMarks = [];
  lines.forEach((line, idx) => {
    const m = line.match(/^##\s*(?:Round|round|对话)?\s*(\d+)/);
    if (m) roundMarks.push({ round: parseInt(m[1]), line: idx });
  });
  result.sections[3].lines.push('找到 ' + roundMarks.length + ' 个 round 标记');
  roundMarks.slice(-3).forEach(r => {
    result.sections[3].lines.push('--- Round ' + r.round + ' (起始行 ' + (r.line + 1) + ') ---');
    const start = r.line;
    const end = Math.min(start + 30, lines.length);
    for (let i = start; i < end; i++) {
      result.sections[3].lines.push(lines[i]);
    }
    result.sections[3].lines.push('');
  });
} else {
  result.sections[3].lines.push('今日文件不存在，无法读取最后轮次');
}

// 5. 综合判断
result.sections.push({ title: '5. 巡检结论', lines: [] });
const collabRound = collab ? collab.round : null;
let fileLatestRound = null;
if (todayExists) {
  const content = fs.readFileSync(path.join(conversationsDir, todayFile), 'utf8');
  const lines = content.split('\n');
  const roundMarks = [];
  lines.forEach((line, idx) => {
    const m = line.match(/^##\s*(?:Round|round|对话)?\s*(\d+)/);
    if (m) roundMarks.push(parseInt(m[1]));
  });
  if (roundMarks.length > 0) fileLatestRound = Math.max(...roundMarks);
}

result.sections[4].lines.push('COLLAB_STATE round: ' + collabRound);
result.sections[4].lines.push('对话文件最新 round: ' + fileLatestRound);
if (collabRound && fileLatestRound && collabRound > fileLatestRound) {
  result.sections[4].lines.push('⚠️ 对话文件落后于 COLLAB_STATE，需主会话手动同步');
} else if (collabRound && fileLatestRound && collabRound === fileLatestRound) {
  result.sections[4].lines.push('✅ 对话文件与 COLLAB_STATE 同步');
} else if (!todayExists) {
  result.sections[4].lines.push('⚠️ 今日对话文件缺失，需主会话手动创建');
}

// 输出
result.sections.forEach(s => {
  console.log('\n=== ' + s.title + ' ===');
  s.lines.forEach(l => console.log(l));
});

// 同时把结果序列化返回给调用方
console.log('\n=== JSON_RESULT ===');
console.log(JSON.stringify({
  files: fileInfo,
  todayFile: todayFile,
  todayExists: todayExists,
  collabRound: collabRound,
  fileLatestRound: fileLatestRound,
  behind: collabRound && fileLatestRound && collabRound > fileLatestRound,
  missing: !todayExists
}, null, 2));
