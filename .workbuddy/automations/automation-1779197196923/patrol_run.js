const fs = require('fs');
const path = require('path');

const convDir = 'C:/Users/1/WorkBuddy/2026-05-20-task-5/.workbuddy/memory/conversations';
const collabPath = 'C:/Users/1/WorkBuddy/2026-05-20-task-5/COLLAB_STATE.json';
const outputPath = 'C:/Users/1/WorkBuddy/2026-05-20-task-5/.workbuddy/automations/automation-1779197196923/memory.md';

const today = new Date().toISOString().slice(0, 10);
const now = new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }) + ' GMT+8';

function readUtf8(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch (e) {
    return null;
  }
}

function fileSize(bytes) {
  if (bytes < 1024) return bytes + ' bytes';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

let lines = [];
lines.push('# 对话记录巡检报告（只读模式）');
lines.push('');
lines.push('## 巡检时间');
lines.push(now);
lines.push('');
lines.push('## 对话文件目录');
lines.push('`' + convDir.replace(/\\/g, '/') + '`');
lines.push('');

let files = [];
let latestFile = null;
let maxMtime = 0;
let todayFile = null;

try {
  const entries = fs.readdirSync(convDir);
  for (const name of entries) {
    const filePath = path.join(convDir, name);
    const stat = fs.statSync(filePath);
    if (stat.isFile() && name.endsWith('.md')) {
      files.push({ name, size: stat.size, mtime: stat.mtime, mtimeStr: stat.mtime.toISOString(), path: filePath });
      if (stat.mtimeMs > maxMtime) {
        maxMtime = stat.mtimeMs;
        latestFile = { name, size: stat.size, mtime: stat.mtime, path: filePath };
      }
      if (name === today + '.md') {
        todayFile = { name, size: stat.size, mtime: stat.mtime, path: filePath };
      }
    }
  }
} catch (e) {
  lines.push(`⚠️ 读取目录失败: ${e.message}`);
}

files.sort((a, b) => a.name.localeCompare(b.name));

lines.push('### 文件列表（共 ' + files.length + ' 个）');
lines.push('');
lines.push('| 文件名 | 大小 | 最后修改 |');
lines.push('|--------|------|----------|');
for (const f of files) {
  lines.push(`| ${f.name} | ${fileSize(f.size)} | ${f.mtimeStr} |`);
}
lines.push('');

lines.push('### 今日文件（' + today + '.md）');
if (todayFile) {
  lines.push(`- 状态：存在（${fileSize(todayFile.size)}，${todayFile.mtime.toISOString()}）`);
} else {
  lines.push('- 状态：不存在');
}
lines.push('');

let latestRound = null;
if (todayFile) {
  const content = readUtf8(todayFile.path);
  if (content) {
    const roundMatches = content.match(/第\s*(\d+)\s*轮/g) || [];
    const rounds = roundMatches.map(m => parseInt(m.replace(/\D/g, ''), 10)).filter(n => !isNaN(n));
    if (rounds.length > 0) {
      latestRound = Math.max(...rounds);
    }
  }
} else if (latestFile) {
  const content = readUtf8(latestFile.path);
  if (content) {
    const roundMatches = content.match(/第\s*(\d+)\s*轮/g) || [];
    const rounds = roundMatches.map(m => parseInt(m.replace(/\D/g, ''), 10)).filter(n => !isNaN(n));
    if (rounds.length > 0) {
      latestRound = Math.max(...rounds);
    }
  }
}

lines.push('### 对话文件最新轮次');
if (latestRound !== null) {
  lines.push(`- 最新轮次：第 ${latestRound} 轮`);
} else {
  lines.push('- 最新轮次：未检测到');
}
lines.push('');

lines.push('## COLLAB_STATE.json 状态');
lines.push('');

let collab = null;
let collabLatestRound = null;
let collabRoundFound = false;

try {
  const content = readUtf8(collabPath);
  if (content) {
    collab = JSON.parse(content);
    lines.push(`- 路径：${collabPath.replace(/\\/g, '/')}`);
    if (collab.last_handoff) lines.push(`- last_handoff：${collab.last_handoff}`);
    if (collab.updated) lines.push(`- updated：${collab.updated}`);
    if (collab.version) lines.push(`- version：${collab.version}`);
    if (Array.isArray(collab.handoff_history)) {
      const rounds = collab.handoff_history.map(h => h && h.round).filter(r => typeof r === 'number' && !isNaN(r));
      if (rounds.length > 0) {
        collabLatestRound = Math.max(...rounds);
        collabRoundFound = true;
      }
    }
    if (typeof collab.round === 'number') {
      collabLatestRound = collab.round;
      collabRoundFound = true;
    }
    if (collabRoundFound) {
      lines.push(`- 最新 round：${collabLatestRound}`);
    } else {
      lines.push('- round 字段：不存在或无法解析');
    }
  } else {
    lines.push(`- 状态：无法读取（${collabPath}）`);
  }
} catch (e) {
  lines.push(`- 读取/解析失败: ${e.message}`);
}

lines.push('');
lines.push('## 对比结论');
lines.push('');

let status = '正常';
let warnings = [];

if (!todayFile) {
  warnings.push('⚠️ 今日对话文件缺失（' + today + '.md），需主会话手动同步');
  status = '需关注';
}

if (collabRoundFound && latestRound !== null && collabLatestRound > latestRound) {
  warnings.push(`⚠️ 对话文件落后于 COLLAB_STATE，需主会话手动同步（COLLAB_STATE round=${collabLatestRound}，对话文件最新 round=${latestRound}）`);
  status = '需关注';
} else if (collabRoundFound && latestRound !== null && collabLatestRound <= latestRound) {
  warnings.push(`✅ 对话文件轮次与 COLLAB_STATE 一致或领先（COLLAB_STATE round=${collabLatestRound}，对话文件最新 round=${latestRound}）`);
}

if (warnings.length === 0) {
  lines.push('- 未发现异常');
} else {
  for (const w of warnings) {
    lines.push('- ' + w);
  }
}

lines.push('');
lines.push('## 状态');
lines.push(status);
lines.push('');
lines.push('---');
lines.push('*本次巡检未写入任何对话文件，仅读取。*');
lines.push('');

fs.writeFileSync(outputPath, lines.join('\n'), 'utf8');
console.log('Patrol report written to: ' + outputPath);
console.log('Status: ' + status);
if (warnings.length > 0) {
  console.log('Warnings:');
  for (const w of warnings) {
    console.log('  ' + w);
  }
}
