# RBAC 授权子模块开发手册

| 项目 | 内容 |
|---|---|
| 文档名称 | 辰光 Agent 平台后端 RBAC 授权子模块开发手册 |
| 文档版本 | v1.0 |
| 编写日期 | 2026-12-22 |
| 模块路径 | `src/modules/rbac/` |
| 适用对象 | 后端开发、测试、联调与运维人员 |
| 关联文档 | `docs/design/plans/rbac-plan.md`、`docs/design/plans/frontend-permission-plan.md`、`docs/test/backend/rbac-authorization-test-cases.md`、`docs/test/backend/rbac-authorization-test-report.md`、`docs/implements/rbac/rbac-development-report.md` |

> 本文档描述 2026-12-22 新增的 `src/modules/rbac` 授权子模块。此前的 RBAC 授权实现集中在 `src/core/auth.py`；本轮把**授权领域逻辑**收敛到独立子包，`core/auth.py` 保留登录守卫与依赖工厂并委托本模块，既有导入路径与行为保持兼容。

---

## 1. 模块定位

RBAC 子模块回答一个问题：**已登录用户对某个操作或菜单是否有权限**。

它不重做用户、角色、权限的 CRUD，而是在既有五张表之上提供：

- 有效权限集合计算（用户 → 角色 → 权限并集，去重）；
- 五步权限判定与命中原因；
- 当前用户授权上下文（角色、权限、可见菜单）；
- 管理员查询指定用户/角色的有效权限；
- 权限不足时统一抛出 403 异常。

用户、角色、权限的增删改查仍由 `user`、`role`、`permission` 模块负责。

### 1.1 阅读前提

以下背景本文档默认读者已了解，未展开解释：

- `User.roles` 与 `Role.permissions` 在 ORM 中声明 `lazy="selectin"`；异步会话中访问未加载关系会触发 `MissingGreenlet`，因此查询时需显式预加载。
- `src/core/auth.py::authenticate_request` 是 FastAPI 应用级依赖：白名单外所有已注册路由先认证；`PUBLIC_PATHS` 按“方法 + 精确路径”放行。
- `init_data.py` 提供 46 条权限码、`admin`/`operator` 内置角色与幂等 `sync_rbac` 同步。
- 统一响应为 `ResponseSchema`（`{code,message,data}`）；业务异常 `BizException` 返回 HTTP 200 + 整数业务码；401/403 由 `core/exceptions.py` 的处理器输出。
- 测试夹具在 `test/conftest.py`（隔离库、`client`、`admin`、`operator`），用户/角色构造辅助在 `test/helpers.py`（`create_actor` 等）。

---

## 2. 目录与分层

```text
src/modules/rbac/
├── __init__.py
├── model.py        # RBAC 聚合模型：复用 users/roles/permissions 与两张关联表
├── schema.py       # Pydantic v2 请求/响应模型
├── repository.py   # 数据访问：预加载、联表查询
├── service.py      # 领域规则：有效权限、五步判定、菜单过滤、授权上下文
└── api.py          # FastAPI 路由：5 个授权端点
```

| 层 | 职责 | 禁止事项 |
|---|---|---|
| `model.py` | 聚合 `User`、`Role`、`Permission`、`user_roles`、`role_permissions`，统一授权模型入口 | 不重复声明 ORM 表，避免与既有模块的表定义冲突 |
| `schema.py` | 定义请求/响应结构，如 `PermissionCheckResult`、`AuthorizationContextRead`、`MenuNode` | 不写业务判断 |
| `repository.py` | 加载用户及角色权限、按用户/角色联表查询权限码 | 不写权限匹配规则 |
| `service.py` | 权限集合、五步匹配、命中原因、菜单过滤、授权上下文、DB 服务 | 不导入 FastAPI 的 Request/Response |
| `api.py` | 路由、依赖注入、`ResponseSchema` 包装 | 不直接写 SQL 或权限规则 |

依赖方向：

```text
api.py → service.py → repository.py → model.py
api.py → core/auth.py（登录守卫、require_permission）
core/auth.py → service.py（复用权限判定）
```

`core/auth.py` 只保留认证/接入职责：公开白名单、全局登录守卫、当前用户解析、`require_permission` 依赖工厂；权限集合与判定委托给 `service.py`。

---

## 3. 数据模型

RBAC 复用既有 5 张表，不新增字段或迁移：

```text
users ──< user_roles >── roles ──< role_permissions >── permissions
```

