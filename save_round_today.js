const fs = require('fs');
const path = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\conversations\\2026-05-22.md';

const content = `## 第1轮
**用户**：[自动化触发 - 2026-05-22 01:31]
本次为对话内容自动保存助手定时执行（每2小时），非用户主动发起对话。

**AI**：执行对话内容自动保存任务：
1. 读取自动化记忆文件，确认上次执行状态（2026-05-21 23:29第10轮已保存）
2. 检查conversations目录，确认2026-05-21.md存在（9741字节，10轮记录），2026-05-22.md不存在
3. conversation_search查询2026-05-21至2026-05-22新增对话（返回0条，无新用户对话）
4. 创建2026-05-22.md新文件，记录本次自动化触发为第1轮
5. 使用 fs.writeFileSync(path, content, 'utf8') 写入，编码utf8

**产出**：
- \`conversations/2026-05-22.md\`（新建）
- 自动化记忆文件已更新
---

`;

fs.writeFileSync(path, content, 'utf8');
console.log('OK: ' + path);
const stat = fs.statSync(path);
console.log('Size: ' + stat.size + ' bytes');
