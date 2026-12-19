# RBAC 授权后端模块开发报告

- 报告日期：2026-12-20（两轮审查整改后同步修订）
- 模块：RBAC 授权（后端）
- 仓库根目录：`C:\Users\yan\Desktop\platform`
- 编写智能体：`rongchuang-code-document-agent`（定义见 `.claude/agents/rongchuang-code-document-agent.md`）
- 关联测试报告：`docs/reports/rbac-unit-test-report.md`

> 说明：本报告基于设计文档、当前代码、单元测试文件与单元测试报告逐项核对编写；未修改任何业务代码、测试代码或既有设计文档。凡未在本轮实际验证的内容均直接标注。

---

## 一、概述

### 1.1 模块目标

在现有 `用户 → 角色 → 权限` 数据模型与 CRUD 接口基础上，建立统一的授权核心，使所有业务接口默认要求登录并按权限码校验访问权限，具体目标如下（依据 `docs/design/plans/rbac-plan.md`）：

1. **默认拒绝**：仅白名单接口可匿名访问，其余已注册路由必须携带有效 Bearer token。
2. **接口显式声明权限**：除 `GET /api/v1/users/me` 仅要求登录外，所有非公开业务接口声明唯一权限码 `模块:动作`。
3. **统一判定规则**：超管放行、`*` 全局通配、精确匹配、`模块:*` 模块通配，其余拒绝；禁止前缀/子串匹配与大小写归一化。
4. **统一错误契约**：认证失败 HTTP 401、无权限 HTTP 403，响应体统一为 `{code, message, data}`，不使用 FastAPI 默认 `{"detail": ...}`。
5. **权限变更实时生效**：每次请求实时查库计算有效权限集合，权限不写入 JWT。
6. **种子数据与升级**：46 条权限码、`admin`/`operator` 内置角色绑定、`admin`/`operator` 演示账号改为幂等同步，已有数据库升级路径自动补齐。

### 1.2 本轮范围

| 范围内 | 范围外（不含） |
|---|---|
| `src/core/auth.py` 授权核心（白名单、全局守卫、当前用户、权限集合、`has_permission`、`require_permission`） | 前端权限接入（`frontend-permission-plan.md` 中的菜单/路由/按钮控制、403 页面等） |
| `src/core/exceptions.py` 401/403 异常与处理器 | 数据库表结构与迁移变更（本轮复用现有 5 张 RBAC 表及 15 张表，无结构变更） |
| `src/core/deps.py`、`src/main.py` 接入 | 新增业务功能接口或修改既有接口请求/响应 Schema（`/users/me` 按设计扩展除外） |
| 9 个业务模块 `api.py` 路由权限声明 | 对话日志、统计、系统管理扩展、智能助手等无真实后端表的模块 |
| `RoleService.delete_role`、`PermissionService.delete_permission`、`UserService.delete_user` 关联行显式清理（审查整改） | 数据库表结构、迁移与全局 `PRAGMA foreign_keys` 配置变更 |
| 种子数据同步（`init_data.py`）与 `bootstrap_db.py` 升级路径调整 | `start.bat` 修改（保持 GBK + CRLF，不改动） |
| 权限核心、认证守卫、路由覆盖、种子升级与 73 个接口的单元测试及测试报告 | 既有失败测试的修复（`test_jwt.py::test_my_token`、`test_file_uploader.py::test_upload`） |
| 审查整改回归用例（默认 SQLite 关联清理、bootstrap 失败传播、RC-08 断言收紧） | 历史遗留孤儿关联行的一次性清理 |

### 1.3 设计依据文档

| 文档 | 用途 |
|---|---|
| `docs/design/plans/rbac-plan.md` | 核心依据：授权模型、五步判定、公开白名单、73 接口权限矩阵（3.1~3.9）、文件职责与验收标准 |
| `docs/design/plans/testing-plan.md` | 用例编号 MAT / AG / AU / RC / SD / T-01 及 Global Constraints |
| `docs/design/plans/seed-data-plan.md` | 46 条权限、`admin`/`operator` 绑定、账号保障、幂等同步与 `bootstrap_db.py` 调整 |
| `docs/design/plans/user-plan.md`、`role-plan.md`、`permission-plan.md` | RBAC 三个系统管理模块接口与权限矩阵、`/users/me` 扩展 |
| `docs/design/plans/auth-plan.md` | 登录/验证码业务码 10001~10004、JWT 不含权限字段、AU-01~AU-13 |
| `docs/design/plans/provider-plan.md`、`model-plan.md`、`prompt-plan.md`、`knowledge-plan.md`、`tool-plan.md`、`agent-plan.md` | 业务模块接口权限矩阵、Prompt/Agent 发布人 `published_by` 要求 |
| `docs/design/plans/architecture-plan.md`、`database-design-plan.md` | 分层架构与数据库设计约束 |
| `docs/design/db/数据库设计报告.md` | 只读引用：本轮不新增/修改表结构，RBAC 增强只涉及种子数据内容 |
| `docs/prd/PROJECT_SPEC_V2.md`、`docs/prd/PROJECT_SPEC_V3.md` | 设计文档的上游规格（`rbac-plan.md` 引用 V2，数据库设计报告引用 V3，详见第八章） |

### 1.4 结论摘要

- 授权核心与 9 个业务模块的权限接入已完成，73 个业务接口全部纳入统一守卫与权限矩阵（72 个带权限码 + `/users/me` 仅登录）。
- 46 条权限与 `admin`/`operator` 种子同步、旧库升级、`bootstrap_db.py` 情况 2/3 调整已完成。
- 审查整改完成：默认 SQLite 下删除角色/权限/用户时由服务层显式清理关联行（`role_permissions`、`user_roles`），避免关联残留及 rowid 复用继承；全局 `PRAGMA foreign_keys` 未开启，历史遗留孤儿关联行本轮不清理。
- 新增/相关单元测试 13 个文件共 **489** 个用例全部通过（执行前经 `pytest --collect-only` 再次核对为 489 个）；73/73 接口覆盖。
- 全量 `pytest` 结果为 496 通过、2 个既有失败，均为与本次改动无关的既有问题。
- 测试全程使用临时/复制 SQLite 与独立 fakeredis，项目根 `chenguang.db` SHA-256 未变化。

---

## 二、授权模型与判定规则

### 2.1 权限模型

复用现有 5 张表，不新增字段/迁移：

- `users`（含 `is_active`、`is_superuser`）
- `roles`
- `permissions`（`code` 唯一）
- `user_roles`（用户 N:M 角色）
- `role_permissions`（角色 N:M 权限）

ORM 关系中 `User.roles` 与 `Role.permissions` 均配置 `lazy="selectin"`（`src/modules/user/model.py`、`src/modules/role/model.py`）。

### 2.2 权限码与有效权限集合

- 权限码格式：`模块:动作`，小写字母/数字/下划线；特殊码 `模块:*` 与 `*`。
- 有效权限集合：当前用户所有角色权限码的**去重并集**，由 `collect_permission_codes(user)` 计算。
- 权限码不写入 JWT；每次请求实时查库，权限或角色变更在下一次请求立即生效。
- 对未加载关系做保护：`_is_relationship_unloaded` 检查 `roles` / `permissions` 是否处于未加载状态，避免异步环境下触发懒加载；未加载时返回空集合或跳过。

### 2.3 五步判定规则（`has_permission(user, required_code)`）

| 顺序 | 条件 | 结果 |
|---:|---|---|
| 1 | `user.is_superuser` 为真 | 允许 |
| 2 | 权限集合包含 `"*"` | 允许 |
| 3 | 权限集合包含与 `required_code` 完全相同的字符串 | 允许 |
| 4 | `required_code` 按 `:` 拆分后恰好两段且均非空，且权限集合包含 `"{模块}:*"` | 允许 |
| 5 | 其他情况（含 `user is None`、`required_code` 非字符串） | 拒绝 |

补充约束（已实现并有测试覆盖）：

