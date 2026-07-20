const { execSync } = require('child_process');
const fs = require('fs');

// Read remaining content from local file
const fullContent = fs.readFileSync('apps/core/services/POLICY_SYNC_SERVICE_DESIGN.md', 'utf8');
const lines = fullContent.split('\n');

// Find the start of section 3.2 (line with "### 3.2")
let startIdx = -1;
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('### 3.2 `ModelQuantizer`')) {
    startIdx = i;
    break;
  }
}

if (startIdx === -1) {
  console.error('Could not find section 3.2');
  process.exit(1);
}

// Take from 3.2 to end of file
const remaining = lines.slice(startIdx).join('\n');
console.log(`Remaining content: ${remaining.length} chars, from line ${startIdx+1} to ${lines.length}`);

// Split into chunks of ~1200 chars (safe for base64 + cmd.exe)
const CHUNK_SIZE = 1200;
const chunks = [];
for (let i = 0; i < remaining.length; i += CHUNK_SIZE) {
  chunks.push(remaining.substring(i, i + CHUNK_SIZE));
}
console.log(`Split into ${chunks.length} chunks`);

// Call mcporter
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

// Get current position
const lastPos = callMc('doc.get_last_operable_pos', { file_id: 'LpoXmiLedEBK' });
if (!lastPos) {
  console.error('Failed to get last position');
  process.exit(1);
}

let currentIndex = lastPos.position;
let currentVersion = lastPos.version;
let successCount = 0;
let failCount = 0;
const MAX_CONSECUTIVE_FAILS = 3;
let consecutiveFails = 0;

console.log(`\nStarting insertion at position ${currentIndex}, version ${currentVersion}`);
console.log('---');

for (let i = 0; i < chunks.length; i++) {
  const chunk = chunks[i];
  const b64 = Buffer.from(chunk, 'utf8').toString('base64');
  
  console.log(`Chunk ${i+1}/${chunks.length}: ${chunk.length} chars → ${b64.length} base64`);
  
  const result = callMc('doc.insert_markdown', {
    file_id: 'LpoXmiLedEBK',
    index: currentIndex,
    base64_markdown: b64
  });
  
  if (result && result.trace_id) {
    successCount++;
    consecutiveFails = 0;
    // Get new position
    const newPos = callMc('doc.get_last_operable_pos', { file_id: 'LpoXmiLedEBK' });
    if (newPos) {
      currentIndex = newPos.position;
      currentVersion = newPos.version;
    }
    console.log(`  ✓ OK → pos ${currentIndex}, v${currentVersion}`);
  } else {
    failCount++;
    consecutiveFails++;
    console.log(`  ✗ FAIL (consecutive: ${consecutiveFails}/${MAX_CONSECUTIVE_FAILS})`);
    
    // Try to refresh position
    const newPos = callMc('doc.get_last_operable_pos', { file_id: 'LpoXmiLedEBK' });
    if (newPos) {
      currentIndex = newPos.position;
      currentVersion = newPos.version;
      console.log(`    Refreshed position: ${currentIndex}`);
    }
    
    if (consecutiveFails >= MAX_CONSECUTIVE_FAILS) {
      console.log(`\nStopped after ${MAX_CONSECUTIVE_FAILS} consecutive failures at chunk ${i+1}/${chunks.length}`);
      break;
    }
  }
}

console.log(`\n=== Summary ===`);
console.log(`Success: ${successCount}, Failed: ${failCount}, Total: ${chunks.length}`);
console.log(`Final position: ${currentIndex}, version: ${currentVersion}`);
