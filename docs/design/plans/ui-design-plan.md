# UI 设计与静态原型实施计划（UI Design Plan）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 本仓库本轮**只产出设计文档，不编写页面代码**；本计划定义静态原型（HTML + CSS + JavaScript）的页面清单、设计规范、权限视觉规则与交付任务，供后续原型更新与 React 实现对照。

**Goal:** 基于现有 `docs/ui/v1~v9` 静态原型与 `docs/design/ui/ChenguangAgentDesign.md`，建立覆盖全部 PC 页面的 UI 设计规范与静态原型交付清单，重点补充**登录页、403 无权限页、系统管理（用户/角色/权限）页面**及**按权限显示/隐藏菜单与操作按钮**的原型表现。

**Architecture:** UI 原型为纯静态 HTML + 内联 CSS + 原生 JavaScript（无构建、无框架、无外部依赖），直接双击/浏览器打开 `docs/ui/*.html` 即可评审；页面间通过相对链接跳转；交互数据使用内联 JS 模拟；权限表现通过页面上的“视角切换（admin / operator）”与元素上的 `data-permission` 属性演示。React 正式页面遵循同一套视觉令牌、布局、组件形态与权限规则（见 `frontend-permission-plan.md`）。

**Tech Stack:** 静态 HTML5 + CSS3（CSS 变量）+ 原生 JavaScript（ES6）；字体栈 `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`；图标使用内联 SVG。正式前端为 React 19 + TypeScript + Tailwind CSS 4 + shadcn/Radix。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（V2.0，2026-12-17）

**Related Plans:** `architecture-plan.md`、`frontend-permission-plan.md`、`rbac-plan.md` 及各业务模块计划（各模块计划包含该模块的页面级权限与原型需求）。

## Global Constraints

- 仅面向 **PC 桌面浏览器**（目标分辨率 1440×900，最低支持 1280×720，≥1024 可用）；不做移动端（鸿蒙/Android/iOS）与微信小程序适配，现有 `@media (max-width: 768px)` 折叠规则仅保留不冲突。
- 原型文件只允许 **HTML + CSS + JavaScript** 静态实现，不引入 npm、构建工具、外部 CDN、外部图片或网络请求依赖；断网可直接打开。
- 视觉基线以 `docs/ui/v1~v9` 现有 CSS 变量为准（深色侧栏 `#0F172A` + 蓝色强调 `#2563EB`）；`docs/design/ui/ChenguangAgentDesign.md` 中的品牌色（`#2C3E50`/`#EFA47F`/`#1ABC9C`/`#D7393B` 等）仅作为品牌辅助说明，不在本轮替换全站主色（决策见 2.1）。
- 权限表现按 PRD 6.7.3 / 6.7.4：菜单无权限**隐藏**；创建/编辑/删除/发布/启停/分配/上传/测试等操作按钮无权限**不渲染**，页面只读内容正常展示；路由无权限展示 403 页面。
- 本轮无权限控制的页面（`/conversations*`、`/analytics*`、`/system/api-keys`、`/system/audit`、`/system/alerts`、`/system/settings`、`/`、`/profile`、`/settings`）保持仅需登录、对所有已登录用户可见。
- 原型内容必须使用中文界面文案，术语与 PRD 一致（权限码、角色名、页面名）；不得出现“智能助手”入口（本轮不实现）。
- 可访问性：正文对比度符合 WCAG AA（≥4.5:1）；保留键盘焦点样式；语义化标签；尊重 `prefers-reduced-motion`。
- 原型只用于设计评审，不参与前后端运行；不改变 `app/` 正式页面代码（正式页面改造见 `frontend-permission-plan.md` 与各模块计划）。

## Review Focus

