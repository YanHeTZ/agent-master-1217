# RBAC 授权后端单元测试报告

- 报告日期：2026-12-20（最终复测：2026-12-20，含审查整改回归：角色/权限/用户删除关联清理）
- 测试对象：RBAC 授权核心（`src/core/auth.py`、`src/core/exceptions.py`、`src/core/deps.py`、`src/main.py`）与 9 个业务模块 API 权限接入（用户/角色/权限/供应商/模型/Prompt/知识库/工具/Agent）、种子数据与升级脚本（`init_data.py`、`bootstrap_db.py`）。
- 设计依据：`docs/design/plans/rbac-plan.md`、`testing-plan.md`、`auth-plan.md`、`user-plan.md`、`role-plan.md`、`permission-plan.md`、`provider-plan.md`、`model-plan.md`、`prompt-plan.md`、`knowledge-plan.md`、`tool-plan.md`、`agent-plan.md`、`seed-data-plan.md`。
- 仓库根目录：`C:\Users\yan\Desktop\platform`

## 一、测试环境与执行命令

### 1.1 环境

| 项 | 值 |
|---|---|
| 操作系统 | Windows 11 Home China (10.0.26300)，Git Bash |
| Python | 3.15.3（`.venv/Scripts/python.exe`） |
| 测试框架 | pytest 9.0.2、pytest-asyncio 1.3.0 |
| Web 框架 / HTTP 客户端 | FastAPI 0.135.1、httpx 0.28.1（`ASGITransport`） |
| 数据层 | SQLAlchemy 2.0.48、aiosqlite 0.22.1、Pydantic 2.14.4 |
| 缓存 | fakeredis 2.39.0（测试内独立实例） |
| 数据库 | 每测试独立临时 SQLite 文件（由模板库复制） |
| 外部服务 | MinIO 未连接：知识库上传/删除路径使用 `monkeypatch` 内存桩 |

### 1.2 执行命令与结果摘要

```bash
# 本次新增/相关测试（任务指定命令，审查整改后最终复测）
.venv/Scripts/python.exe -m pytest test/test_permission.py test/test_auth_guard.py \
  test/test_route_coverage.py test/test_seed_rbac.py test/test_rbac_*.py -v
# 结果：489 passed in 61.45s (exit code 0)

# 全量回归（审查整改后最终复测）
.venv/Scripts/python.exe -m pytest -q
# 结果：2 failed, 496 passed in 89.52s (exit code 1)
```

> 复测与整改说明：
> 1. 首轮测试发现 2 处实现与设计不一致（Prompt/Agent 发布接口未写入 `published_by`，见 7.1、7.2）；开发子智能体修复后复测已全部通过。
> 2. 审查阶段发现“默认 SQLite 未启用外键时删除角色/权限会残留关联行，且 SQLite 复用 rowid 可能造成新角色继承旧关联”的风险；开发子智能体已按用户确认完成整改（`RoleService.delete_role` 显式清理 `role_permissions`/`user_roles`，`PermissionService.delete_permission` 显式清理 `role_permissions`，复审后 `UserService.delete_user` 显式清理 `user_roles`），本次补充 6 个回归用例并收紧 1 个断言，详见 7.4。
> 3. 全量 2 个失败均为既有失败（见第六章），与本次 RBAC 实现无关。

## 二、夹具与隔离说明

新增测试基础设施：

| 文件 | 职责 |
|---|---|
| `test/conftest.py` | 模板库、临时库复制、`session_factory`、`app`、`fake_redis`、`client`、`admin`/`operator`/`outsider`、`business`、`fk_session_factory`、会话级 `chenguang.db` 哈希守护 |
| `test/helpers.py` | 自定义用户/角色/权限构造、token 签发（复用 `encode_jwt`，30 分钟有效）、`make_client`、业务演示数据写入 |
| `test/api_utils.py` | `EndpointCase` 接口用例描述、统一错误/成功断言、按权限码创建单权限用户 |

隔离措施（对应 testing-plan T-01 与 Global Constraints）：

1. **临时 SQLite**：会话开始时在 `tmp_path_factory` 创建模板库（`Base.metadata.create_all` 15 张表 + `init_data.sync_rbac` 种子：46 权限 / admin、operator 角色与账号）；每个测试把模板库复制到自己的 `tmp_path/test.db`，并创建独立异步引擎，测试结束 `engine.dispose()`。测试库 URL 与项目根 `chenguang.db` 完全无关。
2. **依赖覆盖**：每个测试 `create_app()` 新建应用实例，通过 `app.dependency_overrides[get_db]` 注入测试会话（成功提交、异常回滚）；请求与测试断言使用不同 session，避免跨请求共享会话状态。
3. **fakeredis**：每个测试创建新的 `fakeredis.aioredis.FakeRedis(decode_responses=True)`，覆盖 `get_redis_client` 依赖，测试前后 `flushall`/`aclose`；`client` 夹具收尾时额外清空模块级 `src.infra.redis_cache._redis_client`。
4. **不触发 lifespan**：使用 `httpx.AsyncClient(transport=ASGITransport(app=app))`，不启动 FastAPI lifespan，因此不会调用 `ensure_bucket_exists()` 连接 MinIO，也不会 `engine.dispose()` 全局引擎。
5. **MinIO 隔离**：`test/test_rbac_knowledge.py` 的 autouse `minio_mock` 用 `monkeypatch` 替换 `src.modules.knowledge.service.upload_file/delete_object`，记录调用但不发起真实网络请求。
6. **外键场景**：`fk_session_factory` 针对同一模板库副本，在 SQLAlchemy `connect` 事件中执行 `PRAGMA foreign_keys=ON`，用于 RL-11、PM-09、PR-11、PV-09/MD-09 的级联行为验证；默认 SQLite（FK OFF）下角色/权限/用户删除的关联行清理由服务层显式处理并已补充回归（见 5.1 备注、5.4、7.4）。
7. **T-01 校验**：
   - `conftest.py::guard_real_database`（session 级 autouse）在会话开始/结束计算 `chenguang.db` SHA-256，不一致即失败；
   - `test/test_seed_rbac.py::test_t01_tests_do_not_touch_root_chenguang_db` 在一次真实 API 读写前后再次比对哈希，并断言 `db_engine.url.database` 指向临时目录。
   - 执行前后 `chenguang.db` 均为 114688 字节、修改时间 2026-12-16 16:50，SHA-256 `00d05991ca5c9e3e79cd5a894de5464f980bdbbbca837d40047e321ff4afd7de` 未变化；根目录无 `chenguang.db.bak_*` 残留。