- 禁止前缀/子串匹配：`agent:list` 不会被 `agent`、`agent:list:foo` 匹配。
- 不做大小写归一化：`AGENT:LIST` 不匹配 `agent:list`。
- 模块通配要求“恰好两段且两段非空”：`required="agent"` 或 `agent:list:foo` 不会命中 `agent:*`。
- 空权限集合拒绝。

### 2.4 公开白名单（`src/core/auth.py::PUBLIC_PATHS`）

按“方法 + 精确路径”匹配，禁止前缀放行；另 `OPTIONS` 请求在 `is_public_path` 中直接返回 `True`（预检由 CORS 处理）：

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

未命中白名单的请求依次校验：Bearer 凭据 → `verify_jwt` → `int(payload["sub"])` → 加载用户 → `is_active`。认证失败全部映射为 401，且先于任何权限判断。

### 2.5 401 / 403 响应契约

| 场景 | HTTP 状态 | 响应体 |
|---|---|---|
| 未登录 / 非 Bearer / token 非法或过期 / 用户不存在 / 账号被禁用 | 401 | `{"code": 401, "message": "<原因>", "data": null}` |
| 已登录但无所需权限 | 403 | `{"code": 403, "message": "无权限访问该资源", "data": null}` |
| 登录业务错误（验证码错误、密码错误、账号禁用等，10001~10004） | 200 | 由 `BizException` 处理器输出，保持既有业务契约 |

401 认证失败消息沿用既有文案：`未登录或 token 已过期`、`用户不存在`、`账号已被禁用`；403 默认消息为 `无权限访问该资源`。403 不改变用户登录态，同一 token 后续访问有权限接口仍成功。

---

## 三、架构与关键实现

### 3.1 文件清单与职责

| 文件 | 类型 | 职责 |
|---|---|---|
| `src/core/auth.py` | 新增 | 授权核心：`PUBLIC_PATHS`、`is_public_path`、`collect_permission_codes`、`has_permission`、`authenticate_request`（全局守卫）、`get_current_user`、`require_permission`（依赖工厂，设置 `__permission_code__` 标记）；审查整改仅补充回退分支注释，无行为变化 |
| `src/core/exceptions.py` | 修改 | 新增 `UnauthorizedException`（401）与 `ForbiddenException`（403）及对应处理器；`BizException` 处理器保持 HTTP 200；全局 `Exception` 保持 500；审查整改补齐 4 个异常处理器 `-> JSONResponse` 返回类型标注（无行为变化） |
| `src/core/deps.py` | 修改 | 删除旧版 `get_current_user` 实现，改为 `from src.core.auth import get_current_user` 统一委托，保持既有导入路径可用；`PageParams` 不变 |
| `src/main.py` | 修改 | `create_app()` 中 FastAPI 实例挂应用级依赖 `dependencies=[Depends(authenticate_request)]`；`/health` 路由返回 `{"status": "ok"}`；保留中间件、异常处理器与路由注册 |
| `src/modules/user/api.py` | 修改 | 7 个接口权限声明（`GET /users/me` 仅登录，无权限码）；`/users/me` 改为 `CurrentUserRead` 返回当前用户 + 角色 + 权限集合 |
| `src/modules/user/service.py` | 修改 | 复审整改：`delete_user` 在删除用户前于同一会话/事务内显式清理 `user_roles` 中该 `user_id` 的关联行；删除不存在用户不报错，响应结构不变 |
| `src/modules/user/schema.py` | 修改 | 新增 `RoleBrief`、`CurrentUserRead` |
| `src/modules/role/api.py` | 修改 | 7 个接口权限声明 |
| `src/modules/role/service.py` | 修改 | 审查整改：`delete_role` 在删除角色前于同一事务内显式清理 `role_permissions` 与 `user_roles` 中该 `role_id` 的关联行；删除不存在 id 行为不变 |
| `src/modules/permission/api.py` | 修改 | 6 个接口权限声明 |
| `src/modules/permission/service.py` | 修改 | 审查整改：`delete_permission` 在删除权限前于同一事务内显式清理 `role_permissions` 中该 `permission_id` 的关联行；删除不存在 id 行为不变 |
| `src/modules/provider/api.py` | 修改 | 6 个接口权限声明 |
| `src/modules/model/api.py` | 修改 | 5 个接口权限声明 |
| `src/modules/prompt/api.py` | 修改 | 8 个接口权限声明；发布接口注入当前用户并传 `current_user=user.username` |
| `src/modules/knowledge/api.py` | 修改 | 15 个接口权限声明；上传接口保留 `user: User = Depends(get_current_user)` 并传 `current_user=str(user.id)` |
| `src/modules/tool/api.py` | 修改 | 8 个接口权限声明 |
| `src/modules/agent/api.py` | 修改 | 10 个接口权限声明；发布接口注入当前用户并传 `current_user=user.username` |
| `init_data.py` | 修改 | 46 条权限定义 `PERMISSION_DEFS`、`OPERATOR_PERMISSION_CODES`（19 条）、`ADMIN_CREDENTIALS`/`OPERATOR_CREDENTIALS`、`sync_rbac(db)` 幂等同步、`seed_auth` 兼容入口 |
| `bootstrap_db.py` | 修改 | 情况 2（缺 `alembic_version` 且已有数据）执行 `alembic stamp head` 后运行 `init_data.py`；情况 3（`alembic upgrade head` 成功）运行 `init_data.py` |

说明：`src/modules/auth/api.py` 与 `src/modules/captcha/api.py` 位于公开白名单，不挂权限依赖，本轮未修改。

### 3.2 请求处理管线

1. 请求进入 FastAPI 应用级依赖 `authenticate_request`。
2. 若 `is_public_path(method, path)` 为真（白名单或 `OPTIONS`），直接放行，不解析 token、不查库。
3. 否则通过 `HTTPBearer(auto_error=False)` 依赖读取凭据（兼容 `HTTPAuthorizationCredentials`、`str` 或带 `credentials` 属性的对象），调用 `_resolve_user`：
   - 无 token / `verify_jwt` 失败 / `sub` 非整数 → `UnauthorizedException("未登录或 token 已过期")`
   - 用户不存在 → `UnauthorizedException("用户不存在")`
   - `is_active` 为假 → `UnauthorizedException("账号已被禁用")`
4. `_load_user_with_roles` 使用 `select(User).options(selectinload(User.roles).selectinload(Role.permissions))` 显式预加载，避免异步懒加载；成功后写入 `request.state.current_user`。
5. 命中权限依赖的路由执行 `require_permission(code)` 返回的 `permission_checker`：取 `current_user`，调用 `has_permission`，拒绝抛出 `ForbiddenException`（403）。
6. 异常由 `register_exception_handlers` 注册的处理器统一输出 `{code, message, data}`。

### 3.3 关键实现说明

- **`authenticate_request`**：签名 `(request, credentials=Depends(_optional_bearer_scheme), db=Depends(get_db)) -> User | None`。
- **`get_current_user`**：优先复用 `request.state.current_user`；若请求未经守卫（如测试直接调用），回退使用可选 `OAuth2PasswordBearer(auto_error=False)` 凭据或手动从 `Authorization` 头提取 Bearer token 重新解析；若 `db` 参数缺失（`None` 或 `Depends` 占位）则临时打开 `AsyncSessionLocal()`。
- **`require_permission(code)`**：返回异步依赖函数 `permission_checker`，并写入 `permission_checker.__permission_code__ = code`，供路由覆盖测试读取。
- **公开/非公开路由**：`/health` 与 FastAPI 内置文档路由由全局守卫按白名单放行；不存在的路径不进入业务接口，保持 FastAPI 默认 404（非 401）。

### 3.4 `/users/me` 扩展

- `src/modules/user/schema.py` 新增：
  - `RoleBrief`：`id`、`code`、`name`（`from_attributes=True`）。
  - `CurrentUserRead`：`id`、`username`、`email`、`is_active`、`is_superuser`、`roles: list[RoleBrief]`、`permissions: list[str]`。
