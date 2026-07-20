const fs = require('fs');
const path = require('path');

const workDirs = [
  { dir: 'C:/Users/1/WorkBuddy/2026-05-20-task-5', name: 'task-5' },
  { dir: 'C:/Users/1/WorkBuddy/active_meta_cognition', name: 'amc' },
  { dir: 'C:/Users/1/Desktop/fw 8ii', name: 'fw8ii' }
];

const today = new Date().toISOString().slice(0, 10); // 2026-07-07
const now = new Date().toISOString().replace('T', ' ').slice(0, 16);

// Exclude rules per project
const excludeRules = {
  'task-5': (p) => {
    const rel = path.relative(p.root, p.fullPath);
    if (rel.startsWith('.workbuddy') || rel.startsWith('node_modules') || rel.startsWith('.git') || rel.includes('__pycache__')) return true;
    return false;
  },
  'amc': (p) => {
    const rel = path.relative(p.root, p.fullPath);
    if (rel.startsWith('.workbuddy') || rel.startsWith('node_modules') || rel.startsWith('.git') || rel.includes('__pycache__') || rel.startsWith('rlhf_data') || rel.startsWith('rlhf_data_test') || rel.startsWith('multimodal') || rel.startsWith('distill_v4_output') || rel.startsWith('distill_v4_logits') || rel.includes('_cache')) return true;
    return false;
  },
  'fw8ii': (p) => {
    const rel = path.relative(p.root, p.fullPath);
    if (rel.startsWith('.workbuddy') || rel.startsWith('node_modules') || rel.startsWith('.git') || rel.includes('__pycache__') || rel.startsWith('distill_v4_output') || rel.startsWith('distill_v4_logits') || rel.includes('_cache') || rel.startsWith('rlhf_data') || rel.startsWith('.codebuddy')) return true;
    return false;
  }
};

function walkDir(root, excludeFn) {
  const results = [];
  function walk(dir) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); }
    catch (e) { return; }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (excludeFn({ root, fullPath, name: entry.name, isDir: entry.isDirectory() })) continue;
      if (entry.isDirectory()) {
        walk(fullPath);
      } else {
        results.push(path.relative(root, fullPath));
      }
    }
  }
  walk(root);
  return results.sort();
}

// Count diary files
function countDiaryFiles(dir) {
  const memDir = path.join(dir, '.workbuddy', 'memory');
  if (!fs.existsSync(memDir)) return [];
  return fs.readdirSync(memDir)
    .filter(f => /^\d{4}-\d{2}-\d{2}\.md$/.test(f))
    .sort();
}

