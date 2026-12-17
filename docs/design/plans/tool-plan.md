# 工具模块实施计划（Tool Plan）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 本仓库本轮**只产出设计文档，不编写代码**。

**Goal:** 为 `/api/v1/tools` 全部接口按 PRD 权限矩阵挂载授权，使工具注册、更新、删除、启用/禁用、测试受 `tool:*` 权限码控制；前端工具页面按权限隐藏新建、编辑、删除、启停、测试操作，并明确 `operator` 拥有启停与测试但无新建/删除权限。

**Architecture:** `tool` 模块保持 `model/schema/repository/service/api` 结构；`tools` 表独立（无数据库外键，被 Agent 的 `config.tools.toolIds` 逻辑引用）；启停接口通过更新 `status` 实现（`enabled`/`disabled`），测试接口返回 `{success, output, error, latency_ms}`（现有模拟执行逻辑，本轮不改）。接口按 2.1 矩阵逐个挂载 `require_permission("模块:动作")`，业务逻辑与响应结构不变。前端路由 `/tools`、`/tools/:id` 挂 `tool:list`，`/tools/create` 挂 `tool:create`。

**Tech Stack:** FastAPI、SQLAlchemy 2.0 async、Pydantic v2、pytest + pytest-asyncio；前端 React 19 + TypeScript。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（V2.0，2026-12-17）第 6.3.8、6.7.2、6.7.4、6.8.2、9.1 节

**Related Plans:** `rbac-plan.md`、`frontend-permission-plan.md`、`database-design-plan.md`、`ui-design-plan.md`、`seed-data-plan.md`。

## Global Constraints

- 复用现有 `tools` 表与 Schema，不新增/修改表结构或迁移；不改变接口路径、方法、响应结构。
- 权限矩阵严格按 PRD 6.3.8：`tool:create`、`tool:list`（列表/详情）、`tool:update`（更新、启用、禁用）、`tool:delete`、`tool:test`。
- `operator` 拥有 `tool:list`、`tool:update`、`tool:test`，**不含 `tool:create`、`tool:delete`**；因此 operator 可启停与测试但要隐藏新建/删除入口。
- 启停（`POST /tools/{id}/enable`、`POST /tools/{id}/disable`）与编辑共用 `tool:update`；测试 `POST /tools/{id}/test` 独立 `tool:test`。
- 前端按钮映射：新建 `tool:create`、编辑/启用/禁用 `tool:update`、删除 `tool:delete`、测试 `tool:test`；无权限隐藏。
- 不实现真实工具执行逻辑（现有模拟测试与 TODO 保持现状）。

## Review Focus

1. `operator` 可启用/禁用与测试但不能新建/删除：四个权限码相互独立，不能用 `tool:update` 顺带放行删除或创建（用例 TL-03、TL-04）。
2. 自定义角色仅含 `tool:test` 不含 `tool:update`：测试成功但启用/禁用/更新 403；反之亦然（用例 TL-06、TL-07）。
3. 工具名唯一：创建同名工具返回业务错误 `44001`（HTTP 200），不产生半条数据（用例 TL-09）。
4. 删除工具不级联任何数据库记录（Agent 配置中 `toolIds` 为 JSON 逻辑引用），删除后 Agent 记录保留；有 `tool:delete` 权限时才可执行（用例 TL-10）。
5. 测试接口在无权限时不得执行测试逻辑；有权限时保持返回 `ToolTestResponse` 结构与输入回显（用例 TL-05、TL-08）。

---

## 一、现状与范围

### 1.1 现状

| 文件 | 现状 |
|---|---|
| `src/modules/tool/model.py` | `Tool(id, name[unique], description, type, status[enabled/disabled/error], config[JSON], function_definition[JSON], call_count_7d, success_rate, avg_latency, created_by)` |
| `src/modules/tool/schema.py` | `ToolCreate`、`ToolUpdate`、`ToolRead`、`ToolTestRequest(input)`、`ToolTestResponse(success, output, error, latency_ms)`、`FunctionDefinitionSchema` |
| `src/modules/tool/api.py` | 8 个接口（`POST /tools`、`GET /tools`、`GET /tools/{id}`、`PUT /tools/{id}`、`DELETE /tools/{id}`、`POST /tools/{id}/enable`、`POST /tools/{id}/disable`、`POST /tools/{id}/test`），均未挂权限依赖 |
| `src/modules/tool/service.py` | 创建（名称重复 44001，初始 `disabled`）、查询/分页、更新（名称/描述/config/function_definition）、删除、启用/禁用、测试（模拟成功返回）、不存在 44002 |
| 前端 | `app/src/pages/tool/List.tsx`、`Create.tsx`、`Detail.tsx` 无权限控制；`services/api/tool.ts` 已封装 |

