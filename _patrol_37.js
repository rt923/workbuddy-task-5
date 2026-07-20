const fs = require('fs');
const path = require('path');

const workDirs = [
  'C:/Users/1/WorkBuddy/2026-05-20-task-5',
  'C:/Users/1/WorkBuddy/active_meta_cognition',
  'C:/Users/1/Desktop/fw 8ii'
];

const today = new Date().toISOString().slice(0, 10); // 2026-07-09
// 上次巡检时间（#36 记录于 2026-07-08 16:55）
const sinceDate = '2026-07-08T16:55:00';

// 排除规则（与 MEMORY.md 口径一致）
const excludePatterns = [
  '__pycache__', '.pytest_cache', 'rlhf_data', 'rlhf_data_test',
  'multimodal', 'distill_v4_output', 'distill_v4_logits',
  '.workbuddy', 'node_modules', '.git', '.idea', '.vscode',
  'venv', '.venv', 'dist', 'build', '.next'
];

function shouldExclude(relPath) {
  const parts = relPath.split(/[/\\]/);
  return parts.some(p => excludePatterns.includes(p));
}

function getAllFiles(dir) {
  const results = [];
  function walk(currentDir) {
    try {
      const entries = fs.readdirSync(currentDir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(currentDir, entry.name);
        const relPath = path.relative(dir, fullPath);
        if (shouldExclude(relPath)) continue;
        if (entry.isDirectory()) {
          walk(fullPath);
        } else {
          const stat = fs.statSync(fullPath);
          results.push({
            relPath,
            size: stat.size,
            mtime: stat.mtime.toISOString()
          });
        }
      }
    } catch (e) {
      // skip inaccessible dirs
    }
  }
  walk(dir);
  return results.sort((a, b) => a.relPath.localeCompare(b.relPath));
}

function getDiaryFiles(dir) {
  const memDir = path.join(dir, '.workbuddy', 'memory');
  if (!fs.existsSync(memDir)) return [];
  return fs.readdirSync(memDir).filter(f => /^\d{4}-\d{2}-\d{2}\.md$/.test(f)).sort();
}

function getStaleDiaries(dir) {
  const memDir = path.join(dir, '.workbuddy', 'memory');
  if (!fs.existsSync(memDir)) return [];
  const files = fs.readdirSync(memDir).filter(f => /^\d{4}-\d{2}-\d{2}\.md$/.test(f));
  const cutoff = new Date(today);
  cutoff.setDate(cutoff.getDate() - 30);
  const cutoffStr = cutoff.toISOString().slice(0, 10);
  return files.filter(f => f.replace('.md', '') < cutoffStr);
}

function getNewFilesSince(files, since) {
  return files.filter(f => f.mtime > since);
}

const projectNames = ['task-5', 'amc', 'fw8ii'];
const patrolResults = {};

for (let i = 0; i < workDirs.length; i++) {
  const dir = workDirs[i];
  const name = projectNames[i];
  console.log(`\n=== ${name} (${dir}) ===`);

  const memFile = path.join(dir, '.workbuddy', 'memory', 'MEMORY.md');
  let memContent = '';
  try { memContent = fs.readFileSync(memFile, 'utf8'); }
  catch (e) { console.log(`  ⚠️ MEMORY.md 读取失败: ${e.message}`); }

  const allFiles = getAllFiles(dir);
  console.log(`  总文件数: ${allFiles.length}`);

  const newFiles = getNewFilesSince(allFiles, sinceDate);
  console.log(`  新增文件 (自 #36): ${newFiles.length}`);
  newFiles.forEach(f => console.log(`    + ${f.relPath} (${(f.size/1024).toFixed(1)}KB)`));

  const diaries = getDiaryFiles(dir);
  console.log(`  日记文件数: ${diaries.length}`);

  const staleDiaries = getStaleDiaries(dir);
  console.log(`  超30天日记: ${staleDiaries.length}`);
  staleDiaries.forEach(d => console.log(`    ⚠️ ${d}`));

  const todayDiary = path.join(dir, '.workbuddy', 'memory', `${today}.md`);
  const todayDiaryExists = fs.existsSync(todayDiary);
  console.log(`  今日日记 ${today}.md: ${todayDiaryExists ? '✅ 已存在' : '❌ 缺失'}`);

  const patrolScripts = allFiles.filter(f => f.relPath.startsWith('_patrol_'));
  console.log(`  巡检脚本数: ${patrolScripts.length}`);

  const collabFile = path.join(dir, 'COLLAB_STATE.json');
  let collabStatus = '';
  try {
    const collab = JSON.parse(fs.readFileSync(collabFile, 'utf8'));
    collabStatus = `最后更新: ${collab.last_update || collab.updated_at || 'unknown'}`;
  } catch (e) { collabStatus = '不存在或无法读取'; }
  console.log(`  COLLAB_STATE.json: ${collabStatus}`);

  const pathAnomalies = allFiles.filter(f => {
    const parts = f.relPath.split(/[/\\]/);
    return parts.some(p => p === 'Users') || f.relPath.includes('conversations/');
  });
  if (pathAnomalies.length > 0) {
    console.log(`  路径异常文件: ${pathAnomalies.length}`);
    pathAnomalies.forEach(f => console.log(`    ⚠️ ${f.relPath}`));
  }

  patrolResults[name] = {
    dir, totalFiles: allFiles.length, newFiles, staleDiaries,
    todayDiaryExists, patrolScriptCount: patrolScripts.length,
    collabStatus, pathAnomalies, memFile, memContent, diaries
  };
}

