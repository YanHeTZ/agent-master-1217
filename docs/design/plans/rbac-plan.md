# RBAC 授权核心实施计划（RBAC Plan）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 本仓库本轮**只产出设计文档，不编写代码**。

**Goal:** 建立统一的授权核心：以 `用户 → 角色 → 权限` 为基础、权限码 `模块:动作` 为判定单位，实现全局默认需登录、接口显式声明权限、超管/通配放行、统一 401/403 响应与路由覆盖检查，作为所有业务模块权限接入的唯一规范。

**Architecture:** 授权能力集中在 `src/core/auth.py`：公开白名单判定、全局登录守卫（FastAPI 应用级依赖）、当前用户加载、有效权限集合计算、匹配函数 `has_permission`、依赖工厂 `require_permission(code)`。各模块 `api.py` 只在路由上挂载对应权限依赖，不重复实现规则。异常由 `src/core/exceptions.py` 统一映射：未登录/认证失效 HTTP 401，无权限 HTTP 403，登录业务错误保持 HTTP 200。

**Tech Stack:** Python 3.13、FastAPI 依赖注入、SQLAlchemy 2.0 async（`lazy="selectin"` 关系预加载）、Pydantic v2、PyJWT（HS256）、pytest + pytest-asyncio。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（V2.0，2026-12-17）第 6.2、6.3、6.4、6.6、6.9 节及 3、5、7.3 节

**Related Plans:** `architecture-plan.md`、`auth-plan.md`、`user-plan.md`、`role-plan.md`、`permission-plan.md`、`frontend-permission-plan.md`、`seed-data-plan.md`、`testing-plan.md`、`database-design-plan.md`。

## Global Constraints

- 方案选型 A：全局默认要求登录（白名单集中放行）+ 端点显式 `Depends(require_permission("模块:动作"))`；不采用中央路径映射表/中间件拦截方案。
- 权限模型为 `用户 N:M 角色 N:M 权限`，复用现有 5 张表，不新增字段/表/迁移。
- 有效权限集合 = 当前用户所有角色的权限码并集（去重）；权限码格式 `模块:动作`，全部小写字母/数字/下划线，特殊码 `模块:*` 与 `*`。
- 判定规则固定五步（PRD 6.2.4）：① `is_superuser=True` 允许；② 集合含 `*` 允许；③ 精确等于 required 允许；④ required 为 `模块:动作` 且集合含 `模块:*` 允许；⑤ 其余拒绝。禁止前缀/子串匹配，大小写严格一致。
- 权限变更下一次请求立即生效：每次请求实时查库，无缓存；权限不写入 JWT。
- 公开接口白名单（PRD 6.4）：`GET /health`、`GET /api/v1/captcha`、`POST /api/v1/captcha`、`POST /api/v1/auth/login`、`/docs`、`/redoc`、`/openapi.json`；另兼容 `/docs/oauth2-redirect`。`OPTIONS` 预检由 CORS 处理；未注册路径返回 404，不得被守卫改成 401。
- 认证失败统一 HTTP 401：`{"code":401,"message":"<原因>","data":null}`；无权限统一 HTTP 403：`{"code":403,"message":"无权限访问该资源","data":null}`；不使用 FastAPI 默认 `{"detail": ...}` 格式。
- 除 `GET /api/v1/users/me` 外，所有非公开已注册路由必须声明权限码；新增路由漏配时路由覆盖测试必须失败。
- 不以接口放宽换取下拉数据：保持“一接口一权限码”，配套授予规则见 6.3 说明（`user:assign` 配套 `role:list`；`role:assign` 配套 `permission:list`）。

## Review Focus

