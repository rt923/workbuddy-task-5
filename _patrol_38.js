const fs = require('fs');
const path = require('path');
const os = require('os');

// ===== 互斥锁：防止历史并发竞态（同一自动化被调度器双触发互相覆写）=====
const lockPath = path.join(os.tmpdir(), 'workbuddy_patrol_lock');
function acquireLock() {
  if (fs.existsSync(lockPath)) {
    const age = Date.now() - fs.statSync(lockPath).mtimeMs;
    if (age > 20 * 60000) { try { fs.unlinkSync(lockPath); } catch (e) {} }
    else { console.log('🔒 LOCKED — 另一实例正在运行，本次中止以避免竞态'); process.exit(0); }
  }
  try { fs.writeFileSync(lockPath, `pid=${process.pid} ts=${Date.now()}`); }
  catch (e) { console.log('🔒 无法创建锁，中止'); process.exit(0); }
}
function releaseLock() { try { fs.unlinkSync(lockPath); } catch (e) {} }

// ===== 与 #37 (_patrol_37.js) 完全一致的排除口径 =====
const excludePatterns = [
  '__pycache__', '.pytest_cache', 'rlhf_data', 'rlhf_data_test',
  'multimodal', 'distill_v4_output', 'distill_v4_logits',
  '.workbuddy', 'node_modules', '.git', '.idea', '.vscode',
  'venv', '.venv', 'dist', 'build', '.next'
];
function shouldExclude(rel) {
  return rel.split(/[/\\]/).some(p => excludePatterns.includes(p));
}
function getAllFiles(dir) {
  const res = [];
  (function walk(cd) {
    let es; try { es = fs.readdirSync(cd, { withFileTypes: true }); } catch (e) { return; }
    for (const e of es) {
      const fp = path.join(cd, e.name);
      const rel = path.relative(dir, fp);
      if (shouldExclude(rel)) continue;
      if (e.isDirectory()) walk(fp);
      else { let st; try { st = fs.statSync(fp); } catch (e) { continue; }
        res.push({ relPath: rel, size: st.size, mtime: st.mtime.toISOString() }); }
    }
  })(dir);
  return res.sort((a, b) => a.relPath.localeCompare(b.relPath));
}
function getDiaries(dir) {
  const md = path.join(dir, '.workbuddy', 'memory');
  if (!fs.existsSync(md)) return [];
  return fs.readdirSync(md).filter(f => /^\d{4}-\d{2}-\d{2}\.md$/.test(f)).sort();
}
function staleOf(dir, today) {
  const md = path.join(dir, '.workbuddy', 'memory');
  if (!fs.existsSync(md)) return [];
  const files = fs.readdirSync(md).filter(f => /^\d{4}-\d{2}-\d{2}\.md$/.test(f));
  const cut = new Date(today); cut.setDate(cut.getDate() - 30);
  const cutStr = cut.toISOString().slice(0, 10);
  return files.filter(f => f.replace('.md', '') < cutStr).sort();
}

const workDirs = [
  { p: 'C:/Users/1/WorkBuddy/2026-05-20-task-5', n: 'task-5', prev: 80 },
  { p: 'C:/Users/1/WorkBuddy/active_meta_cognition', n: 'amc', prev: 181 },
  { p: 'C:/Users/1/Desktop/fw 8ii', n: 'fw8ii', prev: 142 }
];
const today = '2026-07-13';
const sinceTs = '2026-07-09T09:12:01'; // #37 时间戳
const nowTs = new Date().toISOString().replace('T', ' ').slice(0, 19); // UTC
const nowHM = new Date().toTimeString().slice(0, 5); // 本地 HH:MM
const PATROL = 38;