## 三、测试文件清单与用例统计

| 测试文件 | 用例数 | 通过 | 失败 | 覆盖内容 |
|---|---:|---:|---:|---|
| `test/test_permission.py` | 15 | 15 | 0 | MAT-01~MAT-12 + 去重、未加载关系、None 用户边界 |
| `test/test_auth_guard.py` | 41 | 41 | 0 | AG-01~AG-12 + AU-01~AU-13（含参数化展开） |
| `test/test_route_coverage.py` | 11 | 11 | 0 | RC-01~RC-08（矩阵比对、反向验证、尾斜杠、白名单精确性） |
| `test/test_seed_rbac.py` | 17 | 17 | 0 | SD-01~SD-10 + T-01 + bootstrap `init_data.py` 失败传播/非零退出 |
| `test/test_rbac_user.py` | 43 | 43 | 0 | 用户 8 接口 × 通用 4 类（其中 `/users/me` 3 类）+ 12 个业务用例（含默认 SQLite 删除用户 `user_roles` 清理与 id 复用） |
| `test/test_rbac_role.py` | 40 | 40 | 0 | 角色 7 接口 × 通用 4 类 + 12 个业务/级联用例（含默认 SQLite 关联清理与 id 复用） |
| `test/test_rbac_permission.py` | 36 | 36 | 0 | 权限 6 接口 × 通用 4 类 + 12 个业务/级联用例（含默认 SQLite 关联清理） |
| `test/test_rbac_provider.py` | 37 | 37 | 0 | 供应商 6 接口 × 通用 4 类 + 13 个业务/级联用例 |
| `test/test_rbac_model.py` | 32 | 32 | 0 | 模型 5 接口 × 通用 4 类 + 12 个业务用例 |
| `test/test_rbac_prompt.py` | 43 | 43 | 0 | Prompt 8 接口 × 通用 4 类 + 11 个业务用例（发布人字段用例已随修复通过） |
| `test/test_rbac_knowledge.py` | 74 | 74 | 0 | 知识库 15 接口 × 通用 4 类 + 14 个业务用例（MinIO mock） |
| `test/test_rbac_tool.py` | 47 | 47 | 0 | 工具 8 接口 × 通用 4 类 + 15 个业务用例 |
| `test/test_rbac_agent.py` | 53 | 53 | 0 | Agent 10 接口 × 通用 4 类 + 13 个业务用例（发布人字段用例已随修复通过） |
| **合计** | **489** | **489** | **0** | 73/73 业务接口均覆盖 401 / 403 / 成功 |

> 说明：`test/conftest.py`、`test/helpers.py`、`test/api_utils.py` 为夹具与工具模块，不含测试用例。

### 3.1 通用覆盖约定（逐 API 覆盖表使用）

每个业务模块测试文件对模块内全部接口参数化执行 4 类测试（`/api/v1/users/me` 无权限码，仅 3 类）：

| 简称 | 测试函数模式 | 断言 |
|---|---|---|
| `T-401` | `test_<模块>_endpoint_requires_token[<方法> <路径>]` | 无 token → HTTP 401 + `{code:401,message,data:null}` |
| `T-403` | `test_<模块>_endpoint_forbidden_without_permission[<方法> <路径>]` | 仅含无关权限 `unrelated:probe` 的自定义角色用户 → HTTP 403 + `{"code":403,"message":"无权限访问该资源","data":null}` |
| `T-ADMIN` | `test_<模块>_endpoint_admin_success[<方法> <路径>]` | admin（`is_superuser=True` + `*`）→ 200、业务断言通过 |
| `T-SINGLE` | `test_<模块>_endpoint_single_permission_role_success[<方法> <路径>]` | 自定义角色**仅含该接口权限码**（`/users/me` 为无权限自定义角色）→ 200、业务断言通过 |

模块前缀：`user` / `role` / `permission` / `provider` / `model` / `prompt` / `knowledge` / `tool` / `agent`。

## 四、逐 API（73 个）覆盖表

> `通用4类` = `T-401`、`T-403`、`T-ADMIN`、`T-SINGLE`（均在对应 `test/test_rbac_<模块>.py` 中按接口 ID 参数化执行）；各行业务用例编号指向同文件的显式测试（US/RL/PM/PV/MD/PR/KN/TL/AB 系列）。结果均为实际运行结果。

### 4.1 用户 `/api/v1/users`（8）— `test/test_rbac_user.py`

| # | 方法 | 路径 | 权限码 | 覆盖用例 | 结果 |
|---:|---|---|---|---|---|
| 1 | POST | `/api/v1/users` | `user:create` | 通用4类；US-04 | 通过 |
| 2 | GET | `/api/v1/users/search` | `user:list` | 通用4类；US-03、US-04、US-10、US-14（id 复用新用户 403） | 通过 |
| 3 | GET | `/api/v1/users/me` | 仅登录 | 通用3类（T-401/T-ADMIN/T-SINGLE）；US-06、US-07、US-08、US-09、US-13、US-14（id 复用新用户 roles/permissions 均为空） | 通过 |
| 4 | GET | `/api/v1/users/{user_id}` | `user:list` | 通用4类；US-04 | 通过 |
| 5 | GET | `/api/v1/users` | `user:list` | 通用4类；US-04、US-05 | 通过 |
| 6 | PUT | `/api/v1/users/{user_id}/roles` | `user:assign` | 通用4类；US-04、US-05、US-11、US-12、US-13 | 通过 |
| 7 | GET | `/api/v1/users/{user_id}/roles` | `user:list` | 通用4类；US-04、US-11 | 通过 |
| 8 | DELETE | `/api/v1/users/{user_id}` | `user:delete` | 通用4类；US-03、US-04、US-14（默认 SQLite `user_roles` 清理与 id 复用） | 通过 |

### 4.2 角色 `/api/v1/roles`（7）— `test/test_rbac_role.py`

