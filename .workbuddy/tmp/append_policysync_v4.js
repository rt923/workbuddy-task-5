const fs = require('fs');
const { execSync } = require('child_process');

const FILE_PATH = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\apps\\core\\services\\POLICY_SYNC_SERVICE_DESIGN.md';
const FILE_ID = 'LpoXmiLedEBK';

// Read file and convert to base64
const content = fs.readFileSync(FILE_PATH, 'utf8');
const base64 = Buffer.from(content).toString('base64');
console.log(`File: ${content.length} chars, base64: ${base64.length} chars`);

// Split base64 into SMALL chunks (1500 chars - safe for cmd.exe)  
const CHUNK_SIZE = 1500;
const chunks = [];
for (let i = 0; i < base64.length; i += CHUNK_SIZE) {
  chunks.push(base64.slice(i, i + CHUNK_SIZE));
}
console.log(`Split into ${chunks.length} base64 chunks (${CHUNK_SIZE} chars each)`);

// Get document end position  
function getLastPos() {
  const args = JSON.stringify({ file_id: FILE_ID });
  const escaped = args.replace(/"/g, '\\"');
  try {
    const result = execSync(
      `mcporter call tencent-docs doc.get_last_operable_pos --args "${escaped}"`,
      { shell: 'cmd.exe', encoding: 'utf8', maxBuffer: 50*1024*1024, timeout: 30000 }
    );
    const parsed = JSON.parse(result);
    console.log(`  Last pos: ${parsed.position}, version: ${parsed.version}`);
    return { position: parsed.position, version: parsed.version };
  } catch(e) {
    console.error('  get_last_operable_pos failed:', e.message.substring(0, 300));
    return null;
  }
}

// Insert a SINGLE base64 chunk at a SPECIFIC position
function insertChunk(b64, position, label) {
  const args = JSON.stringify({
    file_id: FILE_ID,
    index: position,
    base64_markdown: b64
  });
  const cmd = `mcporter call tencent-docs doc.insert_markdown --args "${args.replace(/"/g, '\\"')}"`;
  
  if (cmd.length > 7900) {
    console.error(`  [${label}] Command too long: ${cmd.length} chars`);
    return null;
  }
  
  try {
    const result = execSync(cmd, { shell: 'cmd.exe', encoding: 'utf8', maxBuffer: 50*1024*1024, timeout: 60000 });
    const parsed = JSON.parse(result);
    const newPos = parsed.last_index || parsed.position;
    console.log(`  [${label}] OK, new last_index: ${newPos}, version: ${parsed.new_version || parsed.version}`);
    return { last_index: newPos, version: parsed.new_version || parsed.version };
  } catch(e) {
    const msg = e.message.substring(0, 400);
    console.error(`  [${label}] FAILED:`, msg);
    return null;
  }
}

async function main() {
  // Step 1: Insert a small header first to get a valid position
  console.log('\n=== Step 1: Insert header ===');
  const headerArgs = JSON.stringify({
    file_id: FILE_ID,
    index: 66074,  // position after previous successful insert
    base64_markdown: Buffer.from('\n\n---\n\n## PolicySyncService 详细设计（Stage 3-4）\n\n').toString('base64')
  });
  const headerCmd = `mcporter call tencent-docs doc.insert_markdown --args "${headerArgs.replace(/"/g, '\\"')}"`;
  console.log(`  Header cmd length: ${headerCmd.length}`);
  
  let currentPos = 66074;
  
  try {
    const hdr = execSync(headerCmd, { shell: 'cmd.exe', encoding: 'utf8', maxBuffer: 50*1024*1024, timeout: 30000 });
    const h = JSON.parse(hdr);
    currentPos = h.last_index || h.position;
    console.log(`  Header inserted, new last_index: ${currentPos}, version: ${h.new_version}`);
  } catch(e) {
    console.error('  Header insert FAILED:', e.message.substring(0, 300));
    // Try with current position from getLastPos
    const posInfo = getLastPos();
    if (!posInfo) { console.error('  Cannot get position, aborting.'); return; }
    currentPos = posInfo.position;
    console.log(`  Retrying with position ${currentPos}...`);
  }
  
  // Step 2: Insert main content in small base64 chunks
  console.log(`\n=== Step 2: Inserting ${chunks.length} chunks at position ${currentPos} ===`);
  
  let consecutiveFailures = 0;
  for (let i = 0; i < chunks.length; i++) {
    const label = `${i+1}/${chunks.length}`;
    console.log(`  Inserting chunk ${label} (${chunks[i].length} base64 chars) at pos ${currentPos}...`);
    
    const result = insertChunk(chunks[i], currentPos, label);
    
    if (result) {
      consecutiveFailures = 0;
      currentPos = result.last_index;
      // Small delay
      await new Promise(r => setTimeout(r, 300));
    } else {
      consecutiveFailures++;
      console.error(`  Consecutive failures: ${consecutiveFailures}`);
      if (consecutiveFailures >= 3) {
        console.error('  3 consecutive failures, stopping.');
        break;
      }
      // Try getting fresh position
      const fresh = getLastPos();
      if (fresh) {
        currentPos = fresh.position;
        console.log(`  Retry with fresh position: ${currentPos}`);
      }
    }
  }
  
  console.log('\nDone!');
}

main().catch(console.error);
