# 用户模块实施计划（User Plan）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 本仓库本轮**只产出设计文档，不编写代码**。

**Goal:** 为 `/api/v1/users` 全系列接口按 PRD 权限矩阵挂载授权，并扩展 `GET /api/v1/users/me` 返回当前用户的角色与有效权限集合，作为前端权限上下文的唯一数据来源；同时完成用户管理页面的按钮级权限控制与原型。

**Architecture:** `user` 模块保持 `model/schema/repository/service/api` 五件套与现有依赖注入模式。`GET /users/me` 使用全局守卫注入的当前用户对象，经 `User.roles`（selectin）→ `Role.permissions`（selectin）汇总权限码并集，返回 `CurrentUserRead`；其余用户管理接口在路由装饰器按 2.1 矩阵逐个挂载 `require_permission("模块:动作")`，业务逻辑不变。前端 `/system/users` 页面按 `user:create`/`user:list`/`user:assign`/`user:delete` 控制按钮与路由。

**Tech Stack:** FastAPI、SQLAlchemy 2.0 async、Pydantic v2（`EmailStr`）、bcrypt（`hash_password`）、pytest + pytest-asyncio；前端 React 19 + TypeScript。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（V2.0，2026-12-17）第 6.3.1、6.5、6.7.2、6.7.4、9.1 节

**Related Plans:** `rbac-plan.md`、`role-plan.md`、`frontend-permission-plan.md`、`database-design-plan.md`、`ui-design-plan.md`、`seed-data-plan.md`。

## Global Constraints

- 不修改 `users`、`user_roles` 表结构与既有接口响应结构（`UserRead`、`UserWithRolesRead` 保持兼容；`/users/me` 按 PRD 6.5 扩展为完整字段）。
- 所有用户接口除 `GET /users/me` 外均要求登录 + 权限码；`GET /users/me` 仅需登录（不要求权限码），返回 `ResponseSchema[CurrentUserRead]`。
- `/users/me` 响应字段固定：`id`、`username`、`email`、`is_active`、`is_superuser`、`roles`（至少 `id`、`code`、`name`）、`permissions`（有效权限码并集；超管也返回角色实际权限码，可为空数组，前端结合 `is_superuser` 判定）。
- `permissions` 与后端 `has_permission` 数据源一致：每次请求实时查库，不缓存；权限变更下一次请求生效。
- 用户管理按钮权限：新建 `user:create`、编辑/保存 `user:update`（预留，无对应接口）、删除 `user:delete`、分配角色 `user:assign`；加载角色列表下拉需 `role:list`（配套授予）。
- 不新增用户自助注册、修改密码、找回密码、用户资料编辑接口；不实现数据级权限。
- 前端 TypeScript 严格模式，路由/按钮无权限时隐藏或进入 403，不以禁用代替隐藏（PRD 6.7.4）。

## Review Focus

1. `GET /users/me` 的 `roles` 为完整角色对象数组（含 `permissions` 嵌套），`CurrentUserRead` 的 `roles` 只应输出 `id/code/name`，避免前端权限快照携带冗余数据或结构不一致（用例 US-07）。
2. 路由顺序冲突：`/users/me` 必须先于 `/users/{user_id}` 匹配；若重排路由可能把 `me` 当作 `user_id` 解析导致 422/404（用例 US-06）。
3. 超管 `admin` 的 `/users/me` 中 `permissions` 返回其角色实际权限码（`["*"]`），若管理员账号未关联 `admin` 角色则应为空数组但 `is_superuser=true`，前端仍须放行全部（用例 US-08、US-09）。
4. 分配角色时传入不存在的角色 id：现有服务返回业务错误且不部分修改；分配后旧角色关联被整体替换（用例 US-11、US-12）。
5. 用户列表/详情/角色列表的权限边界：`operator` 访问 `GET /users/search`、`DELETE /users/{id}` 均 403；`admin` 与自定义角色按权限码精确控制（用例 US-03、US-04）。

---

## 一、现状与范围

### 1.1 现状

| 文件 | 现状 |
|---|---|
| `src/modules/user/model.py` | `User`：`username`/`email`/`hashed_password`/`is_active`/`is_superuser`/`last_login` + `roles`（`lazy="selectin"`，经 `user_roles` N:M） |
| `src/modules/user/schema.py` | `UserCreate`、`UserRead`（id/username/email/is_active）、`UserWithRolesRead`（+roles）、`UserAssignRoles`；无 `CurrentUserRead`、无 `is_superuser` 出参 |
| `src/modules/user/api.py` | 8 个接口均未挂登录/权限依赖（仅 `/users/me` 使用 `get_current_user`）；`/users/me` 返回 `UserRead`（无角色权限） |
| `src/modules/user/service.py` | 创建（用户名/邮箱唯一校验、bcrypt）、分配角色（存在性校验后整体替换）、搜索分页、删除 |
| 前端 | `app/src/pages/system/Users.tsx` 无权限控制；`services/api/system.ts` 已有 `getCurrentUser`（返回 `BackendUser`，缺权限字段） |

