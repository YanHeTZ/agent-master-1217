# 前端权限控制实施计划（Frontend Permission Plan）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 本仓库本轮**只产出设计文档，不编写代码**。

**Goal:** 在前端建立统一的认证状态与权限上下文，实现路由守卫、菜单过滤、按钮级权限组件、403 页面与 401/403 统一处理，使菜单、路由、按钮按 PRD 6.7 的权限矩阵显示与访问；Mock 模式保持全部功能可用。

**Architecture:** 新增 `AuthProvider`（React Context）包裹整个路由，启动时若有 token 则调用 `GET /api/v1/users/me` 获取 `CurrentUser`（含 `is_superuser`、`roles`、`permissions`），提供 `hasPermission`/`hasAnyPermission`（匹配规则与后端一致）；`RequirePermission` 包裹路由元素（无权限渲染 403 内容/页面），`PermissionGate` 控制页面内操作按钮显隐；`DashboardLayout` 按权限过滤菜单并决定“模型管理”去向；`apiClient` 统一处理 HTTP 401 / 业务码 401 与 HTTP 403。权限快照仅登录成功、应用初始化（刷新）、重新登录时拉取，路由切换不重新请求。

**Tech Stack:** React 19.2、TypeScript ~5.9（strict、noUnusedLocals、noUnusedParameters）、React Router 7.13、Vite 7.2、Tailwind CSS 4 + shadcn/Radix、现有 `services` 层（`USE_MOCK` 切换 mock/api）。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（V2.0，2026-12-17）第 6.5、6.6、6.7、7.1~7.4、8.1、9.2 节

**Related Plans:** `architecture-plan.md`、`rbac-plan.md`、`auth-plan.md`、`user-plan.md`、`ui-design-plan.md`、各业务模块计划（`agent-plan.md` 等）。

## Global Constraints

- 权限匹配函数必须与后端完全一致（PRD 6.2.4）：`is_superuser` → `*` → 精确 → `模块:*` → 拒绝；禁止前缀/子串匹配，大小写敏感。
- 权限集合只在以下时机拉取：登录成功、应用初始化（含页面刷新）、重新登录；**路由切换不重新请求 `/users/me`**。
- 刷新页面 `loading` 期间显示加载态，不闪现 403、不错误隐藏菜单。
- 无权限表现：菜单隐藏；操作按钮（新增/删除/发布/启停/分配/上传/测试等）**不渲染（隐藏）**，只读内容正常展示；路由无权限进入 403 页面（`/403` 或守卫内渲染 403 组件，含“返回首页”）。
- 401（HTTP 状态或响应体 `code===401`）：清 token 与本地用户状态 → 跳 `/login`；不得停留业务页持续报错。
- 403：不退登、不清 token，抛出可识别错误（含“无权限”提示），页面展示提示不崩溃。
- Mock 模式（`VITE_USE_MOCK=true`）：`getCurrentUser` 返回 `is_superuser: true`、`permissions: ["*"]`、`roles: [{id:1, code:"admin", name:"管理员"}]`，全部页面按超管可用。
- 无新增运行依赖（不引入状态管理库、不新增前端测试运行器）；`npm run lint`、`npm run build` 必须通过。
- 未列出的路由（`/conversations*`、`/analytics*`、`/system/api-keys`、`/system/audit`、`/system/alerts`、`/system/settings`、`/profile`、`/settings`、`/`）保持“仅需登录”。
- 不做移动端/小程序适配；PC Web 桌面浏览器。

## Review Focus

1. 首次进入/刷新时权限尚未返回：`/agents` 必须展示加载态而非先渲染 403 或隐藏菜单再恢复（用例 FE-01）。
2. 仅有 `provider:list` 的用户：菜单“模型管理”显示且点击去 `/models/providers`；有 `model:list` 时去 `/models`；两者都无时菜单隐藏（用例 FE-05）。
3. `operator` 进入 Agent/Prompt/知识库/工具/模型页面：有权限按钮可见、删除及未授权按钮隐藏；不要因某按钮隐藏导致表格操作列错位（用例 FE-07、FE-09~FE-12）。
4. 401 与 403 分流：token 失效时任意业务请求 401 → 清态跳 `/login`；403 时保持登录态并仅在页面提示“无权限”，不清 token、不跳登录页（用例 FE-15、FE-16）。
5. Mock 模式与 `VITE_USE_MOCK` 判定：`USE_MOCK` 仅在显式 `'false'` 时关闭（现有 `services/config.ts`），Mock 登录后 `getCurrentUser` 返回超管权限，所有路由与按钮可用（用例 FE-18）。

