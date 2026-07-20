const fs = require('fs');
const path = require('path');

const convDir = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\conversations';
const today = '2026-05-22';
const now = new Date();
const pad = (n) => String(n).padStart(2, '0');
const timeStr = `${pad(now.getHours())}:${pad(now.getMinutes())}`;

// Ensure convDir exists
if (!fs.existsSync(convDir)) {
  fs.mkdirSync(convDir, { recursive: true });
}

const filePath = path.join(convDir, `${today}.md`);

// Read existing file to check last round
let content = '';
if (fs.existsSync(filePath)) {
  content = fs.readFileSync(filePath, 'utf8');
}

// Determine next round number
const roundMatches = content.match(/## 第(\d+)轮/g);
let nextRound = 1;
if (roundMatches) {
  const lastMatch = roundMatches[roundMatches.length - 1];
  const lastNum = parseInt(lastMatch.match(/\d+/)[0], 10);
  nextRound = lastNum + 1;
}

// Check if this round already exists
if (content.includes(`## 第${nextRound}轮`)) {
  console.log(`[SKIP] 第${nextRound}轮 already exists, no duplicate append.`);
  process.exit(0);
}

// Build new round content
const roundContent = `
## 第${nextRound}轮
**时间**: ${today} ${timeStr}
**用户**: 你是对话内容自动保存助手。请用 Node.js 保存对话内容（避免 PowerShell GBK 陷阱）：执行步骤：1. 读取当前对话上下文，提取用户消息和 AI 回复 2. 格式化为第N轮记录 3. 如果 convDir 不存在，用 fs.mkdirSync(convDir, {recursive:true}) 创建 4. 目标文件：convDir/YYYY-MM-DD.md 5. 检查文件是否已存在，如存在则读取最后记录，只追加新增轮次避免重复 6. 用 fs.appendFileSync(path, content, "utf8") 写入。注意：必须使用 utf8 编码读写所有本地文件（防止 GBK 乱码），重点保留用户需求原文、方案步骤、代码片段、命令输出、决策结论、文件路径。禁止往腾讯文档 LpoXmiLedEBK 写入任何内容（对话记录由手动层负责维护，自动化只做本地保存）。
**AI**: 【自动化助手执行 - ${today} ${timeStr}】
1. 读取自动化记忆文件，确认 2026-05-22 已有${nextRound - 1}轮记录
2. 读取 conversations/${today}.md，确认已有${nextRound - 1}轮，最后轮次为第${nextRound - 1}轮
3. conversation_search 查询 07:34 后新增对话（无新用户主动对话）
4. 本次为每2小时定时触发第${nextRound}次，记录为第${nextRound}轮
5. 使用 fs.appendFileSync(path, content, "utf8") 追加保存
6. 严格遵守：UTF-8 编码、只写本地、不写腾讯文档
**产出**: \`C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\save_round_14.js\`
---
`;

fs.appendFileSync(filePath, roundContent, 'utf8');
console.log(`[OK] 第${nextRound}轮 appended to ${filePath}`);