1. 缺失 `Authorization` 头时，`OAuth2PasswordBearer` 默认自动 401 且响应体为 `{"detail":...}`；预期 HTTP 401 + `{code,message,data}`（用例 AG-01，Task 2）。
2. 应用级依赖是否覆盖直接挂在 `app` 上的 `/health` 与 FastAPI 内置文档路由，以及未匹配路径是否仍 404 而非 401（用例 AG-05~AG-08，Task 2）。
3. 用户多角色时权限取并集，且角色权限加载不触发异步懒加载异常；角色权限变更/用户换角色后同一 token 下一次请求立即生效（用例 MAT-10、MAT-12，Task 1）。
4. `require_permission` 返回的依赖函数元数据可被路由覆盖测试读取，新增路由未声明权限时必须被测试捕获而非静默放行（用例 RC-01，Task 3）。
5. 403 不改变用户登录态、不返回 401；401 与 403 的响应体格式在所有异常路径（含守卫拒绝、权限依赖拒绝、无效 token、禁用账号）一致（用例 AG-09~AG-12，Task 2）。

---

## 一、现状与目标

### 1.1 现状问题（PRD 1.2）

| 问题 | 现状 |
|---|---|
| 业务接口不要求登录 | 仅 `GET /users/me` 与知识库上传接口使用 `get_current_user`，其余模块接口可匿名访问 |
| 无权限码校验 | 无 `require_permission`；`User.is_superuser` 未被使用 |
| 权限编码未成体系 | `init_data.py` 仅 12 条旧编码（含 `agent:*` 等通配），缺 `provider:*`、`role:create`、`prompt:publish` 等大量动作码 |
| 认证失败返回不标准 | `BizException(code=401)` 经全局处理器返回 HTTP 200；前端 `apiClient` 只在 `res.status===401` 时清 token 跳登录，导致失效 token 不跳转 |
| 无前端权限概念 | `AuthGuard` 只判断本地 token；菜单/路由/按钮对所有登录用户可见 |
| 无权限接口/组件 | 无 `/users/me` 权限集合（现 `UserRead` 无 `is_superuser`/`roles`/`permissions`），无权限卡片组件与 403 页 |

### 1.2 目标

- 后端默认拒绝：白名单外全部需登录；业务接口按矩阵校验权限；401/403 规范。
- 前端按权限控制菜单/路由/按钮，统一处理 401/403。
- 权限编码清单与种子数据、测试覆盖齐全，可验证、可扩展。

---

## 二、权限模型与判定规则

### 2.1 概念模型（RBAC 局部类图）

```mermaid
classDiagram
    class User {
        +int id
        +string username
        +string email
        +bool is_active
        +bool is_superuser
    }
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
    User "1" --> "*" Role : user_roles (N:M)
    Role "*" --> "*" Permission : role_permissions (N:M)
```

物理模型（`users`、`roles`、`permissions`、`user_roles`、`role_permissions` 字段、唯一约束与级联）见 `database-design-plan.md` 第 4.1~4.5 节；本轮无结构变更。

### 2.2 有效权限集合与匹配

- **有效权限集合**：`union(role.permissions.code for role in user.roles)`，去重；超管的 `/users/me` 也返回其角色实际权限码（可为空数组），前端结合 `is_superuser` 判定。
- **判定函数** `has_permission(user, required_code)`：

| 顺序 | 条件 | 结果 |
|---|---|---|
| 1 | `user.is_superuser is True` | 允许 |
| 2 | 权限集合包含 `"*"` | 允许 |
| 3 | 权限集合包含与 `required_code` 完全相同的字符串 | 允许 |
| 4 | `required_code` 形如 `模块:动作` 且权限集合包含 `模块:*` | 允许 |
| 5 | 其他 | 拒绝 |

- 禁止：任意前缀/子串匹配（`agent:list` 不被 `agent:*:foo`、`agent`、`AGENT:LIST` 匹配）；不做大小写归一化。
- 认证阶段：`is_active == False` 或用户不存在 → 401，先于任何权限判断。

---

## 三、后端接口权限矩阵（PRD 6.3 汇总）

> 约定：模块名对应路由前缀；同资源读操作用 `模块:list`。各模块计划的“权限矩阵”小节与下表一致；本表作为路由覆盖测试的期望清单。

### 3.1 用户 `/api/v1/users`

| 方法 | 路径 | 权限码 |
|---|---|---|
| POST | `/users` | `user:create` |
| GET | `/users/search` | `user:list` |
| GET | `/users/me` | 仅登录（无权限码） |
| GET | `/users/{user_id}` | `user:list` |
| GET | `/users` | `user:list` |
| PUT | `/users/{user_id}/roles` | `user:assign` |
| GET | `/users/{user_id}/roles` | `user:list` |
| DELETE | `/users/{user_id}` | `user:delete` |

