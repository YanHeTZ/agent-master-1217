# 测试与验收实施计划（Testing Plan）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 本仓库本轮**只产出设计文档，不编写代码**。

**Goal:** 为 RBAC 授权增强提供完整的可执行测试策略与验收矩阵：后端权限单元测试、认证守卫测试、路由覆盖检查、各模块权限矩阵接口测试、种子数据与已有库升级测试、前端 lint/build 与手工验收，确保 PRD 第九章全部验收条目可对应、可执行、可回归。

**Architecture:** 后端使用 pytest + pytest-asyncio，测试位于 `test/`，每个测试使用隔离的临时 SQLite 库（不污染 `chenguang.db`）；权限矩阵接口测试通过依赖覆盖/真实登录获取 token 驱动；路由覆盖测试直接遍历 FastAPI 应用路由元数据。前端无测试运行器（仓库现状：未配置 Vitest/Jest）；以 `npm run lint`、`npm run build` 与手工验收清单验证。用例编号在 `testing-plan.md` 统一登记，各模块计划中包含具体断言。

**Tech Stack:** pytest、pytest-asyncio、httpx/TestClient（按项目现有测试方式选择）、SQLite 临时库、fakeredis、npm/eslint/tsc/vite。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（V2.0，2026-12-17）第九章、第 6.6、6.9.4、8.5 节

**Related Plans:** 全部计划（`architecture-plan.md`、`rbac-plan.md`、`auth-plan.md`、`captcha-plan.md`、`user/role/permission/provider/model/prompt/knowledge/tool/agent-plan.md`、`frontend-permission-plan.md`、`seed-data-plan.md`、`database-design-plan.md`、`ui-design-plan.md`）。

## Global Constraints

- 后端测试全部使用临时/内存 SQLite（如 `sqlite+aiosqlite:///:memory:` 或临时文件）及独立 fakeredis，不读写项目根 `chenguang.db`；异步测试使用 `@pytest.mark.asyncio`（现有约定，无全局 pytest 配置文件）。
- 权限判定测试必须覆盖 PRD 6.2.4 五步与禁止项（前缀/子串、大小写）；接口测试必须验证 HTTP 状态码与响应体 `{code, message, data}`。
- 路由覆盖测试必须能捕获“新增路由未声明权限”，不能空转（需有反向验证用例）。
- 前端验收以 `npm run lint`、`npm run build` 通过 + PRD 9.2 手工场景为准；不引入 Vitest/Jest。
- 不修改现有测试的意图；现有 `test/test_jwt.py`、`test/test_password.py` 等必须继续通过。
- 测试数据种子使用 `init_data.py` 定义（46 权限、admin/operator 角色与账号），不另一套硬编码。

## Review Focus

1. 测试环境与真实 `chenguang.db` 隔离：任何测试运行后 `chenguang.db` 修改时间/内容不应被改变（执行验证项 T-01）。
2. 路由覆盖测试对“直接挂在 `app` 上的 `/health`”与“新增测试路由未声明权限”的识别能力（用例 RC-05、RC-06）。
3. 接口测试中权限判定发生在业务处理之前：无权限请求不产生业务副作用（如删除、上传、测试连接状态变更）（各模块用例 KN-05、PV-06、TL-04 等已覆盖，验收时抽查）。
4. 已有数据库升级测试必须使用模拟旧 schema 数据（旧 12 权限 + 旧绑定）而非仅全新库（用例 SD-03、SD-08、SD-09）。
5. 前端手工验收覆盖 401 与 403 分流、刷新加载态、Mock 模式、仅有 `provider:list` 的菜单去向、operator 删除按钮隐藏且页面无布局错位（用例 FE-01、FE-05、FE-07~FE-12、FE-15~FE-18）。

---

## 一、测试分层与文件规划

