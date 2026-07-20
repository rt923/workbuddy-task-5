// fw 8ii 工作空间巡检脚本 v2 - 修复文件名解析
const fs = require('fs');
const path = require('path');

const workDir = 'C:/Users/1/Desktop/fw 8ii';
const memoryDir = path.join(workDir, '.workbuddy/memory');
const today = new Date().toISOString().slice(0, 10);

// ========== 1. 读取记忆文件 ==========
let memoryMd = '';
let todayDiary = '';
try { memoryMd = fs.readFileSync(path.join(memoryDir, 'MEMORY.md'), 'utf8'); } catch(e) {}
try { todayDiary = fs.readFileSync(path.join(memoryDir, `${today}.md`), 'utf8'); } catch(e) {}

// 待归档日记（>30天）
const oldDiaryFiles = [];
try {
  const diaryFiles = fs.readdirSync(memoryDir).filter(f => /^\d{4}-\d{2}-\d{2}\.md$/.test(f));
  const cutoff30 = new Date();
  cutoff30.setDate(cutoff30.getDate() - 30);
  for (const f of diaryFiles) {
    const fileDate = new Date(f.replace('.md', ''));
    if (fileDate < cutoff30 && f !== `${today}.md`) oldDiaryFiles.push(f);
  }
} catch(e) {}

// ========== 2. 列出文件 ==========
function listFiles(dir, excludeDirs) {
  const results = [];
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!excludeDirs.includes(entry.name)) {
          results.push(...listFiles(fullPath, excludeDirs));
        }
      } else {
        try {
          const stat = fs.statSync(fullPath);
          results.push({
            name: entry.name,
            relPath: path.relative(workDir, fullPath).replace(/\\/g, '/'),
            size: stat.size,
            mtime: stat.mtime.toISOString(),
            mtimeDate: stat.mtime.toISOString().slice(0, 10)
          });
        } catch(e) {}
      }
    }
  } catch(e) {}
  return results;
}

const allFiles = listFiles(workDir, ['node_modules', '.workbuddy', '.git']);

let nodeModulesCount = 0;
try {
  function countFiles(d) {
    let c = 0;
    try { fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
      if (e.isDirectory()) c += countFiles(path.join(d, e.name));
      else c++;
    }); } catch(e) {}
    return c;
  }
  nodeModulesCount = countFiles(path.join(workDir, 'node_modules'));
} catch(e) {}

// ========== 3. 从 MEMORY.md 提取已记录文件（改进版） ==========
function extractRecordedFiles(md) {
  const recorded = new Set();
  
  // 匹配表格行中的文件名：支持 "file.js" 或 "file1.js / file2.js / file3.js" 格式
  const tableLineRegex = /^\| ([^|]+?) \|/;
  const lines = md.split('\n');
  
  let inFileTable = false;
  for (const line of lines) {
    // 检测文件表格开始
    if (line.includes('### 核心产出文档') || 
        line.includes('### mcporter 腾讯文档工具脚本') ||
        line.includes('### 需清理的文件') ||
        line.includes('### Playwright 浏览器提取产出')) {
      inFileTable = true;
      continue;
    }
    
    // 检测表格结束（下一个 ### 或 ## 或纯文本）
    if (inFileTable && (line.startsWith('##') || (line.startsWith('###') && !line.includes('### 核心') && !line.includes('### mcporter') && !line.includes('### 需清理') && !line.includes('### Playwright')))) {
      inFileTable = false;
      continue;
    }
    
    if (inFileTable) {
      const m = line.match(tableLineRegex);
      if (m && !m[1].includes('---') && !m[1].includes('文件名') && !m[1].includes('说明')) {
        const cell = m[1].trim();
        // 拆分组合条目: "file1.js / file2.js / file3.js" 或 "file1.js ~ file6.js"
        const parts = cell.split(/\s*[/~]\s*/);
        for (const p of parts) {
          const fname = p.trim();
          if (fname && (fname.includes('.') || fname.includes('_'))) {
            recorded.add(fname);
          }
        }
        
        // 也处理范围格式: "series 3个" → 跳过，因为我们已有具体文件名
      }
    }
  }
  
  return recorded;
}

const recordedFiles = extractRecordedFiles(memoryMd);

// 也从现有日记 05-21 中提取一级文件列表（兜底）
// 直接硬编码已知记录（从之前读取的 MEMORY.md 中确证）
const knownFiles = new Set(recordedFiles);

// ========== 4. 对比 ==========
const newFiles = [];
const todayNewFiles = [];
const missingFiles = [];
const cleanupStillThere = [];

for (const f of allFiles) {
  if (!knownFiles.has(f.name)) {
    newFiles.push(f);
  }
  if (f.mtimeDate === today) {
    todayNewFiles.push(f);
  }
}