| 表 | 关键字段 | 说明 |
|---|---|---|
| `users` | `id`、`username`、`is_active`、`is_superuser` | 登录用户与超管标志 |
| `roles` | `id`、`code`、`name` | 角色 |
| `permissions` | `id`、`code`、`name` | 权限码，格式 `模块:动作` |
| `user_roles` | `(user_id, role_id)` | 复合主键，外键 `ON DELETE CASCADE` |
| `role_permissions` | `(role_id, permission_id)` | 复合主键，外键 `ON DELETE CASCADE` |

`model.py` 从既有模块聚合这些实体：

```python
from src.modules.rbac.model import Permission, Role, User, role_permissions, user_roles
```

> 不要在 `rbac/model.py` 中用 `Base.metadata` 重新声明同名表；这会导致 SQLAlchemy 表定义冲突。RBAC 的“模型层”是聚合视图，表的所有权仍属于 user/role/permission 模块。

---

## 4. 授权规则

### 4.1 有效权限集合

`collect_permission_codes(user)` 遍历用户所有角色的 `permissions.code`，返回 `set[str]` 并集：

- `user is None` → 空集合；
- `roles` 关系未加载 → 空集合（避免异步懒加载异常）；
- 角色的 `permissions` 未加载 → 跳过该角色；
- 只收集字符串类型的 `code`。

### 4.2 五步判定

`check_permission(user, required_code)` 严格按顺序执行，命中即返回：

| 顺序 | 条件 | 结果 | `matched_by` |
|---:|---|---|---|
| 1 | `user.is_superuser is True` | 允许 | `superuser` |
| 2 | 权限集合含 `*` | 允许 | `global_wildcard` |
| 3 | 权限集合含与 `required_code` 完全相同的字符串 | 允许 | `exact` |
| 4 | `required_code` 为两段非空 `模块:动作`，且集合含 `模块:*` | 允许 | `module_wildcard` |
| 5 | 其他 | 拒绝 | `denied` |

明确约束：

- 禁止前缀/子串匹配：`agent:list` 不会被 `agent`、`agent:list:extra` 匹配；
- 禁止大小写归一：`AGENT:LIST` 不匹配 `agent:list`；
- `模块:*` 只匹配两段式动作，`required=agent` 不会被 `agent:*` 匹配；
- 超管即使没有角色也放行；此时 `/rbac/me.permissions` 可能为空数组，调用方应结合 `is_superuser` 判断。

### 4.3 认证与错误契约

| 场景 | HTTP | 响应体 |
|---|---:|---|
| 无 token / 非 Bearer / 非法或过期 token | 401 | `{"code":401,"message":"未登录或 token 已过期","data":null}` |
| token 对应用户不存在 | 401 | `{"code":401,"message":"用户不存在","data":null}` |
| 用户被禁用 | 401 | `{"code":401,"message":"账号已被禁用","data":null}` |
| 已登录但无权限 | 403 | `{"code":403,"message":"无权限访问该资源","data":null}` |
| 请求参数校验失败 | 422 | `{"code":422,"message":"请求参数校验失败","data":[错误明细]}` |
| 业务异常 `BizException` | 200 | `{"code":业务码,"message":...,"data":null}` |

401 由全局守卫在权限依赖之前抛出；403 不改变登录态。**禁用账号按认证失败处理（401），不是授权失败（403）**：账号不可用时不应继续进入权限判断。

---

## 5. HTTP 接口

统一前缀：`/api/v1/rbac`。响应统一为 `ResponseSchema`：`{"code":200,"message":"success","data":...}`。

### 5.1 当前用户授权上下文

```http
GET /api/v1/rbac/me
Authorization: Bearer <token>
```

权限要求：仅登录。

响应示例（operator）：

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "user_id": 2,
    "username": "operator",
    "email": "operator@example.com",
    "is_superuser": false,
    "roles": [
      {"id": 2, "code": "operator", "name": "运营人员", "permissions": ["agent:list", "..."]}
    ],
    "permissions": ["agent:list", "model:list", "..."],
    "menus": [
      {"key": "dashboard", "title": "工作台", "path": "/", "permission": null, "any_of": [], "children": []},
      {"key": "agents", "title": "Agent管理", "path": "/agents", "permission": "agent:list", "any_of": [], "children": []}
    ]
  }
}
```

### 5.2 校验当前用户权限

```http
POST /api/v1/rbac/check
Authorization: Bearer <token>
Content-Type: application/json

{"permission_code": "agent:list"}
```

权限要求：仅登录。用于前端按钮/操作级判断，或后端联调自检。

响应示例：

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "allowed": true,
    "permission_code": "agent:list",
    "matched_by": "exact",
    "matched_code": "agent:list"
  }
}
```

拒绝时：

```json
{"allowed": false, "permission_code": "user:delete", "matched_by": "denied", "matched_code": null}
```

### 5.3 当前用户可见菜单

