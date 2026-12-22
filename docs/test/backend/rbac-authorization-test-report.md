# RBAC 授权子模块单元测试报告

| 项目 | 内容 |
|---|---|
| 文档名称 | 辰光 Agent 平台后端 RBAC 授权子模块单元测试报告 |
| 文档版本 | v1.0 |
| 编写日期 | 2026-12-22 |
| 被测试模块 | `src/modules/rbac/`（model / schema / repository / service / api） |
| 测试文件 | `test/test_rbac_authorization.py`（新增 24 个用例） |
| 回归范围 | `test/test_route_coverage.py`、`test/test_permission.py` 及全量后端测试 |
| 测试用例文档 | `docs/test/backend/rbac-authorization-test-cases.md` |
| 结论 | **通过**：新增 24 个用例全部通过；全量 530 个用例全部通过，无失败、无跳过 |

---

## 1. 执行摘要

| 指标 | 数值 |
|---|---:|
| 新增子模块用例 | 24 |
| 新增用例通过 | 24 |
| 新增用例失败 | 0 |
| 全量用例收集 | 530 |
| 全量用例通过 | 530 |
| 全量用例失败 / 跳过 | 0 / 0 |
| 全量执行耗时 | 82.71s（最终复核；另一次运行为 102.17s，随机器负载波动） |
| 路由覆盖矩阵 | 78 个业务接口（74 带权限码 + 4 仅登录） |
| 生产代码新增文件 | 5（`src/modules/rbac/` 五件套） |
| 生产代码修改文件 | 5（RBAC 接入 2：`src/core/auth.py`、`src/main.py`；本地开发使能 3：`src/core/base_model.py`、`src/core/config.py`、`src/infra/redis_cache.py`） |
| 测试代码新增/修改 | 2（新增 `test_rbac_authorization.py`，更新 `test_route_coverage.py`） |

---

## 2. 测试环境

| 项 | 值 |
|---|---|
| 操作系统 | Windows 11 |
| 解释器 | 项目 `.venv`，Python 3.15.3 |
| pytest | 9.0.2 |
| pytest-asyncio | 1.3.0（异步用例使用 `@pytest.mark.asyncio`） |
| Web 框架 | FastAPI 0.135.1 |
| ORM | SQLAlchemy 2.0.48（async） |
| 数据库驱动 | aiosqlite 0.22.1 |
| Pydantic | 2.14.4 |
| HTTP 测试客户端 | httpx 0.28.1（`ASGITransport`，不监听网络端口） |
| 缓存 | fakeredis 2.39.0 |
| JWT | PyJWT 2.12.1（HS256，30 分钟） |

测试隔离沿用仓库既有 `test/conftest.py`：会话级模板库 + 每用例独立 SQLite 文件 + `get_db` 依赖覆盖 + 每用例独立 fakeredis；会话结束校验根 `chenguang.db` 哈希不变。

### 2.1 复现前提（本地免 Docker 配置）

本报告的 530 passed 以仓库当前的“本地免 Docker”配置为前提。以下 3 个文件此前已存在于工作区但未提交，本次随 RBAC 产物一并提交，否则干净检出无法复现：

| 文件 | 作用 | 缺失时的实测结果 |
|---|---|---|
| `src/core/base_model.py` | 主键使用 `BigInteger().with_variant(Integer, "sqlite")`，使 SQLite 的 `INTEGER PRIMARY KEY` 能自增 | 种子插入触发 `IntegrityError`：子集 31 passed / 19 errors |
| `src/infra/redis_cache.py` | 用 `fakeredis` 替代真实 Redis 连接池 | 依赖缓存的 API 用例报 Redis 连接错误：子集 50 passed / 12 errors |
| `src/core/config.py` | `DATABASE_URL` 指向本地 SQLite 文件 | 生产引擎 PRAGMA 用例跳过：全量 529 passed / 1 skipped |