---

## 一、现状与目标

### 1.1 现状

| 位置 | 现状 |
|---|---|
| `app/src/App.tsx` | `AuthGuard` 只判断本地 token（`authService.isLoggedIn()`）；无 `/403` 路由；无 `AuthProvider` |
| `app/src/layouts/DashboardLayout.tsx` | 菜单硬编码：工作台、Agent管理、模型管理、Prompt管理、知识库、工具管理、对话日志、数据统计、系统管理分组（用户/角色/权限/API密钥/审计/告警/系统配置）；全部可见 |
| `app/src/services/api/client.ts` | 仅处理 `res.status===401`（清 token、`window.location.href='/login'`）；业务响应 `code===401` 未处理；无 403 专门处理 |
| `app/src/services/api/auth.ts`、`mock/auth.ts`、`services/auth.ts` | 仅有 `getCaptcha`/`login`/`logout`/`isLoggedIn`；无 `getCurrentUser` |
| `app/src/services/api/system.ts` | `getCurrentUser()` 返回 `BackendUser`（无角色/权限字段） |
| 页面 | `app/src/pages/**` 所有操作按钮无权限控制 |

### 1.2 目标

- 新增 `AuthContext` + `AuthProvider` + `useAuth()`。
- 新增 `RequirePermission`、`PermissionGate`、`usePermission()`、403 页面 `Forbidden.tsx`（路由 `/403`）。
- 路由权限映射、菜单过滤、模型管理动态去向。
- `apiClient` 401/403 处理与 `PermissionDeniedError`。
- 各业务页面按钮权限接入（各模块计划负责具体页面）。
- 登录页登录成功后初始化权限；刷新页面恢复；Mock 模式兼容。

### 1.3 不在本轮范围

不改动页面业务逻辑与数据适配层（除权限控制）；不做权限管理 UI 形态改造；不为无后端模块（对话日志/数据统计/系统扩展页）新增权限码；不引入前端测试运行器。

---

## 二、设计

### 2.1 认证状态与权限上下文

**文件**：`app/src/contexts/AuthContext.tsx`（新建）、`app/src/services/types/auth.ts`（新建）

**类型（与后端 `GET /users/me` 字段一致，snake_case 原样保留）**

| 类型 | 字段 |
|---|---|
| `RoleBrief` | `id: number`、`code: string`、`name: string` |
| `CurrentUser` | `id: number`、`username: string`、`email: string`、`is_active: boolean`、`is_superuser: boolean`、`roles: RoleBrief[]`、`permissions: string[]` |

**`useAuth()` 返回契约**

| 成员 | 类型 | 说明 |
|---|---|---|
| `user` | `CurrentUser \| null` | 当前用户 |
| `permissions` | `string[]` | 有效权限码（登录会话快照） |
| `isSuperuser` | `boolean` | 是否超管（`user?.is_superuser ?? false`） |
| `loading` | `boolean` | 初始化/刷新拉取 `/users/me` 中 |
| `initialized` | `boolean` | 是否完成一次初始化判断 |
| `hasPermission(code: string): boolean` | 方法 | 超管 true；`permissions` 含 `*`；精确；`code` 为 `模块:动作` 且含 `模块:*`；否则 false |
| `hasAnyPermission(codes: string[]): boolean` | 方法 | 任一 `hasPermission` 为真 |
| `refresh(): Promise<void>` | 方法 | 重新拉取 `/users/me`（登录成功后调用） |
| `logout(): void` | 方法 | 清 token、清状态、跳 `/login` |

**状态流转**

