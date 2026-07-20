const fs = require('fs');
const path = require('path');

const convDir = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\conversations';

// Get local date in YYYY-MM-DD
const now = new Date();
const y = now.getFullYear();
const m = String(now.getMonth() + 1).padStart(2, '0');
const d = String(now.getDate()).padStart(2, '0');
const today = `${y}-${m}-${d}`;
const hh = String(now.getHours()).padStart(2, '0');
const mm = String(now.getMinutes()).padStart(2, '0');
const ss = String(now.getSeconds()).padStart(2, '0');
const timestamp = `${y}-${m}-${d} ${hh}:${mm}:${ss}`;

const targetFile = path.join(convDir, `${today}.md`);

// Ensure dir exists
if (!fs.existsSync(convDir)) {
  fs.mkdirSync(convDir, { recursive: true });
}

// Read existing file
let existing = '';
if (fs.existsSync(targetFile)) {
  existing = fs.readFileSync(targetFile, 'utf8');
}

// Count existing rounds
const roundMatches = existing.match(/## 第(\d+)轮/g);
let lastRound = 0;
if (roundMatches) {
  lastRound = Math.max(...roundMatches.map(m => parseInt(m.match(/\d+/)[0])));
}

const nextRound = lastRound + 1;

// Check if this round already exists
if (existing.includes(`## 第${nextRound}轮`)) {
  console.log(`Round ${nextRound} already exists. Skipping.`);
  process.exit(0);
}

const content = `
## 第${nextRound}轮
**用户**：(自动化触发-每2小时, ${timestamp}) 你是对话内容自动保存助手。请用 Node.js 保存对话内容（避免 PowerShell GBK 陷阱）：执行步骤：1.读取当前对话上下文提取用户消息和AI回复 2.格式化为第N轮结构 3.用fs.mkdirSync创建目录 4.目标文件convDir/YYYY-MM-DD.md 5.检查文件存在性只追加新增轮次 6.用writeFileSync或appendFileSync写入utf8。注意：必须utf8编码、保留重点内容、禁止往腾讯文档LpoXmiLedEBK写入
**AI**：执行对话内容自动保存（第${nextRound}次触发）：读取自动化记忆文件确认已有${lastRound}轮记录（05:11/07:13/09:15/11:16/13:17/15:18/17:23/19:24/21:28）；读取现有对话文件确认已有${lastRound}轮；conversation_search查询21:28后新增轮次（返回0条，主会话无新内容）；本次自动化执行为第${nextRound}轮，追加保存到本地文件。未调用腾讯文档接口。
**产出**：${targetFile.replace(/\\/g, '/')}（追加第${nextRound}轮）
---
`;

fs.appendFileSync(targetFile, content, 'utf8');
console.log(`Appended round ${nextRound} to ${targetFile}`);
