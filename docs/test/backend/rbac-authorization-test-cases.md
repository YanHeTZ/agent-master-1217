# RBAC 授权子模块测试用例

| 项目 | 内容 |
|---|---|
| 文档名称 | 辰光 Agent 平台后端 RBAC 授权子模块测试用例 |
| 文档版本 | v1.0 |
| 编写日期 | 2026-12-22 |
| 模块范围 | `src/modules/rbac/`：`model.py`、`schema.py`、`repository.py`、`service.py`、`api.py` |
| 自动化文件 | `test/test_rbac_authorization.py`（24 个用例） |
| 关联回归 | `test/test_route_coverage.py`（路由矩阵由 73 增至 78）、`test/test_permission.py`（既有匹配规则） |
| 测试框架 | pytest 9.0.2 + pytest-asyncio 1.3.0；httpx `ASGITransport`；临时 SQLite + fakeredis |

---

## 1. 测试目标与范围

本轮测试验证 RBAC 授权子模块能否回答核心问题：**登录成功的用户，对某个操作或菜单是否有权限**。覆盖以下层次：

| 层次 | 验证内容 | 用例区间 |
|---|---|---|
| 纯规则层 | 超管、全局通配、精确匹配、模块通配、大小写/前缀拒绝、多角色并集 | TC-RBAC-001 ~ 005 |
| 菜单层 | 按权限过滤菜单、系统管理子菜单隐藏、模型管理动态去向 | TC-RBAC-006 ~ 009 |
| 数据访问层 | 用户/角色权限码联表查询、角色权限预加载 | TC-RBAC-010 ~ 011 |
| 领域服务层 | 用户授权上下文、角色权限、资源不存在的业务码 | TC-RBAC-012 ~ 015 |
| HTTP 接口层 | 登录守卫、权限校验、菜单、管理员查询、参数校验、403 边界 | TC-RBAC-016 ~ 024 |
| 路由覆盖回归 | 78 个业务接口均被守卫覆盖、权限码与矩阵一致 | 复用 RC-01 ~ RC-08 |

**不在本轮范围**：前端菜单渲染、数据级（行级/字段级）权限、权限缓存、JWT 刷新。

---

## 2. 测试数据与隔离

- 会话级模板库：`Base.metadata.create_all` + `init_data.sync_rbac`，生成 46 条权限、`admin`/`operator` 内置角色与账号。
- 每个用例复制独立的 SQLite 文件，`dependency_overrides[get_db]` 注入测试会话，不触碰根目录 `chenguang.db`。
- 缓存使用每个用例独立的 fakeredis；HTTP 通过 httpx `ASGITransport` 调用，不监听真实端口。
- 内置账号：
  - `admin`：`is_superuser=True`，角色 `admin` 绑定 `*`；
  - `operator`：`is_superuser=False`，角色 `operator` 绑定 19 条业务权限（不含任何 `:delete` 与系统管理权限）。
- 自定义用户由 `create_actor`/`create_user`/`create_role_with_permissions` 构造，权限码按用例需要精确授予。

---

## 3. 用例清单

### 3.1 纯规则与菜单（单元测试，无需数据库）