| 层级 | 范围 | 测试文件（实施阶段创建/沿用） | 用例前缀 |
|---|---|---|---|
| 现有单元测试 | JWT、密码、文件上传、异步示例 | `test/test_jwt.py`、`test/test_password.py`、`test/test_file_uploader.py`、`test/test_async_sample.py`、`test/test_sample.py`（沿用） | — |
| 权限匹配单元测试 | `has_permission`/`collect_permission_codes` 纯规则 | `test/test_permission.py` | MAT-01~MAT-12 |
| 认证守卫与错误格式 | 全局守卫、白名单、401/403 格式、404/OPTIONS/文档 | `test/test_auth_guard.py` | AG-01~AG-12 |
| 认证与验证码 | 登录流程、业务码、JWT payload、禁用 | `test/test_auth_guard.py` 或 `test/test_auth.py` | AU-01~AU-13 |
| 验证码 | 图形验证码生成/校验/一次性/公开访问（详见 `captcha-plan.md`） | `test/test_auth_guard.py`（AU-01~AU-04 所在用例集） | AU-01~AU-04 |
| 路由覆盖检查 | 遍历应用路由断言登录保护 + 权限声明 + 矩阵一致 | `test/test_route_coverage.py` | RC-01~RC-08 |
| 权限矩阵接口测试 | admin/operator/自定义角色逐模块接口 | `test/test_rbac_user.py`、`test/test_rbac_role.py`、`test/test_rbac_permission.py`、`test/test_rbac_provider.py`、`test/test_rbac_model.py`、`test/test_rbac_prompt.py`、`test/test_rbac_knowledge.py`、`test/test_rbac_tool.py`、`test/test_rbac_agent.py`（或合并 `test/test_rbac_api.py`） | US/RL/PM/PV/MD/PR/KN/TL/AB |
| 种子与升级测试 | 全新库、幂等、旧库升级、自定义角色隔离、bootstrap 路径 | `test/test_seed_rbac.py` | SD-01~SD-10 |
| 数据层测试（可选并入各模块） | 级联删除、字段映射、JSON 转换 | 模块测试文件内或 `test/test_db_constraints.py` | DB-01~DB-08 |
| 前端静态验证 | lint、build | `app/`（命令） | T-02、T-03 |
| 前端手工验收 | PRD 9.2 全部场景 | 手工验收清单 | FE-01~FE-19 |

### 1.1 运行命令

| 目的 | 命令 | 通过标准 |
|---|---|---|
| 后端全量测试 | `pytest` | 退出码 0，全部通过 |
| 单模块测试 | `pytest test/test_rbac_agent.py -v` | 对应用例全部 PASSED |
| 路由覆盖 | `pytest test/test_route_coverage.py -v` | 全部 PASSED |
| 种子/升级 | `pytest test/test_seed_rbac.py -v` | 全部 PASSED |
| 前端代码检查 | `cd app && npm run lint`（Windows 策略限制时 `npm.cmd run lint`） | 退出码 0，无 error |
| 前端构建 | `cd app && npm run build`（Windows `npm.cmd run build`） | 退出码 0，产物生成 |
| 健康检查 | 启动后端后访问 `GET /health` | `{"status":"ok"}` |
| 现有库升级演练 | 不删库执行 `python bootstrap_db.py` | RBAC 数据补齐，业务数据完整 |

### 1.2 环境与命令验证项（T-01~T-03）

| 用例 ID | 场景 | 预期 |
|---|---|---|
| T-01 | 执行后端测试前后比对 `chenguang.db` 文件哈希（如文件存在） | 哈希不变（测试使用隔离临时库，未污染真实库）；若真实库不存在则测试后仍不存在 |
| T-02 | `cd app && npm run lint`（Windows 策略限制时 `npm.cmd run lint`） | 退出码 0，无 error；strict/noUnusedLocals/noUnusedParameters 无新增报错 |
| T-03 | `cd app && npm run build`（Windows `npm.cmd run build`） | 退出码 0，`tsc -b` 与 `vite build` 成功，产物生成 |

---

## 二、跨模块测试用例（详细）

### 2.1 权限匹配（MAT-01~MAT-12）

测试入口：`test/test_permission.py`（实现 `rbac-plan.md` Task 1）。用例表在本计划统一登记：

| 用例 ID | 场景 | 预期 |
|---|---|---|
| MAT-01 | 超管用户 `required=任意码` | 允许 |
| MAT-02 | 权限集合含 `*` | 允许任意码 |
| MAT-03 | 精确匹配 `agent:list` | 允许 |
| MAT-04 | 集合含 `agent:*`，required=`agent:list` | 允许 |
| MAT-05 | 集合含 `agent:*`，required=`agent:create` | 允许 |
| MAT-06 | 集合含 `agent:list`，required=`agent:delete` | 拒绝 |
| MAT-07 | 集合含 `agent:list`，required=`AGENT:LIST`（大小写不同） | 拒绝 |
| MAT-08 | 集合含 `agent`、`agent:list:foo`，required=`agent:list` | 拒绝（禁止前缀/子串） |
| MAT-09 | 集合含 `agent:*`，required=`agent`（无动作段） | 拒绝 |
| MAT-10 | 用户多角色，权限分别为 `{agent:list}` 与 `{tool:list}` | 两者均允许并集 |
| MAT-11 | 权限集合为空 | 拒绝 |
| MAT-12 | 权限变更后重新加载用户再判定 | 新权限立即生效 |

