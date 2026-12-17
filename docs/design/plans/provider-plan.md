# 模型供应商模块实施计划（Provider Plan）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 本仓库本轮**只产出设计文档，不编写代码**。

**Goal:** 为 `/api/v1/providers` 全部接口按 PRD 权限矩阵挂载授权，使模型供应商的增删改查与“测试连接”受 `provider:*` 权限码控制；前端供应商页面按权限隐藏写操作与测试按钮，并明确“仅有 `provider:list` 的用户点击模型管理菜单去 `/models/providers`”的导航规则。

**Architecture:** `provider` 模块保持现有 `model/schema/repository/service/api` 五件套；`model_providers` 1:N `models`（`models.provider_id` 外键 `ON DELETE CASCADE`）。接口级 `require_permission` 挂载，业务逻辑、响应结构不变；`provider:test` 独立于 `provider:update` 控制连接测试接口与按钮。前端模型管理采用“模型 + 供应商”双视图，路由 `/models/providers` 挂 `provider:list`；菜单显示与去向按 PRD 6.7.3 动态决定。

**Tech Stack:** FastAPI、SQLAlchemy 2.0 async、Pydantic v2、pytest + pytest-asyncio；前端 React 19 + TypeScript。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（V2.0，2026-12-17）第 6.3.4、6.7.2、6.7.3、6.7.4、9.1 节

**Related Plans:** `model-plan.md`、`rbac-plan.md`、`frontend-permission-plan.md`、`database-design-plan.md`、`ui-design-plan.md`、`seed-data-plan.md`。

## Global Constraints

- 复用现有 `model_providers` 表与既有 Schema，不新增/修改表结构或迁移；不改变接口路径、方法、响应结构。
- 权限矩阵严格按 PRD 6.3.4：`provider:list`（列表/详情）、`provider:create`、`provider:update`、`provider:delete`、`provider:test`。
- 连接测试接口 `POST /providers/{provider_id}/test` 需 `provider:test`；`operator` 角色只有 `provider:list`，因此 operator 看不到新建/编辑/删除/测试按钮，直接调用写接口或测试接口返回 403。
- 菜单规则：`/models` 与 `/models/providers` 的可见性与跳转按 PRD 6.7.3——模型管理菜单在 `model:list` 或 `provider:list` 任一存在时显示；有 `model:list` 去 `/models`，仅有 `provider:list` 去 `/models/providers`。
- 删除供应商的业务行为保持现状（ORM 声明 `models.provider_id` ON DELETE CASCADE、`agents.model_id` SET NULL）；当前 SQLite 连接未显式启用 `PRAGMA foreign_keys=ON` 且删除走 `delete_by_id` 核心 DELETE，级联/置空在 SQLite 下可能不生效，实施阶段需确认/启用外键（见 `database-design-plan.md`）。
- 不实现真实外部供应商连接测试逻辑（现有模拟返回保持现状，不在本轮修改）。

## Review Focus

1. 仅有 `provider:list` 的用户登录后点击“模型管理”菜单：必须落到 `/models/providers` 而非 `/models`（后者需要 `model:list` 会 403）；无任何模型/供应商权限时菜单隐藏（用例 PV-12、FE-05）。
2. 拥有 `provider:update` 但无 `provider:test` 的自定义角色：可编辑供应商但“测试连接”按钮隐藏且接口返回 403，二者权限码不可互相替代（用例 PV-05、PV-06）。
3. 删除供应商的影响：`models` 是否被级联删除、`agents.model_id` 是否置 NULL 取决于 SQLite 外键是否启用（当前未显式启用，见数据库计划）；删除前无确认提示会导致误删（用例 PV-09 在启用外键的测试库验证声明语义，并记录默认配置现状；前端确认弹窗）。
4. 连接测试接口在无权限时不得执行任何状态写入（现有实现会把 `status` 改为 connected/error）；守卫必须在进入 service 前返回 403（用例 PV-06）。
5. `provider:list` 的列表/详情响应中 `ProviderRead` 不返回 `api_key`（现有 Schema 无该字段），保持不泄露敏感信息（用例 PV-02）。