| # | 方法 | 路径 | 权限码 | 覆盖用例 | 结果 |
|---:|---|---|---|---|---|
| 9 | GET | `/api/v1/roles/search` | `role:list` | 通用4类；RL-03、RL-04 | 通过 |
| 10 | POST | `/api/v1/roles` | `role:create` | 通用4类；RL-03、RL-04、RL-05、RL-06 | 通过 |
| 11 | GET | `/api/v1/roles/{role_id}` | `role:list` | 通用4类；RL-04、RL-07、RL-08、RL-09 | 通过 |
| 12 | GET | `/api/v1/roles/` | `role:list` | 通用4类；RL-03、RL-04 | 通过 |
| 13 | PUT | `/api/v1/roles/{role_id}` | `role:update` | 通用4类；RL-03、RL-04、RL-07 | 通过 |
| 14 | DELETE | `/api/v1/roles/{role_id}` | `role:delete` | 通用4类；RL-03、RL-04、RL-11（默认 SQLite 关联清理与 id 复用 + FK 场景） | 通过 |
| 15 | PUT | `/api/v1/roles/{role_id}/permissions` | `role:assign` | 通用4类；RL-04、RL-08、RL-09、RL-10、PM-12、及各模块权限撤销用例（PV-11/MD-12/PR-12/KN-14/TL-12/AB-12） | 通过 |

### 4.3 权限 `/api/v1/permissions`（6）— `test/test_rbac_permission.py`

| # | 方法 | 路径 | 权限码 | 覆盖用例 | 结果 |
|---:|---|---|---|---|---|
| 16 | GET | `/api/v1/permissions/search` | `permission:list` | 通用4类；PM-03、PM-04 | 通过 |
| 17 | GET | `/api/v1/permissions/{permission_id}` | `permission:list` | 通用4类；PM-04 | 通过 |
| 18 | GET | `/api/v1/permissions/` | `permission:list` | 通用4类；PM-03、PM-04、PM-06、PM-11、PM-12、RL-10 | 通过 |
| 19 | POST | `/api/v1/permissions` | `permission:create` | 通用4类；PM-03、PM-04、PM-05、PM-06 | 通过 |
| 20 | PUT | `/api/v1/permissions/{permission_id}` | `permission:update` | 通用4类；PM-04、PM-07、PM-08 | 通过 |
| 21 | DELETE | `/api/v1/permissions/{permission_id}` | `permission:delete` | 通用4类；PM-04、PM-09（默认 SQLite 关联清理 + FK 场景）、PM-10 | 通过 |

### 4.4 模型供应商 `/api/v1/providers`（6）— `test/test_rbac_provider.py`

| # | 方法 | 路径 | 权限码 | 覆盖用例 | 结果 |
|---:|---|---|---|---|---|
| 22 | POST | `/api/v1/providers` | `provider:create` | 通用4类；PV-04、PV-05、PV-07、PV-10 | 通过 |
| 23 | GET | `/api/v1/providers` | `provider:list` | 通用4类；PV-03、PV-05、PV-06、PV-12 | 通过 |
| 24 | GET | `/api/v1/providers/{provider_id}` | `provider:list` | 通用4类；PV-03、PV-05、PV-06 | 通过 |
| 25 | PUT | `/api/v1/providers/{provider_id}` | `provider:update` | 通用4类；PV-04、PV-05、PV-08、PV-10 | 通过 |
| 26 | DELETE | `/api/v1/providers/{provider_id}` | `provider:delete` | 通用4类；PV-04、PV-05、PV-08、PV-09（FK 场景）、PV-10 | 通过 |
| 27 | POST | `/api/v1/providers/{provider_id}/test` | `provider:test` | 通用4类；PV-04、PV-05、PV-06（403 不改状态）、PV-08、PV-10、PV-11 | 通过 |

### 4.5 模型 `/api/v1/models`（5）— `test/test_rbac_model.py`

| # | 方法 | 路径 | 权限码 | 覆盖用例 | 结果 |
|---:|---|---|---|---|---|
| 28 | POST | `/api/v1/models` | `model:create` | 通用4类；MD-03、MD-04、MD-05、MD-06、MD-07、MD-10、MD-11 | 通过 |
| 29 | GET | `/api/v1/models` | `model:list` | 通用4类；MD-03、MD-04、MD-05、MD-13、PV-12 | 通过 |
| 30 | GET | `/api/v1/models/{model_id}` | `model:list` | 通用4类；MD-03、MD-04、MD-13 | 通过 |
| 31 | PUT | `/api/v1/models/{model_id}` | `model:update` | 通用4类；MD-03、MD-04、MD-05、MD-07、MD-12 | 通过 |
| 32 | DELETE | `/api/v1/models/{model_id}` | `model:delete` | 通用4类；MD-03、MD-04、MD-05、MD-09（FK 场景见 PV-09）、MD-12 | 通过 |

### 4.6 Prompt `/api/v1/prompts`（8）— `test/test_rbac_prompt.py`

| # | 方法 | 路径 | 权限码 | 覆盖用例 | 结果 |
|---:|---|---|---|---|---|
| 33 | POST | `/api/v1/prompts` | `prompt:create` | 通用4类；PR-03、PR-05、PR-06 | 通过 |
| 34 | GET | `/api/v1/prompts` | `prompt:list` | 通用4类；PR-03、PR-05 | 通过 |
| 35 | GET | `/api/v1/prompts/{prompt_id}` | `prompt:list` | 通用4类；PR-03、PR-05、PR-10、PR-11 | 通过 |
| 36 | PUT | `/api/v1/prompts/{prompt_id}` | `prompt:update` | 通用4类；PR-03、PR-05、PR-06、PR-07 | 通过 |
| 37 | DELETE | `/api/v1/prompts/{prompt_id}` | `prompt:delete` | 通用4类；PR-03、PR-05、PR-11（含 FK 场景） | 通过 |
| 38 | POST | `/api/v1/prompts/{prompt_id}/publish` | `prompt:publish` | 通用4类；PR-03、PR-05、PR-06、PR-07、PR-08（快照+发布人）、PR-09、PR-12；`test_pr08_publish_records_published_by_current_user` | 通过 |
| 39 | GET | `/api/v1/prompts/{prompt_id}/versions` | `prompt:list` | 通用4类；PR-05、PR-08、PR-09 | 通过 |
| 40 | POST | `/api/v1/prompts/{prompt_id}/rollback` | `prompt:publish` | 通用4类；PR-04、PR-05、PR-06、PR-07、PR-10 | 通过 |

### 4.7 知识库 `/api/v1/knowledge-bases`（15）— `test/test_rbac_knowledge.py`

