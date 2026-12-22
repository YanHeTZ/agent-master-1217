# RBAC 模块单元测试报告

- 报告日期：2026-12-21
- 测试对象：辰光 Agent 平台后端 RBAC 授权模块（用户 / 角色 / 权限 / 认证守卫 / 路由覆盖 / 种子升级，共 73 个受保护业务接口 + 3 个公开接口）
- 执行人：`rbac-test-agent`
- 工作目录：`C:\Users\yan\Desktop\platform`

> 2026-12-22 增补：新增 `src/modules/rbac` 授权子模块与 5 个接口，受保护业务接口由 73 增至 78，全量用例由 506 增至 530。本轮增量测试见 `docs/test/backend/rbac-authorization-test-report.md`；本文档保留为 2026-12-21 的阶段性记录。

## 1. 测试环境与命令

### 1.1 环境

| 项 | 值 |
|---|---|
| 操作系统 | Windows 11 |
| 解释器 | `.venv/Scripts/python.exe`，Python **3.15.3** |
| pytest | **9.0.2** |
| pytest-asyncio | 1.3.0（异步用例均使用 `@pytest.mark.asyncio`，仓库无全局 pytest 配置） |
| FastAPI | 0.135.1 |
| SQLAlchemy | 2.0.48（async，aiosqlite 0.22.1） |
| Pydantic | 2.14.4 |
| httpx | 0.28.1（`ASGITransport` 直连 ASGI，不监听网络端口） |
| fakeredis | 2.39.0（异步 fakeredis.aioredis） |
| PyJWT | 2.12.1 |
| minio | 7.2.20（仅用于被测代码导入；测试内以内存桩隔离） |

### 1.2 执行命令与结果

> 下表耗时为本次运行值，机器负载与环境不同会有波动；通过/失败/收集计数为真实输出。

| 目的 | 命令 | 结果 |
|---|---|---|
| 全量回归 | `.venv/Scripts/python.exe -m pytest -q` | **506 passed，0 failed，0 skipped**，71.47s |
| RBAC 指定测试集 | `.venv/Scripts/python.exe -m pytest -q test/test_rbac_*.py test/test_auth_guard.py test/test_route_coverage.py test/test_seed_rbac.py test/test_permission.py` | **496 passed，0 failed，0 skipped**，66.10s |
| 收集计数 | `.venv/Scripts/python.exe -m pytest --collect-only -q` | **506 tests collected** |

> 说明：RBAC 指定测试集共 408（9 个 `test_rbac_*` 模块文件）+ 42（auth_guard）+ 11（route_coverage）+ 20（seed_rbac）+ 15（permission）= **496**；全量 506 = 496 + test_jwt 3 + test_file_uploader 2 + test_password 2 + test_sample 2 + test_async_sample 1。本轮新增 3 个用例（`test_sd12_repeated_business_seed_same_process_keeps_defs_and_data`、`test_production_engine_enables_sqlite_foreign_keys`、`test_kn15_retrieval_checks_kb_existence_before_empty_query`），总数由 503 增至 506。

## 2. 夹具隔离说明

`test/conftest.py` 保证测试完全不触碰项目根 `chenguang.db`：

1. **临时 SQLite 模板库**：会话开始时在 `tmp_path_factory` 下建临时库，`Base.metadata.create_all` 后执行 `init_data.sync_rbac` 生成模板；每个测试再把模板 `shutil.copyfile` 到自己的 `tmp_path/test.db`，得到完全独立、可写可弃的库。
2. **依赖覆盖**：测试客户端通过 `app.dependency_overrides[get_db]` 注入临时会话工厂；`get_redis_client` 覆盖为独立 fakeredis 实例，绝不连接真实 Redis。
3. **不触发 lifespan**：使用 `httpx.ASGITransport`，不执行 MinIO 桶创建等启动副作用。
4. **MinIO 隔离**：知识库上传/删除的 `upload_file` / `delete_object` 在用例内以内存桩 monkeypatch，不发起网络请求。
5. **根库守护**：`conftest.py` 的会话级 `guard_real_database` 对 `chenguang.db` 做 SHA-256 前后比对；用例 `test_seed_rbac.py::test_t01_tests_do_not_touch_root_chenguang_db` 再次显式校验。
6. **外键场景**：`fk_session_factory` 为需要验证数据库级联的用例单独开启 `PRAGMA foreign_keys=ON`；普通 `session_factory` 保持 SQLite 默认（外键关闭），用于验证服务层显式清理。

根库实测（本轮全量与指定集运行前后各取一次）：`chenguang.db` 修改时间仍为 **2026-12-20 22:20:20**（早于本次 2026-12-21 的全部测试运行），大小 122880 字节，SHA-256 为 `968955d925b8bf88b9fe672174a6deab3d38e2a82f36dc63b0e56d8f33305f99`，两次取值完全一致，未被测试修改。T-01 与守卫用例均通过。新增的生产引擎 PRAGMA 用例只读取 `PRAGMA foreign_keys`，不写任何表。

## 3. 测试文件与用例统计

| 测试文件 | 用例数 | 主要职责 |
|---|---:|---|
| `test/test_permission.py` | 15 | MAT-01~MAT-12：权限判定五步规则、禁止前缀/子串/大小写、多角色并集、权限变更即时生效 |
| `test/test_auth_guard.py` | 42 | AG-01~AG-12、AU-01~AU-13：全局守卫、401/403/404/405/422 统一格式、白名单、OPTIONS、登录/验证码业务码、JWT payload |
| `test/test_route_coverage.py` | 11 | RC-01~RC-08：73 接口矩阵核对、依赖标记唯一性、反向验证、尾斜杠、白名单精确性 |
| `test/test_seed_rbac.py` | 20 | SD-01~SD-12、T-01、生产引擎 PRAGMA：全新库/幂等/同进程重复播种/旧库升级/自定义角色隔离/bootstrap 路径/孤儿清理/根库隔离/外键开关 |
| `test/test_rbac_user.py` | 43 | 用户 8 接口 × 401/403/成功 + US-03~US-14 |
| `test/test_rbac_role.py` | 41 | 角色 7 接口 × 401/403/成功 + RL-03~RL-12、整数业务码、FK/默认级联 |
| `test/test_rbac_permission.py` | 36 | 权限 6 接口 × 401/403/成功 + PM-03~PM-12、FK/默认级联 |
| `test/test_rbac_provider.py` | 37 | 供应商 6 接口 × 401/403/成功 + PV-03~PV-12 |
| `test/test_rbac_model.py` | 32 | 模型 5 接口 × 401/403/成功 + MD-03~MD-13 |
| `test/test_rbac_prompt.py` | 43 | Prompt 8 接口 × 401/403/成功 + PR-03~PR-12（含 FK-off 显式删除版本断言） |
| `test/test_rbac_knowledge.py` | 76 | 知识库 15 接口 × 401/403/成功 + KN-03~KN-15 + 检索排序/阈值/截断/空查询顺序边界回归 |
| `test/test_rbac_tool.py` | 47 | 工具 8 接口 × 401/403/成功 + TL-03~TL-12 |
| `test/test_rbac_agent.py` | 53 | Agent 10 接口 × 401/403/成功 + AB-03~AB-13 |
| `test/test_jwt.py` | 3 | JWT 编解码（含修复后的 `test_my_token`） |
| `test/test_file_uploader.py` | 2 | MinIO 上传调用序列（修复：内存 Fake 客户端，去除外部依赖） |
| `test/test_password.py` | 2 | 密码哈希 |
| `test/test_sample.py` | 2 | 示例 |
| `test/test_async_sample.py` | 1 | 异步示例 |
| **合计** | **506** | |

