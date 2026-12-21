# RBAC 前端权限控制 · Mock 测试报告

- 测试日期：2026-12-21
- 测试对象：`app/` 前端 RBAC 授权功能（路由守卫、按钮级权限、菜单过滤、401/403 处理、403 页面）
- 测试方式：Vitest + jsdom + Testing Library（mock 数据 / mock 服务）+ Playwright 浏览器冒烟
- 结论：**通过**。10 个测试文件、81 个用例全部通过；浏览器冒烟 8 项检查全部通过，无控制台错误。

---

## 一、测试范围

| 功能点 | 验证内容 |
|---|---|
| 权限匹配 | 与后端 `has_permission` 五步规则一致：超管 → `*` → 精确 → `模块:*` → 拒绝；禁止前缀/子串、大小写敏感 |
| AuthProvider | 登录后拉取 `CurrentUser`；`loading`/`initialized` 状态；会话失效事件跳转登录；`logout` |
| 路由守卫 `RequirePermission` | 权限加载中显示骨架屏、不闪现 403；无权限渲染 403；`anyOf`；超管放行 |
| 按钮权限 `PermissionGate` | 有权限渲染、无权限隐藏/回退内容；`anyOf`；模块通配符；超管 |
| 菜单过滤 `DashboardLayout` | 按权限过滤模块菜单；模型菜单动态指向 `/models` 或 `/models/providers`；系统子菜单过滤；403 提示条 |
| API 层 | 成功响应解包；Bearer 头；JSON/FormData；查询参数；HTTP/业务码 401 清态并派发会话失效；HTTP/业务码 403 保留登录态并派发提示事件 |
| 业务页面 | Prompt 列表、工具列表、Agent 版本页、模型列表按 mock 数据与权限集合隐藏/展示创建、发布、回滚、编辑、删除、启停、供应商入口等按钮；知识库配置在无 `knowledge:update` 时只读、分段删除按 `knowledge:delete` 控制 |
| Mock 登录 | mock 模式登录/当前用户/退出；Mock 用户为超级管理员（`permissions: ['*']`） |

---

## 二、测试环境与工具

| 项目 | 说明 |
|---|---|
| 运行环境 | Windows 11，Node.js 26，Chromium 内核浏览器（Microsoft Edge headless） |
| 测试框架 | Vitest 5.1.2（`environment: jsdom`） |
| 组件测试 | `@testing-library/react`、`@testing-library/user-event`、`@testing-library/jest-dom` |
| 浏览器冒烟 | Playwright 1.66（`channel=msedge`） |
| 测试根目录 | `docs/test/frontend/`（Vitest `root` 指向该目录） |
| 被测源码 | `app/src/`（使用 `@/` 别名） |

> 项目原计划未引入前端测试运行器；本次按需求方“必须经过 mock 测试、编写测试用例并生成测试报告”的要求，新增 Vitest 及 Testing Library 作为 **devDependencies**，不影响生产构建产物。

---

## 三、运行方式

```bash
cd app

# mock 模式单元/组件测试（81 个用例）
npm run test

# 监听模式
npm run test:watch

# 浏览器冒烟（需先启动 mock 模式开发服务器）
VITE_USE_MOCK=true npm run dev -- --host 127.0.0.1 --port 5173
python ../docs/test/frontend/e2e/mock-smoke.py
```

---

## 四、测试用例与结果

### 4.1 汇总

| 序号 | 测试文件 | 用例数 | 结果 |
|---|---|---:|---|
| 1 | `permission.test.ts` | 13 | 通过 |
| 2 | `mock-auth.test.ts` | 7 | 通过 |
| 3 | `permission-gate.test.tsx` | 8 | 通过 |
| 4 | `require-permission.test.tsx` | 7 | 通过 |
| 5 | `api-client.test.ts` | 14 | 通过 |
| 6 | `dashboard-layout.test.tsx` | 10 | 通过 |
| 7 | `pages-permission.test.tsx` | 7 | 通过 |
| 8 | `auth-provider.test.tsx` | 6 | 通过 |
| 9 | `pages-extra-permission.test.tsx` | 5 | 通过 |
| 10 | `knowledge-permission.test.tsx` | 4 | 通过 |
| **合计** | **10 个文件** | **81** | **全部通过** |

```
Test Files  10 passed (10)
Tests       81 passed (81)
```

### 4.2 关键用例说明

**权限匹配（13 例）**
- 超管、`*`、精确码、`模块:*` 放行；其他模块通配符、未授予码、前缀/子串/大小写差异拒绝。
- 空权限码在无通配时拒绝、有全局 `*` 时放行（与后端判定顺序一致）；`模块:*` 仅对恰好两段且均非空的权限码生效。

**Mock 认证（7 例）**
- 登录写入 `access_token`、返回 bearer；缓存用户；缺少用户名/密码失败。
- `getCurrentUser` 返回 `is_superuser: true`、`permissions: ['*']`、管理员角色；无缓存回退 `admin`。
- `isLoggedIn` 依据 token；`logout` 清除 token 与用户缓存。

**按钮权限 `PermissionGate`（8 例）**
- 有权限渲染；无权限隐藏或渲染 fallback；`anyOf` 命中/未命中；`provider:*` 通配放行；超管始终可见；未配置权限要求时直接渲染。