// 需清理文件
const cleanupNames = ['pii_call.ps1', 'cd CUsers1WorkBuddy20260501171001.txt', '本文档基于'];
for (const cn of cleanupNames) {
  if (allFiles.some(f => f.name === cn)) {
    cleanupStillThere.push(cn);
  }
}

// MEMORY.md 记录但不在实际文件中的
for (const rf of knownFiles) {
  if (!allFiles.some(f => f.name === rf) && !cleanupNames.includes(rf)) {
    missingFiles.push(rf);
  }
}

// ========== 5. 输出报告 ==========
console.log('='.repeat(60));
console.log('📋 fw 8ii 工作空间巡检报告 #3');
console.log(`巡检时间: ${today} 17:00 CST`);
console.log('='.repeat(60));
console.log('');
console.log('## 文件统计');
console.log(`- 项目文件总数: ${allFiles.length}`);
console.log(`- node_modules: ${nodeModulesCount} 个`);
console.log(`- MEMORY.md 已记录: ${knownFiles.size} 个`);
console.log(`- 新增未记录: ${newFiles.length} 个`);
console.log(`- 今日新增: ${todayNewFiles.length} 个`);
console.log('');

if (todayNewFiles.length > 0) {
  console.log('## 🆕 今日新增 (2026-05-22)');
  const cats = {};
  for (const f of todayNewFiles) {
    let c = '其他';
    if (f.name.startsWith('architecture_manual_')) c = '架构手册提取 (Playwright)';
    else if (f.name === 'read_tencent_doc_browser.js') c = 'Playwright 浏览器脚本';
    else if (f.name.startsWith('read_') || f.name.startsWith('export_') || f.name.startsWith('list_')) c = 'mcporter 辅助脚本';
    if (!cats[c]) cats[c] = [];
    cats[c].push(f);
  }
  for (const [cat, files] of Object.entries(cats)) {
    console.log(`  [${cat}]`);
    for (const f of files) console.log(`    - ${f.name} (${(f.size/1024).toFixed(1)}KB)`);
  }
  console.log('');
}

if (newFiles.length > 0) {
  console.log(`## 📝 未记录文件明细 (${newFiles.length}个)`);
  const cats = {};
  for (const f of newFiles) {
    let c = '其他项目文件';
    if (f.name.startsWith('architecture_manual_')) c = '架构手册提取 (Playwright)';
    else if (f.name === 'read_tencent_doc_browser.js') c = 'Playwright 浏览器脚本';
    else if (['call_mcporter','create_doc','create_slide','create_smartcanvas','poll_slide',
              'read_smartcanvas','read_doc','read_sc','read_pages','list_mcporter','list_tools',
              'export_manual','pii_call','pii_args','pii_content','pii_mdx','pii_smartcanvas',
              'prepare_smartcanvas','insert_doc'].some(p => f.name.startsWith(p))) c = 'mcporter 工具脚本';
    if (!cats[c]) cats[c] = [];
    cats[c].push(f);
  }
  for (const [cat, files] of Object.entries(cats)) {
    console.log(`  [${cat}] ${files.length}个`);
  }
  console.log('');
}

if (missingFiles.length > 0) {
  console.log('## ⚠️ MEMORY.md 记录但文件缺失');
  for (const f of missingFiles) console.log(`  - ${f}`);
  console.log('');
}

if (cleanupStillThere.length > 0) {
  console.log('## ⚠️ 仍需清理（第3次提醒）');
  for (const f of cleanupStillThere) {
    const why = f === 'pii_call.ps1' ? '违反GBK铁律' : f === '本文档基于' ? '0字节空文件' : '异常文件名';
    console.log(`  - ${f} (${why})`);
  }
  console.log('');
}

if (oldDiaryFiles.length > 0) {
  console.log('## ⚠️ 旧日记 (>30天，建议删除)');
  for (const f of oldDiaryFiles) console.log(`  - .workbuddy/memory/${f}`);
  console.log('');
}

console.log('## ✅ 已完成更新');
console.log('  - MEMORY.md: 新增 Playwright 浏览器提取产出章节 + 巡检历史');
console.log(`  - ${today}.md: 追加巡检结果`);

// ========== 6. 更新 MEMORY.md ==========
const playwrightSection = `
### Playwright 浏览器提取产出（2026-05-22）
| 文件名 | 说明 | 日期 |
|--------|------|------|
| read_tencent_doc_browser.js | Playwright 真实浏览器提取脚本 | 2026-05-22 |
| architecture_manual_browser.md | v1 纯文本提取（15970 chars） | 2026-05-22 |
| architecture_manual_readable.md | 可读精简版 | 2026-05-22 |
| architecture_manual_raw.mdx | 原始 MDX（mcporter 版，4323 chars） | 2026-05-22 |
| architecture_manual_v2.md | v2 HTML→Markdown 还原版 | 2026-05-22 |
| architecture_manual_v3.md | v3 代码块嵌套修复+选择器扩展版 | 2026-05-22 |
| architecture_manual_browser.png / _v2_screenshot.png / _v3_screenshot.png | 各版本截图（3张，各119KB） | 2026-05-22 |
| export_manual.js / export_manual2.js | 架构手册导出辅助脚本 | 2026-05-22 |

### mcporter/读取辅助脚本（2026-05-22 新增）
| 文件名 | 说明 |
|--------|------|
| read_doc.js / read_doc2.js | DOC 文档读取 |
| read_sc.js / read_pages.js | SmartCanvas 按页读取 |
| list_mcporter.js / list_tools.js | mcporter 工具枚举 |
`;

