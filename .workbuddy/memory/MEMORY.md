# MEMORY.md — 长期记忆

## 项目约定
- 中文输出，表格/层级/步骤优先
- 文件 I/O 用 Node.js fs + UTF-8（避免 PowerShell GBK 乱码）
- 产出写共享层：腾讯文档 或 本地 Markdown

## 环境与工具链
- **硬件**: Windows + AMD 890M GPU (20GB VRAM)
- **运行时**: Python 3.13.12(managed) / 3.12.10(system), Node 22.22.2(managed) / 24.15.0(system), Playwright CLI + Edge
- **腾讯文档**: LpoXmiLedEBK (DOC/Word 类型, version≥263)，AI 标注必须写 session-id
- **mcporter**: Node.js execSync + cmd.exe 传 JSON（沙箱禁用 mcporter CLI，写入改走 MCP DeferExecuteTool）
- **文档类型识别**: smartcanvas.* vs doc.*；400008 → 改用 doc.*

## CodeBuddy API 文档
- OpenAPI Spec: https://www.codebuddy.cn/apiDocs/api.yaml | 基础路径 {serviceHost}/api/v1 | 标准域名 https://api.copilot.tencent.com
- 认证 Bearer Token | OpenAPI 3.0.0 / Stoplight Elements
- 知识库: CodeBuddy_API文档_结构化知识库.md（7 大类 40+ API）

## 腾讯文档教程
- 旧教程 URL (docs.qq.com/doc/p/ 系列) 已失效；替代入口 kf.qq.com/product/txwd.html
- 产出: 腾讯文档教程_结构化整理.md（PPT + Word，9 品类待抓取）

## 中间产物清单（非核心产出）
跨 session 对话保存脚本: save_conv*.js / append_*.js / auto_save_conv.js / update_memory.js / inspect_*.js / create_diaries.js / COLLAB_STATE.json（~30 js 文件）
- ✅ 已清理 (2026-06-09): .playwright-cli/ 23 残留 + chunk_*.txt/insert_chunk_*.txt 12 个文档同步中间产物，均已删除

## B3 v2 架构（设计 100% / 实现 100% / **2026-07-14 全量 pytest 稳定 603 passed 实盘确认 100%**）
5 Service 蒸馏链路（Stage 0-6 → PolicySync → Router → Feedback 闭环）:

| Service | 设计文档 | 实现 | 全量测试 |
|---------|---------|------|---------|
| DataQualityService | DATA_QUALITY_SERVICE_DESIGN.md (1120行) | ✅ | 45 passed |
| DistillationService | DISTILLATION_SERVICE_DESIGN.md (~850行) | ✅ | ✅ |
| PolicySyncService | POLICY_SYNC_SERVICE_DESIGN.md (~700行) | ✅ | ✅ |
| ModelRouterService | MODEL_ROUTER_SERVICE_DESIGN.md (1348行) | ✅ | 33 passed |
| FeedbackService | FEEDBACK_SERVICE_DESIGN.md (~900行) | ✅ | ✅ |

> ⚠️ 历史注记: 2026-07-13 发现 "实现完成 100% / ModelRouter 108/108" 与实盘冲突（model_router_service.py 曾缺失、全量 pytest 30 errors）。07-14 补 tests/test_model_router_service.py + 修 2 bug + 修 torch 测试污染 + 根 conftest.py，全量 **603 passed** 正式可信。原 108/108 为设计期口径，非实盘回归数。

关键设计文档（跨项目 active_meta_cognition/apps/core/services/）:
- B3_V2_CROSS_SERVICE_DESIGN.md（横向 14 节）/ _ARCHITECTURE_HEALTH_ASSESSMENT.md（健康度 6.8/10）/ _FALSIFIABLE_CLAIMS.md（36 条可证伪）/ _ARCHITECTURE_REASONING_DEEP_DIVE.md
- ModelRouterService 核心: 三层路由（意图→资源→降级），4 专项模型 ~2.7GB VRAM 峰值，缓存命中>80%，降级率<5%
- 2513bc85 协作: 设计交付 (05-23) + Phase 1-5 全量实现（设计期 108/108）；接收确认 (05-23)

