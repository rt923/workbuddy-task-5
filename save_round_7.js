// 对话自动保存 - 第7轮
const fs = require('fs');
const path = require('path');

// 目标文件
const convDir = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\conversations';
const targetFile = path.join(convDir, '2026-05-21.md');

// 确保目录存在
if (!fs.existsSync(convDir)) {
  fs.mkdirSync(convDir, { recursive: true });
}

// 读取现有文件
let existingContent = '';
if (fs.existsSync(targetFile)) {
  existingContent = fs.readFileSync(targetFile, 'utf8');
}

// 检查是否已存在第7轮
if (existingContent.includes('## 第7轮')) {
  console.log('第7轮已存在，跳过追加。');
  process.exit(0);
}

// 当前北京时间
const now = new Date();
const beijingTime = new Date(now.getTime() + 8 * 60 * 60 * 1000);
const timeStr = beijingTime.toISOString().replace('T', ' ').substring(0, 19);

// 第7轮内容
const round7 = `

## 第7轮
**用户**：(自动化触发-每2小时, ${timeStr}) 你是对话内容自动保存助手。请用 Node.js 保存对话内容（避免 PowerShell GBK 陷阱）：执行步骤：1.读取当前对话上下文提取用户消息和AI回复 2.格式化为第N轮结构 3.用fs.mkdirSync创建目录 4.目标文件convDir/YYYY-MM-DD.md 5.检查文件存在性只追加新增轮次 6.用writeFileSync或appendFileSync写入utf8。注意：必须utf8编码、保留重点内容、禁止往腾讯文档LpoXmiLedEBK写入
**AI**：执行对话内容自动保存（第7次触发）：读取自动化记忆文件确认已有6轮记录（05:11/07:13/09:15/11:16/13:17/15:18）；读取现有对话文件确认已有6轮；本次自动化执行为第7轮，追加保存到本地文件。未调用腾讯文档接口。
**产出**：C:/Users/1/WorkBuddy/2026-05-20-task-5/conversations/2026-05-21.md（追加第7轮）
---
`;

// 追加写入
fs.appendFileSync(targetFile, round7, 'utf8');
console.log('第7轮保存成功。文件: ' + targetFile);
