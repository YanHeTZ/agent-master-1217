# 模型模块实施计划（Model Plan）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 本仓库本轮**只产出设计文档，不编写代码**。

**Goal:** 为 `/api/v1/models` 全部接口按 PRD 权限矩阵挂载授权，使大语言模型的增删改查受 `model:*` 权限码控制；前端模型页面按权限隐藏创建/编辑/删除入口，并按路由映射控制 `/models`、`/models/create`、`/models/:id/edit`、`/models/:id/test` 的访问。

**Architecture:** `model` 模块保持现有 `model/schema/repository/service/api` 结构；`models.provider_id` 外键关联 `model_providers`（ON DELETE CASCADE），`agents.model_id` 外键引用 `models`（ON DELETE SET NULL），`capabilities` 在库内为逗号分隔字符串、Schema 层转为 `list[str]`，`ModelRead.provider_name` 为关联计算字段。接口按 2.1 矩阵逐个挂载 `require_permission("模块:动作")`，业务逻辑与响应结构不变。前端模型相关路由按 PRD 6.7.2 包裹 `RequirePermission`，按钮按 `model:create`/`model:update`/`model:delete` 隐藏。

**Tech Stack:** FastAPI、SQLAlchemy 2.0 async、Pydantic v2、pytest + pytest-asyncio；前端 React 19 + TypeScript。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（V2.0，2026-12-17）第 6.3.5、6.7.2、6.7.3、6.7.4、9.1 节

**Related Plans:** `provider-plan.md`、`agent-plan.md`、`rbac-plan.md`、`frontend-permission-plan.md`、`database-design-plan.md`、`ui-design-plan.md`、`seed-data-plan.md`。

## Global Constraints

- 复用现有 `models` 表与 Schema，不新增/修改表结构或迁移；不改变接口路径、方法、响应结构。
- 权限矩阵严格按 PRD 6.3.5：`model:create`（POST）、`model:list`（GET 列表/详情）、`model:update`（PUT）、`model:delete`（DELETE）。**没有独立的 `model:test` 权限码**；模型测试页（`/models/:id/test`，前端 Mock/只读测试能力）路由守卫使用 `model:list`。
- `operator` 角色仅有 `model:list`：模型列表/详情/测试页可访问，创建/编辑/删除入口隐藏且接口 403。
- 菜单规则：模型管理菜单在 `model:list` 或 `provider:list` 存在时显示；有 `model:list` 去 `/models`，仅 `provider:list` 去 `/models/providers`（PRD 6.7.3）。
- 默认模型唯一语义：创建/更新时若 `is_default=true`，现有逻辑会取消其他模型默认标记；保持现状。
- 不实现真实模型调用/测试后端接口（现有 `/models/:id/test` 为前端页面，无对应后端接口）。

## Review Focus

1. 模型测试页路由 `/models/:id/test` 使用 `model:list` 权限（而非不存在的 `model:test`），`operator` 可进入且页面无写操作；若误用 `model:update` 会导致 operator 被 403（用例 MD-08）。
2. `capabilities` 字符串↔数组转换：创建/更新写入逗号拼接字符串，读取返回 `list[str]`；空串/空数组时返回 `[]` 而非 `[""]`（用例 MD-06、MD-07）。
3. 删除模型时被 Agent 引用：ORM 声明 `agents.model_id` ON DELETE SET NULL，但当前 SQLite 连接未显式启用 `PRAGMA foreign_keys=ON`，且删除走 `delete_by_id` 核心 DELETE，置空在 SQLite 默认配置下可能不生效（实施阶段确认/启用外键后验证；见 `database-design-plan.md`）；删除供应商连带删除模型同理（用例 MD-09，亦见 `provider-plan.md` PV-09）。
4. `is_default` 唯一性：将另一模型设为默认时旧默认模型变为非默认；仅传入 `is_default=false` 时不清除其他默认（保持现有逻辑）（用例 MD-10）。
5. 仅 `provider:list` 的用户访问 `/models` 或 `GET /models` 必须被拒：前端路由 403、后端接口 403（`GET /models` 需 `model:list`）（用例 MD-13）。

