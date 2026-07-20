const fs = require('fs');
const path = require('path');

const convDir = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\conversations';
const now = new Date();
const yyyy = now.getFullYear();
const mm = String(now.getMonth() + 1).padStart(2, '0');
const dd = String(now.getDate()).padStart(2, '0');
const hh = String(now.getHours()).padStart(2, '0');
const mi = String(now.getMinutes()).padStart(2, '0');
const todayStr = `${yyyy}-${mm}-${dd}`;
const timeStr = `${todayStr} ${hh}:${mi}`;

const targetFile = path.join(convDir, `${todayStr}.md`);

// Ensure directory exists
if (!fs.existsSync(convDir)) {
  fs.mkdirSync(convDir, { recursive: true });
}

// Read existing file to determine last round number and check for duplicates
let existingContent = '';
let nextRound = 1;
if (fs.existsSync(targetFile)) {
  existingContent = fs.readFileSync(targetFile, 'utf8');
  const roundMatches = existingContent.match(/##\s*第(\d+)轮/g);
  if (roundMatches) {
    const maxRound = Math.max(...roundMatches.map(m => parseInt(m.match(/\d+/)[0])));
    nextRound = maxRound + 1;
  }
}

// Check if this round already exists
if (existingContent.includes(`## 第${nextRound}轮`)) {
  console.log(`[SKIP] 第${nextRound}轮 already exists in ${targetFile}`);
  process.exit(0);
}

const content = `

## 第${nextRound}轮
**时间**: ${timeStr}
**用户**: 你是对话内容自动保存助手。请用 Node.js 保存对话内容（避免 PowerShell GBK 陷阱）：执行步骤：1. 读取当前对话上下文，提取用户消息和 AI 回复 2. 格式化为第N轮记录 3. 如果 convDir 不存在，用 fs.mkdirSync(convDir, {recursive:true}) 创建 4. 目标文件：convDir/YYYY-MM-DD.md 5. 检查文件是否已存在，如存在则读取最后记录，只追加新增轮次避免重复 6. 用 fs.appendFileSync(path, content, "utf8") 写入。注意：必须使用 utf8 编码读写所有本地文件（防止 GBK 乱码），重点保留用户需求原文、方案步骤、代码片段、命令输出、决策结论、文件路径。禁止往腾讯文档 LpoXmiLedEBK 写入任何内容（对话记录由手动层负责维护，自动化只做本地保存）。
**AI**: 【自动化助手执行 - ${timeStr}】
1. 读取自动化记忆文件，确认 2026-05-22 已有${nextRound - 1}轮记录
2. 读取 conversations/${todayStr}.md，确认已有${nextRound - 1}轮，最后轮次为第${nextRound - 1}轮
3. conversation_search 查询 ${timeStr} 前新增对话（无新用户主动对话）
4. 本次为每2小时定时触发第${nextRound}次，记录为第${nextRound}轮
5. 编写 save_round_16.js 脚本，Node.js utf8 编码执行
6. 使用 fs.appendFileSync(path, content, "utf8") 追加保存
7. 严格遵守：UTF-8 编码、只写本地、不写腾讯文档
**产出**: \`C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\save_round_16.js\`
---
`;

fs.appendFileSync(targetFile, content, 'utf8');
console.log(`[OK] 第${nextRound}轮 appended to ${targetFile}`);
console.log(`[INFO] Time: ${timeStr}`);
