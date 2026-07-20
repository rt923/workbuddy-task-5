const fs = require('fs');
const path = require('path');

// 1. 列出 conversations 目录
const convDir = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\.workbuddy\\memory\\conversations';
console.log('=== conversations 目录 ===');
if (!fs.existsSync(convDir)) {
  console.log('目录不存在:', convDir);
} else {
  const files = fs.readdirSync(convDir).sort();
  console.log(`共 ${files.length} 个文件:\n`);
  files.forEach(f => {
    const stat = fs.statSync(path.join(convDir, f));
    const sizeKB = (stat.size / 1024).toFixed(1);
    console.log(`  ${f} | ${sizeKB} KB | ${stat.mtime.toISOString()}`);
  });
}

// 2. 读取 COLLAB_STATE.json
console.log('\n=== COLLAB_STATE.json ===');
const csPath = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\COLLAB_STATE.json';
if (!fs.existsSync(csPath)) {
  console.log('COLLAB_STATE.json 不存在');
} else {
  const cs = JSON.parse(fs.readFileSync(csPath, 'utf8'));
  const sp = cs.sync_points || [];
  console.log(`sync_points 总数: ${sp.length}`);
  if (sp.length > 0) {
    const latest = sp[sp.length - 1];
    console.log(`最新 round: ${latest.round}`);
    console.log(`最新 time: ${latest.time}`);
    console.log(`参与方: ${(latest.parties || []).join(', ')}`);
  }
  console.log(`pending: ${JSON.stringify(cs.pending || [], null, 2)}`);
  console.log(`completed: ${JSON.stringify(cs.completed || [], null, 2)}`);
}

// 3. 检查今天文件
const today = '2026-05-28';
const todayPath = path.join(convDir, `${today}.md`);
console.log(`\n=== 今天文件 ${today}.md ===`);
if (fs.existsSync(todayPath)) {
  const stat = fs.statSync(todayPath);
  console.log(`存在 | ${(stat.size / 1024).toFixed(1)} KB | ${stat.mtime.toISOString()}`);
  const content = fs.readFileSync(todayPath, 'utf8');
  const lines = content.split('\n').length;
  console.log(`行数: ~${lines}`);
  const lastLines = content.split('\n').slice(-20).join('\n');
  console.log(`最后20行:\n${lastLines}`);
} else {
  console.log('❌ 不存在');
}