### 1.2 本轮范围

- 后端：`/users` 8 个接口按矩阵挂权限/登录依赖；新增 `RoleBrief`、`CurrentUserRead`；`/users/me` 返回新结构。
- 前端：`AuthContext` 消费 `/users/me` 新结构（见 `frontend-permission-plan.md`）；用户管理页按钮权限（新增/删除/分配角色）与页面路由权限；系统管理三页原型。
- 测试：用户模块权限矩阵、`/users/me` 结构、角色分配业务回归。

---

## 二、设计

### 2.1 接口与权限矩阵（PRD 6.3.1）

| 方法 | 路径 | 权限码 | 说明 |
|---|---|---|---|
| POST | `/api/v1/users` | `user:create` | 创建用户（用户名/邮箱唯一，密码 bcrypt） |
| GET | `/api/v1/users/search` | `user:list` | 分页搜索（`page`、`page_size`、`keyword`） |
| GET | `/api/v1/users/me` | 仅登录 | 当前用户信息 + 角色 + 有效权限集合 |
| GET | `/api/v1/users/{user_id}` | `user:list` | 用户详情（含角色及角色权限） |
| GET | `/api/v1/users` | `user:list` | 用户列表（`offset`、`limit`） |
| PUT | `/api/v1/users/{user_id}/roles` | `user:assign` | 整体替换用户角色 |
| GET | `/api/v1/users/{user_id}/roles` | `user:list` | 用户角色列表 |
| DELETE | `/api/v1/users/{user_id}` | `user:delete` | 删除用户 |

> 配套授权：用户管理页分配角色弹窗需加载角色列表（`GET /roles/`，需 `role:list`），因此使用 `user:assign` 的角色应同时拥有 `role:list`（PRD 6.3.3 说明）。

### 2.2 `GET /api/v1/users/me` 响应契约（`CurrentUserRead`）

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | int | 用户 ID |
| `username` | string | 用户名 |
| `email` | string | 邮箱 |
| `is_active` | bool | 是否启用 |
| `is_superuser` | bool | 是否超管 |
| `roles` | list[`RoleBrief`] | 角色列表；`RoleBrief = {id: int, code: string, name: string}` |
| `permissions` | list[string] | 有效权限码并集（去重；超管返回角色实际权限码，可为 `[]`） |

- 响应包装：`ResponseSchema[CurrentUserRead]`，即 `{code:200, message, data:{...}}`。
- 权限集合来源：`collect_permission_codes(current_user)`（`rbac-plan.md` Task 1）；`permissions` 排序建议按字典序输出（保证前端快照稳定，便于测试）。
- 超管判定由前端结合 `is_superuser` 完成，后端不特殊改写 `permissions`。
- 兼容性：`UserRead` 保持现有 4 字段（是否增加 `is_superuser` 由实现决定；建议不加，避免改变既有出参）；`UserWithRolesRead` 保持现有结构。

### 2.3 数据模型

**概念模型（局部类图）**

```mermaid
classDiagram
    class User {
        +int id
        +string username
        +string email
        +bool is_active
        +bool is_superuser
        +datetime last_login
    }
    class Role {
        +int id
        +string code
        +string name
    }
    class Permission {
        +int id
        +string code
    }
    User "1" --> "*" Role : user_roles
    Role "*" --> "*" Permission : role_permissions
```

**物理模型**：`users`、`user_roles`、`roles`、`permissions` 表字段、唯一约束（`username`/`email`）、关联删除行为（外键配置前提见数据库计划）见 `database-design-plan.md` 4.1~4.5 节；本轮无表结构变更。

### 2.4 前端页面与按钮权限

| 位置 | 元素 | 所需权限 | 无权限表现 |
|---|---|---|---|
| 路由 `/system/users` | 页面访问 | `user:list` | 显示 403 页 |
| 用户管理页 | 新建用户按钮/弹窗提交 | `user:create` | 隐藏 |
| 用户管理页 | 删除按钮/确认删除 | `user:delete` | 隐藏 |
| 用户管理页 | 分配角色按钮/弹窗提交 | `user:assign` | 隐藏（弹窗内角色下拉加载依赖 `role:list`） |
| 用户管理页 | 分配角色弹窗内角色列表 | `role:list` | 无 `role:list` 时按钮已隐藏；若接口 403 则提示无权限 |
| 侧栏“系统管理→用户管理” | 菜单项 | `user:list` | 隐藏；系统管理分组无可见子项时隐藏 |
| 顶栏用户信息/个人中心 | 当前用户展示 | 仅登录 | 所有登录用户可见 |