- `GET /api/v1/users/me` 仅依赖 `get_current_user`（无权限码），返回：
  - `roles`：当前用户关联角色（`id`/`code`/`name`）；
  - `permissions`：`sorted(collect_permission_codes(current_user))`，即角色实际权限码去重并集的升序列表；超管也返回其角色实际权限码（`admin` 角色绑定 `*`，返回 `["*"]`），前端需结合 `is_superuser` 判定。
- 已核对测试断言：`operator` 返回 19 条排序后的权限码，`admin` 返回 `["*"]`，无角色用户返回 `[]`。

---

## 四、接口权限矩阵落地情况

> 以下路径均为对外完整路径（路由挂在 `/api/v1` 前缀下）。经逐条核对 `src/modules/*/api.py` 中的 `dependencies=[Depends(require_permission("..."))]` 声明，与 `rbac-plan.md` 3.1~3.9 及 `test/test_route_coverage.py` 的期望矩阵**完全一致**：共 73 个接口，72 个带权限码，`/api/v1/users/me` 仅登录。权限码集合 ⊆ 46 条种子权限清单（RC-03、SD-10 验证）。

### 4.1 用户 `/api/v1/users`（8 个，`src/modules/user/api.py`，测试 `test/test_rbac_user.py`）

| # | 方法 | 路径 | 权限码 |
|---:|---|---|---|
| 1 | POST | `/api/v1/users` | `user:create` |
| 2 | GET | `/api/v1/users/search` | `user:list` |
| 3 | GET | `/api/v1/users/me` | 仅登录（无权限码） |
| 4 | GET | `/api/v1/users/{user_id}` | `user:list` |
| 5 | GET | `/api/v1/users` | `user:list` |
| 6 | PUT | `/api/v1/users/{user_id}/roles` | `user:assign` |
| 7 | GET | `/api/v1/users/{user_id}/roles` | `user:list` |
| 8 | DELETE | `/api/v1/users/{user_id}` | `user:delete` |

### 4.2 角色 `/api/v1/roles`（7 个，`src/modules/role/api.py`，测试 `test/test_rbac_role.py`）

| # | 方法 | 路径 | 权限码 |
|---:|---|---|---|
| 9 | GET | `/api/v1/roles/search` | `role:list` |
| 10 | POST | `/api/v1/roles` | `role:create` |
| 11 | GET | `/api/v1/roles/{role_id}` | `role:list` |
| 12 | GET | `/api/v1/roles/` | `role:list` |
| 13 | PUT | `/api/v1/roles/{role_id}` | `role:update` |
| 14 | DELETE | `/api/v1/roles/{role_id}` | `role:delete` |
| 15 | PUT | `/api/v1/roles/{role_id}/permissions` | `role:assign` |

### 4.3 权限 `/api/v1/permissions`（6 个，`src/modules/permission/api.py`，测试 `test/test_rbac_permission.py`）

| # | 方法 | 路径 | 权限码 |
|---:|---|---|---|
| 16 | GET | `/api/v1/permissions/search` | `permission:list` |
| 17 | GET | `/api/v1/permissions/{permission_id}` | `permission:list` |
| 18 | GET | `/api/v1/permissions/` | `permission:list` |
| 19 | POST | `/api/v1/permissions` | `permission:create` |
| 20 | PUT | `/api/v1/permissions/{permission_id}` | `permission:update` |
| 21 | DELETE | `/api/v1/permissions/{permission_id}` | `permission:delete` |

### 4.4 模型供应商 `/api/v1/providers`（6 个，`src/modules/provider/api.py`，测试 `test/test_rbac_provider.py`）

| # | 方法 | 路径 | 权限码 |
|---:|---|---|---|
| 22 | POST | `/api/v1/providers` | `provider:create` |
| 23 | GET | `/api/v1/providers` | `provider:list` |
| 24 | GET | `/api/v1/providers/{provider_id}` | `provider:list` |
| 25 | PUT | `/api/v1/providers/{provider_id}` | `provider:update` |
| 26 | DELETE | `/api/v1/providers/{provider_id}` | `provider:delete` |
| 27 | POST | `/api/v1/providers/{provider_id}/test` | `provider:test` |

### 4.5 模型 `/api/v1/models`（5 个，`src/modules/model/api.py`，测试 `test/test_rbac_model.py`）

| # | 方法 | 路径 | 权限码 |
|---:|---|---|---|
| 28 | POST | `/api/v1/models` | `model:create` |
| 29 | GET | `/api/v1/models` | `model:list` |
| 30 | GET | `/api/v1/models/{model_id}` | `model:list` |
| 31 | PUT | `/api/v1/models/{model_id}` | `model:update` |
| 32 | DELETE | `/api/v1/models/{model_id}` | `model:delete` |

### 4.6 Prompt `/api/v1/prompts`（8 个，`src/modules/prompt/api.py`，测试 `test/test_rbac_prompt.py`）

| # | 方法 | 路径 | 权限码 |
|---:|---|---|---|
| 33 | POST | `/api/v1/prompts` | `prompt:create` |
| 34 | GET | `/api/v1/prompts` | `prompt:list` |
| 35 | GET | `/api/v1/prompts/{prompt_id}` | `prompt:list` |
| 36 | PUT | `/api/v1/prompts/{prompt_id}` | `prompt:update` |
| 37 | DELETE | `/api/v1/prompts/{prompt_id}` | `prompt:delete` |
| 38 | POST | `/api/v1/prompts/{prompt_id}/publish` | `prompt:publish` |
| 39 | GET | `/api/v1/prompts/{prompt_id}/versions` | `prompt:list` |
| 40 | POST | `/api/v1/prompts/{prompt_id}/rollback` | `prompt:publish` |

### 4.7 知识库 `/api/v1/knowledge-bases`（15 个，`src/modules/knowledge/api.py`，测试 `test/test_rbac_knowledge.py`）

| # | 方法 | 路径 | 权限码 |
|---:|---|---|---|
| 41 | POST | `/api/v1/knowledge-bases` | `knowledge:create` |
| 42 | GET | `/api/v1/knowledge-bases` | `knowledge:list` |
| 43 | GET | `/api/v1/knowledge-bases/{kb_id}` | `knowledge:list` |
| 44 | PUT | `/api/v1/knowledge-bases/{kb_id}` | `knowledge:update` |
| 45 | PUT | `/api/v1/knowledge-bases/{kb_id}/config` | `knowledge:update` |
| 46 | DELETE | `/api/v1/knowledge-bases/{kb_id}` | `knowledge:delete` |
| 47 | POST | `/api/v1/knowledge-bases/{kb_id}/documents` | `knowledge:upload` |
| 48 | GET | `/api/v1/knowledge-bases/{kb_id}/documents` | `knowledge:list` |
| 49 | DELETE | `/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}` | `knowledge:delete` |
| 50 | POST | `/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/retry` | `knowledge:update` |
| 51 | GET | `/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/segments` | `knowledge:list` |
| 52 | GET | `/api/v1/knowledge-bases/{kb_id}/segments` | `knowledge:list` |
| 53 | PUT | `/api/v1/knowledge-bases/{kb_id}/segments/{seg_id}` | `knowledge:update` |
| 54 | DELETE | `/api/v1/knowledge-bases/{kb_id}/segments/{seg_id}` | `knowledge:delete` |
| 55 | POST | `/api/v1/knowledge-bases/{kb_id}/retrieval-test` | `knowledge:test` |

### 4.8 工具 `/api/v1/tools`（8 个，`src/modules/tool/api.py`，测试 `test/test_rbac_tool.py`）

| # | 方法 | 路径 | 权限码 |
|---:|---|---|---|
| 56 | POST | `/api/v1/tools` | `tool:create` |
| 57 | GET | `/api/v1/tools` | `tool:list` |
| 58 | GET | `/api/v1/tools/{tool_id}` | `tool:list` |
| 59 | PUT | `/api/v1/tools/{tool_id}` | `tool:update` |
| 60 | DELETE | `/api/v1/tools/{tool_id}` | `tool:delete` |
| 61 | POST | `/api/v1/tools/{tool_id}/enable` | `tool:update` |
| 62 | POST | `/api/v1/tools/{tool_id}/disable` | `tool:update` |
| 63 | POST | `/api/v1/tools/{tool_id}/test` | `tool:test` |

