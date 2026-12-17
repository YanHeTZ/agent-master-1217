# 权限模块实施计划（Permission Plan）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 本仓库本轮**只产出设计文档，不编写代码**。

**Goal:** 为 `/api/v1/permissions` 全部接口按 PRD 权限矩阵挂载授权，确保权限码字典（46 条，含预留码 `user:update`）可被管理员维护、被角色分配引用，并作为前端权限管理页与权限分配弹窗的数据来源。

**Architecture:** `permission` 模块沿用 `model/schema/repository/service/api` 分层；`permissions` 表以 `code` 唯一标识权限，`code` 创建后不可修改（`PermissionUpdate` 仅允许修改 `name`/`description`）。权限清单数据由 `init_data.py` 按 `code` 幂等 upsert 维护（详见 `seed-data-plan.md`）。接口挂载 `permission:list`/`permission:create`/`permission:update`/`permission:delete` 权限依赖，业务逻辑不变。前端 `/system/permissions` 页面挂 `permission:list` 路由权限并按按钮权限控制写操作。

**Tech Stack:** FastAPI、SQLAlchemy 2.0 async、Pydantic v2、pytest + pytest-asyncio；前端 React 19 + TypeScript。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（V2.0，2026-12-17）第 6.3.3、6.7.2、6.7.4、6.8.1、9.1 节

**Related Plans:** `rbac-plan.md`、`role-plan.md`、`seed-data-plan.md`、`frontend-permission-plan.md`、`database-design-plan.md`、`ui-design-plan.md`。

## Global Constraints

- 复用现有 `permissions`、`role_permissions` 表，**不新增/修改表结构或迁移**。
- 权限接口全部要求登录 + 权限码，严格按 PRD 6.3.3 矩阵：读操作 `permission:list`，创建 `permission:create`，更新 `permission:update`，删除 `permission:delete`。
- 权限码格式 `模块:动作`（小写字母/数字/下划线），特殊码 `模块:*` 与 `*`；`code` 唯一且创建后不可修改；本轮不新增权限码，种子清单固定 46 条（PRD 6.8.1），其中 `user:update` 为预留码。
- 删除权限时其 `role_permissions` 关联行按外键声明级联删除；当前 SQLite 连接未显式启用 `PRAGMA foreign_keys=ON`，且删除走 `BaseRepository.delete_by_id`，级联在 SQLite 默认配置下可能不生效（实施阶段确认/启用外键后验证）；不删除角色或用户本体。
- 前端权限管理页按钮：新建 `permission:create`、编辑/保存 `permission:update`、删除 `permission:delete`；无权限隐藏；无 `permission:list` 访问页面显示 403。
- 服务端校验是唯一安全边界，前端隐藏仅体验优化。

## Review Focus

1. 修改权限时传入新的 `code`：`PermissionUpdate` 未声明该字段，必须被忽略且原 `code` 不变，避免角色绑定与路由权限码脱节（用例 PM-07）。
2. 创建重复 `code` 的权限：必须返回业务错误而非数据库唯一约束 500；已有重复时表单应提示冲突（用例 PM-05）。
3. 删除被角色绑定的权限：`role_permissions` 关联行被删除，相关角色权限下一次请求立即减少；但 `roles`、`permissions`（其他行）不受影响（用例 PM-09、PM-10）。
4. 只有 `permission:list` 的自定义角色可以访问三个读接口但不能写；`operator` 访问 `GET /permissions/search` 返回 403，而角色分配弹窗对缺少 `permission:list` 的 `role:assign` 用户需有明确 403 提示（用例 PM-02、PM-03、PM-12）。
5. 权限列表接口返回全部权限（不截断），并与种子 46 条一致；`GET /permissions/` 与 `GET /permissions/search` 均可用且路由顺序不冲突（用例 PM-01、PM-11）。

---

## 一、现状与范围

### 1.1 现状