### 2.2 认证守卫与错误格式（AG-01~AG-12）

| 用例 ID | 场景 | 预期 |
|---|---|---|
| AG-01 | 无 Authorization 头访问 `GET /api/v1/agents` | HTTP 401；响应体 `{code:401, message, data:null}`，无 `detail` 字段 |
| AG-02 | 非法 token / 过期 token 访问受保护接口 | HTTP 401，`code=401`；过期消息含“未登录或 token 已过期” |
| AG-03 | 禁用用户（`is_active=False`）持有效 token 访问 | HTTP 401，`message="账号已被禁用"` |
| AG-04 | token `sub` 对应用户不存在 | HTTP 401，`message="用户不存在"` |
| AG-05 | 匿名访问白名单：`GET /health`、`GET /api/v1/captcha`、`POST /api/v1/captcha`、`POST /api/v1/auth/login` | 不被守卫拦截（`/health` 返回 `{"status":"ok"}`；其余按业务响应） |
| AG-06 | 匿名访问 `/docs`、`/redoc`、`/openapi.json`、`/docs/oauth2-redirect` | HTTP 200（或正常文档响应） |
| AG-07 | `OPTIONS` 预检请求（带 Origin/请求方法头） | 由 CORS 响应，不返回 401 |
| AG-08 | 无 token 访问不存在路径 `GET /api/v1/not-exist` | HTTP 404（非 401） |
| AG-09 | 已登录无权限访问受保护接口（如 operator 调 `DELETE /agents/{id}`） | HTTP 403，`{code:403, message:"无权限访问该资源", data:null}`；token 仍然有效（随后访问有权限接口成功） |
| AG-10 | 认证失败与授权失败边界：无 token 访问无权限接口 | 401 优先于 403（守卫先于权限依赖） |
| AG-11 | 带过期/非法 Authorization 头访问白名单登录接口 | 不被全局守卫拦截（按登录业务逻辑响应） |
| AG-12 | 错误响应统一性抽查：401/403 均由全局异常处理器输出 | 响应 JSON 顶层键为 `code`、`message`、`data`，无 `detail` |

### 2.3 认证与验证码（AU-01~AU-13）

详见 `auth-plan.md` Task 1 表格（AU-01~AU-13 已列）；其中 AU-13 的核心断言登记如下：

| 用例 ID | 场景 | 预期 |
|---|---|---|
| AU-13 | 多角色/超管账号登录后 token payload 检查 | JWT 仅含 `sub`/`username`/`email`/`iat`/`exp`，无 `permissions`/`roles`/`is_superuser`；`1795 <= exp-iat <= 1800` 秒（允许跨秒边界） |

### 2.4 路由覆盖（RC-01~RC-08）

| 用例 ID | 场景 | 预期 |
|---|---|---|
| RC-01 | 遍历 `create_app()` 全部路由，读取依赖树中的 `__permission_code__` 标记 | 每个非公开路由（除 `/api/v1/users/me`）能读到且仅读到一个权限码 |
| RC-02 | 期望矩阵比对（`rbac-plan.md` 3.1~3.9 共 73 个接口，其中 72 个带权限码 + `/users/me` 仅登录） | 实际路由的方法+路径+权限码与矩阵完全一致；无缺失、无多余 |
| RC-03 | 矩阵中权限码 ⊆ 种子权限码清单（PRD 6.8.1 的 46 条） | 无未定义权限码 |
| RC-04 | 公开白名单路由（`/health`、`/captcha`、`/auth/login`、文档路径） | 均不在需权限声明集合内；白名单接口不挂 `require_permission` |
| RC-05 | 无 token 遍历全部非公开路由 | 每个路由返回 HTTP 401（应用级守卫生效，无漏保护） |
| RC-06 | 反向验证：临时注册一个未声明权限的路由后执行覆盖检查 | 检查失败并报告该路由（证明测试非空转） |
| RC-07 | 路由路径/尾斜杠一致性（如 `/roles/`、`/permissions/`、`/users/me` 优先于 `/{user_id}`） | 无路径冲突导致的错误匹配；`/users/me` 命中 `/users/me` |
| RC-08 | 白名单误配检测 | 不得存在以模糊前缀放行整个 `/api/v1` 的规则；非白名单路径无 token 均 401 |

