# RBAC 授权模块开发报告

| 项目 | 内容 |
|---|---|
| 文档名称 | 辰光 Agent 平台后端 RBAC 授权模块开发报告 |
| 文档版本 | v1.1 |
| 编写日期 | 2026-12-21 |
| 修订说明 | v1.1：同步 506/496 用例基数与新增回归用例；修正权限删除的服务层显式清理描述；404/405 文案更新为已中文化；新增第 8.3 节范围外 TODO 清单 |
| 编写角色 | `rbac-document-agent`（doc-coauthoring 流程） |
| 模块范围 | 后端 `src/`：全局登录守卫、权限判定、接口权限接入、`/users/me` 权限上下文、RBAC 种子同步与升级 |
| 事实来源 | PRD `docs/prd/PROJECT_SPEC_V3.md`；设计计划 `docs/design/plans/`；数据库设计 `docs/design/db/`；当前实现代码；测试文件；`docs/implements/rbac/rbac-unit-test-report.md` |
| 对应分支状态 | `master`；本报告记录 2026-12-21 阶段（RBAC 授权功能与单元测试已有提交 `0f03af6`）；2026-12-22 的 `src/modules/rbac` 增量见顶部增补说明 |

> 说明：本报告只描述仓库中**已存在**的实现与测试结果。报告中的 73 个受保护接口、权限码、文件路径均与 `src/modules/*/api.py`、`test/test_route_coverage.py` 的期望矩阵逐条核对；测试数字与 `rbac-unit-test-report.md` 保持一致，并额外复核了 `pytest --collect-only -q` 的收集数为 506。
>
> **2026-12-22 增补**：新增 `src/modules/rbac` 授权子模块（五件套）与 5 个接口，受保护业务接口由 73 增至 78，全量用例由 506 增至 530；新增子模块的开发手册见 `docs/implements/rbac/rbac-authorization-module-guide.md`，增量测试见 `docs/test/backend/rbac-authorization-test-report.md`。同时提交 3 个此前工作区已存在的本地开发使能修复（`src/core/base_model.py`、`src/core/config.py`、`src/infra/redis_cache.py`），用于保证干净检出可复现 530 passed；详见测试报告 2.1。本文档其余内容保留为 2026-12-21 的阶段性记录。

---

## 1. 概述与范围

### 1.1 模块目标

RBAC 模块本轮的目标不是重做用户/角色/权限的 CRUD，而是在既有 CRUD 之上补齐**授权**能力：

- 登录成功的用户，访问每一个业务接口时，由后端判断其是否拥有该操作所需的权限；
- 未登录、token 非法/过期、用户不存在或被禁用，统一返回 HTTP 401；
- 已登录但无权限，统一返回 HTTP 403；
- 权限以「用户 → 角色 → 权限」的多对多关系实时计算，权限变更在下一次请求立即生效；
- 公开接口（验证码、登录、健康检查、API 文档）保持匿名可访问；
- 新增受保护路由若漏挂权限，必须被自动化路由覆盖测试拦截。

PRD 层面，本版对齐 `docs/prd/PROJECT_SPEC_V3.md`（V3.0 全量整合版，2026-12-18）；设计计划文档多数以 V2 为 Spec，差异见第 8 章。

### 1.2 本轮实现范围

| 范围 | 内容 |
|---|---|
| 授权核心 | `src/core/auth.py`：公开白名单、全局登录守卫、当前用户解析、有效权限集合、五步权限判定、`require_permission` 依赖工厂 |
| 异常契约 | `src/core/exceptions.py`：`UnauthorizedException`(401)、`ForbiddenException`(403)、统一 400/404/405/422/500 响应格式，已知状态码使用中文文案 |
| 应用装配 | `src/main.py`：应用级依赖 `Depends(authenticate_request)`；`src/core/deps.py` 保持 `get_current_user` 既有导入路径 |
| 接口接入 | 9 个业务模块 `api.py` 共 73 个受保护接口（72 个带权限码 + `/users/me` 仅登录） |
| 当前用户上下文 | `GET /api/v1/users/me` 返回 `CurrentUserRead`（含 `is_superuser`、`roles`、`permissions`） |
| 种子与升级 | `init_data.py` 46 条权限、内置角色绑定覆盖、admin/operator 账号保障、孤儿数据清理；`bootstrap_db.py` 已有库升级后幂等同步 |
| 数据一致性 | SQLite 连接启用 `PRAGMA foreign_keys=ON`；服务层保留显式关联清理 |
| 测试 | 73 接口逐接口 401/403/成功矩阵；MAT/AG/AU/RC/SD 用例族；既有失败用例修复 |

### 1.3 不在本轮范围

- 前端菜单/路由/按钮权限控制（`frontend-permission-plan.md` 描述的能力未在本轮实现与验证）；
- 数据级权限（行级/字段级）、组织/租户隔离；
- 刷新 token、SSO、OAuth2 授权码、多端互踢；
- 用户自助注册、修改密码、找回密码；
- 权限缓存：当前设计为每次请求实时查库，无 Redis 权限缓存；
- 新增表结构或迁移：RBAC 复用既有 5 张表（`users`、`roles`、`permissions`、`user_roles`、`role_permissions`），本轮无 schema 变更。

### 1.4 术语与用例族

| 术语/用例族 | 含义 |
|---|---|
| MAT | 权限匹配规则单元测试（`test/test_permission.py`，MAT-01~MAT-12 及补充用例） |
| AG | 全局守卫与错误格式测试（`test/test_auth_guard.py`，AG-01~AG-12） |
| AU | 登录/验证码/JWT payload 测试（`test/test_auth_guard.py`，AU-01~AU-13） |
| RC | 路由覆盖测试（`test/test_route_coverage.py`，RC-01~RC-08） |
| SD | 种子与升级测试（`test/test_seed_rbac.py`，SD-01~SD-12） |
| US/RL/PM/PV/MD/PR/KN/TL/AB | 用户/角色/权限/供应商/模型/Prompt/知识库/工具/Agent 的接口权限矩阵用例族 |

---

## 2. 架构与分层

### 2.1 授权相关代码结构

| 文件 | 职责 | 关键符号 |
|---|---|---|
| `src/core/auth.py` | 授权核心 | `PUBLIC_PATHS`、`is_public_path`、`authenticate_request`、`get_current_user`、`collect_permission_codes`、`has_permission`、`require_permission` |
| `src/core/exceptions.py` | 异常类型与处理器 | `BizException`、`UnauthorizedException`、`ForbiddenException`、`register_exception_handlers`、`ERR_ROLE_*` |
| `src/core/deps.py` | 依赖注入兼容层 | `PageParams`；`get_current_user` 从 `core/auth.py` 重新导出 |
| `src/main.py` | 应用工厂 | `create_app()` 中 `dependencies=[Depends(authenticate_request)]`；CORS；路由注册；`/health` |
| `src/infra/database.py` | 数据库会话与 SQLite 外键 | `engine`、`AsyncSessionLocal`、`get_db`、连接事件执行 `PRAGMA foreign_keys=ON` |
| `src/utils/jwt_utils.py` | JWT 签发/校验 | `encode_jwt`（HS256、30 分钟）、`verify_jwt` |
| `src/modules/*/api.py` | 接口权限声明 | 路由装饰器 `dependencies=[Depends(require_permission("模块:动作"))]` |
| `init_data.py` | RBAC 种子与升级 | `PERMISSION_DEFS`、`OPERATOR_PERMISSION_CODES`、`sync_rbac`、`cleanup_orphans`、`main` |
| `bootstrap_db.py` | 数据库引导 | `build_fresh`、`rebuild_from_backup`、`main`（已有库升级后执行 `init_data.py`） |

