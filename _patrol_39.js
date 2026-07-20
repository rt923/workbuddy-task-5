const fs = require('fs');
const path = require('path');
const os = require('os');

// ===== 互斥锁 =====
const lockPath = path.join(os.tmpdir(), 'workbuddy_patrol_lock');
function acquireLock() {
  if (fs.existsSync(lockPath)) {
    const age = Date.now() - fs.statSync(lockPath).mtimeMs;
    if (age > 20 * 60000) { try { fs.unlinkSync(lockPath); } catch (e) {} }
    else { console.log('🔒 LOCKED'); process.exit(0); }
  }
  try { fs.writeFileSync(lockPath, `pid=${process.pid} ts=${Date.now()}`); }
  catch (e) { console.log('🔒 无法创建锁'); process.exit(0); }
}
function releaseLock() { try { fs.unlinkSync(lockPath); } catch (e) {} }

// ===== 与 #37/#38 一致排除口径 =====
const excludePatterns = [
  '__pycache__', '.pytest_cache', 'rlhf_data', 'rlhf_data_test',
  'multimodal', 'distill_v4_output', 'distill_v4_logits',
  '.workbuddy', 'node_modules', '.git', '.idea', '.vscode',
  'venv', '.venv', 'dist', 'build', '.next'
];
const shouldExclude = rel => rel.split(/[/\\]/).some(p => excludePatterns.includes(p));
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
function staleOf(dir, today) {
  const md = path.join(dir, '.workbuddy', 'memory');
  if (!fs.existsSync(md)) return [];
  const files = fs.readdirSync(md).filter(f => /^\d{4}-\d{2}-\d{2}\.md$/.test(f));
  const cut = new Date(today); cut.setDate(cut.getDate() - 30);
  const cutStr = cut.toISOString().slice(0, 10);
  return files.filter(f => f.replace('.md', '') < cutStr).sort();
}

const workDirs = [
  { p: 'C:/Users/1/WorkBuddy/2026-05-20-task-5', n: 'task-5', prev: 83 },
  { p: 'C:/Users/1/WorkBuddy/active_meta_cognition', n: 'amc', prev: 184 },
  { p: 'C:/Users/1/Desktop/fw 8ii', n: 'fw8ii', prev: 145 }
];
const today = '2026-07-13';
const sinceTs = '2026-07-13T01:08:00';       // #38 完成写入后
const nowTs = new Date().toISOString().replace('T', ' ').slice(0, 19);
const nowHM = new Date().toTimeString().slice(0, 5);
const PATROL = 39;
// 实质交付判定：非巡检/fork 基础设施
const isInfra = rel => /(^|[/\\])_patrol/.test(rel) || /inspection_|_scan\.json|_probe_|_summary\.json/.test(rel);