### 2.5 模块权限矩阵用例索引

| 模块 | 用例范围 | 详见 | 重点覆盖 |
|---|---|---|---|
| 用户 | US-01~US-13 | `user-plan.md` Task 1 | `/users/me` 结构、operator 19 权限、角色分配、超管无角色场景 |
| 角色 | RL-01~RL-12 | `role-plan.md` Task 1 | 权限分配整体替换、配套授权 `permission:list`、删除关联行为（外键前提）、内置角色覆盖 |
| 权限 | PM-01~PM-12 | `permission-plan.md` Task 1 | code 不可改、重复 code、删除权限即时生效、46 条清单 |
| 供应商 | PV-01~PV-12 | `provider-plan.md` Task 1 | operator 只读、`provider:test` 独立、删除关联行为（外键前提）、api_key 不输出 |
| 模型 | MD-01~MD-13 | `model-plan.md` Task 1 | operator 只读、无 `model:test`、capabilities 转换、删除 SET NULL、仅 provider:list 用户被拒 |
| Prompt | PR-01~PR-12 | `prompt-plan.md` Task 1 | operator 可发布不可删除、回滚归属校验、版本快照 |
| 知识库 | KN-01~KN-14 | `knowledge-plan.md` Task 1 | 15 接口矩阵、上传双依赖、`uploaded_at` 别名、MinIO 删除现状（mock 验证）、检索测试权限 |
| 工具 | TL-01~TL-12 | `tool-plan.md` Task 1 | operator 可更新/测试不可创建/删除、启停权限、删除无级联 |
| Agent | AB-01~AB-13 | `agent-plan.md` Task 1 | operator 可控制/发布不可删除、发布/回滚快照、跨 Agent 回滚拒绝 |

### 2.6 种子与升级（SD-01~SD-10）

详见 `seed-data-plan.md` Task 1 表格。测试须覆盖：全新库 46 权限/角色绑定/账号、重复执行幂等、旧库模拟升级、admin 账号保障、自定义角色隔离、内置角色绑定覆盖、bootstrap 两种已有库路径、清单与矩阵一致性。

### 2.7 数据层（DB-01~DB-08）

详见 `database-design-plan.md` Task 2 表格：全新库计数、幂等、旧库同步、自定义角色隔离、删除供应商/知识库的级联行为（以测试库外键配置为前提）、MinIO 删除现状（mock 验证）、`uploaded_at` 映射、重新分配关系不影响实体表行数。

---

## 三、前端手工验收清单（FE-01~FE-19）

准备环境：后端 `uvicorn src.main:app --port 8080 --reload`；前端 `cd app && npm run dev`（`.env.local` 为 `VITE_USE_MOCK=false`、`VITE_API_BASE=http://localhost:8080/api/v1`）；数据库含种子数据（`admin`、`operator` 账号）。另需构造一个“仅 `provider:list`”与一个“仅 `:list` 权限”的自定义角色用户用于边界验收。