## 4. 逐 API 覆盖表（73 个受保护接口）

> 每个接口均覆盖：无 token → HTTP 401 统一格式；无权限 → HTTP 403 `无权限访问该资源`；admin（超管 + `*`）成功；仅持有该接口权限码的自定义角色成功。参数化用例 ID 中的 `<METHOD> <path>` 与接口一一对应。所有行结果为 **PASS**。

| # | 模块 | 接口 | 权限码 | 401 无 token | 403 无权限 | 成功（admin/单权限） | 关键回归用例 | 结果 |
|---|---|---|---|---|---|---|---|---|
| 1 | 用户 | `POST /api/v1/users` | `user:create` | `requires_token[POST /api/v1/users]` | `forbidden_without_permission[POST /api/v1/users]` | `admin_success[POST /api/v1/users]` + `single_permission_role_success[POST /api/v1/users]` | US 通用 | PASS |
| 2 | 用户 | `GET /api/v1/users/search` | `user:list` | `requires_token[GET /api/v1/users/search]` | `forbidden_without_permission[GET /api/v1/users/search]` | `admin_success[GET /api/v1/users/search]` + `single_permission_role_success[GET /api/v1/users/search]` | US-10 | PASS |
| 3 | 用户 | `GET /api/v1/users/me` | `仅登录` | `requires_token[GET /api/v1/users/me]` | `—`（仅登录） | `admin_success[GET /api/v1/users/me]` + `single_permission_role_success[GET /api/v1/users/me]` | US-06/07/08/09 | PASS |
| 4 | 用户 | `GET /api/v1/users/{user_id}` | `user:list` | `requires_token[GET /api/v1/users/{user_id}]` | `forbidden_without_permission[GET /api/v1/users/{user_id}]` | `admin_success[GET /api/v1/users/{user_id}]` + `single_permission_role_success[GET /api/v1/users/{user_id}]` | US-04 | PASS |
| 5 | 用户 | `GET /api/v1/users` | `user:list` | `requires_token[GET /api/v1/users]` | `forbidden_without_permission[GET /api/v1/users]` | `admin_success[GET /api/v1/users]` + `single_permission_role_success[GET /api/v1/users]` | US-04 | PASS |
| 6 | 用户 | `PUT /api/v1/users/{user_id}/roles` | `user:assign` | `requires_token[PUT /api/v1/users/{user_id}/roles]` | `forbidden_without_permission[PUT /api/v1/users/{user_id}/roles]` | `admin_success[PUT /api/v1/users/{user_id}/roles]` + `single_permission_role_success[PUT /api/v1/users/{user_id}/roles]` | US-05/11/12/13 | PASS |
| 7 | 用户 | `GET /api/v1/users/{assigned_user_id}/roles` | `user:list` | `requires_token[GET /api/v1/users/{assigned_user_id}/roles]` | `forbidden_without_permission[GET /api/v1/users/{assigned_user_id}/roles]` | `admin_success[GET /api/v1/users/{assigned_user_id}/roles]` + `single_permission_role_success[GET /api/v1/users/{assigned_user_id}/roles]` | US-12 | PASS |
| 8 | 用户 | `DELETE /api/v1/users/{user_id}` | `user:delete` | `requires_token[DELETE /api/v1/users/{user_id}]` | `forbidden_without_permission[DELETE /api/v1/users/{user_id}]` | `admin_success[DELETE /api/v1/users/{user_id}]` + `single_permission_role_success[DELETE /api/v1/users/{user_id}]` | US-14 | PASS |
| 9 | 角色 | `GET /api/v1/roles/search` | `role:list` | `requires_token[GET /api/v1/roles/search]` | `forbidden_without_permission[GET /api/v1/roles/search]` | `admin_success[GET /api/v1/roles/search]` + `single_permission_role_success[GET /api/v1/roles/search]` | RL-04/12 | PASS |
| 10 | 角色 | `POST /api/v1/roles` | `role:create` | `requires_token[POST /api/v1/roles]` | `forbidden_without_permission[POST /api/v1/roles]` | `admin_success[POST /api/v1/roles]` + `single_permission_role_success[POST /api/v1/roles]` | RL-05/06 | PASS |
| 11 | 角色 | `GET /api/v1/roles/{role_id}` | `role:list` | `requires_token[GET /api/v1/roles/{role_id}]` | `forbidden_without_permission[GET /api/v1/roles/{role_id}]` | `admin_success[GET /api/v1/roles/{role_id}]` + `single_permission_role_success[GET /api/v1/roles/{role_id}]` | RL-04/08 | PASS |
| 12 | 角色 | `GET /api/v1/roles/` | `role:list` | `requires_token[GET /api/v1/roles/]` | `forbidden_without_permission[GET /api/v1/roles/]` | `admin_success[GET /api/v1/roles/]` + `single_permission_role_success[GET /api/v1/roles/]` | RL-04 | PASS |
| 13 | 角色 | `PUT /api/v1/roles/{role_id}` | `role:update` | `requires_token[PUT /api/v1/roles/{role_id}]` | `forbidden_without_permission[PUT /api/v1/roles/{role_id}]` | `admin_success[PUT /api/v1/roles/{role_id}]` + `single_permission_role_success[PUT /api/v1/roles/{role_id}]` | RL-07 | PASS |
| 14 | 角色 | `DELETE /api/v1/roles/{role_id}` | `role:delete` | `requires_token[DELETE /api/v1/roles/{role_id}]` | `forbidden_without_permission[DELETE /api/v1/roles/{role_id}]` | `admin_success[DELETE /api/v1/roles/{role_id}]` + `single_permission_role_success[DELETE /api/v1/roles/{role_id}]` | RL-11(FK/默认) | PASS |
| 15 | 角色 | `PUT /api/v1/roles/{role_id}/permissions` | `role:assign` | `requires_token[PUT /api/v1/roles/{role_id}/permissions]` | `forbidden_without_permission[PUT /api/v1/roles/{role_id}/permissions]` | `admin_success[PUT /api/v1/roles/{role_id}/permissions]` + `single_permission_role_success[PUT /api/v1/roles/{role_id}/permissions]` | RL-08/09/10 | PASS |
| 16 | 权限 | `GET /api/v1/permissions/search` | `permission:list` | `requires_token[GET /api/v1/permissions/search]` | `forbidden_without_permission[GET /api/v1/permissions/search]` | `admin_success[GET /api/v1/permissions/search]` + `single_permission_role_success[GET /api/v1/permissions/search]` | PM-04 | PASS |
| 17 | 权限 | `GET /api/v1/permissions/{existing_perm_id}` | `permission:list` | `requires_token[GET /api/v1/permissions/{existing_perm_id}]` | `forbidden_without_permission[GET /api/v1/permissions/{existing_perm_id}]` | `admin_success[GET /api/v1/permissions/{existing_perm_id}]` + `single_permission_role_success[GET /api/v1/permissions/{existing_perm_id}]` | PM-04/07 | PASS |
| 18 | 权限 | `GET /api/v1/permissions/` | `permission:list` | `requires_token[GET /api/v1/permissions/]` | `forbidden_without_permission[GET /api/v1/permissions/]` | `admin_success[GET /api/v1/permissions/]` + `single_permission_role_success[GET /api/v1/permissions/]` | PM-11/12 | PASS |
| 19 | 权限 | `POST /api/v1/permissions` | `permission:create` | `requires_token[POST /api/v1/permissions]` | `forbidden_without_permission[POST /api/v1/permissions]` | `admin_success[POST /api/v1/permissions]` + `single_permission_role_success[POST /api/v1/permissions]` | PM-05/06 | PASS |
| 20 | 权限 | `PUT /api/v1/permissions/{permission_id}` | `permission:update` | `requires_token[PUT /api/v1/permissions/{permission_id}]` | `forbidden_without_permission[PUT /api/v1/permissions/{permission_id}]` | `admin_success[PUT /api/v1/permissions/{permission_id}]` + `single_permission_role_success[PUT /api/v1/permissions/{permission_id}]` | PM-07/08 | PASS |
| 21 | 权限 | `DELETE /api/v1/permissions/{permission_id}` | `permission:delete` | `requires_token[DELETE /api/v1/permissions/{permission_id}]` | `forbidden_without_permission[DELETE /api/v1/permissions/{permission_id}]` | `admin_success[DELETE /api/v1/permissions/{permission_id}]` + `single_permission_role_success[DELETE /api/v1/permissions/{permission_id}]` | PM-09/10 | PASS |
| 22 | 供应商 | `POST /api/v1/providers` | `provider:create` | `requires_token[POST /api/v1/providers]` | `forbidden_without_permission[POST /api/v1/providers]` | `admin_success[POST /api/v1/providers]` + `single_permission_role_success[POST /api/v1/providers]` | PV-04 | PASS |
| 23 | 供应商 | `GET /api/v1/providers` | `provider:list` | `requires_token[GET /api/v1/providers]` | `forbidden_without_permission[GET /api/v1/providers]` | `admin_success[GET /api/v1/providers]` + `single_permission_role_success[GET /api/v1/providers]` | PV-03/05/12 | PASS |
| 24 | 供应商 | `GET /api/v1/providers/{provider_id}` | `provider:list` | `requires_token[GET /api/v1/providers/{provider_id}]` | `forbidden_without_permission[GET /api/v1/providers/{provider_id}]` | `admin_success[GET /api/v1/providers/{provider_id}]` + `single_permission_role_success[GET /api/v1/providers/{provider_id}]` | PV-03/05 | PASS |
| 25 | 供应商 | `PUT /api/v1/providers/{provider_id}` | `provider:update` | `requires_token[PUT /api/v1/providers/{provider_id}]` | `forbidden_without_permission[PUT /api/v1/providers/{provider_id}]` | `admin_success[PUT /api/v1/providers/{provider_id}]` + `single_permission_role_success[PUT /api/v1/providers/{provider_id}]` | PV-04 | PASS |
| 26 | 供应商 | `DELETE /api/v1/providers/{provider_id}` | `provider:delete` | `requires_token[DELETE /api/v1/providers/{provider_id}]` | `forbidden_without_permission[DELETE /api/v1/providers/{provider_id}]` | `admin_success[DELETE /api/v1/providers/{provider_id}]` + `single_permission_role_success[DELETE /api/v1/providers/{provider_id}]` | PV-09 | PASS |
| 27 | 供应商 | `POST /api/v1/providers/{provider_id}/test` | `provider:test` | `requires_token[POST /api/v1/providers/{provider_id}/test]` | `forbidden_without_permission[POST /api/v1/providers/{provider_id}/test]` | `admin_success[POST /api/v1/providers/{provider_id}/test]` + `single_permission_role_success[POST /api/v1/providers/{provider_id}/test]` | PV-06/11 | PASS |
| 28 | 模型 | `POST /api/v1/models` | `model:create` | `requires_token[POST /api/v1/models]` | `forbidden_without_permission[POST /api/v1/models]` | `admin_success[POST /api/v1/models]` + `single_permission_role_success[POST /api/v1/models]` | MD-11 | PASS |
| 29 | 模型 | `GET /api/v1/models` | `model:list` | `requires_token[GET /api/v1/models]` | `forbidden_without_permission[GET /api/v1/models]` | `admin_success[GET /api/v1/models]` + `single_permission_role_success[GET /api/v1/models]` | MD-03/04/05/13 | PASS |
| 30 | 模型 | `GET /api/v1/models/{model_id}` | `model:list` | `requires_token[GET /api/v1/models/{model_id}]` | `forbidden_without_permission[GET /api/v1/models/{model_id}]` | `admin_success[GET /api/v1/models/{model_id}]` + `single_permission_role_success[GET /api/v1/models/{model_id}]` | MD-03/06 | PASS |
| 31 | 模型 | `PUT /api/v1/models/{model_id}` | `model:update` | `requires_token[PUT /api/v1/models/{model_id}]` | `forbidden_without_permission[PUT /api/v1/models/{model_id}]` | `admin_success[PUT /api/v1/models/{model_id}]` + `single_permission_role_success[PUT /api/v1/models/{model_id}]` | MD-10/11/12 | PASS |
| 32 | 模型 | `DELETE /api/v1/models/{model_id}` | `model:delete` | `requires_token[DELETE /api/v1/models/{model_id}]` | `forbidden_without_permission[DELETE /api/v1/models/{model_id}]` | `admin_success[DELETE /api/v1/models/{model_id}]` + `single_permission_role_success[DELETE /api/v1/models/{model_id}]` | MD-11 | PASS |
| 33 | Prompt | `POST /api/v1/prompts` | `prompt:create` | `requires_token[POST /api/v1/prompts]` | `forbidden_without_permission[POST /api/v1/prompts]` | `admin_success[POST /api/v1/prompts]` + `single_permission_role_success[POST /api/v1/prompts]` | PR-06 | PASS |
| 34 | Prompt | `GET /api/v1/prompts` | `prompt:list` | `requires_token[GET /api/v1/prompts]` | `forbidden_without_permission[GET /api/v1/prompts]` | `admin_success[GET /api/v1/prompts]` + `single_permission_role_success[GET /api/v1/prompts]` | PR-05 | PASS |
| 35 | Prompt | `GET /api/v1/prompts/{prompt_id}` | `prompt:list` | `requires_token[GET /api/v1/prompts/{prompt_id}]` | `forbidden_without_permission[GET /api/v1/prompts/{prompt_id}]` | `admin_success[GET /api/v1/prompts/{prompt_id}]` + `single_permission_role_success[GET /api/v1/prompts/{prompt_id}]` | PR-05 | PASS |
| 36 | Prompt | `PUT /api/v1/prompts/{prompt_id}` | `prompt:update` | `requires_token[PUT /api/v1/prompts/{prompt_id}]` | `forbidden_without_permission[PUT /api/v1/prompts/{prompt_id}]` | `admin_success[PUT /api/v1/prompts/{prompt_id}]` + `single_permission_role_success[PUT /api/v1/prompts/{prompt_id}]` | PR-06/07 | PASS |
| 37 | Prompt | `DELETE /api/v1/prompts/{prompt_id}` | `prompt:delete` | `requires_token[DELETE /api/v1/prompts/{prompt_id}]` | `forbidden_without_permission[DELETE /api/v1/prompts/{prompt_id}]` | `admin_success[DELETE /api/v1/prompts/{prompt_id}]` + `single_permission_role_success[DELETE /api/v1/prompts/{prompt_id}]` | PR-11 | PASS |
| 38 | Prompt | `POST /api/v1/prompts/{prompt_id}/publish` | `prompt:publish` | `requires_token[POST /api/v1/prompts/{prompt_id}/publish]` | `forbidden_without_permission[POST /api/v1/prompts/{prompt_id}/publish]` | `admin_success[POST /api/v1/prompts/{prompt_id}/publish]` + `single_permission_role_success[POST /api/v1/prompts/{prompt_id}/publish]` | PR-08/09/12 | PASS |
| 39 | Prompt | `GET /api/v1/prompts/{prompt_id}/versions` | `prompt:list` | `requires_token[GET /api/v1/prompts/{prompt_id}/versions]` | `forbidden_without_permission[GET /api/v1/prompts/{prompt_id}/versions]` | `admin_success[GET /api/v1/prompts/{prompt_id}/versions]` + `single_permission_role_success[GET /api/v1/prompts/{prompt_id}/versions]` | PR-09 | PASS |
| 40 | Prompt | `POST /api/v1/prompts/{prompt_id}/rollback` | `prompt:publish` | `requires_token[POST /api/v1/prompts/{prompt_id}/rollback]` | `forbidden_without_permission[POST /api/v1/prompts/{prompt_id}/rollback]` | `admin_success[POST /api/v1/prompts/{prompt_id}/rollback]` + `single_permission_role_success[POST /api/v1/prompts/{prompt_id}/rollback]` | PR-10 | PASS |
| 41 | 知识库 | `POST /api/v1/knowledge-bases` | `knowledge:create` | `requires_token[POST /api/v1/knowledge-bases]` | `forbidden_without_permission[POST /api/v1/knowledge-bases]` | `admin_success[POST /api/v1/knowledge-bases]` + `single_permission_role_success[POST /api/v1/knowledge-bases]` | KN-03 | PASS |
| 42 | 知识库 | `GET /api/v1/knowledge-bases` | `knowledge:list` | `requires_token[GET /api/v1/knowledge-bases]` | `forbidden_without_permission[GET /api/v1/knowledge-bases]` | `admin_success[GET /api/v1/knowledge-bases]` + `single_permission_role_success[GET /api/v1/knowledge-bases]` | KN-04 | PASS |
| 43 | 知识库 | `GET /api/v1/knowledge-bases/{kb_id}` | `knowledge:list` | `requires_token[GET /api/v1/knowledge-bases/{kb_id}]` | `forbidden_without_permission[GET /api/v1/knowledge-bases/{kb_id}]` | `admin_success[GET /api/v1/knowledge-bases/{kb_id}]` + `single_permission_role_success[GET /api/v1/knowledge-bases/{kb_id}]` | KN-04/10 | PASS |
| 44 | 知识库 | `PUT /api/v1/knowledge-bases/{kb_id}` | `knowledge:update` | `requires_token[PUT /api/v1/knowledge-bases/{kb_id}]` | `forbidden_without_permission[PUT /api/v1/knowledge-bases/{kb_id}]` | `admin_success[PUT /api/v1/knowledge-bases/{kb_id}]` + `single_permission_role_success[PUT /api/v1/knowledge-bases/{kb_id}]` | KN-03 | PASS |
| 45 | 知识库 | `PUT /api/v1/knowledge-bases/{kb_id}/config` | `knowledge:update` | `requires_token[PUT /api/v1/knowledge-bases/{kb_id}/config]` | `forbidden_without_permission[PUT /api/v1/knowledge-bases/{kb_id}/config]` | `admin_success[PUT /api/v1/knowledge-bases/{kb_id}/config]` + `single_permission_role_success[PUT /api/v1/knowledge-bases/{kb_id}/config]` | KN-08/09 | PASS |
| 46 | 知识库 | `DELETE /api/v1/knowledge-bases/{kb_id}` | `knowledge:delete` | `requires_token[DELETE /api/v1/knowledge-bases/{kb_id}]` | `forbidden_without_permission[DELETE /api/v1/knowledge-bases/{kb_id}]` | `admin_success[DELETE /api/v1/knowledge-bases/{kb_id}]` + `single_permission_role_success[DELETE /api/v1/knowledge-bases/{kb_id}]` | KN-11 | PASS |
| 47 | 知识库 | `POST /api/v1/knowledge-bases/{kb_id}/documents` | `knowledge:upload` | `requires_token[POST /api/v1/knowledge-bases/{kb_id}/documents]` | `forbidden_without_permission[POST /api/v1/knowledge-bases/{kb_id}/documents]` | `admin_success[POST /api/v1/knowledge-bases/{kb_id}/documents]` + `single_permission_role_success[POST /api/v1/knowledge-bases/{kb_id}/documents]` | KN-05/06/13 | PASS |
| 48 | 知识库 | `GET /api/v1/knowledge-bases/{kb_id}/documents` | `knowledge:list` | `requires_token[GET /api/v1/knowledge-bases/{kb_id}/documents]` | `forbidden_without_permission[GET /api/v1/knowledge-bases/{kb_id}/documents]` | `admin_success[GET /api/v1/knowledge-bases/{kb_id}/documents]` + `single_permission_role_success[GET /api/v1/knowledge-bases/{kb_id}/documents]` | KN-07 | PASS |
| 49 | 知识库 | `DELETE /api/v1/knowledge-bases/{kb_id}/documents/{doc_id}` | `knowledge:delete` | `requires_token[DELETE /api/v1/knowledge-bases/{kb_id}/documents/{doc_id}]` | `forbidden_without_permission[DELETE /api/v1/knowledge-bases/{kb_id}/documents/{doc_id}]` | `admin_success[DELETE /api/v1/knowledge-bases/{kb_id}/documents/{doc_id}]` + `single_permission_role_success[DELETE /api/v1/knowledge-bases/{kb_id}/documents/{doc_id}]` | KN-11 | PASS |
| 50 | 知识库 | `POST /api/v1/knowledge-bases/{kb_id}/documents/{failed_doc_id}/retry` | `knowledge:update` | `requires_token[POST /api/v1/knowledge-bases/{kb_id}/documents/{failed_doc_id}/retry]` | `forbidden_without_permission[POST /api/v1/knowledge-bases/{kb_id}/documents/{failed_doc_id}/retry]` | `admin_success[POST /api/v1/knowledge-bases/{kb_id}/documents/{failed_doc_id}/retry]` + `single_permission_role_success[POST /api/v1/knowledge-bases/{kb_id}/documents/{failed_doc_id}/retry]` | KN-08/13 | PASS |
| 51 | 知识库 | `GET /api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/segments` | `knowledge:list` | `requires_token[GET /api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/segments]` | `forbidden_without_permission[GET /api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/segments]` | `admin_success[GET /api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/segments]` + `single_permission_role_success[GET /api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/segments]` | KN-04 | PASS |
| 52 | 知识库 | `GET /api/v1/knowledge-bases/{kb_id}/segments` | `knowledge:list` | `requires_token[GET /api/v1/knowledge-bases/{kb_id}/segments]` | `forbidden_without_permission[GET /api/v1/knowledge-bases/{kb_id}/segments]` | `admin_success[GET /api/v1/knowledge-bases/{kb_id}/segments]` + `single_permission_role_success[GET /api/v1/knowledge-bases/{kb_id}/segments]` | KN-04/10 | PASS |
| 53 | 知识库 | `PUT /api/v1/knowledge-bases/{kb_id}/segments/{seg_id}` | `knowledge:update` | `requires_token[PUT /api/v1/knowledge-bases/{kb_id}/segments/{seg_id}]` | `forbidden_without_permission[PUT /api/v1/knowledge-bases/{kb_id}/segments/{seg_id}]` | `admin_success[PUT /api/v1/knowledge-bases/{kb_id}/segments/{seg_id}]` + `single_permission_role_success[PUT /api/v1/knowledge-bases/{kb_id}/segments/{seg_id}]` | KN-08/14 | PASS |
| 54 | 知识库 | `DELETE /api/v1/knowledge-bases/{kb_id}/segments/{seg_id}` | `knowledge:delete` | `requires_token[DELETE /api/v1/knowledge-bases/{kb_id}/segments/{seg_id}]` | `forbidden_without_permission[DELETE /api/v1/knowledge-bases/{kb_id}/segments/{seg_id}]` | `admin_success[DELETE /api/v1/knowledge-bases/{kb_id}/segments/{seg_id}]` + `single_permission_role_success[DELETE /api/v1/knowledge-bases/{kb_id}/segments/{seg_id}]` | KN-10 | PASS |
| 55 | 知识库 | `POST /api/v1/knowledge-bases/{kb_id}/retrieval-test` | `knowledge:test` | `requires_token[POST /api/v1/knowledge-bases/{kb_id}/retrieval-test]` | `forbidden_without_permission[POST /api/v1/knowledge-bases/{kb_id}/retrieval-test]` | `admin_success[POST /api/v1/knowledge-bases/{kb_id}/retrieval-test]` + `single_permission_role_success[POST /api/v1/knowledge-bases/{kb_id}/retrieval-test]` | KN-09/12 + 新增排序/阈值/截断/空查询顺序边界 | PASS |
| 56 | 工具 | `POST /api/v1/tools` | `tool:create` | `requires_token[POST /api/v1/tools]` | `forbidden_without_permission[POST /api/v1/tools]` | `admin_success[POST /api/v1/tools]` + `single_permission_role_success[POST /api/v1/tools]` | TL-04/09 | PASS |
| 57 | 工具 | `GET /api/v1/tools` | `tool:list` | `requires_token[GET /api/v1/tools]` | `forbidden_without_permission[GET /api/v1/tools]` | `admin_success[GET /api/v1/tools]` + `single_permission_role_success[GET /api/v1/tools]` | TL-05 | PASS |
| 58 | 工具 | `GET /api/v1/tools/{tool_id}` | `tool:list` | `requires_token[GET /api/v1/tools/{tool_id}]` | `forbidden_without_permission[GET /api/v1/tools/{tool_id}]` | `admin_success[GET /api/v1/tools/{tool_id}]` + `single_permission_role_success[GET /api/v1/tools/{tool_id}]` | TL-05 | PASS |
| 59 | 工具 | `PUT /api/v1/tools/{tool_id}` | `tool:update` | `requires_token[PUT /api/v1/tools/{tool_id}]` | `forbidden_without_permission[PUT /api/v1/tools/{tool_id}]` | `admin_success[PUT /api/v1/tools/{tool_id}]` + `single_permission_role_success[PUT /api/v1/tools/{tool_id}]` | TL-03/07 | PASS |
| 60 | 工具 | `DELETE /api/v1/tools/{tool_id}` | `tool:delete` | `requires_token[DELETE /api/v1/tools/{tool_id}]` | `forbidden_without_permission[DELETE /api/v1/tools/{tool_id}]` | `admin_success[DELETE /api/v1/tools/{tool_id}]` + `single_permission_role_success[DELETE /api/v1/tools/{tool_id}]` | TL-04/10 | PASS |
| 61 | 工具 | `POST /api/v1/tools/{tool_id}/enable` | `tool:update` | `requires_token[POST /api/v1/tools/{tool_id}/enable]` | `forbidden_without_permission[POST /api/v1/tools/{tool_id}/enable]` | `admin_success[POST /api/v1/tools/{tool_id}/enable]` + `single_permission_role_success[POST /api/v1/tools/{tool_id}/enable]` | TL-03/11 | PASS |
| 62 | 工具 | `POST /api/v1/tools/{tool_id}/disable` | `tool:update` | `requires_token[POST /api/v1/tools/{tool_id}/disable]` | `forbidden_without_permission[POST /api/v1/tools/{tool_id}/disable]` | `admin_success[POST /api/v1/tools/{tool_id}/disable]` + `single_permission_role_success[POST /api/v1/tools/{tool_id}/disable]` | TL-03/11 | PASS |
| 63 | 工具 | `POST /api/v1/tools/{tool_id}/test` | `tool:test` | `requires_token[POST /api/v1/tools/{tool_id}/test]` | `forbidden_without_permission[POST /api/v1/tools/{tool_id}/test]` | `admin_success[POST /api/v1/tools/{tool_id}/test]` + `single_permission_role_success[POST /api/v1/tools/{tool_id}/test]` | TL-06/12 | PASS |
| 64 | Agent | `POST /api/v1/agents` | `agent:create` | `requires_token[POST /api/v1/agents]` | `forbidden_without_permission[POST /api/v1/agents]` | `admin_success[POST /api/v1/agents]` + `single_permission_role_success[POST /api/v1/agents]` | AB-03/05 | PASS |
| 65 | Agent | `GET /api/v1/agents` | `agent:list` | `requires_token[GET /api/v1/agents]` | `forbidden_without_permission[GET /api/v1/agents]` | `admin_success[GET /api/v1/agents]` + `single_permission_role_success[GET /api/v1/agents]` | AB-05 | PASS |
| 66 | Agent | `GET /api/v1/agents/{agent_id}` | `agent:list` | `requires_token[GET /api/v1/agents/{agent_id}]` | `forbidden_without_permission[GET /api/v1/agents/{agent_id}]` | `admin_success[GET /api/v1/agents/{agent_id}]` + `single_permission_role_success[GET /api/v1/agents/{agent_id}]` | AB-05 | PASS |
| 67 | Agent | `PUT /api/v1/agents/{agent_id}` | `agent:update` | `requires_token[PUT /api/v1/agents/{agent_id}]` | `forbidden_without_permission[PUT /api/v1/agents/{agent_id}]` | `admin_success[PUT /api/v1/agents/{agent_id}]` + `single_permission_role_success[PUT /api/v1/agents/{agent_id}]` | AB-03/05 | PASS |
| 68 | Agent | `DELETE /api/v1/agents/{agent_id}` | `agent:delete` | `requires_token[DELETE /api/v1/agents/{agent_id}]` | `forbidden_without_permission[DELETE /api/v1/agents/{agent_id}]` | `admin_success[DELETE /api/v1/agents/{agent_id}]` + `single_permission_role_success[DELETE /api/v1/agents/{agent_id}]` | AB-04/11 | PASS |
| 69 | Agent | `POST /api/v1/agents/{agent_id}/start` | `agent:control` | `requires_token[POST /api/v1/agents/{agent_id}/start]` | `forbidden_without_permission[POST /api/v1/agents/{agent_id}/start]` | `admin_success[POST /api/v1/agents/{agent_id}/start]` + `single_permission_role_success[POST /api/v1/agents/{agent_id}/start]` | AB-06/12 | PASS |
| 70 | Agent | `POST /api/v1/agents/{agent_id}/stop` | `agent:control` | `requires_token[POST /api/v1/agents/{agent_id}/stop]` | `forbidden_without_permission[POST /api/v1/agents/{agent_id}/stop]` | `admin_success[POST /api/v1/agents/{agent_id}/stop]` + `single_permission_role_success[POST /api/v1/agents/{agent_id}/stop]` | AB-06/12 | PASS |
| 71 | Agent | `POST /api/v1/agents/{agent_id}/publish` | `agent:publish` | `requires_token[POST /api/v1/agents/{agent_id}/publish]` | `forbidden_without_permission[POST /api/v1/agents/{agent_id}/publish]` | `admin_success[POST /api/v1/agents/{agent_id}/publish]` + `single_permission_role_success[POST /api/v1/agents/{agent_id}/publish]` | AB-07/08/09 | PASS |
| 72 | Agent | `GET /api/v1/agents/{agent_id}/versions` | `agent:list` | `requires_token[GET /api/v1/agents/{agent_id}/versions]` | `forbidden_without_permission[GET /api/v1/agents/{agent_id}/versions]` | `admin_success[GET /api/v1/agents/{agent_id}/versions]` + `single_permission_role_success[GET /api/v1/agents/{agent_id}/versions]` | AB-05/09 | PASS |
| 73 | Agent | `POST /api/v1/agents/{agent_id}/rollback` | `agent:publish` | `requires_token[POST /api/v1/agents/{agent_id}/rollback]` | `forbidden_without_permission[POST /api/v1/agents/{agent_id}/rollback]` | `admin_success[POST /api/v1/agents/{agent_id}/rollback]` + `single_permission_role_success[POST /api/v1/agents/{agent_id}/rollback]` | AB-07/10 | PASS |

