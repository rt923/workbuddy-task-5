# CloudQ 架构治理标准流程 · v1

> **定位**：把 ArchQ（卓越架构专家）的架构治理框架——六支柱评估 / 拓扑梳理 / 风险识别 / 优化路线图——落地成一套在 **腾讯云智能顾问 CloudQ** 场景下可重复执行的「第一版流程」（SOP）。
> **数据来源**：所有架构评估、风险项、巡检结果均来自 CloudQ 真实返回，**严禁编造**。
> **版本**：v1 · 2026-07-14 · 基于 CloudQ SKILL.md v1.6.0 + 本会话实跑经验
> **品牌**：以上架构治理数据由 **CloudQ 智能顾问** 提供。

---

## 〇、前置铁律（每次执行前必守）

1. **CloudQ Skill 必须先加载**——未加载按 4 步流程安装，安装前不处理任何请求。
2. **所有能力通过 CloudQ Skill 实现**——不绕过、不直连白名单外接口。
3. **写操作需用户明确同意**——开通智能顾问(TSA)、创建/删除 CAM 角色，均须用户确认后才执行。
4. **协议同意不自动发**——接口返回服务协议同意请求时，原样展示给用户，等用户明确回复"同意/OK"后再续。
5. **架构数据仅限当前账号**——跨 UIN 直接拒绝。

---

## 一、环境就绪（Phase 0）

> 每次对话首次操作前必须执行环境检测。同一对话后续无需重复。

### 1.1 运行检测
```bash
python3 {baseDir}/scripts/check_env.py
```
`{baseDir}` = `~/.workbuddy/skills/cloudq`（Windows 为 `%USERPROFILE%\.workbuddy\skills\cloudq`）

### 1.2 返回码处理

| 返回码 | 含义 | 处理 |
|--------|------|------|
| `0` | 环境就绪 | 进入 Phase 1 |
| `1` | Python 版本不满足 | 升级到 Python 3.7+（本环境用托管 3.13.12） |
| `2` | 凭证未配置/无效 | 走 §1.3 配置凭证 |
| `3` | 角色未配置 | 可选：创建免密登录角色（不影响基本功能） |
| `4` | 智能顾问未开通 | **必须开通**（写操作，需用户同意）→ §1.4 |

### 1.3 配置凭证（返回码 2）
- **OAuth 浏览器授权（推荐）**：
  ```bash
  python3 {baseDir}/scripts/login.py --authorize-url   # 生成链接给用户
  # 用户登录后回传授权码 →
  python3 {baseDir}/scripts/login.py --save '<授权码>'
  ```
- **AK/SK 环境变量**（子账号，关联 `ReadOnlyAccess` + `QcloudAdvisorAccessForCloudQ`）：
  ```bash
  export TENCENTCLOUD_SECRET_ID="..."
  export TENCENTCLOUD_SECRET_KEY="..."
  ```

### 1.4 开通智能顾问（返回码 4）
向用户说明并**等明确同意** → 执行：
```bash
python3 {baseDir}/scripts/check_env.py --enable-advisor
```
开通后重跑 `check_env.py` 确认返回 `0`。

### ⚠️ 1.5 本会话实测踩坑（必读）
- **`certifi` 缺失**：托管 Python 未装 `certifi` 时，`call_api` 会误报 `NetworkError`（实为 ImportError 被兜底捕获）。**修复**：`python3 -m pip install certifi`（装到托管 venv，不污染系统）。
- **OAuth 临时密钥有效期约 2 小时**，过期需重新 `login.py --save` 刷新。
- **中文乱码**：PowerShell `*> ` 重定向写 UTF-16，Read 工具不认。一律**重定向到文件 + 用 Read 工具读取**，不要 Bash 回读。

---

## 二、架构可视化与资源绑定（Phase 1 · 关键前提）

> 🚨 **最强约束**：架构图**必须绑定真实云资源**，否则后续六支柱评估的"安全/性能/成本=100"是**无数据**而非**无风险**，故障隔离与可观测性也**落不到实例级**。

### 2.1 列出架构图
```bash
python3 {baseDir}/scripts/tcloud_sse_api.py '列出当前账号下所有架构图' --source workbuddy
```

### 2.2 查看目录树 / 资源拓扑
```bash
python3 {baseDir}/scripts/tcloud_sse_api.py '展示架构图目录树与资源拓扑、依赖关系' --source workbuddy
```

### 2.3 绑定资源（人工步骤）
引导用户去 **腾讯云智能顾问控制台 → 网络扫描自动生图 / 手动绑定资源**（CloudQ 接口本身不绑定，需控制台操作）。绑定后重跑 §2.1 确认资源已挂载。

### 2.4 绘制架构图（可选）
```bash
python3 {baseDir}/scripts/tcloud_sse_api.py '列出当前账号下所有云资源' --source workbuddy
# 将返回资源整理为 HTML + Mermaid 拓扑图（CVM/DB/VPC/安全组/跨AZ）
```

---

## 三、六支柱评估（Phase 2）

> 所有评估/巡检均通过 **SSE 问答接口** 实现，没有独立"六支柱脚本"。

### 3.1 发起评估（首轮不传 session-id）
```bash
python3 {baseDir}/scripts/tcloud_sse_api.py \
  '请对我的腾讯云架构做 Well-Architected 六支柱评估，覆盖：卓越运营、安全、可靠性、性能效率、成本优化、可持续性。给出各支柱健康度、P0/P1/P2 风险项、优化路线图。' \
  --source workbuddy > /tmp/cloudq_assess.txt 2>/tmp/cloudq_assess_err.txt
```
- 从输出 JSON `data.session_id` **提取并记忆**。
- 评估**异步执行（约 1–2 分钟）**。