1. 无权限时“隐藏操作按钮”而不是禁用置灰导致页面出现空操作列或布局塌陷；预期列头仍保留、行内操作区为空或仅剩有权限项，表格不错位（原型评审 + 前端手工验收用例）。
2. 仅有 `provider:list` 而无 `model:list` 的用户：菜单显示“模型管理”但点击必须去 `/models/providers` 而不是 `/models`（原型与前端菜单规则验证用例）。
3. 刷新页面或首次进入时权限尚未返回的 `loading` 状态：不得先闪现 403 页或隐藏全部菜单（验收用例：有 token 刷新 `/agents`，先显示加载态，再显示页面）。
4. `operator` 在只读页（如 Agent 列表）只能看到授权内按钮：启动/停止/发布可见（`agent:control`/`agent:publish` 在 operator 权限内），编辑可见，创建可见，**删除不可见**；而 Prompt/知识库/工具页面的删除及未授权测试/创建按钮按各自权限隐藏（逐页核对 6.7.4 映射）。
5. 登录页在未登录状态下展示验证码/错误提示时，不依赖全局权限上下文；401 跳回登录页后不出现“页面开发中”或空白（登录页独立于 `DashboardLayout`，验收用例覆盖）。

---

## 一、设计原则与视觉规范

### 1.1 设计原则（沿用 `ChenguangAgentDesign.md`）

1. **辨识性**：深色侧栏 + 浅灰主区 + 白色卡片 + 蓝色强调的 B 端中后台视觉，避免通用 SaaS 卡片堆叠。
2. **可用性**：信息层级清晰——页面标题/副标题 → 统计卡片或筛选栏 → 表格/表单；关键操作固定在右上或表格行尾。
3. **一致性**：全站统一颜色、圆角、间距、按钮与状态徽标语义；同类页面（列表/详情/表单）结构一致。
4. **反馈及时**：操作有 loading、成功 toast、失败错误提示；删除等破坏性操作有确认弹窗。
5. **权限透明**：无权限入口直接隐藏，越权路由进入 403 页并给出返回首页路径，不让用户在业务页面中“撞墙”。

### 1.2 视觉令牌（以现有原型 CSS 变量为基线，锁定）

| 类别 | 令牌 | 值 | 用途 |
|---|---|---|---|
| 侧栏 | `--sidebar-dark` | `#0F172A` | 侧栏背景 |
| 侧栏 | `--sidebar-text` | `#CBD5E1` | 侧栏文字/图标 |
| 侧栏 | `--sidebar-active` | `#2563EB` | 选中菜单背景 |
| 主区 | `--main-bg` | `#F1F5F9` | 页面背景 |
| 卡片 | `--card` | `#FFFFFF` | 卡片/表格背景 |
| 边框 | `--border` | `#E2E8F0` | 分割线/卡片边框/输入框边框 |
| 文字 | `--text` / `--text-muted` | `#1E293B` / `#64748B` | 主文字/次要文字 |
| 强调 | `--accent` / `--accent-light` | `#2563EB` / `#DBEAFE` | 主按钮、链接、选中态、徽标背景 |
| 状态 | `--success` / `--warning` / `--danger` | `#10B981` / `#F59E0B` / `#EF4444` | 成功/警告/错误与删除 |
| 圆角 | `--radius-lg` / `--radius-md` / `--radius-sm` | `8px` / `6px` / `4px` | 卡片 / 按钮输入 / 徽标小控件 |
| 布局 | 侧栏宽度 / 顶栏高度 / 内容内边距 / 内容最大宽度 | `240px` / `56~64px` / `24px` / `1200px` | 页面骨架 |
| 字体 | 基础字号 / 行高 | `14px`（正文表格）/ `1.6`；标题 `24px` 700 | 中后台密度优先 |
| 表格 | 表头/斑马纹/悬停 | 大写 12px 次要色表头；悬停 `#F8FAFC`；行分隔 `--border` | 数据列表统一 |

> **设计决策（记录差异）**：`docs/design/ui/ChenguangAgentDesign.md` 原始提案的配色（深蓝灰 `#2C3E50`、暖金 `#EFA47F`、薄荷绿 `#1ABC9C`、余烬红 `#D7393B`）与 `docs/ui/v1~v9` 实际 CSS 变量不一致；原型与现有 React 实现（Tailwind/shadcn 蓝色系）已形成事实基线，本轮**不整体换肤**，仅在 `ChenguangAgentDesign.md` 中注明“品牌色参考，页面主令牌以原型/实现为准”，避免全站回归。

### 1.3 页面骨架（DashboardLayout）

