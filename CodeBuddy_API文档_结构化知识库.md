# CodeBuddy OPENAPI 文档 — 结构化知识库

> **源站**：https://www.codebuddy.cn/apiDocs/index.html  
> **OpenAPI Spec**：https://www.codebuddy.cn/apiDocs/api.yaml  
> **分析时间**：2026-05-21  
> **用途**：知识问答、技术支持、技能开发、API 集成

---

## 一、站点技术分析

### 1.1 页面架构

| 维度 | 详情 |
|------|------|
| **类型** | 静态 SPA（单页应用）|
| **渲染引擎** | Stoplight Elements（开源 API 文档渲染器）|
| **OpenAPI 版本** | 3.0.0 |
| **Spec 加载** | 客户端动态加载 `api.yaml` → Stoplight Elements 渲染 |
| **路由方式** | Hash 路由（`#/paths/..., #/schemas/...`）|
| **页面结构** | 左侧导航树 + 右侧内容区（标准 Stoplight 布局）|

### 1.2 站点导航

```
https://www.codebuddy.cn/apiDocs/
├── index.html        ← API 文档主页（Stoplight Elements）
├── open-platform.html ← 开放平台产品手册
└── cloud-agent.html   ← CloudAgent 相关文档
```

### 1.3 动态加载机制

| 组件 | 加载方式 |
|------|------|
| API 端点内容 | 点击左侧树节点 → JS Hash 路由 → Stoplight 动态渲染 |
| 加密辅助工具 | 点击按钮 → 弹出 Modal（表单：用户名 + 待加密内容 → 生成加密结果）|
| Export 功能 | Stoplight 内置导出（OpenAPI JSON/YAML 下载）|

---

## 二、API 认证体系

### 2.1 服务地址

| 版本 | 域名 |
|------|------|
| **标准版** | `https://api.copilot.tencent.com` |
| **专享版** | 组织实例主域名（如 `ltxxx.copilot.qq.com`）|

### 2.2 API 基础路径

```
{serviceHost}/api/v1
```

### 2.3 认证方式

```
Authorization: Bearer {api-key}
```

- 类型：HTTP Bearer Token
- **全局强制**：所有接口默认需要认证
- API Key 创建：在 CodeBuddy 管理后台生成

### 2.4 通用响应格式（CommonResponse）

```json
{
  "code": 0,          // 0=成功
  "msg": "OK",        // 返回信息
  "requestId": "xxx", // 请求追踪 ID
  "data": {}          // 具体接口的业务数据（可选）
}
```

---

## 三、加密辅助工具

| 属性 | 说明 |
|------|------|
| **位置** | 导航栏最右侧按钮 |
| **渲染方式** | 点击触发 Modal 弹窗 |
| **输入 1** | 企业内用户名称（用于生成密钥），placeholder: "例如: 张三" |
| **输入 2** | 需要加密的内容（密码或手机号），placeholder: "输入明文内容" |
| **输出** | 加密结果（只读文本框，placeholder: "加密后的字符串将显示在这里"）|
| **触发** | 点击「生成加密结果」按钮 |

---

## 四、API 端点全览（7 大类 / 40+ 端点）

### 4.1 成员管理（5 APIs）

| # | 方法 | 路径 | 说明 | 关键参数 |
|:---:|:---:|------|------|------|
| 1 | **GET** | `/enterprises/{enterprise-id}/users` | 查询企业成员列表 | `page`/`pageSize`分页, `keyword`模糊匹配, `dep`部门过滤, `plugin_enabled`插件状态, `use_cache`缓存 |
| 2 | **POST** | `/enterprises/{enterprise-id}/users/{user-id}/update` | 修改企业用户信息 | `userEnterpriseName`, `phone`(+86), `email` |
| 3 | **POST** | `/enterprises/{enterprise-id}/users/{user-id}/delete` | 删除企业用户 | — |
| 4 | **POST** | `/enterprises/{enterprise-id}/users/{user-id}/password/update` | 修改企业用户密码 | `password` |
| 5 | **GET** | `/enterprises/{enterpriseId}/openapi/members` | 查询企业成员列表（v2） | `pageNum`/`pageSize`, `keyword`(用户名/邮箱模糊) |

**成员数据结构（API #1）**：
`uid`, `nickname`, `enterpriseUserName`, `Source`, `pluginEnabled`, `joinEnterpriseAt`, `phone`, `email`, `isCreator`, `roles[{id, name}]`

**成员数据结构（API #5）**：
`userId`(UUID), `userName`, `email`, `departmentIds[]`, `departmentName`, `joinedAt`, `enabled`

---

### 4.2 企业管理（4 APIs）