### 2.2 分层职责（api / service / repository / schema / model）

| 层 | 职责 | RBAC 相关实现要点 |
|---|---|---|
| model | SQLAlchemy 2.0 ORM 映射 | `User.roles`、`Role.permissions` 均 `lazy="selectin"`；`user_roles`、`role_permissions` 为复合主键关联表，外键声明 `ondelete="CASCADE"` |
| schema | Pydantic v2 请求/响应模型 | `CurrentUserRead`、`RoleBrief`；`UserRead`/`UserWithRolesRead` 保持兼容；权限 `PermissionUpdate` 不含 `code` |
| repository | 数据访问与分页 | `BaseRepository` CRUD + `get_page`/`search_page`；`get_by_ids` 批量查询角色/权限 |
| service | 业务规则与 ORM → Schema 转换 | 角色业务码 31001/31002/31003；用户 `assign_roles` 显式 `selectinload`；删除时显式清理关联/子记录 |
| api | 路由与权限声明 | 权限依赖一律挂在路由装饰器；`/users/me` 仅依赖 `get_current_user`；权限声明可被测试读取 |

授权规则**只集中在 `src/core/auth.py`**，各模块 `api.py` 不重复实现判定逻辑；这是 `rbac-plan.md` 选型 A（全局默认需登录 + 端点显式声明）的落地方式。

### 2.3 单次请求处理链路

```
客户端请求
  → CORSMiddleware / LoggingMiddleware
  → 路由匹配（未匹配：404，由统一处理器输出 {code,message,data}）
  → 应用级依赖 authenticate_request(request, credentials, db)
       ├─ is_public_path(method, path) 命中 → 直接放行（不解析 token、不查库）
       └─ 否则：提取 Bearer → verify_jwt → int(sub) → 预加载用户及角色权限
                失败抛 UnauthorizedException（HTTP 401）
                成功写 request.state.current_user
  → 路由级依赖 require_permission(code)
       └─ get_current_user 复用 request.state.current_user
           has_permission 五步判定
           失败抛 ForbiddenException（HTTP 403）
  → api 处理函数 → service → repository → AsyncSession
  → get_db 在请求成功后 commit，异常回滚
```

关键点：

1. **白名单先于 token 解析**：携带过期或非法 `Authorization` 头访问验证码/登录接口不会被拦截。
2. **401 优先于 403**：守卫（应用级依赖）先执行，无 token 的请求不会走到权限依赖。
3. **同一请求共享 `get_db` 会话**（FastAPI 依赖缓存）：守卫加载的用户对象可被 `get_current_user` 复用。
4. **禁止异步懒加载**：守卫查询显式 `selectinload(User.roles).selectinload(Role.permissions)`；`collect_permission_codes` 还会跳过未加载关系。

### 2.4 授权模型与判定规则

#### 2.4.1 数据模型

```
User --< user_roles >-- Role --< role_permissions >-- Permission
```

- `users`：`id`、`username`（唯一）、`email`（唯一）、`hashed_password`、`is_active`、`is_superuser`、`last_login`、`created_at`、`updated_at`；
- `roles`：`id`、`code`（唯一）、`name`、`description`；
- `permissions`：`id`、`code`（唯一）、`name`、`description`；
- `user_roles`：复合主键 `(user_id, role_id)`；
- `role_permissions`：复合主键 `(role_id, permission_id)`。

删除行为（数据库设计报告 3.3/7.3）：关联表外键 `ON DELETE CASCADE`；删除供应商级联删除模型，删除模型将 `agents.model_id` 置空。SQLite 默认不强制外键，本轮已在连接事件中启用 `PRAGMA foreign_keys=ON`（见 2.5）。

#### 2.4.2 有效权限集合

`collect_permission_codes(user)` 汇总用户所有角色的权限 `code` 并集（`set[str]`，自动去重）：

- 用户为 `None` → 空集合；
- `roles` 关系未加载 → 空集合（避免 `MissingGreenlet`）；
- 某个角色的 `permissions` 未加载 → 跳过该角色；
- 只读取字符串类型的 `code`。

`GET /users/me` 返回 `sorted(collect_permission_codes(current_user))`，保证输出稳定。超管也返回其角色的实际权限码（可能为空数组），由前端结合 `is_superuser` 判定。

#### 2.4.3 `has_permission` 五步判定

`has_permission(user, required_code)` 严格按固定顺序执行，命中即返回，全部不命中则拒绝：

| 顺序 | 条件 | 结果 |
|---|---|---|
| 1 | `user.is_superuser is True` | 允许 |
| 2 | 权限集合包含 `"*"` | 允许 |
| 3 | 权限集合包含与 `required_code` 完全相同的字符串 | 允许 |
| 4 | `required_code` 恰好是一个冒号分隔的两段非空 `模块:动作`，且集合包含 `模块:*` | 允许 |
| 5 | 其他 | 拒绝 |

明确禁止：

- 不做前缀/子串匹配：`agent:list` 不会被 `agent`、`agent:*:foo` 匹配；
- 不做大小写归一化：`AGENT:LIST` 不匹配 `agent:list`；
- `模块:*` 匹配同一模块的任意两段式动作（例如持有 `agent:*` 时，`required=agent:list`、`agent:create` 均允许），但 `required=agent`（无动作段）不会被 `agent:*` 匹配；
- `user=None` 直接拒绝。

#### 2.4.4 权限依赖工厂

```python
def require_permission(code: str) -> Callable[..., Any]:
    async def permission_checker(current_user: User = Depends(get_current_user)) -> None:
        if not has_permission(current_user, code):
            raise ForbiddenException()
    permission_checker.__permission_code__ = code
    return permission_checker
```

- `__permission_code__` 是路由覆盖测试读取权限声明的唯一标记；
- 当前所有业务接口均在路由装饰器使用 `dependencies=[Depends(require_permission("..."))]`；
- 403 默认消息为 `无权限访问该资源`，不改变用户登录态。

#### 2.4.5 认证与错误契约

| 场景 | HTTP | 响应体 |
|---|---|---|
| 公开白名单（方法 + 精确路径） | 正常业务响应 | 不解析 token |
| `OPTIONS` 预检 | 由 CORS 处理 | 不要求登录 |
| 缺失/非 Bearer/非法/过期 token | 401 | `{"code":401,"message":"未登录或 token 已过期","data":null}` |
| token 的 `sub` 对应用户不存在 | 401 | `{"code":401,"message":"用户不存在","data":null}` |
| 用户 `is_active == False` | 401 | `{"code":401,"message":"账号已被禁用","data":null}` |
| 已登录但权限不足 | 403 | `{"code":403,"message":"无权限访问该资源","data":null}` |
| 业务异常 `BizException` | 200 | `{"code":<业务码>,"message":...,"data":null}` |
| 未匹配路径 404 / 方法不允许 405 / 参数校验 422 | 原状态码 | `{code:<状态码>,message,data}`；404 → `资源不存在`，405 → `方法不允许`，422 → `请求参数校验失败`；未知状态码回退 `detail` |
| 未捕获异常 | 500 | `{"code":500,"message":"服务器内部错误","data":null}` |