```
应用启动（AuthProvider 挂载）
  ├─ 无 token → user=null, loading=false, initialized=true（未登录）
  └─ 有 token → loading=true → GET /users/me
        ├─ 成功 → user/权限写入状态 → loading=false
        ├─ HTTP 401 / 业务 code 401 → 清 token/清状态 → 跳 /login
        └─ 网络错误 → 保留 token，展示重试入口（不置为“无权限”）
登录成功
  └─ authService.login 保存 token → refresh() → 初始化成功 → 跳转首页/来源页
```

- `AuthProvider` 位于 `BrowserRouter` 内、`Routes` 外层（登录页也包裹，便于登录后调用 `refresh` 与读取状态）。
- 路由切换不触发 `/users/me` 请求。
- `loading=true` 时 `RequirePermission` 不渲染 403 也不隐藏菜单，由布局/入口展示加载态。
- 401 全局处理：`apiClient` 清 token 并触发统一“会话失效”路径（清理 AuthContext 状态 + 跳转 `/login`），避免多处重复逻辑；跳转时要保证不循环重定向。

### 2.2 路由守卫与 403 页面

**文件**：`app/src/components/RequirePermission.tsx`、`app/src/pages/Forbidden.tsx`（新建）

- `RequirePermission` 属性：`permission?: string`、`anyOf?: string[]`、`children`。校验逻辑：`loading` → 加载态；未登录 → 由 `AuthGuard` 负责跳转；无权限 → 渲染 403 内容（或跳转 `/403`，推荐直接渲染 403 组件并保留 URL 可选；两者选其一且与 `/403` 页面共用 `Forbidden` 组件）；有权限 → 渲染 `children`。
- `/403` 路由：登录后可直接访问（仅需登录），展示“403 无权访问该页面”、说明、“返回首页”（`/`）与“退出登录”按钮；复用 `docs/ui/v10_403.html` 的视觉规范。
- 路由权限表（PRD 6.7.2，实施时在 `App.tsx` 逐条包裹）：

| 路由 | 所需权限 |
|---|---|
| `/`、`/profile`、`/settings`、`/403` | 仅需登录 |
| `/agents`、`/agents/:id`、`/agents/:id/test`、`/agents/:id/versions`、`/agents/:id/monitor` | `agent:list` |
| `/agents/create` | `agent:create` |
| `/agents/:id/edit` | `agent:update` |
| `/models`、`/models/:id/test` | `model:list` |
| `/models/create` | `model:create` |
| `/models/:id/edit` | `model:update` |
| `/models/providers` | `provider:list` |
| `/prompts`、`/prompts/:id/versions` | `prompt:list` |
| `/prompts/create` | `prompt:create` |
| `/prompts/:id/edit` | `prompt:update` |
| `/knowledge`、`/knowledge/:id`、`/knowledge/:id/documents`、`/knowledge/:id/segments`、`/knowledge/:id/test` | `knowledge:list` |
| `/knowledge/create` | `knowledge:create` |
| `/tools`、`/tools/:id` | `tool:list` |
| `/tools/create` | `tool:create` |
| `/system/users` | `user:list` |
| `/system/roles` | `role:list` |
| `/system/permissions` | `permission:list` |
| `/conversations*`、`/analytics*`、`/system/api-keys`、`/system/audit`、`/system/alerts`、`/system/settings` | 仅需登录 |

### 2.3 菜单可见性

**文件**：`app/src/layouts/DashboardLayout.tsx`

| 菜单 | 显示条件 | 点击去向 |
|---|---|---|
| 工作台 | 仅需登录 | `/` |
| Agent管理 | `agent:list` | `/agents` |
| 模型管理 | `model:list` 或 `provider:list` | 有 `model:list` → `/models`；仅有 `provider:list` → `/models/providers` |
| Prompt管理 | `prompt:list` | `/prompts` |
| 知识库 | `knowledge:list` | `/knowledge` |
| 工具管理 | `tool:list` | `/tools` |
| 对话日志、数据统计 | 仅需登录（本轮不控制） | 各自路由 |
| 系统管理（分组） | 至少有一个子菜单可见时显示 | — |
| └ 用户管理 | `user:list` | `/system/users` |
| └ 角色管理 | `role:list` | `/system/roles` |
| └ 权限管理 | `permission:list` | `/system/permissions` |
| └ API密钥/审计日志/告警规则/系统配置 | 仅需登录（本轮不控制） | 各自路由 |