| # | 方法 | 路径 | 说明 |
|:---:|:---:|------|------|
| 1 | **GET** | `/enterprises/{enterprise-id}/info` | 获取企业基础信息 |
| 2 | **GET** | `/enterprises/{enterprise-id}/license` | 获取企业 License 信息 |
| 3 | **GET** | `/enterprises/{enterprise-id}/metrics/download_url/v2` | 指标下载地址 v2（新面板）|
| 4 | **GET** | `/enterprises/{enterprise-id}/metrics/download_url` | 指标下载地址 v1（旧面板）|

**企业信息响应**：
`enterpriseId`, `enterpriseName`, `enterpriseLogo`, `enterpriseType`, `accountType`, `sso{domain}`, `exclusiveInfo{tencentCloudUin, adminUsername, adminPasswordInit, domain}`

**License 信息响应**：
`seatSize`, `seatUsed`, `pluginEnabledNum`, `licenseExpireAt`

**指标查询参数**：`queries`（逗号分隔指标名）、`range.start`/`range.end`/`range.step`

---

### 4.3 知识库（8 APIs）

| # | 方法 | 路径 | 说明 |
|:---:|:---:|------|------|
| 1 | **GET** | `/enterprises/{enterprise-id}/knowledge-bases` | 获取知识库列表 |
| 2 | **POST** | `/enterprises/{enterprise-id}/knowledge-bases` | 创建知识库 |
| 3 | **POST** | `/enterprises/{enterprise-id}/knowledge-bases/{knowledge-id}/query` | 检索知识库 |
| 4 | **POST** | `/enterprises/{enterprise-id}/knowledge-bases/{knowledge-id}/delete` | 删除知识库 |
| 5 | **POST** | `/enterprises/{enterprise-id}/knowledge-bases/{knowledge-id}/status` | 更新知识库元数据 |
| 6 | **GET** | `/enterprises/{enterprise-id}/knowledge-bases/{knowledge-id}/settings` | 查询知识库设置 |
| 7 | **POST** | `/enterprises/{enterprise-id}/knowledge-bases/{knowledge-id}/settings` | 修改知识库设置 |
| 8 | **POST** | `/enterprises/{enterprise-id}/knowledge-bases/{knowledge-id}/files/update` | 上传文件到知识库 |
| 9 | **GET** | `/enterprises/{enterprise-id}/knowledge-bases/{knowledge-id}/files/update` | 查询文件处理状态 |
| 10 | **POST** | `/enterprises/{enterprise-id}/knowledge-bases/{knowledge-id}/files/{file-id}/delete` | 删除知识库文件 |

**知识库数据结构**：
`name`, `type`(common/custom), `id`, `visible_type`(all/partial), `user_count`, `description`, `file_num`, `updated_at`, `is_enabled`, `retrieval_count`

**创建知识库** → `knowledge_base_name`(≤20字), `knowledge_base_description`(≤30字), `visible_type`

**检索知识库** → `query`(检索文本) → 返回 `items[{score, chunk, metadata{source, source_type, file_name, start_pos, end_pos}}]`

**知识库设置**：
`chunking_setting`, `embedding_model`(bge-m3), `indexing_method`(faiss/flat), `retrieval_method`(dense), `top_k`, `score_threshold`, `is_rerank_enabled`

---

### 4.4 监控指标（6 APIs）

| # | 方法 | 路径 | 说明 |
|:---:|:---:|------|------|
| 1 | **GET** | `/enterprises/{enterprise-id}/metrics` | 企业指标 v1（旧看板）|
| 2 | **POST** | `/enterprises/{enterpriseId}/dashboard/analytics/activity` | 活跃状态分析 |
| 3 | **POST** | `/enterprises/{enterpriseId}/dashboard/analytics/dialog` | 对话分析 |
| 4 | **POST** | `/enterprises/{enterpriseId}/dashboard/analytics/completion` | 补全分析 |
| 5 | **POST** | `/enterprises/{enterpriseId}/dashboard/analytics/generation` | 代码生成分析 |
| 6 | **POST** | `/enterprises/{enterpriseId}/dashboard/member/data` | 分页获取成员数据 |

**Dashboard 通用请求体**：
```json
{
  "timeRange": {"startTime": "ISO8601", "endTime": "ISO8601"},
  "memberFilter": {"type": "all|selected", "data": []},
  "clientFilter": {"type": "all|selected", "data": [{"clientId": "", "versions": {}}]},
  "pluginFilter": {"type": "all|selected", "data": []},
  "viewType": "metrics|trends"
}
```

**Dashboard 通用响应（DashboardResponse）**：
- `summary.metrics[]` → `key`, `name`, `current`, `previous`, `growthRate`, `changeType`
- `charts.charts[]` → `key`, `title`, `type`(pie/donut/bar/line/area), `data`
- `trends.series[]` → `key`, `name`, `type`, `points[{time, value}]`
- `dimension` → `type`, `label`

