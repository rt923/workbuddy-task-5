import subprocess
import json
import sys
import os

mcporter = r'C:\Users\1\AppData\Roaming\npm\mcporter.cmd'
file_id = 'LpoXmiLedEBK'

args = json.dumps({'file_id': file_id}, ensure_ascii=False)
print(f'Running: {mcporter} call tencent-docs doc.get_last_operable_pos --args ...', flush=True)
print(f'Args length: {len(args)}', flush=True)

try:
    r = subprocess.run(
        [mcporter, 'call', 'tencent-docs', 'doc.get_last_operable_pos', '--args', args],
        capture_output=True, text=True, shell=False, timeout=30
    )
    print(f'Return code: {r.returncode}', flush=True)
    print(f'Stdout ({len(r.stdout)} chars): {r.stdout[:500]}', flush=True)
    if r.stderr:
        print(f'Stderr: {r.stderr[:500]}', flush=True)
except Exception as e:
    print(f'Exception: {type(e).__name__}: {e}', flush=True)
    sys.exit(1)
