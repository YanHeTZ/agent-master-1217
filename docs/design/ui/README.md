# 辰光 Agent 平台 · UI 原型（极昼蓝 Polar Daylight）

面向企业智能体运营场景的静态 UI 原型：覆盖 **模型 / 供应商 / Prompt / 知识库 / 工具 / Agent 全生命周期**，以及基于 PRD V3 第七章的 **RBAC 权限治理**。整体采用商用科技风、淡蓝主调，**不使用红色与粉色**，所有页面均带模拟数据与可点击跳转。

> 静态原型仅用于设计评审与交互演示，不连接真实后端；所有数据来自 `assets/js/data.js`。

## 快速开始

| 入口 | 说明 |
|------|------|
| [index.html](index.html) | 原型索引：25 个页面的分组导航、截图缩略图与设计令牌 |
| [login.html](login.html) | 登录页：演示账号 `admin / 123456`、`operator / 123456`，验证码输入任意 4 位字符 |
| [dashboard.html](dashboard.html) | 工作台：默认进入的管理员视角主屏 |

直接用浏览器打开 HTML 文件即可，无需构建、无需联网、无外部字体/图片/CDN 依赖。

## 目录结构

```
docs/design/ui/
├── index.html                  # 原型索引（画廊）
├── 其他 25 个页面 HTML         # login.html … profile.html（结构与内容）
├── assets/
│   ├── css/
│   │   ├── app.css             # 设计令牌、重置、应用外壳、公共组件（按钮/表格/弹窗/图表/登录/403）
│   │   └── pages.css           # 各业务页面专属布局、响应式规则与工具类
│   └── js/
│       ├── data.js             # window.DB 模拟数据（权限、角色、用户、资产、日志、图表数据）
│       ├── charts.js           # window.Charts 手写 SVG/CSS 图表库（折线/面积、条形、热力图、迷你图）
│       ├── app.js              # 图标、应用外壳、RBAC 视角切换、弹窗、Toast、表格与分页工具
│       ├── pages-dashboard.js  # 登录、工作台、数据统计、个人中心
│       ├── pages-assets.js     # Agent / 模型 / 供应商 / Prompt / 知识库 / 工具
│       └── pages-ops.js        # 对话日志、系统管理（用户/角色/权限/密钥/审计/告警/配置）
├── screenshots/                # 26 张高清 PNG（每页面 1 张 + 索引页）
├── README.md                   # 本文件
└── ChenguangAgentDesign.md     # 设计系统说明（已同步为极昼蓝基线）
```

**分离约定**：所有页面均为纯 HTML 结构，`<style>`、内联 `style=""`、内联事件处理器与内联 `<script>` 均为 0；样式与脚本全部位于 `assets/` 独立文件中。

## 页面清单（25 页 + 索引）

