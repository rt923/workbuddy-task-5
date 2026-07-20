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
  // Find section 3.2 ModelQuantizer 
  const idx1 = text.indexOf('3.2 `ModelQuantizer`');
  const idx2 = text.indexOf('4. 量化流程设计');
  const idx3 = text.indexOf('9. 实现清单');
  const idx4 = text.indexOf('附录');
  
  console.log('=== Section markers ===');
  console.log('3.2 ModelQuantizer at:', idx1);
  console.log('4. 量化流程设计 at:', idx2);  
  console.log('9. 实现清单 at:', idx3);
  console.log('附录 at:', idx4);
  
  // Check for key subsections
  const checks = [
    'ModelQuantizer',
    'LoRAAdapterApplier', 
    'DualVersionManager',
    'HotSwapper',
    '量化流程设计',
    'LoRA 适配设计',
    '双版本管理体系',
    '与上下游的契约细节',
    'VRAM 资源协商',
    '实现清单',
    'PolicySyncService 详细设计（Stage 3-4）'
  ];
  
  console.log('\n=== Content completeness check ===');
  for (const c of checks) {
    const count = (text.match(new RegExp(c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;
    console.log(`"${c}": found ${count} times`);
  }
} else {
  console.log('Failed to get content');
}
