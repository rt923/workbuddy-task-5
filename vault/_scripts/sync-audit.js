#!/usr/bin/env node
'use strict';
/*
 * sync-audit.js — 審計追蹤層冪等同步腳本 (Node.js, UTF-8)
 *
 * 單向同步（源 -> _audit 唯讀鏡像），隨同步原子重算 _dashboards。
 * 設計評審見同目錄上層 審計追蹤層設計評審_ArchQ.md：
 *   P0-1 數據契約（frontmatter）  P0-2 唯讀鏡像（源真相源）
 *   P0-3 事件時間分片            P1-1 提案↔閘口雙向ID
 *   P1-2 看板原子重算            P2  Node/UTF-8 跨平台
 *
 * 用法:
 *   node sync-audit.js -Source <meta-peg-agent根目錄> [-Dest <vault根目錄>] [--dry-run]
 *
 *   -Source  源根目錄，其下須有 logs/ drafts/ fix_reports/
 *   -Dest    vault 根目錄（默認: 本腳本所在 vault/），其下寫 _audit/ 與 _dashboards/
 *   --dry-run 只打印將執行的操作，不落盤
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function parseArgs(argv) {
  const a = { Source: null, Dest: null, dryRun: false };
  for (let i = 2; i < argv.length; i++) {
    const t = argv[i];
    if (t === '--dry-run' || t === '-n') a.dryRun = true;
    else if (t === '-Source') a.Source = argv[++i];
    else if (t === '-Dest') a.Dest = argv[++i];
    else if (t.startsWith('-Source=')) a.Source = t.slice(8);
    else if (t.startsWith('-Dest=')) a.Dest = t.slice(6);
  }
  return a;
}

function ensureDir(d) { fs.mkdirSync(d, { recursive: true }); }

function sha8(s) { return crypto.createHash('sha256').update(s, 'utf8').digest('hex').slice(0, 8); }

// 極簡 YAML frontmatter 解析（僅支援扁平 key: value）
function parseFrontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { data: {}, body: text };
  const data = {};
  m[1].split(/\r?\n/).forEach(line => {
    const mm = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (mm) {
      let v = mm[2].trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      data[mm[1]] = v;
    }
  });
  return { data, body: m[2] };
}

function makeCtx(destRoot, dryRun) {
  return {
    destRoot, dryRun, now: new Date().toISOString(),
    stats: { copied: 0, skipped: 0, wouldCopy: 0, errors: 0 },
    report: [], synced: [],
  };
}

// 單層同步：讀源 -> 映射目標 -> 冪等寫入（已存在則跳過，不覆蓋）
function syncLayer(sourceDir, destDir, mapper, ctx, layerName) {
  if (!fs.existsSync(sourceDir)) {
    ctx.report.push(`SKIP ${layerName}: 源目錄不存在 -> ${sourceDir}`);
    return;
  }
  ensureDir(destDir);
  let files;
  try { files = fs.readdirSync(sourceDir).filter(f => f.endsWith('.md')); }
  catch (e) { ctx.report.push(`ERROR ${layerName}: ${e.message}`); ctx.stats.errors++; return; }
  for (const f of files) {
    const srcPath = path.join(sourceDir, f);
    let content;
    try { content = fs.readFileSync(srcPath, 'utf8'); }
    catch (e) { ctx.report.push(`ERROR 讀 ${f}: ${e.message}`); ctx.stats.errors++; continue; }
    const { data } = parseFrontmatter(content);
    let target;
    try { target = mapper(f, data, ctx); }
    catch (e) { ctx.report.push(`SKIP ${f}: ${e.message}`); ctx.stats.skipped++; continue; }
    if (!target) { ctx.stats.skipped++; continue; }
    const outDir = path.join(destDir, target.relDir);
    ensureDir(outDir);
    const outPath = path.join(outDir, target.fileName);
    const rel = path.relative(ctx.destRoot, outPath);
    if (fs.existsSync(outPath)) {
      ctx.stats.skipped++;
      ctx.report.push(`SKIP ${target.fileName} (已存在) -> ${rel}`);
      continue;
    }
    if (ctx.dryRun) {
      ctx.stats.wouldCopy++;
      ctx.report.push(`WOULD COPY ${target.fileName} -> ${rel}`);
    } else {
      try { fs.writeFileSync(outPath, content, 'utf8'); }
      catch (e) { ctx.report.push(`ERROR 寫 ${target.fileName}: ${e.message}`); ctx.stats.errors++; continue; }
      ctx.stats.copied++;
      ctx.report.push(`COPY ${target.fileName} -> ${rel}`);
      ctx.synced.push({ layer: layerName, file: target.fileName });
    }
  }
}

// --- 三層 mapper（含數據契約校驗）---

function gateMapper(f, data, ctx) {
  const outcome = (data.outcome || '').toUpperCase();
  if (outcome !== 'PASS' && outcome !== 'REJECT')
    throw new Error('frontmatter 缺 outcome(PASS|REJECT)');
  const ts = data.ts_event;
  if (!ts || !/^\d{4}-\d{2}/.test(ts))
    throw new Error('frontmatter 缺 ts_event(YYYY-MM...)');
  const month = ts.slice(0, 7);                       // P0-3: 按事件時間分片，非同步時間
  const hash = sha8(`${outcome}|${ts}|${data.rule_id || ''}|${data.source_hash || f}`);
  return { relDir: month, fileName: `gate-${outcome}-${hash}.md` };
}

function proposalMapper(f, data, ctx) {
  const pid = data.proposal_id || f.replace(/\.md$/, '');     // P1-1: 需 proposal_id
  if (!data.proposal_id) ctx.report.push(`WARN ${f}: 缺 proposal_id，回退用文件名`);
  return { relDir: '', fileName: `${pid}.md` };
}

function fixMapper(f, data, ctx) {
  const fid = data.fix_id || f.replace(/\.md$/, '');          // P1-1: 需 fix_id
  if (!data.fix_id) ctx.report.push(`WARN ${f}: 缺 fix_id，回退用文件名`);
  return { relDir: '', fileName: `${fid}.md` };
}

// 重建 _index.md（掃描實際文件，冪等；_audit 為唯讀鏡像，不追溯源刪除）
function rebuildIndex(dir, ctx) {
  if (!fs.existsSync(dir)) return;
  const entries = [];
  const walk = (d, prefix) => {
    for (const f of fs.readdirSync(d)) {
      const fp = path.join(d, f);
      const st = fs.statSync(fp);
      if (st.isDirectory()) { if (f !== '_index.md') walk(fp, prefix ? prefix + '/' + f : f); }
      else if (f.endsWith('.md') && f !== '_index.md') {
        const { data } = parseFrontmatter(fs.readFileSync(fp, 'utf8'));
        entries.push({ rel: prefix ? prefix + '/' + f : f, data });
      }
    }
  };
  walk(dir, '');
  entries.sort((a, b) => a.rel.localeCompare(b.rel));
  let md = `# 索引\n\n> 自動生成 · generated_at: ${ctx.now}\n\n`;
  if (!entries.length) md += '_（暫無條目，等待同步）_\n';
  for (const e of entries) {
    const meta = Object.entries(e.data).map(([k, v]) => `${k}=${v}`).join(' | ');
    md += `- [${e.rel}](./${e.rel})${meta ? ' — ' + meta : ''}\n`;
  }
  const idxPath = path.join(dir, '_index.md');
  if (ctx.dryRun) ctx.report.push(`WOULD WRITE _index.md (${entries.length} 條) <- ${path.relative(ctx.destRoot, dir)}`);
  else fs.writeFileSync(idxPath, md, 'utf8');
}

function collectEvents(dir, out) {
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir)) {
    const fp = path.join(dir, f);
    const st = fs.statSync(fp);
    if (st.isDirectory()) collectEvents(fp, out);
    else if (f.endsWith('.md') && f !== '_index.md') {
      const { data } = parseFrontmatter(fs.readFileSync(fp, 'utf8'));
      if (data.outcome) out.push({ outcome: data.outcome.toUpperCase(), ts_event: data.ts_event || '', rule_id: data.rule_id || 'unknown' });
    }
  }
}

// 原子重算 _dashboards（與同步同一步驟，標 generated_at，零漂移）
function buildDashboards(ctx) {
  const auditDir = path.join(ctx.destRoot, '_audit');
  const geDir = path.join(auditDir, '_gate-events');
  const events = [];
  collectEvents(geDir, events);
  const total = events.length;
  const pass = events.filter(e => e.outcome === 'PASS').length;
  const reject = total - pass;
  const passRate = total ? (pass / total * 100).toFixed(1) + '%' : 'N/A';

  const byMonth = {}, byRule = {};
  for (const e of events) {
    const m = (e.ts_event || '').slice(0, 7) || 'unknown';
    byMonth[m] = byMonth[m] || { pass: 0, reject: 0 };
    byRule[e.rule_id] = byRule[e.rule_id] || { pass: 0, reject: 0 };
    if (e.outcome === 'PASS') { byMonth[m].pass++; byRule[e.rule_id].pass++; }
    else { byMonth[m].reject++; byRule[e.rule_id].reject++; }
  }

  let trends = `# 閘門趨勢 gate-trends\n\n> 自動生成 · generated_at: ${ctx.now}\n\n`;
  trends += `## 總覽\n\n- 事件總數: ${total}\n- PASS: ${pass}\n- REJECT: ${reject}\n- 通過率: ${passRate}\n\n`;
  trends += `## 按月分佈\n\n| 月份 | PASS | REJECT | 通過率 |\n|------|------|--------|--------|\n`;
  Object.keys(byMonth).sort().forEach(m => {
    const r = byMonth[m];
    const rate = (r.pass + r.reject) ? (r.pass / (r.pass + r.reject) * 100).toFixed(1) + '%' : 'N/A';
    trends += `| ${m} | ${r.pass} | ${r.reject} | ${rate} |\n`;
  });
  trends += `\n## 按規則分佈（攔截分佈）\n\n| 規則 | PASS | REJECT |\n|------|------|--------|\n`;
  Object.keys(byRule).sort().forEach(r => {
    trends += `| ${r} | ${byRule[r].pass} | ${byRule[r].reject} |\n`;
  });

  const proposalsDir = path.join(auditDir, '_proposals');
  const fixDir = path.join(auditDir, '_fix-reports');
  const countMd = d => fs.existsSync(d) ? fs.readdirSync(d).filter(f => f.endsWith('.md') && f !== '_index.md').length : 0;
  const propCount = countMd(proposalsDir);
  const fixCount = countMd(fixDir);
  const recentRejects = events.filter(e => e.outcome === 'REJECT').slice(-5).map(e => `- ${e.ts_event} / ${e.rule_id}`).join('\n') || '_（無）_';

  let posture = `# 安全態勢 safety-posture\n\n> 自動生成 · generated_at: ${ctx.now}\n\n`;
  posture += `## 總覽\n\n- 閘口事件總數: ${total}（通過率 ${passRate}）\n- 待審/在冊提案: ${propCount}\n- 修復報告: ${fixCount}\n\n`;
  posture += `## 近期 REJECT（最近 5）\n\n${recentRejects}\n\n`;
  posture += `## 態勢判讀\n\n`;
  if (reject === 0 && total > 0) posture += `- 暫無攔截，閘門處於放行狀態。\n`;
  else if (total === 0) posture += `- 尚無閘口數據，等待首次同步。\n`;
  else posture += `- 攔截率 ${((reject / total) * 100).toFixed(1)}%，請關注高頻 REJECT 規則。\n`;

  const dashDir = path.join(auditDir, '_dashboards');
  ensureDir(dashDir);
  if (ctx.dryRun) {
    ctx.report.push(`WOULD WRITE _dashboards/gate-trends.md + safety-posture.md`);
  } else {
    fs.writeFileSync(path.join(dashDir, 'gate-trends.md'), trends, 'utf8');
    fs.writeFileSync(path.join(dashDir, 'safety-posture.md'), posture, 'utf8');
  }
}

function main() {
  const args = parseArgs(process.argv);
  if (!args.Source) {
    console.error('用法: node sync-audit.js -Source <meta-peg-agent根> [-Dest <vault根>] [--dry-run]');
    process.exit(2);
  }
  const destRoot = args.Dest ? path.resolve(args.Dest) : path.resolve(__dirname, '..');
  const ctx = makeCtx(destRoot, args.dryRun);
  const srcRoot = path.resolve(args.Source);

  console.log(`源: ${srcRoot}`);
  console.log(`目標 vault: ${destRoot}`);
  console.log(`模式: ${ctx.dryRun ? 'DRY-RUN（不落盤）' : '執行'}\n`);

  const auditDir = path.join(destRoot, '_audit');
  syncLayer(path.join(srcRoot, 'logs'), path.join(auditDir, '_gate-events'), gateMapper, ctx, 'gate-events');
  syncLayer(path.join(srcRoot, 'drafts'), path.join(auditDir, '_proposals'), proposalMapper, ctx, 'proposals');
  syncLayer(path.join(srcRoot, 'fix_reports'), path.join(auditDir, '_fix-reports'), fixMapper, ctx, 'fix-reports');

  for (const sub of ['_gate-events', '_proposals', '_fix-reports']) {
    rebuildIndex(path.join(auditDir, sub), ctx);
  }
  buildDashboards(ctx);

  const r = ctx.stats;
  console.log(`\n==== 同步報告 ====`);
  console.log(ctx.report.join('\n'));
  console.log(`\n統計: 新增=${r.copied} 跳過=${r.skipped} 將新增=${r.wouldCopy} 錯誤=${r.errors}`);
  if (ctx.dryRun) console.log('（DRY-RUN 完成，未寫入任何文件）');
  else console.log('（同步 + 看板重算完成）');
  process.exit(ctx.stats.errors ? 1 : 0);
}

main();
