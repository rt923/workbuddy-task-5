const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const FILE_PATH = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\apps\\core\\services\\POLICY_SYNC_SERVICE_DESIGN.md';
const FILE_ID = 'LpoXmiLedEBK';

// Read file and convert to base64
const content = fs.readFileSync(FILE_PATH, 'utf8');
const base64 = Buffer.from(content).toString('base64');
console.log(`File: ${content.length} chars, base64: ${base64.length} chars`);

// Split base64 into SMALL chunks (2000 chars - safe for cmd.exe)
const CHUNK_SIZE = 2000;
const chunks = [];
for (let i = 0; i < base64.length; i += CHUNK_SIZE) {
  chunks.push(base64.slice(i, i + CHUNK_SIZE));
}
console.log(`Split into ${chunks.length} chunks (${CHUNK_SIZE} chars each)`);

// Get document end position
function getLastPos() {
  const args = JSON.stringify({ file_id: FILE_ID, mask: '2' });
  const escaped = args.replace(/"/g, '\\"');
  try {
    const result = execSync(
      `mcporter call tencent-docs doc.get_last_operable_pos --args "${escaped}"`,
      { shell: 'cmd.exe', encoding: 'utf8', maxBuffer: 50*1024*1024, timeout: 30000 }
    );
    const parsed = JSON.parse(result);
    console.log('Last pos:', parsed.position, '(version', parsed.version, ')');
    return parsed.position;
  } catch(e) {
    console.error('get_last_operable_pos failed:', e.message.substring(0, 300));
    return -1;
  }
}

// Insert a SINGLE base64 chunk at end of doc (index=-1 = append)
// BUT: the issue is index:-1 may not work. Instead use actual position.
// Actually from Round 35 success: index:-1 DOES work for append.
// The real issue was command line too long. With 2000-char base64 chunks it should be fine.
function insertChunkBase64(b64, attempt) {
  // Always append to end - index=-1
  const args = JSON.stringify({
    file_id: FILE_ID,
    index: -1,
    base64_markdown: b64
  });
  // Check total command length
  const cmd = `mcporter call tencent-docs doc.insert_markdown --args "${args.replace(/"/g, '\\"')}"`;
  if (cmd.length > 8000) {
    console.error(`Command too long: ${cmd.length} chars, need smaller chunk`);
    return false;
  }
  const escaped = args.replace(/"/g, '\\"');
  try {
    const result = execSync(
      `mcporter call tencent-docs doc.insert_markdown --args "${escaped}"`,
      { shell: 'cmd.exe', encoding: 'utf8', maxBuffer: 50*1024*1024, timeout: 60000 }
    );
    console.log(`  Chunk inserted OK (attempt ${attempt})`);
    return true;
  } catch(e) {
    const msg = e.message.substring(0, 400);
    console.error(`  Chunk failed (attempt ${attempt}):`, msg);
    return false;
  }
}

async function main() {
  // Insert chunks one by one
  let consecutiveFailures = 0;
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    console.log(`Inserting chunk ${i+1}/${chunks.length} (${chunk.length} base64 chars)...`);
    
    let ok = insertChunkBase64(chunk, 1);
    if (!ok) {
      // Try splitting this chunk further
      console.log(`  Retrying chunk ${i+1} with sub-chunks...`);
      const SUB_SIZE = 1000;
      let subOk = true;
      for (let j = 0; j < chunk.length; j += SUB_SIZE) {
        const sub = chunk.slice(j, j + SUB_SIZE);
        const subArgs = JSON.stringify({
          file_id: FILE_ID,
          index: -1,
          base64_markdown: sub
        });
        const subEscaped = subArgs.replace(/"/g, '\\"');
        try {
          execSync(
            `mcporter call tencent-docs doc.insert_markdown --args "${subEscaped}"`,
            { shell: 'cmd.exe', encoding: 'utf8', maxBuffer: 50*1024*1024, timeout: 60000 }
          );
        } catch(e2) {
          console.error(`  Sub-chunk failed at offset ${j}:`, e2.message.substring(0, 200));
          subOk = false;
          break;
        }
      }
      ok = subOk;
    }
    
    if (ok) {
      consecutiveFailures = 0;
    } else {
      consecutiveFailures++;
      if (consecutiveFailures >= 3) {
        console.error('3 consecutive failures, stopping.');
        break;
      }
    }
    
    // Small delay between chunks
    await new Promise(r => setTimeout(r, 500));
  }
  
  console.log('Done!');
}

main().catch(console.error);