### 3.2 角色 `/api/v1/roles`

| 方法 | 路径 | 权限码 |
|---|---|---|
| GET | `/roles/search` | `role:list` |
| POST | `/roles` | `role:create` |
| GET | `/roles/{role_id}` | `role:list` |
| GET | `/roles/` | `role:list` |
| PUT | `/roles/{role_id}` | `role:update` |
| DELETE | `/roles/{role_id}` | `role:delete` |
| PUT | `/roles/{role_id}/permissions` | `role:assign` |

### 3.3 权限 `/api/v1/permissions`

| 方法 | 路径 | 权限码 |
|---|---|---|
| GET | `/permissions/search` | `permission:list` |
| GET | `/permissions/{permission_id}` | `permission:list` |
| GET | `/permissions/` | `permission:list` |
| POST | `/permissions` | `permission:create` |
| PUT | `/permissions/{permission_id}` | `permission:update` |
| DELETE | `/permissions/{permission_id}` | `permission:delete` |

> 配套授权：使用 `user:assign` 的角色应同时有 `role:list`（加载角色下拉）；使用 `role:assign` 的角色应同时有 `permission:list`（加载权限列表）。内置 `admin`（`*`）与 `operator`（无系统管理权限）不受影响；自定义角色由管理员配套授予。

### 3.4 模型供应商 `/api/v1/providers`

| 方法 | 路径 | 权限码 |
|---|---|---|
| POST | `/providers` | `provider:create` |
| GET | `/providers` | `provider:list` |
| GET | `/providers/{provider_id}` | `provider:list` |
| PUT | `/providers/{provider_id}` | `provider:update` |
| DELETE | `/providers/{provider_id}` | `provider:delete` |
| POST | `/providers/{provider_id}/test` | `provider:test` |

### 3.5 模型 `/api/v1/models`

| 方法 | 路径 | 权限码 |
|---|---|---|
| POST | `/models` | `model:create` |
| GET | `/models` | `model:list` |
| GET | `/models/{model_id}` | `model:list` |
| PUT | `/models/{model_id}` | `model:update` |
| DELETE | `/models/{model_id}` | `model:delete` |

### 3.6 Prompt `/api/v1/prompts`

| 方法 | 路径 | 权限码 |
|---|---|---|
| POST | `/prompts` | `prompt:create` |
| GET | `/prompts` | `prompt:list` |
| GET | `/prompts/{prompt_id}` | `prompt:list` |
| PUT | `/prompts/{prompt_id}` | `prompt:update` |
| DELETE | `/prompts/{prompt_id}` | `prompt:delete` |
| POST | `/prompts/{prompt_id}/publish` | `prompt:publish` |
| GET | `/prompts/{prompt_id}/versions` | `prompt:list` |
| POST | `/prompts/{prompt_id}/rollback` | `prompt:publish` |

### 3.7 知识库 `/api/v1/knowledge-bases`

| 方法 | 路径 | 权限码 |
|---|---|---|
| POST | `/knowledge-bases` | `knowledge:create` |
| GET | `/knowledge-bases` | `knowledge:list` |
| GET | `/knowledge-bases/{kb_id}` | `knowledge:list` |
| PUT | `/knowledge-bases/{kb_id}` | `knowledge:update` |
| PUT | `/knowledge-bases/{kb_id}/config` | `knowledge:update` |
| DELETE | `/knowledge-bases/{kb_id}` | `knowledge:delete` |
| POST | `/knowledge-bases/{kb_id}/documents` | `knowledge:upload` |
| GET | `/knowledge-bases/{kb_id}/documents` | `knowledge:list` |
| DELETE | `/knowledge-bases/{kb_id}/documents/{doc_id}` | `knowledge:delete` |
| POST | `/knowledge-bases/{kb_id}/documents/{doc_id}/retry` | `knowledge:update` |
| GET | `/knowledge-bases/{kb_id}/documents/{doc_id}/segments` | `knowledge:list` |
| GET | `/knowledge-bases/{kb_id}/segments` | `knowledge:list` |
| PUT | `/knowledge-bases/{kb_id}/segments/{seg_id}` | `knowledge:update` |
| DELETE | `/knowledge-bases/{kb_id}/segments/{seg_id}` | `knowledge:delete` |
| POST | `/knowledge-bases/{kb_id}/retrieval-test` | `knowledge:test` |

