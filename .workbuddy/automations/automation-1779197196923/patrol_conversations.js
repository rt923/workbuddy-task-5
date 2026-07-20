const fs = require('fs');
const path = require('path');

const ROOT = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5';
const CONV_DIR = path.join(ROOT, '.workbuddy', 'memory', 'conversations');
const COLLAB_PATH = path.join(ROOT, 'COLLAB_STATE.json');
const MEMORY_PATH = path.join(ROOT, '.workbuddy', 'automations', 'automation-1779197196923', 'memory.md');

const today = new Date();
const todayFile = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}.md`;
const todayPath = path.join(CONV_DIR, todayFile);

function readJsonSafe(p) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {
    return { error: e.message };
  }
}

function readFileSafe(p) {
  try {
    return fs.readFileSync(p, 'utf8');
  } catch (e) {
    return { error: e.message };
  }
}

function listFiles(dir) {
  try {
    return fs.readdirSync(dir).map(name => {
      const full = path.join(dir, name);
      const stat = fs.statSync(full);
      return { name, size: stat.size, mtime: stat.mtime.toISOString() };
    }).sort((a, b) => a.name.localeCompare(b.name));
  } catch (e) {
    return { error: e.message };
  }
}

function extractRounds(content) {
  if (typeof content !== 'string') return [];
  const rounds = [];
  const regex = /(?:^|\n)#*\s*(?:Round|round)\s*(\d+)[\s:：]/g;
  let m;
  while ((m = regex.exec(content)) !== null) {
    rounds.push(parseInt(m[1], 10));
  }
  const regex2 = /(?:^|\n)#+\s*\[?Round\s*(\d+)\]?/gi;
  while ((m = regex2.exec(content)) !== null) {
    rounds.push(parseInt(m[1], 10));
  }
  return [...new Set(rounds)].sort((a, b) => a - b);
}

function getLastNRounds(content, n) {
  const rounds = extractRounds(content);
  return rounds.slice(-n);
}

function extractCollabLatestRound(collab) {
  let maxRound = 0;
  if (typeof collab !== 'object' || collab === null || collab.error) return null;
  // From sync_points
  if (Array.isArray(collab.sync_points)) {
    collab.sync_points.forEach(sp => {
      if (sp && typeof sp.round === 'number' && sp.round > maxRound) {
        maxRound = sp.round;
      }
    });
  }
  // From handoff_history
  if (Array.isArray(collab.handoff_history)) {
    collab.handoff_history.forEach(h => {
      if (h && typeof h.round === 'number' && h.round > maxRound) {
        maxRound = h.round;
      }
    });
  }
  // From completed strings like "第46轮" or "Round 46"
  if (Array.isArray(collab.completed)) {
    collab.completed.forEach(item => {
      if (typeof item === 'string') {
        const matches = item.match(/(?:第|Round\s*)(\d+)\s*轮?/gi);
        if (matches) {
          matches.forEach(match => {
            const num = parseInt(match.replace(/\D/g, ''), 10);
            if (!isNaN(num) && num > maxRound) {
              maxRound = num;
            }
          });
        }
      }
    });
  }
  return maxRound > 0 ? maxRound : null;
}

function parseHistoryFromMemory(memContent) {
  if (typeof memContent !== 'string') return [];
  const lines = [];
  const sectionMatch = memContent.match(/## 历史巡检索引\s*\n\|[^\n]*\|\n\|[^\n]*\|\n([\s\S]*?)(?:\n## |\n---|$)/);
  if (!sectionMatch) return [];
  const tableRows = sectionMatch[1].trim().split('\n').filter(line => line.startsWith('|'));
  tableRows.forEach(row => {
    const cells = row.split('|').map(c => c.trim()).filter(c => c);
    if (cells.length >= 3 && cells[0] !== '时间') {
      lines.push(`| ${cells[0]} | ${cells[1]} | ${cells[2]} |`);
    }
  });
  return lines;
}

const collab = readJsonSafe(COLLAB_PATH);
const files = listFiles(CONV_DIR);
const todayExists = fs.existsSync(todayPath);

let todayContent = null;
let last3Rounds = [];
if (todayExists) {
  todayContent = readFileSafe(todayPath);
  if (typeof todayContent === 'string') {
    last3Rounds = getLastNRounds(todayContent, 3);
  }
}

const collabRoundSource = extractCollabLatestRound(collab);

let todayMaxRound = last3Rounds.length > 0 ? Math.max(...last3Rounds) : null;
let isLagging = false;
if (collabRoundSource && todayMaxRound && todayMaxRound < collabRoundSource) {
  isLagging = true;
}

const nowIso = new Date().toISOString();
const nowBeijing = new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });

let fileTable = '';
if (Array.isArray(files)) {
  fileTable = files.map(f => `| ${f.name} | ${f.size}B | ${f.mtime} |`).join('\n');
} else {
  fileTable = `| 错误 | ${files.error} | |`;
}

// Preserve existing history entries
const existingMemory = readFileSafe(MEMORY_PATH);
const existingHistory = parseHistoryFromMemory(existingMemory);
const currentEntry = `| ${nowBeijing} | ${todayExists ? (isLagging ? '⚠️ 落后' : '✅ 正常') : '❌ 缺失'} | 自动化巡检 |`;
const historyEntries = [...existingHistory, currentEntry].slice(-10); // keep last 10

let output = `# 对话记录巡检记忆\n\n`;
output += `## 最近一次巡检\n\n`;
output += `- **时间**: ${nowIso}（北京时间 ${nowBeijing}）\n`;
output += `- **自动化**: automation-1779197196923（每2小时）\n`;
output += `- **巡检类型**: 只读巡检，不修改对话文件\n`;
output += `- **巡检范围**: task-5 conversations 目录\n\n`;