### 4.9 Agent `/api/v1/agents`（10 个，`src/modules/agent/api.py`，测试 `test/test_rbac_agent.py`）

| # | 方法 | 路径 | 权限码 |
|---:|---|---|---|
| 64 | POST | `/api/v1/agents` | `agent:create` |
| 65 | GET | `/api/v1/agents` | `agent:list` |
| 66 | GET | `/api/v1/agents/{agent_id}` | `agent:list` |
| 67 | PUT | `/api/v1/agents/{agent_id}` | `agent:update` |
| 68 | DELETE | `/api/v1/agents/{agent_id}` | `agent:delete` |
| 69 | POST | `/api/v1/agents/{agent_id}/start` | `agent:control` |
| 70 | POST | `/api/v1/agents/{agent_id}/stop` | `agent:control` |
| 71 | POST | `/api/v1/agents/{agent_id}/publish` | `agent:publish` |
| 72 | GET | `/api/v1/agents/{agent_id}/versions` | `agent:list` |
| 73 | POST | `/api/v1/agents/{agent_id}/rollback` | `agent:publish` |

### 4.10 公开接口与非业务路由

| 方法 | 路径 | 权限要求 | 说明 |
|---|---|---|---|
| GET / POST | `/api/v1/captcha` | 公开 | 验证码获取/校验 |
| POST | `/api/v1/auth/login` | 公开 | 登录，业务码 10001~10004 保持 HTTP 200 |
| GET | `/health` | 公开 | 返回 `{"status": "ok"}` |
| GET | `/docs`、`/docs/oauth2-redirect`、`/redoc`、`/openapi.json` | 公开 | FastAPI 文档 |
| OPTIONS | 任意路径 | 不要求登录 | `is_public_path` 对任意 `OPTIONS` 直接放行（未注册路径仍为 404），预检由 CORS 处理 |

### 4.11 统计与核对结论

| 模块 | 接口数 | 带权限码接口数 | 种子权限码覆盖 |
|---|---:|---:|---|
| 用户 | 8 | 7 | `user:list`、`user:create`、`user:delete`、`user:assign` |
| 角色 | 7 | 7 | `role:list`、`role:create`、`role:update`、`role:delete`、`role:assign` |
| 权限 | 6 | 6 | `permission:list`、`permission:create`、`permission:update`、`permission:delete` |
| 模型供应商 | 6 | 6 | `provider:list`、`provider:create`、`provider:update`、`provider:delete`、`provider:test` |
| 模型 | 5 | 5 | `model:list`、`model:create`、`model:update`、`model:delete` |
| Prompt | 8 | 8 | `prompt:list`、`prompt:create`、`prompt:update`、`prompt:delete`、`prompt:publish` |
| 知识库 | 15 | 15 | `knowledge:list`、`knowledge:create`、`knowledge:update`、`knowledge:delete`、`knowledge:upload`、`knowledge:test` |
| 工具 | 8 | 8 | `tool:list`、`tool:create`、`tool:update`、`tool:delete`、`tool:test` |
| Agent | 10 | 10 | `agent:list`、`agent:create`、`agent:update`、`agent:delete`、`agent:control`、`agent:publish` |
| **合计** | **73** | **72** | 矩阵使用 44 个权限码（46 条种子中 `user:update` 预留未使用、`*` 仅绑定 admin 角色） |

> 说明：矩阵中出现的不同权限码计数为：用户 4 + 角色 5 + 权限 4 + 供应商 5 + 模型 4 + Prompt 5 + 知识库 6 + 工具 5 + Agent 6 = 44；与 46 条种子清单的差集为 `user:update`（预留）与 `*`（全局通配，种子中定义但不作为任何接口的 required 权限码）。RC-03、SD-10 测试已验证“矩阵权限码 ⊆ 46 条种子权限码”。

---

## 五、种子数据与升级

### 5.1 权限种子（46 条，`init_data.py::PERMISSION_DEFS`）

按 `code` 唯一键幂等 upsert（存在则更新 `name`/`description`，不存在则新增），定义如下（`code` 与数量经 SD-10 校验）：

| 分类 | 数量 | 权限码 |
|---|---:|---|
| 系统管理 | 14 | `user:list`、`user:create`、`user:update`（预留，当前无接口）、`user:delete`、`user:assign`、`role:list`、`role:create`、`role:update`、`role:delete`、`role:assign`、`permission:list`、`permission:create`、`permission:update`、`permission:delete` |
| 模型供应商 | 5 | `provider:list`、`provider:create`、`provider:update`、`provider:delete`、`provider:test` |
| 模型 | 4 | `model:list`、`model:create`、`model:update`、`model:delete` |
| Prompt | 5 | `prompt:list`、`prompt:create`、`prompt:update`、`prompt:delete`、`prompt:publish` |
| 知识库 | 6 | `knowledge:list`、`knowledge:create`、`knowledge:update`、`knowledge:delete`、`knowledge:upload`、`knowledge:test` |
| 工具 | 5 | `tool:list`、`tool:create`、`tool:update`、`tool:delete`、`tool:test` |
| Agent | 6 | `agent:list`、`agent:create`、`agent:update`、`agent:delete`、`agent:control`、`agent:publish` |
| 通配 | 1 | `*` |
| **合计** | **46** | |

保留兼容别名 `PERM_DEFS = PERMISSION_DEFS`。

### 5.2 内置角色与绑定

- `ROLE_DEFS`：`admin`（管理员）、`operator`（运营人员）。
- 绑定覆盖（每次同步重置内置角色绑定，**仅内置角色**，自定义角色及其绑定不受影响）：
  - `admin` → `{*}`（1 条）
  - `operator` → 19 条（`init_data.py::OPERATOR_PERMISSION_CODES`）：
    `agent:list`、`agent:create`、`agent:update`、`agent:control`、`agent:publish`、`model:list`、`provider:list`、`prompt:list`、`prompt:create`、`prompt:update`、`prompt:publish`、`knowledge:list`、`knowledge:create`、`knowledge:update`、`knowledge:upload`、`knowledge:test`、`tool:list`、`tool:update`、`tool:test`
  - 不含任何 `:delete` 与系统管理权限。

### 5.3 内置账号保障

- `admin`（`admin / 123456`，`admin@example.com`）：不存在则创建（`is_superuser=True`、`is_active=True`）；已存在则确保 `is_superuser=True`、`is_active=True`，并确保关联 `admin` 角色；**不重置密码**。
- `operator`（`operator / 123456`，`operator@example.com`）：不存在则创建（`is_superuser=False`、`is_active=True`）；已存在则确保 `is_active=True` 且关联 `operator` 角色；**不重置密码、不覆盖 `is_superuser`**。
- 新建内置账号前通过 `_ensure_email_available` 检查固定邮箱是否被其他用户名占用，冲突时抛出 `RuntimeError`（消息含冲突用户名与人工处理提示）。

### 5.4 幂等同步逻辑（`sync_rbac(db)`，6 步）

1. 权限 upsert（仅查询/更新 `PERMISSION_DEFS` 中 46 个 code；旧权限行保留不删除）。
2. 内置角色 upsert（`admin`/`operator`）。
3. 内置角色绑定覆盖：计算目标绑定与现有绑定差集，删除多余、插入缺失（仅 `admin`/`operator`）。
4. `admin` 账号保障。
5. `operator` 演示账号保障。
6. 输出同步统计日志（权限新增/更新/跳过、角色、绑定增删数、账号变更状态）。

`seed_auth(db)` 保留为 `sync_rbac(db)` 的兼容入口。RBAC 同步不再被 `if await _count(db, User): return` 跳过；业务演示数据种子（供应商/模型/Prompt/知识库/工具/Agent）继续按“表非空则跳过”。

### 5.5 旧库升级与兼容