const results = [];
for (const wd of workDirs) {
  const files = walkDir(wd.dir, excludeRules[wd.name]);
  const diaries = countDiaryFiles(wd.dir);
  const memPath = path.join(wd.dir, '.workbuddy', 'memory', 'MEMORY.md');
  const todayDiaryPath = path.join(wd.dir, '.workbuddy', 'memory', `${today}.md`);
  const memContent = fs.existsSync(memPath) ? fs.readFileSync(memPath, 'utf8') : '';
  const todayDiaryContent = fs.existsSync(todayDiaryPath) ? fs.readFileSync(todayDiaryPath, 'utf8') : '';

  // Extract patrol info from MEMORY.md
  const patrolMatch = memContent.match(/巡检状态.*?#(\d+)\) — (\d+) 文件/);
  const prevPatrolNum = patrolMatch ? parseInt(patrolMatch[1]) : 0;
  const prevFileCount = patrolMatch ? parseInt(patrolMatch[2]) : 0;

  results.push({
    name: wd.name,
    dir: wd.dir,
    fileCount: files.length,
    prevPatrolNum,
    prevFileCount,
    files,
    diaries,
    diaryCount: diaries.length,
    memContent,
    todayDiaryContent,
    memPath,
    todayDiaryPath,
    hasTodayDiary: fs.existsSync(todayDiaryPath)
  });

  console.log(`\n=== ${wd.name} ===`);
  console.log(`  文件数: ${files.length} (上期 #${prevPatrolNum}: ${prevFileCount} 文件, 变化: ${files.length - prevFileCount >= 0 ? '+' : ''}${files.length - prevFileCount})`);
  console.log(`  日记数: ${diaries.length}`);
  console.log(`  今日日记: ${fs.existsSync(todayDiaryPath) ? '存在' : '缺失'}`);
}

// ---- Section 2: Cross-check against MEMORY.md known artifacts ----
console.log('\n\n========== 交叉检查 ==========');

// task-5: check known artifacts
const task5 = results.find(r => r.name === 'task-5');
const amc = results.find(r => r.name === 'amc');
const fw8ii = results.find(r => r.name === 'fw8ii');

// Check for orphan patrol scripts
for (const r of results) {
  const patrolScripts = r.files.filter(f => f.startsWith('_patrol_') && f.endsWith('.js'));
  const inspectionReports = r.files.filter(f => f.startsWith('inspection_report_') && f.endsWith('.md'));
  const saveScripts = r.files.filter(f => /^(save_|append_|auto_save|inspect_|create_diaries|list_conv|update_memory)/.test(f) && f.endsWith('.js'));
  const resultJsons = r.files.filter(f => f.startsWith('inspection_result') && f.endsWith('.json'));

  console.log(`\n[${r.name}] 巡检脚本: ${patrolScripts.length} 个`);
  if (patrolScripts.length > 0) console.log(`  ${patrolScripts.join(', ')}`);
  console.log(`[${r.name}] 巡检报告: ${inspectionReports.length} 个`);
  if (inspectionReports.length > 0) console.log(`  ${inspectionReports.join(', ')}`);
  console.log(`[${r.name}] 保存/辅助脚本: ${saveScripts.length} 个`);
  console.log(`[${r.name}] 结果JSON: ${resultJsons.length} 个`);

  // Check subchunk residuals
  if (r.name === 'task-5') {
    const subchunks = r.files.filter(f => f.includes('subchunk'));
    if (subchunks.length > 0) console.log(`⚠️ [${r.name}] subchunk 残留: ${subchunks.join(', ')}`);
  }

  // Check COLLAB_STATE age
  const collabPath = path.join(r.dir, 'COLLAB_STATE.json');
  if (fs.existsSync(collabPath)) {
    try {
      const collab = JSON.parse(fs.readFileSync(collabPath, 'utf8'));
      const collabDate = collab.last_updated || collab.timestamp || '';
      console.log(`[${r.name}] COLLAB_STATE: ${collabDate || '无时间戳'}`);
    } catch(e) {
      console.log(`[${r.name}] COLLAB_STATE: 解析失败`);
    }
  } else {
    console.log(`[${r.name}] COLLAB_STATE: 不存在`);
  }

  // Check >30 day diaries
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const oldDiaries = r.diaries.filter(d => {
    const dateStr = d.replace('.md', '');
    return new Date(dateStr) < thirtyDaysAgo && dateStr >= '2026-05-27';
  });
  if (oldDiaries.length > 0) {
    console.log(`⚠️ [${r.name}] 超30天日记待归档: ${oldDiaries.length} 篇 (${oldDiaries.join(', ')})`);
  }
}

// Summary for output
console.log('\n\n========== 巡检摘要 ==========');
console.log(JSON.stringify(results.map(r => ({
  name: r.name,
  files: r.fileCount,
  prevCount: r.prevFileCount,
  delta: r.fileCount - r.prevFileCount,
  diaries: r.diaryCount,
  hasTodayDiary: r.hasTodayDiary
})), null, 2));

// Write inspection report
const reportLines = [
  `# 巡检报告 — ${today} (#35)`,
  '',
  `巡检时间: ${now}`,
  '巡检脚本: _patrol_35.js',
  '',
  '## 文件统计',
  '',
  '| 项目 | 本期文件 | 上期(#34) | 变化 | 日记数 |',
  '|------|---------|----------|------|--------|',
];
for (const r of results) {
  const delta = r.fileCount - r.prevFileCount;
  const deltaStr = delta >= 0 ? `+${delta}` : `${delta}`;
  reportLines.push(`| ${r.name} | ${r.fileCount} | ${r.prevFileCount} | ${deltaStr} | ${r.diaryCount} |`);
}
reportLines.push('');
reportLines.push('## 持续关注');
reportLines.push('');
reportLines.push('1. ⚠️ mcporter Token 已过期 (06-20)，已 17 天未续期');
reportLines.push('2. ⚠️ task-5 subchunk_0_0.txt + subchunk_0_1.txt 残留（第14次提醒）');
reportLines.push('3. ⚠️ 巡检脚本累积过多，建议清理旧版');
reportLines.push('4. ⚠️ fw 8ii v4.1 蒸馏 Phase 2 失败待重跑');
reportLines.push('5. ⚠️ §22 事件总线 Phase 0 实现待启动');
reportLines.push('6. ⚠️ 对话记录保存脚本连续46+次跳过');
reportLines.push('7. ⚠️ 超30天日记待归档（见下方详情）');
reportLines.push('');

const reportPath = path.join(task5.dir, `inspection_report_${today}.md`);
fs.writeFileSync(reportPath, reportLines.join('\n'), 'utf8');
console.log(`\n报告已保存: ${reportPath}`);

// Write JSON result
const resultPath = path.join(task5.dir, `inspection_result_35.json`);
fs.writeFileSync(resultPath, JSON.stringify({
  patrol_num: 35,
  date: today,
  time: now,
  projects: results.map(r => ({
    name: r.name,
    file_count: r.fileCount,
    prev_count: r.prevFileCount,
    delta: r.fileCount - r.prevFileCount,
    diary_count: r.diaryCount,
    today_diary: r.hasTodayDiary
  }))
}, null, 2), 'utf8');
console.log(`JSON结果已保存: ${resultPath}`);

console.log('\n✅ 巡检完成');
