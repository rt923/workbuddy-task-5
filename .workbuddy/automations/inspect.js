const fs = require('fs');
const path = require('path');

const convDir = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\.workbuddy\\memory\\conversations';
const collabPath = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\COLLAB_STATE.json';
const outputPath = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\.workbuddy\\automations\\automation-1779197196923\\memory.md';

const today = '2026-05-31';
const todayFile = path.join(convDir, today + '.md');

// 1. 列出所有对话文件及大小
let fileList = [];
try {
  const files = fs.readdirSync(convDir);
  files.forEach(f => {
    const fp = path.join(convDir, f);
    const stat = fs.statSync(fp);
    if (stat.isFile() && f.endsWith('.md')) {
      fileList.push({ name: f, size: stat.size });
    }
  });
  fileList.sort((a, b) => a.name.localeCompare(b.name));
} catch(e) {
  fileList = [];
  console.log('读取对话目录失败: ' + e.message);
}

// 2. 检查今天文件是否存在
const todayExists = fs.existsSync(todayFile);

// 3. 读取 COLLAB_STATE.json
let collabState = null;
let latestRound = null;
try {
  const raw = fs.readFileSync(collabPath, 'utf8');
  collabState = JSON.parse(raw);
  latestRound = collabState.latest_round || collabState.latestRound || null;
} catch(e) {
  collabState = { error: e.message };
  console.log('读取 COLLAB_STATE.json 失败: ' + e.message);
}

// 4. 如果今天文件存在，读取最后内容检查轮次
let conversationLatestRound = null;
let tailContent = '';
if (todayExists) {
  try {
    const content = fs.readFileSync(todayFile, 'utf8');
    // 提取所有 round 标记
    const roundPattern1 = /#{1,3}\s*Round\s+(\d+)/gi;
    const roundPattern2 = /#{1,3}\s*第?\s*(\d+)\s*轮/gi;
    let rounds = [];
    let m;
    while ((m = roundPattern1.exec(content)) !== null) rounds.push(parseInt(m[1]));
    while ((m = roundPattern2.exec(content)) !== null) rounds.push(parseInt(m[1]));
    if (rounds.length > 0) {
      rounds.sort((a, b) => b - a);
      conversationLatestRound = rounds[0];
    }
    // 取最后 100 行作为尾部内容
    const lines = content.split('\n');
    tailContent = lines.slice(-100).join('\n');
  } catch(e) {
    tailContent = '读取失败: ' + e.message;
  }
}

// 5. 对比判断
let status = '';
let warning = '';
if (!todayExists) {
  status = '今天对话文件不存在';
  warning = '⚠️ 对话文件缺失，需主会话手动创建';
} else if (latestRound !== null && conversationLatestRound !== null) {
  if (conversationLatestRound < latestRound) {
    status = '对话文件落后: 对话最新轮次=' + conversationLatestRound + ', COLLAB_STATE最新轮次=' + latestRound;
    warning = '⚠️ 对话文件落后于 COLLAB_STATE，需主会话手动同步';
  } else {
    status = '对话文件已同步 (轮次: ' + conversationLatestRound + ')';
  }
} else if (todayExists) {
  status = '今天对话文件存在，但无法解析轮次信息';
}

// 6. 输出结果
const now = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' GMT+8';
const fileListStr = fileList.map(f => '- ' + f.name + ' (' + (f.size / 1024).toFixed(1) + ' KB)').join('\n');
const fileCount = fileList.length;

let output = '# 对话记录巡检报告\n\n';
output += '- **巡检时间**: ' + now + '\n';
output += '- **日期**: ' + today + '\n';
output += '- **今天文件**: ' + (todayExists ? '✅ 存在' : '❌ 不存在') + '\n';
output += '- **COLLAB_STATE 最新轮次**: ' + (latestRound !== null ? latestRound : '无法读取') + '\n';
output += '- **对话文件最新轮次**: ' + (conversationLatestRound !== null ? conversationLatestRound : '无法解析') + '\n';
output += '- **状态**: ' + status + '\n';
if (warning) output += '- **警告**: ' + warning + '\n';
output += '\n';

output += '## 对话文件列表 (' + fileCount + ' 个文件)\n\n';
output += (fileListStr || '(无法读取目录)') + '\n\n';

output += '## COLLAB_STATE 摘要\n\n';
output += '```json\n';
output += JSON.stringify(collabState, null, 2).slice(0, 3000) + '\n';
output += '```\n\n';

if (tailContent) {
  output += '## 今天对话文件尾部内容 (最后100行)\n\n';
  output += '```\n';
  output += tailContent.slice(0, 3000) + '\n';
  output += '```\n';
}

// 写入输出文件
const outDir = path.dirname(outputPath);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outputPath, output, 'utf8');

console.log('巡检完成');
console.log('状态: ' + status);
if (warning) console.log('警告: ' + warning);
console.log('输出文件: ' + outputPath);