补充事实：

- `HTTPException` 处理器会保留原状态码；已知状态码（400/404/405/422/500）由 `_HTTP_STATUS_MESSAGES` 固定为中文文案（404 → `资源不存在`、405 → `方法不允许`），不会被 Starlette 的英文 `detail` 覆盖；仅未知状态码回退到非空字符串 `detail`，仍无可用文案时使用 `请求处理失败`。因此 405 的 `message` 已是中文 `方法不允许`。
- `RequestValidationError` 的 `data` 为可 JSON 序列化的错误明细列表。
- 登录接口自身的业务错误（10001~10004）仍为 HTTP 200，不受 401 改造影响。

#### 2.4.6 公开白名单

`PUBLIC_PATHS` 使用 `frozenset[tuple[method, path]]`，精确匹配，不支持前缀放行：

| 方法 | 路径 |
|---|---|
| GET | `/health` |
| GET | `/api/v1/captcha` |
| POST | `/api/v1/captcha` |
| POST | `/api/v1/auth/login` |
| GET | `/docs` |
| GET | `/docs/oauth2-redirect` |
| GET | `/redoc` |
| GET | `/openapi.json` |

另有规则：`OPTIONS` 一律视为公开（预检交给 CORS）。未注册路径不属于白名单，但也不会被守卫改成 401，而是返回 404。

### 2.5 数据一致性实现

| 实现点 | 位置 | 行为 |
|---|---|---|
| SQLite 外键 | `src/infra/database.py` | 仅当 `DATABASE_URL` 以 `sqlite` 开头时，为每条连接执行 `PRAGMA foreign_keys=ON`，使 `ON DELETE CASCADE/SET NULL` 与 MySQL 对齐；MySQL 本身强制外键，不附加该事件 |
| 用户删除 | `src/modules/user/service.py` | 同一事务内先删 `user_roles`，再删用户，覆盖外键未启用或 ORM 核心 DELETE 不触发级联的场景 |
| 角色删除 | `src/modules/role/service.py` | 显式删除 `role_permissions`、`user_roles`，再删角色 |
| 权限删除 | `src/modules/permission/service.py` | 同一事务内先执行 `delete(role_permissions).where(permission_id == ...)` 显式清理绑定，再删除权限行；数据库外键级联仅作为兜底。`test_pm09_default_sqlite_delete_bound_permission_clears_bindings_and_revokes_access` 在 FK-off 下验证显式清理与权限即时失效，`test_pm09_fk_on_delete_permission_clears_role_bindings` 覆盖 FK-on 路径 |
| Prompt 删除 | `src/modules/prompt/model.py` + `service.py` | 模型声明 `cascade="all, delete-orphan"`；服务层再显式删除 `prompt_versions`，避免核心 DELETE 绕过 ORM cascade 或 SQLite 未开外键时产生孤儿版本 |
| 孤儿清理 | `init_data.cleanup_orphans` | 幂等清理 8 类孤儿：`role_permissions`、`user_roles`、`prompt_versions`、`agent_versions`、`documents`、`segments`、`models`、`agents.model_id` |

---

## 3. 接口清单与权限矩阵

### 3.1 数量核对

| 项目 | 数量 | 说明 |
|---|---:|---|
| 受保护业务接口 | **73** | 均位于 `/api/v1` 下 |
| 带权限码接口 | **72** | 每个路由依赖树中有且仅有一个 `__permission_code__` |
| 仅登录接口 | **1** | `GET /api/v1/users/me` |
| 公开接口（方法 + 路径） | **8** | 业务接口 3 个（验证码 GET/POST、登录 POST）+ 健康检查 1 个（`/health`）+ 文档路径 4 个（`/docs`、`/docs/oauth2-redirect`、`/redoc`、`/openapi.json`）；`OPTIONS` 是通用放行规则，不是登记接口，不计入这 8 个 |
| 模块分布 | 用户 8 + 角色 7 + 权限 6 + 供应商 6 + 模型 5 + Prompt 8 + 知识库 15 + 工具 8 + Agent 10 = **73** | 与 `rbac-plan.md` 3.1~3.9 及 `test_route_coverage.py::EXPECTED_PERMISSIONS` 一致 |

> 命名说明：`rbac-unit-test-report.md` 第 4 节的参数化用例 ID 会按测试夹具使用 `{assigned_user_id}`、`{existing_perm_id}`、`{failed_doc_id}` 等变量名，与实际注册路径中的 `{user_id}`、`{permission_id}`、`{doc_id}` 指代同一路径参数，接口与权限码不变。

### 3.2 用户 `/api/v1/users`（8）

| 方法 | 路径 | 权限码 |
|---|---|---|
| POST | `/api/v1/users` | `user:create` |
| GET | `/api/v1/users/search` | `user:list` |
| GET | `/api/v1/users/me` | 仅登录（无权限码） |
| GET | `/api/v1/users/{user_id}` | `user:list` |
| GET | `/api/v1/users` | `user:list` |
| PUT | `/api/v1/users/{user_id}/roles` | `user:assign` |
| GET | `/api/v1/users/{user_id}/roles` | `user:list` |
| DELETE | `/api/v1/users/{user_id}` | `user:delete` |

### 3.3 角色 `/api/v1/roles`（7）

| 方法 | 路径 | 权限码 |
|---|---|---|
| GET | `/api/v1/roles/search` | `role:list` |
| POST | `/api/v1/roles` | `role:create` |
| GET | `/api/v1/roles/{role_id}` | `role:list` |
| GET | `/api/v1/roles/` | `role:list` |
| PUT | `/api/v1/roles/{role_id}` | `role:update` |
| DELETE | `/api/v1/roles/{role_id}` | `role:delete` |
| PUT | `/api/v1/roles/{role_id}/permissions` | `role:assign` |

### 3.4 权限 `/api/v1/permissions`（6）

| 方法 | 路径 | 权限码 |
|---|---|---|
| GET | `/api/v1/permissions/search` | `permission:list` |
| GET | `/api/v1/permissions/{permission_id}` | `permission:list` |
| GET | `/api/v1/permissions/` | `permission:list` |
| POST | `/api/v1/permissions` | `permission:create` |
| PUT | `/api/v1/permissions/{permission_id}` | `permission:update` |
| DELETE | `/api/v1/permissions/{permission_id}` | `permission:delete` |

### 3.5 模型供应商 `/api/v1/providers`（6）

| 方法 | 路径 | 权限码 |
|---|---|---|
| POST | `/api/v1/providers` | `provider:create` |
| GET | `/api/v1/providers` | `provider:list` |
| GET | `/api/v1/providers/{provider_id}` | `provider:list` |
| PUT | `/api/v1/providers/{provider_id}` | `provider:update` |
| DELETE | `/api/v1/providers/{provider_id}` | `provider:delete` |
| POST | `/api/v1/providers/{provider_id}/test` | `provider:test` |

### 3.6 模型 `/api/v1/models`（5）

| 方法 | 路径 | 权限码 |
|---|---|---|
| POST | `/api/v1/models` | `model:create` |
| GET | `/api/v1/models` | `model:list` |
| GET | `/api/v1/models/{model_id}` | `model:list` |
| PUT | `/api/v1/models/{model_id}` | `model:update` |
| DELETE | `/api/v1/models/{model_id}` | `model:delete` |