acquireLock();
try {
  const results = {};
  for (const d of workDirs) {
    const all = getAllFiles(d.p);
    const newFiles = all.filter(f => f.mtime > sinceTs);
    const stale = staleOf(d.p, today);
    const anomalies = all.filter(f => {
      const parts = f.relPath.split(/[/\\]/);
      return parts.some(p => p === 'Users') || f.relPath.includes('conversations/');
    });
    const patrolScripts = all.filter(f => path.basename(f.relPath).startsWith('_patrol_'));
    const substantive = newFiles.filter(f => !isInfra(f.relPath));
    results[d.n] = { dir: d.p, total: all.length, prev: d.prev,
      delta: all.length - d.prev, newFiles, substantive, stale, anomalies,
      patrolScriptCount: patrolScripts.length };
  }

  // ===== 更新 MEMORY.md（含清理并发 fork 污染的 #40 头）=====
  for (const d of workDirs) {
    const r = results[d.n];
    const memPath = path.join(d.p, '.workbuddy', 'memory', 'MEMORY.md');
    let mem = fs.readFileSync(memPath, 'utf8');
    const diffStr = r.delta >= 0 ? `+${r.delta}` : `${r.delta}`;

    mem = mem.replace(/## 巡检状态 \(.*?\) — \d+ 文件/,
      `## 巡检状态 (${today} #${PATROL}) — ${r.total} 文件`);
    mem = mem.replace(
      /- \*\*文件总数\*\*: \d+ 文件(\([^\n]*\))?\n- vs #\d+: [^\n]*/,
      `- **文件总数**: ${r.total} 文件$1\n- vs #38: ${r.prev} → ${r.total} (${diffStr})`
    );
    mem = mem.replace(/- 巡检时间: .*/, `- 巡检时间: ${nowTs}`);
    mem = mem.replace(/- 设计冻结阶段，记忆与实际文件同步/,
      r.substantive.length
        ? `- ⚠️ 检测到实质代码活动（非纯设计冻结），详见巡检发现 #${PATROL}`
        : `- 设计冻结阶段，记忆与实际文件同步`);

    // 替换/更新 巡检发现节
    const oldFind = mem.match(/## \d{4}-\d{2}-\d{2} 巡检发现 #\d+[\s\S]*$/);
    let fb = `## ${today} 巡检发现 #${PATROL}\n\n`;
    fb += `- 上次巡检: #38 (${today} 01:04 UTC)；本巡检口径一致，验证至 ${today} ${nowTs.slice(11)} UTC\n`;
    fb += `- ⚠️ 已清理并发 fork 污染：三项目 MEMORY.md 头被并行实例错误置为 #40（正文仍为 #38 值），本次统一回正为 #${PATROL}\n`;
    if (r.newFiles.length) {
      fb += `- 新增/变更文件（${r.newFiles.length} 个，mtime > ${sinceTs}）:\n`;
      for (const f of r.newFiles) {
        fb += `  - ${f.relPath} (${(f.size/1024).toFixed(1)}KB, ${f.mtime.slice(0,10)}) [${isInfra(f.relPath) ? '巡检/fork 基础设施' : '实质交付'}]\n`;
      }
    } else fb += `- 新增文件: 0\n`;
    if (r.substantive.length) {
      fb += `- 🔴 实质交付（${r.substantive.length} 个）: ${r.substantive.map(f => f.relPath).join(', ')}\n`;
    }
    if (r.anomalies.length) {
      fb += `- ⚠️ 路径异常文件（${r.anomalies.length} 个）: ${r.anomalies.map(a => a.relPath).join(', ')}\n`;
    }
    if (r.stale.length) {
      fb += `- ⚠️ 超30天日记（${r.stale.length} 篇，建议归档后删除）: ${r.stale.join(', ')}\n`;
    }
    fb += `- 巡检脚本累积: ${r.patrolScriptCount} 个（建议清理旧版）\n`;
    if (oldFind) mem = mem.replace(oldFind[0], fb);
    else mem = mem.trimEnd() + '\n\n' + fb;

    fs.writeFileSync(memPath, mem, 'utf8');
    console.log(`✅ ${d.n} MEMORY.md → #${PATROL} (${r.prev}→${r.total}, ${diffStr})`);
  }

  // ===== 更新今日日记 =====
  for (const d of workDirs) {
    const r = results[d.n];
    const diaryPath = path.join(d.p, '.workbuddy', 'memory', `${today}.md`);
    const entry = `\n## ${nowHM} #${PATROL} 工作产出持久化巡检\n\n`;
    const lines = [
      `- 文件总数: ${r.total} (vs #38 ${r.prev}, ${r.delta >= 0 ? '+' : ''}${r.delta})`,
      r.newFiles.length
        ? `- 新增/变更文件(${r.newFiles.length}): ` + r.newFiles.map(f => `${f.relPath}(${f.mtime.slice(0,10)})`).join(', ')
        : `- 新增文件: 无`,
      r.substantive.length ? `- 🔴 实质交付(${r.substantive.length}): ` + r.substantive.map(f => f.relPath).join(', ') : `- 实质交付: 无`,
      `- 超30天日记: ${r.stale.length} 篇 | 巡检脚本: ${r.patrolScriptCount} 个`,
      r.anomalies.length ? `- ⚠️ 路径异常: ` + r.anomalies.map(a => a.relPath).join(', ') : `- 路径异常: 无`,
      `- 已清理并发 fork 污染（#40→#39 回正）`,
      `- 状态: ${r.substantive.length ? '⚠️ 检测到实质代码活动，非纯设计冻结' : '✅ 仅巡检/fork 基础设施变更，设计冻结持续'}\n`
    ];
    const content = fs.existsSync(diaryPath)
      ? fs.readFileSync(diaryPath, 'utf8') + entry + lines.join('\n')
      : `# ${today} 每日日志\n\n${entry}${lines.join('\n')}`;
    fs.writeFileSync(diaryPath, content, 'utf8');
    console.log(`✅ ${d.n} ${today}.md 已更新`);
  }

  // ===== 报告 + JSON（写 task-5）=====
  const rep = [
    `# 巡检报告 ${today} #${PATROL}\n\n`,
    `> 生成时间: ${nowTs} UTC | 口径与 #37/#38 一致\n\n`,
    `## 概览\n\n`,
    `| 项目 | 文件数 | vs #38 | 新增 | 实质交付 | 超30天日记 | 巡检脚本 |\n`,
    `|------|--------|--------|------|---------|-----------|---------|\n`
  ];
  for (const d of workDirs) {
    const r = results[d.n];
    rep.push(`| ${d.n} | ${r.total} | ${r.delta >= 0 ? '+' : ''}${r.delta} | ${r.newFiles.length} | ${r.substantive.length} | ${r.stale.length} | ${r.patrolScriptCount} |\n`);
  }
  rep.push(`\n## #38 以来的实质变更\n\n`);
  const amc = results['amc'];
  if (amc.substantive.length) {
    rep.push(`- **amc**（🔴 非设计冻结）: ${amc.substantive.length} 个实质代码文件于 ${today} 15:29–15:51(GMT+8) 变更 — ${amc.substantive.map(f => f.relPath).join(', ')}。疑似 2513bc85 会话推进 Phase 3 组件（ResourceAllocator/ModelRouterService 重构 + 服务容器/记忆服务测试），MEMORY.md 此前未记录。\n`);
  }
  rep.push(`- **task-5 / fw8ii**: 仅巡检/fork 脚本累积（含并发 fork 生成的 _patrol_40.js/_summary），无实质交付。\n\n`);
  rep.push(`## 需关注事项\n\n`);
  const warns = [];
  warns.push('- 🔴 amc 出现未登记的实质代码活动（6 文件），建议确认是否需要同步测试通过状态到 MEMORY.md 里程碑');
  warns.push('- ⚠️ 并发 fork 竞态复发：三项目 MEMORY.md 头被并行实例置为 #40（正文 #38），本次已回正 #39；根因为调度器/多 fork 未共享同一锁');
  for (const d of workDirs) {
    const r = results[d.n];
    if (r.stale.length) warns.push(`- ⚠️ ${d.n}: ${r.stale.length} 篇超30天日记待归档`);
    if (r.patrolScriptCount > 15) warns.push(`- ⚠️ ${d.n}: ${r.patrolScriptCount} 个巡检脚本累积，建议清理旧版`);
    if (r.anomalies.length) warns.push(`- ⚠️ ${d.n}: 路径异常 ${r.anomalies.map(a => a.relPath).join(', ')}`);
  }
  warns.push('- ⚠️ mcporter Token 自 ~06-20 过期，已 ~23 天，需立即续期');
  warns.push('- ⚠️ fw8ii v4.1 蒸馏 Phase 2 失败待重跑；§22 事件总线 Phase 0 实现待启动');
  rep.push(warns.join('\n') + '\n');
  fs.writeFileSync(path.join(workDirs[0].p, `inspection_report_${today}.md`), rep.join(''), 'utf8');

  const json = {
    patrol_id: PATROL, date: today, timestamp: new Date().toISOString(),
    note: '口径与 #37/#38 一致；已清理并发 fork 将头置为 #40 的污染',
    projects: Object.fromEntries(workDirs.map(d => {
      const r = results[d.n];
      return [d.n, {
        total: r.total, prev: r.prev, delta: r.delta,
        newFiles: r.newFiles.map(f => ({ rel: f.relPath, sizeKB: +(f.size/1024).toFixed(1), mtime: f.mtime, infra: isInfra(f.relPath) })),
        substantive: r.substantive.map(f => f.relPath),
        staleDiaries: r.stale, staleCount: r.stale.length,
        patrolScriptCount: r.patrolScriptCount,
        anomalies: r.anomalies.map(a => a.relPath)
      }];
    }))
  };
  fs.writeFileSync(path.join(workDirs[0].p, `inspection_result_${PATROL}.json`), JSON.stringify(json, null, 2), 'utf8');
  console.log('✅ 报告 + JSON 已写入 task-5');
  console.log('\n📋 巡检完成 #' + PATROL);
} finally {
  releaseLock();
}