| # | 方法 | 路径 | 权限码 | 覆盖用例 | 结果 |
|---:|---|---|---|---|---|
| 41 | POST | `/api/v1/knowledge-bases` | `knowledge:create` | 通用4类；KN-03、KN-04 | 通过 |
| 42 | GET | `/api/v1/knowledge-bases` | `knowledge:list` | 通用4类；KN-04 | 通过 |
| 43 | GET | `/api/v1/knowledge-bases/{kb_id}` | `knowledge:list` | 通用4类；KN-04、KN-10 | 通过 |
| 44 | PUT | `/api/v1/knowledge-bases/{kb_id}` | `knowledge:update` | 通用4类；KN-04 | 通过 |
| 45 | PUT | `/api/v1/knowledge-bases/{kb_id}/config` | `knowledge:update` | 通用4类；KN-03、KN-04、KN-08、KN-09 | 通过 |
| 46 | DELETE | `/api/v1/knowledge-bases/{kb_id}` | `knowledge:delete` | 通用4类；KN-03、KN-04、KN-10、KN-11 | 通过 |
| 47 | POST | `/api/v1/knowledge-bases/{kb_id}/documents` | `knowledge:upload` | 通用4类；KN-03、KN-04、KN-05、KN-06、KN-08、KN-13（MIME 拒绝） | 通过 |
| 48 | GET | `/api/v1/knowledge-bases/{kb_id}/documents` | `knowledge:list` | 通用4类；KN-04、KN-07、KN-10 | 通过 |
| 49 | DELETE | `/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}` | `knowledge:delete` | 通用4类；KN-03、KN-04、KN-10、KN-11（MinIO mock 调用与计数） | 通过 |
| 50 | POST | `/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/retry` | `knowledge:update` | 通用4类；KN-04、KN-08、KN-09、KN-13（非 failed → 43011） | 通过 |
| 51 | GET | `/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/segments` | `knowledge:list` | 通用4类；KN-04 | 通过 |
| 52 | GET | `/api/v1/knowledge-bases/{kb_id}/segments` | `knowledge:list` | 通用4类；KN-04、KN-10 | 通过 |
| 53 | PUT | `/api/v1/knowledge-bases/{kb_id}/segments/{seg_id}` | `knowledge:update` | 通用4类；KN-03、KN-04、KN-08、KN-09、KN-14 | 通过 |
| 54 | DELETE | `/api/v1/knowledge-bases/{kb_id}/segments/{seg_id}` | `knowledge:delete` | 通用4类；KN-03、KN-04、KN-10 | 通过 |
| 55 | POST | `/api/v1/knowledge-bases/{kb_id}/retrieval-test` | `knowledge:test` | 通用4类；KN-03、KN-04、KN-09、KN-12 | 通过（现有 `retrieval_test` 返回 `data=null`，仅验证权限/状态码） |

### 4.8 工具 `/api/v1/tools`（8）— `test/test_rbac_tool.py`

| # | 方法 | 路径 | 权限码 | 覆盖用例 | 结果 |
|---:|---|---|---|---|---|
| 56 | POST | `/api/v1/tools` | `tool:create` | 通用4类；TL-04、TL-05、TL-06、TL-07、TL-09 | 通过 |
| 57 | GET | `/api/v1/tools` | `tool:list` | 通用4类；TL-03、TL-05、TL-06 | 通过 |
| 58 | GET | `/api/v1/tools/{tool_id}` | `tool:list` | 通用4类；TL-03、TL-05、TL-06、TL-11 | 通过 |
| 59 | PUT | `/api/v1/tools/{tool_id}` | `tool:update` | 通用4类；TL-03、TL-05、TL-06、TL-07 | 通过 |
| 60 | DELETE | `/api/v1/tools/{tool_id}` | `tool:delete` | 通用4类；TL-04、TL-05、TL-06、TL-07、TL-10 | 通过 |
| 61 | POST | `/api/v1/tools/{tool_id}/enable` | `tool:update` | 通用4类；TL-03、TL-05、TL-06、TL-07、TL-11 | 通过 |
| 62 | POST | `/api/v1/tools/{tool_id}/disable` | `tool:update` | 通用4类；TL-03、TL-05、TL-06、TL-07、TL-11 | 通过 |
| 63 | POST | `/api/v1/tools/{tool_id}/test` | `tool:test` | 通用4类；TL-03、TL-05、TL-06、TL-07、TL-12 | 通过 |

### 4.9 Agent `/api/v1/agents`（10）— `test/test_rbac_agent.py`

| # | 方法 | 路径 | 权限码 | 覆盖用例 | 结果 |
|---:|---|---|---|---|---|
| 64 | POST | `/api/v1/agents` | `agent:create` | 通用4类；AB-03、AB-05、AB-06、AB-07、AB-13 | 通过 |
| 65 | GET | `/api/v1/agents` | `agent:list` | 通用4类；AB-03、AB-05、AB-06、AB-07、AB-13 | 通过 |
| 66 | GET | `/api/v1/agents/{agent_id}` | `agent:list` | 通用4类；AB-03、AB-05、AB-06、AB-07、AB-13 | 通过 |
| 67 | PUT | `/api/v1/agents/{agent_id}` | `agent:update` | 通用4类；AB-03、AB-05、AB-06、AB-07、AB-13 | 通过 |
| 68 | DELETE | `/api/v1/agents/{agent_id}` | `agent:delete` | 通用4类；AB-04、AB-05、AB-06、AB-07、AB-11、AB-13 | 通过 |
| 69 | POST | `/api/v1/agents/{agent_id}/start` | `agent:control` | 通用4类；AB-03、AB-05、AB-06、AB-07、AB-12、AB-13 | 通过 |
| 70 | POST | `/api/v1/agents/{agent_id}/stop` | `agent:control` | 通用4类；AB-03、AB-05、AB-06、AB-07、AB-12、AB-13 | 通过 |
| 71 | POST | `/api/v1/agents/{agent_id}/publish` | `agent:publish` | 通用4类；AB-03、AB-05、AB-06、AB-07、AB-08（快照+发布人）、AB-09、AB-12、AB-13；`test_ab08_publish_records_published_by_current_user` | 通过 |
| 72 | GET | `/api/v1/agents/{agent_id}/versions` | `agent:list` | 通用4类；AB-03、AB-05、AB-07、AB-08、AB-09、AB-13 | 通过 |
| 73 | POST | `/api/v1/agents/{agent_id}/rollback` | `agent:publish` | 通用4类；AB-03、AB-05、AB-06、AB-07、AB-10、AB-13 | 通过 |