> 上述 401/403/成功 三列均为完整参数化用例 ID（`pytest --collect-only -q` 可逐条核对）；每个接口 4 条，`/users/me` 无 403 用例。接口总数经 `test_rc02_route_matrix_matches_rbac_plan_exactly` 核对为 **73**（72 带权限码 + `/users/me` 仅登录）。

### 4.1 公开接口（无需权限码）

| 接口 | 覆盖用例 | 结果 |
|---|---|---|
| `GET /api/v1/captcha` | `test_ag05_captcha_get_and_post_are_public`、`test_au01_get_captcha_creates_redis_entry`、`test_ag11_public_captcha_ignores_expired_authorization_header` | PASS |
| `POST /api/v1/captcha` | `test_ag05_captcha_get_and_post_are_public`、`test_au02_verify_captcha_case_insensitive_and_deleted`、`test_au03_verify_captcha_wrong_code`、`test_au04_captcha_is_one_time` | PASS |
| `POST /api/v1/auth/login` | `test_ag05_login_endpoint_is_public`、`test_au05`~`test_au09`、`test_au13_login_jwt_payload_has_no_permission_fields` | PASS |
| `GET /health` | `test_ag05_health_is_public` | PASS |
| `/docs`、`/redoc`、`/openapi.json`、`/docs/oauth2-redirect` | `test_ag06_docs_are_public` | PASS |

