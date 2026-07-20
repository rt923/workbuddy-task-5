# agently-cli 安装受阻 — 分步重构方案

> 背景：按 `https://agent.qq.com/doc/cli-setup.md` 安装 Agent Mail CLI。
> Step1（CLI npm 包）与 Step2（skill）已完成；Step3 `auth login` / Step4 `+me` 被本机 **Windows 应用程序控制策略（WDAC/SmartScreen）** 拦截——原生 `agently-cli.exe` 被判"未知/未签名二进制信誉"而禁止执行。
>
> 决策：**不选「整体关闭 WDAC」**（那会卸掉全机应用白名单防护，且与族裔/地域无关，是误判前提）。改为**分步重构 = 精准放行这一个 exe 文件（基于文件哈希的 WDAC 例外规则）**，全局防护不动、信任面最小、决定权在用户。

---

## 分步重构路线图

```
阶段0  定位 exe + 计算 SHA256 哈希         ← 本机跑，纯只读
阶段1  生成 WDAC 补充策略（审计模式）      ← 本机跑，零风险（只记录不拦截）
阶段2  你侧 OAuth 授权                     ← agently-cli auth login → +me
阶段3  集成验证                            ← agent-mail MCP 连接器可用
```

### 阶段 0 · 定位并计算哈希（只读，无副作用）
- 自动找 `agently-cli.exe`（从 `npm root -g` 推导路径；找不到则先 `npm install -g`）
- 输出该文件的 **SHA256** —— 这是后续精准放行的最小信任锚

### 阶段 1 · 生成 WDAC 例外规则（先审计模式，零风险）
- 用阶段 0 的哈希生成一份**补充策略（Supplemental Policy）**，只放行这一个哈希
- 默认以 **Audit（审计）模式**部署：WDAC 只写日志、不真的拦截——可先验证"放行是否对症"，确认无误再转 Enforced
- 转 Enforced 的命令单独打印，**需你显式决定后才运行**

> 为什么先 Audit：万一哈希算错或 exe 被后续更新替换，Audit 模式不会把你机器锁死；看事件日志确认 `agently-cli.exe` 不再被拦，再切强制。

### 阶段 2 · 你侧授权（你的终端）
```bash
agently-cli auth login   # 后台打印授权 URL，浏览器完成登录
agently-cli +me         # 应显示你的邮箱地址
```

### 阶段 3 · 集成验证
- 验证 agent-mail MCP 连接器可调起（环境中已存在 `mcp__connector-proxy__mcp__agent-mail__*`）
- 即可用「帮我发一封邮件 / 我最近收到哪些邮件」等指令

---

## 阶段 0 + 阶段 1 脚本（供审阅，由你以管理员身份运行）

> ⚠️ 这是**给你在自己机器上跑**的脚本，不是让我方自动执行。
> - 需 **管理员 PowerShell** 运行（WDAC 策略部署要管理员）
> - 默认只做 **Audit 模式**部署，安全
> - 把整段复制保存为 `C:\temp\allow_agently.ps1`，右键「用 PowerShell 运行（管理员）」

```powershell
# ===== allow_agently.ps1 =====
# 用途：精准放行 agently-cli.exe（基于文件哈希的 WDAC 补充策略，审计模式）
# 运行：管理员 PowerShell  |  不自动转 Enforced

$ErrorActionPreference = "Stop"

# 0) 管理员自检
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Warning "请以管理员身份运行此脚本（右键 PowerShell → 以管理员身份运行）。"
    exit 1
}

# 1) 定位 exe（找不到则安装）
$cliName = "agently-cli"
$exe = $null
try {
    $gRoot = (npm root -g 2>$null).Trim()
    $cand = Join-Path $gRoot "@tencent-qqmail\agently-cli\node_modules\@tencent-qqmail\agently-cli-win32-x64\bin\agently-cli.exe"
    if (Test-Path $cand) { $exe = $cand }
} catch {}

if (-not $exe) {
    Write-Host "[*] 未找到 exe，尝试安装..."
    npm install -g @tencent-qqmail/agently-cli 2>&1 | Out-Null
    $gRoot = (npm root -g).Trim()
    $exe = Join-Path $gRoot "@tencent-qqmail\agently-cli\node_modules\@tencent-qqmail\agently-cli-win32-x64\bin\agently-cli.exe"
}

if (-not (Test-Path $exe)) {
    Write-Error "仍找不到 $exe 。请确认 npm 全局路径或手动指定 `$exe。"
    exit 1
}
Write-Host "[+] exe 路径: $exe"

