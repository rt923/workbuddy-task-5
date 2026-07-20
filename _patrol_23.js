const fs = require('fs');
const path = require('path');

const workDirs = [
  'C:/Users/1/WorkBuddy/2026-05-20-task-5',
  'C:/Users/1/WorkBuddy/active_meta_cognition',
  'C:/Users/1/Desktop/fw 8ii'
];

const today = new Date().toISOString().slice(0,10);
const excludeDirs = new Set(['__pycache__', '.git', 'node_modules', '.workbuddy', '__pypackages__', 'rlhf_data', 'distill_v4_logits']);

function walkDir(dir, base, results) {
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!excludeDirs.has(entry.name)) {
          walkDir(path.join(dir, entry.name), base, results);
        }
      } else {
        const fullPath = path.join(dir, entry.name);
        try {
          const stat = fs.statSync(fullPath);
          results.push({
            rel: path.relative(base, fullPath).replace(/\\/g, '/'),
            size: stat.size,
            mtime: stat.mtime.toISOString().slice(0,10)
          });
        } catch(e) {}
      }
    }
  } catch(e) {}
}

const projectNames = ['task-5', 'active_meta_cognition', 'fw 8ii'];
const output = [];

for (let i = 0; i < workDirs.length; i++) {
  const wd = workDirs[i];
  const name = projectNames[i];
  const files = [];
  walkDir(wd, wd, files);
  files.sort((a, b) => b.mtime.localeCompare(a.mtime));

  const todayFiles = files.filter(f => f.mtime === today);

  // 近3日变更
  const recentChanges = [];
  for (let j = 1; j <= 3; j++) {
    const d = new Date();
    d.setDate(d.getDate() - j);
    const ds = d.toISOString().slice(0,10);
    const dayFiles = files.filter(f => f.mtime === ds);
    if (dayFiles.length > 0) {
      recentChanges.push({ date: ds, count: dayFiles.length, names: dayFiles.slice(0,5).map(f => f.rel) });
    }
  }

  // 文件类型
  const extMap = {};
  files.forEach(f => {
    const ext = path.extname(f.rel).toLowerCase() || 'no-ext';
    extMap[ext] = (extMap[ext] || 0) + 1;
  });

  output.push('');
  output.push('=== ' + name + ' ===');
  output.push('总文件数: ' + files.length);
  output.push('今日变更: ' + todayFiles.length + (todayFiles.length > 0 ? ' — ' + todayFiles.map(function(f){return f.rel}).join(', ') : ' — 无变更'));
  output.push('近3日变更:');
  if (recentChanges.length === 0) {
    output.push('  无');
  } else {
    recentChanges.forEach(function(rc) {
      output.push('  ' + rc.date + ': ' + rc.count + ' — ' + rc.names.join(', ') + (rc.count > 5 ? ' ...' : ''));
    });
  }
  output.push('文件类型: ' + Object.entries(extMap).sort(function(a,b){return b[1]-a[1]}).slice(0,8).map(function(e){return e[0]+':'+e[1]}).join(' | '));

  // COLLAB_STATE
  var collabPath = path.join(wd, 'COLLAB_STATE.json');
  if (fs.existsSync(collabPath)) {
    try {
      var cs = JSON.parse(fs.readFileSync(collabPath, 'utf8'));
      var lastHandoff = cs.last_handoff || cs.updated_at || 'N/A';
      output.push('COLLAB_STATE: last_handoff=' + lastHandoff);
    } catch(e) { output.push('COLLAB_STATE: 读取失败'); }
  }

  // 日记
  var memDir = path.join(wd, '.workbuddy', 'memory');
  if (fs.existsSync(memDir)) {
    var diaryFiles = fs.readdirSync(memDir).filter(function(f){ return f.endsWith('.md') && f !== 'MEMORY.md' }).sort();
    var oldest = diaryFiles[0];
    var newest = diaryFiles[diaryFiles.length - 1];
    output.push('日记范围: ' + (oldest || '无') + ' ~ ' + (newest || '无') + ' (' + diaryFiles.length + '个)');
    if (oldest) {
      var oldDate = oldest.replace('.md','');
      var diff = Math.floor((new Date(today) - new Date(oldDate)) / 86400000);
      output.push('最旧日记: ' + oldest + ' (' + diff + '天前)' + (diff >= 30 ? ' ⚠️ 超过30天需归档' : diff >= 25 ? ' ⚠️ 接近30天' : ''));
    }
    var todayDiary = today + '.md';
    output.push('今日日记: ' + (diaryFiles.includes(todayDiary) ? '✅ 存在' : '❌ 缺失'));
  }

  // 项目特有检查
  if (name === 'task-5') {
    var subchunk = files.filter(function(f){ return f.rel.startsWith('subchunk_') });
    var nestedUsers = files.filter(function(f){ return f.rel.startsWith('Users/') });
    if (subchunk.length > 0) output.push('⚠️ subchunk残留: ' + subchunk.map(function(f){return f.rel+'('+f.size+'B)'}).join(', '));
    if (nestedUsers.length > 0) output.push('⚠️ 嵌套Users目录: ' + nestedUsers.map(function(f){return f.rel+'('+f.size+'B)'}).join(', '));
  }
  if (name === 'fw 8ii') {
    var patrol = files.filter(function(f){ return path.basename(f.rel).startsWith('_patrol_') });
    output.push('巡检脚本累计: ' + patrol.length + '个');
  }
  if (name === 'active_meta_cognition') {
    var pyFiles = files.filter(function(f){ return f.rel.endsWith('.py') });
    output.push('Python文件: ' + pyFiles.length + '个');
  }
}

console.log(output.join('\n'));
