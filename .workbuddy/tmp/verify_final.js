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
  
  const checks = [
    '3.2 `ModelQuantizer`',
    '3.3 `LoRAAdapterApplier`', 
    '3.4 `DualVersionManager`',
    '3.5 `HotSwapper`',
    '4. 量化流程设计',
    '5. LoRA 适配设计',
    '6. 双版本管理体系',
    '7. 与上下游的契约细节',
    '8. VRAM 资源协商',
    '9. 实现清单',
    '附录：与 DistillationService 设计的关系',
    '_设计者：AI（task-5',
  ];
  
  console.log('=== PolicySyncService 完整性验证 ===');
  let allFound = true;
  for (const c of checks) {
    const found = text.includes(c);
    console.log(`${found ? '✅' : '❌'} "${c}": ${found ? 'FOUND' : 'MISSING'}`);
    if (!found) allFound = false;
  }
  
  console.log(`\n=== 结果: ${allFound ? '全部完整 ✅' : '存在缺失 ❌'} ===`);
  
  // Check version
  const lastPos = callMc('doc.get_last_operable_pos', { file_id: 'LpoXmiLedEBK' });
  console.log(`\n最终位置: ${lastPos.position}, 版本: ${lastPos.version}`);
} else {
  console.log('Failed to get content');
}
