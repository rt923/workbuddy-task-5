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

// Read content from position 65500 to 72000 (cover all PolicySync insertion range)
const content = callMc('get_content', { file_id: 'LpoXmiLedEBK' });
if (content && content.content) {
  // Find PolicySyncService detailed design section
  const text = content.content;
  const idx = text.indexOf('PolicySyncService 详细设计（Stage 3-4）');
  if (idx >= 0) {
    // Print 8000 chars from that point
    console.log(text.substring(idx, idx + 8000));
  } else {
    console.log('PolicySyncService section NOT FOUND in full content');
    // Print last 2000 chars
    console.log('\n=== Last 2000 chars ===');
    console.log(text.substring(Math.max(0, text.length - 2000)));
  }
} else {
  console.log('Failed to get content');
}
