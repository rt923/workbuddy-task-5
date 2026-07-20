# -*- coding: utf-8 -*-
import re

SRC = r"C:\Users\1\WorkBuddy\2026-05-20-task-5\架构即未来_OCR全文.md"
OUT = r"C:\Users\1\WorkBuddy\2026-05-20-task-5\架构即未来_OCR质量抽查_50%.md"

with open(SRC, encoding="utf-8") as f:
    text = f.read()

# 按页码标记拆分
marker = re.compile(r"> 📖 第 (\d+) 页")
chunks = marker.split(text)
header = chunks[0]
pages = []
for i in range(1, len(chunks) - 1, 2):
    num = int(chunks[i])
    body = chunks[i + 1]
    pages.append((num, body))

total_pages = len(pages)
# 残留逐字空格：汉字 + 空白 + 汉字
residual_re = re.compile(r"[\u4e00-\u9fff]\s+[\u4e00-\u9fff]")

# 全量统计
total_body_chars = 0
total_residual = 0
pages_with_residual = 0
worst = (0, 0)
for num, body in pages:
    total_body_chars += len(body)
    c = len(residual_re.findall(body))
    total_residual += c
    if c > 0:
        pages_with_residual += 1
    if c > worst[1]:
        worst = (num, c)

# 50% 抽样：每隔一页取一页
sampled = pages[::2]
sampled_residual = 0
sampled_pages_with_residual = 0
sample_lines = []
for num, body in sampled:
    c = len(residual_re.findall(body))
    sampled_residual += c
    if c > 0:
        sampled_pages_with_residual += 1
    # 取首段前 160 字作为 eyeball 片段
    snippet = body.strip()
    snippet = re.sub(r"\s+", " ", snippet)[:160]
    sample_lines.append(f"### 第 {num} 页（残留空格{c}处）\n> {snippet}\n")

# 输出报告
lines = []
lines.append("# 《架构即未来》OCR 全文 — 质量抽查报告（50% 抽样 + 全量统计）\n")
lines.append(f"- 源文件：`架构即未来_OCR全文.md`\n")
lines.append(f"- 总页数：{total_pages} 页\n")
lines.append(f"- 正文总字符数：{total_body_chars:,} 字符\n\n")
lines.append("## 一、全量统计（逐字空格残留检测）\n")
lines.append(f"- 全文件残留「汉字 空格 汉字」模式：**{total_residual} 处**\n")
lines.append(f"- 含残留的页数：{pages_with_residual} / {total_pages} 页\n")
if pages_with_residual:
    lines.append(f"- 残留最严重页：第 {worst[0]} 页（{worst[1]} 处）\n")
else:
    lines.append(f"- 残留最严重页：无\n")
lines.append("\n## 二、50% 抽样统计（每 2 页取 1 页，共 {} 页）\n".format(len(sampled)))
lines.append(f"- 抽样页含残留：{sampled_pages_with_residual} / {len(sampled)} 页\n")
lines.append(f"- 抽样页残留总数：{sampled_residual} 处\n\n")
lines.append("## 三、抽样片段（eyeball 可读性）\n")
lines.extend(sample_lines)

with open(OUT, "w", encoding="utf-8") as f:
    f.write("\n".join(lines))

# 同时打印关键数字到 stdout
print(f"TOTAL_PAGES={total_pages}")
print(f"TOTAL_BODY_CHARS={total_body_chars}")
print(f"TOTAL_RESIDUAL={total_residual}")
print(f"PAGES_WITH_RESIDUAL={pages_with_residual}")
print(f"WORST_PAGE={worst[0]} RESIDUAL={worst[1]}")
print(f"SAMPLED_PAGES={len(sampled)}")
print(f"SAMPLED_RESIDUAL={sampled_residual}")
print(f"SAMPLED_PAGES_WITH_RESIDUAL={sampled_pages_with_residual}")
print("DONE")