## 知识资产（2026-07-14 实质产出，设计冻结基准）
- 模型能力搬运方法谱系: 6 方法（蒸馏/量化/剪枝/LoRA+投机解码/知识提取）；AMD 890M/20GB 战术 → QLoRA + INT4 量化
- B3 v2 深度解读: 腾讯文档 LPfIRhesDCpR ｜ 蒸馏方法论: 腾讯文档 LESInuzkGvsB
- 《架构即未来》OCR 全本 × B3 v2 交叉解读:
  - 架构即未来_研读与交叉解读.md（AKF 三脚凳/扩展立方体 ↔ 五-Service）
  - 架构即未来_精读笔记_第13_19_28章.md（可靠性治理铁三角）
  - 架构即未来_精读笔记_第20_22_29章.md（含 CloudQ 六支柱实测 50/100）
  - overview.md（概览/待决策项）
- 架构即未来→落地衍生:
  - B3_v2_改造建议书_基于架构即未来.md（P0–P3 路线图，Abbott&Fisher × 五-Service 实盘）
  - CloudQ架构治理流程_v1.md（六支柱 SOP v1）
  - 目标云架构_资源创建清单_设计稿.md（v0.1）
  - 控制台创建清单_极简拓扑_1CVM_v0.2.md（让 CloudQ 六支柱从「无数据100」转实证评分）
- **2026-07-20 实质新增（打破 07-14 设计冻结，全部已入 2026-07-20.md 日记）**:
  - 架构即未来_OCR全文.md（~1.05MB / 659 页标记全识别；convert_arch_future.py 忠实转换：清「汉字间逐字空格」+ 页码标记 `===== PAGE N =====`→`> 📖 第 N 页`；不校订原 OCR 字形错）
  - 架构即未来_OCR质量抽查_50%.md（~145KB；qa_arch_future.py；全量 659 页「汉字 空格 汉字」残留 0 处、50% 抽样 0 处 → 核心修复 100% 生效；原 OCR 字形识别错保留）
  - convert_arch_future.py / qa_arch_future.py（OCR→md 转换 + 质量抽查脚本，managed Python 3.13.12）
  - ArchQ与B3v2边界与实证评估对接路径.md（边界表 + Phase0-3 对接路径，纠正 4 类混淆；ArchQ=CloudQ 驱动云治理工具，不碰本地 B3 v2 代码）
  - agently_cli_分步重构方案.md（Agent Mail CLI 原生 exe 被本机 App Control「恶意二进制信誉」拦截 → 基于哈希的单文件精准放行方案，全局防护不动）

## 早期工作 (05-20 ~ 05-30，2026-06-29 归档)
- 5/20 接替 5219416c 会话：建持久化工作流，GBK 预防（Node fs utf8 禁 PowerShell）
- 5/22-5/23 ModelRouterService 交付（1348 行定稿，2513bc85 接收）
- 5/24-5/27 多会话协同：巡检报告 + 双会话握手（COLLAB_STATE.json）、全 5 Service 实现完成
- 5/28-5/30 巡检自动化稳定（#10-#12 成功），设计冻结，无新代码