---

## 一、现状与范围

### 1.1 现状

| 文件 | 现状 |
|---|---|
| `src/modules/provider/model.py` | `ModelProvider(id, name, type, status, endpoint, api_key, description)` |
| `src/modules/provider/schema.py` | `ProviderCreate`、`ProviderUpdate`、`ProviderRead(id,name,type,status,endpoint,description,model_count)`（不含 api_key） |
| `src/modules/provider/api.py` | 6 个接口（`POST /providers`、`GET /providers`、`GET /providers/{id}`、`PUT /providers/{id}`、`DELETE /providers/{id}`、`POST /providers/{id}/test`），均未挂权限依赖 |
| `src/modules/provider/service.py` | 创建（名称重复 40001、默认 `disconnected`）、分页查询（keyword）、更新、删除、测试连接（模拟：更新状态为 connected 并返回 latency_ms=128） |
| 前端 | `app/src/pages/model/Providers.tsx` 无权限控制；`app/src/pages/model/List.tsx` 等页面未按权限区分 |

### 1.2 本轮范围

- 后端：供应商 6 个接口挂权限依赖（不改业务逻辑）。
- 前端：模型/供应商路由与菜单规则、供应商页面按钮权限、401/403 错误提示。
- 原型：`docs/ui/v3_models.html` 补充供应商视图与权限视角（见 `ui-design-plan.md` 2.2.6）。
- 测试：供应商权限矩阵与删除关联行为回归（外键配置前提见数据库计划）。

---

## 二、设计

### 2.1 接口与权限矩阵（PRD 6.3.4）

| 方法 | 路径 | 权限码 | 说明 |
|---|---|---|---|
| POST | `/api/v1/providers` | `provider:create` | 创建供应商（名称唯一校验） |
| GET | `/api/v1/providers` | `provider:list` | 分页列表（`page`、`page_size`、`keyword`） |
| GET | `/api/v1/providers/{provider_id}` | `provider:list` | 供应商详情 |
| PUT | `/api/v1/providers/{provider_id}` | `provider:update` | 更新供应商 |
| DELETE | `/api/v1/providers/{provider_id}` | `provider:delete` | 删除供应商 |
| POST | `/api/v1/providers/{provider_id}/test` | `provider:test` | 测试连接（保持现有模拟逻辑） |

### 2.2 数据模型

**概念模型（局部类图）**

```mermaid
classDiagram
    class ModelProvider {
        +int id
        +string name
        +string type
        +string status
        +string endpoint
        +string apiKey
        +string description
    }
    class LLMModel {
        +int id
        +string name
        +string modelId
        +int providerId
    }
    ModelProvider "1" --> "*" LLMModel : 提供模型
```

**物理模型**：`model_providers` 字段见 `database-design-plan.md` 4.6 节；`models.provider_id` 外键 `model_providers.id ON DELETE CASCADE` 见 4.7、第六章；本轮无表结构变更。

- `api_key` 仅用于服务端调用与更新，不在任何读 Schema 输出；种子演示数据为明文（既有约定，本轮不改加密实现，仅记录风险）。
- `ProviderRead.model_count` 现有 `ProviderService` 仅做 `model_validate`，未统计关联模型数，当前恒为默认值 0（非物理列；本轮不改业务逻辑）。

### 2.3 前端页面与按钮权限