| # | 页面 | HTML | 原型路由 | 页面级权限 | 高清截图 |
|---|------|------|----------|-----------|----------|
| 01 | 登录 | `login.html` | `/login` | 公开 | `screenshots/01-login.png` |
| 02 | 工作台 | `dashboard.html` | `/` | 仅需登录 | `screenshots/02-dashboard.png` |
| 03 | Agent 管理 | `agents.html` | `/agents` | `agent:list` | `screenshots/03-agents.png` |
| 04 | Agent 详情 | `agent-detail.html` | `/agents/:id` | `agent:list` | `screenshots/04-agent-detail.png` |
| 05 | 创建 Agent | `agent-create.html` | `/agents/create` | `agent:create` | `screenshots/05-agent-create.png` |
| 06 | 模型管理 | `models.html` | `/models` | `model:list` | `screenshots/06-models.png` |
| 07 | 模型供应商 | `providers.html` | `/models/providers` | `provider:list` | `screenshots/07-providers.png` |
| 08 | Prompt 管理 | `prompts.html` | `/prompts` | `prompt:list` | `screenshots/08-prompts.png` |
| 09 | Prompt 编辑 | `prompt-editor.html` | `/prompts/:id/edit`（或新建） | 编辑需 `prompt:update`；新建需 `prompt:create` | `screenshots/09-prompt-editor.png`（编辑态） |
| 10 | 知识库 | `knowledge.html` | `/knowledge` | `knowledge:list` | `screenshots/10-knowledge.png` |
| 11 | 知识库详情 | `knowledge-detail.html` | `/knowledge/:id` | `knowledge:list` | `screenshots/11-knowledge-detail.png` |
| 12 | 工具管理 | `tools.html` | `/tools` | `tool:list` | `screenshots/12-tools.png` |
| 13 | 工具详情 | `tool-detail.html` | `/tools/:id` | `tool:list` | `screenshots/13-tool-detail.png` |
| 14 | 对话日志 | `conversations.html` | `/conversations` | 仅需登录 | `screenshots/14-conversations.png` |
| 15 | 会话详情 | `conversation-detail.html` | `/conversations/:id` | 仅需登录 | `screenshots/15-conversation-detail.png` |
| 16 | 数据统计 | `analytics.html` | `/analytics` | 仅需登录 | `screenshots/16-analytics.png` |
| 17 | 用户管理 | `system-users.html` | `/system/users` | `user:list` | `screenshots/17-system-users.png` |
| 18 | 角色管理 | `system-roles.html` | `/system/roles` | `role:list` | `screenshots/18-system-roles.png` |
| 19 | 权限管理 | `system-permissions.html` | `/system/permissions` | `permission:list` | `screenshots/19-system-permissions.png` |
| 20 | API 密钥 | `system-api-keys.html` | `/system/api-keys` | 仅需登录 | `screenshots/20-system-api-keys.png` |
| 21 | 审计日志 | `system-audit.html` | `/system/audit` | 仅需登录 | `screenshots/21-system-audit.png` |
| 22 | 告警规则 | `system-alerts.html` | `/system/alerts` | 仅需登录 | `screenshots/22-system-alerts.png` |
| 23 | 系统配置 | `system-settings.html` | `/system/settings` | 仅需登录 | `screenshots/23-system-settings.png` |
| 24 | 403 无权限 | `403.html` | `/403` | 静态异常态（默认运营人员视角） | `screenshots/24-403.png` |
| 25 | 个人中心 | `profile.html` | `/profile` | 仅需登录 | `screenshots/25-profile.png` |
| — | 原型索引 | `index.html` | — | — | `screenshots/00-index.png` |

> 路由为 React 前端目标路由；静态原型通过同目录 HTML 文件与查询参数（如 `?id=2`）模拟跳转。

## 设计系统：极昼蓝 Polar Daylight

### 色彩

| 角色 | 令牌 | 色值 | 用途 |
|------|------|------|------|
| 画布 | `--bg` | `#F2F7FC` | 页面冰蓝底 |
| 表面 | `--surface` | `#FFFFFF` | 面板与卡片 |
| 主文字 | `--ink` | `#0E2742` | 标题、关键数字、深墨蓝主视觉 |
| 强调 | `--blue-600` | `#1668C7` | 主按钮、链接、选中态 |
| 亮强调 | `--blue-500` / `--blue-400` | `#257DE0` / `#4FA8E8` | 图表主色、渐变、聚焦 |
| 冰蓝 | `--blue-200` | `#BFE0F8` | 装饰弧线、弱强调底 |
| 线条 | `--line` | `#D8E6F2` | 边框与分隔线 |
| 成功 | `--success` | `#0F7A66` | 运行中、已发布、通过 |
| 提醒 | `--amber` / `--amber-ink` | `#B7791F` / `#8A5A12` | 告警、静默、待处理 |
| 危险/失败 | `--danger` / `--danger-ink` | `#3C566F` / `#2E475F` | 以玄墨蓝灰替代红色，用于删除/失败/停用 |

