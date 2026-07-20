"""
腾讯文档对话记录同步 — mcporter-windows-safe 模式
Python subprocess(shell=False) + base64_markdown，完全绕过 shell 解析问题
"""
import subprocess
import json
import base64
import re
import sys
import os
from datetime import datetime

MCPORTER = r'C:\Users\1\AppData\Roaming\npm\mcporter.cmd'
FILE_ID = 'LpoXmiLedEBK'
SERVER = 'tencent-docs'
CONV_DIR = os.path.expandvars(r'%USERPROFILE%\WorkBuddy\2026-05-20-task-5\.workbuddy\memory\conversations')

def call_mcporter(tool, args_dict, timeout=30):
    """mcporter 安全调用 — shell=False，JSON 原样传入"""
    args_json = json.dumps(args_dict, ensure_ascii=False)
    result = subprocess.run(
        [MCPORTER, 'call', SERVER, tool, '--args', args_json],
        capture_output=True, text=True, encoding='utf-8', shell=False, timeout=timeout
    )
    if result.returncode != 0:
        print(f"[ERROR] mcporter {tool} failed (rc={result.returncode})")
        print(f"  STDOUT: {result.stdout[-300:]}")
        print(f"  STDERR: {result.stderr[-300:]}")
        raise RuntimeError(f"mcporter {tool} failed")
    return result.stdout

def get_last_position():
    """获取文档末尾位置"""
    out = call_mcporter('doc.get_last_operable_pos', {'file_id': FILE_ID})
    m = re.search(r'"position"\s*:\s*(\d+)', out)
    if not m:
        raise RuntimeError(f"Cannot parse position from: {out[-200:]}")
    version_m = re.search(r'"version"\s*:\s*(\d+)', out)
    version = int(version_m.group(1)) if version_m else None
    return int(m.group(1)), version

def insert_markdown(index, content):
    """用 base64_markdown 插入内容"""
    b64 = base64.b64encode(content.encode('utf-8')).decode('ascii')
    out = call_mcporter('doc.insert_markdown', {
        'file_id': FILE_ID,
        'index': index,
        'base64_markdown': b64,
    })
    return out

def format_rounds(rounds_data):
    """将轮次数据格式化为 Markdown Q&A"""
    parts = []
    for rd in rounds_data:
        parts.append(f"### 第{rd['round']}轮 | {rd['time']}\n")
        parts.append(f"**用户**：{rd['user']}\n")
        parts.append(f"**AI**：{rd['ai']}\n\n")
    return ''.join(parts)

def main():
    today = datetime.now().strftime('%Y-%m-%d')
    today_file = os.path.join(CONV_DIR, f'{today}.md')

    # 检查是否有对话文件
    if not os.path.exists(today_file):
        print(f"[INFO] No conversation file for {today}")
        # 从 stdin 读取或使用硬编码内容
        if len(sys.argv) > 1:
            content = sys.argv[1]
        else:
            print("[WARN] No content provided, nothing to sync")
            return
    else:
        with open(today_file, 'r', encoding='utf-8') as f:
            content = f.read()

    if not content.strip():
        print("[INFO] Empty content, nothing to sync")
        return

    # 获取位置
    pos, version = get_last_position()
    print(f"[INFO] Doc position={pos}, version={version}")

    # 分批插入（每块 ~1200 base64 chars）
    MAX_CHUNK = 1200
    lines = content.split('\n')
    chunks = []
    current = []
    current_len = 0

    for line in lines:
        line_b64_len = len(base64.b64encode((line + '\n').encode('utf-8')).decode('ascii'))
        if current_len + line_b64_len > MAX_CHUNK and current:
            chunks.append('\n'.join(current))
            current = []
            current_len = 0
        current.append(line)
        current_len += line_b64_len

    if current:
        chunks.append('\n'.join(current))

    print(f"[INFO] Split into {len(chunks)} chunks")

    # 逐块插入
    for i, chunk in enumerate(chunks):
        try:
            insert_markdown(pos, chunk)
            print(f"[OK] Chunk {i+1}/{len(chunks)} inserted")
            # 重新获取位置
            pos, version = get_last_position()
        except Exception as e:
            print(f"[FAIL] Chunk {i+1}/{len(chunks)}: {e}")
            # 重试一次
            try:
                pos, version = get_last_position()
                insert_markdown(pos, chunk)
                print(f"[RETRY OK] Chunk {i+1}/{len(chunks)}")
                pos, version = get_last_position()
            except Exception as e2:
                print(f"[FATAL] Chunk {i+1} failed after retry: {e2}")

    print("[DONE] Sync completed")

if __name__ == '__main__':
    main()
