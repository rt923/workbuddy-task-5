const fs = require('fs');
const path = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\COLLAB_STATE.json';
try {
  const data = JSON.parse(fs.readFileSync(path, 'utf8'));
  console.log('round:', data.round);
  console.log('updatedAt:', data.updatedAt);
  console.log('lastUpdate:', data.lastUpdate);
  console.log('lastRoundTime:', data.lastRoundTime);
  console.log('---top 30 keys---');
  console.log(Object.keys(data).slice(0, 30).join(','));
  if (data.sync_points) {
    console.log('sync_points len:', data.sync_points.length);
    if (data.sync_points.length > 0) {
      const last = data.sync_points[data.sync_points.length - 1];
      console.log('last sync_point:', JSON.stringify(last).slice(0, 500));
    }
  }
  if (data.completed) {
    console.log('completed len:', data.completed.length);
    if (data.completed.length > 0) {
      const last = data.completed[data.completed.length - 1];
      console.log('last completed:', JSON.stringify(last).slice(0, 500));
    }
  }
  if (data.pending) {
    console.log('pending len:', Array.isArray(data.pending) ? data.pending.length : typeof data.pending);
  }
} catch(e) {
  console.log('ERROR:', e.message);
}
