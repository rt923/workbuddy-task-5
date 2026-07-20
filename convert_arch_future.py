# -*- coding: utf-8 -*-
"""
《架构即未来》全本 OCR (arch_future_full.txt, 659页/1.4MB)
转换为可读 Markdown：
  1) 清理中文逐字空格：仅移除「两侧均为 CJK 汉字」之间的空白，
     保留汉字↔拉丁/数字/标点 之间的词间空格（如 "Web 架构"、"第 2 版"）。
  2) 页码标记 `===== PAGE N =====` → `> 📖 第 N 页`
输出：架构即未来_OCR全文.md（同目录）
"""
import re

SRC = r"C:/temp/arch_future_full.txt"
OUT = r"C:/Users/1/WorkBuddy/2026-05-20-task-5/架构即未来_OCR全文.md"

with open(SRC, encoding="utf-8") as f:
    text = f.read()

# 1) 清理 CJK 逐字空格：两侧都是汉字(\u3400-\u9fff)之间的空白整段移除
cjk = r"[\u3400-\u9fff]"
text = re.sub(r"(?<=" + cjk + r")\s+(?=" + cjk + r")", "", text)

# 2) 页码标记转写
text = re.sub(
    r"^=+\s*PAGE\s+(\d+)\s*=+\s*$",
    r"> 📖 第 \1 页",
    text,
    flags=re.MULTILINE,
)

header = (
    "# 架构即未来（OCR 全文）\n\n"
    "> 书名：架构即未来 — 现代企业可扩展的 Web 架构、流程和组织（原书第 2 版）\n"
    "> 作者：Martin L. Abbott, Michael T. Fisher ｜ 译者：陈斌 ｜ 机械工业出版社 2016\n"
    "> 来源：全本 OCR（659 页，约 139.8 万字符），已做逐字空格清理 + 页码标记转写。\n"
    "> ⚠️ 本文件为 OCR 原始识别文本，个别拉丁字符/公式可能存在识别噪声，未做人工校订。\n\n"
    "---\n\n"
)

with open(OUT, "w", encoding="utf-8") as f:
    f.write(header)
    f.write(text)

print("OK ->", OUT)
print("bytes:", len(text.encode("utf-8")))
print("pages:", len(re.findall(r"📖 第 \d+ 页", text)))