### 3.7 Prompt `/api/v1/prompts`（8）

| 方法 | 路径 | 权限码 |
|---|---|---|
| POST | `/api/v1/prompts` | `prompt:create` |
| GET | `/api/v1/prompts` | `prompt:list` |
| GET | `/api/v1/prompts/{prompt_id}` | `prompt:list` |
| PUT | `/api/v1/prompts/{prompt_id}` | `prompt:update` |
| DELETE | `/api/v1/prompts/{prompt_id}` | `prompt:delete` |
| POST | `/api/v1/prompts/{prompt_id}/publish` | `prompt:publish` |
| GET | `/api/v1/prompts/{prompt_id}/versions` | `prompt:list` |
| POST | `/api/v1/prompts/{prompt_id}/rollback` | `prompt:publish` |

### 3.8 知识库 `/api/v1/knowledge-bases`（15）

| 方法 | 路径 | 权限码 |
|---|---|---|
| POST | `/api/v1/knowledge-bases` | `knowledge:create` |
| GET | `/api/v1/knowledge-bases` | `knowledge:list` |
| GET | `/api/v1/knowledge-bases/{kb_id}` | `knowledge:list` |
| PUT | `/api/v1/knowledge-bases/{kb_id}` | `knowledge:update` |
| PUT | `/api/v1/knowledge-bases/{kb_id}/config` | `knowledge:update` |
| DELETE | `/api/v1/knowledge-bases/{kb_id}` | `knowledge:delete` |
| POST | `/api/v1/knowledge-bases/{kb_id}/documents` | `knowledge:upload` |
| GET | `/api/v1/knowledge-bases/{kb_id}/documents` | `knowledge:list` |
| DELETE | `/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}` | `knowledge:delete` |
| POST | `/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/retry` | `knowledge:update` |
| GET | `/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/segments` | `knowledge:list` |
| GET | `/api/v1/knowledge-bases/{kb_id}/segments` | `knowledge:list` |
| PUT | `/api/v1/knowledge-bases/{kb_id}/segments/{seg_id}` | `knowledge:update` |
| DELETE | `/api/v1/knowledge-bases/{kb_id}/segments/{seg_id}` | `knowledge:delete` |
| POST | `/api/v1/knowledge-bases/{kb_id}/retrieval-test` | `knowledge:test` |

> 上表重试接口的实际注册路径为 `{doc_id}`；测试报告参数化用例 ID 使用 `{failed_doc_id}`，语义一致（见 3.1 命名说明）。

### 3.9 工具 `/api/v1/tools`（8）

| 方法 | 路径 | 权限码 |
|---|---|---|
| POST | `/api/v1/tools` | `tool:create` |
| GET | `/api/v1/tools` | `tool:list` |
| GET | `/api/v1/tools/{tool_id}` | `tool:list` |
| PUT | `/api/v1/tools/{tool_id}` | `tool:update` |
| DELETE | `/api/v1/tools/{tool_id}` | `tool:delete` |
| POST | `/api/v1/tools/{tool_id}/enable` | `tool:update` |
| POST | `/api/v1/tools/{tool_id}/disable` | `tool:update` |
| POST | `/api/v1/tools/{tool_id}/test` | `tool:test` |

### 3.10 Agent `/api/v1/agents`（10）

| 方法 | 路径 | 权限码 |
|---|---|---|
| POST | `/api/v1/agents` | `agent:create` |
| GET | `/api/v1/agents` | `agent:list` |
| GET | `/api/v1/agents/{agent_id}` | `agent:list` |
| PUT | `/api/v1/agents/{agent_id}` | `agent:update` |
| DELETE | `/api/v1/agents/{agent_id}` | `agent:delete` |
| POST | `/api/v1/agents/{agent_id}/start` | `agent:control` |
| POST | `/api/v1/agents/{agent_id}/stop` | `agent:control` |
| POST | `/api/v1/agents/{agent_id}/publish` | `agent:publish` |
| GET | `/api/v1/agents/{agent_id}/versions` | `agent:list` |
| POST | `/api/v1/agents/{agent_id}/rollback` | `agent:publish` |

### 3.11 公开接口

| 方法 | 路径 | 鉴权 |
|---|---|---|
| GET | `/health` | 公开 |
| GET | `/api/v1/captcha` | 公开 |
| POST | `/api/v1/captcha` | 公开 |
| POST | `/api/v1/auth/login` | 公开 |
| GET | `/docs`、`/docs/oauth2-redirect`、`/redoc`、`/openapi.json` | 公开（文档） |
| OPTIONS | 任意已注册路径 | 由 CORS 处理 |

### 3.12 权限码清单摘要

种子共 **46** 条权限码，分组数量：系统管理 14、模型供应商 5、模型 4、Prompt 5、知识库 6、工具 5、Agent 6、通配 `*` 1。矩阵中实际使用的权限码均属于该清单（`RC-03` 断言矩阵权限码 ⊆ 种子权限码）；`user:update` 为预留码，当前无对应接口。

配套授予规则（设计约定，不在代码中强制）：

- 使用 `user:assign` 的角色应同时拥有 `role:list`，以便加载角色下拉；
- 使用 `role:assign` 的角色应同时拥有 `permission:list`，以便加载权限清单。

逐接口的 401/403/成功用例 ID 与结果见 `docs/implements/rbac/rbac-unit-test-report.md` 第 4 节，本报告不重复展开。

---

## 4. 环境说明与 PRD 对齐

### 4.1 运行与测试环境

| 项 | 值 |
|---|---|
| 操作系统 | Windows 11 |
| 解释器 | 项目 `.venv`，Python **3.15.3** |
| pytest | **9.0.2** |
| pytest-asyncio | 1.3.0（异步用例使用 `@pytest.mark.asyncio`，仓库无全局 pytest 配置） |
| Web 框架 | FastAPI 0.135.1 |
| ORM | SQLAlchemy 2.0.48（async） |
| 数据库驱动 | aiosqlite 0.22.1；本地库 `sqlite+aiosqlite:///./chenguang.db` |
| Pydantic | 2.14.4 |
| HTTP 测试客户端 | httpx 0.28.1（`ASGITransport`，不监听网络端口） |
| 缓存 | fakeredis 2.39.0（异步 fakeredis.aioredis） |
| JWT | PyJWT 2.12.1（HS256，30 分钟） |
| 对象存储 SDK | minio 7.2.20（被测代码导入；测试用内存桩隔离） |

本地开发不依赖 Docker：数据库为 SQLite 文件，缓存为 fakeredis 内存实现；`docker/docker-compose.yaml` 仅提供可选的 MySQL/Redis/MinIO。

### 4.2 常用命令

| 目的 | 命令 |
|---|---|
| 全量测试 | `.venv/Scripts/python.exe -m pytest -q` |
| RBAC 指定集 | `.venv/Scripts/python.exe -m pytest -q test/test_rbac_*.py test/test_auth_guard.py test/test_route_coverage.py test/test_seed_rbac.py test/test_permission.py` |
| 仅收集 | `.venv/Scripts/python.exe -m pytest --collect-only -q` |
| 启动后端 | `uvicorn src.main:app --port 8080 --reload` |
| 一键启动 | `start.bat`（内部调用 `bootstrap_db.py`） |
| 手动同步种子 | `.venv/Scripts/python.exe init_data.py` |

### 4.3 与 PRD 的关系

