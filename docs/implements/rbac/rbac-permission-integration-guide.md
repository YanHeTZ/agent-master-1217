# RBAC 权限守卫接入指南

| 项目 | 内容 |
|---|---|
| 文档名称 | 辰光 Agent 平台后端 RBAC 权限守卫接入指南 |
| 文档版本 | v1.1 |
| 编写日期 | 2026-12-21 |
| 修订说明 | v1.1：同步 404/405 中文文案（`资源不存在` / `方法不允许`）与未知状态码回退 `detail` 的说明 |
| 适用对象 | 后端开发者：为新增/既有接口接入登录保护与权限码 |
| 依据 | `src/core/auth.py`、`src/core/exceptions.py`、`src/main.py`、`test/test_route_coverage.py`、`init_data.py`、`docs/design/plans/rbac-plan.md` |
| 关联文档 | `docs/implements/rbac/rbac-development-report.md`（模块开发报告） |

本指南只描述当前代码已经支持的能力；示例沿用仓库现有写法，不代表新增代码已经存在。

---

## 1. 机制速览

- **默认拒绝**：`create_app()` 挂载应用级依赖 `Depends(authenticate_request)`，除公开白名单外，所有已注册路由都必须携带有效 Bearer token。
- **端点声明权限**：业务接口在路由装饰器上写 `dependencies=[Depends(require_permission("模块:动作"))]`。
- **仅登录**：不挂 `require_permission`、只依赖 `get_current_user` 的接口（当前仅 `GET /api/v1/users/me`）。
- **公开接口**：必须在 `src/core/auth.py::PUBLIC_PATHS` 中以“方法 + 精确路径”登记，`OPTIONS` 自动放行。
- **实时判定**：每次请求从数据库加载用户角色与权限，权限变更下一次请求生效；JWT 中不含权限。

请求链路：

```
authenticate_request（应用级）
  ├─ 公开 → 放行
  └─ 非公开 → 校验 token → 加载用户（roles + permissions）→ 401 或写入 request.state.current_user
require_permission(code)（路由级）
  └─ has_permission 五步判定 → 403 或放行
```

---

## 2. 为一个新接口接入权限

以“新增 `POST /api/v1/widgets`，权限码 `widget:create`”为例。

### 步骤 1：定义并播种权限码

在 `init_data.py::PERMISSION_DEFS` 中按现有格式追加：

```python
("widget:create", "创建 Widget", "创建 Widget 资源"),
```

要求：

- 权限码格式为 `模块:动作`，小写字母/数字/下划线；不要使用大写或空格；
- 通配只有两种：`模块:*` 与全局 `*`；
- 追加后同步更新设计矩阵（`docs/design/plans/rbac-plan.md` 对应模块小节）与 `test/test_route_coverage.py::EXPECTED_PERMISSIONS`；
- 执行 `.venv/Scripts/python.exe init_data.py` 或 `bootstrap_db.py` 完成幂等 upsert。

### 步骤 2：在路由上声明权限

沿用仓库统一的装饰器写法：

```python
from fastapi import APIRouter, Depends
from src.core.auth import require_permission

router = APIRouter(prefix="/widgets", tags=["Widget"])

@router.post("", response_model=ResponseSchema[WidgetRead], summary="创建 Widget",
             dependencies=[Depends(require_permission("widget:create"))])
async def create_widget(...):
    ...
```

要点：

- 权限依赖放在路由装饰器的 `dependencies` 列表，不要放进函数体；
- 一个接口只声明一个权限码（保持“一接口一权限码”）；需要多个动作语义时，新增更具体的权限码，而不是叠加多个依赖；
- 不要因为“下拉数据”放宽读接口权限；配套授予规则写在设计文档中（如 `user:assign` 配套 `role:list`）。

### 步骤 3：若只需登录，不挂权限码

```python
from src.core.deps import get_current_user
from src.modules.user.model import User

@router.get("/me", response_model=ResponseSchema[CurrentUserRead], summary="当前用户")
async def read_me(current_user: User = Depends(get_current_user)):
    ...
```

