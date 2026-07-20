const fs = require('fs');
const path = require('path');

const convDir = 'C:/Users/1/WorkBuddy/2026-05-20-task-5/.workbuddy/memory/conversations';
const collabPath = 'C:/Users/1/WorkBuddy/2026-05-20-task-5/COLLAB_STATE.json';
const today = '2026-07-01';
const todayFile = path.join(convDir, today + '.md');

let result = {
  timestamp: new Date().toISOString(),
  convDir: convDir,
  files: [],
  todayFile: { exists: false, path: todayFile },
  collabState: {},
  conclusion: '',
  warnings: []
};

// 1. 列出对话文件
let fileNames = [];
try {
  fileNames = fs.readdirSync(convDir).filter(f => f.endsWith('.md')).sort();
} catch (e) {
  result.errors = ['读取目录失败: ' + e.message];
}

fileNames.forEach(f => {
  const p = path.join(convDir, f);
  const stat = fs.statSync(p);
  result.files.push({
    name: f,
    size: stat.size,
    mtime: stat.mtime.toISOString()
  });
});

// 2. 检查今天文件
result.todayFile.exists = fs.existsSync(todayFile);

if (result.todayFile.exists) {
  const content = fs.readFileSync(todayFile, 'utf8');
  result.todayFile.size = fs.statSync(todayFile).size;
  result.todayFile.contentPreview = content.slice(-2000); // 最后2000字符

  // 简单解析轮次（寻找第 X 轮 / Round X 等）
  const roundMatches = content.match(/(?:第|Round)\s*(\d+)(?:轮|\b)/gi);
  if (roundMatches && roundMatches.length > 0) {
    const rounds = roundMatches.map(m => {
      const n = m.match(/\d+/);
      return n ? parseInt(n[0]) : 0;
    }).filter(n => n > 0);
    result.todayFile.maxRound = rounds.length > 0 ? Math.max(...rounds) : 0;
  }
  result.todayFile.lastLines = content.split(/\r?\n/).slice(-30);
}

// 3. 读取 COLLAB_STATE.json
const collab = JSON.parse(fs.readFileSync(collabPath, 'utf8'));
const syncRounds = (collab.sync_points || []).map(sp => sp.round).filter(r => typeof r === 'number');
const maxSyncRound = syncRounds.length > 0 ? Math.max(...syncRounds) : 0;
const handoffHistory = (collab.handoff_history || []).map(h => h.round).filter(r => typeof r === 'number');
const maxHandoffRound = handoffHistory.length > 0 ? Math.max(...handoffHistory) : 0;
const collabMaxRound = Math.max(maxSyncRound, maxHandoffRound);

result.collabState = {
  lastHandoff: collab.last_handoff,
  maxSyncRound: maxSyncRound,
  maxHandoffRound: maxHandoffRound,
  collabMaxRound: collabMaxRound,
  completedCount: (collab.completed || []).length,
  pendingCount: (collab.pending || []).length
};

// 4. 对比
if (!result.todayFile.exists) {
  result.conclusion = '今日对话文件缺失';
  result.warnings.push('⚠️ 今日对话文件缺失（2026-07-01.md），需主会话手动同步');
  if (collabMaxRound > 0) {
    result.warnings.push('⚠️ 对话文件落后于 COLLAB_STATE，需主会话手动同步');
  }
} else {
  const todayMaxRound = result.todayFile.maxRound || 0;
  if (todayMaxRound < collabMaxRound) {
    result.conclusion = '今日对话文件落后于 COLLAB_STATE';
    result.warnings.push('⚠️ 对话文件落后于 COLLAB_STATE，需主会话手动同步');
  } else if (todayMaxRound >= collabMaxRound) {
    result.conclusion = '今日对话文件已覆盖 COLLAB_STATE 最新轮次';
  }
}

// 输出 JSON
console.log(JSON.stringify(result, null, 2));