| 位置 | 元素 | 所需权限 | 无权限表现 |
|---|---|---|---|
| 路由 `/models/providers` | 页面访问 | `provider:list` | 403 页 |
| 侧栏“模型管理” | 菜单项 | `model:list` 或 `provider:list` | 隐藏；有 `model:list` → `/models`，仅 `provider:list` → `/models/providers` |
| 供应商页 | 新建供应商 | `provider:create` | 隐藏 |
| 供应商页 | 编辑/保存 | `provider:update` | 隐藏 |
| 供应商页 | 删除/确认删除 | `provider:delete` | 隐藏 |
| 供应商页 | 测试连接 | `provider:test` | 隐藏 |
| 模型页（`/models`） | 供应商关联展示/筛选 | `provider:list` 配套 | 若无 `provider:list` 仅展示模型自身字段，不请求供应商接口 |

- 原型：`docs/ui/v3_models.html`（模型列表 + 供应商列表/弹窗；视角切换：admin 全显、operator 仅列表与测试连接隐藏按钮）。
- 页面无权限操作被绕过触发接口 403 时提示“无权限访问该资源”，不退出登录。

### 2.4 错误与边界

- 401/403 统一格式见 `rbac-plan.md`；业务错误保持现有 HTTP 200 + 业务码（40001 名称已存在、40002 供应商不存在）。
- 测试连接：`provider:test` 在守卫校验后才进入 service，403 时不得更新状态。
- 删除供应商：保持现有“存在性检查后删除”的逻辑；前端删除确认弹窗需提示“将同时删除其下模型”。

---

## 三、任务分解

### Task 1: 后端供应商接口权限接入

**Files:**
- Modify: `src/modules/provider/api.py`
- Reference: `src/modules/provider/service.py`、`schema.py`（不改）
- Test: `test/test_rbac_provider.py`（或并入 `test/test_rbac_api.py`）

**Interfaces:**
- Consumes: `rbac-plan.md::require_permission(code: str) -> Callable`。
- Produces: 6 个供应商接口按 2.1 挂载权限依赖，路径/响应模型不变。

- [ ] **Step 1: 挂载权限依赖**
  `POST ""` → `provider:create`；`GET ""`、`GET /{provider_id}` → `provider:list`；`PUT /{provider_id}` → `provider:update`；`DELETE /{provider_id}` → `provider:delete`；`POST /{provider_id}/test` → `provider:test`。
- [ ] **Step 2: 编写并运行测试**
  运行 `pytest test/test_rbac_provider.py -v`，用例 PV-01~PV-12 全部通过（见下表）。

| 用例 ID | 场景 | 预期 |
|---|---|---|
| PV-01 | 无 token 访问 `GET /providers` | HTTP 401，`code=401` |
| PV-02 | `admin` 访问 6 个接口；`GET /providers`、`GET /providers/{id}` 检查响应字段 | 全部成功；响应不含 `api_key` |
| PV-03 | `operator` 访问 `GET /providers`、`GET /providers/{id}` | 成功 |
| PV-04 | `operator` 调用 `POST /providers`、`PUT /providers/{id}`、`DELETE /providers/{id}`、`POST /providers/{id}/test` | 全部 HTTP 403，`code=403` |
| PV-05 | 自定义角色含 `provider:list`+`provider:update`，无 `provider:create/delete/test` | 查询/更新成功；创建/删除/测试 403 |
| PV-06 | 自定义角色仅含 `provider:test`：调用测试接口；对无权限用户调用测试接口后检查供应商状态 | 有权限成功；无权限 403 且 `status` 未改变 |
| PV-07 | 创建同名供应商 | 业务错误（HTTP 200，`code=40001`） |
| PV-08 | 查询/更新/删除/测试不存在的供应商 ID | 业务错误（`code=40002`）或按现有实现返回；不产生 500 |
| PV-09 | 删除供应商（其下存在模型，模型被 Agent 引用；测试库启用 `PRAGMA foreign_keys=ON` 场景） | 启用外键时：供应商删除成功、关联模型级联删除、相关 Agent 保留且 `model_id=NULL`；未启用外键时记录 SQLite 现状（模型残留），作为实施前置风险 |
| PV-10 | 权限码匹配边界：自定义角色含 `provider:*` | 6 个接口全部允许 |
| PV-11 | 权限变更：移除角色 `provider:test` 后下一次请求调用测试接口 | 立即 HTTP 403 |
| PV-12 | 自定义角色仅含 `provider:list` 且不含 `model:list`：调用 `GET /providers` 成功、`GET /models` 返回 403 | 接口层符合；前端菜单去向由 FE-05 验收 |