## 巡检状态（⚠️ 设计冻结于 2026-07-20 被打破 — 新增 6 实质内容文件）
- 可比内容文件数 **110**（#46 2026-07-20，#45 口径复刻 + 今日 6 个实质内容文件；本巡检 _patrol_46.js 判瞬态扣除）
- 口径: 严格排除 .workbuddy 整树 + 缓存/二进制/蒸馏输出/rlhf_data；_patrol_*.js 计入
- 🔴 记忆-现实偏差已闭环: #42/#43 已补录 07-14 全部 8 个实质内容文件（原仅 3 个入档）
- 🔴 **07-20 新实质内容文件（6，今日独立会话产出，MEMORY.md 原未记录，本次 #46 补录）**: 架构即未来_OCR全文.md(1.05MB/659页) / 架构即未来_OCR质量抽查_50%.md(145KB) / convert_arch_future.py / qa_arch_future.py / ArchQ与B3v2边界与实证评估对接路径.md / agently_cli_分步重构方案.md
- ⚠️ 持续待关注: mcporter Token 过期~30天｜COLLAB_STATE 停滞~41天｜跨项目~41篇超30天日记待归档｜巡检脚本累积 40+

## 2026-07-17 巡检发现 #45
- 上次巡检: #44 (2026-07-16 16:55 GMT+8)，本巡检验证至 2026-07-17 16:55 (GMT+8)
- 口径复刻 #44（排除 .workbuddy 整树 + 缓存/二进制/蒸馏输出/rlhf_data；_patrol_*.js 计内容），今日瞬态已扣除
- 可比内容文件数: 104（vs #44 98，+6 = 07-16 遗留巡检/兄弟自动化产物）
- **真实新增内容文件: 0（设计冻结维持，自 07-14 无新代码/设计/知识资产）**
- 记忆-现实偏差: 无未记录文件 / 无待办已完成未更新 / 无 07-16 日记未归档
- 🔴 并发竞态再现: 兄弟自动化 1779197196923 同刻(#45)写入 inspection_result_45.json + _patrol_45.js 至 task-5 根，已判今日瞬态扣除
- 超30天日记 13 篇（05-31/06-02~06-05/06-07/06-09~06-12/06-15~06-17）待归档

## 2026-07-20 巡检发现 #46
- 上次巡检: #45 (2026-07-17 16:55 GMT+8)，本巡检验证至 2026-07-20 16:55 (GMT+8)
- 口径: 复刻 #45（严格排除 .workbuddy 整树 + 缓存/二进制/蒸馏输出/rlhf_data；_patrol_*.js 计内容；今日瞬态扣除）
- **可比内容文件数: 110（vs #45 104，+6 = 今日独立会话 6 个实质内容文件，设计冻结打破；⚠️ 并发 sibling 巡检曾误报 114，因其将 .workbuddy 日记与不存在的 inspection_walk 产物计入，已核正为 110）**
- 🔴 **重大发现：设计冻结于 07-20 被打破** — 今日独立会话产出 6 个新内容文件，MEMORY.md 原未记录，本次补录至「知识资产」+「巡检状态」：
  - 架构即未来_OCR全文.md (1.05MB / 659 页，忠实转换：清逐字空格 + 页码标记)
  - 架构即未来_OCR质量抽查_50%.md (145KB，全量 659 页逐字空格残留 0 处)
  - convert_arch_future.py / qa_arch_future.py（OCR 转换 + 质量抽查脚本）
  - ArchQ与B3v2边界与实证评估对接路径.md（边界澄清 + Phase0-3 对接路径）
  - agently_cli_分步重构方案.md（Agent Mail CLI 环境级 WDAC 硬阻规避方案）
- 今日瞬态产物(非内容, 已排除): _patrol_46.js（本实例巡检脚本）
- #45→#46 间（07-17 16:55 ~ 07-20）真实新增内容文件: 6（均今日 07-20 产出，无 07-18/07-19 变更）
- 07-18~07-19 两日无自动化/会话落盘任何内容文件（自动化 07-18/07-19 疑似未触发，今日 07-20 补巡）
- 记忆-现实偏差: 今日 6 文件未记录 → 已闭环补录；无待办已完成未更新；昨日(07-19)无日记（跳过）
- ⚠️ 持续待关注: mcporter Token 过期~30天; COLLAB_STATE 停滞~41天; 跨项目~41篇超30天日记待归档(06-18.md 今日新增跨阈值); 巡检脚本累积40+