- 面包屑逻辑随菜单与当前路径保持现有行为；隐藏菜单不改变路由注册。
- 用户信息区展示 `user.username` / `user.email`；`logout()` 清态跳登录。

### 2.4 按钮/操作级权限组件

**文件**：`app/src/components/PermissionGate.tsx`（新建）、`usePermission()` hook（可放在 `AuthContext.tsx` 导出）

- `PermissionGate` 属性：`permission: string`（或 `anyOf: string[]`）、`children`、可选 `fallback`（默认 `null`，即不渲染）；内部使用 `usePermission().hasPermission`。
- `usePermission()` 返回 `{ hasPermission, hasAnyPermission, isSuperuser }`（从 `AuthContext` 派生，便于页面调用）。
- 按钮权限映射（PRD 6.7.4，各页实施细则见对应模块计划）：

| 操作类型 | 权限码 |
|---|---|
| 新建/创建 | 用户 `user:create`、角色 `role:create`、权限 `permission:create`、Agent `agent:create`、模型 `model:create`、Prompt `prompt:create`、知识库 `knowledge:create`、工具 `tool:create` |
| 编辑/保存 | 用户 `user:update`（预留）、角色 `role:update`、权限 `permission:update`、Agent `agent:update`、模型 `model:update`、Prompt `prompt:update`、知识库 `knowledge:update`、工具 `tool:update` |
| 删除/确认删除 | 对应模块 `模块:delete` |
| Agent 启动/停止 | `agent:control` |
| Agent 发布/回滚 | `agent:publish` |
| Prompt 发布/回滚 | `prompt:publish` |
| 工具启用/禁用 | `tool:update` |
| 工具测试 | `tool:test` |
| 供应商连接测试 | `provider:test` |
| 供应商新建/编辑/删除 | `provider:create`/`provider:update`/`provider:delete` |
| 知识库上传文档 | `knowledge:upload` |
| 知识库文档重试、分段编辑、配置修改 | `knowledge:update` |
| 知识库检索测试 | `knowledge:test` |
| 用户分配角色 | `user:assign` |
| 角色分配权限 | `role:assign` |

- 无权限的按钮不渲染；列表表格的操作列保持表头与对齐；页面主体只读信息正常展示。
- 若因权限快照陈旧触发接口 403：页面捕获并展示“无权限访问该资源”提示，不崩溃、不退登。

### 2.5 API 客户端与认证服务改造

**文件**：`app/src/services/api/client.ts`、`app/src/services/api/auth.ts`、`app/src/services/mock/auth.ts`、`app/src/services/auth.ts`、`app/src/services/api/system.ts`

| 变更点 | 设计 |
|---|---|
| `apiClient.handleResponse` | ① HTTP 401 或响应体 `json.code === 401` → 清 token（`tokenStorage.remove()` + 清本地用户缓存）→ 触发会话失效（跳 `/login`，记录来源路径可选）；抛 `UnauthorizedError`；② HTTP 403 或 `json.code === 403` → 不登出，抛出 `PermissionDeniedError`（`status=403`、`message` 取后端 message 或“无权限访问该资源”）；③ 其他非 2xx 与业务码保持现有抛出错误行为（可抛统一 `ApiError`，保证现有页面按 `message` 展示） |
| `PermissionDeniedError` / `UnauthorizedError` | 在 `client.ts` 导出可识别错误类型（`name` 或 `status` 字段判定），供页面 `catch` 分支展示提示 |
| `authService` | 新增 `getCurrentUser(): Promise<CurrentUser>`；`login` 仅保存 token；`logout` 清 token + 用户缓存 |
| `apiAuthService.getCurrentUser` | 调 `GET /users/me`（经 `apiClient.get`，或 raw 请求但需传递 401/403 语义：推荐 `apiClient.get`） |
| `mockAuthService.getCurrentUser` | 返回 `{id:1, username:<username>, email, is_active:true, is_superuser:true, roles:[{id:1,code:"admin",name:"管理员"}], permissions:["*"]}` |
| `apiSystemService.getCurrentUser` | 返回类型改为 `CurrentUser`（或删除重复实现统一走 `authService`） |
| 401 循环保护 | 已在 `/login` 时不重复跳转；`apiClient` 清态操作幂等 |