---

## 一、现状与范围

### 1.1 现状

| 文件 | 现状 |
|---|---|
| `src/modules/model/model.py` | `LLMModel(id, name, model_id[unique], provider_id FK→model_providers CASCADE, capabilities[VARCHAR500 逗号分隔], context_length, status, input_price, output_price, currency, is_default, description)` + `provider`（`lazy="selectin"`） |
| `src/modules/model/schema.py` | `ModelCreate`（capabilities `list[str]`）、`ModelUpdate`（不含 provider_id/model_id）、`ModelRead`（含 `provider_name`、`capabilities: list[str]`） |
| `src/modules/model/api.py` | 5 个接口（`POST /models`、`GET /models`、`GET /models/{model_id}`、`PUT /models/{model_id}`、`DELETE /models/{model_id}`），均未挂权限依赖 |
| `src/modules/model/service.py` | 创建（model_id 重复 41001、供应商不存在 41002、默认模型互斥）、列表（支持 `provider_id` 过滤与 keyword 分页）、详情/更新/删除（不存在 41003）、capabilities 转换 |
| 前端 | `app/src/pages/model/List.tsx`、`Create.tsx`、`Test.tsx`、`Providers.tsx` 无权限控制；`services/api/model.ts` 已封装接口 |

### 1.2 本轮范围

- 后端：模型 5 个接口挂权限依赖（不改业务逻辑）。
- 前端：模型相关路由守卫、按钮权限、403 处理；菜单规则由 `provider-plan.md` 与 `frontend-permission-plan.md` 统一实现。
- 原型：`docs/ui/v3_models.html` 模型列表/表单/测试状态与权限视角（见 `ui-design-plan.md` 2.2.6）。
- 测试：模型权限矩阵、capabilities 转换、删除 Agent 关联回归。

---

## 二、设计

### 2.1 接口与权限矩阵（PRD 6.3.5）

| 方法 | 路径 | 权限码 | 说明 |
|---|---|---|---|
| POST | `/api/v1/models` | `model:create` | 添加模型 |
| GET | `/api/v1/models` | `model:list` | 模型列表（`page`、`page_size`、`keyword`，可选 `provider_id`） |
| GET | `/api/v1/models/{model_id}` | `model:list` | 模型详情 |
| PUT | `/api/v1/models/{model_id}` | `model:update` | 更新模型（不含 `model_id`/`provider_id`） |
| DELETE | `/api/v1/models/{model_id}` | `model:delete` | 删除模型 |

### 2.2 数据模型

**概念模型（局部类图）**

```mermaid
classDiagram
    class LLMModel {
        +int id
        +string name
        +string modelId
        +int providerId
        +string capabilities
        +int contextLength
        +string status
        +decimal inputPrice
        +decimal outputPrice
        +string currency
        +bool isDefault
        +string description
    }
    class ModelProvider {
        +int id
        +string name
    }
    class Agent {
        +int id
        +string name
        +int modelId
    }
    ModelProvider "1" --> "*" LLMModel : 提供
    LLMModel "0..1" --> "*" Agent : 被选用 (SET NULL)
```

**物理模型**：`models` 字段、`model_id` UNIQUE、`provider_id` CASCADE 见 `database-design-plan.md` 4.7 节；`agents.model_id` SET NULL 见 4.14 节；本轮无表结构变更。

**字段转换约定**：`capabilities` 库里为逗号分隔字符串，空值为 NULL；`ModelCreate.capabilities`/`ModelUpdate.capabilities` 为 `list[str]`，写库时 `",".join(list)`（空列表写 NULL），读库时 `split(",")`（NULL 返回 `[]`）。

### 2.3 前端路由与按钮权限

