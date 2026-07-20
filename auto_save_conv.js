const fs = require('fs');
const path = require('path');

// 配置
const convDir = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\conversations';
const targetFile = path.join(convDir, '2026-05-21.md');

// 确保目录存在
if (!fs.existsSync(convDir)) {
    fs.mkdirSync(convDir, { recursive: true });
    console.log(`创建目录: ${convDir}`);
}

// 读取现有文件，检查已有轮次
let existingRounds = 0;
if (fs.existsSync(targetFile)) {
    const content = fs.readFileSync(targetFile, 'utf8');
    const matches = content.match(/## 第(\d+)轮/g);
    if (matches) {
        existingRounds = matches.length;
    }
    console.log(`现有文件已有 ${existingRounds} 轮`);
}

// 本次为第4轮（自动化触发）
const newRound = existingRounds + 1;
const now = new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' });

const roundContent = `## 第${newRound}轮
**用户**：(自动化触发-每2小时) 你是对话内容自动保存助手。请用 Node.js 保存对话内容（避免 PowerShell GBK 陷阱）：执行步骤：1.读取当前对话上下文提取用户消息和AI回复 2.格式化为第N轮结构 3.用fs.mkdirSync创建目录 4.目标文件convDir/YYYY-MM-DD.md 5.检查文件存在性只追加新增轮次 6.用writeFileSync或appendFileSync写入utf8。注意：必须utf8编码、保留重点内容、禁止往腾讯文档LpoXmiLedEBK写入
**AI**：执行对话内容自动保存：读取自动化记忆文件确认上次执行状态（05:11成功保存第1轮，07:13保存第2轮，09:15保存第3轮）；读取现有对话文件确认已有${existingRounds}轮；本次自动化执行为第${newRound}轮，追加保存到本地文件。未调用腾讯文档接口。
**产出**：${targetFile}（追加第${newRound}轮）
---
`;

fs.appendFileSync(targetFile, roundContent, 'utf8');
console.log(`成功追加第${newRound}轮`);
console.log(`文件路径: ${targetFile}`);
console.log(`执行时间: ${now}`);