### 2.6 加载、错误与边界状态

| 场景 | 表现 |
|---|---|
| 首次打开有 token 的页面（刷新） | 全屏/布局加载态，等待 `/users/me` 完成再渲染菜单与路由内容 |
| 无 token 访问业务路由 | `AuthGuard` 跳 `/login`（现有行为） |
| 登录后 `/users/me` 返回 401 | 清 token，停留登录页并提示 |
| `/users/me` 网络错误 | 展示重试卡片/按钮，不误判为无权限；不清 token |
| 路由无权限 | 403 页面，不发起该页面业务数据请求 |
| 页面操作 403 | 操作位置/全局 toast 提示“无权限访问该资源”，保持页面与登录态 |
| 任意请求 401 | 清态跳 `/login`，重新登录后可继续使用 |
| Mock 模式 | 无需后端即可登录，全部菜单/路由/按钮可见 |
| `operator` 仅只读页面 | 列表与详情可访问，写操作按钮隐藏，无布局错位 |

### 2.7 页面改造清单（与模块计划对应）

| 页面 | 改造点 | 所属计划 |
|---|---|---|
| `Login.tsx` | 登录成功后 `refresh()` 初始化用户权限；验证码/错误处理 | `auth-plan.md` |
| `DashboardLayout.tsx` | 菜单过滤、模型管理动态去向、系统管理分组可见性、用户信息/退出 | 本计划 |
| `App.tsx` | 包裹 `AuthProvider`、路由权限映射、`/403` 路由 | 本计划 |
| `system/Users.tsx` | `user:create`/`user:delete`/`user:assign` 按钮显隐 | `user-plan.md` |
| `system/Roles.tsx` | `role:create`/`role:update`/`role:delete`/`role:assign` 按钮与分配权限弹窗 | `role-plan.md` |
| `system/Permissions.tsx` | `permission:create`/`permission:update`/`permission:delete` 按钮 | `permission-plan.md` |
| `agent/*` | `agent:create`/`agent:update`/`agent:delete`/`agent:control`/`agent:publish` | `agent-plan.md` |
| `model/List.tsx`、`Create.tsx` | `model:create`/`model:update`/`model:delete` | `model-plan.md` |
| `model/Providers.tsx` | `provider:create`/`provider:update`/`provider:delete`/`provider:test` | `provider-plan.md` |
| `prompt/*` | `prompt:create`/`prompt:update`/`prompt:delete`/`prompt:publish` | `prompt-plan.md` |
| `knowledge/*` | `knowledge:create`/`knowledge:update`/`knowledge:delete`/`knowledge:upload`/`knowledge:test` | `knowledge-plan.md` |
| `tool/*` | `tool:create`/`tool:update`/`tool:delete`/`tool:test` | `tool-plan.md` |
| 其他页面（工作台、对话日志、数据统计、系统扩展页、Profile、Settings） | 仅需登录，不改动业务逻辑 | — |

---

## 三、任务分解

### Task 1: 前端认证类型、服务与 AuthContext

**Files:**
- Create: `app/src/contexts/AuthContext.tsx`、`app/src/services/types/auth.ts`
- Modify: `app/src/services/api/client.ts`、`app/src/services/api/auth.ts`、`app/src/services/mock/auth.ts`、`app/src/services/auth.ts`、`app/src/services/api/system.ts`
- Test: `npm run lint`、`npm run build` + 手工用例 FE-01~FE-19

**Interfaces:**
- Consumes: `GET /api/v1/users/me`（`CurrentUser` 结构）、`tokenStorage`、`USE_MOCK`。
- Produces:
  - `CurrentUser`、`RoleBrief` 类型
  - `AuthProvider`、`useAuth()`（返回 `user/permissions/isSuperuser/loading/initialized/hasPermission/hasAnyPermission/refresh/logout`）
  - `usePermission()` 返回 `{hasPermission, hasAnyPermission, isSuperuser}`
  - `authService.getCurrentUser(): Promise<CurrentUser>`
  - `apiClient` 401/403 统一处理与 `PermissionDeniedError`/`UnauthorizedError`
  - `PermissionGate`（属性 `permission` / `anyOf` / `children` / `fallback`）

