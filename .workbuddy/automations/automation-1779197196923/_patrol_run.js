const fs = require('fs');
const path = require('path');

const baseDir = 'C:/Users/1/WorkBuddy/2026-05-20-task-5';
const convDir = path.join(baseDir, '.workbuddy', 'memory', 'conversations');
const collabPath = path.join(baseDir, 'COLLAB_STATE.json');
const outputPath = path.join(baseDir, '.workbuddy', 'automations', 'automation-1779197196923', 'memory.md');

const today = new Date().toISOString().slice(0, 10); // 2026-07-08
const todayFile = `${today}.md`;
const todayFilePath = path.join(convDir, todayFile);

function listFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter(f => f.endsWith('.md'))
    .map(f => {
      const stat = fs.statSync(path.join(dir, f));
      return {
        file: f,
        size: stat.size,
        mtime: stat.mtime.toISOString()
      };
    })
    .sort((a, b) => a.file.localeCompare(b.file));
}

function parseRounds(content) {
  const rounds = [];
  const lines = content.split(/\r?\n/);
  let currentRound = null;
  for (const line of lines) {
    const m = line.match(/^##?\s*Round\s*(\d+)/i);
    if (m) {
      if (currentRound) rounds.push(currentRound);
      currentRound = { round: parseInt(m[1]), lines: [] };
    }
    if (currentRound) currentRound.lines.push(line);
  }
  if (currentRound) rounds.push(currentRound);
  return rounds;
}

let collabState = null;
let collabLatestRound = null;
let collabLatestTime = null;
let collabReadError = null;

try {
  const collabContent = fs.readFileSync(collabPath, 'utf8');
  collabState = JSON.parse(collabContent);
  const syncPoints = collabState.sync_points || collabState.rounds || [];
  if (syncPoints.length > 0) {
    const last = syncPoints[syncPoints.length - 1];
    collabLatestRound = last.round;
    collabLatestTime = last.date || last.time;
  }
} catch (e) {
  collabReadError = e.message;
}

const files = listFiles(convDir);
const todayFileExists = fs.existsSync(todayFilePath);
let todayFileMaxRound = null;
let todayFileLast3 = [];
let todayFileReadError = null;

if (todayFileExists) {
  try {
    const content = fs.readFileSync(todayFilePath, 'utf8');
    const rounds = parseRounds(content);
    if (rounds.length > 0) {
      todayFileMaxRound = rounds[rounds.length - 1].round;
      todayFileLast3 = rounds.slice(-3).map(r => ({ round: r.round, lineCount: r.lines.length }));
    }
  } catch (e) {
    todayFileReadError = e.message;
  }
}

const allFilesMaxRound = files.length > 0 ? Math.max(...files.map(f => {
  const m = f.file.match(/^(\d{4}-\d{2}-\d{2})\.md$/);
  return m ? parseInt(m[1].replace(/-/g, '')) : 0;
})) : 0;

const allFilesMaxRoundFile = files.find(f => {
  const m = f.file.match(/^(\d{4}-\d{2}-\d{2})\.md$/);
  return m && parseInt(m[1].replace(/-/g, '')) === allFilesMaxRound;
});

let behindState = false;
if (collabLatestRound !== null) {
  if (!todayFileExists) {
    const collabDate = collabLatestTime ? collabLatestTime.slice(0, 10) : null;
    if (collabDate === today) behindState = true;
  } else if (todayFileMaxRound !== null && todayFileMaxRound < collabLatestRound) {
    behindState = true;
  }
}

const now = new Date().toISOString();
let md = `# 对话记录巡检记忆\n\n`;
md += `## 最近一次巡检\n\n`;
md += `- **时间**: ${now}\n`;
md += `- **自动化**: automation-1779197196923（每2小时）\n`;
md += `- **巡检类型**: 只读巡检，不修改对话文件\n`;
md += `- **巡检范围**: task-5 conversations 目录\n\n`;

md += `## COLLAB_STATE.json 状态\n\n`;
if (collabReadError) {
  md += `- **读取错误**: ${collabReadError}\n`;
} else {
  md += `- **读取路径**: ${collabPath}\n`;
  md += `- **最新 round**: ${collabLatestRound !== null ? collabLatestRound : 'N/A'}${collabLatestTime ? `（${collabLatestTime}）` : ''}\n`;
  if (collabLatestTime && collabLatestTime.slice(0, 10) !== today) {
    md += `- **COLLAB_STATE 是否停滞**: 自 ${collabLatestTime.slice(0, 10)} 以来无新 round\n`;
  } else {
    md += `- **COLLAB_STATE 最新 round 日期**: 今天\n`;
  }
}
md += `\n`;

md += `## conversations/ 目录状态\n\n`;
if (files.length === 0) {
  md += `目录不存在或为空。\n`;
} else {
  md += `| 文件 | 大小 | 修改时间 |\n|------|------|----------|\n`;
  for (const f of files) {
    md += `| ${f.file} | ${f.size}B | ${f.mtime} |\n`;
  }
}
md += `\n`;

md += `## 本巡检结果（${today}）\n\n`;
md += `- **今天文件 ${todayFile}**: ${todayFileExists ? '存在' : '缺失'}\n`;
if (todayFileExists) {
  md += `- **今天文件最大 round**: ${todayFileMaxRound !== null ? todayFileMaxRound : 'N/A'}\n`;
  md += `- **今天文件最后 3 轮**: ${todayFileLast3.length > 0 ? todayFileLast3.map(r => `Round ${r.round}(${r.lineCount}行)`).join(', ') : 'N/A'}\n`;
} else {
  md += `- **今天文件最大 round**: N/A\n`;
}
if (todayFileReadError) {
  md += `- **今天文件读取错误**: ${todayFileReadError}\n`;
}
md += `- **所有对话文件最新日期文件**: ${allFilesMaxRoundFile ? allFilesMaxRoundFile.file : 'N/A'}\n`;
md += `- **COLLAB_STATE 最新 round**: ${collabLatestRound !== null ? collabLatestRound : 'N/A'}\n`;
md += `- **对话文件落后于 COLLAB_STATE**: ${behindState ? '是 ⚠️' : '否'}\n`;
if (behindState) {
  md += `- **⚠️ 对话文件落后于 COLLAB_STATE，需主会话手动同步**\n`;
}
md += `\n`;

md += `### 结论\n\n`;
if (collabReadError) {
  md += `COLLAB_STATE.json 读取失败，无法判断同步状态。\n`;
} else if (behindState) {
  md += `检测到 COLLAB_STATE.json 最新 round ${collabLatestRound} 尚未同步到对话文件 ${todayFileExists ? todayFile : todayFilePath}，请主会话手动同步。\n`;
} else if (!todayFileExists && collabLatestTime && collabLatestTime.slice(0, 10) !== today) {
  md += `今天对话文件缺失；COLLAB_STATE 最新 round ${collabLatestRound} 日期为 ${collabLatestTime.slice(0, 10)}，当前无新 round 需要记录。\n`;
} else if (todayFileExists) {
  md += `今天对话文件已存在，最大 round ${todayFileMaxRound}，与 COLLAB_STATE 最新 round ${collabLatestRound} 同步。\n`;
} else {
  md += `今天对话文件缺失，COLLAB_STATE 最新 round 日期不是今天，无需同步。\n`;
}

md += `\n---\n*此文件由 automation-1779197196923 自动更新，仅记录巡检状态，不修改对话文件。*\n`;

fs.writeFileSync(outputPath, md, 'utf8');
console.log(md);