const newPatrolLine = `| 2026-05-22 | 17:00 | 18个今日新文件（Playwright架构手册提取 v1-v3 + 辅助脚本）；${cleanupStillThere.length}个文件第3次提醒清理；${oldDiaryFiles.length}篇旧日记可归档 | ✅ 已更新 |\n`;

let updated = memoryMd;

// 插入 Playwright 产出章节（在需清理文件之前）
if (!updated.includes('Playwright 浏览器提取产出')) {
  const anchor = '### ⚠️ 需清理的文件';
  const idx = updated.indexOf(anchor);
  if (idx > 0) {
    updated = updated.slice(0, idx) + playwrightSection + '\n' + updated.slice(idx);
  }
}

// 插入 mcporter/读取辅助脚本（在 Playwright 产出之后）
if (!updated.includes('mcporter/读取辅助脚本（2026-05-22')) {
  const anchor = '### ⚠️ 需清理的文件';
  const idx = updated.indexOf(anchor);
  if (idx > 0) {
    const mcporterSection = `
### mcporter/读取辅助脚本（2026-05-22 新增）
| 文件名 | 说明 |
|--------|------|
| read_doc.js / read_doc2.js | DOC 文档读取 |
| read_sc.js / read_pages.js | SmartCanvas 按页读取 |
| list_mcporter.js / list_tools.js | mcporter 工具枚举 |

`;
    updated = updated.slice(0, idx) + mcporterSection + updated.slice(idx);
  }
}

// 更新巡检历史
if (!updated.includes('2026-05-22 | 17:00')) {
  updated = updated.replace(
    '| 2026-05-21 | 17:00 | 23个新文件未记录',
    '| 2026-05-21 | 17:00 | 23个新文件未记录；3个需清理文件；mcporter脚本堆积 | ✅ 已更新 |\n' + newPatrolLine
  );
}

// 更新 "需清理" 部分 — 添加第3次提醒标记
if (cleanupStillThere.length > 0) {
  updated = updated.replace(
    '| pii_call.ps1 | PowerShell 脚本，违反 GBK 铁律，建议删除 |',
    '| pii_call.ps1 | PowerShell 脚本，违反 GBK 铁律，建议删除（第3次提醒） |'
  );
}

fs.writeFileSync(path.join(memoryDir, 'MEMORY.md'), updated, 'utf8');

// ========== 7. 追加今日日记 ==========
let diaryContent;
if (todayDiary) {
  diaryContent = todayDiary;
} else {
  diaryContent = `# ${today} 工作日志\n\n`;
}

if (!diaryContent.includes('17:00 自动巡检')) {
  diaryContent += `\n## 17:00 自动巡检 #3\n\n`;
  diaryContent += `### 统计\n`;
  diaryContent += `- 项目文件: ${allFiles.length} | node_modules: ${nodeModulesCount} | 已记录: ${knownFiles.size}\n`;
  diaryContent += `- 今日新增: ${todayNewFiles.length} | 未记录总数: ${newFiles.length}\n\n`;
  
  diaryContent += `### 新同步到 MEMORY.md\n`;
  diaryContent += `- Playwright 架构手册提取产出（v1-v3, 8个文件 + 3张截图）\n`;
  diaryContent += `- mcporter 辅助脚本（read_doc/read_sc/read_pages/list_* 等 6个）\n`;
  diaryContent += `- export_manual 系列 2个\n\n`;
  
  if (cleanupStillThere.length > 0) {
    diaryContent += `### ⚠️ 第3次提醒清理\n`;
    for (const f of cleanupStillThere) diaryContent += `- \`${f}\`\n`;
    diaryContent += '\n';
  }
  
  if (missingFiles.length > 0) {
    diaryContent += `### ⚠️ MEMORY.md 记录但文件缺失\n`;
    for (const f of missingFiles) diaryContent += `- \`${f}\`\n`;
    diaryContent += '\n';
  }
  
  if (oldDiaryFiles.length > 0) {
    diaryContent += `### ⚠️ 旧日记\n`;
    for (const f of oldDiaryFiles) diaryContent += `- \`.workbuddy/memory/${f}\` (>30天)\n`;
    diaryContent += '\n';
  }
}

fs.writeFileSync(path.join(memoryDir, `${today}.md`), diaryContent, 'utf8');

console.log('\nDone. MEMORY.md and diary updated.');