acquireLock();
const results = {};
try {
  for (const d of workDirs) {
    const all = getAllFiles(d.p);
    const newFiles = all.filter(f => f.mtime > sinceTs);
    const diaries = getDiaries(d.p);
    const stale = staleOf(d.p, today);
    const anomalies = all.filter(f => {
      const parts = f.relPath.split(/[/\\]/);
      return parts.some(p => p === 'Users') || f.relPath.includes('conversations/');
    });
    const patrolScripts = all.filter(f => path.basename(f.relPath).startsWith('_patrol_'));
    results[d.n] = { dir: d.p, total: all.length, prev: d.prev,
      delta: all.length - d.prev, newFiles, stale, anomalies,
      patrolScriptCount: patrolScripts.length, diaries };
  }

  // ===== 更新 MEMORY.md =====
  console.log('=== 更新 MEMORY.md → #38 ===');
  for (const d of workDirs) {
    const r = results[d.n];
    const memPath = path.join(d.p, '.workbuddy', 'memory', 'MEMORY.md');
    let mem = fs.readFileSync(memPath, 'utf8');
    const diffStr = r.delta >= 0 ? `+${r.delta}` : `${r.delta}`;

    // 1) 状态头
    mem = mem.replace(/## 巡检状态 \(.*?\) — \d+ 文件/,
      `## 巡检状态 (${today} #${PATROL}) — ${r.total} 文件`);
    // 2) 文件总数 + vs 行（兼容 amc 的括号附注）
    mem = mem.replace(
      /- \*\*文件总数\*\*: \d+ 文件(\([^\n]*\))?\n- vs #\d+: [^\n]*/,
      `- **文件总数**: ${r.total} 文件$1\n- vs #37: ${r.prev} → ${r.total} (${diffStr})`
    );
    // 3) 巡检时间
    mem = mem.replace(/- 巡检时间: .*/, `- 巡检时间: ${nowTs}`);
    // 4) 巡检发现节
    const oldFind = mem.match(/## \d{4}-\d{2}-\d{2} 巡检发现 #\d+[\s\S]*?(?=## |$)/);
    if (oldFind) {
      let fb = `## ${today} 巡检发现 #${PATROL}\n\n`;
      fb += `- 上次巡检: #37 (2026-07-09 09:12 UTC)，本巡检验证至 ${today}\n`;
      if (r.newFiles.length) {
        fb += `- 新增/变更文件（${r.newFiles.length} 个，mtime > 2026-07-09T09:12:01）:\n`;
        for (const f of r.newFiles) {
          const infra = f.relPath.startsWith('_patrol') || /inspection_|_scan\.json|_probe_/.test(f.relPath);
          fb += `  - ${f.relPath} (${(f.size/1024).toFixed(1)}KB, ${f.mtime.slice(0,10)}) [${infra ? '巡检/fork 基础设施' : '实质交付'}]\n`;
        }
      } else fb += `- 新增文件: 0\n`;
      if (r.anomalies.length) {
        fb += `- ⚠️ 路径异常文件（${r.anomalies.length} 个）:\n`;
        r.anomalies.forEach(a => fb += `  - ${a.relPath}\n`);
      }
      if (r.stale.length) {
        fb += `- ⚠️ 超30天日记（${r.stale.length} 篇，建议归档后删除）: ${r.stale.join(', ')}\n`;
      }
      mem = mem.replace(oldFind[0], fb);
    }
    fs.writeFileSync(memPath, mem, 'utf8');
    console.log(`  ✅ ${d.n} MEMORY.md → #${PATROL} (${r.prev}→${r.total}, ${diffStr})`);
  }

  // ===== 更新今日日记 2026-07-13.md =====
  console.log('=== 更新今日日记 ===');
  for (const d of workDirs) {
    const r = results[d.n];
    const diaryPath = path.join(d.p, '.workbuddy', 'memory', `${today}.md`);
    const entry = `\n## ${nowHM} #${PATROL} 工作产出持久化巡检\n\n`;
    const lines = [
      `- 文件总数: ${r.total} (vs #37 ${r.prev}, ${r.delta >= 0 ? '+' : ''}${r.delta})`,
      r.newFiles.length
        ? `- 新增/变更文件(${r.newFiles.length}): ` + r.newFiles.map(f => `${f.relPath}(${f.mtime.slice(0,10)})`).join(', ')
        : `- 新增文件: 无`,
      `- 超30天日记: ${r.stale.length} 篇`,
      `- 巡检脚本累积: ${r.patrolScriptCount} 个（建议清理旧版）`,
      r.anomalies.length ? `- ⚠️ 路径异常: ` + r.anomalies.map(a => a.relPath).join(', ') : `- 路径异常: 无`,
      `- 状态: ${r.newFiles.some(f => !f.relPath.startsWith('_patrol') && !/inspection_|_scan\.json|_probe_/.test(f.relPath)) ? '⚠️ 有实质新增文件' : '✅ 仅巡检/fork 基础设施变更，设计冻结持续'}\n`
    ];
    const content = fs.existsSync(diaryPath)
      ? fs.readFileSync(diaryPath, 'utf8') + entry + lines.join('\n')
      : `# ${today} 每日日志\n\n${entry}${lines.join('\n')}`;
    fs.writeFileSync(diaryPath, content, 'utf8');
    console.log(`  ✅ ${d.n} ${today}.md 已更新`);
  }

  // ===== 覆盖 _patrol_38.js（统一规范脚本，替换未持久化 fork）=====
  for (const d of workDirs) {
    fs.copyFileSync(__filename, path.join(d.p, '_patrol_38.js'));
  }
  console.log('  ✅ 三项目 _patrol_38.js 已统一为规范脚本');

  // ===== 巡检报告 + JSON（写入 task-5）=====
  console.log('=== 巡检报告 ===');
  const rep = [
    `# 巡检报告 ${today} #${PATROL}\n\n`,
    `> 生成时间: ${nowTs} UTC\n\n`,
    `## 概览\n\n`,
    `| 项目 | 文件数 | vs #37 | 新增 | 超30天日记 | 巡检脚本 |\n`,
    `|------|--------|--------|------|-----------|---------|\n`
  ];
  for (const d of workDirs) {
    const r = results[d.n];
    rep.push(`| ${d.n} | ${r.total} | ${r.delta >= 0 ? '+' : ''}${r.delta} | ${r.newFiles.length} | ${r.stale.length} | ${r.patrolScriptCount} |\n`);
  }
  rep.push(`\n## 07-09 以来的实质变更\n\n`);
  rep.push(`- **fw8ii**: \`design_023_multimodal_hot_migration.md\`（07-10, 16.8KB）— 多模态热点迁移设计文档，唯一实质新增交付\n`);
  rep.push(`- **amc**: 07-13 00:55 fork 产物（_patrol_39.js / _patrol_39_scan.json / _probe_count.js / _patrol_20260713.md）— 巡检基础设施，未持久化到 MEMORY.md\n`);
  rep.push(`- **task-5**: _patrol_conv_2026-07-10.js（07-10 对话巡检 fork）— 巡检基础设施\n\n`);
  rep.push(`## 需关注事项\n\n`);
  const warns = [];
  for (const d of workDirs) {
    const r = results[d.n];
    if (r.stale.length) warns.push(`- ⚠️ ${d.n}: ${r.stale.length} 篇超30天日记待归档（06-09~06-12 跨过阈值）`);
    if (r.patrolScriptCount > 10) warns.push(`- ⚠️ ${d.n}: ${r.patrolScriptCount} 个巡检脚本累积，建议清理旧版`);
    if (r.anomalies.length) warns.push(`- ⚠️ ${d.n}: 路径异常 ${r.anomalies.map(a => a.relPath).join(', ')}`);
  }
  warns.push('- ⚠️ mcporter Token 自 ~06-20 过期，已 ~23 天，需立即续期');
  warns.push('- ⚠️ fw8ii v4.1 蒸馏 Phase 2 失败待重跑');
  warns.push('- ⚠️ §22 事件总线 Phase 0 实现（infra/event_bus.py）待启动');
  warns.push('- ⚠️ 对话记录保存脚本连续 50+ 次跳过');
  rep.push(warns.join('\n') + '\n');
  const repPath = path.join(workDirs[0].p, `inspection_report_${today}.md`);
  fs.writeFileSync(repPath, rep.join(''), 'utf8');
  console.log(`  ✅ 报告: ${repPath}`);

  const json = {
    patrol_id: PATROL, date: today, timestamp: new Date().toISOString(),
    note: 'MEMORY.md 此前停在 #37 (07-09)，本次为断档 4 天后首个持久化巡检',
    projects: Object.fromEntries(workDirs.map(d => {
      const r = results[d.n];
      return [d.n, {
        total: r.total, prev: r.prev, delta: r.delta,
        newFiles: r.newFiles.map(f => ({ rel: f.relPath, sizeKB: +(f.size/1024).toFixed(1), mtime: f.mtime })),
        staleDiaries: r.stale, staleCount: r.stale.length,
        patrolScriptCount: r.patrolScriptCount,
        anomalies: r.anomalies.map(a => a.relPath)
      }];
    }))
  };
  const jsonPath = path.join(workDirs[0].p, `inspection_result_${PATROL}.json`);
  fs.writeFileSync(jsonPath, JSON.stringify(json, null, 2), 'utf8');
  console.log(`  ✅ JSON: ${jsonPath}`);

  console.log('\n📋 巡检完成 #' + PATROL);
} finally {
  releaseLock();
}
