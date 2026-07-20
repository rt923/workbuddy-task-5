const fs = require('fs');
const path = require('path');

const workDirs = [
  'C:/Users/1/WorkBuddy/2026-05-20-task-5',
  'C:/Users/1/WorkBuddy/active_meta_cognition',
  'C:/Users/1/Desktop/fw 8ii'
];

const today = new Date().toISOString().slice(0,10);
const results = {};

// 1. 递归列出文件（排除 .git/node_modules/.workbuddy/__pycache__）
function listFiles(dir, baseDepth = 0, maxDepth = 6) {
  const result = [];
  if (!fs.existsSync(dir)) return result;
  try {
    const items = fs.readdirSync(dir, { withFileTypes: true });
    for (const item of items) {
      if (item.name.startsWith('.git')) continue;
      if (item.name === 'node_modules') continue;
      if (item.name === '__pycache__') continue;
      if (item.name === '.workbuddy' && baseDepth > 0) continue; // 跳过 .workbuddy 子目录
      const full = path.join(dir, item.name);
      const stat = fs.statSync(full);
      if (item.isDirectory()) {
        if (baseDepth < maxDepth) {
          result.push(...listFiles(full, baseDepth + 1, maxDepth));
        }
      } else {
        result.push({
          path: full,
          rel: path.relative(dir.split('/.workbuddy')[0], full),
          size: stat.size,
          mtime: stat.mtime.toISOString(),
          name: item.name
        });
      }
    }
  } catch (e) {
    result.push({ error: e.message, dir });
  }
  return result;
}

// 2. 读取记忆文件
function readMemory(dir) {
  const memPath = path.join(dir, '.workbuddy', 'memory', 'MEMORY.md');
  const todayPath = path.join(dir, '.workbuddy', 'memory', `${today}.md`);
  const mem = fs.existsSync(memPath) ? fs.readFileSync(memPath, 'utf8') : null;
  const todayContent = fs.existsSync(todayPath) ? fs.readFileSync(todayPath, 'utf8') : null;
  return { memPath, mem, todayPath, todayContent };
}

for (const wd of workDirs) {
  const safeName = wd.replace(/[^a-zA-Z0-9]/g, '_');
  const files = listFiles(wd);
  const memory = readMemory(wd);
  results[wd] = {
    fileCount: files.length,
    files: files.slice(0, 50), // 前50个
    sample: files.slice(50, 100),
    memory: memory,
    fileList: files.map(f => f.rel)
  };
}

// 3. 输出 JSON
const out = path.join('C:/Users/1/WorkBuddy/2026-05-20-task-5/.workbuddy/automations/automation-1779194518757', `inspect_${today}.json`);
fs.writeFileSync(out, JSON.stringify(results, null, 2), 'utf8');
console.log(`Inspect done. Output: ${out}`);
console.log(`Total file counts:`);
for (const wd of workDirs) {
  console.log(`  ${wd}: ${results[wd].fileCount}`);
}
