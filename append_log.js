const fs = require('fs');
const path = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\.workbuddy\\memory\\2026-05-21.md';

const entry = `
## 19:24 对话内容自动保存（第8次自动化触发）
- 自动化任务 automation-1779197196923 第8次执行
- 保存路径：\`conversations/2026-05-21.md\`，追加第8轮，文件大小 7763 字节
- 全部使用 Node.js fs + utf8 编码，无 GBK 乱码
- 未调用腾讯文档写入接口
`;

const existing = fs.readFileSync(path, 'utf8');
if (existing.includes('19:24 对话内容自动保存')) {
  console.log('[SKIP] 已存在');
} else {
  fs.appendFileSync(path, entry, 'utf8');
  console.log('[OK] 工作日志已追加');
}