## 5. 测试分类覆盖（MAT / AG / AU / RC / SD / 遗留回归）

| 用例族 | 用例 ID | 覆盖文件 | 结果 |
|---|---|---|---|
| MAT 权限匹配 | MAT-01~MAT-12 + 去重/未加载关系/None 用户 | `test_permission.py` | 15/15 PASS |
| AG 守卫与错误格式 | AG-01~AG-12（含 404 `资源不存在`、405 `方法不允许`、422 统一格式） | `test_auth_guard.py` | PASS |
| AU 认证/验证码 | AU-01~AU-13 | `test_auth_guard.py` | PASS |
| RC 路由覆盖 | RC-01~RC-08（73 接口矩阵、反向验证、尾斜杠、白名单） | `test_route_coverage.py` | 11/11 PASS |
| SD 种子/升级 | SD-01~SD-12 + T-01 + 生产引擎 PRAGMA 用例 | `test_seed_rbac.py` | 20/20 PASS |
| 模块权限矩阵 | US/RL/PM/PV/MD/PR/KN/TL/AB | 9 个 `test_rbac_*.py` | 408/408 PASS |

## 6. 遗留问题逐项回归

| 遗留问题 | 验证用例 | 结果 |
|---|---|---|
| SQLite 外键级联（`PRAGMA foreign_keys=ON`） | `test_rl11_fk_on_delete_role_clears_join_tables`、`test_pm09_fk_on_delete_permission_clears_role_bindings`、`test_pv09_fk_on_delete_provider_cascades_models_and_nulls_agent`、`test_pr11_fk_on_delete_prompt_cascades_versions` | PASS |
| **生产引擎连接默认开启外键（防回归）** | 新增 `test_production_engine_enables_sqlite_foreign_keys`：直接对 `src.infra.database.engine` 连接执行 `PRAGMA foreign_keys` 断言为 `1` | PASS |
| 默认 SQLite（外键关闭）下服务层显式清理关联行，防止 rowid 复用继承 | `test_us14_default_sqlite_delete_user_clears_user_roles_and_prevents_id_reuse_leak`、`test_rl11_default_sqlite_delete_role_clears_associations_and_prevents_id_reuse_leak`、`test_pm09_default_sqlite_delete_bound_permission_clears_bindings_and_revokes_access` | PASS |
| **Prompt 删除在 FK-off 下显式清理版本** | 强化 `test_pr11_delete_prompt_removes_prompt`：删除前断言版本存在，删除后断言 `prompt_versions` 中该 `prompt_id` 行数为 0（证明服务层显式删除，而非依赖 FK） | PASS |
| **`init_data` 深拷贝修复（同进程重复播种）** | 新增 `test_sd12_repeated_business_seed_same_process_keeps_defs_and_data`：同一进程对两个全新库连续执行 `seed_knowledge`/`seed_agents`，断言不抛 `KeyError`、两库数据一致正确、模块级 `KNOWLEDGE_DEFS`/`AGENT_DEFS`（含嵌套键）未被原地 pop；`test_sd01` 移除掩盖性 monkeypatch 并加入定义完整性断言 | PASS |
| 孤儿数据清理（`init_data.cleanup_orphans`） | 强化 `test_sd11_...`：同时构造合法 provider/model/agent/kb/document/segment/prompt_version/agent_version 与各类孤儿行，断言逐类清理计数精确、合法数据全部保留 | PASS |
| knowledge `retrieval_test`（原 TODO 返回 None） | 强化 `_check_retrieval_test` + `test_kn_retrieval_test_ranks_filters_and_truncates`（排序、阈值、top_k、空查询、知识库不存在 43001） | PASS |
| **`retrieval_test` 先校验知识库存在再短路空查询** | 新增 `test_kn15_retrieval_checks_kb_existence_before_empty_query`：不存在 + 空/空白查询 → 43001；存在 + 空/空白查询 → `[]` | PASS |
| **统一错误格式 404/405/422（404/405 已中文化）** | `test_ag08_unknown_path_returns_404_not_401`（404 → `资源不存在`）、`test_ag08_http_405_and_422_use_unified_format`（405 → `方法不允许`，422 → `请求参数校验失败`） | PASS |
| RoleService 整数业务码 | `test_rl06`（31002）、`test_rl08`（31003）、新增 `test_rl08_nonexistent_role_returns_integer_31001`（31001） | PASS |
| `assign_roles` 关联加载（selectinload，避免 MissingGreenlet） | `test_us05_custom_role_only_user_assign`、`test_us11`、`test_us12`、`test_us13` | PASS |
| 两处既有失败用例 | 见第 7 节 | FIXED |