| 用例 ID | 测试函数 | 前置条件 | 步骤 | 预期结果 |
|---|---|---|---|---|
| TC-RBAC-001 | `test_superuser_allows_any_code` | 内存用户 `is_superuser=True`，无角色 | 校验任意权限码 | `allowed=True`，`matched_by="superuser"` |
| TC-RBAC-002 | `test_global_wildcard_allows_any_code` | 用户角色权限集合含 `*` | 校验 `user:delete` | 允许，`matched_by="global_wildcard"` |
| TC-RBAC-003 | `test_exact_and_module_wildcard_matches` | 权限集合含 `agent:list`、`tool:*` | 分别校验 `agent:list`、`tool:delete` | 均允许；命中原因分别为 `exact`、`module_wildcard` |
| TC-RBAC-004 | `test_denies_unrelated_case_and_prefix_codes` | 权限集合含 `agent:list`、`agent:list:extra` | 校验 `agent:delete`、`AGENT:LIST`、`agent` | 全部拒绝；`matched_by="denied"`，禁止前缀/子串/大小写归一 |
| TC-RBAC-005 | `test_collect_permission_codes_unions_and_deduplicates_roles` | 两个角色，权限有交集 | 汇总有效权限 | 返回并集且去重：`{"agent:list","tool:list"}` |
| TC-RBAC-006 | `test_menus_follow_permissions_and_hide_system_management` | 用户有 agent/model/prompt/knowledge/tool 的 `list` 权限 | 生成可见菜单树 | 业务菜单可见；`system.users/roles/permissions` 不出现；仅登录子菜单（API密钥/审计/告警/配置）出现 |
| TC-RBAC-007 | `test_model_menu_path_depends_on_model_permission` | 用户分别只有 `model:list` / `provider:list` | 读取 `models` 菜单节点 | 前者 `path="/models"`，后者 `path="/models/providers"` |
| TC-RBAC-008 | `test_user_without_permissions_sees_only_login_only_menus` | 用户无任何业务权限 | 生成可见菜单树 | 仅保留登录即可见的菜单；业务菜单与系统管理三个子菜单隐藏 |
| TC-RBAC-009 | `test_superuser_sees_all_menus` | 超管用户 | 生成可见菜单树 | 全部业务菜单与系统管理子菜单可见 |

### 3.2 数据访问与领域服务（数据库测试）

| 用例 ID | 测试函数 | 前置条件 | 步骤 | 预期结果 |
|---|---|---|---|---|
| TC-RBAC-010 | `test_repository_collects_permission_codes_for_user` | 自定义角色绑定 `agent:list`、`tool:list`，用户绑定该角色 | 调用 `get_permission_codes_for_user` / `_for_role` | 两方法均返回 `{"agent:list","tool:list"}` |
| TC-RBAC-011 | `test_repository_loads_user_and_role_authorities` | 同上 | 加载用户与角色授权实体 | 用户 `roles`、角色 `permissions` 均已预加载，无 `MissingGreenlet` |
| TC-RBAC-012 | `test_service_returns_user_authorization` | 同上 | `RBACService.get_user_authorization(user_id)` | 返回 user_id/username/is_superuser/roles/permissions，权限排序稳定 |
| TC-RBAC-013 | `test_service_missing_user_raises_biz_exception` | 不存在的用户 ID | 查询用户授权 | 抛 `BizException`，`code=30001` |
| TC-RBAC-014 | `test_service_returns_role_permissions` | 角色绑定 `agent:list` | `get_role_permissions(role_id)` | 返回角色码、名称与权限码列表 |
| TC-RBAC-015 | `test_service_missing_role_raises_biz_exception` | 不存在的角色 ID | 查询角色权限 | 抛 `BizException`，`code=31001` |

### 3.3 HTTP 接口（ASGI 集成测试）

