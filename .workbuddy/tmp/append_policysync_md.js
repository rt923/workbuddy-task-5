const fs = require('fs');
const { execSync } = require('child_process');

const FILE_ID = 'LpoXmiLedEBK';
const DESIGN_PATH = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\apps\\core\\services\\POLICY_SYNC_SERVICE_DESIGN.md';

// Read the design doc
const md = fs.readFileSync(DESIGN_PATH, 'utf8');
console.log(`Design doc: ${md.length} chars`);

// Split into chunks by SECTION headers to preserve Markdown structure
// Each chunk should be ~1500 chars of markdown (safe for cmd.exe)
const CHUNK_SIZE = 1500;
const chunks = [];
let current = '';
// Split at ## headers to keep sections together when possible
const lines = md.split('\n');
for (const line of lines) {
  if (line.startsWith('## ') && current.length > CHUNK_SIZE * 0.8) {
    // Start new chunk at section boundary
    chunks.push(current);
    current = line + '\n';
  } else {
    current += line + '\n';
  }
}
if (current) chunks.push(current);

// Merge small trailing chunks
const merged = [];
let buf = '';
for (const c of chunks) {
  buf += c;
  if (buf.length > CHUNK_SIZE) {
    merged.push(buf);
    buf = '';
  }
}
if (buf) merged.push(buf);
chunks.length = 0;
chunks.push(...merged);

console.log(`Split into ${chunks.length} markdown chunks (preserving section boundaries)`);
for (let i = 0; i < Math.min(3, chunks.length); i++) {
  console.log(`  Chunk ${i+1}: ${chunks[i].length} chars, starts: ${chunks[i].substring(0,60).replace(/\n/g, '\\n')}...`);
}

// Get last position from doc
function getLastPos() {
  const args = JSON.stringify({ file_id: FILE_ID });
  const escaped = args.replace(/"/g, '\\"');
  try {
    const r = execSync(
      `mcporter call tencent-docs doc.get_last_operable_pos --args "${escaped}"`,
      { shell: 'cmd.exe', encoding: 'utf8', maxBuffer: 50*1024*1024, timeout: 30000 }
    );
    const p = JSON.parse(r);
    console.log(`  Last pos: ${p.position}, version: ${p.version}`);
    return p.position;
  } catch(e) {
    console.error('  get_last_operable_pos failed:', e.message.substring(0, 200));
    return -1;
  }
}

// Insert a Markdown chunk at a specific position
function insertChunkMd(markdown, position, label) {
  const args = JSON.stringify({
    file_id: FILE_ID,
    index: position,
    markdown: markdown
  });
  // Check total command length
  const cmd = `mcporter call tencent-docs doc.insert_markdown --args "${args.replace(/"/g, '\\"')}"`;
  if (cmd.length > 7900) {
    console.error(`  [${label}] Command too long: ${cmd.length} chars - need smaller chunk`);
    return -1;
  }
  const escaped = args.replace(/"/g, '\\"');
  try {
    const r = execSync(
      `mcporter call tencent-docs doc.insert_markdown --args "${escaped}"`,
      { shell: 'cmd.exe', encoding: 'utf8', maxBuffer: 50*1024*1024, timeout: 60000 }
    );
    const parsed = JSON.parse(r);
    const newPos = parsed.last_index || parsed.position;
    console.log(`  [${label}] OK, new last_index: ${newPos}, version: ${parsed.version || '?'}`);
    return newPos;
  } catch(e) {
    const msg = e.message.substring(0, 300);
    console.error(`  [${label}] FAILED:`, msg);
    return -1;
  }
}

async function main() {
  // Insert each chunk sequentially
  let pos = getLastPos();
  if (pos < 0) {
    console.error('Cannot get last position, aborting.');
    return;
  }
  
  console.log(`\nInserting ${chunks.length} chunks starting at position ${pos}...`);
  
  for (let i = 0; i < chunks.length; i++) {
    const label = `chunk ${i+1}/${chunks.length}`;
    const chunk = chunks[i];
    
    // If chunk is too large, split further
    if (chunk.length > 1200) {
      console.log(`  [${label}] Chunk too large (${chunk.length} chars), splitting...`);
      const subChunks = [];
      for (let j = 0; j < chunk.length; j += 1000) {
        subChunks.push(chunk.substring(j, j + 1000));
      }
      console.log(`  [${label}] Split into ${subChunks.length} sub-chunks`);
      
      let subOk = true;
      for (let k = 0; k < subChunks.length; k++) {
        const subLabel = `${label} sub ${k+1}/${subChunks.length}`;
        const subPos = insertChunkMd(subChunks[k], pos, subLabel);
        if (subPos < 0) {
          subOk = false;
          break;
        }
        pos = subPos;
        await new Promise(r => setTimeout(r, 300));
      }
      if (!subOk) {
        console.error(`  [${label}] FAILED at sub-chunk, stopping.`);
        break;
      }
    } else {
      const newPos = insertChunkMd(chunk, pos, label);
      if (newPos < 0) {
        console.error(`  [${label}] FAILED, stopping.`);
        break;
      }
      pos = newPos;
      await new Promise(r => setTimeout(r, 300));
    }
  }
  
  console.log('\nDone!');
}

main().catch(console.error);
