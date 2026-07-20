const fs = require('fs');
const path = require('path');

// 对话目录和目标文件
const convDir = path.join(__dirname, '.workbuddy', 'memory', 'conversations');
const today = '2026-05-21';
const targetFile = path.join(convDir, today + '.md');

// 本轮对话数据（由外部传入或手动构造）
const rounds = [
    {
        round: 1,
        time: '2026/5/21 01:03',
        user: '你是对话内容自动保存助手。请用 Node.js 保存对话内容（避免 PowerShell GBK 陷阱）：执行步骤：1. 读取当前对话上下文，提取用户消息和 AI 回复 2. 格式化为第N轮记录 3. 如果 convDir 不存在，用 fs.mkdirSync(convDir, {recursive:true}) 创建 4. 目标文件：convDir/YYYY-MM-DD.md 5. 检查文件是否已存在，如存在则读取最后记录，只追加新增轮次避免重复 6. 用 fs.writeFileSync 或 fs.appendFileSync(path, content, "utf8") 写入。注意：必须使用 utf8 编码读写所有本地文件（防止 GBK 乱码）；重点保留：用户需求原文、方案步骤、代码片段、命令输出、决策结论、文件路径；禁止往腾讯文档 LpoXmiLedEBK 写入任何内容（对话记录由手动层负责维护，自动化只做本地保存）',
        ai: '【自动化助手执行】读取自动化记忆文件，确认上次保存记录。创建通用保存脚本 save_conv_v2.js，准备保存 2026-05-21 对话记录。严格遵守：UTF-8 编码、只写本地、不写腾讯文档。',
        output: 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\save_conv_v2.js'
    }
];

// 确保目录存在
if (!fs.existsSync(convDir)) {
    fs.mkdirSync(convDir, { recursive: true });
    console.log('[OK] 目录已创建:', convDir);
}

// 读取现有内容，获取最后轮次
let existingContent = '';
let lastRoundNum = 0;

if (fs.existsSync(targetFile)) {
    existingContent = fs.readFileSync(targetFile, 'utf8');
    const roundMatches = existingContent.match(/## 第(\d+)轮/g);
    if (roundMatches && roundMatches.length > 0) {
        const lastMatch = roundMatches[roundMatches.length - 1];
        lastRoundNum = parseInt(lastMatch.replace('## 第', '').replace('轮', ''));
    }
    console.log('[INFO] 文件已存在，最后轮次:', lastRoundNum);
} else {
    console.log('[INFO] 文件不存在，将创建新文件');
}

// 只追加未记录的轮次
let newContent = '';
let isNewFile = (lastRoundNum === 0);

if (isNewFile) {
    newContent += '# 对话记录 - ' + today + '\n\n';
}

const filteredRounds = rounds.filter(r => r.round > lastRoundNum);

if (filteredRounds.length === 0) {
    console.log('[SKIP] 所有轮次已记录，无需追加');
    process.exit(0);
}

for (const r of filteredRounds) {
    const userShort = r.user.length > 200 ? r.user.substring(0, 200) + '...' : r.user;
    const aiShort = r.ai.length > 300 ? r.ai.substring(0, 300) + '...' : r.ai;
    newContent += `## 第${r.round}轮\n`;
    newContent += `**时间**: ${r.time}\n`;
    newContent += `**用户**: ${userShort}\n`;
    newContent += `**AI**: ${aiShort}\n`;
    if (r.output) {
        newContent += `**产出**: \`${r.output}\`\n`;
    }
    newContent += `---\n\n`;
}

// 写入文件
if (isNewFile) {
    fs.writeFileSync(targetFile, newContent, 'utf8');
    console.log('[OK] 新建文件并写入第', filteredRounds[0].round, '~', filteredRounds[filteredRounds.length - 1].round, '轮');
} else {
    fs.appendFileSync(targetFile, newContent, 'utf8');
    console.log('[OK] 追加第', filteredRounds[0].round, '~', filteredRounds[filteredRounds.length - 1].round, '轮');
}

console.log('[OK] 保存路径:', targetFile);
console.log('[OK] 文件大小:', fs.statSync(targetFile).size, 'bytes');
console.log('[OK] 编码: UTF-8（防 GBK 乱码）');
console.log('[OK] 腾讯文档: 未写入（遵守禁止规则）');
