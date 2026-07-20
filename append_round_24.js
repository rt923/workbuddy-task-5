const { execSync } = require('child_process');

function callMCP(tool, args) {
  const json = JSON.stringify(args);
  const escaped = json.replace(/"/g, '\\"');
  const cmd = `mcporter call tencent-docs ${tool} --args "${escaped}"`;
  const result = execSync(cmd, {
    shell: 'cmd.exe',
    encoding: 'utf8',
    maxBuffer: 50 * 1024 * 1024,
    timeout: 30000
  });
  return JSON.parse(result);
}

// Step 1: Get last operable position
console.log('=== Step 1: Getting last position ===');
const lastPos = callMCP('doc.get_last_operable_pos', {
  file_id: 'LpoXmiLedEBK'
});
console.log('Last pos result:', JSON.stringify(lastPos, null, 2));

const position = lastPos.position || lastPos.index;
const version = lastPos.version || lastPos.version_info;
console.log(`Position: ${position}, Version: ${version}`);

// Step 2: Content with Session ID annotation
const content = `
---

## 第24轮 | 2026-05-23 00:35 | 铁律升级：每轮标注 Session ID

**用户**：共享层腾讯文档 LpoXmiLedEBK 在第24轮标注对应的问答 AI（task-5）。腾讯文档 LpoXmiLedEBK 每次问答必须对应标注你的 Session ID 是什么。第24轮标注对应的问答 AI（task-5）而不是其他。

**AI（task-5）**：

### 执行

从第24轮起，腾讯文档 LpoXmiLedEBK 对话记录格式升级：

| 字段 | 格式 | 示例 |
|------|------|------|
| 轮次标题 | 第N轮 \\| 日期 时间 \\| 主题 | 第24轮 \\| 2026-05-23 00:35 \\| 铁律升级 |
| 用户 | **用户**：原文 | **用户**：把 ModelRouterService 交付... |
| AI | **AI（session-id）**：回答 | **AI（task-5）**：已交付... |

### 规则

1. 每轮记录的 AI 标注必须写明 **AI（session-id）**
2. 当前活跃 session：**task-5**（架构设计）
3. 若其他 session（如 2513bc85）产出到本文档，也须标注对应 session-id
4. 历史轮次（1-23）不追溯修改，从第24轮开始严格执行

### 目的

- 防止多 session 产出混淆归属
- 确保协作可追溯：哪个 session 说了什么，一目了然
- 对应 COLLAB_STATE.json 中的 session 角色分工

### 产出

- [x] 腾讯文档 LpoXmiLedEBK 第24轮记录（含 Session ID 标注）
- [x] 规范声明写入文档

`;

const base64 = Buffer.from(content, 'utf8').toString('base64');

// Step 3: Insert
console.log('\n=== Step 3: Inserting markdown ===');
const insertResult = callMCP('doc.insert_markdown', {
  file_id: 'LpoXmiLedEBK',
  index: position,
  base64_markdown: base64,
  version_info: version
});
console.log('Insert result:', JSON.stringify(insertResult, null, 2));

console.log('\n=== DONE ===');