- **无红色、无粉色**：错误、删除、告警等语义全部由蓝灰 + 琥珀 + 图标与文字标签共同表达，不单靠颜色。
- **图表三色** `#257DE0 / #0E9F8E / #B7791F` 已通过 dataviz 调色校验（CVD 可辨度、明度带、对比度）。
- 主视觉使用「晨光弧线 / 深墨蓝 Dawn 面板」贯穿登录页、工作台、403、索引与品牌区块。

### 字体

- 展示与数字：`Bahnschrift` → `Segoe UI Variable Display` → `Microsoft YaHei UI`
- 正文：`Segoe UI Variable Text` → `Microsoft YaHei UI` → `PingFang SC`
- 代码与等宽：`Cascadia Code` → `Consolas`
- 纯系统字体栈，无外部字体请求。

### 布局与组件

- PC 优先，**1440 × 900** 为设计基线；布局在 1280 / 1120 / 900 三档栅格下自适应。
- 应用外壳：244px 淡冰侧边栏 + 60px 半透明顶栏（面包屑、全局搜索、视角切换、告警、账号）。
- 标注型组件：统计带（`.stat-band`）、筛选条（`.filter-bar`）、分段控件、标签、状态 Badge、进度条、版本时间线、对话气泡、调用链路 Trace、代码块、弹窗、确认框、Toast、命令面板（`Ctrl/Cmd + K`）。
- 手写 SVG 图表：多系列面积/折线（悬停十字线 + Tooltip + 键盘方向键）、水平排行条、水平/垂直柱、热力图、Sparkline。

## RBAC 视角（原型演示控制）

顶栏提供三视角切换（当前视角按钮展开菜单），选择会写入 `sessionStorage` 并在页面间保持；`403.html` 作为固定异常态展示运营人员视角，不显示视角切换按钮：

| 视角 | 身份 | 权限集合 | 可见范围 |
|------|------|----------|----------|
| 管理员 | `admin` | 超管 `is_superuser=true`，通配 `*` | 全部页面与操作（46 项权限 + 通配） |
| 运营人员 | `operator` | 19 项业务权限 | Agent/Prompt/知识库/工具/模型/供应商/对话/统计 + 系统管理中的 API 密钥/审计/告警/系统配置；不可删除、不可访问用户/角色/权限页 |
| 只读访客 | `viewer` | 6 项 `*:list` 权限（business 模块列表权限） | 业务模块（Agent / 模型 / 供应商 / Prompt / 知识库 / 工具）列表浏览，模型菜单指向「模型管理」；此外仍可访问 PRD 7.10.3 规定的仅需登录页面（对话日志、数据统计、API 密钥、审计日志、告警规则、系统配置）与个人中心。若某角色仅有 `provider:list` 而没有 `model:list`，模型菜单才会自动指向「模型供应商」 |

- 权限匹配规则与 PRD 7.10 一致：超管放行 → `*` → 精确匹配 → `module:*`；无前缀或子串模糊匹配。
- 页面元素通过 `data-permission` / `data-any-permission` 声明权限；无权限的按钮、菜单、操作自动隐藏。
- 页面级路由权限写入 `<body data-page-permission>`，无权限时不渲染业务内容并展示内联 403。
- 视角选择写入 `sessionStorage`（`cg_view`），在页面间跳转时保持；登录页会清除已保存视角并重置为管理员视角；`403.html` 固定展示运营人员视角且隐藏视角切换。
- 系统管理下仅需登录的 4 个页面（API 密钥/审计日志/告警规则/系统配置）遵循 PRD 7.10.3：任何登录视角均可见。

## 模拟数据

`assets/js/data.js` 提供 `window.DB`：