**各分析模块特有选项**：

| 模块 | 特有选项 |
|------|------|
| activity | `distributionDimension`(clientName/clientVersion/pluginVersion/none) |
| dialog | `distributionDimension`, `abilities{type, data[]}`, `models{type, data[]}` |
| completion | `languageFilter`, `models`, `distributionDimension`, `statisticsType`(count/line/character) |
| generation | `distributionDimension`, `statisticsType`(line/character), `languageFilter` |
| member/data | `pagination{page, pageSize}`, `sortBy`, `sortOrder`(asc/desc), `searchKeyword` |

**成员数据导出维度**（30+ 字段）：对话次数(按 Ask/Craft/Custom/Command/Context/Agent/Knowledge/Action 分类)、补全次数/行数/字符数及采纳率、AI 生成代码行数/字符数及生成率

---

### 4.5 License 管理（3 APIs）

| # | 方法 | 路径 | 说明 |
|:---:|:---:|------|------|
| 1 | **GET** | `/enterprises/{enterpriseId}/openapi/license/overview` | License 概览 |
| 2 | **POST** | `/enterprises/{enterpriseId}/openapi/license/members/query` | 查询用户授权状态 |
| 3 | **POST** | `/enterprises/{enterpriseId}/openapi/license/members/grant` | 批量授权 License |

**License 概览响应**：`totalLicense`, `usedLicense`, `remainingLicense`, `expirationDate`

**授权查询**：输入 `userIds[]` 或 `userNames[]`（至少一选一，最多 200 个）→ 返回 `items[{userId, userName, granted}]`, `invalidUserIds[]`, `invalidUserNames[]`

**批量授权**：输入同上 → 返回 `grantedCount`, `alreadyGrantedUserIds[]`, `failedUserIds[]`, `invalidUserIds[]`, `invalidUserNames[]`, `remainingLicense`

---

### 4.6 用量管理（5 APIs）

| # | 方法 | 路径 | 说明 |
|:---:|:---:|------|------|
| 1 | **GET** | `/enterprises/{enterpriseId}/openapi/usage/default-quota` | 查询企业默认额度 |
| 2 | **POST** | `/enterprises/{enterpriseId}/openapi/usage/default-quota/update` | 调整企业默认额度 |
| 3 | **POST** | `/enterprises/{enterpriseId}/openapi/usage/members/query` | 批量查询成员额度+用量 |
| 4 | **POST** | `/enterprises/{enterpriseId}/openapi/usage/members/limit-query` | 批量查询成员限量配置 |
| 5 | **POST** | `/enterprises/{enterpriseId}/openapi/usage/members/quota/update` | 批量调整指定成员额度 |
| 6 | **POST** | `/enterprises/{enterpriseId}/openapi/usage/departments/{departmentId}/quota/update` | 调整部门下所有成员额度 |

**额度模型**：
- `cycleType`: MONTHLY（月周期）
- `limitType`: `limited` / `unlimited`
- `cycleLimit`: 限量值（Credits），-1 或不传表示不限量

**成员用量数据结构**：`userId`, `userName`, `cycleLimit`, `cycleLimitDisplay`, `monthlyQuotaUsed`, `boostPackageUsed`, `totalUsed`

**成员限量配置数据结构**：`userId`, `userName`, `cycleLimit`, `cycleLimitDisplay`, `operatorId`, `operator`, `operatedAt`

> ⚠️ **重要**：强烈推荐使用 `userIds`（UUID）而非 `userNames`，因用户名含特殊符号/空格/Emoji 等时可能无法匹配。

---

### 4.7 模型管理（9 APIs）

#### 内置模型

| # | 方法 | 路径 | 说明 |
|:---:|:---:|------|------|
| 1 | **GET** | `/enterprises/{enterpriseId}/openapi/models/builtin` | 查询内置模型列表 |
| 2 | **POST** | `/enterprises/{enterpriseId}/openapi/models/builtin/{modelId}/toggle` | 启停内置模型 |
| 3 | **POST** | `/enterprises/{enterpriseId}/openapi/models/builtin/{modelId}/visibility` | 设置内置模型可见范围 |

**内置模型数据结构**：`modelId`(gpt-4o等), `displayName`, `provider`(openai等), `enabled`, `scope`(all/specified), `userIds[]`, `groupIds[]`

#### 自定义模型