- 本版实现与验收口径对齐 `docs/prd/PROJECT_SPEC_V3.md`（V3.0 全量整合版）；V1/V2 作为历史文档保留。
- `docs/design/plans/` 下的 `rbac-plan.md`、`auth-plan.md`、`user-plan.md`、`role-plan.md`、`permission-plan.md`、`seed-data-plan.md` 的 Spec 行仍引用 V2；V3 在 RBAC 部分与 V2 增量需求一致，本轮未发现与本报告相冲突的 V3 要求。
- 设计计划中的技术栈写 Python 3.13，实际解释器为 3.15.3；代码使用的语法（PEP 604 联合类型、内置泛型）在两者均可用，未发现版本相关差异。

---

## 5. 种子与升级

### 5.1 种子内容

| 项 | 定义 |
|---|---|
| 权限 | `PERMISSION_DEFS` 共 46 条 `(code, name, description)`；按 `code` 幂等 upsert，存在则更新名称/描述 |
| 内置角色 | `admin`（管理员）、`operator`（运营人员）；按 `code` upsert |
| `admin` 绑定 | 仅 `*`（1 条） |
| `operator` 绑定 | 19 条：`agent:list/create/update/control/publish`、`model:list`、`provider:list`、`prompt:list/create/update/publish`、`knowledge:list/create/update/upload/test`、`tool:list/update/test` |
| 演示账号 | `admin / 123456`（`is_superuser=True`）；`operator / 123456`（`is_superuser=False`）；均 `is_active=True` |
| 自定义角色 | 同步过程不修改其绑定与用户关联 |

### 5.2 `sync_rbac` 执行顺序

1. 权限 upsert，构造 `code → id` 映射（库中旧权限行保留）；
2. 内置角色 upsert；
3. 内置角色绑定**覆盖**：删除不在目标集合内的旧绑定，插入缺失绑定；仅处理 `admin`、`operator`；
4. `admin` 账号保障：不存在则创建；存在则确保 `is_superuser=True`、`is_active=True`、关联 `admin` 角色，不重置密码；
5. `operator` 账号保障：不存在则创建；存在则确保 `is_active=True`、关联 `operator` 角色，不重置密码、不覆盖 `is_superuser`；
6. 输出同步统计日志。

`init_data.main()` 的顺序为：`Base.metadata.create_all` → `cleanup_orphans` → `sync_rbac` → 业务演示数据（供应商/模型、Prompt、知识库、工具、Agent）→ commit → 统计输出。业务演示数据保持“表非空则跳过”。

### 5.3 孤儿数据清理

`cleanup_orphans(db)` 幂等清理以下孤儿数据，只删除/置空无效记录：

| 数据 | 处理 |
|---|---|
| `role_permissions` | 角色或权限不存在 → 删除关联行 |
| `user_roles` | 用户或角色不存在 → 删除关联行 |
| `prompt_versions` | 所属 Prompt 不存在 → 删除版本 |
| `agent_versions` | 所属 Agent 不存在 → 删除版本 |
| `documents` | 所属知识库不存在 → 删除文档；外键开启时其分段由 `documents → segments` 的 CASCADE 一并清理，外键未开启时由下一条 `segments` 规则单独处理 |
| `segments` | 所属文档或知识库不存在 → 删除分段（覆盖外键未开启或残留场景） |
| `models` | 所属供应商不存在 → 删除模型（对应外键 CASCADE） |
| `agents.model_id` | 引用的模型不存在 → 置 `NULL`（对应外键 SET NULL） |

### 5.4 升级路径

`bootstrap_db.py` 的四类路径：

| 情况 | 行为 |
|---|---|
| 库文件不存在 | `init_data.py` → `alembic stamp head` |
| 有库但缺 `alembic_version` 且无业务数据 | 重建：`init_data.py` → `stamp head` |
| 有库但缺 `alembic_version` 且已有业务数据 | `stamp head` → 执行 `init_data.py` 幂等同步 |
| `alembic upgrade head` 成功 | 执行 `init_data.py` 幂等同步 |
| 迁移失败 | 备份旧库（失败则删除）→ 重建 |

注意：每次执行 `init_data.py` 都会把内置角色绑定重置为定义值；这是 `seed-data-plan.md` 与 PRD 6.8.4 的既定语义。管理员长期定制应使用自定义角色。

### 5.5 种子测试映射

| 用例 | 覆盖点 |
|---|---|
| SD-01 | 全新库：46 权限、admin/operator 角色与绑定、账号、业务种子 |
| SD-02 | 连续执行两次幂等，不重复、不重置密码 |
| SD-03 | 旧库升级：补齐权限与绑定，业务数据不变 |
| SD-04 | 旧库升级后 `operator/123456` 可登录，`/users/me` 为 19 条权限 |
| SD-05 | 已有 admin 被修复为超管且不重置密码 |
| SD-06 | 自定义角色/绑定/用户关联不受同步影响 |
| SD-07 | 内置角色被手动改动的绑定被重置 |
| SD-08 | `bootstrap_db.py` 缺迁移表路径（含 `init_data.py` 失败传播） |
| SD-09 | `bootstrap_db.py` 正常升级路径（含失败备份重建、`init_data.py` 失败传播） |
| SD-10 | 种子 46 条与权限矩阵一致性 |
| SD-11 | 孤儿数据清理：合法数据全部保留，各类孤儿精确清理 |
| SD-12 | 同一进程对两个全新库连续播种：不抛 `KeyError`，数据一致，模块级 `KNOWLEDGE_DEFS`/`AGENT_DEFS`（含嵌套键）未被原地修改 |
| 生产引擎 PRAGMA | `test_production_engine_enables_sqlite_foreign_keys`：直接对 `src.infra.database.engine` 连接断言 `PRAGMA foreign_keys = 1` |
| T-01 | 测试不触碰根 `chenguang.db` |

---

## 6. 遗留问题解决情况