- 左侧固定侧栏 240px：Logo「辰光 Agent」→ 菜单分组（工作台、Agent管理、模型管理、Prompt管理、知识库、工具管理、对话日志、数据统计、系统管理）→ 底部当前用户（头像首字 + 用户名 + 邮箱）。
- 顶栏 56px：面包屑（首页 > 当前页 / 系统管理 > 子页）；右侧用户下拉（个人中心、系统设置、退出登录）。
- 内容区：最大宽度 1200px 居中；页面标题 + 副标题；筛选/搜索栏；卡片或表格。
- 菜单项与原型页面映射：

| 菜单 | 显示条件（PRD 6.7.3） | 点击去向 | 原型 |
|---|---|---|---|
| 工作台 | 仅需登录 | `/` | `v1_dashboard.html` |
| Agent管理 | `agent:list` | `/agents` | `v2_agents.html` |
| 模型管理 | `model:list` 或 `provider:list` | 有 `model:list` → `/models`；仅 `provider:list` → `/models/providers` | `v3_models.html` |
| Prompt管理 | `prompt:list` | `/prompts` | `v4_prompts.html` |
| 知识库 | `knowledge:list` | `/knowledge` | `v5_kb.html` |
| 工具管理 | `tool:list` | `/tools` | `v6_tools.html` |
| 对话日志 | 仅需登录 | `/conversations` | `v7_conversations.html` |
| 数据统计 | 仅需登录 | `/analytics` | `v8_analytics.html` |
| 系统管理（分组） | 任一子菜单可见时显示 | — | `v9_system.html` + `v9a~v9c` |
| └ 用户管理 | `user:list` | `/system/users` | `v9a_system_users.html`（新增） |
| └ 角色管理 | `role:list` | `/system/roles` | `v9b_system_roles.html`（新增） |
| └ 权限管理 | `permission:list` | `/system/permissions` | `v9c_system_permissions.html`（新增） |
| └ API密钥/审计日志/告警规则/系统配置 | 仅需登录 | 各自路由 | `v9_system.html`（现有系统页覆盖概览/告警/审计） |

---

## 二、页面清单与原型交付

### 2.1 原型文件清单

| 文件 | 路由 | 说明 | 状态 |
|---|---|---|---|
| `docs/ui/v0_login.html` | `/login` | 登录页（账号、密码、验证码刷新、错误提示、提交 loading） | **新增** |
| `docs/ui/v1_dashboard.html` | `/` | 工作台（统计卡、Agent 排行、告警） | 更新权限视角演示 |
| `docs/ui/v2_agents.html` | `/agents`（含创建/详情/测试/版本/监控状态说明） | Agent 列表与管理 | 更新权限视角演示 |
| `docs/ui/v3_models.html` | `/models`、`/models/providers` 等 | 模型与供应商 | 更新权限视角演示 |
| `docs/ui/v4_prompts.html` | `/prompts` 等 | Prompt 管理 | 更新权限视角演示 |
| `docs/ui/v5_kb.html` | `/knowledge` 等 | 知识库管理 | 更新权限视角演示 |
| `docs/ui/v6_tools.html` | `/tools` 等 | 工具管理 | 更新权限视角演示 |
| `docs/ui/v7_conversations.html` | `/conversations` | 对话日志（仅需登录） | 保持 + 菜单权限标注 |
| `docs/ui/v8_analytics.html` | `/analytics` | 数据统计（仅需登录） | 保持 + 菜单权限标注 |
| `docs/ui/v9_system.html` | `/system/*` 扩展页 | 系统概览/告警/审计（仅需登录项） | 保持 + 菜单权限标注 |
| `docs/ui/v9a_system_users.html` | `/system/users` | 用户管理：列表/搜索/新建/删除/分配角色 | **新增** |
| `docs/ui/v9b_system_roles.html` | `/system/roles` | 角色管理：列表/新建/编辑/删除/分配权限 | **新增** |
| `docs/ui/v9c_system_permissions.html` | `/system/permissions` | 权限管理：列表/搜索/新建/编辑/删除 | **新增** |
| `docs/ui/v10_403.html` | `/403` | 无权限页（403 插画/文案 + 返回首页 + 当前账号） | **新增** |
| `docs/ui/ChenguangAgentPrototype.json` | — | 原型结构 DSL（页面、组件、交互点）同步补充新页面与权限属性 | 更新 |
| `docs/design/ui/ChenguangAgentDesign.md` | — | 设计说明：令牌决策、页面清单、权限视觉规范、组件状态 | 更新 |