### 1.2 本轮范围

- 后端：工具 8 个接口挂权限依赖（不改业务逻辑）。
- 前端：工具路由守卫、列表/详情按钮权限、403 提示。
- 原型：`docs/ui/v6_tools.html` 权限视角（operator 视角：启停/编辑/测试可见，新建/删除隐藏）。
- 测试：权限矩阵与启停/测试/删除回归。

---

## 二、设计

### 2.1 接口与权限矩阵（PRD 6.3.8）

| 方法 | 路径 | 权限码 | 说明 |
|---|---|---|---|
| POST | `/api/v1/tools` | `tool:create` | 注册工具（名称唯一，初始 `disabled`） |
| GET | `/api/v1/tools` | `tool:list` | 工具分页列表 |
| GET | `/api/v1/tools/{tool_id}` | `tool:list` | 工具详情 |
| PUT | `/api/v1/tools/{tool_id}` | `tool:update` | 更新工具（名称/描述/config/function_definition） |
| DELETE | `/api/v1/tools/{tool_id}` | `tool:delete` | 删除工具 |
| POST | `/api/v1/tools/{tool_id}/enable` | `tool:update` | 启用工具（status→enabled） |
| POST | `/api/v1/tools/{tool_id}/disable` | `tool:update` | 禁用工具（status→disabled） |
| POST | `/api/v1/tools/{tool_id}/test` | `tool:test` | 测试工具（请求 `{input: object}`） |

### 2.2 数据模型

**概念模型（局部类图）**

```mermaid
classDiagram
    class Tool {
        +int id
        +string name
        +string type
        +string status
        +json config
        +json functionDefinition
        +int callCount7d
        +float successRate
        +int avgLatency
        +string createdBy
    }
    class Agent {
        +int id
        +string name
        +json config
    }
    Agent ..> Tool : 逻辑引用 toolIds（JSON，无外键）
```

**物理模型**：`tools` 字段、`name` UNIQUE、JSON 字段结构见 `database-design-plan.md` 4.13、5.3 节；本轮无表结构变更。

- `type`：`builtin/http_api/custom_function`；`status`：`enabled/disabled/error`。
- `function_definition` 为 OpenAI Function Calling 格式 JSON（由 `FunctionDefinitionSchema` 校验并 `model_dump` 写入）。
- `created_by` 为用户名/字符串；现有 API 未向 service 传入当前用户（`created_by` 目前为 NULL），本轮仅按权限控制、不改变该字段语义。

### 2.3 前端路由与按钮权限

| 路由/位置 | 元素 | 所需权限 | 无权限表现 |
|---|---|---|---|
| `/tools`、`/tools/:id` | 页面访问 | `tool:list` | 403 页 |
| `/tools/create` | 页面访问 / 新建按钮 | `tool:create` | 路由 403；列表新建按钮隐藏 |
| 工具列表/详情 | 编辑/保存 | `tool:update` | 隐藏 |
| 工具列表/详情 | 启用/禁用按钮 | `tool:update` | 隐藏 |
| 工具列表/详情 | 删除按钮/确认 | `tool:delete` | 隐藏 |
| 工具列表/详情 | 测试按钮/执行 | `tool:test` | 隐藏 |

- 原型：`docs/ui/v6_tools.html`（operator 视角：编辑/启用禁用/测试可见，新建/删除隐藏）。
- 操作触发 403 时展示无权限提示，不退登。

### 2.4 错误与边界

- 401/403 统一格式见 `rbac-plan.md`；业务错误保持现有 HTTP 200 + 业务码（44001 工具已存在、44002 工具不存在）。
- 启用已启用工具、禁用已禁用工具保持现状（幂等更新 status，无额外校验）。
- 工具测试错误（`success=false`）属于响应数据而非 HTTP 错误，权限通过后按现有逻辑返回。

---

## 三、任务分解

### Task 1: 后端工具接口权限接入

**Files:**
- Modify: `src/modules/tool/api.py`
- Reference: `src/modules/tool/service.py`、`schema.py`（不改）
- Test: `test/test_rbac_tool.py`（或并入 `test/test_rbac_api.py`）

**Interfaces:**
- Consumes: `rbac-plan.md::require_permission(code: str) -> Callable`。
- Produces: 8 个工具接口按 2.1 挂载权限依赖，路径/响应模型不变。

- [ ] **Step 1: 挂载权限依赖**
  `POST ""` → `tool:create`；`GET ""`、`GET /{tool_id}` → `tool:list`；`PUT /{tool_id}` → `tool:update`；`DELETE /{tool_id}` → `tool:delete`；`POST /{tool_id}/enable`、`POST /{tool_id}/disable` → `tool:update`；`POST /{tool_id}/test` → `tool:test`。