| # | 方法 | 路径 | 说明 |
|:---:|:---:|------|------|
| 4 | **GET** | `/enterprises/{enterpriseId}/openapi/models/custom` | 查询自定义模型列表 |
| 5 | **POST** | `/enterprises/{enterpriseId}/openapi/models/custom` | 新增自定义模型 |
| 6 | **GET** | `/enterprises/{enterpriseId}/openapi/models/custom/{modelId}` | 查询自定义模型详情 |
| 7 | **POST** | `/enterprises/{enterpriseId}/openapi/models/custom/{modelId}/delete` | 删除自定义模型 |
| 8 | **POST** | `/enterprises/{enterpriseId}/openapi/models/custom/{modelId}/visibility` | 设置自定义模型可见范围 |

**自定义模型创建参数**：
`displayName`(1~100字), `provider`(openai/azure/other), `baseUrl`, `apiKey`(明文), `modelName`, `contextLength`, `enabled`, `scope`, `userIds[]`, `groupIds[]`

> 创建前会进行连通性测试，测试失败不落库。

#### 用户可用模型

| # | 方法 | 路径 | 说明 |
|:---:|:---:|------|------|
| 9 | **GET** | `/enterprises/{enterpriseId}/openapi/models/available?userId=` | 查询用户可用模型 |

**返回**：综合内置模型启停/可见范围 + 自定义模型可见范围 + 模型策略 → 用户实际可选模型列表

---

## 五、数据 Schema 定义

| Schema | 类型 | 说明 |
|------|:---:|------|
| `CommonResponse` | 通用响应 | `code`(int), `msg`(string), `requestId`(string) |
| `TimeRange` | 时间范围 | `startTime`, `endTime`（ISO 8601）|
| `MemberFilter` | 成员筛选 | `type`(all/selected), `data[]` |
| `ClientFilter` | 客户端筛选 | `type`(all/selected), `data[{clientId, versions}]` |
| `PluginFilter` | 插件筛选 | `type`(all/selected), `data[]` |
| `DashboardResponse` | Dashboard 响应 | `summary{metrics[]}`, `charts{charts[]}`, `trends{series[]}`, `dimension` |

---

## 六、知识问答映射

### Q1: 如何获取 API 认证？
→ 管理员在 CodeBuddy 后台创建 API Key → 请求头加 `Authorization: Bearer {api-key}`

### Q2: 如何管理企业成员？
→ `GET /enterprises/{eid}/users` 查列表 → `POST .../users/{uid}/update` 修改 → `POST .../users/{uid}/delete` 删除

### Q3: 如何管理知识库？
→ `POST /enterprises/{eid}/knowledge-bases` 创建 → `POST .../files/update` 上传文件 → `POST .../query` 检索

### Q4: 如何查看使用数据？
→ Dashboard 系列：`activity`(活跃)/`dialog`(对话)/`completion`(补全)/`generation`(生成) + 成员明细 `member/data`

### Q5: 如何管理 License？
→ `GET .../license/overview` 概览 → `POST .../license/members/grant` 批量授权 → `POST .../license/members/query` 查询状态

### Q6: 如何控制用量？
→ `GET .../usage/default-quota` 查默认额度 → 调整：企业默认/成员/部门三个粒度

### Q7: 如何管理模型？
→ 内置：`GET builtin` → `POST toggle` 启停 → `POST visibility` 可见范围
→ 自定义：`POST custom` 创建 → `GET custom` 列表 → `GET custom/{id}` 详情

---

## 七、技能开发建议

| 技能方向 | API 组合 | 优先级 |
|------|------|:---:|
| **企业成员管理技能** | 成员管理 #1-5 | 高 |
| **知识库集成技能** | 知识库 #1-10（创建/上传/检索/管理）| 高 |
| **用量监控技能** | 用量管理 #1-6 + Dashboard | 中 |
| **模型管控技能** | 模型管理 #1-9 | 中 |
| **加密工具技能** | 加密辅助工具（独立前端组件）| 低 |
| **License 自动化** | License #1-3 | 低 |

### 技能开发通用模式

```
1. 获取 enterpriseId → 
2. 配置 API Key (Bearer Auth) →
3. 构造请求 → 
4. 处理 CommonResponse → 
5. 提取 data 字段 → 
6. 格式化输出
```

---

## 八、技术指标总结

| 指标 | 数值 |
|------|:---:|
| API 端点总数 | 40+ |
| 端点分类数 | 7 大类 |
| Schema 定义数 | 6 个 |
| 认证方式 | Bearer Token |
| OpenAPI 版本 | 3.0.0 |
| 知识库 Embedding 模型 | bge-m3 |
| 索引方式 | faiss / flat |
| Dashboard 图表类型 | pie / donut / bar / line / area |
| 额度周期 | MONTHLY |
| 批量操作上限 | 200（License）/ 1000（可见范围）|
| 用户名查询限制 | 20（用量查询）/ 100（限量配置）|