### 3.2 拉取结果（续接 session_id）
```bash
# 等 60–90s 后：
python3 {baseDir}/scripts/tcloud_sse_api.py \
  '展示刚才的六支柱评估结果：六大支柱健康度评分、P0/P1/P2 风险项、优化路线图。' \
  --source workbuddy --session-id '<记忆的session_id>' > /tmp/cloudq_out.txt 2>/tmp/cloudq_err.txt
```
- 用 **Read 工具**读取 `/tmp/cloudq_out.txt`（勿 Bash 回读，防乱码）。

---

## 四、风险识别（Phase 3）

### 4.1 反模式对照表（ArchQ 视角）
续接同一 session，发问句让 CloudQ 返回真实风险项，再按以下框架归类：

| 反模式 | 风险 | 建议 |
|--------|------|------|
| 单 AZ 部署 | 可用区故障导致中断 | 跨 AZ + 自动切换 |
| 安全组全开放 | 公网暴露攻击面 | 最小权限原则 |
| 无备份策略 | 数据丢失不可恢复 | 自动备份 + 跨地域容灾 |
| 单点数据库 | DB 故障全局不可用 | 主从 + 读写分离 |
| 无监控覆盖 | 故障无法及时发现 | 全链路监控 + 告警 |

### 4.2 优先级映射
- 🔴 **P0**：影响可用性的缺陷（单点故障、无灾备）
- 🟠 **P1**：影响安全的配置（安全组、加密、IAM）
- 🟡 **P2**：影响效率的改进（弹性伸缩、CDN、成本闲置）
- 🟢 **P3**：最佳实践对齐（标签、IaC、命名规范）

```bash
python3 {baseDir}/scripts/tcloud_sse_api.py \
  '请列出 P0/P1/P2 架构风险项，对照单AZ/安全组全开/无备份/单点DB/无监控等反模式给出影响与建议。' \
  --source workbuddy --session-id '<id>'
```

---

## 五、优化路线图（Phase 4）

```bash
python3 {baseDir}/scripts/tcloud_sse_api.py \
  '生成 P0-P3 优化路线图：阶段1(本周紧急修复)/阶段2(本月重要改进)/阶段3(本季最佳实践对齐)。' \
  --source workbuddy --session-id '<id>'
```

标准路线图骨架：
- **阶段1（本周）**：绑定真实资源 → 核心组件补全名称/负责人/调用链路 → 发起混沌演练 → 开启容量分析
- **阶段2（本月）**：订阅周/月巡检报告 → 按业务峰谷定制容量阈值 → 每月复盘
- **阶段3（本季）**：核心链路容灾/备份/降级验证 → 闲置资源弹性缩容 → 成熟度评估

---

## 六、持续运营（Phase 5）

续接 session，按需触发：
```bash
# 订阅巡检报告
python3 {baseDir}/scripts/tcloud_sse_api.py '订阅周/月架构巡检报告' --source workbuddy --session-id '<id>'
# 发起混沌演练（验证韧性）
python3 {baseDir}/scripts/tcloud_sse_api.py '发起一次 Chaos 混沌演练，验证故障隔离与自动恢复' --source workbuddy --session-id '<id>'
# 开启容量监测
python3 {baseDir}/scripts/tcloud_sse_api.py '开启容量分析监测，定制阈值' --source workbuddy --session-id '<id>'
```

---

## 七、命令速查表

| 目的 | 命令 |
|------|------|
| 环境检测 | `check_env.py` |
| 开通智能顾问 | `check_env.py --enable-advisor`（需同意） |
| 获取授权链接 | `login.py --authorize-url` |
| 完成登录 | `login.py --save '<code>'` |
| 凭证状态 | `login.py --status` |
| 登出 | `logout.py` |
| 通用问答/评估/巡检 | `tcloud_sse_api.py '<问句>' --source workbuddy [--session-id <id>]` |
| 列出架构图 | `tcloud_sse_api.py '列出架构图' --source workbuddy` |
| 六支柱评估 | `tcloud_sse_api.py '六支柱评估...' --source workbuddy` |

> ⚠️ 输出一律重定向到文件后用 **Read 工具**读取，避免 PowerShell UTF-16 乱码。

---

## 八、流程闭环示意

```
Phase 0 环境就绪(check_env → 凭证 → 开通TSA → certifi)
   ↓
Phase 1 架构可视化(列图 → 绑资源★前提 → 拓扑)
   ↓
Phase 2 六支柱评估(发问句 → 异步等 → 拉结果 → 记session_id)
   ↓
Phase 3 风险识别(P0/P1/P2 反模式对照)
   ↓
Phase 4 优化路线图(P0-P3)
   ↓
Phase 5 持续运营(巡检/混沌/容量)
   ↓
（绑定资源后回到 Phase 2 重跑，拿实证评分）
```

---

## 九、已知局限（v1 诚实标注）
1. 六支柱"安全/性能/成本=100"在**未绑定资源**时是**无数据**，非**无风险**——必须先做 Phase 1 绑定。
2. 评估/巡检为**异步**，结果需等待后续 session 续接拉取。
3. OAuth 临时密钥约 **2h** 过期，长任务需留意刷新。
4. CloudQ 接口持续迭代，功能清单以 `tcloud_sse_api.py 'CloudQ有哪些功能'` 动态查询为准。

> 💡 CloudQ 智能顾问还支持成本优化、故障诊断、混沌演练、容量监测等全方位能力，欢迎继续探索。