| 用例 ID | 场景 | 预期 |
|---|---|---|
| FE-01 | 有 token 状态刷新 `/agents`（有 `agent:list`） | 先显示加载态，随后正常进入 Agent 列表；不闪现 403、菜单不闪烁 |
| FE-02 | `admin` 登录 | 全部菜单、页面、按钮与改造前一致可用 |
| FE-03 | `operator` 登录：侧栏 | 显示工作台、Agent、模型、Prompt、知识库、工具、对话日志、数据统计；系统管理分组保留但仅含 API密钥/审计日志/告警规则/系统配置（仅需登录），不显示用户管理/角色管理/权限管理 |
| FE-04 | `operator` 直接访问 `/system/users`、`/system/roles`、`/system/permissions` | 显示 403 页面，不请求业务数据；含“返回首页” |
| FE-05 | 仅 `provider:list` 用户登录，点击“模型管理”菜单 | 跳到 `/models/providers`（不是 `/models`）；直接访问 `/models` 显示 403 |
| FE-06 | 仅 `agent:list` 用户登录，直接访问 `/agents/create` | 显示 403 页面 |
| FE-07 | `operator` 访问 Agent 列表 | 新建/编辑/启停/发布按钮可见；删除按钮不可见；操作列无错位 |
| FE-08 | `operator` 访问 Agent 创建页 `/agents/create` | 可访问并创建（`agent:create` 在 operator 权限内） |
| FE-09 | `operator` 访问 Prompt 列表 | 新建/编辑/发布/回滚可见；删除不可见 |
| FE-10 | `operator` 访问知识库列表/文档/分段/测试页 | 新建/编辑/上传/重试/分段编辑/检索测试可见；知识库/文档/分段删除不可见 |
| FE-11 | `operator` 访问工具列表 | 编辑/启用/禁用/测试可见；新建/删除不可见 |
| FE-12 | `operator` 访问模型/供应商页面 | 新建/编辑/删除/测试连接不可见（operator 仅 `model:list`、`provider:list`）；列表只读正常 |
| FE-13 | 仅 `knowledge:list` 自定义用户访问 `/knowledge/:id/test` | 页面可打开，执行检索测试按钮隐藏或触发 403 提示（不崩溃、不退登） |
| FE-14 | 仅 `:list` 自定义用户访问 `admin` 有权限的编辑路由（如 `/models/create`） | 403 页面；列表页对应按钮隐藏 |
| FE-15 | 登录后手动清除 localStorage token 并触发任意业务请求 | 收到 401 → 清态 → 跳转 `/login`；无持续报错 |
| FE-16 | Token 过期或后端模拟返回业务码 401 | 同 FE-15 跳转登录 |
| FE-17 | 已登录用户触发无权限接口（如借用旧快照点击按钮后后端已降权，或手工调用） | 页面提示“无权限访问该资源”，不退出登录、不跳转 |
| FE-18 | Mock 模式：`VITE_USE_MOCK=true` 启动并登录任意账号 | 登录成功，全部菜单/页面/按钮可见可用 |
| FE-19 | 登录页验证码刷新、错误提示与提交 loading | 验证码可点击刷新；10001~10004 错误按 message 展示且不跳转；登录成功初始化权限后进入首页 |

**补充观察项（不单独编号）**：403 页面视觉符合 `docs/ui/v10_403.html`；删除确认弹窗提示不可恢复；分配角色/权限弹窗保存后列表刷新；刷新页面保持登录态与权限。

### 3.1 无后端模块边界验收（CA-01~CA-04）

详见 `conversation-analytics-plan.md` Task 3，在此统一登记：

| 用例 ID | 场景 | 预期 |
|---|---|---|
| CA-01 | 仅拥有 `user:list`（无业务权限）的用户登录后访问 `/conversations`、`/analytics` | 正常打开，不显示 403 |
| CA-02 | `operator` 登录查看侧栏 | 系统管理分组保留且仅含 API密钥/审计日志/告警规则/系统配置；不显示用户/角色/权限管理；对话日志、数据统计可见 |
| CA-03 | Mock 模式（`VITE_USE_MOCK=true`）打开对话日志/数据统计/系统扩展页 | Mock 数据正常渲染，无控制台错误 |
| CA-04 | 检查菜单、路由表、原型文件、种子权限清单 | 不存在智能助手入口与新增后端接口；`init_data.py` 无 `conversation:*`/`analytics:*`/`assistant:*` 权限码 |

---

## 四、PRD 验收条目 → 用例映射

### 4.1 后端（PRD 9.1）

| PRD 验收条目 | 对应用例 |
|---|---|
| 公开接口无需 token；`/health` 返回 ok | AG-05、AG-06、RC-04 |
| 除公开接口与 `/users/me` 外无 token 返回 HTTP 401 + 统一格式 | AG-01、AG-02、RC-05、各模块 `*-01` 用例 |
| `admin`（`*` + 超管）全接口成功 | 各模块 admin 用例、MAT-01、MAT-02 |
| `operator` 有权限成功、无权限 403（DELETE /agents、GET /users/search、POST /roles、GET /permissions/search 等） | US-03、RL-03、PM-03、PV-04、MD-03、PR-03、KN-03、TL-04、AB-04 |
| `/users/me` 返回 `is_superuser`、角色、权限并集 | US-06~US-09 |
| 权限匹配覆盖精确/通配/`*`/超管/拒绝/大小写；多角色并集 | MAT-01~MAT-12 |
| token 过期/非法/禁用 → 401；禁用用户未过期 token 不可访问 | AG-02、AG-03、AU-10、AU-11 |
| 权限变更后下一次请求立即生效 | MAT-12、US-13、PR-12、KN-14、TL-12、PM-10 |
| 已有数据库升级验证（不删库执行 bootstrap） | SD-03、SD-08、SD-09 + Task 3 演练 |
| 路由覆盖测试通过 | RC-01~RC-08 |
| 现有后端测试与新增测试通过 | 全量 `pytest` |