| 用例 ID | 测试函数 | 请求 | 前置条件 | 预期结果 |
|---|---|---|---|---|
| TC-RBAC-016 | `test_api_me_requires_login` | `GET /api/v1/rbac/me`，无 token | — | HTTP 401，`{code:401,message,data:null}` |
| TC-RBAC-017 | `test_api_me_returns_authorization_context` | `GET /api/v1/rbac/me`，operator token | operator 已登录 | 200；`is_superuser=false`；含 `agent:list`、不含 `user:delete`；业务菜单可见，系统管理三个子菜单隐藏 |
| TC-RBAC-018 | `test_api_check_allows_and_denies` | `POST /api/v1/rbac/check`，body `{"permission_code":"agent:list"}` / `user:delete` | operator token | 前者 `allowed=true,matched_by=exact`；后者 `allowed=false,matched_by=denied` |
| TC-RBAC-019 | `test_api_check_superuser_allows_everything` | `POST /api/v1/rbac/check`，`user:delete` | admin token | `allowed=true`，`matched_by="superuser"` |
| TC-RBAC-020 | `test_api_check_rejects_empty_permission_code` | `POST /api/v1/rbac/check`，`{"permission_code":""}` | admin token | HTTP 422；`message="请求参数校验失败"`；`data` 为可序列化错误明细列表 |
| TC-RBAC-021 | `test_api_menus_filters_by_permission` | `GET /api/v1/rbac/menus` | 无业务权限的自定义用户 | 仅登录菜单可见；业务菜单与系统管理三个子菜单不出现 |
| TC-RBAC-022 | `test_api_user_permissions_requires_user_list` | `GET /api/v1/rbac/users/{admin_id}/permissions` | operator / admin | operator 无 `user:list` → 403；admin → 200 且返回目标用户授权 |
| TC-RBAC-023 | `test_api_role_permissions_requires_role_list` | `GET /api/v1/rbac/roles/{operator_role_id}/permissions` | operator / admin | operator 无 `role:list` → 403；admin → 200，权限含 `agent:list`、不含 `user:delete` |
| TC-RBAC-024 | `test_api_permission_change_takes_effect_on_next_request` | `POST /api/v1/rbac/check` 两次 | 自定义用户初始仅 `agent:list`；随后把角色权限改为 `tool:list` | 变更前 `agent:list` 允许；变更后同一 token 下一次请求 `agent:list` 拒绝、`tool:list` 允许 |

---

## 4. 接口权限矩阵（新增 5 个路由）

| 方法 | 路径 | 权限要求 | 说明 |
|---|---|---|---|
| GET | `/api/v1/rbac/me` | 仅登录 | 当前用户授权上下文（角色、权限、菜单） |
| POST | `/api/v1/rbac/check` | 仅登录 | 校验当前用户是否拥有指定权限码 |
| GET | `/api/v1/rbac/menus` | 仅登录 | 当前用户可见菜单树 |
| GET | `/api/v1/rbac/users/{user_id}/permissions` | `user:list` | 管理员查看指定用户有效权限 |
| GET | `/api/v1/rbac/roles/{role_id}/permissions` | `role:list` | 管理员查看指定角色权限码 |

> 路由总数由 73 增至 78：74 个带权限码 + 4 个仅登录（原 `/users/me` 与新增 `/rbac/me`、`/rbac/check`、`/rbac/menus`）。

---

## 5. 路由覆盖回归用例

`test/test_route_coverage.py` 的 RC-01 ~ RC-08 继续作为安全网。这 8 个用例族对应该文件中的 **11 个测试函数**（RC-06、RC-07、RC-08 各含两个断言场景），因此测试报告中的“路由覆盖单文件 11 passed”与本节并不矛盾：

| 用例 | 验证点 | 本轮变化 |
|---|---|---|
| RC-01 | 白名单外每个路由都有应用级登录守卫，且声明唯一权限码 | 新增 5 个路由纳入检查 |
| RC-02 | 实际路由/权限码与期望矩阵完全一致 | 矩阵 73 → 78，带码 72 → 74 |
| RC-03 | 矩阵权限码 ⊆ 种子 46 条权限码 | 新路由复用 `user:list`、`role:list`，无新增权限码 |
| RC-04 | 公开接口不挂权限依赖 | 不变 |
| RC-05 | 全部非公开路由无 token → 统一 401 | 迭代新增矩阵，覆盖 `POST /rbac/check` |
| RC-06 | 未声明权限的新路由会被捕获 | 反证逻辑不变 |
| RC-07 | `/users/me` 不被 `/{user_id}` 遮蔽；尾斜杠路由注册 | 不变 |
| RC-08 | 白名单精确匹配、无前缀放行；未注册路径 404 | 不变 |

---

## 6. 执行方式

```bash
# 仅新增模块用例
.venv/Scripts/python.exe -m pytest -q test/test_rbac_authorization.py

# 新增模块 + 路由覆盖 + 既有匹配规则
.venv/Scripts/python.exe -m pytest -q test/test_rbac_authorization.py test/test_route_coverage.py test/test_permission.py

# 全量回归
.venv/Scripts/python.exe -m pytest -q
```