| 文件 | 现状 |
|---|---|
| `src/modules/permission/model.py` | `Permission(id, code[unique, String(100)], name[String(100)], description[String(200), nullable])` |
| `src/modules/permission/schema.py` | `PermissionCreate(code, name, description)`、`PermissionUpdate(name, description)`（无 code）、`PermissionRead(id, code, name, description)` |
| `src/modules/permission/api.py` | 6 个接口：`GET /search`、`GET /{id}`、`GET /`、`POST ""`、`PUT /{id}`、`DELETE /{id}`，均未挂登录/权限依赖 |
| `src/modules/permission/service.py`/`repository.py` | 基础 CRUD 与分页搜索 |
| 种子数据 | `init_data.py` 现有 `PERM_DEFS` 仅 12 条旧编码，需重建为 46 条（见 `seed-data-plan.md`） |
| 前端 | `app/src/pages/system/Permissions.tsx` 无权限控制；`services/api/system.ts` 已封装权限 CRUD |

### 1.2 本轮范围

- 后端：权限 6 个接口挂载权限依赖（不改业务逻辑与响应结构）。
- 前端：权限管理页路由/按钮权限；原型 `docs/ui/v9c_system_permissions.html`；权限清单展示与分组说明。
- 数据：46 条权限码由种子同步（不在本模块代码中硬编码）。

---

## 二、设计

### 2.1 接口与权限矩阵（PRD 6.3.3）

| 方法 | 路径 | 权限码 | 说明 |
|---|---|---|---|
| GET | `/api/v1/permissions/search` | `permission:list` | 分页搜索权限（`page`、`page_size`、`keyword`） |
| GET | `/api/v1/permissions/{permission_id}` | `permission:list` | 权限详情 |
| GET | `/api/v1/permissions/` | `permission:list` | 全部权限列表（角色分配权限弹窗数据源） |
| POST | `/api/v1/permissions` | `permission:create` | 创建权限 |
| PUT | `/api/v1/permissions/{permission_id}` | `permission:update` | 更新权限名称/描述（`code` 不可改） |
| DELETE | `/api/v1/permissions/{permission_id}` | `permission:delete` | 删除权限 |

> 保持矩阵严格“一接口一权限码”：不为下拉数据放宽 `GET /permissions/`；配套授予规则为 `role:assign` 的角色应同时拥有 `permission:list`（PRD 6.3.3 说明）。

### 2.2 数据模型

**概念模型（局部类图）**

```mermaid
classDiagram
    class Permission {
        +int id
        +string code
        +string name
        +string description
    }
    class Role {
        +int id
        +string code
        +string name
    }
    Role "*" --> "*" Permission : role_permissions
```

**物理模型**：`permissions` 表字段见 `database-design-plan.md` 4.3 节；`role_permissions` 见 4.5 节；本轮无表结构变更。

**权限码清单（46 条，种子数据权威值，详见 PRD 6.8.1）**

| 分组 | 权限码 |
|---|---|
| 系统管理（14） | `user:list`、`user:create`、`user:update`、`user:delete`、`user:assign`、`role:list`、`role:create`、`role:update`、`role:delete`、`role:assign`、`permission:list`、`permission:create`、`permission:update`、`permission:delete` |
| 模型供应商（5） | `provider:list`、`provider:create`、`provider:update`、`provider:delete`、`provider:test` |
| 模型（4） | `model:list`、`model:create`、`model:update`、`model:delete` |
| Prompt（5） | `prompt:list`、`prompt:create`、`prompt:update`、`prompt:delete`、`prompt:publish` |
| 知识库（6） | `knowledge:list`、`knowledge:create`、`knowledge:update`、`knowledge:delete`、`knowledge:upload`、`knowledge:test` |
| 工具（5） | `tool:list`、`tool:create`、`tool:update`、`tool:delete`、`tool:test` |
| Agent（6） | `agent:list`、`agent:create`、`agent:update`、`agent:delete`、`agent:control`、`agent:publish` |
| 通配（1） | `*`（名称：全部权限） |