- [ ] **Step 1: 定义类型与匹配函数**
  按 2.1 定义 `RoleBrief`/`CurrentUser`；实现纯函数 `matchesPermission(permissions, isSuperuser, code)`（与后端五步一致，无前缀/子串匹配、大小写敏感），供 `hasPermission` 使用。
- [ ] **Step 2: 改造认证服务与 apiClient**
  `apiAuthService.getCurrentUser` 调 `/users/me`；`mockAuthService.getCurrentUser` 返回超管用户；`services/auth.ts` 透出 `getCurrentUser`；`client.ts` 按 2.5 处理 401/403 并导出错误类型与跳转逻辑（清 token 幂等，`/login` 不重复跳转）。
- [ ] **Step 3: 实现 AuthProvider**
  实现 2.1 的状态流转：启动有 token 调 `getCurrentUser`；`loading`/`initialized` 语义正确；网络错误保留重试；`refresh()` 供登录后调用；`logout()` 清态跳转；监听会话失效清理状态。
- [ ] **Step 4: 实现 PermissionGate 与 RequirePermission**
  `PermissionGate` 无权限返回 `fallback ?? null`；`RequirePermission` 在 `loading` 时渲染加载态、无权限渲染 403 内容、有权限渲染子元素；`Forbidden.tsx`（`/403`）含返回首页/退出登录。
- [ ] **Step 5: 验证**
  `cd app && npm run lint`、`cd app && npm run build` 通过；手工验证 Mock 模式登录后权限为 `*`、`operator` 登录后状态字段正确。

### Task 2: 应用入口、路由守卫与菜单过滤

**Files:**
- Modify: `app/src/main.tsx`、`app/src/App.tsx`、`app/src/layouts/DashboardLayout.tsx`、`app/src/components/AuthGuard.tsx`（如需兼容）
- Reference: PRD 6.7.2、6.7.3；`docs/ui/v10_403.html`

**Interfaces:**
- Consumes: Task 1 的 `AuthProvider`、`useAuth`、`usePermission`、`RequirePermission`、`Forbidden`。
- Produces: 2.2 路由权限表落地、`/403` 路由、2.3 菜单规则、加载态展示。

- [ ] **Step 1: 包裹 AuthProvider 与 `/403` 路由**
  `main.tsx`（或 `App.tsx` 顶层）在 `BrowserRouter` 内包裹 `AuthProvider`；新增 `/403` 路由（登录可见）；`AuthGuard` 未登录跳转 `/login` 保持不变；`loading` 期间显示全局加载态。
- [ ] **Step 2: 逐路由包裹 RequirePermission**
  按 2.2 表为 Agent/Model/Prompt/Knowledge/Tool/System 路由包裹 `RequirePermission`（共用组件如 `Create.tsx` 按路由分别传权限）；未列出的路由不包裹权限（仅登录）。
- [ ] **Step 3: 菜单过滤与动态去向**
  `DashboardLayout` 按 2.3 使用 `hasPermission`/`hasAnyPermission` 过滤菜单；模型管理项点击路径按 `hasPermission("model:list") ? "/models" : "/models/providers"` 计算；系统管理分组仅在有可见子项时显示；菜单不隐藏“仅需登录”项。
- [ ] **Step 4: 验证**
  `npm run lint`、`npm run build` 通过；手工用例 FE-01~FE-06 通过：刷新不闪现 403、菜单按角色隐藏、模型管理去向正确、系统分组显隐正确。

### Task 3: 页面按钮权限接入与统一 403 提示

**Files:**
- Modify: 各业务页面（清单见 2.7；具体改动在各模块计划 Task 2 中执行）
- Reference: PRD 6.7.4 按钮权限映射、各模块计划

**Interfaces:**
- Consumes: `PermissionGate`、`usePermission()`、`PermissionDeniedError`。
- Produces: 所有 PRD 6.7.4 映射的按钮按权限隐藏；页面操作 403 统一提示不退登。