### 4.2 前端（PRD 9.2）

| PRD 验收条目 | 对应用例 |
|---|---|
| `npm run lint`、`npm run build` 通过 | T-02、T-03（命令执行） |
| `admin` 登录与改造前一致 | FE-02 |
| `operator` 菜单/按钮/401/403 提示不退登 | FE-03、FE-04、FE-07~FE-12、FE-17 |
| token 过期/清除自动跳登录并可用 | FE-15、FE-16 |
| 刷新保持登录与权限、无闪现 | FE-01 |
| Mock 模式可登录并全权限运行 | FE-18 |
| 无后端模块仅需登录（对话日志/数据统计/系统扩展页） | CA-01~CA-04 |

---

## 五、任务分解

### Task 1: 搭建测试基线与隔离

**Files:**
- Create/Modify: `test/conftest.py`（如需要：临时 SQLite 库、依赖覆盖、测试客户端、种子夹具）
- Reference: `test/test_jwt.py`、`test/test_sample.py`（现有风格）

**Interfaces:**
- Consumes: `src/main.py::create_app`、`src/infra/database.py::get_db`、`init_data.py` 种子函数。
- Produces: 可复用的测试夹具（隔离数据库、fakeredis、用户/角色/权限种子、admin/operator token 获取），供所有新增测试使用。

- [ ] **Step 1: 定义临时数据库夹具**
  每个测试会话/测试创建临时 SQLite 文件数据库并建表、执行种子同步；测试结束清理；严禁连接项目根 `chenguang.db`。
- [ ] **Step 2: 定义认证与权限夹具**
  提供 admin（超管 + `*`）、operator（19 权限）、自定义角色/用户构造辅助；提供获取 Bearer token 的辅助流程（登录接口或直接签发测试 token，二者至少覆盖登录接口路径）。
- [ ] **Step 3: 验证隔离**
  运行一个最小测试确认不触碰 `chenguang.db`（记录执行前后文件哈希一致，对应 T-01）。

### Task 2: 编写跨模块后端测试

**Files:**
- Create: `test/test_permission.py`、`test/test_auth_guard.py`、`test/test_route_coverage.py`、`test/test_seed_rbac.py`
- Reference: 各模块计划用例表

**Interfaces:**
- Consumes: Task 1 夹具、`src/core/auth.py::has_permission/collect_permission_codes/require_permission/is_public_path`、`create_app()`。
- Produces: MAT、AG、AU、RC、SD 用例全部可执行并通过。

- [ ] **Step 1: 实现 MAT 与 AG/AU 用例** 按 2.1~2.3 覆盖（详见 `rbac-plan.md`、`auth-plan.md`）。
- [ ] **Step 2: 实现 RC 用例** 按 2.4 实现路由遍历、矩阵比对、反向验证。
- [ ] **Step 3: 实现 SD 用例** 按 2.6 与 `seed-data-plan.md` 实现全新库、幂等、旧库升级、bootstrap 路径模拟。
- [ ] **Step 4: 运行**
  运行 `pytest test/test_permission.py test/test_auth_guard.py test/test_route_coverage.py test/test_seed_rbac.py -v` 全部通过。

### Task 3: 编写各模块权限矩阵测试

**Files:**
- Create: `test/test_rbac_user.py`、`test/test_rbac_role.py`、`test/test_rbac_permission.py`、`test/test_rbac_provider.py`、`test/test_rbac_model.py`、`test/test_rbac_prompt.py`、`test/test_rbac_knowledge.py`、`test/test_rbac_tool.py`、`test/test_rbac_agent.py`（可合并为 `test/test_rbac_api.py`）
- Reference: 各模块计划 Task 1 用例表

**Interfaces:**
- Consumes: Task 1 夹具、各模块 API 与种子数据。
- Produces: US/RL/PM/PV/MD/PR/KN/TL/AB 用例全部通过。