**路由守卫 `RequirePermission`（7 例）**
- 加载中显示骨架屏且不渲染页面（不闪现 403）；未登录不渲染；加载失败显示错误与重试入口；有权限渲染；无权限渲染 403；`anyOf`；超管放行。

**API 客户端（14 例）**
- `tokenStorage` 读写清除；HTTP 401 / 业务码 401 清 token、清用户缓存、派发 `auth:session-expired`；HTTP 403 / 业务码 403 抛 `PermissionDeniedError`、保留 token、派发 `auth:permission-denied`。
- data 解包、原始 JSON、Bearer 头、JSON POST、FormData 不设置 Content-Type、查询参数跳过空值、HTTP 500 与业务错误码抛 `ApiError`。

**菜单过滤（10 例）**
- 仅显示已授权模块；仅有 `provider:list` 时“模型管理”指向 `/models/providers`；有 `model:list` 时指向 `/models`；两者皆无时隐藏。
- 系统子菜单按 `user:list` 等过滤，免权限子项保留；超管显示全部。
- 加载骨架屏；展示当前用户名/邮箱；收到 403 事件显示提示条且不退出登录。

**业务页面（16 例）**
- Prompt 列表：无权限隐藏创建/发布/编辑/删除/版本；只读仅显示版本入口；完整权限与 `prompt:*` 显示全部。
- 工具列表：只读隐藏创建/启停/编辑/删除；`tool:update`/`tool:delete` 显示对应按钮；`tool:create` 显示创建按钮。
- Agent 版本页：只读用户看不到回滚；具备 `agent:publish` 时仅历史版本显示回滚。
- 模型列表：仅有 `model:list` 时隐藏“供应商管理”入口，具备 `provider:list` 时显示。
- 知识库详情：无 `knowledge:update` 时配置输入全部禁用且不显示保存按钮；有权限时可编辑。
- 知识库分段：只读用户看不到编辑/删除分段；具备 `knowledge:update`、`knowledge:delete` 时显示对应按钮。

**AuthProvider 集成（6 例）**
- 无 token 直接完成初始化、不请求 `/users/me`；有 token 拉取一次并写入权限快照。
- 401 清空用户且不展示错误；网络错误保留登录态并展示可重试错误。
- 会话失效事件跳转登录页；退出登录清除用户并跳转登录页。

---

## 五、浏览器冒烟测试（mock 模式）

脚本：`docs/test/frontend/e2e/mock-smoke.py`（Edge headless）

| # | 检查项 | 结果 |
|---|---|---|
| 1 | 登录页加载 | 通过 |
| 2 | Mock 验证码可见（4 位） | 通过 |
| 3 | 使用 `admin / 123456` 登录后进入工作台 | 通过 |
| 4 | 超管可见 “Agent管理” 菜单 | 通过 |
| 5 | 超管可见 “系统管理” 菜单 | 通过 |
| 6 | 用户管理页显示 “添加用户” 按钮 | 通过 |
| 7 | Agent 列表页显示 “新建Agent” 按钮 | 通过 |
| 8 | `/403` 页面展示 “无权限访问该页面” | 通过 |

- 浏览器控制台：无错误。
- 截图：`docs/test/frontend/screenshots/01-dashboard.png`、`02-agents.png`、`03-forbidden.png`。

---

## 六、静态检查与构建

| 检查 | 范围 | 结果 |
|---|---|---|
| ESLint | 本次新增/修改的全部文件 | **0 error**，17 warning（均为既有页面的 `react-hooks/exhaustive-deps` 风格告警） |
| TypeScript（`tsc -b`） | 本次新增/修改的文件 | **0 error** |
| 全量 `npm run build` | 整个 `app/` | 仍失败：存在 **177 个历史遗留类型错误**，集中在未改动的 mock 数据/对话/统计等旧模块（如 `services/mock/data/system.ts`、`services/mock/system.ts`、`pages/conversation/*`、`pages/analytics/*`），非本次 RBAC 改动引入；本次相关文件无类型错误 |

> 说明：全量构建失败属于本次改动前的基线问题。为避免扩大改动范围、影响既有业务，本次未重构这些旧模块；如需全量构建通过，建议单独安排一次前端类型对齐任务。

---

## 七、产物清单

```
docs/test/frontend/
├── frontend-test-report.md      # 本报告
├── setup.ts                     # jsdom 环境与 Testing Library 初始化
├── test-utils.tsx               # AuthContext 测试工具（权限集合构造）
├── permission.test.ts
├── mock-auth.test.ts
├── permission-gate.test.tsx
├── require-permission.test.tsx
├── api-client.test.ts
├── dashboard-layout.test.tsx
├── pages-permission.test.tsx
├── pages-extra-permission.test.tsx
├── knowledge-permission.test.tsx
├── auth-provider.test.tsx
├── e2e/mock-smoke.py            # Playwright 冒烟脚本
└── screenshots/                 # 冒烟截图
```

---

## 八、结论

RBAC 前端授权功能已通过 mock 测试：权限匹配与后端规则一致，路由守卫、按钮显隐、菜单过滤、401/403 分流、403 页面与全局提示均按设计工作；Mock 模式登录后超管可用全部页面。本次新增/修改文件的 ESLint 与 TypeScript 检查均无错误。