- 原型：`docs/ui/v9a_system_users.html`（列表、新建弹窗、删除确认、分配角色弹窗、视角切换）；设计规范见 `ui-design-plan.md` 2.2.3。
- 前端类型：`CurrentUser`/`RoleBrief` 定义在 `app/src/services/types/auth.ts`（或 `system.ts`，与 `frontend-permission-plan.md` 统一）；`services/api/system.ts::getCurrentUser` 返回类型更新为 `CurrentUser`。

### 2.5 错误与边界

- 认证失败由全局守卫返回 HTTP 401；无权限由 `require_permission` 返回 HTTP 403。
- 业务错误保持现有 HTTP 200 + 业务码（用户名已存在、邮箱已存在、用户不存在、角色不存在等），不改动。
- 删除当前登录用户、删除超级管理员等现有业务未限制的行为不在本轮变更范围（保持现状），但 403 权限仍生效（无 `user:delete` 不可删除）。
- 分配角色传入空数组：现有服务等价于清空用户角色；保留现有行为。

---

## 三、任务分解

### Task 1: 后端用户接口权限接入与 `/users/me` 扩展

**Files:**
- Modify: `src/modules/user/schema.py`（新增 `RoleBrief`、`CurrentUserRead`）、`src/modules/user/api.py`
- Reference: `src/modules/user/service.py`（业务逻辑不变）
- Test: `test/test_rbac_user.py`（或并入 `test/test_rbac_api.py`）

**Interfaces:**
- Consumes: `rbac-plan.md` 的 `require_permission(code: str) -> Callable`、`get_current_user`、`collect_permission_codes(user) -> set[str]`。
- Produces:
  - `CurrentUserRead(id, username, email, is_active, is_superuser, roles: list[RoleBrief], permissions: list[str])`
  - `RoleBrief(id, code, name)`
  - `GET /api/v1/users/me -> ResponseSchema[CurrentUserRead]`
  - 其余用户接口按 2.1 挂 `require_permission`

- [ ] **Step 1: 扩展 Schema**
  `src/modules/user/schema.py` 新增 `RoleBrief`（`id`、`code`、`name`，`from_attributes=True`）与 `CurrentUserRead`（2.2 全字段，`from_attributes=True`）；不修改 `UserRead`/`UserWithRolesRead` 字段（如需 `is_superuser` 仅加在详情 Schema 由实现决定，不影响既有字段）。
- [ ] **Step 2: 改造 `/users/me` 路由**
  路由保持在 `/users/{user_id}` 之前注册；函数依赖 `current_user: User = Depends(get_current_user)`；构造 `CurrentUserRead` 时将 `current_user.roles` 映射为 `RoleBrief`，`permissions` 取 `sorted(collect_permission_codes(current_user))`；响应模型改为 `ResponseSchema[CurrentUserRead]`；不挂 `require_permission`。
- [ ] **Step 3: 其余 7 个用户接口挂权限依赖**
  `POST /users` → `user:create`；`GET /users/search`、`GET /users/{user_id}`、`GET /users`、`GET /users/{user_id}/roles` → `user:list`；`PUT /users/{user_id}/roles` → `user:assign`；`DELETE /users/{user_id}` → `user:delete`。不改路径与业务实现。
- [ ] **Step 4: 编写并运行测试**
  运行 `pytest test/test_rbac_user.py -v`，用例 US-01~US-13 全部通过（见下表）。

| 用例 ID | 场景 | 预期 |
|---|---|---|
| US-01 | 无 token 访问 `GET /users/search` | HTTP 401，`code=401` |
| US-02 | `admin` 访问全部 8 个用户接口 | 全部成功（HTTP 200，`code=200`） |
| US-03 | `operator` 访问 `GET /users/search`、`DELETE /users/{id}` | HTTP 403，`code=403` |
| US-04 | 自定义角色仅含 `user:list`：访问列表/详情成功，访问 POST/PUT/DELETE | 读成功；写返回 403 |
| US-05 | 自定义角色含 `user:assign` 不含 `user:list`：调用 `PUT /users/{id}/roles` | 成功（权限按码判定，不隐式要求其他码） |
| US-06 | 匿名/已登录访问 `GET /users/me` | 匿名 HTTP 401；已登录 HTTP 200 且为 `CurrentUserRead` 结构 |
| US-07 | `operator` 调用 `GET /users/me` | `is_superuser=false`、`roles` 含 `{id, code:"operator", name:"运营人员"}`、`permissions` 为 PRD 6.8.2 的 19 条权限码（排序后集合相等） |
| US-08 | `admin` 调用 `GET /users/me` | `is_superuser=true`、`roles` 含 `admin`、`permissions=["*"]` |
| US-09 | 超管用户但无角色（构造测试数据）调用 `/users/me` | `is_superuser=true`、`roles=[]`、`permissions=[]` |
| US-10 | `GET /users/search` 分页与 `keyword` 搜索 | 返回 `PageResult` 结构不变，仅匹配用户名/邮箱关键字（沿用现有仓储行为） |
| US-11 | 分配不存在的角色 ID 给用户 | 业务错误（HTTP 200 + 现有业务码）；用户角色未改变 |
| US-12 | 给用户分配角色 `[roleA]` 后再分配 `[roleB]` | 用户仅关联 roleB；`roles`/`permissions` 表行数不变 |
| US-13 | 用户角色变更后立即调用 `/users/me` | 新权限集合立即生效（无缓存） |

