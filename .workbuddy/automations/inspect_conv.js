// 对话记录巡检脚本（自动化任务 automation-1779197196923）
// 严格使用 Node.js fs.readFileSync + utf8，不调用腾讯文档，不修改对话文件

const fs = require('fs');
const path = require('path');

const CONV_DIR = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\.workbuddy\\memory\\conversations';
const COLLAB_PATH = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\COLLAB_STATE.json';
const OUT_PATH = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\.workbuddy\\automations\\automation-1779197196923\\memory.md';

function readSync(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch (e) {
    return null;
  }
}

function listFiles(dir) {
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    return entries
      .filter(e => e.isFile() && e.name.endsWith('.md'))
      .map(e => {
        const fp = path.join(dir, e.name);
        const stat = fs.statSync(fp);
        return { name: e.name, size: stat.size, mtime: stat.mtime.toISOString() };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (e) {
    return null;
  }
}

function getLastNRounds(content, n) {
  if (!content) return '';
  const rounds = content.split(/(?=^### |^---)/m).filter(Boolean);
  return rounds.slice(-n).join('\n').substring(0, 800);
}

const now = new Date();
const today = now.toISOString().split('T')[0];
const todayFile = path.join(CONV_DIR, today + '.md');
const yesterday = new Date(now);
yesterday.setDate(yesterday.getDate() - 1);
const yesterdayStr = yesterday.toISOString().split('T')[0];
const yesterdayFile = path.join(CONV_DIR, yesterdayStr + '.md');

console.log('=== 对话记录巡检 ===');
console.log('巡检时间:', now.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }));
console.log('今天日期:', today);

// 1. 检查 conversations 目录
const files = listFiles(CONV_DIR);
if (files === null) {
  console.log('❌ conversations 目录不存在');
} else {
  console.log('\n## 1. 对话文件列表');
  console.log('共 ' + files.length + ' 个文件：');
  files.forEach(f => {
    console.log('  ' + f.name + '  ' + f.size + ' B  mtime=' + f.mtime);
  });
}

// 2. 检查今天文件
const todayExists = fs.existsSync(todayFile);
console.log('\n## 2. 今天文件检查');
console.log('  ' + today + '.md: ' + (todayExists ? '✅ 存在' : '❌ 缺失'));

// 3. 读取 COLLAB_STATE.json
const collabRaw = readSync(COLLAB_PATH);
let collab = null;
let latestRound = null;
let latestRoundNum = null;
if (collabRaw) {
  try {
    collab = JSON.parse(collabRaw);
    if (collab.sync_points && collab.sync_points.length > 0) {
      const sp = collab.sync_points[collab.sync_points.length - 1];
      latestRound = sp;
      latestRoundNum = sp.round;
      console.log('\n## 3. COLLAB_STATE.json 最新 sync_point');
      console.log('  最新 round: ' + sp.round);
      console.log('  日期: ' + sp.date);
      console.log('  action: ' + sp.action);
    }
  } catch (e) {
    console.log('\n## 3. COLLAB_STATE.json 解析失败:', e.message);
  }
} else {
  console.log('\n## 3. COLLAB_STATE.json 不存在或无法读取');
}

// 4. 如果今天文件存在：读取最后3轮，对比 COLLAB_STATE
if (todayExists) {
  const content = readSync(todayFile);
  console.log('\n## 4. 今天文件内容检查（' + today + '.md）');
  console.log('最后 3 轮记录摘要:');
  const lastRounds = getLastNRounds(content, 3);
  console.log(lastRounds || '（无法解析轮次）');

  if (latestRoundNum) {
    const roundMentioned = content.includes('round: ' + latestRoundNum) || content.includes('第' + latestRoundNum + '轮');
    console.log('\n  最新 round ' + latestRoundNum + ' 是否出现在今天文件中: ' + (roundMentioned ? '✅ 是' : '⚠️ 否'));
    if (!roundMentioned) {
      console.log('  ⚠️ 对话文件可能落后于 COLLAB_STATE');
    }
  }
} else {
  console.log('\n## 4. 今天文件缺失 — 只记录提醒，不写入对话文件');
  console.log('  ⚠️ 对话文件落后于 COLLAB_STATE，需主会话手动同步');
}

// 5. 检查昨天文件
const yesterdayExists = fs.existsSync(yesterdayFile);
console.log('\n## 5. 昨天文件检查');
console.log('  ' + yesterdayStr + '.md: ' + (yesterdayExists ? '✅ 存在' : '⚠️ 缺失'));

// 6. 生成巡检报告并写入 memory.md
const timestamp = now.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });
const nextTime = new Date(now.getTime() + 2 * 3600 * 1000).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });

let report = '# 对话记录巡检报告\n\n';
report += '**巡检时间**：' + timestamp + ' GMT+8\n';
report += '**自动化任务**：automation-1779197196923（每2小时）\n';
report += '**会话**：独立 session（无法获取主会话上下文）\n\n';
report += '---\n\n';

report += '## 1. conversations 目录检查\n\n';
report += '路径：`' + CONV_DIR + '`\n\n';
if (files === null) {
  report += '❌ 目录不存在\n\n';
} else {
  report += '| 文件 | 大小 | 最后修改 | 状态 |\n';
  report += '|------|------|----------|------|\n';
  files.forEach(f => {
    report += '| ' + f.name + ' | ' + f.size + ' B | ' + f.mtime + ' | ✅ |\n';
  });
  const firstDate = files[0] ? files[0].name.replace('.md','') : '?';
  const lastDate = files[files.length - 1] ? files[files.length - 1].name.replace('.md','') : '?';
  report += '\n**总计**：' + files.length + ' 个文件，覆盖 ' + firstDate + ' ~ ' + lastDate + '\n\n';
}

report += '---\n\n';
report += '## 2. 今天文件检查（' + today + '）\n\n';
if (todayExists) {
  const content = readSync(todayFile);
  const lineCount = content ? content.split('\n').length : 0;
  report += '- 文件存在：✅ `' + today + '.md`（' + (content ? content.length : 0) + ' B，' + lineCount + ' 行）\n';
  report += '- 最后 3 轮记录已读取并对比 COLLAB_STATE\n';
} else {
  report += '- 文件存在：❌ `' + today + '.md` **缺失**\n';
  report += '- ⚠️ **对话文件落后于 COLLAB_STATE，需主会话手动同步**\n';
}

report += '\n---\n\n';
report += '## 3. COLLAB_STATE.json 最新状态\n\n';
if (latestRound) {
  report += '- **最新 sync_point round**：' + latestRound.round + '\n';
  report += '- **日期**：' + latestRound.date + '\n';
  report += '- **action**：' + latestRound.action + '\n';
  if (latestRound.tencent_docs_version) {
    report += '- **腾讯文档 version**：' + latestRound.tencent_docs_version + '\n';
  }
  report += '\n总计 sync_points：' + (collab.sync_points ? collab.sync_points.length : 0) + ' 个\n\n';
} else {
  report += '- 无法读取或解析 COLLAB_STATE.json\n\n';
}

report += '---\n\n';
report += '## 4. 对比分析\n\n';
report += '| 日期 | 对话文件 | COLLAB_STATE 最新 round | 状态 |\n';
report += '|------|-----------|------------------------|------|\n';
if (files) {
  files.forEach(f => {
    const dateStr = f.name.replace('.md', '');
    const content = readSync(path.join(CONV_DIR, f.name));
    const roundMentioned = latestRoundNum ? (content && (content.includes('round: ' + latestRoundNum) || content.includes('第' + latestRoundNum + '轮'))) : false;
    report += '| ' + dateStr + ' | ✅ 存在（' + f.size + ' B）| ' + (latestRoundNum || '?') + ' | ' + (roundMentioned ? '✅' : '⚠️ 可能落后') + ' |\n';
  });
}
report += '| **' + today + '（今天)** | ' + (todayExists ? '✅ 存在' : '❌ 缺失') + ' | ' + (latestRoundNum || '?') + ' | ' + (!todayExists ? '⚠️ 缺失' : '✅ 已检查') + ' |\n';
report += '| **' + yesterdayStr + '（昨天)** | ' + (yesterdayExists ? '✅ 存在' : '❌ 缺失') + ' | — | ' + (!yesterdayExists ? '⚠️ 缺失' : '✅') + ' |\n';

report += '\n---\n\n';
report += '## 5. 巡检结论\n\n';

const issues = [];
if (!todayExists) issues.push('⚠️ 今天文件 ' + today + '.md 缺失');
if (!yesterdayExists) issues.push('⚠️ 昨天文件 ' + yesterdayStr + '.md 缺失');

if (issues.length === 0) {
  report += '✅ 对话文件完整，今天和昨天文件均已存在。\n\n';
} else {
  report += issues.join('\n') + '\n\n';
  report += '**提醒**：对话文件由主会话手动维护，自动化只做巡检提醒，不执行写入。\n\n';
  report += '⚠️ **对话文件落后于 COLLAB_STATE，需主会话手动同步**\n\n';
}

report += '---\n\n';
report += '*本报告由 automation-1779197196923 自动生成，每2小时执行。*\n';
report += '*下次巡检约：' + nextTime + '*\n';

// 写入 memory.md
fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
fs.writeFileSync(OUT_PATH, report, 'utf8');
console.log('\n✅ 巡检报告已写入:', OUT_PATH);
console.log('\n## 巡检报告内容：\n');
console.log(report);