**逐 API 覆盖结论：73/73 接口均具备 无 token→401、无权限→403、admin 成功、仅含该权限码自定义角色成功 四类覆盖（`/users/me` 无权限码，为 3 类：401、admin/仅登录成功）；全部接口及对应业务回归用例均通过。**

## 五、权限匹配 / 守卫 / 路由覆盖 / 种子用例结果

### 5.1 权限匹配 MAT-01~MAT-12（`test/test_permission.py`，全部通过）

| 用例 | 测试函数 | 结果 |
|---|---|---|
| MAT-01 超管放行 | `test_mat01_superuser_allowed_any_code` | 通过 |
| MAT-02 集合含 `*` | `test_mat02_global_wildcard_allows_all` | 通过 |
| MAT-03 精确匹配 | `test_mat03_exact_match_allowed` | 通过 |
| MAT-04 `agent:*` → `agent:list` | `test_mat04_module_wildcard_matches_list` | 通过 |
| MAT-05 `agent:*` → `agent:create` | `test_mat05_module_wildcard_matches_create` | 通过 |
| MAT-06 不同动作拒绝 | `test_mat06_other_action_denied` | 通过 |
| MAT-07 大小写不同拒绝 | `test_mat07_case_sensitive_denied` | 通过 |
| MAT-08 前缀/子串拒绝 | `test_mat08_no_prefix_or_substring_matching` | 通过 |
| MAT-09 无动作段/多段拒绝 | `test_mat09_module_wildcard_requires_action_segment` | 通过 |
| MAT-10 多角色并集 | `test_mat10_multi_role_union` | 通过 |
| MAT-11 空集合拒绝 | `test_mat11_empty_permission_set_denied` | 通过 |
| MAT-12 权限变更实时生效（DB） | `test_mat12_permission_change_takes_effect_immediately` | 通过 |
| 附加边界 | `test_collect_permission_codes_deduplicates_across_roles`、`test_collect_permission_codes_unloaded_relationship_returns_empty`、`test_has_permission_none_user_denied` | 通过 |

### 5.2 认证守卫 AG-01~AG-12 与认证/验证码 AU-01~AU-13（`test/test_auth_guard.py`，全部通过）

| 用例 | 测试函数（含参数化展开） | 结果 |
|---|---|---|
| AG-01 缺失/非 Bearer 头 401 统一格式 | `test_ag01_missing_authorization_returns_401_unified_format`、`test_ag01_non_bearer_authorization_returns_401` | 通过 |
| AG-02 非法/过期 token | `test_ag02_invalid_token_returns_401`、`test_ag02_expired_token_returns_401` | 通过 |
| AG-03 禁用用户 | `test_ag03_disabled_user_returns_401` | 通过 |
| AG-04 用户不存在 | `test_ag04_nonexistent_user_returns_401` | 通过 |
| AG-05 白名单匿名（health/captcha/login） | `test_ag05_health_is_public`、`test_ag05_captcha_get_and_post_are_public`、`test_ag05_login_endpoint_is_public` | 通过 |
| AG-06 文档匿名 | `test_ag06_docs_are_public`（4 参数） | 通过 |
| AG-07 OPTIONS 预检 | `test_ag07_options_preflight_not_blocked` | 通过 |
| AG-08 不存在路径 404 | `test_ag08_unknown_path_returns_404_not_401` | 通过 |
| AG-09 403 格式与登录态保持 | `test_ag09_forbidden_403_format_and_token_still_valid` | 通过 |
| AG-10 401 优先于 403 | `test_ag10_401_has_priority_over_403` | 通过 |
| AG-11 白名单忽略无效/过期头 | `test_ag11_public_login_ignores_invalid_authorization_header`（3 参数）、`test_ag11_public_captcha_ignores_expired_authorization_header` | 通过 |
| AG-12 错误响应统一（无 detail） | `test_ag12_error_response_uniformity_no_detail` | 通过 |
| AU-01 获取验证码 + Redis TTL | `test_au01_get_captcha_creates_redis_entry` | 通过 |
| AU-02 校验大小写不敏感且一次性删除 | `test_au02_verify_captcha_case_insensitive_and_deleted` | 通过 |
| AU-03 验证码错误 10002 | `test_au03_verify_captcha_wrong_code` | 通过 |
| AU-04 验证码一次性 10001 | `test_au04_captcha_is_one_time` | 通过 |
| AU-05 登录缺验证码 10001 | `test_au05_login_missing_captcha_key` | 通过 |
| AU-06 用户不存在 10002 | `test_au06_login_unknown_user` | 通过 |
| AU-07 密码错误 10003 | `test_au07_login_wrong_password` | 通过 |
| AU-08 登录成功/更新 last_login/JWT | `test_au08_login_success_updates_last_login_and_jwt` | 通过 |
| AU-09 禁用账号登录 10004（HTTP 200） | `test_au09_disabled_user_login_returns_biz_10004_http_200` | 通过 |
| AU-10 禁用用户持旧 token 401 | `test_au10_disabled_user_existing_token_rejected` | 通过 |
| AU-11 过期 token 401 | `test_au11_expired_token_rejected` | 通过 |
| AU-12 非法/缺失头 401 结构 | `test_au12_auth_failures_unified_structure`（3 参数） | 通过 |
| AU-13 登录 JWT 无权限字段、30 分钟 | `test_au13_login_jwt_payload_has_no_permission_fields`（admin/operator 2 参数） | 通过 |

### 5.3 路由覆盖 RC-01~RC-08（`test/test_route_coverage.py`，全部通过）

| 用例 | 测试函数 | 结果 |
|---|---|---|
| RC-01 非公开路由声明且仅声明一个权限码、均挂全局守卫 | `test_rc01_every_non_public_route_declares_permission` | 通过 |
| RC-02 73 接口矩阵（72 权限码 + `/users/me`）完全一致，无缺无多 | `test_rc02_route_matrix_matches_rbac_plan_exactly` | 通过 |
| RC-03 矩阵权限码 ⊆ 46 条种子权限码；无 `model:test`、`user:update` 预留 | `test_rc03_matrix_permission_codes_are_subset_of_seed_permissions` | 通过 |
| RC-04 公开路由不挂权限依赖、文档/health 公开 | `test_rc04_public_routes_have_no_permission_dependency` | 通过 |
| RC-05 73 个非公开路由无 token 全部 401 | `test_rc05_all_non_public_routes_return_401_without_token` | 通过 |
| RC-06 反向验证：未声明权限/权限码错误的临时路由被捕获 | `test_rc06_reverse_validation_captures_undeclared_route`、`test_rc06_reverse_validation_captures_wrong_permission_code` | 通过 |
| RC-07 `/users/me` 优先于 `/{user_id}`；尾斜杠路由精确注册 | `test_rc07_users_me_not_shadowed_by_user_id`、`test_rc07_trailing_slash_routes_registered_exactly` | 通过 |
| RC-08 白名单为精确方法+路径，无 `/api/v1` 前缀通配 | `test_rc08_whitelist_is_exact_and_has_no_prefix_wildcard`、`test_rc08_non_whitelisted_paths_require_auth` | 通过 |