- **旧权限保留**：旧 12 条权限（含旧 `agent:*`、`knowledge:*` 等通配）不删除；同步后内置角色不再引用它们；旧通配权限若被自定义角色绑定，仍按 `模块:*` 规则生效。
- **自定义角色隔离**：同步仅对 `admin`/`operator` 计算绑定差集，自定义角色、其权限绑定及用户关联不受影响（SD-06）。
- **内置角色被篡改**：手工给 `operator` 增加 `agent:delete` 或给 `admin` 增加非 `*` 权限后再次同步，会恢复到定义清单（SD-07）。
- **旧库升级结果**（SD-03/SD-04）：补齐 46 条新权限（旧 5 条旧通配保留，权限行共 51）、`admin` 仅绑定 `*`、`operator` 绑定 19 条、业务行数不变、新增 `operator` 账号且 `operator/123456` 可登录，`/users/me` 返回 19 条权限。
- **已存在 admin 修复**（SD-05）：已有 `admin` 被设为非超管或缺失 `admin` 角色时，同步后恢复 `is_superuser=True`、`is_active=True` 并关联 `admin` 角色，密码不变。

### 5.6 `bootstrap_db.py` 调整

| 情况 | 调整前 | 调整后（当前代码） |
|---|---|---|
| 情况 1：数据库文件不存在 | `init_data.py` → `alembic stamp head` | 保持不变 |
| 情况 2：缺 `alembic_version` 表 | 有数据时仅 `stamp head` 后返回，不执行 `init_data.py` | 无数据 → 保持 `build_fresh()`；已有数据 → `alembic stamp head` 后执行 `init_data.py`（幂等同步 RBAC） |
| 情况 3：正常升级 | `alembic upgrade head` 成功后直接返回 | 成功后执行 `init_data.py`，再报告“数据库已是最新版本” |
| 情况 4：升级失败 | 备份旧库后重建 | 保持不变（`rebuild_from_backup()`） |

失败传播：情况 2/3 中 `init_data.py` 失败时 `subprocess.CalledProcessError` 向上传播（不静默成功）；脚本入口捕获后输出“[错误] 命令执行失败”并以退出码 1 退出。审查整改补充 3 个回归用例验证该行为（见 6.4 节与单元测试报告 7.4）。

### 5.7 `start.bat`

按计划不修改，保持 GBK 编码与 CRLF 换行；启动流程通过 `bootstrap_db.py` 的上述调整实现已有库自动同步。经 `git status` 核对，工作区中 `start.bat` 无改动；其编码与换行未在本轮由自动化测试验证（单元测试报告未涉及 `start.bat`）。

---

## 六、测试结果摘要

> 详细用例清单、逐 API 覆盖表与执行输出见 `docs/reports/rbac-unit-test-report.md`；本节仅摘要。

### 6.1 执行命令与结果

测试环境（引自单元测试报告）：Windows 11 Home China，Python 3.15.3（`.venv/Scripts/python.exe`），pytest 9.0.2、pytest-asyncio 1.3.0、FastAPI 0.135.1、httpx 0.28.1、SQLAlchemy 2.0.48、aiosqlite 0.22.1、Pydantic 2.14.4、fakeredis 2.39.0。

| 命令 | 结果 |
|---|---|
| `.venv/Scripts/python.exe -m pytest test/test_permission.py test/test_auth_guard.py test/test_route_coverage.py test/test_seed_rbac.py test/test_rbac_*.py -v` | **489 passed**（exit code 0，61.45s） |
| `.venv/Scripts/python.exe -m pytest -q`（全量回归） | **2 failed, 496 passed**（exit code 1，89.52s；2 个失败均为既有失败） |

本报告修订阶段另执行 `pytest --collect-only -q` 对上述 13 个测试文件核对，收集结果为 **489 tests collected**，与单元测试报告（整改后最终复测）一致。

### 6.2 分文件统计

| 测试文件 | 用例数 | 通过 | 失败 | 覆盖重点 |
|---|---:|---:|---:|---|
| `test/test_permission.py` | 15 | 15 | 0 | MAT-01~MAT-12 + 去重、未加载关系、None 用户边界 |
| `test/test_auth_guard.py` | 41 | 41 | 0 | AG-01~AG-12 + AU-01~AU-13（含参数化展开） |
| `test/test_route_coverage.py` | 11 | 11 | 0 | RC-01~RC-08（矩阵比对、反向验证、尾斜杠、白名单精确性；RC-08 断言已收紧） |
| `test/test_seed_rbac.py` | 17 | 17 | 0 | SD-01~SD-10 + T-01 + bootstrap `init_data.py` 失败传播/非零退出 |
| `test/test_rbac_user.py` | 43 | 43 | 0 | 用户 8 接口通用 4 类（`/users/me` 3 类）+ 12 个业务用例（含默认 SQLite 删除用户 `user_roles` 清理与 id 复用） |
| `test/test_rbac_role.py` | 40 | 40 | 0 | 角色 7 接口通用 4 类 + 12 个业务/级联用例（含默认 SQLite 关联清理与 id 复用） |
| `test/test_rbac_permission.py` | 36 | 36 | 0 | 权限 6 接口通用 4 类 + 12 个业务/级联用例（含默认 SQLite 关联清理） |
| `test/test_rbac_provider.py` | 37 | 37 | 0 | 供应商 6 接口通用 4 类 + 13 个业务/级联用例 |
| `test/test_rbac_model.py` | 32 | 32 | 0 | 模型 5 接口通用 4 类 + 12 个业务用例 |
| `test/test_rbac_prompt.py` | 43 | 43 | 0 | Prompt 8 接口通用 4 类 + 11 个业务用例 |
| `test/test_rbac_knowledge.py` | 74 | 74 | 0 | 知识库 15 接口通用 4 类 + 14 个业务用例（MinIO mock） |
| `test/test_rbac_tool.py` | 47 | 47 | 0 | 工具 8 接口通用 4 类 + 15 个业务用例 |
| `test/test_rbac_agent.py` | 53 | 53 | 0 | Agent 10 接口通用 4 类 + 13 个业务用例 |
| **合计** | **489** | **489** | **0** | |

测试基础设施：`test/conftest.py`（模板库与临时库复制、`session_factory`、`app`、`fake_redis`、`client`、`admin`/`operator`/`outsider`、`business`、`fk_session_factory`、`chenguang.db` 哈希守护）、`test/helpers.py`（用户/角色/权限构造、token 签发、`make_client`、业务演示数据）、`test/api_utils.py`（`EndpointCase`、统一错误/成功断言、按权限码创建单权限用户）。

### 6.3 73/73 接口覆盖

- 每个业务接口至少覆盖 4 类：无 token → 401、仅含无关权限 `unrelated:probe` 的自定义角色 → 403、`admin` 成功、仅含该接口权限码的自定义角色成功；`/users/me` 为 3 类（无 token 401、`admin` 成功、无权限自定义角色仅登录成功）。
- 逐 API 覆盖表见单元测试报告第四章（73 行），与第四章矩阵逐条对应，全部“通过”。
- 审查整改新增 6 个回归用例并收紧 1 个断言：角色删除默认 SQLite 关联清理与 id 复用防泄漏（`test_rl11_default_sqlite_delete_role_clears_associations_and_prevents_id_reuse_leak`）、权限删除默认 SQLite 关联清理并立即 403（`test_pm09_default_sqlite_delete_bound_permission_clears_bindings_and_revokes_access`）、用户删除默认 SQLite `user_roles` 清理与 id 复用防泄漏（`test_us14_default_sqlite_delete_user_clears_user_roles_and_prevents_id_reuse_leak`）、bootstrap 情况 2/3 `init_data.py` 失败传播 2 个用例、脚本入口非零退出 1 个用例、RC-08 严格断言（非白名单已注册路径 401、未注册路径 404）。详见单元测试报告 7.4。

### 6.4 专项用例（MAT / AG / AU / RC / SD）

