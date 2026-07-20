const fs = require('fs');
const path = require('path');

var today = '2026-05-24';
var r = '';
r += '='.repeat(60) + '\n';
r += '  工作空间持久化巡检报告  ' + today + ' 17:00\n';
r += '='.repeat(60) + '\n\n';

// ===== 1. active_meta_cognition path check =====
r += '## 1. active_meta_cognition — 路径异常\n\n';
var amc = 'C:/Users/1/WorkBuddy/active_meta_cognition';
var memWL = path.join(amc, '.workbuddy/memory/MEMORY.md');
var memW = path.join(amc, '.workbuddy/memory/MEMORY.md');
r += '- .workbuddy/memory/MEMORY.md: ' + (fs.existsSync(memWL) ? 'EXISTS ' + fs.statSync(memWL).size + 'B' : 'MISSING') + '\n';
r += '- .workbuddy/memory/MEMORY.md: ' + (fs.existsSync(memW) ? 'EXISTS ' + fs.statSync(memW).size + 'B' : 'MISSING') + '\n';

// List .py files modified >= 2026-05-23
var newPy = [];
function walkPy(dir, depth) {
  if (depth > 4) return;
  try {
    var es = fs.readdirSync(dir, {withFileTypes:true});
    for (var i = 0; i < es.length; i++) {
      var e = es[i];
      if (e.name === 'node_modules' || e.name === '__pycache__' || e.name === '.git') continue;
      var full = path.join(dir, e.name);
      if (e.isDirectory()) { walkPy(full, depth+1); }
      else if (e.name.endsWith('.py')) {
        var st = fs.statSync(full);
        if (st.mtime.toISOString().slice(0,10) >= '2026-05-23') {
          newPy.push(path.relative(amc, full) + ' [' + st.mtime.toISOString().slice(0,10) + ']');
        }
      }
    }
  } catch(e) {}
}
walkPy(amc, 0);
r += '- .py files changed since 2026-05-23 (' + newPy.length + '):\n';
for (var j = 0; j < Math.min(newPy.length, 20); j++) { r += '  - ' + newPy[j] + '\n'; }
if (newPy.length > 20) r += '  - ... and ' + (newPy.length - 20) + ' more\n';
r += '\n';

// ===== 2. fw 8ii — future-dated file =====
r += '## 2. fw 8ii — 异常文件\n\n';
var fw8ii = 'C:/Users/1/Desktop/fw 8ii';
var futureFile = path.join(fw8ii, '.workbuddy/memory/2026-05-25.md');
if (fs.existsSync(futureFile)) {
  var st2 = fs.statSync(futureFile);
  r += '- 2026-05-25.md: EXISTS (' + st2.size + 'B, mtime=' + st2.mtime.toISOString().slice(0,16) + ')\n';
  r += '  - WARNING: Future-dated diary file!\n';
  var content = fs.readFileSync(futureFile, 'utf8');
  r += '  - First 300 chars: ' + JSON.stringify(content.slice(0,300)) + '\n';
} else {
  r += '- 2026-05-25.md: does not exist (may have been deleted)\n';
}
r += '\n';

