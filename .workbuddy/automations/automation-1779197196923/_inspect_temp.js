const fs = require('fs');
const convDir = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\.workbuddy\\memory\\conversations\\';
const today = new Date();
const yyyy = today.getFullYear();
const mm = String(today.getMonth()+1).padStart(2,'0');
const dd = String(today.getDate()).padStart(2,'0');
const todayFile = yyyy + '-' + mm + '-' + dd + '.md';
console.log('Today:', todayFile);
try {
  const files = fs.readdirSync(convDir);
  console.log('---ALL CONVERSATION FILES---');
  files.forEach(f => {
    const stat = fs.statSync(convDir + f);
    console.log(f, '|', stat.size, 'bytes');
  });
  console.log('---');
  console.log('todayFile exists:', files.includes(todayFile));
} catch(e) {
  console.log('ERROR:', e.message);
}
