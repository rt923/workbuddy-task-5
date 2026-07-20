const fs = require('fs');
const path = require('path');

const workDirs = [
  'C:/Users/1/WorkBuddy/2026-05-20-task-5',
  'C:/Users/1/WorkBuddy/active_meta_cognition',
  'C:/Users/1/Desktop/fw 8ii'
];

const today = new Date().toISOString().slice(0,10);

// 列出顶层文件（不递归）
function listTopLevel(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter(e => !e.name.startsWith('.'))
    .map(e => {
      const full = path.join(dir, e.name);
      const stat = fs.statSync(full);
      return {
        name: e.name,
        isDir: e.isDirectory(),
        size: stat.size,
        mtime: stat.mtime.toISOString()
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

for (const wd of workDirs) {
  console.log(`\n=== ${wd} ===`);
  const items = listTopLevel(wd);
  for (const item of items) {
    const icon = item.isDir ? '📁' : '📄';
    console.log(`  ${icon} ${item.name} (${item.size}B, ${item.mtime})`);
  }
}