`GET /users/me` 是当前唯一的“仅登录”接口；路由覆盖测试对它有白名单式例外，新增“仅登录”接口需要同步调整 `test_route_coverage.py` 的期望矩阵，否则 RC-01/RC-02 会失败。

### 步骤 4：编写矩阵测试

每个新接口至少覆盖四条路径（参考任一 `test/test_rbac_*.py`）：

| 场景 | 预期 |
|---|---|
| 无 token | HTTP 401，响应体 `{code:401,message,data:null}` |
| 已登录但无权限 | HTTP 403，`message="无权限访问该资源"` |
| admin（超管 + `*`） | 成功 |
| 仅持有该权限码的自定义角色 | 成功 |

测试应使用 `test/conftest.py` 提供的隔离夹具（临时 SQLite 模板库、fakeredis、`httpx.ASGITransport`），不要连接根 `chenguang.db`。

### 步骤 5：运行验证

```bash
.venv/Scripts/python.exe -m pytest -q test/test_rbac_<module>.py
.venv/Scripts/python.exe -m pytest -q test/test_route_coverage.py
.venv/Scripts/python.exe -m pytest -q
```

`test_route_coverage.py` 会校验：

- 非公开路由无 token 均 401；
- 除 `/users/me` 外每个路由有且仅有一个 `__permission_code__`；
- 实际方法/路径/权限码与期望矩阵完全一致；
- 矩阵权限码 ⊆ 种子权限码（46 条）；
- 反向注册一个未声明权限的临时路由会被捕获。

---

## 3. 新增公开接口

1. 在 `src/core/auth.py::PUBLIC_PATHS` 增加 `("METHOD", "/exact/path")`；
2. 同步 `test/test_route_coverage.py::EXPECTED_PUBLIC_PATHS` 与 `PUBLIC_API_ENDPOINTS`（如属于业务 API）；
3. 若该路径属于业务 API，确认它不在 `EXPECTED_PERMISSIONS` 中，且 RC-04 断言其没有权限依赖；
4. 注意白名单是**精确匹配**，不支持前缀；不要把整个 `/api/v1` 放行；
5. `OPTIONS` 无需登记，`is_public_path` 对 `OPTIONS` 直接返回 `True`，预检由 CORS 处理。

---

## 4. 在业务代码中复用权限判定

需要“同一接口内按权限展示不同数据”时，可复用：

```python
from src.core.auth import collect_permission_codes, has_permission

codes = collect_permission_codes(current_user)          # set[str]
can_publish = has_permission(current_user, "agent:publish")
```

注意：

- `has_permission` 的五步顺序为：超管 → `*` → 精确 → `模块:*` → 拒绝；
- `模块:*` 示例：持有 `agent:*` 时，`agent:list`、`agent:create` 均允许；但 `required=agent`（无动作段）不允许，`AGENT:LIST`（大小写不同）也不允许；
- 不做大小写归一化，不做前缀/子串匹配；
- `current_user` 必须已加载 `roles` 与 `role.permissions`；未加载时 `collect_permission_codes` 返回空集合，不会触发异步懒加载；
- 服务层不要自行查角色表拼权限，统一走这两个函数，避免规则分叉。

---

## 5. 客户端/前端契约

| 响应 | 含义 | 客户端处理建议 |
|---|---|---|
| HTTP 401 `{code:401,...}` | 未登录、token 非法/过期、用户不存在、账号禁用 | 清除本地 token，跳转登录页 |
| HTTP 403 `{code:403,message:"无权限访问该资源"}` | 已登录但无权限 | 提示无权限，**不要**清 token 或跳登录 |
| HTTP 200 `{code:10001~10004,...}` | 登录/验证码业务错误 | 按 `message` 在登录页提示，不触发 401 逻辑 |
| HTTP 200 `{code:31001/31002/31003,...}` | 角色等业务错误 | 按业务码提示 |
| HTTP 404/405/422 `{code,message,data}` | 路径/方法/参数错误 | 按 `message` 提示（404 → `资源不存在`、405 → `方法不允许`、422 → `请求参数校验失败`）；422 的 `data` 含错误明细 |