### Task 2: 前端用户管理页权限与类型

**Files:**
- Modify: `app/src/services/types/auth.ts`（`CurrentUser`/`RoleBrief`，与前端权限计划一致）、`app/src/services/api/system.ts`、`app/src/pages/system/Users.tsx`
- Reference: `docs/ui/v9a_system_users.html`、`docs/design/plans/frontend-permission-plan.md`
- Test: `npm run lint`、`npm run build` + 手工验收

**Interfaces:**
- Consumes: `useAuth()`、`usePermission()`、`PermissionGate`、`apiSystemService.getUsers/getUser/createUser/deleteUser/assignUserRoles/getRoles/getCurrentUser`、`GET /users/me` 新结构。
- Produces: 用户管理页在无 `user:create`/`user:delete`/`user:assign` 时隐藏对应按钮；路由 `/system/users` 由 `RequirePermission permission="user:list"` 包裹；`getCurrentUser` 返回 `CurrentUser`。

- [ ] **Step 1: 更新类型与服务**
  `getCurrentUser()` 返回 `CurrentUser`；如需用户列表补充 `is_superuser` 展示，由详情接口决定，未返回时按 `false` 处理；不改接口适配层已有字段映射。
- [ ] **Step 2: 按钮权限接入**
  新建按钮/表单提交包 `PermissionGate permission="user:create"`；删除按钮/确认包 `user:delete`；分配角色按钮/保存包 `user:assign`；角色下拉加载在打开弹窗时触发（此时已具备 `user:list` 页面权限）；页面仅展示无写权限的只读列表。
- [ ] **Step 3: 错误处理**
  接口 403 时展示“无权限访问该资源”提示且不退登；401 由全局 `apiClient` 处理；分配成功/删除成功刷新列表并 toast。
- [ ] **Step 4: 验证**
  `cd app && npm run lint`、`npm run build` 通过；以 `admin`、`operator`、仅查看自定义角色三种账号手工验收。

---

## 四、验收标准

- [ ] 用户 8 个接口权限矩阵与 PRD 6.3.1 完全一致；`/users/me` 仅需登录。
- [ ] `GET /users/me` 返回字段完整且与 PRD 6.5 一致；`operator` 返回 19 条权限、`admin` 返回 `*` 且 `is_superuser=true`。
- [ ] `operator` 访问用户管理接口返回 403；`admin` 全部成功；用户列表/详情/角色接口无回归。
- [ ] 用户管理页面：无权限按钮隐藏，只读列表正常；`/system/users` 无 `user:list` 时 403 页。
- [ ] 现有用户业务（创建、删除、分配角色、搜索）响应结构与业务码不变。
- [ ] 相关测试用例 US-01~US-13 通过；`npm run lint` / `npm run build` 通过。

---

## 五、风险与依赖

| 风险/依赖 | 说明 | 应对 |
|---|---|---|
| 依赖 `rbac-plan.md` 的守卫与 `require_permission` | 权限接入与 401/403 格式由核心计划提供 | 按 `architecture-plan.md` Task 1 → Task 2 顺序实施 |
| 前端权限类型定义位置 | 与 `frontend-permission-plan.md` 可能重复定义 `CurrentUser` | 统一放在 `app/src/services/types/auth.ts`，`system.ts` 仅引用 |
| `/users/{user_id}/roles` 返回 `RoleRead` 嵌套权限 | 保持现有响应，不改造 | 前端按现有 `RoleRead` 类型消费 |
| 用户列表 `UserRead` 不含 `is_superuser` | 前端如需展示超管标识可能缺失 | 本轮不要求展示；如需要由实现者在 `UserRead` 增加可选字段并在计划勘误中记录 |