| 用例组 | 编号范围 | 文件 | 关键结论 |
|---|---|---|---|
| 权限匹配 | MAT-01~MAT-12 | `test/test_permission.py` | 超管、`*`、精确、模块通配、大小写/前缀/子串拒绝、多角色并集、空集合、权限变更实时生效全部通过 |
| 认证守卫 | AG-01~AG-12 | `test/test_auth_guard.py` | 401/403 统一格式无 `detail`、白名单/文档/OPTIONS/404、401 优先于 403、403 不破坏登录态、白名单忽略无效头 |
| 认证与验证码 | AU-01~AU-13 | `test/test_auth_guard.py` | 验证码 TTL/一次性、登录业务码 10001~10004 且 HTTP 200、禁用用户旧 token 401、JWT 不含权限字段且有效期约 30 分钟 |
| 路由覆盖 | RC-01~RC-08 | `test/test_route_coverage.py` | 矩阵 73 项完全一致、权限码 ⊆ 46 种子、无 token 全部 401、反向验证可捕获未声明权限路由、`/users/me` 不被 `/{user_id}` 遮蔽、白名单无前缀通配；RC-08 已收紧为“已注册非白名单路径 401、未注册路径 404” |
| 种子与升级 | SD-01~SD-10 + T-01 | `test/test_seed_rbac.py` | 全新库/幂等/旧库升级/账号保障/自定义角色隔离/绑定重置/`bootstrap_db` 情况 2/3/清单一致性/测试不污染根库全部通过；补充 bootstrap 情况 2/3 中 `init_data.py` 失败传播与脚本入口退出码 1 用例 |

级联与关联清理补充验证：
- 启用外键的隔离测试库：`test_rl11_fk_on_delete_role_clears_join_tables`、`test_pm09_fk_on_delete_permission_clears_role_bindings`、`test_pr11_fk_on_delete_prompt_cascades_versions`、`test_pv09_fk_on_delete_provider_cascades_models_and_nulls_agent` 均通过。
- 默认 SQLite（`PRAGMA foreign_keys=OFF`）：角色/权限/用户删除由服务层在同一事务内显式清理 `role_permissions` / `user_roles` 关联行；新增用例验证关联行为 0 且新角色/新用户复用同 id 不继承旧权限或旧角色（US-14：新用户 `/users/me` 的 roles/permissions 为空、访问 `/users/search` 返回 403）、删除已绑定权限后持有该权限的用户下一次请求立即 403。知识库/文档/分段与 Agent/版本依赖 ORM `cascade="all, delete-orphan"` 删除子记录（KN-11、AB-11 通过）；Prompt 版本在 FK 开启时由数据库级联删除。

### 6.5 全量回归与既有失败

全量 `pytest -q`：496 通过 = 本次新增 489 通过 + 既有测试 7 通过；2 个失败均为既有失败，未修改现有测试：

| 既有失败 | 根因 |
|---|---|
| `test/test_jwt.py::test_my_token` | 测试内置硬编码 JWT `exp=1773754926`（2026-03）在测试日期 2026-12-20 已过期，`verify_jwt` 抛出“token已经过期” |
| `test/test_file_uploader.py::test_upload` | 尝试连接 `localhost:9000` MinIO 并上传硬编码本机路径，本地未启动 MinIO 导致连接被拒绝 |

### 6.6 测试隔离

- 会话级 autouse `guard_real_database` 与 `test_t01_tests_do_not_touch_root_chenguang_db` 校验项目根 `chenguang.db` 哈希：执行前后均为 114688 字节，SHA-256 `00d05991ca5c9e3e79cd5a894de5464f980bdbbbca837d40047e321ff4afd7de` 未变化；根目录无 `chenguang.db.bak_*` 残留。
- 每个测试复制临时 SQLite 模板库并创建独立异步引擎；通过 `app.dependency_overrides[get_db]` 注入测试会话；独立 fakeredis；`ASGITransport` 不触发 lifespan（不连接 MinIO、不 dispose 全局引擎）。
- `test/test_rbac_knowledge.py` 用 `monkeypatch` 替换 `src.modules.knowledge.service.upload_file/delete_object`，未发起真实外部网络请求。

---

## 七、开发过程记录

| 阶段 | 执行子智能体（定义文件） | 主要产物 / 结论 |
|---|---|---|
| 设计依据 | 既有设计文档 | `docs/design/plans/*.md`、`docs/design/db/数据库设计报告.md` |
| 模块开发 | `rongchuang-code-development-agent`（`.claude/agents/rongchuang-code-development-agent.md`） | 新增 `src/core/auth.py`；修改 `exceptions.py`、`deps.py`、`main.py`、9 个模块 `api.py`、`user/schema.py`、`init_data.py`、`bootstrap_db.py` |
| 单元测试 | `rongchuang-test-agent`（`.claude/agents/rongchuang-test-agent.md`） | 新增 13 个测试文件与 `conftest.py`、`helpers.py`、`api_utils.py`；生成 `docs/reports/rbac-unit-test-report.md` |
| 缺陷反馈 | 测试子智能体首轮执行 | 发现 2 处实现与设计不一致：`POST /api/v1/prompts/{prompt_id}/publish` 与 `POST /api/v1/agents/{agent_id}/publish` 未写入版本快照 `published_by`（期望为当前登录用户名，实际为 `None`），对应 `test_pr08_publish_records_published_by_current_user`、`test_ab08_publish_records_published_by_current_user` 失败；未削弱断言，如实上报 |
| 缺陷修复 | 开发子智能体 | 按 `prompt-plan.md`、`agent-plan.md` 在 `publish_prompt`、`publish_agent` 注入 `get_current_user` 并调用 `svc.publish(..., current_user=user.username)`；回滚接口保持原状 |
| 首轮复测 | 测试子智能体 | 两个用例通过；Prompt 43/43、Agent 53/53；首轮 483/483 通过，全量回归仅剩 2 个既有失败 |
| 第一轮双智能体审查 | `AI-Review-Agent` 与 `My-Review-Agent`（项目审核流程） | 两个审查子智能体均通过；My 审查提出重要备注：默认 SQLite 外键未开启导致删除角色/权限时关联行残留，SQLite 复用 rowid 可能使新角色/新用户继承旧关联造成权限泄漏；同时指出报告个别措辞不准确 |
| 第一轮审查整改 | 用户确认“本轮修复”后，开发子智能体实施代码整改、测试子智能体补充回归 | `RoleService.delete_role` 显式清理 `role_permissions`/`user_roles`；`PermissionService.delete_permission` 显式清理 `role_permissions`；`exceptions.py` 补齐 `-> JSONResponse` 标注；`auth.py` 补注释（无行为变化）；未启用全局 `PRAGMA foreign_keys`，未改表结构，历史孤儿关联行不清理 |
| 第一轮整改复测 | 测试子智能体 | 新增 5 个回归用例并收紧 RC-08 断言；第一轮整改后 488/488 通过（role 40、permission(API) 36、seed_rbac 17），全量 495 passed / 2 failed（均为既有失败） |
| 第二轮复审 | `AI-Review-Agent` 与 `My-Review-Agent` | AI 审查通过；My 审查因“删除用户未清理 `user_roles`、id 复用继承旧角色权限”判不通过（与角色/权限删除同一根因） |
| 第二轮整改 | 开发子智能体实施最小修复、测试子智能体补充回归 | `UserService.delete_user` 删除用户前在同一会话/事务内显式清理 `user_roles` 中该 `user_id` 的关联行；新增 US-14 用例（默认 SQLite 删除带 admin 角色用户后关联行为 0；新用户复用同 id 后 `/users/me` 的 roles/permissions 为空、访问 `/users/search` 返回 403）；未启用全局 `PRAGMA foreign_keys`，响应结构不变，历史孤儿关联行不清理 |
| 最终复测 | 测试子智能体 | 最终 489/489 通过（user 43、role 40、permission(API) 36、seed_rbac 17 等）；全量 496 passed / 2 failed（均为既有失败）；根 `chenguang.db` 哈希未变 |
| 文档编写与修订 | `rongchuang-code-document-agent`（`.claude/agents/rongchuang-code-document-agent.md`） | 本报告（已按两轮审查整改后的代码、测试与单元测试报告同步修订） |