// 更新 MEMORY.md (→ #37)
console.log('\n\n=== 更新 MEMORY.md ===');
const nowTs = new Date().toISOString().replace('T', ' ').slice(0, 19);

for (const [name, result] of Object.entries(patrolResults)) {
  if (!result.memContent) continue;
  const memFile = result.memFile;
  const oldStatusLine = result.memContent.match(/## 巡检状态 \(.*?\) — \d+ 文件/);
  if (!oldStatusLine) { console.log(`  ⚠️ ${name} MEMORY.md 无巡检状态行，跳过`); continue; }

  const prevCountMatch = result.memContent.match(/— (\d+) 文件/);
  const prevCount = prevCountMatch ? parseInt(prevCountMatch[1]) : result.totalFiles;
  const diff = result.totalFiles - prevCount;
  const diffStr = diff >= 0 ? `+${diff}` : `${diff}`;

  let updated = result.memContent.replace(
    oldStatusLine[0],
    `## 巡检状态 (2026-07-09 #37) — ${result.totalFiles} 文件`
  );
  updated = updated.replace(
    /- \*\*文件总数\*\*: \d+ 文件\n- vs #\d+: [\d ]+ → \d+ \([+\-]\d+\)/,
    `- **文件总数**: ${result.totalFiles} 文件\n- vs #36: ${prevCount} → ${result.totalFiles} (${diffStr})`
  );
  updated = updated.replace(
    /- 巡检时间: .*/,
    `- 巡检时间: ${nowTs}`
  );

  // 替换上次巡检发现节（## YYYY-MM-DD 巡检发现 #36）
  const oldFindings = updated.match(/## \d{4}-\d{2}-\d{2} 巡检发现 #36[\s\S]*?(?=## |$)/);
  if (oldFindings) {
    const newFilesList = result.newFiles.map(f => `  - ${f.relPath}`).join('\n');
    const staleList = result.staleDiaries.map(d => d.replace('.md', '') + '.md').join(', ');
    const anomalyList = result.pathAnomalies.map(f => `  - ${f.relPath}`).join('\n');

    let newFindings = `## 2026-07-09 巡检发现 #37\n\n`;
    if (result.newFiles.length > 0) {
      newFindings += `- 新增文件（${result.newFiles.length} 个，自 2026-07-08 16:55）:\n${newFilesList}\n`;
    } else {
      newFindings += `- 新增文件: 0（设计冻结阶段稳定）\n`;
    }
    if (result.pathAnomalies.length > 0) {
      newFindings += `- 路径异常文件（${result.pathAnomalies.length} 个）:\n${anomalyList}\n`;
    }
    if (result.staleDiaries.length > 0) {
      newFindings += `- 超30天日记（${result.staleDiaries.length} 篇）: ${staleList}\n`;
    }
    updated = updated.replace(oldFindings[0], newFindings);
  }

  fs.writeFileSync(memFile, updated, 'utf8');
  console.log(`  ✅ ${name} MEMORY.md 已更新 (→ #37, ${prevCount}→${result.totalFiles})`);
}

// 追加今日日记
console.log('\n\n=== 更新今日日记 ===');
for (const [name, result] of Object.entries(patrolResults)) {
  const diaryPath = path.join(result.dir, '.workbuddy', 'memory', `${today}.md`);
  const entry = `\n## ${new Date().toTimeString().slice(0,5)} #37 工作产出持久化巡检\n\n`;
  const summaryLines = [
    `- 文件总数: ${result.totalFiles} (vs #36 ${result.totalFiles - result.newFiles.length}, +${result.newFiles.length})`,
    result.newFiles.length > 0
      ? `- 新增文件: ${result.newFiles.map(f => f.relPath).join(', ')}`
      : `- 新增文件: 无（设计冻结阶段稳定）`,
    `- 超30天日记: ${result.staleDiaries.length} 篇`,
    `- 巡检脚本数: ${result.patrolScriptCount}`,
    `- COLLAB_STATE: ${result.collabStatus}`,
    result.pathAnomalies.length > 0
      ? `- ⚠️ 路径异常: ${result.pathAnomalies.map(f => f.relPath).join(', ')}`
      : `- 路径异常: 无`,
    `- 状态: ${result.newFiles.length > 0 ? '⚠️ 有新增巡检文件' : '✅ 设计冻结阶段，稳定'}\n`
  ];
  const diaryContent = result.todayDiaryExists
    ? fs.readFileSync(diaryPath, 'utf8') + entry + summaryLines.join('\n')
    : `# ${today} 每日日志\n\n${entry}${summaryLines.join('\n')}`;
  fs.writeFileSync(diaryPath, diaryContent, 'utf8');
  console.log(`  ✅ ${name} ${today}.md 已更新`);
}

// 巡检报告
console.log('\n\n=== 巡检报告 ===');
const reportLines = [
  `# 巡检报告 ${today} #37\n\n`,
  `## 概览\n\n`,
  `| 项目 | 文件数 | vs #36 | 新增 | 超30天日记 | 巡检脚本 | COLLAB_STATE |\n`,
  `|------|--------|--------|------|-----------|---------|-------------|\n`
];
for (const [name, result] of Object.entries(patrolResults)) {
  reportLines.push(
    `| ${name} | ${result.totalFiles} | +${result.newFiles.length} | ${result.newFiles.length} | ${result.staleDiaries.length} | ${result.patrolScriptCount} | ${result.collabStatus.slice(0, 30)} |\n`
  );
}
reportLines.push(`\n## 需关注事项\n\n`);
const warnings = [];
for (const [name, result] of Object.entries(patrolResults)) {
  if (result.staleDiaries.length > 0)
    warnings.push(`- ⚠️ ${name}: ${result.staleDiaries.length} 篇超30天日记待归档`);
  if (result.patrolScriptCount > 10)
    warnings.push(`- ⚠️ ${name}: ${result.patrolScriptCount} 个巡检脚本累积，建议清理旧版`);
  if (result.pathAnomalies.length > 0)
    warnings.push(`- ⚠️ ${name}: 路径异常文件 ${result.pathAnomalies.map(f => f.relPath).join(', ')}`);
}
warnings.push('- ⚠️ mcporter Token 已过期 19 天 (06-20)，需立即续期');
warnings.push('- ⚠️ fw8ii v4.1 蒸馏 Phase 2 失败待重跑');
warnings.push('- ⚠️ §22 事件总线 Phase 0 实现待启动');
warnings.push('- ⚠️ 对话记录保存脚本连续48+次跳过');
reportLines.push(warnings.join('\n') + '\n');

const reportPath = path.join(workDirs[0], `inspection_report_${today}.md`);
fs.writeFileSync(reportPath, reportLines.join(''), 'utf8');
console.log(`  ✅ 巡检报告已写入: ${reportPath}`);

const jsonResult = {
  patrol_id: 37, date: today, timestamp: new Date().toISOString(),
  projects: Object.fromEntries(
    Object.entries(patrolResults).map(([name, r]) => [name, {
      totalFiles: r.totalFiles,
      newFiles: r.newFiles.map(f => f.relPath),
      staleDiaries: r.staleDiaries,
      patrolScriptCount: r.patrolScriptCount,
      collabStatus: r.collabStatus,
      pathAnomalies: r.pathAnomalies.map(f => f.relPath)
    }])
  )
};
const jsonPath = path.join(workDirs[0], `inspection_result_37.json`);
fs.writeFileSync(jsonPath, JSON.stringify(jsonResult, null, 2), 'utf8');
console.log(`  ✅ JSON 结果已写入: ${jsonPath}`);

console.log('\n\n📋 巡检完成 #37');