```http
GET /api/v1/rbac/menus
Authorization: Bearer <token>
```

权限要求：仅登录。返回已按权限过滤的菜单树；分组仅在至少一个子菜单可见时保留。

### 5.4 查看指定用户有效权限

```http
GET /api/v1/rbac/users/{user_id}/permissions
Authorization: Bearer <token>
```

权限要求：`user:list`。用户不存在时返回业务错误码 `30001`（HTTP 200 + 业务码）。

### 5.5 查看指定角色权限码

```http
GET /api/v1/rbac/roles/{role_id}/permissions
Authorization: Bearer <token>
```

权限要求：`role:list`。角色不存在时返回业务错误码 `31001`（HTTP 200 + 业务码）。

---

## 6. 菜单模型

菜单定义位于 `service.py::DEFAULT_MENUS`，结构为 `MenuDefinition`：

```python
MenuDefinition(
    key="agents",
    title="Agent管理",
    path="/agents",
    permission="agent:list",
)
```

规则：

- `permission` 非空：用户拥有该权限才显示；
- `any_of` 非空：拥有任一权限即显示；
- `permission` 与 `any_of` 都为空：仅需登录；
- 有 `children` 的分组：任一子菜单可见即保留，并只返回可见子节点；
- `models` 菜单路径动态计算：同时拥有 `model:list` 与 `provider:list` 时走 `/models`；只有 `provider:list` 时才走 `/models/providers`。

> 关于 `system` 分组：它包含 4 个“仅登录”扩展页（API密钥/审计/告警/配置），因此**对任何登录用户都会保留**；被隐藏的只是需要 `user:list`、`role:list`、`permission:list` 的三个子菜单。若未来把扩展页也纳入权限控制，`system` 才可能整体隐藏。

当前菜单：

| key | 标题 | 可见条件 | 路径 |
|---|---|---|---|
| `dashboard` | 工作台 | 仅登录 | `/` |
| `agents` | Agent管理 | `agent:list` | `/agents` |
| `models` | 模型管理 | `model:list` 或 `provider:list` | `/models` 或 `/models/providers` |
| `prompts` | Prompt管理 | `prompt:list` | `/prompts` |
| `knowledge` | 知识库 | `knowledge:list` | `/knowledge` |
| `tools` | 工具管理 | `tool:list` | `/tools` |
| `conversations` | 对话日志 | 仅登录 | `/conversations` |
| `analytics` | 数据统计 | 仅登录 | `/analytics` |
| `system` | 系统管理 | 任一子菜单可见 | — |
| `system.users` | 用户管理 | `user:list` | `/system/users` |
| `system.roles` | 角色管理 | `role:list` | `/system/roles` |
| `system.permissions` | 权限管理 | `permission:list` | `/system/permissions` |
| `system.api-keys` | API密钥 | 仅登录 | `/system/api-keys` |
| `system.audit` | 审计日志 | 仅登录 | `/system/audit` |
| `system.alerts` | 告警规则 | 仅登录 | `/system/alerts` |
| `system.settings` | 系统配置 | 仅登录 | `/system/settings` |

---

## 7. 接入新业务接口

新增受保护接口时，按以下步骤执行：

1. **确定权限码**：格式 `模块:动作`，小写字母/数字/下划线。先查现有 46 条权限码能否复用；若需要新码，记录待新增的 `(code, name, description)`，在步骤 5 统一写入种子，避免重复修改。
2. **在模块 `api.py` 声明权限**：

   ```python
   from fastapi import APIRouter, Depends
   from src.core.auth import require_permission

   router = APIRouter(prefix="/widgets", tags=["Widget"])

   @router.get("", dependencies=[Depends(require_permission("widget:list"))])
   async def list_widgets(...):
       ...
   ```

3. **注册路由**：新建的 router 必须在 `src/main.py::create_app()` 中注册：

   ```python
   from src.modules.widget.api import router as widget_router

   app.include_router(widget_router, prefix="/api/v1")
   ```

   漏注册会导致接口 404，路由覆盖测试也会因“矩阵中的路由在应用中不存在”而失败。

4. **按需注入当前用户**：

   ```python
   from src.core.auth import get_current_user
   from src.modules.user.model import User

   @router.post("", dependencies=[Depends(require_permission("widget:create"))])
   async def create_widget(..., current_user: User = Depends(get_current_user)):
       ...
   ```

5. **同步种子与矩阵**：
   - 新权限码加入 `init_data.py::PERMISSION_DEFS`；内置角色需要时加入 `OPERATOR_PERMISSION_CODES`，或依赖 `admin` 的 `*`。
   - 在 `test/test_route_coverage.py::EXPECTED_PERMISSIONS` 登记 `(METHOD, PATH) -> 权限码`；仅登录路由加入 `LOGIN_ONLY_ROUTES`，权限码设为 `None`。