- 与接口权限矩阵一致性：`rbac-plan.md` 3.1~3.9 中出现的权限码均属于上表；`user:update` 当前无对应接口，作为预留码保留在清单中。
- 权限名称/描述由种子定义；管理员可通过 `PUT /permissions/{id}` 修改名称/描述，下次执行种子同步时名称/描述会被重置为定义值（按 PRD 6.8.4 的 upsert 语义：存在则更新名称/描述）。

### 2.3 前端页面与按钮权限

| 位置 | 元素 | 所需权限 | 无权限表现 |
|---|---|---|---|
| 路由 `/system/permissions` | 页面访问 | `permission:list` | 403 页 |
| 权限管理页 | 新建权限按钮/提交 | `permission:create` | 隐藏 |
| 权限管理页 | 编辑按钮/提交 | `permission:update` | 隐藏；编辑弹窗中权限码只读 |
| 权限管理页 | 删除按钮/确认 | `permission:delete` | 隐藏 |
| 侧栏“系统管理→权限管理” | 菜单项 | `permission:list` | 隐藏 |
| 权限管理页说明区 | 格式提示 | — | 展示“权限码格式 `模块:动作`，支持 `模块:*` 与 `*`” |

- 原型：`docs/ui/v9c_system_permissions.html`（见 `ui-design-plan.md` 2.2.5）。
- 角色分配权限弹窗（`system/Roles.tsx`）复用 `GET /permissions/` 数据，按 `:` 前缀分组展示（通配 `*` 单独一组）。

### 2.4 错误与边界

- 401/403 统一格式见 `rbac-plan.md`。
- 业务错误保持现有 HTTP 200 + 业务码：权限不存在、权限码已存在（若现有服务抛 `BizException` 则保持）；数据库唯一约束冲突不应表现为 500（实现需确认现有创建逻辑是否已处理；如未处理，仅将冲突转为现有业务错误，不改变成功路径 Schema，并记录到本计划风险）。
- 删除不存在的权限保持现有行为。

---

## 三、任务分解

### Task 1: 后端权限接口权限接入

**Files:**
- Modify: `src/modules/permission/api.py`
- Reference: `src/modules/permission/service.py`、`schema.py`（业务逻辑与 Schema 不改，除非为处理重复 code 冲突的最小补齐）
- Test: `test/test_rbac_permission.py`（或并入 `test/test_rbac_api.py`）

**Interfaces:**
- Consumes: `rbac-plan.md::require_permission(code: str) -> Callable`。
- Produces: 6 个权限接口按 2.1 挂载权限依赖；路径（含 `/permissions/` 尾斜杠）与响应模型保持。

- [ ] **Step 1: 挂载权限依赖**
  `GET /search`、`GET /{permission_id}`、`GET /` → `permission:list`；`POST ""` → `permission:create`；`PUT /{permission_id}` → `permission:update`；`DELETE /{permission_id}` → `permission:delete`；保持 `/search`、`/` 在 `/{permission_id}` 之前的注册顺序。
- [ ] **Step 2: 确认创建重复 code 的错误行为**
  若现有 `create` 未拦截重复 `code`，补充 `code` 唯一性检查并抛出与项目一致的业务错误（HTTP 200 + 业务码），不改成功响应结构。
- [ ] **Step 3: 编写并运行测试**
  运行 `pytest test/test_rbac_permission.py -v`，用例 PM-01~PM-12 全部通过（见下表）。