---

## 八、与设计文档的差异及已知限制

### 8.1 实现细节与设计描述的差异（经代码核对）

| # | 设计描述 | 实际实现 | 影响评估 |
|---:|---|---|---|
| 1 | `src/core/deps.py` 的 `get_current_user` 委托 `core/auth.py` 同名函数 | 已委托（re-export），但函数签名由旧版 `(token=Depends(oauth2_scheme), db=Depends(get_db))` 变为 `(request, token=Depends(_optional_oauth2_scheme), db=Depends(get_db))`，并增加 `request.state.current_user` 复用与未经过守卫时的回退解析；`db` 为 `None`/`Depends` 占位时临时打开 `AsyncSessionLocal()` | 既有 `from src.core.deps import get_current_user` 导入路径仍可用；仓库内 5 处调用（`user/me`、知识库上传、Prompt 发布、Agent 发布、`permission_checker` 内部）均为 `Depends` 注入，已核对无直接函数调用受影响 |
| 2 | 计划 4.2：守卫用 `db.get(User, user_id)`，依赖 `lazy="selectin"` 预加载；若未预加载则在查询时显式 `selectinload` | 实际直接使用 `_load_user_with_roles`：`select(User).options(selectinload(User.roles).selectinload(Role.permissions))` 显式预加载 | 符合计划第 4.2 节第 4 点（允许显式 `selectinload`）；`User.roles`/`Role.permissions` 的 `lazy="selectin"` 配置仍保留，无行为差异 |
| 3 | 计划 Task 2 Interfaces：`authenticate_request(request, credentials: HTTPAuthorizationCredentials / None, db)`；Task 2 Step 2 要求“Bearer 提取使用 `auto_error=False` 的凭据依赖” | `HTTPBearer(auto_error=False)` 依赖的凭据类型扩展为兼容 `HTTPAuthorizationCredentials`、`str`、`None`（并兼容带 `credentials` 属性对象）；`get_current_user` 使用独立的可选 `OAuth2PasswordBearer(auto_error=False)`，未复用 `src/utils/jwt_utils.py` 中 `auto_error=True` 的 `oauth2_scheme` | `auto_error=False` 符合计划要求；类型扩展为兼容不同调用方式与测试直接调用，缺失/格式错误凭据统一由守卫抛 401 统一格式 |
| 4 | 计划：`OPTIONS` 预检由 CORS 处理，不要求登录 | `is_public_path` 对任意 `OPTIONS` 请求直接返回 `True` | 与设计一致（实现方式为白名单函数统一放行），AG-07 验证 CORS 预检返回 200 |
| 5 | 计划：未注册路径返回 404，不得被守卫改成 401 | 状态码保持 FastAPI 默认 404；响应体为 FastAPI 默认 `{"detail":"Not Found"}`，未包装为 `{code,message,data}` | 设计只约束 401/403 的统一响应格式；AG-08 仅断言状态码 404。若需 404 也统一格式，需另立需求 |
| 6 | 计划 `init_data.py`：以 46 条替换 `PERM_DEFS` 并移除旧 12 条定义 | 已以 `PERMISSION_DEFS` 定义 46 条，保留 `PERM_DEFS = PERMISSION_DEFS` 兼容别名；`seed_auth` 保留为 `sync_rbac` 兼容入口（计划允许） | 无行为差异，兼容旧引用 |
| 7 | 计划 4.4：仅 `GET /users/me` 扩展 Schema 与 401/403 新响应；不修改其他接口 Schema | 实际除 `/users/me` 的 `CurrentUserRead` 外，Prompt/Agent 发布接口与知识库上传接口保留/增加 `get_current_user` 参数注入，但不改变请求/响应 Schema | 与设计一致；发布人 `published_by` 用例随修复通过 |
| 8 | 数据库设计：`role_permissions`、`user_roles` 通过 `ON DELETE CASCADE` 随角色/权限/用户删除清理 | SQLite 默认未开启 `PRAGMA foreign_keys`，级联不生效；审查整改后在 `RoleService.delete_role`（删除前清理 `role_permissions`、`user_roles`）、`PermissionService.delete_permission`（删除前清理 `role_permissions`）与 `UserService.delete_user`（删除前清理 `user_roles`）中于同一事务内显式清理关联行 | 未改表结构；修复默认 SQLite 下关联残留及 rowid 复用导致新角色/新用户继承旧关联的权限泄漏风险；历史遗留孤儿关联行不清理；Prompt 版本仍依赖外键开启时的数据库级联 |

### 8.2 已知限制与遗留风险

| # | 事项 | 说明 | 来源/证据 | 处置/影响 |
|---:|---|---|---|---|
| 1 | 已有同名 `operator` 超管账号不被降权 | 同步对已存在的 `operator` 仅确保 `is_active=True` 与关联 `operator` 角色，不覆盖 `is_superuser` | `init_data.py` 第 5 步；`seed-data-plan.md` 风险表 | 设计已记录；需强制修正时人工处理或后续需求明确 |
| 2 | 固定邮箱冲突时同步报错 | 新建 `admin`/`operator` 前检查 `admin@example.com`/`operator@example.com` 是否被其他用户名占用，冲突抛 `RuntimeError` 并提示人工处理 | `init_data.py::_ensure_email_available`；`seed-data-plan.md` 2.5 节“错误与边界” | 同步中断，需人工处理邮箱冲突后重试 |
| 3 | `init_data.py` 业务种子修改模块级定义 | `seed_knowledge` 对 `KNOWLEDGE_DEFS` 字典执行 `pop("documents")`，对每个文档字典执行 `pop("segments")`；`seed_agents` 对 `AGENT_DEFS` 执行 `pop("model_idx")`；同一进程对第二个全新库再次执行会因键缺失抛 `KeyError` | 单元测试报告 7.3 第 1 条；`init_data.py` 代码核对 | 单进程单次初始化不受影响；测试通过 `copy.deepcopy` 隔离。后续可改为不修改原定义的写法 |
| 4 | SQLite 默认未开启外键与历史孤儿关联行 | `src/infra/database.py` 未设置 `PRAGMA foreign_keys=ON`，全局外键级联仍未开启。删除角色/权限/用户现均由服务层在同一事务内显式清理 `role_permissions` / `user_roles` 关联行（`RoleService.delete_role`、`PermissionService.delete_permission`、`UserService.delete_user`），默认 SQLite 下新增删除不再残留，且新角色/新用户复用同 id 不会继承旧权限或旧角色（RL-11、PM-09、US-14 回归用例验证）；知识库/文档/分段与 Agent/版本依赖 ORM `cascade="all, delete-orphan"` 删除子记录；Prompt 版本在 FK 开启时由数据库级联删除。**历史遗留孤儿关联行**（此前删除角色/权限/用户留下的、指向已删除 id 的行）本轮不一次性清理 | 单元测试报告 5.4 更正与 7.4；`src/modules/role/service.py`、`src/modules/permission/service.py`、`src/modules/user/service.py`；`fk_session_factory` 仅在测试库开启外键验证级联 | 今后删除角色/权限/用户已安全；若历史库存在孤儿关联行，新建角色/用户若复用被删除的最大 rowid 仍可能继承历史关联，建议升级时检查清理或评估开启 `PRAGMA foreign_keys=ON` / 一次性清理脚本 |
| 5 | `KnowledgeService.retrieval_test` 未实现 | 现有实现为 `# TODO 待实现`，返回 `None`；知识库接口测试只验证权限控制与 HTTP 200/响应结构，不对检索结果内容断言 | `src/modules/knowledge/service.py`；单元测试报告 4.7 第 55 行、7.3 第 4 条 | 既有业务遗留项，非本轮授权范围 |
| 6 | `RoleService` 既有异常码写法 | `create_role`（按 `code` 判重，消息含 `code` 与 `name`）、`get_role`/`update_role`/`assign_permissions`（`角色 {id} 不存在`）以及 `assign_permissions`（无效权限 ID）均以字符串消息作为 `BizException` 的 `code`（响应形如 `{"code":"...","message":"业务异常"}`），HTTP 200 | `src/modules/role/service.py`；单元测试报告 7.3 第 2 条 | 既有业务实现，异常码形态本轮未改（本轮仅按审查整改修改了 `delete_role` 的关联清理）；测试仅断言 HTTP 200、非 200 业务码且数据未变更 |
| 7 | 前端权限接入未在本轮范围 | `frontend-permission-plan.md` 中的菜单/路由/按钮权限控制、403 页面、`AuthGuard` 升级等未实现；前端仍只基于本地 token 判断登录 | 任务范围；仓库 `app/` 未在本轮修改 | 后端已提供 `/users/me` 的 `is_superuser`/`roles`/`permissions` 与真实 401/403 状态码，可供前端后续接入 |
| 8 | 401/403 之外的错误格式不统一 | 参数校验 422、路由 404、方法不允许 405 等仍为 FastAPI 默认格式 | `src/core/exceptions.py` 仅注册 `BizException`、`UnauthorizedException`、`ForbiddenException`、`Exception` | 设计仅约束 401/403，未在 8.1 之外扩大范围；如需统一需另立需求 |
| 9 | 每次请求实时查库 | 权限不缓存、不写入 JWT，权限变更实时生效 | `src/core/auth.py`；`rbac-plan.md` Global Constraints | 为设计明确要求，带来每请求两次关联查询（`roles`、`permissions`）；高并发下可评估缓存策略 |
| 10 | 测试环境 Python 版本与计划不一致 | 单元测试报告记录运行环境 Python 3.15.3；`rbac-plan.md` / `CLAUDE.md` 写 Python 3.13 | 单元测试报告 1.1 节；文档核对 | 仅记录，不影响功能结论；建议统一文档或环境说明 |
| 11 | 全量测试存在 2 个既有失败 | `test_jwt.py::test_my_token`（硬编码 token 过期）、`test_file_uploader.py::test_upload`（本地未启动 MinIO 连接被拒） | 单元测试报告 6.3 节 | 未修改现有测试，如实保留 |
| 12 | 文档引用的 PRD 版本不一致 | `rbac-plan.md` Spec 引用 `docs/prd/PROJECT_SPEC_V2.md`，`docs/design/db/数据库设计报告.md` 引用 PRD V3；仓库同时存在 V2 与 V3 | 文档核对 | 本报告并列引用，未擅自统一；建议后续明确唯一上游版本 |
| 13 | `UserService.assign_roles` 的既有实现观察 | 该方法以 `user.roles = role_list` 整体替换用户角色；若调用方会话持有未加载 `roles` 关系的 `User` 实例，该赋值可能触发异步懒加载 | `src/modules/user/service.py::assign_roles`；开发阶段观察 | 属既有实现观察，未改动；未在正常接口/测试路径复现（正常 HTTP 路径下用户经查询加载、`User.roles` 为 `lazy="selectin"`），US-11、US-12 等接口测试全部通过 |