- [ ] **Step 2: 编写并运行测试**
  运行 `pytest test/test_rbac_tool.py -v`，用例 TL-01~TL-12 全部通过（见下表）。

| 用例 ID | 场景 | 预期 |
|---|---|---|
| TL-01 | 无 token 访问 `GET /tools` | HTTP 401，`code=401` |
| TL-02 | `admin` 访问 8 个接口 | 全部成功 |
| TL-03 | `operator`：`GET /tools`、`GET /tools/{id}`、`PUT /tools/{id}`、`POST .../enable`、`POST .../disable`、`POST .../test` 成功 | 符合 |
| TL-04 | `operator` 调用 `POST /tools`、`DELETE /tools/{id}` | 均 HTTP 403，数据未变化 |
| TL-05 | 自定义角色仅含 `tool:list`：读成功，其余接口全部 403（含测试/启停） | 符合 |
| TL-06 | 自定义角色仅含 `tool:test`：测试接口成功，查询/更新/启停/删除/创建 403 | 符合 |
| TL-07 | 自定义角色仅含 `tool:update`：更新/启停成功，测试/创建/删除 403 | 符合 |
| TL-08 | 有权限测试工具 | 返回 `ToolTestResponse`：`success=true`、`output` 回显输入、`latency_ms >= 0` |
| TL-09 | 创建同名工具 | 业务错误 `44001`（HTTP 200），无新增记录 |
| TL-10 | 删除被 Agent 配置 `toolIds` 引用的工具 | 工具删除成功；Agent 记录保留（无数据库外键约束） |
| TL-11 | 启用/禁用后查询详情 | `status` 分别为 `enabled`/`disabled`；不存在的工具返回 `44002` |
| TL-12 | 权限移除后下一次请求调用测试接口 | 立即 HTTP 403（无缓存） |

### Task 2: 前端工具页面路由与按钮权限

**Files:**
- Modify: `app/src/App.tsx`、`app/src/pages/tool/List.tsx`、`app/src/pages/tool/Create.tsx`、`app/src/pages/tool/Detail.tsx`
- Reference: `docs/ui/v6_tools.html`、PRD 6.7.2、6.7.4
- Test: `npm run lint`、`npm run build` + 手工验收

**Interfaces:**
- Consumes: `RequirePermission`、`PermissionGate`、`usePermission()`、`apiToolService`。
- Produces: 路由 `/tools`、`/tools/:id`→`tool:list`，`/tools/create`→`tool:create`；按钮显隐按 2.3。

- [ ] **Step 1: 路由守卫**
  `App.tsx` 按 2.3 包裹 Tool 路由（`Create.tsx` 如同时承载创建与编辑，按路由分别传 `tool:create`/`tool:update`；当前路由表 `/tools/:id` 为详情页）。
- [ ] **Step 2: 按钮权限**
  新建 `tool:create`；编辑/保存、启用、禁用 `tool:update`；删除 `tool:delete`；测试 `tool:test`；全部 `PermissionGate` 控制。
- [ ] **Step 3: 403 处理**
  操作返回 403 时提示无权限，不退登；测试结果按 `success/message` 展示。
- [ ] **Step 4: 验证**
  `cd app && npm run lint`、`cd app && npm run build` 通过；以 `admin`、`operator`、仅 `tool:list` 自定义角色手工验收。

---

## 四、验收标准

- [ ] 工具 8 个接口权限矩阵与 PRD 6.3.8 一致；`operator` 可编辑/启停/测试，不可创建/删除。
- [ ] 工具 CRUD、启停、测试行为与响应结构不变。
- [ ] 前端工具路由与按钮权限符合 PRD 6.7.2/6.7.4；403 提示不退登。
- [ ] 测试用例 TL-01~TL-12 通过；`npm run lint` / `npm run build` 通过。

---

## 五、风险与依赖

| 风险/依赖 | 说明 | 应对 |
|---|---|---|
| 测试接口为模拟实现 | 现有 TODO 未接真实执行 | 本轮只挂权限，不改业务逻辑 |
| 工具与 Agent 逻辑引用 | 删除工具不影响 Agent 数据 | 测试 TL-10 固化；前端删除确认提示可能影响引用的 Agent 配置（文案提示即可） |
| 前端路由 `/tools/:id` 与编辑 | 当前 `Create.tsx` 仅挂载于 `/tools/create`（路由表无编辑路由），详情页操作按权限隐藏 | 以实际路由为准；若后续新增编辑路由，按 `tool:update` 守卫 |
