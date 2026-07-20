const fs = require('fs');
const path = require('path');

const data = JSON.parse(fs.readFileSync('C:/Users/1/WorkBuddy/2026-05-20-task-5/.workbuddy/automations/automation-1779194518757/inspect_2026-06-29.json', 'utf8'));

for (const [dir, info] of Object.entries(data)) {
  console.log(`\n=== ${dir} ===`);
  console.log(`Total files: ${info.fileCount}`);
  console.log(`File types:`);
  
  // 按扩展名分组
  const byExt = {};
  for (const f of info.fileList) {
    const ext = path.extname(f) || '(no ext)';
    byExt[ext] = (byExt[ext] || 0) + 1;
  }
  for (const [ext, count] of Object.entries(byExt).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${ext}: ${count}`);
  }
  
  // 顶层文件
  console.log(`\nTop-level files (first 20):`);
  for (const f of info.fileList.slice(0, 20)) {
    console.log(`  ${f}`);
  }
}
