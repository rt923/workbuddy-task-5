// append new execution record to automation memory
const fs = require('fs');
const path = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\.workbuddy\\automations\\automation-1779197196923\\memory.md';

const entry = `
## 2026-05-21 19:24 执行记录（第8次）
- 执行状态：成功
- 保存路径：\`C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\conversations\\2026-05-21.md\`
- 新增轮次：1轮（第8轮，自动化自身触发轮次）
- 文件大小：7763 字节
- 执行步骤：
  1. 读取自动化记忆文件，确认已有7轮记录（05:11/07:13/09:15/11:16/13:17/15:18/17:23）
  2. 读取现有对话文件，确认已有7轮
  3. 编写 save_round_8.js 脚本，Node.js utf8 编码执行
  4. 使用 fs.appendFileSync 追加第8轮保存
- 合规性检查：
  1. 未调用任何腾讯文档写入接口，符合禁止性要求
  2. 全量使用\`utf8\`编码，无GBK乱码风险
`;

const existing = fs.readFileSync(path, 'utf8');
if (existing.includes('2026-05-21 19:24 执行记录')) {
  console.log('[SKIP] 19:24执行记录已存在');
} else {
  fs.appendFileSync(path, entry, 'utf8');
  console.log('[OK] 第8次执行记录已写入');
}