- [ ] **Step 1: 建立页面 403 提示约定**
  统一提示文案“无权限访问该资源”（后端 message 优先）；列表/表单操作捕获 `PermissionDeniedError` 展示 toast 或内联错误，不触发全局登出。
- [ ] **Step 2: 按模块计划接入按钮权限**
  依次完成 system（用户/角色/权限）、agent、model/provider、prompt、knowledge、tool 页面；每个按钮映射到 PRD 6.7.4 对应权限码；无权限时隐藏且不破坏布局。
- [ ] **Step 3: 验证**
  `npm run lint`、`npm run build` 通过；手工用例 FE-07~FE-14 通过（`operator` 与只读自定义角色逐页核对按钮显隐）。

### Task 4: 手工验收与回归

**Files:**
- Reference: `testing-plan.md`、各模块计划验收标准

**Interfaces:**
- Consumes: Task 1~3 结果、后端运行服务。
- Produces: PRD 9.2 全部前端验收项的通过记录。

- [ ] **Step 1: 运行 lint/build**
  `cd app && npm run lint`、`npm run build`（Windows 使用 `npm.cmd` 如遇策略限制）均通过。
- [ ] **Step 2: 角色场景验收**
  `admin`：全部页面与按钮与改造前一致；`operator`：按 2.2/2.3/2.4 与各模块表核验；只读自定义角色：仅只读页面与内容；无权限访问管理页/创建页 403。
- [ ] **Step 3: 会话与异常场景验收**
  刷新保持登录与权限；清 token/过期后请求跳 `/login`；403 不退登；Mock 模式全功能可用；网络错误可重试。

---

## 四、验收标准（PRD 9.2 对应）

- [ ] `npm run lint`、`npm run build` 通过。
- [ ] `admin` 登录：菜单、页面、按钮与改造前一致且全部可用。
- [ ] `operator` 登录：菜单不显示系统管理用户/角色/权限；业务菜单按权限显示；有权限按钮可见；删除与未授权测试/上传按钮隐藏；直接访问 `/system/users`、`/agents/create` 等无权限路由显示 403 页；直接调用无权限接口收到 403 时提示“无权限”且不退登。
- [ ] token 过期或被清除后发起请求自动跳 `/login`，重新登录后可用。
- [ ] 刷新页面保持登录态与权限，不出现菜单闪现/误拦截。
- [ ] Mock 模式（`VITE_USE_MOCK=true`）可登录并按全部权限正常运行。
- [ ] 权限匹配实现与后端一致（超管、`*`、精确、`模块:*`、大小写敏感、拒绝前缀/子串）。

---

## 五、风险与依赖

| 风险/依赖 | 说明 | 应对 |
|---|---|---|
| 依赖后端 `/users/me` 新结构 | 字段 `is_superuser`/`roles`/`permissions` 由 `user-plan.md` 提供 | 先完成后端 Task 1；Mock 实现独立返回同结构 |
| 401 与登录页请求分流 | 登录/验证码请求走 raw fetch，不走 `apiClient` | 保持 `rawGet/rawPost` 仅用于 `/captcha`、`/auth/login`；`getCurrentUser` 走 `apiClient` 或等价的 401 处理 |
| 共用页面组件多路由权限 | `agent/Create.tsx`、`model/Create.tsx`、`prompt/Create.tsx` 同时承载 create/edit | 权限判断放在路由层 `RequirePermission`，组件不做路径判断；按钮权限按 `usePermission` 判断 |
| 刷新时权限加载与 403 闪现 | 权限未返回前若无条件拦截会误判 | `loading` 期间渲染加载态；`RequirePermission` 三态明确（loading/denied/allowed） |
| 权限快照陈旧 | 管理员改权限后用户未刷新，页面按钮仍在但接口 403 | 后端 403 兜底 + 前端统一提示；刷新/重新登录更新快照（PRD 6.7.1 设计决策） |
| 现有页面类型与后端字段差异 | 前端类型使用 camelCase/string id，后端 snake_case/int | 仅新增认证类型镜像后端字段；业务页面适配层不动，避免大范围改造 |
| Windows npm 执行策略 | `npm.ps1` 可能被禁用 | 使用 `npm.cmd run lint/build` |