`GET /api/v1/users/me` 返回：

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "id": 1,
    "username": "admin",
    "email": "admin@example.com",
    "is_active": true,
    "is_superuser": true,
    "roles": [{"id": 1, "code": "admin", "name": "管理员"}],
    "permissions": ["*"]
  }
}
```

前端判定建议：`is_superuser === true` 或 `permissions.includes("*")` 或命中精确/模块通配码；不要只依赖 `permissions`，以免超管未绑定角色时被误判。

---

## 6. 常见问题

| 问题 | 原因 | 处理 |
|---|---|---|
| 新接口匿名可访问，测试未拦截 | 应用级守卫只覆盖已注册路由；若路由未注册或测试矩阵未更新，需先确认路由已挂载 | 检查 `app.include_router` 与 RC-05 |
| 新增接口导致 RC-01 失败 | 路由未声明权限码，或声明了多个 | 在装饰器补唯一 `require_permission` |
| 新增接口导致 RC-02 失败 | 路径/方法/权限码与期望矩阵不一致 | 同步 `EXPECTED_PERMISSIONS` 与设计矩阵 |
| 新增权限码导致 RC-03 失败 | 权限码未加入 `init_data.PERMISSION_DEFS` | 补种子并重新同步 |
| `GET /users/me` 被 `/{user_id}` 捕获 | 路由注册顺序错误 | 保持 `/me` 在 `/{user_id}` 之前（现有代码已如此） |
| 带尾斜杠接口 307 后丢 Authorization | 路径不一致 | 使用实际注册路径（如 `/roles/`、`/permissions/`），测试 RC-07 已固化 |
| 异步环境报 `MissingGreenlet` | 访问未预加载关系 | 查询时 `selectinload(User.roles).selectinload(Role.permissions)`；不要依赖懒加载 |
| 403 后用户被登出 | 客户端把 403 当 401 处理 | 客户端区分 401/403；后端 403 不改登录态 |
| 404/405 返回非预期文案 | 异常处理器对已知状态码固定中文文案 | 400/404/405/422/500 已中文化（404 → `资源不存在`、405 → `方法不允许`）；仅未登记的状态码回退 `detail`，如需自定义在 `_HTTP_STATUS_MESSAGES` 增补 |
| 权限改了但当前请求仍生效旧权限 | 权限在请求开始时加载 | 下一次请求生效；这是设计行为 |

---

## 7. 变更检查清单

- [ ] 权限码已加入 `init_data.PERMISSION_DEFS`，格式 `模块:动作`；
- [ ] 路由装饰器声明唯一 `require_permission`（或明确为仅登录/公开）；
- [ ] 设计矩阵与 `test_route_coverage.py::EXPECTED_PERMISSIONS` 已同步；
- [ ] 模块测试覆盖 401/403/admin/单权限成功；
- [ ] 公开接口已登记 `PUBLIC_PATHS` 并更新对应测试；
- [ ] `pytest test/test_route_coverage.py` 与全量 `pytest -q` 通过；
- [ ] 未把权限写入 JWT，未新增权限缓存；
- [ ] 异步查询已预加载 `roles`/`permissions`。

---

## 8. 参考实现位置

| 能力 | 文件 |
|---|---|
| 白名单、守卫、判定、依赖工厂 | `src/core/auth.py` |
| 401/403/404/405/422 统一处理 | `src/core/exceptions.py` |
| 应用级依赖装配 | `src/main.py` |
| 仅登录接口示例 | `src/modules/user/api.py`（`GET /users/me`） |
| 装饰器权限声明示例 | `src/modules/agent/api.py`、`src/modules/knowledge/api.py` |
| 矩阵与路由覆盖测试 | `test/test_route_coverage.py` |
| 守卫/认证测试 | `test/test_auth_guard.py` |
| 匹配规则测试 | `test/test_permission.py` |
| 种子与升级测试 | `test/test_seed_rbac.py` |
| 权限与角色种子 | `init_data.py` |