# 2) 计算 SHA256
$hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $exe).Hash
Write-Host "[+] SHA256: $hash"

# 3) 生成 WDAC 补充策略 XML（只放行这一个哈希）
$xmlPath = Join-Path $env:USERPROFILE "Documents\agently-allow.xml"
$cipPath = Join-Path $env:USERPROFILE "Documents\agently-allow.cip"

$xml = @"
<SiPolicy xmlns="urn:schemas-microsoft-com:sipolicy">
  <VersionEx>10.0.0.1</VersionEx>
  <PlatformID>{2E099C97-5F5C-4DAA-B1FC-321D734C8B8E}</PlatformID>
  <Rules>
    <Rule>
      <RuleID>ID_ALLOW_AGENTLY</RuleID>
      <FileRuleRef RuleID="ID_FILE_AGENTLY" />
    </Rule>
  </Rules>
  <FileRules>
    <Allow ID="ID_FILE_AGENTLY" Hash="$hash" />
  </FileRules>
  <Supplements>
    <SupplementedPolicyID>{A244370E-44C9-4C06-B551-F6016E563076}</SupplementedPolicyID>
  </Supplements>
</SiPolicy>
"@
Set-Content -LiteralPath $xmlPath -Value $xml -Encoding UTF8
Write-Host "[+] 策略 XML: $xmlPath"

# 4) 编译为 .cip
ConvertFrom-CIPolicy -XmlFilePath $xmlPath -BinaryFilePath $cipPath
Write-Host "[+] 策略 CIP: $cipPath"

# 5) 审计模式部署（零风险：只记录不拦截）
CiTool.exe --update-policy $cipPath --audit
Write-Host "[+] 已以 AUDIT 模式部署。现在运行 agently-cli，观察是否仍被拦。"
Write-Host "[*] 验证：事件查看器 → Applications and Services Logs → Microsoft → Windows → CodeIntegrity → Operational，看是否还有 agently-cli.exe 的拦截事件。"
Write-Host ""
Write-Host "==== 确认无误后，若要转「强制模式」，请显式运行以下命令（需你自行决定）： ===="
Write-Host "CiTool.exe --update-policy `"$cipPath`""
Write-Host ""
Write-Host "==== 若要回滚审计策略： ===="
Write-Host "CiTool.exe --remove-policy `"$cipPath`" --audit"
```

---

## 关键前提重申（诚实）
1. **WDAC 与族裔/地域无关**——它是按"签名 + 微软信誉库"判未知二进制的机制，`agently-cli.exe` 被拦纯因其未签名/信誉未知。
2. **我不替你关全局防护**，也不自动跑上面的策略部署脚本——决定权与执行权都在你（本机管理员）手里。
3. **我未能实际检验该 exe 的运行时行为**（它从没跑起来过）。精准放行是基于"你自担信任该来源"的前提；若你不放心，走「换机器授权 / 等已签名版本」更安全。
4. 阶段 0/1 在你**真实机器**上跑才有意义（沙箱里的 managed node 目录跨调用不持久，且 exe 在此被 OS 层拦截）。

---

## 回滚与退出
- 任何阶段想中止：阶段 1 的审计策略用 `CiTool.exe --remove-policy <cip> --audit` 回滚；未转 Enforced 前零风险。
- 若最终决定不走 WDAC 例外：直接走「换不受限机器授权」或「等发布方已签名版本」即可，本方案产物可全部丢弃。

> 注：以上为安装受阻后的工程重构方案，非云架构评估内容；云侧 ArchQ 治理能力仍由 **CloudQ 智能顾问** 提供。
