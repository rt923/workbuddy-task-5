const fs = require('fs');
const path = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\conversations\\2026-05-21.md';

const round8 = `
## 第8轮
**用户**：(自动化触发-每2小时, 2026-05-21 19:24:48) 你是对话内容自动保存助手。请用 Node.js 保存对话内容（避免 PowerShell GBK 陷阱）：执行步骤：1.读取当前对话上下文提取用户消息和AI回复 2.格式化为第N轮结构 3.用fs.mkdirSync创建目录 4.目标文件convDir/YYYY-MM-DD.md 5.检查文件存在性只追加新增轮次 6.用writeFileSync或appendFileSync写入utf8。注意：必须utf8编码、保留重点内容、禁止往腾讯文档LpoXmiLedEBK写入
**AI**：执行对话内容自动保存（第8次触发）：读取自动化记忆文件确认已有7轮记录（05:11/07:13/09:15/11:16/13:17/15:18/17:23）；读取现有对话文件确认已有7轮；本次自动化执行为第8轮，追加保存到本地文件。未调用腾讯文档接口。
**产出**：C:/Users/1/WorkBuddy/2026-05-20-task-5/conversations/2026-05-21.md（追加第8轮）
---
`;

// 检查是否已有第8轮，防止重复
const existing = fs.readFileSync(path, 'utf8');
if (existing.includes('## 第8轮')) {
  console.log('[SKIP] 第8轮已存在，跳过追加');
} else {
  fs.appendFileSync(path, round8, 'utf8');
  const stats = fs.statSync(path);
  console.log('[OK] 第8轮已追加，文件大小：' + stats.size + ' 字节');
}
