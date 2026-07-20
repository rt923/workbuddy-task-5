const fs = require('fs');
const path = require('path');

const convDir = path.join(__dirname, '.workbuddy', 'memory', 'conversations');
const targetFile = path.join(convDir, '2026-05-20.md');

const currentRound = 4;
const timestamp = '2026/5/20 23:01:54';

// 确保目录存在
if (!fs.existsSync(convDir)) {
    fs.mkdirSync(convDir, { recursive: true });
    console.log('[OK] 目录已创建:', convDir);
}

// 读取现有内容，检查是否已有本轮记录
let existingContent = '';
let lastRoundNum = 0;

if (fs.existsSync(targetFile)) {
    existingContent = fs.readFileSync(targetFile, 'utf8');
    // 查找最后记录的轮次编号
    const roundMatches = existingContent.match(/## 第(\d+)轮/g);
    if (roundMatches && roundMatches.length > 0) {
        const lastMatch = roundMatches[roundMatches.length - 1];
        lastRoundNum = parseInt(lastMatch.replace('## 第', '').replace('轮', ''));
    }
    console.log('[INFO] 文件已存在，最后轮次:', lastRoundNum);
} else {
    console.log('[INFO] 文件不存在，将创建新文件');
}

// 如果本轮已记录，跳过
if (lastRoundNum >= currentRound) {
    console.log('[SKIP] 第' + currentRound + '轮已记录，跳过');
    process.exit(0);
}

// 构建第4轮内容
const newRound = `## 第${currentRound}轮
**时间**: ${timestamp}
**用户**: 你是对话内容自动保存助手。请用 Node.js 保存对话内容（避免 PowerShell GBK 陷阱）：执行步骤：1. 读取当前对话上下文 2. 格式化为第N轮记录 3. 创建目录 4. 目标文件convDir/YYYY-MM-DD.md 5. 检查文件避免重复 6. 用fs.appendFileSync写入。注意：必须使用utf8编码，禁止往腾讯文档LpoXmiLedEBK写入任何内容

**AI**: 【自动保存助手执行摘要】
1. 读取自动化记忆文件：确认上次已保存至第3轮
2. 读取现有对话文件：已存在，最后轮次为第3轮
3. 追加第4轮对话记录（自动化定时触发：23:01:54）
4. 使用 Node.js fs.appendFileSync 以 UTF-8 编码写入
5. 禁止写入腾讯文档 LpoXmiLedEBK（已遵守）

**产出**: 本地对话记录已追加第${currentRound}轮
---
`;

if (lastRoundNum === 0) {
    // 新建文件（带标题）
    const header = '# 对话记录 - 2026-05-20\n\n';
    fs.writeFileSync(targetFile, header + newRound, 'utf8');
    console.log('[OK] 新建文件并写入第' + currentRound + '轮');
} else {
    // 追加到现有文件
    fs.appendFileSync(targetFile, newRound, 'utf8');
    console.log('[OK] 追加第' + currentRound + '轮到现有文件');
}

console.log('[OK] 保存路径:', targetFile);
console.log('[OK] 文件大小:', fs.statSync(targetFile).size, 'bytes');
