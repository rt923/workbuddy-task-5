const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const FILE_PATH = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\apps\\core\\services\\POLICY_SYNC_SERVICE_DESIGN.md';
const FILE_ID = 'LpoXmiLedEBK';

// Read file and convert to base64
const content = fs.readFileSync(FILE_PATH, 'utf8');
const base64 = Buffer.from(content).toString('base64');
console.log(`File size: ${content.length} chars, base64 length: ${base64.length}`);

// Split base64 into chunks of 4000 chars (safe for cmd.exe)
const CHUNK_SIZE = 4000;
const chunks = [];
for (let i = 0; i < base64.length; i += CHUNK_SIZE) {
  chunks.push(base64.slice(i, i + CHUNK_SIZE));
}
console.log(`Split into ${chunks.length} chunks`);

// Get document end position first
function getLastPos() {
  const args = JSON.stringify({ file_id: FILE_ID, mask: '2' });
  const escaped = args.replace(/"/g, '\\"');
  try {
    const result = execSync(
      `mcporter call tencent-docs doc.get_last_operable_pos --args "${escaped}"`,
      { shell: 'cmd.exe', encoding: 'utf8', maxBuffer: 50*1024*1024, timeout: 30000 }
    );
    const parsed = JSON.parse(result);
    console.log('Last pos result:', JSON.stringify(parsed).substring(0, 200));
    return parsed.position;
  } catch(e) {
    console.error('get_last_operable_pos failed:', e.message.substring(0, 300));
    return -1;
  }
}

// Insert chunk at position
function insertChunk(base64Chunk, position) {
  const args = JSON.stringify({
    file_id: FILE_ID,
    index: position,
    base64_markdown: base64Chunk
  });
  const escaped = args.replace(/"/g, '\\"');
  try {
    const result = execSync(
      `mcporter call tencent-docs doc.insert_markdown --args "${escaped}"`,
      { shell: 'cmd.exe', encoding: 'utf8', maxBuffer: 50*1024*1024, timeout: 60000 }
    );
    console.log('Insert result:', result.substring(0, 200));
    return true;
  } catch(e) {
    console.error('Insert failed:', e.message.substring(0, 300));
    return false;
  }
}

async function main() {
  // Step 1: Insert a header first
  const headerBase64 = Buffer.from('\n\n---\n\n## PolicySyncService 详细设计（Stage 3-4）\n\n> **定位**：B3 v2 架构 — Stage 3-4 量化 + LoRA 适配 + 双版本管理  \n> **版本**：v1.0 | **日期**：2026-05-24 | **产出方**：task-5  \n> **上游**：DistillationService → DeploymentReadyModel (C9 契约)  \n> **下游**：ModelRouterService ← 版本注册 + 热替换 (C11 契约)  \n\n---\n\n').toString('base64');
  
  let pos = getLastPos();
  if (pos < 0) {
    console.error('Failed to get last position');
    return;
  }
  
  console.log(`Inserting header at position ${pos}...`);
  const headerArgs = JSON.stringify({
    file_id: FILE_ID,
    index: pos,
    base64_markdown: headerBase64
  });
  const headerEscaped = headerArgs.replace(/"/g, '\\"');
  try {
    execSync(
      `mcporter call tencent-docs doc.insert_markdown --args "${headerEscaped}"`,
      { shell: 'cmd.exe', encoding: 'utf8', maxBuffer: 50*1024*1024, timeout: 60000 }
    );
    console.log('Header inserted');
  } catch(e) {
    console.error('Header insert failed:', e.message.substring(0, 300));
  }
  
  // Step 2: Insert main content in chunks
  pos = getLastPos();
  if (pos < 0) {
    console.error('Failed to get position after header');
    return;
  }
  
  console.log(`Inserting ${chunks.length} chunks starting at position ${pos}...`);
  
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const insertArgs = JSON.stringify({
      file_id: FILE_ID,
      index: -1,  // always append to end
      base64_markdown: chunk
    });
    const escaped = insertArgs.replace(/"/g, '\\"');
    
    try {
      execSync(
        `mcporter call tencent-docs doc.insert_markdown --args "${escaped}"`,
        { shell: 'cmd.exe', encoding: 'utf8', maxBuffer: 50*1024*1024, timeout: 60000 }
      );
      console.log(`Chunk ${i+1}/${chunks.length} inserted OK (${(chunk.length)} base64 chars)`);
    } catch(e) {
      console.error(`Chunk ${i+1} failed:`, e.message.substring(0, 300));
      // Try smaller sub-chunks
      console.log(`Retrying chunk ${i+1} with sub-chunks...`);
      const SUB_SIZE = 2000;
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
          console.error(`Sub-chunk failed at offset ${j}:`, e2.message.substring(0, 200));
          subOk = false;
          break;
        }
      }
      if (!subOk) break;
    }
  }
  
  console.log('Done!');
}

main().catch(console.error);