### 3.8 工具 `/api/v1/tools`

| 方法 | 路径 | 权限码 |
|---|---|---|
| POST | `/tools` | `tool:create` |
| GET | `/tools` | `tool:list` |
| GET | `/tools/{tool_id}` | `tool:list` |
| PUT | `/tools/{tool_id}` | `tool:update` |
| DELETE | `/tools/{tool_id}` | `tool:delete` |
| POST | `/tools/{tool_id}/enable` | `tool:update` |
| POST | `/tools/{tool_id}/disable` | `tool:update` |
| POST | `/tools/{tool_id}/test` | `tool:test` |

### 3.9 Agent `/api/v1/agents`

| 方法 | 路径 | 权限码 |
|---|---|---|
| POST | `/agents` | `agent:create` |
| GET | `/agents` | `agent:list` |
| GET | `/agents/{agent_id}` | `agent:list` |
| PUT | `/agents/{agent_id}` | `agent:update` |
| DELETE | `/agents/{agent_id}` | `agent:delete` |
| POST | `/agents/{agent_id}/start` | `agent:control` |
| POST | `/agents/{agent_id}/stop` | `agent:control` |
| POST | `/agents/{agent_id}/publish` | `agent:publish` |
| GET | `/agents/{agent_id}/versions` | `agent:list` |
| POST | `/agents/{agent_id}/rollback` | `agent:publish` |

### 3.10 认证与验证码（公开）

| 方法 | 路径 | 权限要求 |
|---|---|---|
| GET | `/api/v1/captcha` | 公开 |
| POST | `/api/v1/captcha` | 公开 |
| POST | `/api/v1/auth/login` | 公开 |

### 3.11 非业务路由

| 方法 | 路径 | 权限要求 |
|---|---|---|
| GET | `/health` | 公开 |
| GET | `/docs`、`/docs/oauth2-redirect`、`/redoc`、`/openapi.json` | 公开 |
| OPTIONS | 任意已注册路径 | 由 CORS 处理，不要求登录 |

---

## 四、后端实现设计

### 4.1 文件与职责

| 文件 | 职责 |
|---|---|
| `src/core/auth.py`（新建） | `is_public_path(method, path) -> bool`；`authenticate_request(request, credentials, db) -> User | None`（全局守卫）；`get_current_user(request) -> User`；`collect_permission_codes(user) -> set[str]`；`has_permission(user, required_code) -> bool`；`require_permission(code) -> Callable`（返回依赖函数并设置 `__permission_code__` 标记） |
| `src/core/exceptions.py`（修改） | 新增 `UnauthorizedException`（401）与 `ForbiddenException`（403），注册对应处理器返回 HTTP 401/403 + `{code,message,data}`；保留 `BizException` → HTTP 200 |
| `src/core/deps.py`（修改） | `get_current_user` 委托 `core/auth.py` 同名函数（保持既有 `from src.core.deps import get_current_user` 可用）；`PageParams` 不变 |
| `src/main.py`（修改） | 创建 FastAPI 时挂应用级依赖 `authenticate_request`；保持 CORS、`LoggingMiddleware`、异常处理器、路由注册顺序 |
| 各模块 `api.py`（修改） | 在路由装饰器 `dependencies=[Depends(require_permission("..."))]` 挂权限；`/users/me` 仅依赖 `get_current_user`；`knowledge` 上传接口保留当前用户注入 |

### 4.2 全局守卫与依赖协作