### 2.2 各页面设计要点（重点在新增页面与权限相关状态）

#### 2.2.1 登录页 `v0_login.html`

- 布局：左侧品牌区（Logo、平台名「辰光 Agent」、一句话价值说明），右侧登录卡片（宽约 400px）；或居中卡片；≥1024 时左右分栏。
- 字段：用户名、密码、验证码输入框 + 验证码图片（点击刷新），登录按钮；表单校验错误与后端业务错误（10001~10004）在表单顶部/字段下方展示，不跳转。
- 状态：提交中按钮 loading 禁用；验证码加载失败可重试；不显示侧栏/面包屑。
- 与权限关系：公开页面，不依赖 `AuthProvider` 权限数据；登录成功后跳转首页或来源页。

#### 2.2.2 403 无权限页 `v10_403.html`

- 独立页面（可复用 DashboardLayout 或居中等宽卡片，建议放在布局内以便返回导航）；内容：大号 `403`、文案“抱歉，您没有权限访问该页面”、说明“如需访问请联系管理员分配相应权限”、按钮“返回首页”（去 `/`）与“退出登录”。
- 不展示任何业务数据；不自动跳转；保留当前登录态。

#### 2.2.3 系统管理·用户管理 `v9a_system_users.html`

- 列表列：用户名、邮箱、状态（启用/禁用）、角色标签、最后登录、创建时间、操作。
- 操作区：新建用户（`user:create`）、分配角色（`user:assign`，弹窗内加载角色列表，需配套 `role:list`）、删除（`user:delete`）；无权限按钮隐藏。
- 分配角色弹窗：角色多选（角色名 + 编码 + 描述），保存后刷新列表；取消/确认按钮。

#### 2.2.4 系统管理·角色管理 `v9b_system_roles.html`

- 列表列：角色名称、编码、描述、权限数量、操作（编辑 `role:update`、分配权限 `role:assign`、删除 `role:delete`）；新建（`role:create`）。
- 分配权限弹窗：按模块分组的权限码多选（依赖 `permission:list` 加载权限清单），显示权限名称 + 权限码；内置角色 `admin`/`operator` 给出“内置角色权限由系统同步”提示（PRD 6.8.4 约定），是否禁用编辑为设计建议（原型可标注提示，不强制）。

#### 2.2.5 系统管理·权限管理 `v9c_system_permissions.html`

- 列表列：权限名称、权限码、描述、创建时间、操作（编辑 `permission:update`、删除 `permission:delete`）；搜索 + 新建（`permission:create`）。
- 说明文案：权限码格式 `模块:动作`，支持通配 `模块:*` 与 `*`；新增/编辑弹窗中权限码仅创建时可填、编辑时只读（与后端 `PermissionUpdate` 不允许修改 `code` 一致）。

#### 2.2.6 业务页面权限表现（对 `v2~v6` 统一要求）

每个页面顶部放置一个仅用于原型演示的“视角”切换控件：`管理员（admin）` / `运营人员（operator）` / `仅查看（自定义）`。切换时由原生 JS 根据元素上的 `data-permission="模块:动作"` 属性控制其显隐，并在顶部提示当前视角简介。`admin` 视角显示全部入口；`operator` 视角按 PRD 6.8.2 的 19 条权限显示；仅查看视角仅保留 `:list` 页面与只读内容。

