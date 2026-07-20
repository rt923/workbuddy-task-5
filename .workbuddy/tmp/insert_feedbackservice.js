const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const DOC_ID = 'LpoXmiLedEBK';

function mcporterCall(tool, argsObj) {
  const json = JSON.stringify(argsObj);
  const escaped = json.replace(/"/g, '\\"');
  const cmd = `mcporter call tencent-docs ${tool} --args "${escaped}"`;
  try {
    const out = execSync(cmd, { shell: 'cmd.exe', encoding: 'utf8', maxBuffer: 50*1024*1024, timeout: 60000 });
    return JSON.parse(out);
  } catch (e) {
    console.error(`mcporter call failed for ${tool}:`, e.message);
    return null;
  }
}

// Read the design document
const docPath = 'C:\\Users\\1\\WorkBuddy\\2026-05-20-task-5\\apps\\core\\services\\FEEDBACK_SERVICE_DESIGN.md';
const content = fs.readFileSync(docPath, 'utf8');

// Split into manageable chunks (~1200 chars each for base64)
function splitIntoChunks(text, maxChars = 1200) {
  const chunks = [];
  let remaining = text;
  while (remaining.length > 0) {
    if (remaining.length <= maxChars) {
      chunks.push(remaining);
      break;
    }
    // Find a good break point (newline or space)
    let breakAt = remaining.lastIndexOf('\n', maxChars);
    if (breakAt < maxChars / 2) {
      breakAt = remaining.lastIndexOf(' ', maxChars);
    }
    if (breakAt < maxChars / 2) {
      breakAt = maxChars;
    }
    chunks.push(remaining.substring(0, breakAt));
    remaining = remaining.substring(breakAt);
  }
  return chunks;
}

// Get current last position
console.log('Getting last operable position...');
const posResult = mcporterCall('doc.get_last_operable_pos', { file_id: DOC_ID });
if (!posResult || posResult.error) {
  console.error('Failed to get position:', posResult);
  process.exit(1);
}

let currentPosition = posResult.last_index || posResult.index;
console.log(`Current last position: ${currentPosition}`);

// Add round header
const roundHeader = `

---

## Round 41: FeedbackService 详细设计 — B3 v2 架构闭环终点

> **Stage 6：三回路反馈 + 闭环协调**
> **产出方**：task-5 | **日期**：2026-05-24 14:00
> **B3 v2 里程碑**：5/5 Service 详细设计全部完成 (100%)

以下为完整的 FeedbackService 设计摘要：

`;

const headerB64 = Buffer.from(roundHeader, 'utf8').toString('base64');
const headerResult = mcporterCall('doc.insert_markdown', {
  file_id: DOC_ID,
  index: currentPosition,
  base64_markdown: headerB64
});

if (headerResult && !headerResult.error) {
  console.log('Header inserted successfully');
  currentPosition = headerResult.last_index || headerResult.index || currentPosition;
} else {
  console.error('Header insert failed:', headerResult);
}

// Insert the design content in chunks
const chunks = splitIntoChunks(content);
console.log(`Split into ${chunks.length} chunks`);

let successCount = 0;
let failCount = 0;

for (let i = 0; i < chunks.length; i++) {
  const chunk = chunks[i];
  const b64 = Buffer.from(chunk, 'utf8').toString('base64');
  
  console.log(`Inserting chunk ${i + 1}/${chunks.length} (${chunk.length} chars)...`);
  
  const result = mcporterCall('doc.insert_markdown', {
    file_id: DOC_ID,
    index: currentPosition,
    base64_markdown: b64,
  });
  
  if (result && !result.error) {
    successCount++;
    currentPosition = result.last_index || result.index || currentPosition;
    console.log(`  ✓ Chunk ${i + 1} OK, new position: ~${currentPosition}`);
  } else {
    failCount++;
    console.error(`  ✗ Chunk ${i + 1} FAILED:`, result?.error || result);
    
    // On failure, re-fetch position and retry once
    console.log(`  Retrying with fresh position...`);
    const retryPos = mcporterCall('doc.get_last_operable_pos', { file_id: DOC_ID });
    if (retryPos && !retryPos.error) {
      currentPosition = retryPos.last_index || retryPos.index;
      const retryResult = mcporterCall('doc.insert_markdown', {
        file_id: DOC_ID,
        index: currentPosition,
        base64_markdown: b64,
      });
      if (retryResult && !retryResult.error) {
        successCount++;
        currentPosition = retryResult.last_index || retryResult.index || currentPosition;
        console.log(`  ✓ Retry OK`);
      } else {
        console.error(`  ✗ Retry also FAILED, skipping chunk`);
      }
    }
  }
}

console.log(`\nDone: ${successCount}/${chunks.length} chunks succeeded, ${failCount} failed`);
console.log(`Final position: ~${currentPosition}`);