### 5.4 种子与升级 SD-01~SD-10 及 T-01（`test/test_seed_rbac.py`，全部通过）

| 用例 | 测试函数 | 结果 |
|---|---|---|
| SD-01 全新库：15 表、46 权限、admin→`*`、operator→19、账号与业务种子 | `test_sd01_fresh_db_seed` | 通过 |
| SD-02 幂等：重复同步不增行、不重置 operator 密码 | `test_sd02_sync_rbac_is_idempotent` | 通过 |
| SD-03 旧库升级：旧 12 权限保留 5 条旧通配（共 51）、内置绑定覆盖、业务行数不变、新增 operator | `test_sd03_legacy_db_upgrade` | 通过 |
| SD-04 旧库升级后 operator/123456 可登录，`/users/me` 为 19 条权限 | `test_sd04_legacy_db_operator_login_and_me_permissions` | 通过 |
| SD-05 已有 admin 修复为超管、启用、关联 admin 角色且不重置密码 | `test_sd05_existing_admin_is_repaired_without_password_reset` | 通过 |
| SD-06 自定义角色/绑定/用户不受同步影响 | `test_sd06_custom_role_isolation` | 通过 |
| SD-07 内置角色被篡改绑定后重置回定义清单 | `test_sd07_builtin_role_bindings_are_reset` | 通过 |
| SD-08 bootstrap 情况 2（缺 alembic_version 有数据 → stamp + init_data；无数据/无库 → 重建） | `test_sd08_bootstrap_missing_alembic_with_data_calls_stamp_then_init`、`test_sd08_bootstrap_missing_alembic_without_data_rebuilds_fresh`、`test_sd08_bootstrap_fresh_when_db_file_missing` | 通过 |
| SD-09 bootstrap 情况 3（upgrade 成功 → init_data；失败 → 备份重建） | `test_sd09_bootstrap_upgrade_success_calls_init_data`、`test_sd09_bootstrap_upgrade_failure_backs_up_and_rebuilds` | 通过 |
| SD-08/09 补充：bootstrap 情况 2/3 中 `init_data.py` 失败时 `CalledProcessError` 向上传播 | `test_sd08_bootstrap_init_data_failure_propagates_in_missing_alembic_path`、`test_sd09_bootstrap_init_data_failure_propagates_in_upgrade_path` | 通过 |
| bootstrap 脚本入口：`init_data.py` 失败时输出错误信息并以退出码 1 退出 | `test_bootstrap_cli_entry_exits_non_zero_when_init_data_fails` | 通过 |
| SD-10 种子清单 46 条、operator 19 条、矩阵 ⊆ 种子 | `test_sd10_seed_list_and_matrix_consistency` | 通过 |
| T-01 测试不触碰根 `chenguang.db` | `test_t01_tests_do_not_touch_root_chenguang_db` + 会话级 `guard_real_database` | 通过 |

**级联与关联清理补充验证**：
- FK 开启测试库：`test_rl11_fk_on_delete_role_clears_join_tables`、`test_pm09_fk_on_delete_permission_clears_role_bindings`、`test_pr11_fk_on_delete_prompt_cascades_versions`、`test_pv09_fk_on_delete_provider_cascades_models_and_nulls_agent` 均通过。
- 默认 SQLite（`PRAGMA foreign_keys=OFF`）：角色/权限/用户删除由服务层（`RoleService.delete_role`、`PermissionService.delete_permission`、`UserService.delete_user`）在同一事务内显式清理 `role_permissions` / `user_roles` 关联行，新增用例 `test_rl11_default_sqlite_delete_role_clears_associations_and_prevents_id_reuse_leak`、`test_pm09_default_sqlite_delete_bound_permission_clears_bindings_and_revokes_access`、`test_us14_default_sqlite_delete_user_clears_user_roles_and_prevents_id_reuse_leak` 验证关联行为 0 且 id 复用不继承旧权限/旧角色（详见 7.4）。知识库/文档/分段与 Agent/版本依赖 ORM `cascade="all, delete-orphan"` 删除子记录（KN-11、AB-11 通过）。
- 更正此前表述：此前“角色/权限/Prompt 的批量删除不会触发数据库级联（关联行残留，路由查询不受影响）”不准确——SQLite 会复用被删除的最大 rowid，若新角色/新用户复用旧 id，残留关联会被新角色/新用户继承并造成权限/用户关联泄漏（角色/权限/用户现已在服务层显式清理，Prompt 版本在 FK 开启时由数据库级联删除；历史遗留孤儿关联行本轮不清理，见 7.4 遗留风险）。

## 六、完整执行输出摘要

### 6.1 指定新增测试命令（`-v`）

```text
=========================== 489 passed in 61.45s (0:01:01) ===========================
```

各文件通过/失败：13 个文件合计 489 用例全部通过：
`test_permission.py` 15/15、`test_auth_guard.py` 41/41、`test_route_coverage.py` 11/11、`test_seed_rbac.py` 17/17、`test_rbac_user.py` 43/43、`test_rbac_role.py` 40/40、`test_rbac_permission.py` 36/36、`test_rbac_provider.py` 37/37、`test_rbac_model.py` 32/32、`test_rbac_prompt.py` 43/43、`test_rbac_knowledge.py` 74/74、`test_rbac_tool.py` 47/47、`test_rbac_agent.py` 53/53。

### 6.2 全量回归（`pytest -q`）

```text
FAILED test/test_file_uploader.py::test_upload - urllib3.exceptions.MaxRetryError...
FAILED test/test_jwt.py::test_my_token - Exception: token已经过期
2 failed, 496 passed in 89.52s (0:01:29)
```