- 权限：46 项（系统管理 14 + 业务模块 31 + 通配 `*`），含保留权限 `user:update`
- 角色 6 个（admin / operator / knowledge_ops / model_engineer / auditor / viewer）
- 用户 13 位、Agent 14 个（含配置、版本、Prompt、知识库、工具绑定）、供应商 6 家、模型 10 个
- Prompt 15 个（已发布 13 个、草稿 2 个；已发布 Prompt 近 7 日使用量合计 718,580，等于绑定这些模板的 13 个 Agent 的 7 日调用量之和——另一草稿 Agent「招聘初筛助手」调用量为 0，绑定草稿模板「招聘初筛评估」；草稿「营销邮件撰写」未被绑定）、知识库 8 个（文档合计 155 篇，知识库 1「产品帮助中心」含 18 篇文档 / 1,284 个分段；其余知识库按自身 `documents` 数量生成文档与示例分段）、检索结果 4 条
- 工具 12 个（HTTP API 7 · 内置 3 · 自定义 2），每个工具均有独立的接口配置、鉴权方式、请求头/参数、Function Calling 定义、测试输入输出、调用元信息与最近调用；内置/自定义工具在详情页展示「该类型工具运行在平台内部，无需配置 HTTP 请求头与鉴权凭证。」说明
- 对话 14 条：每条均可打开会话详情，包含对应问法的多轮消息回放与按步骤生成的调用链路 Trace（默认会话 0421 为完整 4 条消息 + 7 步链路示例）
- API 密钥 5 个、审计日志 18 条、告警规则 6 条
- 工作台与数据统计图表序列、KPI、模型用量、评估、热力图数据
- 口径一致：平台近 7 日调用 718,580 次 = 日趋势合计 = 各 Agent 调用合计 = 各模型调用合计 = 模型分布合计（含「其他模型 220,740」）= 已发布 Prompt 使用量合计；今日 128,460 次为趋势最后一天；工作台「Agent 调用排行」「模型调用分布」均为近 7 日口径；Agent 在线 10 / 14；Agent 加权平均成功率 95.8%；通义千问系列占比 36.3%；近 7 日成本合计 ¥1,842.60；启用工具按调用量加权成功率 97.3%、平均延迟 227 ms；各 Agent 绑定的模型、Prompt、知识库与工具均存在于对应资产清单

## 交互演示清单

- 登录页：验证码绘制/刷新、密码显隐、演示账号填充、校验错误提示、登录跳转工作台
- 工作台/统计：悬停图表 Tooltip 与十字线、周期按钮、排名与告警跳转
- Agent：搜索/类型/状态筛选、分页、启停确认、版本发布、回滚、测试对话弹窗（详情页与预览区均可打开）
- 创建 / 编辑 Agent：`agent-create.html` 为新建（需 `agent:create`），`agent-create.html?id=1` 为编辑（需 `agent:update`，回填名称、模型、Prompt、系统提示词、知识库与工具绑定并同步右侧预览）。模型（默认选中模型管理中标记为默认的 GPT-4o）、Prompt 模板、知识库与工具选项均从 `window.DB` 动态生成，14 个 Agent 均可完整回填；步骤锚点、临时参数滑块、右侧实时预览、发布检查
- 模型/供应商：筛选、连通性测试弹窗、新增/编辑弹窗、删除确认
- Prompt：分类标签、状态筛选、分页、版本记录查看、新建与编辑共用编辑器（`?id=` 编辑已有 Prompt，无参数为新建；编辑/新建切换页面权限与标题）、变量识别与预览
- 知识库：新建/删除、文档搜索与分页、失败重试、上传弹窗、分段预览、检索测试（无 `knowledge:test` 权限时提示不可用）、配置表单；知识库详情按 `?id=` 载入对应知识库的文档与分段，上传/删除后统计、页签计数与概览同步刷新
- 工具：筛选/测试/启停/注册弹窗；工具详情在线测试控制台（模拟延迟输出）与最近调用
- 对话：筛选分页、会话详情对话回放与 Trace 链路
- 系统管理：用户角色分配、新建用户；角色权限按模块分组勾选（admin 通配只读）；权限新增/编辑（编码只读）；API 密钥复制/轮换/吊销/新建（一次性明文弹窗）；告警新建/静默/恢复/编辑；配置 5 个分区切换与保存/测试提示
- 个人中心：46 项权限码清单、账户安全、通知偏好、快捷入口
- 全局：`Ctrl/Cmd + K` 命令面板、`Esc` 关闭弹窗、Toast、复制到剪贴板

