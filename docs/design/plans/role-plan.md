# 角色模块实施计划（Role Plan）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 本仓库本轮**只产出设计文档，不编写代码**。

**Goal:** 为 `/api/v1/roles` 全部接口按 PRD 权限矩阵挂载授权，保证角色 CRUD 与“给角色分配权限”在权限码控制下可安全操作；前端角色管理页按 `role:create`/`role:update`/`role:delete`/`role:assign` 控制按钮，并展示内置角色由种子数据同步的约定。

**Architecture:** `role` 模块维持 `model/schema/repository/service/api` 结构；`roles` 与 `permissions` 通过 `role_permissions` 复合主键表实现 N:M，`Role.permissions` 使用 `lazy="selectin"` 即时加载。分配权限接口整体替换角色权限绑定（不改业务逻辑），挂 `role:assign` 权限码；读取权限清单下拉依赖 `permission:list`（配套授予）。前端 `/system/roles` 页面挂路由权限 `role:list`，操作按钮用 `PermissionGate` 控制。

**Tech Stack:** FastAPI、SQLAlchemy 2.0 async、Pydantic v2、pytest + pytest-asyncio；前端 React 19 + TypeScript。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（V2.0，2026-12-17）第 6.3.2、6.3.3 说明、6.7.2、6.7.4、6.8.2、6.8.4、9.1 节

**Related Plans:** `rbac-plan.md`、`permission-plan.md`、`user-plan.md`、`frontend-permission-plan.md`、`seed-data-plan.md`、`database-design-plan.md`、`ui-design-plan.md`。

## Global Constraints

- 复用现有 `roles`、`role_permissions`、`permissions` 表，**不新增/修改表结构或迁移**。
- 角色接口全部要求登录 + 权限码，按 PRD 6.3.2 矩阵逐接口声明；不因下拉数据放宽任何接口权限（保持“一接口一权限码”）。
- `PUT /roles/{role_id}/permissions` 保持“整体替换角色权限”语义；`RoleAssignPermissions.permission_ids` 中任一 ID 不存在时整体失败、不部分写入。
- `RoleRead` 保持现有结构（`id/code/name/description` + `permissions: list[PermissionRead]`）；`RoleCreate`/`RoleUpdate` 结构不变（`code` 不可通过更新修改）。
- 内置角色 `admin`、`operator` 的权限绑定由 `init_data.py` 每次执行同步重置为定义值（PRD 6.8.4）；管理员长期定制权限应新建自定义角色；自定义角色与已分配用户不受同步影响。
- 前端 `/system/roles` 无 `role:list` 时 403；新建/编辑/删除/分配权限无对应权限码时按钮隐藏；分配权限弹窗加载权限列表需 `permission:list`。

## Review Focus

1. 权限分配弹窗依赖 `GET /permissions/`（需 `permission:list`）：仅有 `role:assign` 而无 `permission:list` 的自定义角色能调用分配接口但下拉加载 403；预期页面给出“无权限”提示而非崩溃，并在权限授予说明中要求配套授予（用例 RL-10）。
2. 角色删除的关联清理：ORM 声明 `user_roles`/`role_permissions` 外键 ON DELETE CASCADE，但当前 SQLite 连接未显式启用 `PRAGMA foreign_keys=ON` 且角色删除走 `BaseRepository.delete_by_id` 核心 DELETE，关联行在 SQLite 默认配置下可能残留（实施阶段确认/启用外键后验证，见 `database-design-plan.md`）；无论如何不应删除 `users`、`permissions` 本体（用例 RL-11）。
3. 内置角色被同步覆盖：对 `admin`/`operator` 手动修改权限后重新执行 `init_data.py`，绑定恢复为定义清单；自定义角色保持被修改后的绑定（用例 RL-12，亦见 `seed-data-plan.md`）。
4. 创建角色时 `code` 重复返回业务错误（HTTP 200 + 业务码），不应写入半条数据；更新角色不允许修改 `code`（用例 RL-06、RL-07）。
5. `GET /roles/`（带尾斜杠的列表接口）与 `GET /roles/search` 路由不冲突、均需 `role:list`；若沿用错误路径拼写可能导致 307 重定向丢失 Authorization 头（用例 RL-02、RL-03）。