### Task 2: 前端供应商页面与菜单规则

**Files:**
- Modify: `app/src/pages/model/Providers.tsx`、`app/src/pages/model/List.tsx`（如需关联供应商数据时）、`app/src/layouts/DashboardLayout.tsx`（与 `frontend-permission-plan.md` 共用菜单逻辑）
- Reference: `docs/ui/v3_models.html`
- Test: `npm run lint`、`npm run build` + 手工验收

**Interfaces:**
- Consumes: `useAuth().hasAnyPermission`、`PermissionGate`、`apiModelService` 中供应商相关方法（`getProviders/createProvider/updateProvider/deleteProvider/testProvider`）。
- Produces: `/models/providers` 路由挂 `provider:list`；供应商页按钮按 2.3 隐藏；菜单动态去向（`model:list` 优先，仅 `provider:list` 去 `/models/providers`）。

- [ ] **Step 1: 路由守卫与菜单**
  `App.tsx` 中 `/models/providers` 包裹 `RequirePermission permission="provider:list"`；`DashboardLayout` 中“模型管理”菜单项按 `hasAnyPermission(["model:list","provider:list"])` 显示，点击路径按 `hasPermission("model:list") ? "/models" : "/models/providers"` 计算。
- [ ] **Step 2: 按钮权限**
  新建/编辑/删除/测试连接分别用 `PermissionGate` 包裹 `provider:create`/`provider:update`/`provider:delete`/`provider:test`；删除确认弹窗提示“将同时删除其下模型，且可能影响引用这些模型的 Agent”。
- [ ] **Step 3: 403 处理**
  操作触发 403 时展示“无权限访问该资源”提示，保持登录态并刷新失败信息；不崩溃。
- [ ] **Step 4: 验证**
  `cd app && npm run lint`、`npm run build` 通过；手工以 `admin`、`operator`、仅 `provider:list` 自定义角色验收菜单去向与按钮显隐。

---

## 四、验收标准

- [ ] 供应商 6 个接口权限矩阵与 PRD 6.3.4 一致；`operator` 可读不可写/不可测试。
- [ ] 供应商 CRUD 与测试连接行为、响应结构不变；`api_key` 不在读响应中出现。
- [ ] 删除供应商的关联行为按 `database-design-plan.md` 汇总在确认外键配置后验证；相关 Agent 保留。
- [ ] 前端：仅有 `provider:list` 时“模型管理”菜单去 `/models/providers`；写/测试按钮隐藏；403 提示不退登。
- [ ] 测试用例 PV-01~PV-12 通过；`npm run lint` / `npm run build` 通过。

---

## 五、风险与依赖

| 风险/依赖 | 说明 | 应对 |
|---|---|---|
| 与 `model-plan.md` 共用“模型管理”菜单 | 菜单可见性与去向需两模块权限协同 | 菜单规则统一在 `DashboardLayout` 实现并列入 `frontend-permission-plan.md` |
| 供应商测试连接为模拟实现 | 本轮不改；权限仍必须严格控制 | 守卫先行校验 `provider:test` |
| `api_key` 明文存储 | 现有实现与种子为演示明文，注释约定加密 | 不在本轮变更；记录为遗留安全风险，后续评估加密存储 |
| 级联删除影响 | 删除供应商是否级联模型并置空 Agent 关联取决于 SQLite 外键配置（当前未显式启用） | 前端删除确认提示；实施阶段确认/启用外键；测试 PV-09 固化 |