验证方式：基于 `HEAD` 创建临时 git worktree，仅复制本次 RBAC 代码与测试，再逐项补齐上述文件运行测试；补齐 3 项后全量恢复为 530 passed。临时 worktree 已删除，不影响主工作区。

> 该配置与 `CLAUDE.md` 中“本地开发免 Docker：SQLite + fakeredis”的项目约定一致。

---

## 3. 执行命令与结果

| 目的 | 命令 | 结果 |
|---|---|---|
| 新增子模块用例 | `.venv/Scripts/python.exe -m pytest -q test/test_rbac_authorization.py` | **24 passed**，0 failed，1.91s |
| 新增模块 + 路由覆盖 + 既有匹配规则 | `.venv/Scripts/python.exe -m pytest -q test/test_rbac_authorization.py test/test_route_coverage.py test/test_permission.py` | **50 passed**，0 failed，3.22s |
| 路由覆盖单文件 | `.venv/Scripts/python.exe -m pytest -q test/test_route_coverage.py` | **11 passed**，0 failed，1.65s |
| 全量回归 | `.venv/Scripts/python.exe -m pytest -q` | **530 passed**，0 failed，0 skipped，82.71s（最终复核） |
| 收集计数 | `.venv/Scripts/python.exe -m pytest --collect-only -q` | **530 tests collected** |
| 真实端口冒烟 | 本地 `uvicorn src.main:app`（临时端口，`--lifespan off`）+ httpx | `/rbac/me`、`/rbac/check`、`/rbac/menus`、`/rbac/users/{id}/permissions` 均 HTTP 200；无 token 访问 `/rbac/me` 为 HTTP 401 |

全量通过数由改造前的 506 增至 530，增量恰为本轮新增的 24 个用例；未发现既有用例回归。

---

## 4. TDD 过程证据（RED → GREEN）

### 4.1 阶段一：纯规则与菜单

- **RED**：先编写 `test/test_rbac_authorization.py` 的 9 个纯规则/菜单用例，执行得到：
  `ModuleNotFoundError: No module named 'src.modules.rbac.service'`
- **GREEN**：实现 `model.py`、`schema.py`、`service.py` 的规则与菜单部分后，`9 passed`。
- 过程中修正 1 处测试数据错误：原用例把 `agent` 放入权限集合后又断言 `agent` 不匹配，与“精确匹配”规则矛盾；改为只放 `agent:list`、`agent:list:extra`，未改动生产逻辑。

### 4.2 阶段二：repository 与 DB 服务

- **RED**：追加 6 个数据库层用例后，执行得到：
  `ModuleNotFoundError: No module named 'src.modules.rbac.repository'`
- **GREEN**：实现 `repository.py`，并在 `service.py` 增加 `RBACService` 后，`15 passed`。

### 4.3 阶段三：HTTP 接口

- **RED**：追加 9 个接口用例后，未注册路由全部返回 404：
  `9 failed, 15 passed`，日志显示 `POST /api/v1/rbac/check status=404`。
- **GREEN**：实现 `api.py` 并在 `main.py` 注册 `/api/v1` 路由后，`24 passed`。
- 过程中修正 1 处测试断言错误：422 响应的 `data` 按项目既有契约是错误明细列表而非 `null`；修正断言，未削弱生产契约。

### 4.4 路由矩阵更新

新增 5 个路由后，`test_route_coverage.py` 按预期失败（未登记路由、登录守卫覆盖检查）。更新 `EXPECTED_PERMISSIONS`、新增 `LOGIN_ONLY_ROUTES`、同步 73→78 / 72→74 计数后，`11 passed`。

---

## 5. 分层覆盖分析

| 层次 | 用例数 | 覆盖要点 |
|---|---:|---|
| 纯规则（service） | 5 | 超管、`*`、精确、模块通配、大小写/前缀拒绝、多角色并集去重 |
| 菜单（service） | 4 | 权限过滤、系统管理子菜单隐藏、模型管理动态路径、超管全量 |
| 数据访问（repository） | 2 | 用户/角色权限码联表并集、用户与角色授权实体预加载 |
| 领域服务（RBACService） | 4 | 用户授权上下文、角色权限、用户/角色不存在的整数业务码 |
| HTTP 接口（api） | 9 | 401 登录守卫、权限上下文、允许/拒绝、超管、422、菜单、403 边界、变更即时生效 |