6. **运行测试**：

   ```bash
   .venv/Scripts/python.exe -m pytest -q test/test_route_coverage.py
   .venv/Scripts/python.exe -m pytest -q
   ```

> `require_permission` 保留在 `core/auth.py`，因为它需要与 `get_current_user`、应用级守卫协作；权限判定规则本身在 `rbac/service.py`。`require_permission` 返回的依赖函数带有 `__permission_code__` 标记，路由覆盖测试依赖该标记读取权限声明。切勿用匿名 lambda 或手工闭包替代。

---

## 8. 新增菜单

1. 在 `service.py::DEFAULT_MENUS` 增加 `MenuDefinition`；
2. 若需要“任一权限”显示，使用 `any_of=("a:list", "b:list")`；
3. 若菜单路径取决于权限，参考 `_resolve_menu_path` 增加分支；
4. 在 `test/test_rbac_authorization.py` 增加菜单断言（可见/隐藏/路径）；
5. 前端接入时（**当前尚未接入**）按 `/api/v1/rbac/menus` 返回的树渲染，不要在前端重复硬编码权限判断作为唯一依据。

---

## 9. 运行与测试

| 目的 | 命令 |
|---|---|
| 新增模块用例 | `.venv/Scripts/python.exe -m pytest -q test/test_rbac_authorization.py` |
| 模块 + 路由覆盖 + 既有匹配 | `.venv/Scripts/python.exe -m pytest -q test/test_rbac_authorization.py test/test_route_coverage.py test/test_permission.py` |
| 全量回归 | `.venv/Scripts/python.exe -m pytest -q` |
| 启动后端 | `uvicorn src.main:app --port 8080 --reload` |
| 一键启动 | `start.bat` |

测试隔离：临时 SQLite 模板库 + 每用例复制 + `dependency_overrides[get_db]` + fakeredis；不会修改根 `chenguang.db`。

---

## 10. 常见问题

| 现象 | 原因 | 处理 |
|---|---|---|
| 启动或请求报 `MissingGreenlet` | 在 async 会话中访问未加载的 `roles`/`permissions` | 使用 `RBACRepository.get_user_with_authorities` 或显式 `selectinload`；`collect_permission_codes` 会跳过未加载关系 |
| 新增接口返回 401 而不是业务响应 | 未命中公开白名单，且未携带有效 token | 确认请求带 `Authorization: Bearer <token>`；公开接口需加入 `core/auth.py::PUBLIC_PATHS`（谨慎） |
| 新增接口返回 403 | 当前用户缺少声明的权限码 | 检查角色权限绑定、`*`/`模块:*` 通配、种子是否同步 |
| 路由覆盖测试失败 | 新路由未登记矩阵或未声明权限 | 按第 7 节更新 `EXPECTED_PERMISSIONS` / `LOGIN_ONLY_ROUTES` |
| 超管 `/rbac/me.permissions` 为空 | 超管未绑定角色 | 用 `is_superuser` 放行；需要权限码列表时给超管绑定角色 |
| 权限变更后仍被拒绝 | 请求使用了旧快照或未提交事务 | 每次请求都会重新查库；确认角色权限已 `commit`，下一请求即生效 |

---

## 11. 安全与性能

- **默认拒绝**：白名单外所有已注册路由都经过应用级登录守卫；新增路由必须有权限码（或显式加入仅登录集合），由路由覆盖测试兜底。
- **最小权限**：业务接口按 `模块:动作` 声明；`user:assign` 配套 `role:list`、`role:assign` 配套 `permission:list` 以便加载下拉数据。
- **实时生效**：权限不写入 JWT、不缓存；每次请求重新查询用户与角色权限，变更在下一次请求立即生效。
- **性能**：当前每次请求加载一次用户与权限；高并发场景可引入按用户版本号失效的短 TTL 缓存，但必须保证变更即时失效。
- **敏感信息**：401/403 不返回堆栈或内部细节；业务异常保持 HTTP 200 + 整数业务码，与既有契约一致。

---

## 12. 变更记录

| 日期 | 版本 | 变更 |
|---|---|---|
| 2026-12-22 | v1.0 | 新增 `src/modules/rbac` 五层子模块；新增 5 个授权接口；`core/auth.py` 委托权限判定；路由矩阵 73→78；新增 24 个测试用例，全量 530 passed；同时提交 3 个本地开发使能修复（SQLite 自增、SQLite `DATABASE_URL`、fakeredis），保证干净检出可复现 |