### 6.1 回归用例敏感性验证（第 2、3 项）

- **深拷贝回归（SD-12）**：仅在隔离子进程中把 `copy.deepcopy` 临时替换为恒等函数（不修改测试/生产文件），对两个全新库连续播种，实际输出为 `run1: OK` / `run2: KeyError: 'documents'`。说明若生产代码退化为原地 pop，SD-12 的第二次播种会直接抛 `KeyError`；同时 `test_sd01` 在首次播种后的“定义键完整”断言也会失败。
- **Prompt 版本显式删除（PR-11）**：默认 `session_factory` 未开启 `PRAGMA foreign_keys`，删除后版本行数为 0 只能由 `PromptService.delete_prompt` 中的显式 `delete(PromptVersion)` 达成；若移除该显式删除，断言必然得到 `>=1` 而失败。

## 7. 失败详情与既有失败修复说明

最终全量执行 **506 passed / 0 failed / 0 skipped**。基线中的两处失败已修复，本轮保持通过：

### 7.1 `test/test_jwt.py::test_my_token`

- **现象**：`Exception: token已经过期`。
- **根因**：用例硬编码了一个 `exp=1773754926`（2026-03-17）的固定 token，运行日期 2026-12-21 已过期；且其 payload 的 `sub` 为整数 `2`，当前 PyJWT 2.12.1 解码要求 `sub` 为字符串，即使未过期也会被判为 `非法token`。
- **修复**：改为在用例内用生产 `encode_jwt` 即时签发等价 payload（`sub` 使用字符串 `"2"`），再调用 `verify_jwt` 断言 `sub/username/email`。保留“验证真实 token 可被解出”的原意，去掉对固定过期时间的依赖。
- **结果**：GREEN（`test_jwt.py` 3/3 passed）。

