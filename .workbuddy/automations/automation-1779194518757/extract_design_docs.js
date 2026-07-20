const fs = require('fs');
const path = require('path');

const amc = 'C:/Users/1/WorkBuddy/active_meta_cognition';
const apps = path.join(amc, 'apps');
const appsCoreServices = path.join(amc, 'apps', 'core', 'services');
const docs = path.join(amc, 'docs');

const results = {};

// 1. apps/core/services/ 设计文档
results.b3v2_designs = {};
if (fs.existsSync(appsCoreServices)) {
  const items = fs.readdirSync(appsCoreServices);
  for (const item of items) {
    if (item.endsWith('.md')) {
      const full = path.join(appsCoreServices, item);
      const stat = fs.statSync(full);
      results.b3v2_designs[item] = { size: stat.size, mtime: stat.mtime.toISOString() };
    }
  }
}

// 2. docs/knowledge/ 知识资产
results.knowledge = {};
const knowledgeDir = path.join(docs, 'knowledge');
if (fs.existsSync(knowledgeDir)) {
  for (const item of fs.readdirSync(knowledgeDir)) {
    if (item.endsWith('.md')) {
      const full = path.join(knowledgeDir, item);
      const stat = fs.statSync(full);
      results.knowledge[item] = { size: stat.size, mtime: stat.mtime.toISOString() };
    }
  }
}

// 3. 设计文档(design_*.md)
results.designs = {};
for (const dir of [amc, apps, appsCoreServices]) {
  if (!fs.existsSync(dir)) continue;
  for (const item of fs.readdirSync(dir)) {
    if (item.startsWith('design_') && item.endsWith('.md')) {
      const full = path.join(dir, item);
      const stat = fs.statSync(full);
      results.designs[path.relative(amc, full)] = { size: stat.size, mtime: stat.mtime.toISOString() };
    }
  }
}

// 4. apps/core/ 整体结构
if (fs.existsSync(path.join(apps, 'core'))) {
  results.core = {};
  for (const item of fs.readdirSync(path.join(apps, 'core'))) {
    const full = path.join(apps, 'core', item);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) {
      results.core[item] = 'directory';
    } else {
      results.core[item] = { size: stat.size, mtime: stat.mtime.toISOString() };
    }
  }
}

console.log(JSON.stringify(results, null, 2));