---

## 一、现状与范围

### 1.1 现状

| 文件 | 现状 |
|---|---|
| `src/modules/role/model.py` | `Role(id, code[unique], name, description)` + `permissions`（`lazy="selectin"`，经 `role_permissions` N:M）；`user_roles`、`role_permissions` 为复合主键 Table |
| `src/modules/role/schema.py` | `RoleCreate(code, name, description)`、`RoleUpdate(name, description)`、`RoleRead(id, code, name, description, permissions)`、`RoleAssignPermissions(permission_ids)` |
| `src/modules/role/api.py` | 7 个接口均未挂登录/权限依赖 |
| `src/modules/role/service.py` | 创建（code 重复校验）、查询、更新（仅 name/description）、删除、分配权限（校验权限 ID 存在性后整体替换）、分页搜索 |
| 前端 | `app/src/pages/system/Roles.tsx` 无权限控制；`services/api/system.ts` 已封装角色 CRUD/分配权限 |

### 1.2 本轮范围

- 后端：`/roles` 7 个接口挂权限依赖（不改业务逻辑与响应结构）。
- 前端：角色管理页按钮/路由权限控制；分配权限弹窗权限码清单展示（46 条）；内置角色提示文案。
- 原型：`docs/ui/v9b_system_roles.html`（列表、新建/编辑弹窗、删除确认、分配权限弹窗、视角切换）。

---

## 二、设计

### 2.1 接口与权限矩阵（PRD 6.3.2）

| 方法 | 路径 | 权限码 | 说明 |
|---|---|---|---|
| GET | `/api/v1/roles/search` | `role:list` | 分页搜索（`page`、`page_size`、`keyword`） |
| POST | `/api/v1/roles` | `role:create` | 创建角色 |
| GET | `/api/v1/roles/{role_id}` | `role:list` | 角色详情（含权限列表） |
| GET | `/api/v1/roles/` | `role:list` | 全部角色列表（分配角色下拉数据源） |
| PUT | `/api/v1/roles/{role_id}` | `role:update` | 更新角色名称/描述 |
| DELETE | `/api/v1/roles/{role_id}` | `role:delete` | 删除角色 |
| PUT | `/api/v1/roles/{role_id}/permissions` | `role:assign` | 整体替换角色权限 |

> 配套授权说明：角色管理页给角色分配权限需加载权限清单（`GET /permissions/`，需 `permission:list`），因此实际使用 `role:assign` 的角色应同时拥有 `permission:list`。`user:assign` 角色需同时具备 `role:list` 才能加载角色下拉（与 `user-plan.md` 一致）。

### 2.2 数据模型

**概念模型（局部类图）**

```mermaid
classDiagram
    class Role {
        +int id
        +string code
        +string name
        +string description
    }
    class Permission {
        +int id
        +string code
        +string name
        +string description
    }
    class User {
        +int id
        +string username
    }
    Role "*" --> "*" Permission : role_permissions (整体替换)
    User "*" --> "*" Role : user_roles
```

**物理模型**：`roles`（`code` UNIQUE）、`role_permissions`（复合主键 `(role_id, permission_id)`，`roles.id`/`permissions.id` 均 ON DELETE CASCADE）、`permissions`、`user_roles` 定义见 `database-design-plan.md` 4.2~4.5 节；本轮无表结构变更。

**关键数据语义**

- 角色编码 `code` 唯一且创建后不可改（`RoleUpdate` 无该字段）。
- 权限绑定为整体替换：先校验 `permission_ids` 全部存在，再写 `role_permissions`；重复 ID 去重（实现保持现有集合语义，不产生复合主键冲突）。
- 内置角色：`admin`（名称“管理员”，绑定 `*`）、`operator`（名称“运营人员”，绑定 19 条业务权限）由种子同步管理。

### 2.3 前端页面与按钮权限