---

## 九、后续建议

1. **前端权限接入**：按 `frontend-permission-plan.md` 接入 `/users/me` 的 `is_superuser`、`roles`、`permissions`，实现菜单/路由/按钮控制与 403 页面；统一处理 HTTP 401（清 token 跳登录）与 403（无权限提示）。
2. **数据库外键配置与历史数据清理**：今后删除角色/权限/用户已分别由 `RoleService.delete_role`、`PermissionService.delete_permission`、`UserService.delete_user` 显式清理关联行；建议进一步评估在 `src/infra/database.py` 为 SQLite 连接事件开启 `PRAGMA foreign_keys=ON`（与 MySQL 行为对齐），并在升级时检查/清理历史遗留的孤儿关联行（指向已删除角色/权限/用户 id 的 `role_permissions`、`user_roles`）；迁移至 MySQL 时核对 `ON DELETE CASCADE` 与 `SET NULL` 行为。
3. **修复 `init_data.py` 业务种子副作用**：移除对模块级定义的 `pop` 修改（仅在复制对象上操作），避免同一进程多次初始化失败。
4. **补齐知识库检索测试实现**：替换 `KnowledgeService.retrieval_test` 的 TODO，并将 KN-12 扩展为结果内容断言。
5. **统一既有业务异常码**：评估 `RoleService` 字符串 `code` 的兼容影响，在后续版本统一为数字业务码并补充测试。
6. **错误响应格式扩展（可选）**：如产品要求 404/405/422 也使用 `{code,message,data}`，补充对应异常处理器与测试，不影响现有 401/403 契约。
7. **测试与环境说明统一**：修复或标注 2 个既有失败测试（过期 JWT 改为动态生成、MinIO 上传使用 skip 或 mock），并统一文档中的 Python 版本与 PRD 版本引用。
8. **性能评估**：在并发场景下评估有效权限集合的查询开销；如引入缓存，需保证角色/权限变更失效策略与“下一次请求立即生效”约束一致。

---

## 附录：事实核对记录

| 核对项 | 核对方式 | 结果 |
|---|---|---|
| 73 个接口路径与权限码 | 逐条比对 `src/modules/*/api.py` 路由装饰器与 `rbac-plan.md` 3.1~3.9、`test/test_route_coverage.py` 期望矩阵 | 完全一致：73 接口、72 权限码、`/users/me` 仅登录 |
| 46 条权限 / operator 19 条 | 核对 `init_data.py::PERMISSION_DEFS`、`OPERATOR_PERMISSION_CODES` 与 `seed-data-plan.md` 2.1/2.2 | 一致 |
| 489 个用例 | 执行 `.venv/Scripts/python.exe -m pytest --collect-only -q`（13 个测试文件） | 收集 489 个，与单元测试报告（整改后最终复测）一致；分文件 15/41/11/17/43/40/36/37/32/43/74/47/53 |
| 角色/权限/用户删除关联清理 | 核对 `src/modules/role/service.py::delete_role`、`src/modules/permission/service.py::delete_permission`、`src/modules/user/service.py::delete_user` 与新增回归用例 | 删除前在同一事务显式清理 `role_permissions`/`user_roles`、`role_permissions`、`user_roles`；未开启全局 `PRAGMA foreign_keys`；历史孤儿行不清理 |
| 异常处理器类型标注 | 核对 `src/core/exceptions.py` | 4 个处理器均有 `-> JSONResponse`，行为不变 |
| bootstrap 失败传播 | 核对 `bootstrap_db.py` 与 `test/test_seed_rbac.py` 新增 3 个用例 | 情况 2/3 `init_data.py` 失败时 `CalledProcessError` 传播，脚本入口退出码 1 |
| `/users/me` 响应字段 | 核对 `src/modules/user/schema.py::CurrentUserRead`/`RoleBrief` 与 `test/test_rbac_user.py` US-06~US-09、US-13、US-14 | 一致 |
| 公开白名单 | 核对 `src/core/auth.py::PUBLIC_PATHS` 与 `test/test_route_coverage.py::EXPECTED_PUBLIC_PATHS` | 一致（8 条方法+路径） |
| 发布人 `published_by` | 核对 `src/modules/prompt/api.py`、`src/modules/agent/api.py` 与 `PromptService.publish`/`AgentService.publish` 参数 | 已传入 `current_user=user.username` |
| `bootstrap_db.py` 情况 2/3 | 核对 `bootstrap_db.py::main` 与 `seed-data-plan.md` 2.4 | 一致：情况 2 有数据时 `stamp` 后 `init_data.py`；情况 3 成功后 `init_data.py` |
| `start.bat` | 核对 `git status`；单元测试未覆盖 | 工作区无改动，保持原状 |
| `chenguang.db` 隔离 | 单元测试报告 2、6.6 节记录哈希未变化 | 已记录（本报告修订阶段未运行全量测试，未重复执行哈希校验） |

> 说明：本报告修订阶段仅执行了 `pytest --collect-only` 核对用例数量（489 个），未重新运行 489 个用例与全量回归；测试通过结果以 `docs/reports/rbac-unit-test-report.md` 的整改后最终复测记录为准。