| # | 遗留问题 | 状态 | 对应文件 | 证据/说明 |
|---:|---|---|---|---|
| 1 | SQLite 未启用外键，`ON DELETE CASCADE/SET NULL` 不生效 | **已解决** | `src/infra/database.py` | SQLite 连接事件执行 `PRAGMA foreign_keys=ON`；`test_production_engine_enables_sqlite_foreign_keys` 直接断言生产 `engine` 连接为 `1`，另有 `test_rl11_fk_on_delete_role_clears_join_tables`、`test_pm09_fk_on_delete_permission_clears_role_bindings`、`test_pv09_fk_on_delete_provider_cascades_models_and_nulls_agent`、`test_pr11_fk_on_delete_prompt_cascades_versions` 通过 |
| 2 | 默认 SQLite（外键关闭）场景下删除可能残留关联行，新行复用 rowid 后继承旧关联 | **已解决（服务层兜底）** | `src/modules/user/service.py`、`src/modules/role/service.py`、`src/modules/permission/service.py`、`src/modules/prompt/service.py` | 删除用户/角色/权限/Prompt 时在同一事务显式清理关联表或版本：用户删 `user_roles`、角色删 `role_permissions`/`user_roles`、权限删 `role_permissions`、Prompt 删 `prompt_versions`；`test_us14_default_sqlite_delete_user_clears_user_roles_and_prevents_id_reuse_leak`、`test_rl11_default_sqlite_delete_role_clears_associations_and_prevents_id_reuse_leak`、`test_pm09_default_sqlite_delete_bound_permission_clears_bindings_and_revokes_access`、`test_pr11_delete_prompt_removes_prompt` 通过 |
| 3 | 历史库存在孤儿关联行/子记录 | **已解决** | `init_data.py::cleanup_orphans` | `main()` 每次先清理；`test_sd11_sync_rbac_cleans_orphan_rows_without_touching_valid_data` 通过 |
| 4 | `init_data.py` 中 `pop` 修改模块级定义，同进程重复执行时数据缺失 | **已解决** | `init_data.py` | `seed_knowledge`/`seed_agents` 使用 `copy.deepcopy` 后再 `pop`；`test_sd12_repeated_business_seed_same_process_keeps_defs_and_data` 在同一进程连续播种两个全新库，断言不抛 `KeyError`、数据一致、定义键完整；`test_sd01_fresh_db_seed` 移除掩盖性 monkeypatch 并断言定义完整性；SD-02 幂等用例通过 |
| 5 | 知识库 `retrieval_test` 为 TODO/返回 None | **已解决** | `src/modules/knowledge/service.py`、`src/modules/knowledge/repository.py` | 实现 bigram Dice 相似度 + 子串高分 + 阈值过滤 + 降序截断；先校验知识库存在（不存在抛 43001），再对空/空白查询返回 `[]`；`test_kn_retrieval_test_ranks_filters_and_truncates`、`test_kn15_retrieval_checks_kb_existence_before_empty_query` 通过 |
| 6 | 404/405/422 仍为 FastAPI 默认 `{"detail":...}` 格式 | **已解决** | `src/core/exceptions.py` | `StarletteHTTPException` 与 `RequestValidationError` 处理器统一为 `{code,message,data}`；已知状态码 400/404/405/422/500 使用中文文案（404 → `资源不存在`、405 → `方法不允许`），未知状态码回退非空 `detail`；`test_ag08_unknown_path_returns_404_not_401`、`test_ag08_http_405_and_422_use_unified_format` 通过 |
| 7 | 角色业务异常使用非整数/不一致业务码 | **已解决** | `src/core/exceptions.py`、`src/modules/role/service.py` | 定义 `ERR_ROLE_NOT_FOUND=31001`、`ERR_ROLE_EXISTS=31002`、`ERR_ROLE_PERMISSION_INVALID=31003`；`test_rl06`、`test_rl08`、`test_rl08_nonexistent_role_returns_integer_31001` 通过 |
| 8 | `assign_roles` 返回时访问未加载 `roles` 触发 `MissingGreenlet` | **已解决** | `src/modules/user/service.py` | 使用 `selectinload(User.roles)` 查询，更新后重新预加载返回；`test_us05_custom_role_only_user_assign`、`test_us11`、`test_us12`、`test_us13` 通过 |
| 9 | 删除 Prompt 后版本记录可能成为孤儿（`prompt_id` 被置 NULL） | **已解决** | `src/modules/prompt/model.py`、`src/modules/prompt/service.py` | 关系声明 `cascade="all, delete-orphan"`，服务层显式删除 `prompt_versions`；`test_pr11_fk_on_delete_prompt_cascades_versions` 覆盖 FK-on，`test_pr11_delete_prompt_removes_prompt` 在默认 FK-off 会话下断言删除后 `prompt_versions` 中该 `prompt_id` 行数为 0 |
| 10 | 基线两处既有失败：`test_jwt.py::test_my_token` 固定过期 token；`test_file_uploader.py::test_upload` 直连本地 MinIO 导致挂起 | **已解决（仅改测试）** | `test/test_jwt.py`、`test/test_file_uploader.py` | JWT 用例改为动态签发等价 token（`sub` 字符串）；上传用例改为内存 `FakeMinioClient` 并覆盖桶存在/不存在两条路径；全量不再挂起 |

> 未遗留“部分解决/未解决”的授权功能项。404/405 文案已随异常处理器中文化，不再作为已知限制（见 8.2 第 1 项：仅未知状态码回退 `detail`）。

---

## 7. 测试结果摘要

### 7.1 执行结果（引用单元测试报告）

> 下表耗时为某次运行值，机器负载与环境不同会有波动；通过/失败/收集计数与 `rbac-unit-test-report.md` 一致。

| 目的 | 命令 | 结果 |
|---|---|---|
| 全量回归 | `.venv/Scripts/python.exe -m pytest -q` | **506 passed，0 failed，0 skipped**，71.47s |
| RBAC 指定集 | `.venv/Scripts/python.exe -m pytest -q test/test_rbac_*.py test/test_auth_guard.py test/test_route_coverage.py test/test_seed_rbac.py test/test_permission.py` | **496 passed，0 failed，0 skipped**，66.10s |
| 收集计数 | `.venv/Scripts/python.exe -m pytest --collect-only -q` | **506 tests collected** |

### 7.2 测试文件与用例数

| 测试文件 | 用例数 | 职责 |
|---|---:|---|
| `test/test_permission.py` | 15 | MAT-01~MAT-12 + 去重/未加载关系/None 用户 |
| `test/test_auth_guard.py` | 42 | AG-01~AG-12、AU-01~AU-13；401/403/404/405/422、白名单、OPTIONS、JWT |
| `test/test_route_coverage.py` | 11 | RC-01~RC-08；73 接口矩阵、反向验证、尾斜杠、白名单 |
| `test/test_seed_rbac.py` | 20 | SD-01~SD-12、T-01、生产引擎 PRAGMA 用例 |
| `test/test_rbac_user.py` | 43 | 用户 8 接口矩阵 + US-03~US-14 |
| `test/test_rbac_role.py` | 41 | 角色 7 接口矩阵 + RL-03~RL-12、整数业务码、FK/默认级联 |
| `test/test_rbac_permission.py` | 36 | 权限 6 接口矩阵 + PM-03~PM-12 |
| `test/test_rbac_provider.py` | 37 | 供应商 6 接口矩阵 + PV-03~PV-12 |
| `test/test_rbac_model.py` | 32 | 模型 5 接口矩阵 + MD-03~MD-13 |
| `test/test_rbac_prompt.py` | 43 | Prompt 8 接口矩阵 + PR-03~PR-12 |
| `test/test_rbac_knowledge.py` | 76 | 知识库 15 接口矩阵 + KN-03~KN-15 + 检索排序/阈值/截断/空查询顺序边界回归 |
| `test/test_rbac_tool.py` | 47 | 工具 8 接口矩阵 + TL-03~TL-12 |
| `test/test_rbac_agent.py` | 53 | Agent 10 接口矩阵 + AB-03~AB-13 |
| `test/test_jwt.py` | 3 | JWT 编解码（含修复用例） |
| `test/test_file_uploader.py` | 2 | MinIO 上传调用序列（内存 Fake） |
| `test/test_password.py` | 2 | 密码哈希 |
| `test/test_sample.py` | 2 | 示例 |
| `test/test_async_sample.py` | 1 | 异步示例 |
| **合计** | **506** | |

### 7.3 覆盖要点