| 位置 | 元素 | 所需权限 | 无权限表现 |
|---|---|---|---|
| 路由 `/system/roles` | 页面访问 | `role:list` | 403 页 |
| 角色管理页 | 新建角色按钮/提交 | `role:create` | 隐藏 |
| 角色管理页 | 编辑按钮/提交 | `role:update` | 隐藏 |
| 角色管理页 | 删除按钮/确认 | `role:delete` | 隐藏 |
| 角色管理页 | 分配权限按钮/保存 | `role:assign` | 隐藏；弹窗内加载权限清单依赖 `permission:list` |
| 侧栏“系统管理→角色管理” | 菜单项 | `role:list` | 隐藏 |
| 分配权限弹窗 | 权限分组展示 | — | 按模块前缀（user/role/permission/provider/model/prompt/knowledge/tool/agent/通配）分组，复选展示权限名称 + 权限码 |

- 原型：`docs/ui/v9b_system_roles.html`（见 `ui-design-plan.md` 2.2.4）。
- 内置角色提示：弹窗或列表中对 `admin`/`operator` 显示提示“内置角色权限由系统种子数据同步覆盖，长期定制请新建角色”（文案可微调，含义不变）。

### 2.4 错误与边界

- 认证失败 401、无权限 403（统一格式见 `rbac-plan.md`）。
- 业务错误保持 HTTP 200 + 现有业务码：角色已存在、角色不存在、权限 ID 包含无效 ID 等。
- 删除不存在的角色：保持现有服务行为（不新增校验逻辑；如实现发现现有行为异常，仅记录问题不扩大本轮范围）。

---

## 三、任务分解

### Task 1: 后端角色接口权限接入

**Files:**
- Modify: `src/modules/role/api.py`
- Reference: `src/modules/role/service.py`、`src/modules/role/schema.py`（业务逻辑与 Schema 不改）
- Test: `test/test_rbac_role.py`（或并入 `test/test_rbac_api.py`）

**Interfaces:**
- Consumes: `rbac-plan.md::require_permission(code: str) -> Callable`。
- Produces: 7 个角色接口按 2.1 挂载权限依赖；响应模型与路径保持不变。

- [ ] **Step 1: 挂载权限依赖**
  `GET /search`、`GET /{role_id}`、`GET /` → `role:list`；`POST ""` → `role:create`；`PUT /{role_id}` → `role:update`；`DELETE /{role_id}` → `role:delete`；`PUT /{role_id}/permissions` → `role:assign`。保持路由注册顺序（`/search` 在 `/{role_id}` 之前）。
- [ ] **Step 2: 编写并运行测试**
  运行 `pytest test/test_rbac_role.py -v`，用例 RL-01~RL-12 全部通过（见下表）。

| 用例 ID | 场景 | 预期 |
|---|---|---|
| RL-01 | 无 token 访问 `GET /roles/` | HTTP 401，`code=401` |
| RL-02 | `admin` 访问 7 个角色接口 | 全部成功 |
| RL-03 | `operator` 访问 `GET /roles/search`、`POST /roles` | HTTP 403，`code=403` |
| RL-04 | 自定义角色仅含 `role:list`：访问 3 个读接口 | 成功；写接口 403 |
| RL-05 | 自定义角色仅含 `role:create`：POST 创建角色 | 成功（不隐式要求 `role:list`） |
| RL-06 | 创建重复 `code` 的角色 | 业务错误（HTTP 200 + 现有业务码），角色表无新增 |
| RL-07 | 更新角色名称/描述，传入包含 `code` 的额外字段 | `code` 不变，名称/描述更新成功（Pydantic 忽略未声明字段行为保持现状） |
| RL-08 | 给角色分配权限 ID 列表，其中含不存在 ID | 业务错误；角色原权限绑定未改变 |
| RL-09 | 给自定义角色分配 `[permissionA, permissionB]` 后再分配 `[permissionA]` | 绑定整体替换为仅 `permissionA`；`permissions` 表行数不变 |
| RL-10 | 自定义角色含 `role:assign` 不含 `permission:list`：调用 `PUT /roles/{id}/permissions` 成功；随后调用 `GET /permissions/` | 分配成功；权限清单接口 403（验证配套授予要求） |
| RL-11 | 删除角色后查询其关联用户权限（测试库启用 `PRAGMA foreign_keys=ON` 场景；另记录默认配置现状） | 启用外键时 `role_permissions`/`user_roles` 关联行被清除、被删除角色不再贡献权限；未启用外键时记录关联行是否残留的现状；`users`/`permissions` 行数不变 |
| RL-12 | 修改 `operator` 角色权限后重新执行 `init_data.py` | 绑定恢复为 PRD 6.8.2 的 19 条；自定义角色不受影响 |