| 页面 | 操作 | 权限码 | admin | operator |
|---|---|---|---|---|
| Agent | 新建 Agent | `agent:create` | 显示 | 显示 |
| Agent | 编辑 | `agent:update` | 显示 | 显示 |
| Agent | 启动/停止 | `agent:control` | 显示 | 显示 |
| Agent | 发布/回滚 | `agent:publish` | 显示 | 显示 |
| Agent | 删除 | `agent:delete` | 显示 | **隐藏** |
| Prompt | 新建/编辑 | `prompt:create` / `prompt:update` | 显示 | 显示 |
| Prompt | 发布/回滚 | `prompt:publish` | 显示 | 显示 |
| Prompt | 删除 | `prompt:delete` | 显示 | **隐藏** |
| 知识库 | 上传文档 | `knowledge:upload` | 显示 | 显示 |
| 知识库 | 新建/编辑/配置/分段编辑/文档重试 | `knowledge:create` / `knowledge:update` | 显示 | 显示 |
| 知识库 | 检索测试 | `knowledge:test` | 显示 | 显示 |
| 知识库 | 删除知识库/文档/分段 | `knowledge:delete` | 显示 | **隐藏** |
| 工具 | 启用/禁用（编辑） | `tool:update` | 显示 | 显示 |
| 工具 | 测试 | `tool:test` | 显示 | 显示 |
| 工具 | 新建 / 删除 | `tool:create` / `tool:delete` | 显示 | **隐藏** |
| 模型 | 新建/编辑/删除 | `model:create`/`model:update`/`model:delete` | 显示 | **隐藏**（operator 仅 `model:list`） |
| 模型-供应商 | 新建/编辑/删除/测试连接 | `provider:create`/`provider:update`/`provider:delete`/`provider:test` | 显示 | **隐藏**（operator 仅 `provider:list`） |
| 系统管理 | 所有写操作 | `user:*`/`role:*`/`permission:*` 对应动作 | 显示 | 用户/角色/权限管理菜单子项隐藏，页面 403（仅需登录的扩展子项保留） |

> 上表为原型演示口径；正式实现以 PRD 6.3 权限矩阵与 6.7.4 按钮映射为准。

### 2.3 通用组件与状态规范

| 组件/状态 | 规范 |
|---|---|
| 表格 | 固定表头视觉；行悬停 `#F8FAFC`；行尾操作按钮 hover 出现；空数据展示“暂无数据 + 新建引导（有权限时）” |
| 搜索栏 | 搜索输入 + 查询/重置按钮；按回车或 500ms 防抖触发；搜索中显示轻量 loading |
| 分页 | 总数文案 + 每页条数 + 上一页/页码/下一页；当前页高亮 `--accent`；禁用态降透明度 |
| 状态徽标 | 成功=`--success`、警告=`--warning`、错误=`--danger`、默认=灰；浅色背景深色文字（如 `#DCFCE7/#166534`） |
| 删除确认 | 模态弹窗：标题“确认删除”、说明不可恢复、取消 + 红色“删除”按钮；确认后 loading，成功 toast + 刷新 |
| 表单 | 标签在上、输入框全宽；失焦校验 + 提交校验；错误文案红色显示在字段下方；提交按钮 loading 禁用 |
| 弹窗 | 居中遮罩卡片，标题栏 + 内容 + 底部操作（取消/确认）；Esc 关闭；焦点进入弹窗 |
| 权限隐藏 | 使用 `data-permission` 属性标记；无权限元素 `display:none`；不保留占位；列头布局不塌陷 |
| 加载/错误 | 页面初始化（权限加载中）显示骨架/加载态；接口失败显示错误卡片 + 重试按钮；401 跳登录；403 显示无权限提示 |
| Toast | 右上角轻提示，3 秒自动消失；成功绿色/错误红色/信息中性 |
| 403 页面 | 独立路由 `/403`；`RequirePermission` 拦截时直接渲染同样式内容；含“返回首页” |
| 可访问性 | 按钮/链接可聚焦，`:focus-visible` 可见轮廓；弹窗 `role="dialog"`；图标按钮有 `title`/`aria-label`；`prefers-reduced-motion` 下关闭过渡动画 |

### 2.4 页面 → 路由权限映射（与 PRD 6.7.2 一致）