接口用例逐项覆盖：

| 用例 | 结果 |
|---|---|
| TC-RBAC-016 `GET /rbac/me` 无 token → 401 | 通过 |
| TC-RBAC-017 `GET /rbac/me` operator 授权上下文 | 通过 |
| TC-RBAC-018 `POST /rbac/check` 允许/拒绝 | 通过 |
| TC-RBAC-019 `POST /rbac/check` 超管放行 | 通过 |
| TC-RBAC-020 `POST /rbac/check` 空权限码 → 422 | 通过 |
| TC-RBAC-021 `GET /rbac/menus` 按权限过滤 | 通过 |
| TC-RBAC-022 `GET /rbac/users/{id}/permissions` 403/200 | 通过 |
| TC-RBAC-023 `GET /rbac/roles/{id}/permissions` 403/200 | 通过 |
| TC-RBAC-024 权限变更下一次请求立即生效 | 通过 |

---

## 6. 关键行为验证

1. **401 先于 403**：`/rbac/me`、`/rbac/check`、`/rbac/menus` 无 token 均返回统一 401；有 token 但无权限的管理查询返回统一 403，不影响登录态。
2. **权限即时生效**：修改角色权限后，同一 token 的下一次 `/rbac/check` 立即反映新权限（TC-024），无缓存延迟。
3. **菜单与后端判定同源**：`/rbac/menus` 与 `/rbac/me.menus` 使用同一 `accessible_menus`，operator 看不到系统管理三个子菜单，超管可见全部。
4. **无新增权限码**：新路由复用 `user:list`、`role:list`，种子仍为 46 条；RC-03 断言矩阵权限码 ⊆ 种子权限码通过。
5. **路由覆盖无漏保护**：78 个业务接口均被应用级守卫覆盖；除 4 个仅登录路由外，每个路由有且仅有一个 `__permission_code__` 标记。

---

## 7. 已知限制与风险

| # | 限制 | 影响 | 建议 |
|---:|---|---|---|
| 1 | `/rbac/check` 只判断“当前用户是否拥有某功能权限” | 不包含资源归属（行级）判断，例如“只能操作自己创建的 Agent” | 后续在 service 层增加资源归属校验 |
| 2 | 菜单为代码内静态定义（`DEFAULT_MENUS`） | 新增菜单需改代码并补测试 | 如需动态菜单，后续迁移到数据库或配置中心 |
| 3 | 每次请求实时查库，无权限缓存 | 高并发下增加数据库读压力 | 可引入按用户版本号失效的短 TTL 缓存 |
| 4 | 已做本地 `uvicorn` 真实端口冒烟（`--lifespan off`，避免 MinIO 启动依赖） | 覆盖了路由注册、应用级守卫、RBAC 接口与 401 链路；未覆盖 CORS 预检、反向代理、HTTPS 与部署环境 | 部署前在目标环境补一次 CORS/代理冒烟 |
| 5 | 前端尚未消费 `/rbac/me` 与 `/rbac/menus` | 本轮仅交付后端契约 | 按 `frontend-permission-plan.md` 接入菜单/路由/按钮控制 |

---

## 8. 测试结论

RBAC 授权子模块的授权判定、菜单过滤、数据访问、领域服务与 HTTP 接口均按设计通过测试；新增 24 个用例全部通过，全量 530 个用例无回归。模块可进入审核、提交与联调阶段；上线前仍需完成第 7 节限制项，尤其是真实端口/CORS 冒烟与前端接入。

> 提交说明：为保证干净检出可复现 530 passed，提交范围除 RBAC 五件套、接入代码、测试与文档外，还包含 2.1 所列 3 个本地开发使能修复。
