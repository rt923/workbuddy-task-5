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

// Step 2: Prepare content
const content = `
---

## 第23轮 | 2026-05-23 00:09 | ModelRouterService 交付 2513bc85

**用户**：把 ModelRouterService 交付 2513bc85 实现

**AI**：

### 执行摘要

将 B3 v2 架构中枢 —— ModelRouterService 完整设计交付给 2513bc85（实现会话），包含 15 节详细设计文档 + 5 Phase 实现清单 + 交付包。

### 交付内容

| 交付件 | 路径 | 说明 |
|--------|------|------|
| 详细设计（重建） | apps/core/services/MODEL_ROUTER_SERVICE_DESIGN.md | 15 节完整设计（原文件丢失，从记忆重建） |
| 交付包 | MODEL_ROUTER_SERVICE_HANDOFF.md | 5 Phase 实现清单 + 关键决策 + Benchmark |
| 协作状态 | COLLAB_STATE.json | 交付记录 + outputs_for_2513bc85 更新 |

### 实现分 5 个 Phase

| Phase | 内容 | 文件数 | 估时 |
|-------|------|--------|------|
| Phase 1 | 11 个领域实体 dataclass/Enum | 12 | 1-2h |
| Phase 2 | 基础设施（VRAMMonitor + PriorityQueue） | 4 | 1-2h |
| Phase 3 | 5 个核心组件（IntentClassifier/Lifecycle/Allocator/Degradation/Reflector） | 5 | 2-3h |
| Phase 4 | ModelRouterService 主类 + 集成测试 | 2 | 1-2h |
| Phase 5 | 注册与集成 | 2 | 0.5-1h |

### 关键设计决策（交付时重申）

1. VRAMMonitor 独立基础设施（infra/），同时服务 Router/Distill/PolicySync
2. Router 0.5B + General 1.5B 常驻 P0，Executor + Reflector 按需 P1
3. Layer 1 规则优先（延迟 <1ms），规则未命中才调 Router 模型
4. 反思回路：低风险自动修正 + 高风险人工审核
5. 60s 空闲回收 P1 模型

### 技术要点

- **三层路由**：意图分类（规则+Router 0.5B）→ 资源分配（VRAMMonitor+缓存）→ 降级（GENERAL/QUEUE/SPLIT）
- **4 专项模型**（AMD 890M/20GB）：常驻 1.35GB，峰值 2.7GB，剩余 17.3GB
- **Benchmark**：缓存命中 >80%，降级率 <5%，GENERAL 使用率 <15%

### 产出

- [x] MODEL_ROUTER_SERVICE_DESIGN.md（15 节完整设计，从记忆重建）
- [x] MODEL_ROUTER_SERVICE_HANDOFF.md（5 Phase 实现清单）
- [x] COLLAB_STATE.json（交付记录）
- [x] 腾讯文档 LpoXmiLedEBK 第23轮记录
- [x] MEMORY.md 更新
- [x] 2026-05-23.md 日常记忆

### 待决策（D11-D15，实现时遇到确认）

| ID | 问题 | 默认选择 |
|----|------|----------|
| D11 | 规则引擎存储 | 代码常量 → YAML |
| D12 | Reflector 时机 | 仅低置信度 |
| D13 | 拆分粒度 | 按段落 |
| D14 | 预警自适应 | 固定 → 自适应 |
| D15 | 反思频率 | 固定 100 次 |

### 下一步

2513bc85 收到交付包后，按 Phase 1→5 顺序实现。task-5 继续推进 B3 v2 剩余 4 个新 Service 设计。

`;

// Step 3: Encode to base64
const base64 = Buffer.from(content, 'utf8').toString('base64');

// Step 4: Insert
console.log('\n=== Step 4: Inserting markdown ===');
const insertResult = callMCP('doc.insert_markdown', {
  file_id: 'LpoXmiLedEBK',
  index: position,
  base64_markdown: base64,
  version_info: version
});
console.log('Insert result:', JSON.stringify(insertResult, null, 2));

console.log('\n=== DONE ===');