| 路由 | 所需权限 | 原型 |
|---|---|---|
| `/`、`/profile`、`/settings` | 仅需登录 | v1（`/profile`、`/settings` 以现有 React 页面为准，本轮不新增原型） |
| `/agents`、`/agents/:id`、`/agents/:id/test`、`/agents/:id/versions`、`/agents/:id/monitor` | `agent:list` | v2 |
| `/agents/create` | `agent:create` | v2 |
| `/agents/:id/edit` | `agent:update` | v2 |
| `/models`、`/models/:id/test` | `model:list` | v3 |
| `/models/create` | `model:create` | v3 |
| `/models/:id/edit` | `model:update` | v3 |
| `/models/providers` | `provider:list` | v3 |
| `/prompts`、`/prompts/:id/versions` | `prompt:list` | v4 |
| `/prompts/create` | `prompt:create` | v4 |
| `/prompts/:id/edit` | `prompt:update` | v4 |
| `/knowledge`、`/knowledge/:id`、`/knowledge/:id/documents`、`/knowledge/:id/segments`、`/knowledge/:id/test` | `knowledge:list` | v5 |
| `/knowledge/create` | `knowledge:create` | v5 |
| `/tools`、`/tools/:id` | `tool:list` | v6 |
| `/tools/create` | `tool:create` | v6 |
| `/system/users` | `user:list` | v9a |
| `/system/roles` | `role:list` | v9b |
| `/system/permissions` | `permission:list` | v9c |
| `/403` | 仅需登录 | v10 |
| 其他既有路由（对话日志/数据统计/系统扩展页） | 仅需登录 | v7/v8/v9 |

---

## 三、原型交付任务分解（仅静态文件，不涉及业务代码）

### Task 1: 新增登录页与 403 页原型

**Files:**
- Create: `docs/ui/v0_login.html`、`docs/ui/v10_403.html`
- Reference: `docs/ui/v1_dashboard.html`（CSS 变量与字体基线）、PRD 6.1、6.6、6.7.2

**Interfaces:**
- Consumes: 现有原型的 CSS 变量命名（`--sidebar-dark`、`--accent`、`--danger` 等）；PRD 错误码文案（10001~10004）与 403 文案。
- Produces: 两个独立可打开的静态页面；`v0_login.html` 登录成功演示跳转 `v1_dashboard.html`；`v10_403.html` “返回首页”链接 `v1_dashboard.html`。

- [ ] **Step 1: 实现 `v0_login.html`**
  按 2.2.1：左右分栏（≥1024）登录卡片；用户名/密码/验证码输入；验证码图片区域支持点击刷新（纯前端模拟）；表单校验 + 业务错误提示区；提交按钮 loading 态；不引用外部资源。
- [ ] **Step 2: 实现 `v10_403.html`**
  按 2.2.2：403 标识、无权限文案、当前账号展示、“返回首页”“退出登录”按钮；样式沿用 DashboardLayout 视觉令牌（可用简化骨架，不要求完整菜单）。
- [ ] **Step 3: 自检**
  浏览器直接打开两文件：布局在 1280×720 与 1440×900 无横向滚动；验证码点击有刷新反馈；错误提示可展示；控制台无报错。

### Task 2: 新增系统管理三页原型

**Files:**
- Create: `docs/ui/v9a_system_users.html`、`docs/ui/v9b_system_roles.html`、`docs/ui/v9c_system_permissions.html`
- Reference: `docs/ui/v9_system.html`（侧栏/表格/弹窗样式）、PRD 6.3.1~6.3.3、6.7.4、6.8

**Interfaces:**
- Consumes: Task 1 建立的通用视觉与权限演示约定；PRD 6.7.4 按钮权限映射。
- Produces: 三页静态原型，均带侧栏、面包屑“系统管理 > xxx”、视角切换（admin/operator）、列表与弹窗交互（新建/编辑/删除确认/分配角色/分配权限）。

- [ ] **Step 1: 用户管理页** 按 2.2.3：列表字段、新建用户弹窗、删除确认、分配角色弹窗（角色多选模拟数据）。
- [ ] **Step 2: 角色管理页** 按 2.2.4：列表、新建/编辑弹窗、删除确认、分配权限弹窗（按模块分组的权限码复选，模拟数据覆盖 46 条权限码的分组展示）。
- [ ] **Step 3: 权限管理页** 按 2.2.5：搜索、列表、新建/编辑弹窗（编辑时权限码只读）、删除确认。
- [ ] **Step 4: 权限视角自检** 切换视角为 `operator` 时三页侧栏隐藏用户管理/角色管理/权限管理三个菜单项（系统管理分组保留并示意仅需登录的 API密钥/审计日志/告警规则/系统配置扩展项，可链接到 `v9_system.html`），页面内容区显示 403 提示（或链接到 `v10_403.html`）；`admin` 视角全部操作可见。

