const fs = require('fs');
const data = JSON.parse(fs.readFileSync('C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\COLLAB_STATE.json','utf8'));
console.log('last_handoff:', JSON.stringify(data.last_handoff).slice(0, 600));
console.log('---');
console.log('handoff_history len:', data.handoff_history ? data.handoff_history.length : 'n/a');
if (data.handoff_history && data.handoff_history.length > 0) {
  console.log('last handoff_history:', JSON.stringify(data.handoff_history[data.handoff_history.length-1]).slice(0,400));
}
console.log('---');
console.log('sessions:', JSON.stringify(data.sessions).slice(0, 800));
