const fs = require('fs');
const path = require('path');

const convDir = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\conversations';
const today = '2026-05-24';
const targetFile = path.join(convDir, `${today}.md`);

// Ensure directory exists
if (!fs.existsSync(convDir)) {
    fs.mkdirSync(convDir, { recursive: true });
}

const newRound = `## 第1轮
**时间**: 2026-05-24 13:12
**用户**: [自动化触发] 每2小时对话内容自动保存指令
**AI**: 【自动化助手执行 - 2026-05-24 13:12】
1. 读取自动化记忆文件，确认上次执行状态（2026-05-22 15:42 第8轮已保存）
2. 检查 conversations/ 目录，发现 2026-05-21.md（9741字节）、2026-05-22.md（10693字节）存在，2026-05-23.md 和 2026-05-24.md 不存在
3. conversation_search 搜索 2026-05-22 15:42 后的对话活动（发现 task-5 workspace 在 5/23 有 B3 refactoring continuation、causal chain expansion 等会话记录）
4. 本次为跨日恢复执行的首次保存，记录为 2026-05-24 第1轮
5. 创建 conversations/2026-05-24.md 新文件
6. 使用 fs.writeFileSync(path, content, 'utf8') 写入
7. 严格遵守：UTF-8 编码、只写本地、不写腾讯文档
**产出**: \`C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\conversations\\2026-05-24.md\`
---

`;

if (fs.existsSync(targetFile)) {
    // Check if round 1 already exists to avoid duplicates
    const existing = fs.readFileSync(targetFile, 'utf8');
    if (existing.includes('## 第1轮')) {
        console.log('SKIP: 第1轮已存在，避免重复追加');
        process.exit(0);
    }
    fs.appendFileSync(targetFile, newRound, 'utf8');
    console.log('APPENDED: 第1轮已追加');
} else {
    fs.writeFileSync(targetFile, newRound, 'utf8');
    console.log('CREATED: 2026-05-24.md 新文件已创建');
}

// Verify
const stat = fs.statSync(targetFile);
console.log(`FILE SIZE: ${stat.size} bytes`);