// ===== 3. task-5 — memory vs actual =====
r += '## 3. 2026-05-20-task-5 — 记忆文件 vs 实际文件\n\n';
var task5 = 'C:/Users/1/WorkBuddy/2026-05-20-task-5';
var memPath = path.join(task5, '.workbuddy/memory/MEMORY.md');
var memFileRefs = [];
if (fs.existsSync(memPath)) {
  var memContent = fs.readFileSync(memPath, 'utf8');
  // Extract backtick-quoted file references
  var re = /`([^`]+?\.(md|py|js))`/g;
  var m;
  while ((m = re.exec(memContent)) !== null) {
    memFileRefs.push(m[1]);
  }
  r += '- MEMORY.md 中引用的文件 (' + memFileRefs.length + ' 个):\n';
  for (var k = 0; k < memFileRefs.length; k++) {
    var f2 = memFileRefs[k];
    var fp = path.join(task5, f2);
    var exists = fs.existsSync(fp);
    r += '  - ' + f2 + ': ' + (exists ? 'OK' : 'MISSING') + '\n';
  }
} else {
  r += '- MEMORY.md 不存在，无法对比引用\n';
}

// Check .py implementation files
var pyFiles = [];
function walkPy2(dir, depth) {
  if (depth > 4) return;
  try {
    var es2 = fs.readdirSync(dir, {withFileTypes:true});
    for (var i2 = 0; i2 < es2.length; i2++) {
      var e2 = es2[i2];
      if (e2.name === 'node_modules' || e2.name === '__pycache__' || e2.name === '.git') continue;
      var full2 = path.join(dir, e2.name);
      if (e2.isDirectory()) { walkPy2(full2, depth+1); }
      else if (e2.name.endsWith('.py')) {
        pyFiles.push(path.relative(task5, full2));
      }
    }
  } catch(e2) {}
}
walkPy2(task5, 0);
r += '- 实际 .py 文件 (' + pyFiles.length + ' 个):\n';
if (pyFiles.length === 0) {
  r += '  - WARNING: 无任何 .py 实现文件！纯设计阶段。\n';
} else {
  for (var k2 = 0; k2 < pyFiles.length; k2++) { r += '  - ' + pyFiles[k2] + '\n'; }
}
r += '\n';

// ===== 4. active_meta_cognition — MEMORY.md content check =====
r += '## 4. active_meta_cognition — MEMORY.md 内容检查\n\n';
var amcMemPath = fs.existsSync(memWL) ? memWL : (fs.existsSync(memW) ? memW : null);
if (amcMemPath) {
  var amcContent = fs.readFileSync(amcMemPath, 'utf8');
  r += '- 文件: ' + path.relative(amc, amcMemPath) + ' (' + (amcContent.length/1024).toFixed(1) + ' KB)\n';
  r += '- 行数: ' + amcContent.split('\n').length + '\n';
  if (amcContent.includes(today)) {
    r += '- OK: 今日日期 ' + today + ' 已在 MEMORY.md 中\n';
  } else {
    r += '- WARNING: 今日日期 ' + today + ' 未在 MEMORY.md 中，可能需要更新\n';
  }
} else {
  r += '- ERROR: 两个路径均未找到 MEMORY.md\n';
}
r += '\n';

// ===== 5. fw 8ii — MEMORY.md content check =====
r += '## 5. fw 8ii — MEMORY.md 内容检查\n\n';
var fwMemPath = path.join(fw8ii, '.workbuddy/memory/MEMORY.md');
if (fs.existsSync(fwMemPath)) {
  var fwContent = fs.readFileSync(fwMemPath, 'utf8');
  r += '- 文件: .workbuddy/memory/MEMORY.md (' + (fwContent.length/1024).toFixed(1) + ' KB)\n';
  r += '- 行数: ' + fwContent.split('\n').length + '\n';
  if (fwContent.includes(today)) {
    r += '- OK: 今日日期 ' + today + ' 已在 MEMORY.md 中\n';
  } else {
    r += '- WARNING: 今日日期 ' + today + ' 未在 MEMORY.md 中，可能需要更新\n';
  }
  if (fwContent.includes('2026-05-25')) {
    r += '- WARNING: MEMORY.md 中引用了 2026-05-25.md（未来日期）\n';
  }
} else {
  r += '- ERROR: MEMORY.md 不存在\n';
}
r += '\n';

// ===== 6. Summary =====
r += '## 6. 巡检总结\n\n';
r += '| 项目 | MEMORY.md | 今日日记 | 状态 |\n';
r += '|--------|-----------|----------|------|\n';

var t5mem = fs.existsSync(path.join(task5, '.workbuddy/memory/MEMORY.md'));
var t5diary = fs.existsSync(path.join(task5, '.workbuddy/memory/2026-05-24.md'));
r += '| task-5 | ' + (t5mem?'OK':'MISSING') + ' | ' + (t5diary?'OK':'MISSING') + ' | ' + (pyFiles.length===0?'WARNING 无.py实现':'') + ' |\n';

var amcMem = fs.existsSync(memWL) || fs.existsSync(memW);
var amcDiary = fs.existsSync(path.join(amc, '.workbuddy/memory/2026-05-24.md')) || fs.existsSync(path.join(amc, '.workbuddy/memory/2026-05-24.md'));
r += '| active_meta_cognition | ' + (amcMem?'OK (path anomaly)':'MISSING') + ' | ' + (amcDiary?'OK':'MISSING') + ' | WARNING MEMORY.md 路径为 .workbuddy |\n';

var fwMem = fs.existsSync(fwMemPath);
var fwDiary = fs.existsSync(path.join(fw8ii, '.workbuddy/memory/2026-05-24.md'));
var fwFuture = fs.existsSync(futureFile);
r += '| fw 8ii | ' + (fwMem?'OK':'MISSING') + ' | ' + (fwDiary?'OK':'MISSING') + ' | ' + (fwFuture?'ERROR 2026-05-25.md 未来文件':'') + ' |\n';

r += '\n---\n\n';
r += '## 7. 建议行动\n\n';
r += '1. **active_meta_cognition**: 确认 MEMORY.md 应该用 `.workbuddy` 还是 `.workbuddy`，统一路径\n';
r += '2. **fw 8ii**: 调查 `2026-05-25.md` 来源（mtime=2026-05-23，可能是系统时间错误）\n';
r += '3. **task-5**: 设计阶段已完成，考虑同步实现进度到 MEMORY.md\n';
r += '4. 所有项目: 运行 conversation_search 补充今日对话记录到 `.workbuddy/memory/conversations/`\n';

var outPath = 'C:/Users/1/WorkBuddy/2026-05-20-task-5/.workbuddy/automations/automation-1779194518757/inspection_report_' + today + '.md';
fs.writeFileSync(outPath, r, 'utf8');
console.log(r);
console.log('=== Report saved to: ' + outPath + ' ===');