| 用例 ID | 场景 | 预期 |
|---|---|---|
| PM-01 | 无 token 访问 `GET /permissions/` | HTTP 401，`code=401` |
| PM-02 | `admin` 访问 6 个权限接口 | 全部成功 |
| PM-03 | `operator` 访问 `GET /permissions/search`、`POST /permissions` | HTTP 403，`code=403` |
| PM-04 | 自定义角色仅含 `permission:list`：访问 3 个读接口成功，写接口 403 | 符合 |
| PM-05 | 创建 `code` 已存在的权限 | 业务错误（非 500），权限表无新增 |
| PM-06 | 创建合法新权限（如自定义码）成功后查询 | 成功并可被 `GET /permissions/` 返回 |
| PM-07 | 更新权限时请求体附带 `code` 字段 | 请求成功；原 `code` 不变，`name`/`description` 被更新 |
| PM-08 | 更新不存在的权限 ID | 现有业务错误，无数据变更 |
| PM-09 | 删除被某角色绑定的权限（测试库启用 `PRAGMA foreign_keys=ON` 场景） | 启用外键时权限行删除、该角色 `role_permissions` 对应关联消失；未启用外键时记录关联行现状；`roles` 行数不变 |
| PM-10 | 权限删除后原持有该权限的用户下一次请求对应接口 | 立即返回 403（无缓存） |
| PM-11 | `GET /permissions/` 返回数量与种子清单 | 全新库含 46 条种子权限（含 `*`），无分页截断 |
| PM-12 | 自定义角色含 `role:assign` 但缺 `permission:list`：打开角色分配权限所需接口 | `PUT /roles/{id}/permissions` 可达；`GET /permissions/` 返回 403（配套授予验证） |

### Task 2: 前端权限管理页权限与原型对齐

**Files:**
- Modify: `app/src/pages/system/Permissions.tsx`、`app/src/services/api/system.ts`（如需补充权限列表全量数据类型）
- Reference: `docs/ui/v9c_system_permissions.html`、`frontend-permission-plan.md`
- Test: `npm run lint`、`npm run build` + 手工验收

**Interfaces:**
- Consumes: `usePermission()`、`PermissionGate`、`apiSystemService.searchPermissions/getPermissions/createPermission/updatePermission/deletePermission`。
- Produces: 权限管理页路由/按钮权限、编辑时 `code` 只读、权限码格式说明、403 提示不退登。

- [ ] **Step 1: 路由与按钮权限**
  `/system/permissions` 由 `RequirePermission permission="permission:list"` 包裹；新建/编辑/删除分别用 `permission:create`/`permission:update`/`permission:delete` 的 `PermissionGate` 包裹。
- [ ] **Step 2: 编辑弹窗约束**
  编辑时权限码输入框只读/禁用展示；新建时提示格式 `模块:动作`；创建重复码的业务错误按现有 `message` 展示。
- [ ] **Step 3: 验证**
  `cd app && npm run lint`、`npm run build` 通过；手工以 `admin`/`operator`/仅含 `permission:list` 的自定义角色验收。

---

## 四、验收标准

- [ ] 权限 6 个接口权限矩阵与 PRD 6.3.3 一致；`operator` 访问权限接口返回 403。
- [ ] 权限 CRUD 与分页搜索行为及响应结构与改造前一致；重复 `code` 不产生 500。
- [ ] 权限管理页：按钮按权限隐藏，`code` 编辑只读，无 `permission:list` 访问显示 403。
- [ ] 种子同步后全新库权限 46 条，接口可返回完整清单。
- [ ] 测试用例 PM-01~PM-12 通过；`npm run lint` / `npm run build` 通过。

---

## 五、风险与依赖

| 风险/依赖 | 说明 | 应对 |
|---|---|---|
| 种子同步覆盖名称/描述 | 管理员修改自定义权限名称/描述，执行 `init_data.py` 后会重置为定义值 | 符合 PRD 6.8.4 upsert 语义；在页面或文档中提示权限清单由种子维护，长期定制需评估 |
| 删除权限影响角色 | 删除被绑定权限会立即影响拥有该角色的用户；关联清理依赖 SQLite 外键配置 | 删除确认弹窗提示影响；实施阶段确认/启用外键后验证关联清理（PM-09） |
| 重复 code 现有行为未知 | 现有 service 可能未做唯一校验 | Task 1 Step 2 明确最小补齐，保证不 500 |
| `/permissions/` 尾斜杠 | 路由带尾斜杠，前端请求需一致 | 保持现有服务路径，不改 URL |
| 与 `role-plan.md` 配套授予 | 角色分配权限依赖 `permission:list` | 两计划交叉引用配套说明；不调整接口矩阵 |
