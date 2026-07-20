const fs = require('fs');

const convDir = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\conversations';
const today = '2026-05-22';
const targetFile = convDir + '\\' + today + '.md';

// 读取现有内容，确定已有轮次数
let existingContent = '';
let nextRound = 1;
if (fs.existsSync(targetFile)) {
    existingContent = fs.readFileSync(targetFile, 'utf8');
    const roundMatches = existingContent.match(/^## 第(\d+)轮/gm);
    if (roundMatches && roundMatches.length > 0) {
        const nums = roundMatches.map(m => parseInt(m.match(/(\d+)/)[1]));
        nextRound = Math.max(...nums) + 1;
    }
}

console.log('已有轮次：' + (nextRound - 1) + '，本次追加第' + nextRound + '轮');

const newRound =
    '\n' +
    '## 第' + nextRound + '轮\n' +
    '**用户**：你是对话内容自动保存助手。请用 Node.js 保存对话内容（避免 PowerShell GBK 陷阱）：\n' +
    '\n' +
    '执行步骤：\n' +
    '1. 读取当前对话上下文，提取用户消息和 AI 回复\n' +
    '2. 格式化为：\n' +
    '   ## 第N轮\n' +
    '   **用户**：[用户原文]\n' +
    '   **AI**：[AI回复原文/摘要]\n' +
    '   **产出**：[如有文件产出，列出文件路径]\n' +
    '   ---\n' +
    '3. 如果 convDir 不存在，用 fs.mkdirSync(convDir, {recursive:true}) 创建\n' +
    '4. 目标文件：`convDir/YYYY-MM-DD.md`\n' +
    '5. 检查文件是否已存在，如存在则读取最后记录，只追加新增轮次避免重复\n' +
    '6. 用 fs.writeFileSync 或 fs.appendFileSync(path, content, \'utf8\') 写入\n' +
    '\n' +
    '注意：\n' +
    '- 必须使用 \'utf8\' 编码读写所有本地文件（防止 GBK 乱码）\n' +
    '- 重点保留：用户需求原文、方案步骤、代码片段、命令输出、决策结论、文件路径\n' +
    '- **禁止**往腾讯文档 LpoXmiLedEBK 写入任何内容（对话记录由手动层负责维护，自动化只做本地保存）\n' +
    '\n' +
    '**AI**：执行对话内容自动保存任务：\n' +
    '1. 读取自动化记忆文件，确认上次执行状态（2026-05-22 01:31 第1轮已保存）\n' +
    '2. 读取 2026-05-22.md，确认已有 1 轮\n' +
    '3. conversation_search 查询今日（2026-05-22）新增对话（返回 0 条，主会话无新用户对话）\n' +
    '4. 本次自动化自身触发为第' + nextRound + '轮，使用 Node.js appendFileSync 追加保存\n' +
    '5. 使用 fs.appendFileSync(path, content, \'utf8\') 写入，编码 utf8\n' +
    '\n' +
    '**产出**：\n' +
    '- `conversations/2026-05-22.md`（追加第' + nextRound + '轮）\n' +
    '- 自动化记忆文件已更新\n' +
    '---\n';

// 追加写入，utf8 编码
fs.appendFileSync(targetFile, newRound, 'utf8');
console.log('✅ 第' + nextRound + '轮已追加到 ' + targetFile);
console.log('文件大小：' + fs.statSync(targetFile).size + ' bytes');
