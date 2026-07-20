const fs = require('fs');
const path = require('path');

const convDir = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\.workbuddy\\memory\\conversations';
const collabPath = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\COLLAB_STATE.json';
const today = '2026-05-31';
const todayFile = today + '.md';
const todayPath = path.join(convDir, todayFile);

console.log('=== 对话记录巡检 ===');
console.log('今日日期:', today);
console.log('');

// 1. 检查 conversations 目录
console.log('--- 1. conversations 目录检查 ---');
if (!fs.existsSync(convDir)) {
  console.log('❌ 目录不存在:', convDir);
  process.exit(1);
}

const files = fs.readdirSync(convDir)
  .filter(f => f.endsWith('.md'))
  .sort();

console.log('文件总数:', files.length);
console.log('');
console.log('--- 文件列表（及大小）---');

let totalSize = 0;
files.forEach(f => {
  const stat = fs.statSync(path.join(convDir, f));
  const sizeKB = (stat.size / 1024).toFixed(2);
  totalSize += stat.size;
  console.log(f.padEnd(20), '\t', sizeKB, 'KB');
});
console.log('总大小:', (totalSize / 1024).toFixed(2), 'KB');
console.log('');

// 2. 检查今日文件
console.log('--- 2. 今日文件检查 ---');
console.log('今日文件:', todayFile);

if (fs.existsSync(todayPath)) {
  const stat = fs.statSync(todayPath);
  console.log('✅ 今日文件存在');
  console.log('   大小:', (stat.size / 1024).toFixed(2), 'KB');
  
  // 读取最后3轮
  const content = fs.readFileSync(todayPath, 'utf8');
  const lines = content.split('\n');
  console.log('   总行数:', lines.length);
  console.log('');
  console.log('--- 最后 3 轮记录 ---');
  
  // 找最后3个 ### 轮次标题
  const rounds = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith('### ')) {
      rounds.push({ line: i, title: lines[i] });
    }
  }
  
  const last3 = rounds.slice(-3);
  if (last3.length > 0) {
    last3.forEach(r => {
      console.log('轮次:', r.title.trim());
      // 打印该轮次后最多20行
      const end = Math.min(r.line + 20, lines.length);
      const snippet = lines.slice(r.line, end).join('\n');
      console.log(snippet);
      console.log('...');
      console.log('');
    });
  } else {
    console.log('(文件无轮次标题)');
    console.log('最后500字符:');
    console.log(content.slice(-500));
  }
  
  // 对比 COLLAB_STATE
  console.log('--- 3. COLLAB_STATE.json 对比 ---');
  
} else {
  console.log('❌ 今日文件不存在:', todayFile);
  console.log('');
}

// 3. 读取 COLLAB_STATE.json
console.log('--- 3. COLLAB_STATE.json 检查 ---');

if (fs.existsSync(collabPath)) {
  const collab = JSON.parse(fs.readFileSync(collabPath, 'utf8'));
  
  // 找最新 round
  let latestRound = null;
  let latestRoundNum = 0;
  let latestDate = null;
  
  if (collab.sync_points && Array.isArray(collab.sync_points)) {
    collab.sync_points.forEach(sp => {
      const r = parseInt(sp.round) || 0;
      if (r > latestRoundNum) {
        latestRoundNum = r;
        latestRound = sp;
        latestDate = sp.date;
      }
    });
  }
  
  console.log('最新 round:', latestRoundNum);
  console.log('最后更新:', collab.last_handoff || latestDate || '未知');
  console.log('最新 round 动作:', latestRound ? latestRound.action : '无');
  
  // 对比：今日文件是否存在且包含最新 round
  if (fs.existsSync(todayPath)) {
    const content = fs.readFileSync(todayPath, 'utf8');
    if (latestRoundNum > 0) {
      const roundStr = '第' + latestRoundNum + '轮';
      if (content.includes(roundStr) || content.includes('Round ' + latestRoundNum)) {
        console.log('✅ 今日文件包含最新 round', latestRoundNum);
      } else {
        console.log('⚠️ 今日文件落后于 COLLAB_STATE');
        console.log('   最新 round:', latestRoundNum, '未在今日文件中找到');
        console.log('   需主会话手动同步');
      }
    }
  } else {
    console.log('⚠️ 今日文件缺失，无法对比 COLLAB_STATE');
    if (latestRoundNum > 0) {
      console.log('   最新 round:', latestRoundNum, '(', latestDate, ')');
      console.log('   ⚠️ 对话文件落后于 COLLAB_STATE，需主会话手动同步');
    }
  }
  
  // 打印最近3个 sync_points
  if (collab.sync_points && collab.sync_points.length > 0) {
    console.log('');
    console.log('--- 最近 3 个 sync_points ---');
    const recent = collab.sync_points.slice(-3);
    recent.forEach(sp => {
      console.log('  Round', sp.round, '|', sp.date);
      console.log('  动作:', sp.action);
      if (sp.session) console.log('  Session:', sp.session);
      console.log('');
    });
  }
  
} else {
  console.log('❌ COLLAB_STATE.json 不存在');
}

console.log('');
console.log('=== 巡检完成 ===');