### Task 3: 为现有业务原型补充权限视角与权限标注

**Files:**
- Modify: `docs/ui/v1_dashboard.html`、`v2_agents.html`、`v3_models.html`、`v4_prompts.html`、`v5_kb.html`、`v6_tools.html`、`v7_conversations.html`、`v8_analytics.html`、`v9_system.html`
- Reference: PRD 6.7.3、6.7.4、6.8.2

**Interfaces:**
- Consumes: 现有原型的侧栏、表格、行内操作按钮、弹窗结构；2.2.6 的按钮—权限映射表。
- Produces: 每个页面上的 `data-permission` 标注、视角切换控件与原生 JS 显隐逻辑；侧栏菜单项标注所需权限；系统管理分组按子菜单可见性显示。

- [ ] **Step 1: 侧栏导航权限标注统一**
  为各原型侧栏链接增加权限标注（`data-permission` / `data-any-permission`），模型管理按 `model:list`/`provider:list` 动态去向；系统管理分组在无子项可见时隐藏。
- [ ] **Step 2: 业务页面操作按钮标注**
  按 2.2.6 表为创建/编辑/删除/发布/启停/上传/测试/配置等按钮加权限标注；新增“视角”切换（admin/operator/只读）并验证 operator 视角下删除按钮与模型/供应商写按钮隐藏、其他授权按钮可见。
- [ ] **Step 3: 只读与无权限状态**
  各页面在只读视角下仍完整展示列表与详情入口；无 `:list` 权限的菜单隐藏；直接访问对应链接时演示跳转/展示 403 页。
- [ ] **Step 4: 自检**
  逐页浏览器打开检查：admin 视角与改造前视觉一致；operator 视角无空操作列错位；交互（弹窗、搜索、分页、删除确认）仍可用；无控制台错误。

### Task 4: 同步原型 DSL 与设计说明文档

**Files:**
- Modify: `docs/ui/ChenguangAgentPrototype.json`、`docs/design/ui/ChenguangAgentDesign.md`
- Create: `docs/design/plans/ui-design-plan.md`（本文件）

**Interfaces:**
- Consumes: Task 1~3 的页面清单与交互规范。
- Produces: 与静态原型一致的页面结构描述、设计令牌决策记录、页面—权限映射、组件状态说明。

- [ ] **Step 1: 更新原型 JSON** 补充新增页面（登录、403、系统管理三页）条目与权限属性说明，保持既有页面条目兼容。
- [ ] **Step 2: 更新设计说明** 记录视觉令牌决策（1.2 差异说明）、页面清单（2.1）、权限视觉规范（2.2.6/2.3）、PC-only 约定与可访问性要求。
- [ ] **Step 3: 文档一致性检查** 原型文件名、路由、权限码与 `docs/prd/PROJECT_SPEC_V2.md`、`frontend-permission-plan.md` 逐项一致。

---

## 四、验收标准

- [ ] `docs/ui/` 下存在登录页、403 页、用户/角色/权限管理三页原型，且所有 `v*.html` 可用浏览器断网直接打开、无控制台报错。
- [ ] 所有原型在 1280×720 与 1440×900 分辨率下无横向滚动、布局完整（PC 端要求）。
- [ ] `admin` 视角与现有页面视觉/功能一致；`operator` 视角菜单与按钮显示符合 PRD 6.7.3/6.7.4 及 2.2.6 表。
- [ ] 模型管理菜单仅有 `provider:list` 时去 `/models/providers` 的规则在原型与文档中明确。
- [ ] 403 页面、无权限提示、登录错误提示状态完整；可访问性要求已落实。
- [ ] 原型 DSL 与设计说明文档同步更新；无“智能助手”入口；无移动端/小程序页面。
- [ ] 本轮仅产出设计与静态原型文档，不包含 `app/` 正式业务代码改动。