全量 496 通过 = 本次新增 489 通过 + 既有测试 7 通过；2 个失败均为既有失败（见 6.3），无本次新增失败。

### 6.3 既有失败说明（未修改现有测试）

| 既有失败 | 根因 | 处理 |
|---|---|---|
| `test/test_jwt.py::test_my_token` | 测试内置的硬编码 JWT `exp=1773754926`（2026-03）在 2026-12-20 已过期，`verify_jwt` 抛出“token已经过期” | 既有问题，保持原测试不动，如实记录 |
| `test/test_file_uploader.py::test_upload` | 尝试连接 `localhost:9000` MinIO 并上传硬编码本机路径（`C:\Users\53409\Desktop\aaa.png`），本地未启动 MinIO 导致连接被拒绝 | 既有问题，保持原测试不动，如实记录 |

## 七、已发现问题与修复/整改跟踪（最终复测均已通过）

> 首轮测试发现 2 处实现与设计不一致（Prompt/Agent 发布接口未写入 `published_by`），失败用例被完整保留并上报。开发子智能体修复后，本次复测两个用例均已 PASSED；测试断言未作任何削弱或修改。

### 7.1 Prompt 发布未写入发布人 `published_by`（已修复）

- 用例：`test/test_rbac_prompt.py::test_pr08_publish_records_published_by_current_user`
- 接口：`POST /api/v1/prompts/{prompt_id}/publish`
- 设计期望：`prompt-plan.md` Global Constraints / 2.4 / Task 1 Step 3：现有 API 未向 service 传入当前用户（`published_by` 为 NULL），**本轮仅在 `api.py` 补传当前登录用户名**。
- 首轮实际：新版本快照 `published_by` 为 `null`（`AssertionError: 期望 published_by='admin'，实际 None`）。
- 根因定位：`src/modules/prompt/api.py` 原 publish 路由仅调用 `await svc.publish(prompt_id, data)`，未注入 `get_current_user` 并传递 `current_user=user.username`（`PromptService.publish` 已支持该参数并写入 `PromptVersion.published_by`）。
- 修复：开发子智能体在 `publish_prompt` 增加 `user: User = Depends(get_current_user)` 并调用 `svc.publish(prompt_id, data, current_user=user.username)`。
- 最终复测：`test_pr08_publish_records_published_by_current_user` **PASSED**；PR-08 快照/发布人、PR-09、PR-10 等 Prompt 全部 43 个用例通过。

### 7.2 Agent 发布未写入发布人 `published_by`（已修复）

- 用例：`test/test_rbac_agent.py::test_ab08_publish_records_published_by_current_user`
- 接口：`POST /api/v1/agents/{agent_id}/publish`
- 设计期望：`agent-plan.md` Review Focus 4 / Task 1 Step 2 / AB-08：发布快照的 `published_by` 应为当前登录用户名（仅发布接口补传，回滚保持现状）。
- 首轮实际：新版本快照 `published_by` 为 `null`（`AssertionError: 期望 published_by='admin'，实际 None`）。
- 根因定位：`src/modules/agent/api.py` 原 publish 路由仅调用 `await svc.publish(agent_id, data)`，未注入/传递当前用户（`AgentService.publish` 已支持 `current_user` 并写入 `AgentVersion.published_by`）。
- 修复：开发子智能体在 `publish_agent` 增加 `user: User = Depends(get_current_user)` 并调用 `svc.publish(agent_id, data, current_user=user.username)`。
- 最终复测：`test_ab08_publish_records_published_by_current_user` **PASSED**；AB-08 快照/发布人、AB-09、AB-10 等 Agent 全部 53 个用例通过。

### 7.3 其他观察（非本次授权实现的新增缺陷，未作为失败用例固化）

1. **`init_data.py` 业务种子函数会修改模块级定义**：`seed_knowledge` 对 `KNOWLEDGE_DEFS` 内字典执行 `pop("documents")`，`seed_agents` 对 `AGENT_DEFS` 执行 `pop("model_idx")`。生产单进程单次执行不受影响（重复执行会因表非空提前返回）；但同一进程内对第二个全新数据库调用会因键缺失抛 `KeyError`。测试中通过 `copy.deepcopy` 隔离原始定义。
2. **角色业务错误的业务码形态**：`RoleService.create_role`（重复 code）与 `assign_permissions`（无效权限 ID）以字符串消息作为 `BizException` 的 `code`（如 `{"code":"角色 xxx 已经存在","message":"业务异常"}`），为既有业务实现，本轮未修改 service；测试仅断言 HTTP 200、非 200 业务码且数据未变更。
3. **SQLite 外键默认未开启**：`src/infra/database.py` 未设置 `PRAGMA foreign_keys=ON`；本次以启用外键的隔离测试库验证了设计中的级联/置空行为。默认 SQLite 下角色/权限/用户删除的关联清理已由服务层显式处理（见 7.4），知识库/文档/分段与 Agent/版本由 ORM cascade 处理。
4. **知识库检索测试**：`KnowledgeService.retrieval_test` 现有实现返回 `None`（TODO），测试仅验证权限控制与 HTTP 200/响应结构，不对检索结果内容作断言。

### 7.4 审查整改：默认 SQLite 下角色/权限/用户删除关联清理（已修复并补充回归）

- **审查发现的风险**：`src/infra/database.py` 未开启 SQLite `PRAGMA foreign_keys=ON`，原 `RoleService.delete_role` / `PermissionService.delete_permission` / `UserService.delete_user` 仅删除角色/权限/用户行，`role_permissions`、`user_roles` 关联行会残留。SQLite 默认会复用被删除的最大 rowid；若新建角色/用户复用旧 id，残留关联会被新角色/新用户继承，可能造成权限/用户关联泄漏（复审判定用户删除路径同样存在该风险）。此前报告“关联行残留、路由查询不受影响”的表述不准确，已在 5.4 节更正。
- **整改内容（开发子智能体，用户确认“本轮修复”）**：
  - `src/modules/role/service.py::delete_role`：删除角色前在同一事务内显式删除 `role_permissions`、`user_roles` 中该 `role_id` 的关联行，随后删除角色。
  - `src/modules/permission/service.py::delete_permission`：删除权限前显式删除 `role_permissions` 中该 `permission_id` 的关联行。
  - `src/modules/user/service.py::delete_user`：删除用户前在同一事务内显式删除 `user_roles` 中该 `user_id` 的关联行，随后删除用户；删除不存在用户的行为不变，未改表结构、未启用全局 PRAGMA。
  - `src/core/exceptions.py`：异常处理器补齐 `-> JSONResponse` 返回类型标注（无行为变化）；`src/core/auth.py`：仅新增注释（无行为变化）。