- **逐接口矩阵**：73 个受保护接口均覆盖“无 token → 401”“无权限 → 403”“admin 成功”“单权限自定义角色成功”；`/users/me` 无 403 用例（仅登录）。
- **匹配规则**：超管、`*`、精确、模块通配、大小写、前缀/子串拒绝、多角色并集、空集合、权限变更即时生效。
- **守卫与错误格式**：缺失/非 Bearer/非法/过期 token、禁用用户、用户不存在、白名单匿名访问、文档访问、OPTIONS、404（`资源不存在`）、405（`方法不允许`）/422 统一结构、401 优先于 403、403 后 token 仍有效。
- **路由覆盖**：矩阵 73/72 精确核对、权限码 ⊆ 种子、白名单精确、无前缀放行、反向验证未声明权限路由会被捕获、`/users/me` 不被 `/{user_id}` 遮蔽、`/roles/` 与 `/permissions/` 尾斜杠路由注册一致。
- **种子升级**：全新库、幂等、同进程重复播种（深拷贝）、旧库升级、内置角色覆盖、自定义角色隔离、bootstrap 路径、孤儿清理、生产引擎外键开关。
- **隔离性**：测试使用临时 SQLite 模板库 + 每用例复制库 + 依赖覆盖 + fakeredis + MinIO 内存桩；会话级哈希守卫确保根 `chenguang.db` 未被修改（实测 SHA-256 `968955d9…05f99`，修改时间 2026-12-20 22:20，早于全部测试）。

### 7.4 测试阶段对生产代码的改动

**无。** 测试阶段只修改了 7 个测试文件；第 6 章第 10 项的两处既有失败仅通过修测试用例解决，未削弱断言。本轮新增 3 个回归用例（`test_sd12_repeated_business_seed_same_process_keeps_defs_and_data`、`test_production_engine_enables_sqlite_foreign_keys`、`test_kn15_retrieval_checks_kb_existence_before_empty_query`），用例总数由 503 增至 506。实现阶段本轮工作区的 9 个生产代码改动清单见附录 A。

---

## 8. 与设计文档/PRD 的差异及已知限制

### 8.1 差异

| # | 设计文档/PRD 表述 | 实际实现 | 影响 |
|---:|---|---|---|
| 1 | 设计计划 Spec 指向 PRD V2（2026-12-17）；技术栈写 Python 3.13 | 本版对齐 V3（2026-12-18）；实际 Python 3.15.3、pytest 9.0.2 | RBAC 需求无冲突；环境版本以实际为准 |
| 2 | `permission-plan.md` 记录“SQLite 未显式启用 `PRAGMA foreign_keys=ON`，级联可能不生效” | `database.py` 已按 SQLite 方言启用 PRAGMA | 设计遗留风险已消除；服务层显式清理仍保留作为兜底 |
| 3 | 设计仅规定 401/403 统一格式 | 额外统一 400/404/405/422/500 与参数校验错误；已知状态码使用中文文案 | 前端/调用方可统一按 `{code,message,data}` 解析；404 → `资源不存在`、405 → `方法不允许`、422 → `请求参数校验失败` |
| 4 | `rbac-plan.md` 要求 `core/auth.py` 提供 `is_public_path` 等函数 | 实际函数齐全；另增加 `_extract_bearer_token`、`_load_user_with_roles`、未加载关系判断 | 增强健壮性，不改变契约 |
| 5 | 设计未细化角色业务码 | 实际使用整数 `31001/31002/31003`；用户业务码 `30001/30002` | 业务错误统一走 HTTP 200 + 整数码，测试已固化 |
| 6 | `retrieval_test` 原为 TODO；设计未规定算法 | 使用字符 bigram Dice + 子串高分（0.95）+ 阈值 + top_k；知识库存在性校验先于空查询短路 | 非向量检索；接入向量库后分数语义需同步调整 |
| 7 | 设计计划包含前端权限（菜单/路由/按钮） | 本轮只实现并验证后端授权 | 前端权限能力未在本轮交付 |
| 8 | 基线测试存在 2 个失败/挂起 | 通过修改测试修复，生产代码未改 | 全量 506 passed |

### 8.2 已知限制

1. **未知状态码文案回退 `detail`**：已知状态码（400/404/405/422/500）已由 `_HTTP_STATUS_MESSAGES` 固定为中文文案（404 → `资源不存在`、405 → `方法不允许`），422 另由 `RequestValidationError` 处理器输出 `请求参数校验失败`；其他未登记状态码仍回退非空 `detail` 字符串，兜底为 `请求处理失败`。如需覆盖更多状态码，向 `_HTTP_STATUS_MESSAGES` 增补即可。
2. **检索测试非向量实现**：当前基于字符 bigram 相似度与子串命中，不依赖向量库；分数与阈值语义与未来向量检索不同。
3. **每次请求实时查库**：权限不缓存、JWT 不含权限；这是“变更立即生效”的设计代价，高并发下会增加数据库读压力。
4. **权限快照一致性**：每个请求在进入守卫时加载一次用户与权限，该请求后续判定使用这份快照；请求处理期间发生的权限变更不会影响当前请求，但下一次请求会重新查库并立即生效（与 1.1 的“下一次请求生效”是同一含义，不矛盾）。
5. **MinIO 真实集成未覆盖**：上传/删除通过内存桩验证调用序列；真实对象存储连通性、权限、分片行为不在单元测试范围。
6. **端到端升级演练**：`init_data.main()` 会使用真实 `engine` 建表/播种；测试通过注入临时会话调用 `cleanup_orphans`/`sync_rbac`/`seed_*` 覆盖逻辑，`bootstrap_db.py` 路径以子进程模拟。真实“不删库升级”需在独立环境人工执行。
7. **SQLite rowid 复用假设**：默认外键关闭场景的“删除后复用 id 不得继承关联”用例依赖 SQLite `INTEGER PRIMARY KEY` 复用最大 rowid 的行为；迁移 MySQL 后该前提不成立，应以数据库级联为准。
8. **超管无角色**：超管用户若未关联任何角色，`/users/me` 的 `permissions` 为空数组，但 `is_superuser=true`；前端必须结合 `is_superuser` 放行。
9. **权限名称/描述会被种子重置**：`sync_rbac` 每次按定义更新名称/描述；自定义权限若与 46 条同码，其名称/描述会被还原。
10. **安全配置**：JWT `SECRET_KEY` 当前硬编码在 `src/utils/jwt_utils.py`，且 `encode_jwt` 会 `print` token；生产部署前建议迁移至配置/环境变量并移除敏感日志（既有实现，本轮未改）。
11. **前端未接入 403 页面/菜单隐藏**：后端已提供 401/403 契约与 `/users/me` 权限集合，前端消费属于后续工作。

### 8.3 本轮范围外既有 TODO/后续工作

对 `src/` 全目录检索 `TODO|FIXME|XXX|HACK`，实际命中 5 处，均位于业务服务层，与本轮授权功能无关，本轮未改动。现状按当前代码如实记录：