output += `## COLLAB_STATE.json 状态\n\n`;
if (collab.error) {
  output += `- **读取错误**: ${collab.error}\n`;
} else {
  output += `- **读取路径**: ${COLLAB_PATH}\n`;
  output += `- **最新 round**: ${collabRoundSource || 'N/A'}\n`;
  output += `- **last_handoff**: ${collab.last_handoff || 'N/A'}\n`;
  output += `- **completed 计数**: ${Array.isArray(collab.completed) ? collab.completed.length : (typeof collab.completed === 'number' ? collab.completed : 'N/A')}\n`;
  if (Array.isArray(collab.pending)) {
    output += `- **pending**: ${JSON.stringify(collab.pending)}\n`;
  }
}

output += `\n## conversations/ 目录状态\n\n`;
output += `| 文件 | 大小 | 修改时间 |\n`;
output += `|------|------|----------|\n`;
output += `${fileTable}\n\n`;
output += `**文件总数**: ${Array.isArray(files) ? files.length : 'N/A'} 个\n`;
output += `**今天文件**: ${todayExists ? '✅ 存在' : '❌ 缺失'}\n`;

output += `\n## 本巡检结果\n\n`;
output += `- **今天文件**: ${todayExists ? '✅ ' + todayFile : '❌ 缺失'}\n`;
output += `- **今天文件大小**: ${todayExists && typeof todayContent === 'string' ? Buffer.byteLength(todayContent, 'utf8') + 'B' : 'N/A'}\n`;
output += `- **今天文件识别到的最新 round**: ${todayMaxRound || 'N/A'}\n`;
output += `- **今天文件最后 3 个 round**: ${last3Rounds.length > 0 ? last3Rounds.join(', ') : 'N/A'}\n`;
output += `- **COLLAB_STATE 最新 round**: ${collabRoundSource || 'N/A'}\n`;
output += `- **对话文件落后于 COLLAB_STATE**: ${isLagging ? '是 ⚠️' : '否'}\n`;

if (todayExists && isLagging) {
  output += `- **状态说明**: 今天文件存在，但识别到的最新 round 小于 COLLAB_STATE\n\n`;
  output += `### 结论\n\n`;
  output += `⚠️ 对话文件落后于 COLLAB_STATE，需主会话手动同步\n`;
} else if (todayExists && !isLagging) {
  output += `- **状态说明**: 今天文件存在，且 round 与 COLLAB_STATE 对齐或无 round 信息\n\n`;
  output += `### 结论\n\n`;
  output += `✅ 今天对话文件存在，未发现落后于 COLLAB_STATE\n`;
} else {
  output += `- **状态说明**: 今天对话文件缺失\n\n`;
  output += `### 结论\n\n`;
  output += `⚠️ 今天对话文件缺失，需主会话手动创建/同步\n`;
}

output += `\n## 历史巡检索引\n\n`;
output += `| 时间 | 状态 | 备注 |\n`;
output += `|------|------|------|\n`;
output += `${historyEntries.join('\n')}\n`;

output += `\n---\n`;
output += `*此文件由 automation-1779197196923 自动更新，仅记录巡检状态，不修改对话文件。*\n`;

fs.writeFileSync(MEMORY_PATH, output, 'utf8');
console.log(JSON.stringify({
  todayFile,
  todayExists,
  todaySize: todayExists && typeof todayContent === 'string' ? Buffer.byteLength(todayContent, 'utf8') : null,
  last3Rounds,
  collabRound: collabRoundSource,
  isLagging,
  filesCount: Array.isArray(files) ? files.length : 0,
  memoryPath: MEMORY_PATH
}, null, 2));