- **新增/收紧的回归用例（6 个新增 + 1 个收紧）**：
  1. `test/test_rbac_role.py::test_rl11_default_sqlite_delete_role_clears_associations_and_prevents_id_reuse_leak`（默认 SQLite / FK OFF）：删除绑定过权限且被用户关联的角色后，`role_permissions` 与 `user_roles` 中该角色关联行均为 0；再创建角色复用同 id 时，角色详情 `permissions == []`、新 id 关联行均为 0、原用户 `roles == []`。既有 FK ON 用例 `test_rl11_fk_on_delete_role_clears_join_tables` 仍通过。
  2. `test/test_rbac_permission.py::test_pm09_default_sqlite_delete_bound_permission_clears_bindings_and_revokes_access`（默认 SQLite / FK OFF）：删除被角色绑定的权限后 `role_permissions` 中该权限关联行为 0；持有该权限的用户下一次请求立即 403。
  3. `test/test_rbac_user.py::test_us14_default_sqlite_delete_user_clears_user_roles_and_prevents_id_reuse_leak`（默认 SQLite / FK OFF）：创建绑定 admin 角色的用户并确认其可访问 `/users/search`；删除该用户后 `user_roles` 中该 `user_id` 关联行为 0；再创建用户并断言 SQLite 复用同 id（前提校验），新用户 token 访问 `/users/me` 得到 `roles == []`、`permissions == []`，访问 `/users/search` 返回 403，不继承旧角色权限。既有用户模块与 US 用例全部通过。
  4. `test/test_seed_rbac.py::test_sd08_bootstrap_init_data_failure_propagates_in_missing_alembic_path`、`test_sd09_bootstrap_init_data_failure_propagates_in_upgrade_path`：bootstrap 情况 2/3 中 `init_data.py` 失败时 `CalledProcessError` 向上传播（不静默成功）。
  5. `test/test_seed_rbac.py::test_bootstrap_cli_entry_exits_non_zero_when_init_data_fails`：脚本入口捕获 `CalledProcessError`，输出“命令执行失败”并以退出码 1 退出；测试将脚本复制到临时目录执行，不接触项目根数据库、不启动真实子进程。
  6. `test/test_route_coverage.py::test_rc08_non_whitelisted_paths_require_auth`（收紧断言）：已注册的非白名单路径（`/api/v1/agents`、`/api/v1/roles/`、`/api/v1/users/me`）断言 401；未注册路径（`/api/v1`、`/api/v1/`、`/api/v1/health-probe`、`/health/extra`、`/api/v1/agents/1/not-exist-extra`）断言 404，不再使用 `in (401, 404)` 宽断言，并先校验测试路径的注册状态。
- **整改后复测**：上述新增/收紧用例全部通过；指定 RBAC 测试集 489/489 通过，全量 496 passed，仅剩 2 个既有失败。
- **遗留风险**：本轮仅保证此后删除角色/权限/用户时清理关联行；**历史遗留的孤儿关联行（指向已删除角色/权限/用户 id 的 `role_permissions`、`user_roles` 行）不在本轮一次性清理**。若历史库存在此类残留且 SQLite 新建角色/用户复用对应 id，仍可能继承历史关联，建议运维/升级时检查清理（或评估开启 `PRAGMA foreign_keys=ON` / 增加一次性清理脚本）。

## 八、结论

1. **权限核心**：`has_permission` / `collect_permission_codes` 五步判定、禁止前缀/子串与大小写匹配、多角色并集、权限变更实时生效（MAT-01~MAT-12）全部通过。
2. **全局守卫与错误契约**：401/403 统一 `{code,message,data}` 且无 `detail`；白名单精确匹配、文档/OPTIONS/404 行为、401 优先于 403、403 保持登录态（AG-01~AG-12）；登录业务码 10001~10004 维持 HTTP 200、JWT 不含权限字段（AU-01~AU-13）全部通过。
3. **路由覆盖**：实际路由与 rbac-plan 3.1~3.9 的 73 个接口（72 权限码 + `/users/me` 仅登录）逐条一致；矩阵权限码 ⊆ 46 条种子权限码；无 token 全部 401；反向验证可捕获未声明权限的新路由（RC-01~RC-08）全部通过。
4. **种子与升级**：全新库、幂等、旧库升级、账号保障、自定义角色隔离、内置绑定重置、bootstrap 情况 2/3/4 调用序列、清单一致性（SD-01~SD-10）与 T-01 隔离校验全部通过。
5. **逐 API 覆盖**：73/73 业务接口均覆盖 无 token 401、无权限 403、admin 成功、单权限自定义角色成功 及对应模块关键业务回归。首轮发现 2 个发布接口（Prompt、Agent）的 `published_by` 业务断言失败，开发子智能体按设计补传 `current_user` 后复测通过；最终 489 个新增用例全部通过（含审查整改新增的 6 个回归用例与 RC-08 断言收紧），73/73 接口及业务回归均通过。
6. **审查整改**：默认 SQLite 下角色/权限/用户删除已由服务层显式清理 `role_permissions`/`user_roles` 关联行，新增默认配置用例验证关联行为 0 且 id 复用不继承旧权限/旧角色；bootstrap `init_data.py` 失败传播/非零退出与 RC-08 严格断言均已补充通过。历史遗留孤儿关联行本轮不一次性清理，已在 7.4 记录为遗留风险。
7. **既有测试**：`test_jwt.py::test_my_token`（过期 token）与 `test_file_uploader.py::test_upload`（MinIO 未启动）为既有失败，未修改现有测试；全量 `pytest -q` 结果为 2 failed（均为既有失败）、496 passed。
8. **测试隔离**：所有测试使用临时/复制 SQLite 与独立 fakeredis，未读写项目根 `chenguang.db`（哈希执行前后一致）；MinIO 调用经 mock 隔离，未发起外部网络请求。

> 本轮测试未修改生产代码，未削弱既有断言（仅按审查意见收紧 RC-08 断言并新增回归用例）；生产代码的发布人修复与关联清理整改由开发子智能体完成；未提交 git。最终状态：指定 RBAC 测试集 489/489 通过，全量测试 496 passed / 2 failed（均为既有失败）。