| 路由/位置 | 元素 | 所需权限 | 无权限表现 |
|---|---|---|---|
| `/models` | 页面访问 | `model:list` | 403 页 |
| `/models/create` | 页面访问 / 新建模型按钮 | `model:create` | 路由 403；列表新建按钮隐藏 |
| `/models/:id/edit` | 页面访问 / 编辑按钮 | `model:update` | 路由 403；列表编辑按钮隐藏 |
| `/models/:id/test` | 页面访问 | `model:list` | 无 `model:list` 则 403 |
| 模型列表页 | 删除按钮/确认 | `model:delete` | 隐藏 |
| 模型列表页 | 测试按钮/入口 | `model:list`（页面已具备） | 无 `model:list` 时页面不可访问 |
| `/models/providers` | 供应商页面 | `provider:list` | 403 页（详见 `provider-plan.md`） |

- 原型：`docs/ui/v3_models.html`（operator 视角：创建/编辑/删除隐藏，列表与测试入口可见）。
- 页面操作触发 403 时提示“无权限访问该资源”，不退登。

### 2.4 错误与边界

- 401/403 统一格式见 `rbac-plan.md`；业务错误保持现有 HTTP 200 + 业务码（41001 模型已存在、41002 供应商不存在、41003 模型不存在）。
- 更新不存在的模型返回 41003；更新不允许修改 `model_id`/`provider_id`（Schema 未声明，保持现状）。
- 删除模型无额外业务校验（不检查 Agent 引用，依赖数据库 `SET NULL`；SQLite 外键未显式启用，行为需确认）。

---

## 三、任务分解

### Task 1: 后端模型接口权限接入

**Files:**
- Modify: `src/modules/model/api.py`
- Reference: `src/modules/model/service.py`、`schema.py`（不改）
- Test: `test/test_rbac_model.py`（或并入 `test/test_rbac_api.py`）

**Interfaces:**
- Consumes: `rbac-plan.md::require_permission(code: str) -> Callable`。
- Produces: 5 个模型接口按 2.1 挂载权限依赖，路径/响应模型不变。

- [ ] **Step 1: 挂载权限依赖**
  `POST ""` → `model:create`；`GET ""`、`GET /{model_id}` → `model:list`；`PUT /{model_id}` → `model:update`；`DELETE /{model_id}` → `model:delete`。
- [ ] **Step 2: 编写并运行测试**
  运行 `pytest test/test_rbac_model.py -v`，用例 MD-01~MD-13 全部通过（见下表）。

| 用例 ID | 场景 | 预期 |
|---|---|---|
| MD-01 | 无 token 访问 `GET /models` | HTTP 401，`code=401` |
| MD-02 | `admin` 访问 5 个模型接口 | 全部成功 |
| MD-03 | `operator`：`GET /models`、`GET /models/{id}` 成功；`POST`/`PUT`/`DELETE` 403 | 符合 |
| MD-04 | 自定义角色仅含 `model:list`：读成功、写 403 | 符合 |
| MD-05 | 自定义角色含 `model:*`：5 个接口全部允许 | 符合 |
| MD-06 | 创建模型 `capabilities=["function_call","vision"]` 后查询 | 库中为 `"function_call,vision"`；接口返回数组 `["function_call","vision"]` |
| MD-07 | 创建/更新模型 `capabilities=[]` | 库中为 NULL；接口返回 `[]` |
| MD-08 | 权限判定口径：仅 `model:list` 的用户可进入模型只读与测试页；接口层无 `model:test` 权限码（路由覆盖测试确认全部模型接口只用 4 个权限码） | 符合（页面路由守卫 `model:list`） |
| MD-09 | 删除被 Agent 引用的模型（测试库启用 `PRAGMA foreign_keys=ON` 场景） | 启用外键时模型删除成功、Agent 保留且 `model_id=NULL`；未启用外键时记录现状（`model_id` 可能保留旧值），作为实施前置风险 |
| MD-10 | 将模型 B 设为默认模型（原模型 A 默认） | B `is_default=true`，A `is_default=false` |
| MD-11 | 创建 `model_id` 重复 / 供应商不存在 | 业务错误 `41001` / `41002`；无部分写入 |
| MD-12 | 更新/删除不存在的模型；权限移除后下一次请求 | 业务错误 `41003`；权限移除后立即 403 |
| MD-13 | 自定义角色仅含 `provider:list` 且不含 `model:list`：调用 `GET /models`、`GET /models/{id}` | 均 HTTP 403，`code=403`；前端 `RequirePermission` 对 `/models` 显示 403，`/models/providers` 可访问（对应 FE-05） |