## 高清 PNG 截图

- 位置：`screenshots/`，共 **26 张**（`00-index.png` + `01`–`25` 对应 25 个页面）。
- 规格：1440px 宽视口、`deviceScaleFactor: 2`，输出宽度统一为 **2880px**；高度按页面完整内容展开（逻辑高度 900–1638px，对应 PNG 1800–3276px），保证整页无截断。
- 生成方式：无头 Microsoft Edge（Playwright `playwright-core`），每页加载后等待图表与脚本渲染完成再截图；`09-prompt-editor.png` 使用 `prompt-editor.html?id=1`，展示编辑既有 Prompt 的状态。
- 索引页 `index.html` 的每张卡片缩略图即引用对应 PNG，可点击缩略图或「查看页面」进入静态页面。

## 技术约定

- 纯原生 HTML5 + CSS3（自定义属性）+ ES6，无构建工具、无第三方运行时依赖。
- 每个页面只含结构；公共外壳（侧边栏/顶栏/命令面板）由 `app.js` 在运行时渲染，页面主体通过 `<div data-page-content>` 注入 `<main class="page">`。
- 图标为集中维护的内联 SVG 路径表，HTML 中使用 `<span data-icon="..."></span>` 占位，加载后自动替换。
- 所有模拟交互只修改内存中的 `window.DB` 或 DOM，刷新页面后恢复初始状态。

## 验证记录

使用无头 Edge 对全部 25 个页面与索引页进行了自动化检查：

- 全页加载：**0 个** console error / pageerror / 资源加载失败；无横向溢出滚动（装饰性 SVG 超出部分已由外壳裁剪）。
- 交互冒烟：23 项用例全部通过，覆盖登录跳转、三视角菜单/按钮显隐、视角跨页保持、运营人员访问用户管理内联 403、403 默认视角、Agent 测试对话弹窗、工具详情初始输出与测试运行、用户/角色/权限弹窗、Prompt 分页、知识库页签、配置分区、索引 25 张卡片与缩略图加载、Agent 搜索过滤。
- 回归用例：34 项断言全部通过，覆盖登录密码校验、工作台在线数、各工具详情独立配置与测试单次触发、各会话详情回放与链路计数、知识库按 `id` 过滤文档与上传后计数刷新、检索测试权限与按钮恢复、新建密钥限速与范围、API 密钥/用户/权限/告警统计刷新、只读视角下 Prompt 回滚隐藏、Agent 编辑态回填与只读拦截、个人中心随视角切换身份与权限清单、403 隐藏视角切换、全程 0 JS 报错。
- 修订验证：25 项断言全部通过，覆盖 14 个 Agent 编辑态完整回填（模型 / Prompt 模板 / 知识库 / 工具）、新建 Agent 默认模型 GPT-4o 与全量选项、工作台「近 7 日」口径与 6 行模型分布（含其他模型 220,740）、Prompt 15 个统计与新增分类筛选、数据统计与会话日志口径修正、全程 0 JS 报错。
- 数据校验：`data.js` 中无悬空引用——所有 Agent 的 `modelName`、`promptName`、`knowledge`、`tools` 均存在于对应资产清单；已发布 Prompt 的 `usage` 等于绑定它的 Agent 的 `calls7d` 之和（合计 718,580）；草稿 Prompt 使用量为 0 且未被运行中的 Agent 绑定。
- 产物规范：HTML/JS 中内联 `style`、`<style>`、内联事件处理器、内联 `<script>` 均为 0；全部本地 `href/src` 指向存在文件（`index.html` 缩略图在截图生成后校验全部可加载）；无外部网络链接。
