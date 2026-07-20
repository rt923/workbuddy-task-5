const fs = require('fs');
const path = require('path');

const CONV_DIR = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\.workbuddy\\memory\\conversations';
const COLLAB_PATH = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\COLLAB_STATE.json';
const MEMORY_PATH = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\.workbuddy\\automations\\automation-1779197196923\\memory.md';

const today = '2026-05-29';
const todayFile = path.join(CONV_DIR, `${today}.md`);

console.log('=== 对话记录巡检 ===');
console.log('日期:', today);
console.log('');

// Step 1: 检查对话目录
let files = [];
if (!fs.existsSync(CONV_DIR)) {
  console.log('❌ 对话目录不存在:', CONV_DIR);
} else {
  files = fs.readdirSync(CONV_DIR).filter(f => f.endsWith('.md'));
  console.log('✅ 对话目录存在:', CONV_DIR);
  console.log('');
  console.log('--- 文件列表 ---');
  files.forEach(f => {
    const stat = fs.statSync(path.join(CONV_DIR, f));
    const sizeKB = (stat.size / 1024).toFixed(1);
    console.log(`  ${f}  ${stat.size} bytes (${sizeKB} KB)`);
  });
}

console.log('');

// Step 2: 检查今天文件
const todayExists = fs.existsSync(todayFile);
console.log('--- 今日文件检查 ---');
if (todayExists) {
  const stat = fs.statSync(todayFile);
  console.log(`✅ ${today}.md 存在 (${(stat.size / 1024).toFixed(1)} KB)`);
  
  // 读取最后3轮
  const content = fs.readFileSync(todayFile, 'utf8');
  const rounds = content.match(/^##?\s*第?\s*\d+\s*轮|^##?\s*Round\s+\d+/gim) || [];
  console.log(`   文件轮次数（预估）: ${rounds.length}`);
  const lastPart = content.slice(-2000);
  console.log('   最后内容预览（末2000字符）:');
  console.log('   ' + lastPart.replace(/\n/g, '\n   ').slice(-500));
} else {
  console.log(`❌ ${today}.md 不存在`);
}

console.log('');

// Step 3: 读取 COLLAB_STATE.json 最新 round
console.log('--- COLLAB_STATE.json 检查 ---');
if (!fs.existsSync(COLLAB_PATH)) {
  console.log('❌ COLLAB_STATE.json 不存在');
} else {
  const collab = JSON.parse(fs.readFileSync(COLLAB_PATH, 'utf8'));
  const syncPoints = collab.sync_points || [];
  const lastSync = syncPoints[syncPoints.length - 1];
  const completed = collab.completed || [];
  const lastCompleted = completed[completed.length - 1];
  
  console.log(`   sync_points 总数: ${syncPoints.length}`);
  if (lastSync) {
    console.log(`   最新 sync_point: round ${lastSync.round}, ${lastSync.date}, ${lastSync.action}`);
  }
  if (lastCompleted) {
    console.log(`   最新 completed: ${lastCompleted.slice(0, 80)}...`);
  }
  
  // 判断今天文件是否落后于 COLLAB_STATE
  if (todayExists) {
    const content = fs.readFileSync(todayFile, 'utf8');
    const maxRoundInFile = (content.match(/第\s*(\d+)\s*轮/g) || [])
      .map(m => parseInt(m.match(/(\d+)/)[1]))
      .reduce((a, b) => Math.max(a, b), 0);
    const maxRoundInCollab = lastSync ? lastSync.round : 0;
    
    console.log('');
    console.log(`   文件最高轮次: ${maxRoundInFile || '未知'}`);
    console.log(`   COLLAB_STATE 最新 round: ${maxRoundInCollab}`);
    
    if (maxRoundInFile > 0 && maxRoundInCollab > maxRoundInFile) {
      console.log('   ⚠️ 对话文件落后于 COLLAB_STATE，需主会话手动同步');
    } else {
      console.log('   ✅ 对话文件与 COLLAB_STATE 基本同步');
    }
  }
}

console.log('');
console.log('=== 巡检完成 ===');

// 生成 memory.md 内容
let memoryContent = `# 对话记录巡检记忆\n\n`;
memoryContent += `- 巡检时间: ${new Date().toISOString().slice(0, 19).replace('T', ' ')}\n`;
memoryContent += `- 巡检日期: ${today}\n`;
memoryContent += `- 对话目录: ${CONV_DIR}\n`;
memoryContent += `- 文件总数: ${files.length}\n`;

if (todayExists) {
  const stat = fs.statSync(todayFile);
  memoryContent += `- 今日文件: 存在 (${(stat.size / 1024).toFixed(1)} KB)\n`;
} else {
  memoryContent += `- 今日文件: ❌ 不存在\n`;
  memoryContent += `- ⚠️ 对话文件落后于 COLLAB_STATE，需主会话手动同步\n`;
}

if (fs.existsSync(COLLAB_PATH)) {
  const collab = JSON.parse(fs.readFileSync(COLLAB_PATH, 'utf8'));
  const syncPoints = collab.sync_points || [];
  const lastSync = syncPoints[syncPoints.length - 1];
  if (lastSync) {
    memoryContent += `- COLLAB_STATE 最新 round: ${lastSync.round} (${lastSync.date})\n`;
  }
}

memoryContent += `\n## 文件清单\n`;
files.forEach(f => {
  const stat = fs.statSync(path.join(CONV_DIR, f));
  memoryContent += `- ${f}: ${stat.size} bytes (${(stat.size / 1024).toFixed(1)} KB)\n`;
});

console.log('');
console.log('--- 写入 memory.md ---');
fs.writeFileSync(MEMORY_PATH, memoryContent, 'utf8');
console.log('✅ 已写入:', MEMORY_PATH);