1. 应用级依赖 `authenticate_request` 对每个已注册路由执行：命中公开白名单直接返回（不查库不解析 token）；否则取 Bearer 凭据（缺失/格式错误 → 401）→ `verify_jwt`（非法/过期 → 401）→ `int(payload["sub"])` → `db.get(User, user_id)`（不存在 → 401；`is_active` 为假 → 401）→ 写入 `request.state.current_user`。
2. `get_current_user` 优先取 `request.state.current_user`；若未经过守卫（单测直接调用）则回退解析 token 并查库。
3. `require_permission(code)` 返回的依赖函数：取当前用户 → 调 `has_permission(user, code)` → 拒绝抛 `ForbiddenException`。
4. 同一请求共享 `get_db` 会话（FastAPI 依赖缓存），守卫加载的 `User` 已通过 `lazy="selectin"` 加载 `roles` 及 `role.permissions`；若发现未预加载则在查询时显式 `selectinload`，禁止在异步环境触发懒加载。
5. 认证错误消息沿用现有文案：“未登录或 token 已过期”“用户不存在”“账号已被禁用”；403 默认“无权限访问该资源”。

### 4.3 路由覆盖测试支撑

- `require_permission(code)` 返回的依赖函数对象带有可读标记 `__permission_code__ = code`；测试遍历 `app.routes`（含 API 路由与挂载路由），收集每个路由的依赖树。
- 路由覆盖测试断言：
  1. 白名单路由（方法+路径）在期望集合中，且未误把业务路由放入白名单；
  2. 白名单外每个路由均被应用级依赖覆盖（无 token 401）；无需逐路由显式 `get_current_user`；
  3. 除 `GET /api/v1/users/me` 外，每个非公开、非文档路由必须能读到唯一的权限码标记，且与该路由在 3.1~3.9 期望矩阵中的权限码一致；
  4. 期望矩阵须覆盖 PRD 6.3 全部 73 个接口（数量核对：用户 8 + 角色 7 + 权限 6 + 供应商 6 + 模型 5 + Prompt 8 + 知识库 15 + 工具 8 + Agent 10 = 73；其中 `/users/me` 无权限码，实际带权限码接口 72；以测试清单显式列出，变更接口时同步更新）。
  5. 新增未声明权限的测试路由/真实路由 → 测试失败并输出方法+路径。

> 数量说明：上表以 PRD 6.3 原始矩阵为准逐条核对，如实现阶段发现实际路由数量与矩阵不一致（例如缺失或多余接口），以代码实际路由为基准补充权限码并更新本计划与 PRD，不允许出现漏保护接口。

### 4.4 与现有模块接口的兼容要求

- 不修改任何业务接口请求/响应 Schema（除 `GET /users/me` 按 PRD 6.5 扩展、以及 401/403 新响应外）。
- `knowledge` 上传接口现有 `user: User = Depends(get_current_user)` 保留，可与 `require_permission("knowledge:upload")` 并存注入。
- 权限依赖放在路由装饰器上，不改变既有路径、方法、summary 与 `response_model`；可选在 `description` 标注权限码（不影响文档）。
- `auth`/`captcha` 接口不挂权限依赖；登录接口的业务错误码 10001~10004 与 HTTP 200 保持不变（见 `auth-plan.md`）。

---

## 五、任务分解

### Task 1: 权限匹配与权限集合计算

**Files:**
- Create: `src/core/auth.py`（匹配与集合部分）
- Test: `test/test_permission.py`

**Interfaces:**
- Consumes: `src/modules/user/model.py::User`（`roles`、`role.permissions` 已 selectin 预加载）、`src/modules/role/model.py::Role`、`src/modules/permission/model.py::Permission`。
- Produces:
  - `collect_permission_codes(user: User) -> set[str]`
  - `has_permission(user: User, required_code: str) -> bool`
  - 权限集合快照仅由 `user.roles` → `role.permissions` 计算，不查额外缓存。

- [ ] **Step 1: 实现 `collect_permission_codes(user)`**
  遍历 `user.roles` 中每个角色的 `permissions` 的 `code` 去重返回 `set[str]`；不访问未加载关系（若 `roles` 为空返回空集合）。