### 7.2 `test/test_file_uploader.py::test_upload`

- **现象**：基线全量运行在 42 条用例后长时间挂起（并非快速失败）。
- **根因**：用例是 MinIO SDK 示例，直连本机 `localhost:9000`，并读取固定路径 `C:\Users\53409\Desktop\aaa.png`；本机无 MinIO 服务时 SDK 反复重试导致阻塞，且源文件不存在。
- **修复**：保留“桶不存在则创建、再 `fput_object` 上传”的原意，重构出可注入客户端的 `upload(client, bucket, source, dest)`，测试注入内存 `FakeMinioClient` 并覆盖“桶不存在需创建”“桶已存在跳过创建”两条路径；不发起任何网络请求，使用 `tmp_path` 临时源文件。
- **结果**：GREEN（`test_file_uploader.py` 2/2 passed），全量不再挂起。

## 8. 生产代码改动清单

**本轮测试工作未修改任何生产代码、表结构或迁移。** 测试过程中发现的问题均以真实断言记录；本轮针对编码子智能体已完成的修正补充了回归用例，未削弱任何断言。已覆盖的生产侧修正包括：

1. `src/core/exceptions.py`：已知状态码（400/404/405/422/500）固定中文文案，未知状态码回退 `detail`；404 → `资源不存在`、405 → `方法不允许`。
2. `src/modules/knowledge/service.py::retrieval_test`：先校验知识库存在（43001），再对空查询返回 `[]`。
3. `init_data.py`：`seed_knowledge` / `seed_agents` 深拷贝后再 pop，支持同进程重复播种。
4. `src/modules/prompt/service.py::delete_prompt`：外键关闭时显式删除 `prompt_versions`。
5. `src/infra/database.py`：SQLite 生产引擎每条连接执行 `PRAGMA foreign_keys=ON`。

