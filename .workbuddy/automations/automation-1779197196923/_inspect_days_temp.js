const fs = require('fs');
const convDir = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\.workbuddy\\memory\\conversations\\';
const stat = fs.statSync(convDir + '2026-05-25.md');
const mt = stat.mtime;
console.log('Last conv file mtime:', mt.toISOString());
const now = new Date();
const days = Math.floor((now - mt) / 86400000);
console.log('Days since last conv file:', days);
// Check last daily log
const memDir = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\.workbuddy\\memory\\';
const all = fs.readdirSync(memDir).filter(f => /^\d{4}-\d{2}-\d{2}\.md$/.test(f)).sort();
console.log('Latest daily log:', all[all.length-1]);
const stat2 = fs.statSync(memDir + all[all.length-1]);
console.log('Latest log mtime:', stat2.mtime.toISOString());
const days2 = Math.floor((now - stat2.mtime) / 86400000);
console.log('Days since latest log:', days2);