- [ ] **Step 2: 实现 `has_permission(user, required_code)`**
  严格按 PRD 6.2.4 五步；`模块:*` 匹配仅在 `required_code` 包含冒号且分为两段时判断；不做 `startswith`/`in`/大小写转换。
- [ ] **Step 3: 编写匹配规则测试并运行**
  运行 `pytest test/test_permission.py -v`；用例 MAT-01~MAT-12（见 `testing-plan.md`）全部通过：超管、`*`、精确、模块通配、大小写、前缀/子串拒绝、多角色并集、空集合、权限变更实时。

### Task 2: 全局登录守卫与统一 401/403 异常

**Files:**
- Modify: `src/core/exceptions.py`、`src/core/deps.py`、`src/main.py`
- Create/Modify: `src/core/auth.py`（白名单、守卫、`get_current_user`、`require_permission`）
- Test: `test/test_auth_guard.py`

**Interfaces:**
- Consumes: Task 1 的 `has_permission`；`src/utils/jwt_utils.py::verify_jwt`；`src/infra/database.py::get_db`；`src/modules/user/model.py::User`。
- Produces:
  - `UnauthorizedException(message: str)`（HTTP 401 映射）
  - `ForbiddenException(message: str = "无权限访问该资源")`（HTTP 403 映射）
  - `is_public_path(method: str, path: str) -> bool`
  - `authenticate_request(request: Request, credentials: HTTPAuthorizationCredentials | None, db: AsyncSession) -> User | None`
  - `get_current_user(request: Request) -> User`
  - `require_permission(code: str) -> Callable`（依赖函数带 `__permission_code__` 标记）
  - 公共错误响应：`{"code":401,"message":...,"data":null}` / `{"code":403,"message":"无权限访问该资源","data":null}`

- [ ] **Step 1: 定义异常与处理器**
  `UnauthorizedException` 处理器返回 `status_code=401`；`ForbiddenException` 处理器返回 `status_code=403`；响应体均为 `{code, message, data: null}`；`BizException` 处理器保持 `status_code=200` 不变；全局 `Exception` 处理器保持 500 格式。
- [ ] **Step 2: 实现公开白名单与守卫**
  `is_public_path` 按方法+精确路径匹配 6.4 白名单，文档路径允许 `/docs` 前缀（`/docs/oauth2-redirect`）；Bearer 提取使用 `auto_error=False` 的凭据依赖；缺 token/格式错/解析失败返回“未登录或 token 已过期”，用户不存在返回“用户不存在”，禁用返回“账号已被禁用”；通过后写 `request.state.current_user`。
- [ ] **Step 3: 实现 `get_current_user` 与 `require_permission`**
  `get_current_user` 读取 `request.state.current_user`（无则回退解析）；`require_permission(code)` 返回依赖函数并挂 `__permission_code__`，无权限抛 `ForbiddenException`；`src/core/deps.py` 的 `get_current_user` 委托新实现。
- [ ] **Step 4: 挂载到应用**
  `src/main.py` 在 `create_app()` 中为 FastAPI 实例配置应用级依赖 `authenticate_request`；确认 CORS（含 OPTIONS 预检）、日志中间件、文档路由、`/health` 行为符合 2.3 管线。
- [ ] **Step 5: 编写并运行守卫/错误格式测试**
  运行 `pytest test/test_auth_guard.py -v`；用例 AG-01~AG-12 全部通过（见 `testing-plan.md`）：缺失头 401 统一格式、非法/过期 token、禁用用户、不存在用户、白名单匿名访问、文档访问、OPTIONS、404、403 格式与登录态保持、401 与 403 边界。

### Task 3: 路由覆盖检查与全线回归

**Files:**
- Test: `test/test_route_coverage.py`
- Modify: `src/modules/*/api.py`（仅用于补齐测试发现的漏配；具体权限声明在模块计划任务中执行）

**Interfaces:**
- Consumes: Task 1/2 的 `require_permission` 标记、`app` 实例与路由元数据；3.1~3.9 期望矩阵。
- Produces: 自动化路由覆盖测试报告；任何白名单外未登录保护或未声明权限的路由使测试失败。

