const { execSync } = require('child_process');

function callMc(tool, args) {
  const json = JSON.stringify(args);
  const escaped = json.replace(/"/g, '\\"');
  try {
    const result = execSync(`mcporter call tencent-docs ${tool} --args "${escaped}"`, {
      shell: 'cmd.exe', encoding: 'utf8', maxBuffer: 50 * 1024 * 1024, timeout: 30000
    });
    return JSON.parse(result);
  } catch (e) {
    console.error(`mcporter error (${tool}):`, e.message);
    return null;
  }
}

// Check doc state
const info = callMc('manage.query_file_info', { file_id: 'LpoXmiLedEBK' });
console.log('=== Doc Info ===');
console.log(JSON.stringify(info, null, 2));

// Get last position
const lastPos = callMc('doc.get_last_operable_pos', { file_id: 'LpoXmiLedEBK' });
console.log('\n=== Last Position ===');
console.log(JSON.stringify(lastPos, null, 2));

// Check if PolicySync content exists by searching
const findResult = callMc('doc.find', { file_id: 'LpoXmiLedEBK', text: 'PolicySyncService' });
console.log('\n=== Find "PolicySyncService" ===');
console.log(JSON.stringify(findResult, null, 2));