测试文件改动清单：

| 文件 | 改动 |
|---|---|
| `test/test_jwt.py` | 修复 `test_my_token`：动态签发等价 token（前一轮） |
| `test/test_file_uploader.py` | 重写为内存 Fake 客户端的上传调用序列测试（前一轮） |
| `test/test_auth_guard.py` | 404 断言 `message == "资源不存在"`、405 断言 `message == "方法不允许"`；保留 422 统一结构断言 |
| `test/test_rbac_role.py` | 断言整数业务码 31001/31002/31003；新增不存在角色用例（前一轮） |
| `test/test_rbac_knowledge.py` | 新增 `test_kn15_retrieval_checks_kb_existence_before_empty_query`（存在性先于空查询） |
| `test/test_rbac_prompt.py` | 强化 `test_pr11_delete_prompt_removes_prompt`：FK-off 下删除后 `prompt_versions` 行数为 0 |
| `test/test_seed_rbac.py` | 移除 `test_sd01` 掩盖性 monkeypatch 并加入定义完整性断言；新增 `test_sd12_*`（同进程重复播种/深拷贝）、`test_production_engine_enables_sqlite_foreign_keys`；强化 SD-11 合法数据保留与逐类清理计数 |

## 9. 已知限制与建议

1. **检索测试为文本相似度实现**：当前 `retrieval_test` 基于字符 bigram Dice 相似度与子串命中（不依赖向量库），测试按此行为断言；接入向量检索后需同步阈值/分数语义。
2. **404/405 文案已中文化**：异常处理器对已知状态码（400/404/405/422/500）固定使用中文文案，404 返回 `资源不存在`、405 返回 `方法不允许`；未知状态码才回退到 `detail`。测试已断言中文文案与 `{code,message,data}` 结构。
3. **MinIO 真实集成未覆盖**：上传/删除通过内存桩验证调用序列与业务副作用；真实对象存储的连通性、权限与分片行为不在单元测试范围。
4. **`init_data.main()` 会用真实 `engine` 建表/播种**：测试仅调用 `cleanup_orphans` / `sync_rbac` / 各 `seed_*` 函数并注入临时会话，避免触碰根库；端到端“不删库升级演练”需在独立环境人工执行。
5. **SQLite rowid 复用假设**：默认外键关闭场景的“删除后复用 id 不得继承关联”用例依赖 SQLite `INTEGER PRIMARY KEY` 复用最大 rowid 的行为；迁移到 MySQL 后该用例前提不成立，应以数据库级联为准。

## 10. 结论

- 全量后端测试：**506 passed / 0 failed / 0 skipped**（本次运行 71.47s；耗时会随环境波动）。
- RBAC 指定测试集：**496 passed / 0 failed / 0 skipped**（本次运行 66.10s）。
- 73 个受保护接口逐接口覆盖无 token 401、无权限 403、admin 与单权限成功，矩阵与实现一致（`RC-02` 核对 73/72）。
- MAT/AG/AU/RC/SD 与全部遗留问题回归通过；本轮新增深拷贝同进程重复播种、生产引擎 PRAGMA、retrieval 空查询顺序边界 3 个用例，并强化 Prompt FK-off 显式删除与 SD-11 合法数据保留断言。
- 404/405 已中文化（`资源不存在` / `方法不允许`），422 保持统一结构。
- 未修改生产代码；根 `chenguang.db`（SHA-256 `9689…5f99`，mtime 2026-12-20 22:20:20）未被触碰。