### Task 2: 前端模型页面路由与按钮权限

**Files:**
- Modify: `app/src/App.tsx`（路由包裹，与 `frontend-permission-plan.md` 共用）、`app/src/pages/model/List.tsx`、`app/src/pages/model/Create.tsx`、`app/src/pages/model/Test.tsx`、`app/src/pages/model/Providers.tsx`（按钮权限，与 `provider-plan.md` 共用）
- Reference: `docs/ui/v3_models.html`、PRD 6.7.2 路由映射
- Test: `npm run lint`、`npm run build` + 手工验收

**Interfaces:**
- Consumes: `RequirePermission`、`PermissionGate`、`usePermission()`、`apiModelService`。
- Produces: 路由权限映射：`/models`→`model:list`、`/models/create`→`model:create`、`/models/:id/edit`→`model:update`、`/models/:id/test`→`model:list`、`/models/providers`→`provider:list`；按钮显隐按 2.3。

- [ ] **Step 1: 路由守卫**
  在 `App.tsx` 中按 2.3 为 5 个路由包裹 `RequirePermission`（`/models/:id/edit` 与 `/models/create` 共用 `Create.tsx` 时，按路由分别传入不同权限）。
- [ ] **Step 2: 按钮权限**
  列表页新建按钮 `model:create`、编辑按钮 `model:update`、删除按钮 `model:delete`；创建/编辑页的提交按钮沿用页面路由权限（无路由权限已被拦截），并防止直接调用时 403 崩溃。
- [ ] **Step 3: 403 提示**
  操作接口返回 403 时展示统一无权限提示，不退登；`apiClient` 的 `PermissionDeniedError` 由页面提示处理。
- [ ] **Step 4: 验证**
  `cd app && npm run lint`、`cd app && npm run build` 通过；以 `admin`、`operator`、仅 `provider:list` 自定义角色手工验收。

---

## 四、验收标准

- [ ] 模型 5 个接口权限矩阵与 PRD 6.3.5 一致；`operator` 只读成功、写操作 403。
- [ ] 模型 CRUD 行为与响应结构不变；`capabilities` 双向转换正确；默认模型互斥保持。
- [ ] 删除模型后关联 Agent 保留且 `model_id` 为空。
- [ ] 前端路由权限与 PRD 6.7.2 一致：`/models/:id/test` 使用 `model:list`；按钮按权限隐藏；403 提示不退登。
- [ ] 测试用例 MD-01~MD-13 通过；`npm run lint` / `npm run build` 通过。

---

## 五、风险与依赖

| 风险/依赖 | 说明 | 应对 |
|---|---|---|
| 模型测试无后端接口 | `/models/:id/test` 仅有前端页面/模拟数据 | 路由守卫用 `model:list`；不新增 `model:test` 权限码（PRD 6.8.1 清单无此项） |
| 与供应商页面共用路由文件 | `model` 目录同时承载模型与供应商页面 | 权限按路由分别声明；`/models/providers` 归 `provider:list` |
| 删除模型不检查 Agent 引用 | 依赖数据库 `SET NULL`，而 SQLite 当前未显式启用外键 | 测试 MD-09 在启用外键的测试库验证并记录现状；前端删除确认文案提示影响 Agent；实施阶段确认是否开启外键 |
| 无 `provider:list` 时模型页供应商信息 | `ModelRead.provider_name` 由后端返回，不额外请求供应商接口 | 模型列表页不强制调用供应商接口；仅筛选/下拉需要 `provider:list` |
