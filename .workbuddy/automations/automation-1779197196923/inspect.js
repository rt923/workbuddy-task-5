const fs = require('fs');
const path = require('path');

const conversationsDir = 'C:\Users\1\WorkBuddy\2026-05-20-task-5\.workbuddy\memory\conversations';
const collabStatePath = 'C:\Users\1\WorkBuddy\2026-05-20-task-5\COLLAB_STATE.json';
const outputPath = 'C:\Users\1\WorkBuddy\2026-05-20-task-5\.workbuddy\automations\automation-1779197196923\memory.md';
const today = '2026-05-27';

let result = `# 对话记录巡检报告 - ${today}\n\n`;
result += `执行时间: ${new Date().toLocaleString('zh-CN', {timeZone: 'Asia/Shanghai'})}\n\n`;

try {
    // 步骤1: 检查对话目录
    if (!fs.existsSync(conversationsDir)) {
        result += `## ❌ 错误: 对话目录不存在\n${conversationsDir}\n`;
        fs.writeFileSync(outputPath, result, 'utf8');
        process.exit(0);
    }

    // 步骤2: 列出所有对话文件及大小
    const files = fs.readdirSync(conversationsDir).filter(f => f.endsWith('.md'));
    result += `## 对话文件列表 (共 ${files.length} 个)\n\n`;
    
    if (files.length === 0) {
        result += `⚠️ 对话目录为空\n\n`;
    } else {
        result += `| 文件名 | 大小 (KB) | 最后修改时间 |\n`;
        result += `|--------|------------|----------------|\n`;
        
        for (const file of files.sort()) {
            const filePath = path.join(conversationsDir, file);
            const stats = fs.statSync(filePath);
            const sizeKB = (stats.size / 1024).toFixed(2);
            const mtime = stats.mtime.toLocaleString('zh-CN', {timeZone: 'Asia/Shanghai'});
            result += `| ${file} | ${sizeKB} | ${mtime} |\n`;
        }
        result += `\n`;
    }

    // 步骤3: 检查今天日期对应的文件是否存在
    const todayFile = `${today}.md`;
    const todayFilePath = path.join(conversationsDir, todayFile);
    const todayFileExists = fs.existsSync(todayFilePath);
    
    result += `## 今日对话文件检查\n\n`;
    result += `- 检查文件: ${todayFile}\n`;
    result += `- 文件状态: ${todayFileExists ? '✅ 存在' : '❌ 不存在'}\n\n`;

    // 读取COLLAB_STATE.json
    let collabState = null;
    let latestRound = null;
    try {
        const collabData = fs.readFileSync(collabStatePath, 'utf8');
        collabState = JSON.parse(collabData);
        
        if (collabState && collabState.latest_round) {
            latestRound = collabState.latest_round;
        } else if (collabState && collabState.round) {
            latestRound = collabState.round;
        }
        
        result += `## COLLAB_STATE.json 状态\n\n`;
        result += `- 文件路径: ${collabStatePath}\n`;
        result += `- 最新round: ${latestRound !== null ? latestRound : '未找到'}\n\n`;
    } catch (e) {
        result += `## ⚠️ 无法读取 COLLAB_STATE.json\n\n`;
        result += `- 错误: ${e.message}\n\n`;
    }

    // 步骤4和5: 如果今天文件存在，检查最后3轮记录并对比
    if (todayFileExists && collabState && latestRound !== null) {
        result += `## 对话文件与COLLAB_STATE对比\n\n`;
        
        try {
            const content = fs.readFileSync(todayFilePath, 'utf8');
            const lines = content.split('\n');
            
            // 查找最后3轮记录 (简单查找包含"round"或"轮"的行)
            const roundLines = [];
            for (let i = lines.length - 1; i >= 0 && roundLines.length < 10; i--) {
                if (lines[i].includes('round') || lines[i].includes('轮') || lines[i].includes('Round')) {
                    roundLines.unshift(lines[i]);
                }
            }
            
            if (roundLines.length > 0) {
                result += `### 对话文件最后记录片段:\n\n`;
                result += roundLines.slice(-3).join('\n') + '\n\n';
                
                // 简单检查是否包含最新round的引用
                const hasLatestRound = content.includes(`round ${latestRound}`) || 
                                     content.includes(`Round ${latestRound}`) || 
                                     content.includes(`轮 ${latestRound}`);
                
                if (!hasLatestRound) {
                    result += `⚠️ **对话文件落后于 COLLAB_STATE，需主会话手动同步**\n\n`;
                    result += `- COLLAB_STATE最新round: ${latestRound}\n`;
                    result += `- 但在今日对话文件中未找到对应的round记录\n\n`;
                } else {
                    result += `✅ 对话文件已包含最新round ${latestRound} 的记录\n\n`;
                }
            } else {
                result += `⚠️ 在今日对话文件中未找到round记录\n\n`;
                result += `⚠️ **对话文件可能落后于 COLLAB_STATE，需主会话手动同步**\n\n`;
            }
        } catch (e) {
            result += `⚠️ 无法读取今日对话文件内容: ${e.message}\n\n`;
        }
    } else if (!todayFileExists) {
        result += `## ⚠️ 提醒\n\n`;
        result += `今日对话文件不存在。如果COLLAB_STATE.json中有新round，\n`;
        result += `⚠️ **对话文件落后于 COLLAB_STATE，需主会话手动同步**\n\n`;
    } else if (latestRound === null) {
        result += `## ⚠️ 提醒\n\n`;
        result += `无法确定COLLAB_STATE.json中的最新round，跳过对比\n\n`;
    }

    result += `---\n\n`;
    result += `巡检完成。本检查由自动化任务执行，仅用于监控对话记录状态。\n`;

} catch (error) {
    result = `# 对话记录巡检错误\n\n`;
    result += `执行时间: ${new Date().toLocaleString('zh-CN', {timeZone: 'Asia/Shanghai'})}\n\n`;
    result += `❌ 错误: ${error.message}\n\n`;
    result += `堆栈: ${error.stack}\n`;
}

// 写入结果
try {
    // 确保目录存在
    const outputDir = path.dirname(outputPath);
    if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, {recursive: true});
    }
    
    fs.writeFileSync(outputPath, result, 'utf8');
    console.log(`巡检结果已写入: ${outputPath}`);
    console.log(result);
} catch (e) {
    console.error(`无法写入结果文件: ${e.message}`);
    console.log(result);
}