- [ ] **Step 1: 实现路由遍历**
  从 `create_app()` 获取全部路由，规范化路径（含前缀、去尾斜杠差异），读取每个路由的方法、路径与依赖树中的 `__permission_code__`。
- [ ] **Step 2: 期望矩阵断言**
  白名单外每个路由：无 token 访问必须 401（应用级守卫生效）；除 `/api/v1/users/me` 外每个路由必须且只能声明一个权限码；声明值与 3.1~3.9 期望矩阵一致；矩阵中无多余/缺失路由；文档与 `/health` 匿名可访问。
- [ ] **Step 3: 反向验证**
  在测试中构造一个未挂权限依赖的临时路由，断言覆盖检查报告该路由为违规（防止检查逻辑空转）。
- [ ] **Step 4: 运行**
  运行 `pytest test/test_route_coverage.py -v`，全部通过；随后运行全量 `pytest` 确认现有测试不回归。

### Task 4: 文档一致性维护

**Files:**
- Reference: `docs/prd/PROJECT_SPEC_V2.md`、`docs/design/plans/rbac-plan.md`、各模块计划、`testing-plan.md`

**Interfaces:**
- Consumes: Task 1~3 实现结果。
- Produces: 权限矩阵、权限码清单、路由数量核对结果的一致记录。

- [ ] **Step 1: 核对权限码清单**
  对照 PRD 6.8.1 的 46 条权限码，确认 3.1~3.9 用到的权限码全部包含其中（无新增未定义权限码）；`user:update` 作为预留权限码保留。
- [ ] **Step 2: 核对接口数量与路径**
  与 `src/modules/*/api.py` 实际路由逐条核对方法、路径拼写（如 `/roles/` 尾斜杠）、权限码，发现差异记录到 PRD 变更或本计划勘误。
- [ ] **Step 3: 同步模块计划**
  各模块计划的任务与验收引用本计划矩阵；不重复定义匹配规则。

---

## 六、验收标准（PRD 9.1 对应）

- [ ] 公开接口无需 token 可访问；`/health` 返回 `{"status":"ok"}`。
- [ ] 除公开接口与 `/api/v1/users/me` 外，所有现有接口无 token 访问返回 HTTP 401 + `{code:401, message, data:null}`。
- [ ] `admin`（`*` 权限 + `is_superuser=True`）访问全部接口成功；`operator` 访问有权限接口成功、无权限接口返回 HTTP 403 + `{code:403,...}`。
- [ ] 权限匹配覆盖精确/模块通配/`*`/超管/拒绝/大小写；多角色权限取并集。
- [ ] token 过期/非法/用户禁用 → 401；禁用用户持未过期 token 也不可访问。
- [ ] 权限变更（角色增删权限或用户换角色）后下一次请求立即生效。
- [ ] 路由覆盖测试通过，能捕获未声明权限的新增路由。
- [ ] 现有后端测试通过；新增权限单元测试/接口测试通过。

---

## 七、风险与依赖

| 风险/依赖 | 说明 | 应对 |
|---|---|---|
| FastAPI 应用级依赖覆盖范围 | 需验证对 `/health`（直接挂 app）与文档路由生效；不同 FastAPI 版本行为可能差异 | 路由覆盖测试对全部路由逐一断言；不生效时公开路由显式声明或统一挂载到子路由 |
| `OAuth2PasswordBearer` 自动 401 格式 | 若不关闭 `auto_error` 会返回 `{"detail":...}` | 使用可选凭据并在守卫内抛统一异常 |
| 关系懒加载 | 异步会话中访问未加载关系抛 `MissingGreenlet` | 依赖 `lazy="selectin"` 并在权限测试覆盖；必要时显式 `selectinload` |
| 路由路径尾斜杠 | FastAPI `redirect_slashes` 可能导致 307/路径归一化差异 | 覆盖测试按实际路由表规范化；白名单按精确路径+方法匹配 |
| 权限码演进 | 新接口/新权限码需同步种子与矩阵 | 路由测试 + 种子测试双向核对：矩阵权限码 ⊆ 种子权限码 |
| 与现有测试兼容 | `test_jwt.py` 等现有测试不受影响 | 运行全量 `pytest` 回归 |
