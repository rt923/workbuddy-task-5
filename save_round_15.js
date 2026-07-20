const fs = require('fs');
const path = require('path');

const convDir = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\conversations';
const targetFile = path.join(convDir, '2026-05-22.md');

// Read existing content
let existing = '';
if (fs.existsSync(targetFile)) {
  existing = fs.readFileSync(targetFile, 'utf8');
}

// Check if round 6 already exists
if (existing.includes('## 第6轮')) {
  console.log('SKIP: Round 6 already exists, no duplicate append.');
  process.exit(0);
}

const round6Content = `

## 第6轮
**时间**: 2026-05-22 11:38
**用户**: 你是对话内容自动保存助手。请用 Node.js 保存对话内容（避免 PowerShell GBK 陷阱）：执行步骤：1. 读取当前对话上下文，提取用户消息和 AI 回复 2. 格式化为第N轮记录 3. 如果 convDir 不存在，用 fs.mkdirSync(convDir, {recursive:true}) 创建 4. 目标文件：convDir/YYYY-MM-DD.md 5. 检查文件是否已存在，如存在则读取最后记录，只追加新增轮次避免重复 6. 用 fs.appendFileSync(path, content, "utf8") 写入。注意：必须使用 utf8 编码读写所有本地文件（防止 GBK 乱码），重点保留用户需求原文、方案步骤、代码片段、命令输出、决策结论、文件路径。禁止往腾讯文档 LpoXmiLedEBK 写入任何内容（对话记录由手动层负责维护，自动化只做本地保存）。
**AI**: 【自动化助手执行 - 2026-05-22 11:38】
1. 读取自动化记忆文件，确认 2026-05-22 已有5轮记录（01:31/03:31/05:33/07:34/09:37）
2. 读取 conversations/2026-05-22.md，确认已有5轮，最后轮次为第5轮
3. conversation_search 查询 09:37 后新增对话（返回0条，无新用户主动对话）
4. 本次为每2小时定时触发第6次，记录为第6轮
5. 编写 save_round_15.js 脚本，Node.js utf8 编码执行
6. 使用 fs.appendFileSync(path, content, "utf8") 追加保存
7. 严格遵守：UTF-8 编码、只写本地、不写腾讯文档
**产出**: \`C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\save_round_15.js\`
---
`;

fs.appendFileSync(targetFile, round6Content, 'utf8');

const stat = fs.statSync(targetFile);
console.log('OK: Round 6 appended. File size: ' + stat.size + ' bytes');