| # | 位置 | 现状 | 建议 |
|---:|---|---|---|
| 1 | `src/modules/knowledge/service.py:201`（`upload_document`） | 上传仅写文档记录（`status="pending"`）并累加计数，注释 `TODO 触发后台异步处理`；`retry_document` 中重新触发处理的调用同样被注释（同文件约 250~252 行） | 接入后台任务：解析文件 → 分段 → 向量化入库，并把状态推进到 `processed`/`failed`；重试路径复用同一任务入口 |
| 2 | `src/modules/knowledge/service.py:287`（`update_segment`） | 注释 `TODO 未实现`；修改内容时 `word_count = len(content)`，`token_count` 同样直接取字符长度，未使用分词器 | 引入与向量模型匹配的 tokenizer 计算 `token_count`；`word_count` 建议按实际分词/词数口径统计 |
| 3 | `src/modules/agent/service.py:106`（`start_agent`） | 注释 `TODO: 实际启动逻辑（加载模型、初始化连接等）`；当前仅把 `status` 置为 `active` 并保存 | 按 Agent 配置加载模型连接与运行态，失败时回滚状态并返回业务错误 |
| 4 | `src/modules/provider/service.py:79`（`test_connection`） | 注释 `TODO: 根据 provider.type 调用对应的 SDK 测试连接`；当前直接返回模拟成功结果（`latency_ms: 128`）并置 `status="connected"` | 按供应商类型发起真实连通性探测，记录真实延迟与失败原因 |
| 5 | `src/modules/tool/service.py:117`（`test_tool`） | 注释 `TODO: 根据 tool.type 执行不同的测试逻辑`；当前返回固定成功输出（回显 `input`） | 按工具类型（HTTP API、自定义函数等）执行真实调用并回传结果/错误 |

> 说明：上述占位行为已被现有单元测试按“当前实现”断言（例如供应商/工具测试返回模拟成功、Agent 启动仅切换状态），后续实现真实逻辑时需同步调整对应断言；不在本轮文档修订范围内。

---

## 9. 后续建议

1. **权限缓存（可选）**：在保证“变更立即生效”的前提下，可引入按用户版本号失效的短 TTL 缓存；当前无缓存方案已满足正确性。
2. **错误文案治理**：400/404/405/422/500 已使用中文文案；后续如新增依赖 HTTPException 的状态码（如 413、429），在 `_HTTP_STATUS_MESSAGES` 增补中文即可，保持 `{code,message,data}` 结构不变。
3. **向量检索接入**：将 `retrieval_test` 替换为向量检索时，保留 `RetrievalTestRequest/Result` 契约，补充分数归一化与阈值测试。
4. **安全加固**：`SECRET_KEY` 外置、移除 token 打印、生产环境关闭 debug SQL echo；评估是否需要 token 吊销/刷新机制。
5. **前端权限接入**：按 `frontend-permission-plan.md` 消费 `/users/me`，实现菜单/路由/按钮控制与 403 页面；后端契约已就绪。
6. **数据级权限**：如未来需要“仅能操作自己创建的 Agent/知识库”，需在 service 层增加资源归属校验；当前只有功能级权限。
7. **权限码治理**：保持“一接口一权限码”；新增接口时同步更新 `init_data.PERMISSION_DEFS`、`rbac-plan.md` 矩阵与 `test_route_coverage.py::EXPECTED_PERMISSIONS`，由 RC-01~RC-03 自动兜底。
8. **升级演练**：在 CI 或独立环境增加“旧库 → `bootstrap_db.py` → 登录/权限核对”的端到端演练，覆盖真实 `engine` 路径。
9. **MySQL 验证**：在 MySQL 8.4 环境复跑全量测试，重点验证外键级联与 rowid 复用用例的差异，必要时按数据库方言调整测试前提。
10. **监控与审计**：为 401/403 增加结构化日志/指标（当前仅统一响应，无审计表），便于定位越权尝试与配置错误。

---

## 附录 A：本轮实现阶段（工作区未提交）生产代码改动清单（9 个文件）

| # | 文件 | 改动 |
|---:|---|---|
| 1 | `src/infra/database.py` | SQLite 连接启用 `PRAGMA foreign_keys=ON` |
| 2 | `src/core/exceptions.py` | 统一 `HTTPException`/`RequestValidationError` 错误响应；已知状态码（400/404/405/422/500）中文文案映射；角色整数业务码常量 |
| 3 | `src/modules/role/service.py` | 使用整数业务码 31001/31002/31003；删除角色显式清理关联 |
| 4 | `src/modules/user/service.py` | `assign_roles` 使用 `selectinload` 关联加载；删除用户显式清理 `user_roles` |
| 5 | `src/modules/prompt/model.py` | `Prompt.versions` 声明 `cascade="all, delete-orphan"` |
| 6 | `src/modules/prompt/service.py` | 删除 Prompt 时显式删除版本 |
| 7 | `src/modules/knowledge/repository.py` | 支持按知识库批量查询分段（含文档关联） |
| 8 | `src/modules/knowledge/service.py` | 实现 `retrieval_test`（bigram Dice、子串高分、阈值、top_k）；先校验知识库存在，再对空查询返回 `[]` |
| 9 | `init_data.py` | 孤儿清理；`deepcopy` 修复 `pop` 副作用；RBAC 幂等同步 |

> 工作区中另有 3 个源码文件的既有改动（`src/core/base_model.py`、`src/core/config.py`、`src/infra/redis_cache.py`，文件修改时间为 2026-10-13），不属于本轮 RBAC 授权实现的 9 个文件，本报告不将其计入；其余 `docs/ui/*.html`、`docker/docker-compose.yaml`、`CLAUDE.md` 等改动同样与本轮授权功能无关。提交时应只暂存本轮产物。另：权限删除的显式清理位于 `src/modules/permission/service.py`，随 RBAC 功能提交 `0f03af6` 进入仓库，不在本轮工作区改动清单内；其行为见 2.5 与第 6 章第 2 项。

## 附录 B：测试阶段测试文件改动清单（7 个，均只改测试）

| 文件 | 改动 |
|---|---|
| `test/test_jwt.py` | 修复 `test_my_token`：动态签发等价 token，`sub` 使用字符串 |
| `test/test_file_uploader.py` | 改为内存 Fake MinIO 客户端，覆盖桶存在/不存在两条路径，消除网络挂起 |
| `test/test_auth_guard.py` | 404 断言 `message == "资源不存在"`、405 断言 `message == "方法不允许"`，保留 422 统一结构断言 |
| `test/test_rbac_role.py` | 断言整数业务码 31001/31002/31003；新增不存在角色用例 |
| `test/test_rbac_knowledge.py` | 新增 `test_kn15_retrieval_checks_kb_existence_before_empty_query`（存在性先于空查询）；保留排序/阈值/截断回归 |
| `test/test_rbac_prompt.py` | 强化 `test_pr11_delete_prompt_removes_prompt`：默认 FK-off 下删除后断言 `prompt_versions` 中该 `prompt_id` 行数为 0 |
| `test/test_seed_rbac.py` | 新增 SD-12（同进程重复播种/深拷贝）与生产引擎 PRAGMA 用例；`test_sd01` 移除掩盖性 monkeypatch 并断言定义完整性；强化 SD-11 合法数据保留与逐类清理计数 |

## 附录 C：文档协作过程说明

本文档按 `doc-coauthoring` 技能流程编写：

1. **Context Gathering**：读取 PRD V3、RBAC/认证/用户/角色/权限/种子/测试设计计划、数据库设计报告、当前代码、测试文件与单元测试报告；核对 `pytest --collect-only -q` 的 506 条用例，并检索 `src/` 中的 TODO/FIXME 作为范围外工作清单。
2. **Refinement & Structure**：按“目标范围 → 架构分层 → 授权模型 → 接口矩阵 → 环境 → 种子升级 → 遗留问题 → 测试结果 → 差异与限制 → 建议”组织，逐节以代码/报告事实填充。
3. **Reader Testing**：以无上下文读者视角检查术语可理解性、接口数量/路径一致性、401/403 边界、遗留问题状态与测试数字；修正读者指出的歧义后再定稿。