- [ ] **Step 1: 按模块编写用例** 每个模块至少覆盖：无 token 401、admin 全通、operator 允许/拒绝、自定义角色精确权限、权限变更即时生效、关键业务回归（级联/别名/转换/快照）。
- [ ] **Step 2: 运行**
  `pytest test/test_rbac_*.py -v` 全部通过；`pytest` 全量通过（含现有测试）。

### Task 4: 前端验证与手工验收

**Files:**
- Reference: `app/`、`ui-design-plan.md`、`frontend-permission-plan.md`

**Interfaces:**
- Consumes: 后端运行实例、前端开发服务、`admin`/`operator`/自定义角色验收账号。
- Produces: T-02/T-03 命令验证记录、FE-01~FE-19 与 CA-01~CA-04 验收结果记录。

- [ ] **Step 1: 运行 lint 与 build**
  `cd app && npm run lint`、`npm run build`（Windows 使用 `npm.cmd`）退出码 0。
- [ ] **Step 2: 执行 FE 与 CA 清单**
  按第三章逐项验收 FE-01~FE-19 与 CA-01~CA-04 并记录；同时核对 PRD 9.2 全部条目。
- [ ] **Step 3: 执行升级演练**
  不删 `chenguang.db` 运行 `python bootstrap_db.py`，核对权限 46、角色绑定、演示账号登录、业务数据完整。

### Task 5: 验收记录与回归

**Files:**
- Reference: 本计划、各模块计划验收标准

**Interfaces:**
- Consumes: Task 2~4 结果。
- Produces: 验收通过记录；发现的问题回到对应模块任务修复并重跑相关用例。

- [ ] **Step 1: 全量回归** 后端 `pytest`、前端 `npm run lint` + `npm run build`、手工核心场景（FE-02、FE-03、FE-07、FE-15、FE-18）复跑通过。
- [ ] **Step 2: 对照 PRD 第九章逐条勾选** 无遗漏；未通过项如实记录并修复。

---

## 六、验收标准

- [ ] 所有用例编号（MAT、AG、AU、RC、US、RL、PM、PV、MD、PR、KN、TL、AB、SD、DB、T、FE、CA）在对应计划中有归属并通过（后端自动化 / 前端手工）。
- [ ] 全量 `pytest` 通过；现有测试无回归。
- [ ] `npm run lint`、`npm run build` 通过。
- [ ] 路由覆盖测试能发现漏配权限的新增路由，并通过反向验证。
- [ ] 已有数据库不删库升级演练通过。
- [ ] PRD 第九章 9.1、9.2 验收条目均有对应证据。

---

## 七、风险与依赖

| 风险/依赖 | 说明 | 应对 |
|---|---|---|
| 测试隔离 | 若代码中 engine 单例指向 `chenguang.db`，测试覆盖不当会污染真实库 | 测试通过依赖覆盖注入临时会话/临时 `DATABASE_URL`；T-01 校验哈希 |
| 登录验证码阻碍接口测试 | 登录接口需要验证码，自动化测试不便 | 测试可直接签发 token 或通过 fakeredis 预置验证码；保留 AU 用例覆盖登录接口本身 |
| 路由覆盖读取依赖标记的稳定性 | FastAPI 版本对依赖包装方式可能影响属性读取 | 测试优先读取依赖函数属性；必要时维护 `require_permission` 注册清单作为兜底（仍由测试校验与路由一致） |
| 前端无自动化测试 | 手工验收易遗漏 | 提供 FE-01~FE-19 固定清单与验收记录；关键场景（刷新/401/403/Mock）每次回归必跑 |
| MinIO 未运行 | 上传/删除文档调用 MinIO 当前无容错，会抛异常；没有可依赖的“删除失败仍成功”行为 | 测试使用 mock MinIO 客户端验证删除路径；当前行为记为遗留风险，不在本轮改造 |
| SQLite 外键未启用 | `database.py` 未显式执行 `PRAGMA foreign_keys=ON`，`ON DELETE CASCADE/SET NULL` 在 SQLite 下未必生效 | 相关测试（RL-11、PV-09、MD-09、PR-11、AB-11、PM-09、DB-05/06/08）先在启用外键的测试库验证，并记录现状；实施阶段确认是否开启外键作为前置项 |
| 现有库升级测试污染 | 不能删除真实 `chenguang.db` | 使用临时目录复制库文件模拟旧库；真实库升级演练单独执行并记录 |
