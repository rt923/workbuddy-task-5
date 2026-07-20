const fs = require('fs');
const path = require('path');

const dir = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\.workbuddy\\memory\\conversations';
const files = fs.readdirSync(dir).filter(f => f.endsWith('.md')).sort();

console.log('=== 对话文件列表 ===');
files.forEach(f => {
  const s = fs.statSync(path.join(dir, f));
  console.log(f + ' | ' + s.size + ' B | mtime: ' + s.mtime.toISOString());
});

const today = '2026-05-28.md';
const todayExists = fs.existsSync(path.join(dir, today));
console.log('\n=== 今日文件检查 ===');
console.log('2026-05-28.md: ' + (todayExists ? 'EXISTS' : 'MISSING'));

// 读取最新对话文件最后 3 轮
const latest = files[files.length - 1];
if (latest) {
  const content = fs.readFileSync(path.join(dir, latest), 'utf8');
  const lines = content.split('\n').filter(l => l.trim());
  const lastLines = lines.slice(-30);
  console.log('\n=== ' + latest + ' 最后内容 (末尾30行) ===');
  lastLines.forEach(l => console.log(l));
}