### Task 2: 前端角色管理页权限与分配权限弹窗

**Files:**
- Modify: `app/src/pages/system/Roles.tsx`、`app/src/services/api/system.ts`（如需补充类型）
- Reference: `docs/ui/v9b_system_roles.html`、`frontend-permission-plan.md`
- Test: `npm run lint`、`npm run build` + 手工验收

**Interfaces:**
- Consumes: `useAuth()`/`usePermission()`、`PermissionGate`、`apiSystemService.searchRoles/getRoles/createRole/updateRole/deleteRole/assignRolePermissions`、`GET /permissions/` 权限清单。
- Produces: 角色管理页按钮按权限显示/隐藏；权限分配弹窗按模块分组展示权限码；内置角色提示；403 错误提示不退登。

- [ ] **Step 1: 路由与按钮权限**
  `/system/roles` 由 `RequirePermission permission="role:list"` 包裹；新建 `role:create`、编辑 `role:update`、删除 `role:delete`、分配权限 `role:assign` 使用 `PermissionGate` 隐藏。
- [ ] **Step 2: 分配权限弹窗**
  打开时加载 `GET /permissions/`（需 `permission:list`），按权限码前缀分组展示；保存调用 `PUT /roles/{id}/permissions`，成功刷新；403 显示无权限提示，不崩溃、不退登。
- [ ] **Step 3: 内置角色提示**
  对 `code` 为 `admin`/`operator` 的角色展示同步覆盖提示；不禁止编辑（是否禁用由产品后续决定，本轮仅提示）。
- [ ] **Step 4: 验证**
  `cd app && npm run lint`、`npm run build` 通过；手工以 `admin`/`operator`/仅含 `role:list` 的自定义角色验收按钮显隐、403 处理。

---

## 四、验收标准

- [ ] 角色 7 个接口权限矩阵与 PRD 6.3.2 一致；`operator` 访问角色接口返回 403。
- [ ] 角色 CRUD、分配权限业务行为与响应结构与改造前一致。
- [ ] 前端角色管理页按钮按权限隐藏；无 `role:list` 访问 `/system/roles` 显示 403；分配权限弹窗分组展示权限码；403 提示不退登。
- [ ] 内置角色同步约定在页面有提示，种子同步覆盖测试通过（RL-12）。
- [ ] 测试用例 RL-01~RL-12 通过；`npm run lint` / `npm run build` 通过。

---

## 五、风险与依赖

| 风险/依赖 | 说明 | 应对 |
|---|---|---|
| 依赖权限清单接口 | 分配权限弹窗需要 `permission:list` | 按配套授予规则说明；页面处理 403 |
| `GET /roles/` 尾斜杠 | 现有路由为 `/roles/`；前端调用需保持带斜杠路径 | 现有 `apiSystemService.getRoles` 已使用 `/roles/`，不改路径 |
| 内置角色权限覆盖 | 管理员期望长期修改内置角色权限会被同步还原 | 页面提示 + PRD 6.8.4 约定；长期定制使用自定义角色 |
| 删除内置角色 | 现有接口未禁止删除 `admin`/`operator` 角色 | 本轮不改业务逻辑；如上线需要保护，作为后续需求评估（记录风险） |
| SQLite 外键未启用 | 删除角色清理 `user_roles`/`role_permissions` 依赖外键级联，当前连接未显式启用 | 实施阶段确认/启用 `PRAGMA foreign_keys=ON`；RL-11 记录现状，见 `database-design-plan.md` |
