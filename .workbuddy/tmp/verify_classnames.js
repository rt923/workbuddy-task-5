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

const content = callMc('get_content', { file_id: 'LpoXmiLedEBK' });
if (content && content.content) {
  const text = content.content;
  
  // Search by class names and distinctive text
  const checks = [
    'class ModelQuantizer',
    'class LoRAAdapterApplier', 
    'class DualVersionManager',
    'class HotSwapper',
    'Q4_K_M',
    '双版本管理器',
    '热替换执行器',
    '量化器',
    '量化精度损失验收标准',
    '训练到部署的最小时间线',
    '文件结构',
    '关键依赖',
    'AI（task-5',
  ];
  
  console.log('=== 按类名/关键文本搜索 ===');
  for (const c of checks) {
    const count = (text.match(new RegExp(c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;
    console.log(`${count > 0 ? '✅' : '❌'} "${c}": ${count} times`);
  }
} else {
  console.log('Failed to get content');
}
