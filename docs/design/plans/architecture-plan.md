# 总体架构实施计划（Architecture Plan）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 本仓库本轮**只产出设计文档，不编写代码**；计划中的“任务”供后续实施阶段逐项执行。

**Goal:** 在“前后端分离 + React PC 前端 + Python FastAPI 后端”的既定架构下，补齐 RBAC 授权链路的跨模块架构约束、模块边界、错误契约与集成顺序，使 11 个后端模块（9 个需权限声明的业务接口模块 + auth/captcha 公开接口模块）、前端权限层、种子数据与测试按统一规则落地。

**Architecture:** 前端为 React 19 + TypeScript + Vite 的单页桌面 Web 应用，经 `services/api` 层调用后端；后端为 FastAPI + SQLAlchemy 2.0 async + Pydantic v2，按 `core / infra / modules / middlewares / utils` 分层，每个业务模块保持 `model / schema / repository / service / api` 五件套。请求在进入各接口前依次经过 CORS、日志中间件、全局登录守卫（公开白名单放行）与接口级权限依赖 `require_permission`；认证失败返回 HTTP 401、无权限返回 HTTP 403，业务错误保持现有 HTTP 200 + 业务码。

**Tech Stack:** 前端 React 19.2 + TypeScript ~5.9 + Vite 7.2 + React Router 7.13 + Tailwind CSS 4 + shadcn/Radix；后端 Python 3.13 + FastAPI + SQLAlchemy 2.0 async + Pydantic v2 + PyJWT(HS256) + bcrypt + fakeredis + MinIO（可选）+ SQLite（`sqlite+aiosqlite:///./chenguang.db`）；测试 pytest + pytest-asyncio。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（V2.0，2026-12-17）

**Related Plans:** `docs/design/plans/database-design-plan.md`、`ui-design-plan.md`、`rbac-plan.md`、`auth-plan.md`、`captcha-plan.md`、`frontend-permission-plan.md`、`seed-data-plan.md`、`testing-plan.md` 及各业务模块计划。

## Global Constraints

以下约束对所有任务生效，逐条取自 PRD，不得更改：

- 前后端分离部署形态不变；前端仅面向 **PC Web（桌面浏览器）**，不做移动端（鸿蒙/Android/iOS）与微信小程序。
- 后端技术栈固定为 Python + FastAPI + SQLAlchemy 2.0 async + Pydantic v2；本地运行形态为 SQLite + fakeredis（免 Docker），MinIO 不可用时保持现有启动降级逻辑（删除文档时的 MinIO 清理现状见 `knowledge-plan.md`）。
- 本次 RBAC 只补**授权**：`用户 → 角色 → 权限` 模型与 5 张 RBAC 表结构不变，**不新增表/字段/迁移**；如实现确需变更表结构，必须先回退需求方确认（PRD 6.9.1）。
- 默认拒绝：除公开白名单（PRD 6.4）外，所有已注册路由必须登录；除 `GET /api/v1/users/me` 外，所有非公开路由必须声明权限码（PRD 6.3、6.9.4）。
- 权限码格式 `模块:动作`（全小写字母/数字/下划线），匹配规则严格按 PRD 6.2.4 五步；不做前缀/子串模糊匹配，大小写敏感。
- 认证失败统一 **HTTP 401**，响应体 `{"code":401,"message":"...","data":null}`；无权限统一 **HTTP 403**，响应体 `{"code":403,"message":"无权限访问该资源","data":null}`；登录业务错误（验证码/密码等）保持 HTTP 200 + 业务码 10001~10004（PRD 6.1、6.6）。
- JWT 保持 HS256、30 分钟有效、payload 为 `sub`/`username`/`email`/`iat`/`exp`，**不写入权限**，无 refresh token；权限每次请求实时查库、无缓存（PRD 6.1.3、6.2.7、6.9.2）。
- 前端权限集合是登录会话快照：仅在登录成功、应用初始化（刷新）、重新登录时请求 `GET /api/v1/users/me`，路由切换不重新拉取（PRD 6.7.1）。
- 本轮**不实现**：智能助手（仅保留规划章节）、数据级权限、审计日志/登录日志、刷新 token、权限缓存/分布式同步、权限管理 UI 形态改造、无后端模块（对话日志/数据统计/系统扩展页）的权限码。
- 现有业务接口的响应结构不变；`start.bat` 必须保持 **GBK 编码 + CRLF**；`bootstrap_db.py` / `init_data.py` / `wait_ready.py` 保持可用与幂等。
- 前端必须通过 `npm run lint` 与 `npm run build`（TS 严格模式：`strict`、`noUnusedLocals`、`noUnusedParameters`）；`VITE_USE_MOCK=true` 时全部页面按超管权限可用。

## Review Focus

以下是 PRD 隐含但单条需求不易覆盖、最容易在集成阶段出错的场景，每条都在对应任务中安排了测试用例：

1. 未携带 `Authorization` 头访问受保护接口时，FastAPI 默认 `OAuth2PasswordBearer` 会返回 `{"detail":"Not authenticated"}`；预期必须是 HTTP 401 + `{code,message,data}` 统一格式（由 RBAC/认证任务测试覆盖）。
2. 浏览器 `OPTIONS` 预检请求与 `/docs`、`/openapi.json` 在全局登录守卫开启后仍可访问；预期预检不由守卫拦截、接口文档可匿名打开（由 RBAC 任务测试覆盖）。
3. 已有 `chenguang.db` 升级后启动：不删库的前提下新权限清单与 `operator` 账号自动补齐，同时原业务演示数据（Agent/Prompt/知识库等）不被重复插入或清空（由种子数据任务测试覆盖）。
4. 用户被禁用或角色权限被移除后，持有未过期旧 token 的下一次请求立即失效/降权（401/403），不依赖重新登录（由 RBAC 任务测试覆盖）。
5. 前端 Mock 模式（`VITE_USE_MOCK=true`）或无权限页面的只读访问：Mock 用户自动拥有超管权限、`operator` 进入有 `:list` 权限的页面时只隐藏操作按钮而不整页 403，且不会闪现 403（由前端权限任务测试覆盖）。

---

## 一、现状与范围

### 1.1 当前架构事实（以代码为准）

| 层 | 位置 | 现状 |
|---|---|---|
| 后端入口 | `src/main.py` | `create_app()` 注册 `LoggingMiddleware`、CORS、异常处理器与 11 个模块路由（全部在 `/api/v1` 下），`/health` 直接挂在 app 上；无全局登录守卫 |
| 后端核心 | `src/core/` | `config.py`（pydantic-settings）、`deps.py`（`get_current_user`、`PageParams`）、`exceptions.py`（`BizException` 统一 HTTP 200）、`base_model.py`（`BaseModel`: id + created_at + updated_at）、`base_schema.py`（`ResponseSchema`、`PageResult`） |
| 后端基础设施 | `src/infra/` | `database.py`（async engine + `get_db` 自动 commit/rollback）、`redis_cache.py`（fakeredis）、`minio_client.py` |
| 后端模块 | `src/modules/` | `user`、`auth`、`captcha`、`permission`、`role`、`provider`、`model`、`prompt`、`knowledge`、`tool`、`agent`，每个模块 `model/schema/repository/service/api` |
| 认证现状 | `src/utils/jwt_utils.py`、`src/core/deps.py` | 登录签发 JWT（HS256/30 分钟）；`get_current_user` 失败抛 `BizException(401)`，经异常处理器变成 **HTTP 200 + code 401**；仅 `users/me` 与知识库上传接口使用 |
| 授权现状 | — | 无 `require_permission`、无权限匹配、`is_superuser` 未被使用、`init_data.py` 权限清单不完整（12 条旧编码）且仅在 `users` 表为空时执行 |
| 前端入口 | `app/src/main.tsx`、`App.tsx` | `BrowserRouter` + `AuthGuard`（只判断本地 token）包裹 `DashboardLayout`；无 403 页、无权限上下文 |
| 前端服务层 | `app/src/services/` | `config.ts` 提供 `USE_MOCK`/`API_BASE`；`services/api/client.ts` 仅对 HTTP 401 清 token 并跳转；`services/auth.ts` 按 `USE_MOCK` 选择 mock/api 实现 |
| 前端页面 | `app/src/pages/` | 工作台、登录、个人中心、设置、Agent、模型、Prompt、知识库、工具、对话日志、数据统计、系统管理（用户/角色/权限/API密钥/审计/告警/系统配置），均无权限控制 |
| 引导脚本 | `bootstrap_db.py`、`init_data.py`、`start.bat` | `bootstrap_db.py` 在正常升级路径（`alembic upgrade head`）成功后直接返回，不执行 `init_data.py`；`init_data.py` 的 `seed_auth` 仅在无数据时执行 |

### 1.2 本轮范围

- **跨模块基础设施**：全局登录守卫、统一 401/403 异常、`require_permission` 依赖、权限匹配函数、路由覆盖测试支撑。
- **逐模块补齐权限声明**：PRD 6.3 矩阵覆盖的 9 个需权限声明接口模块（user/role/permission/provider/model/prompt/knowledge/tool/agent）；auth/captcha 为公开接口模块保持匿名。
- **前端权限层**：`AuthProvider`、`RequirePermission`、`PermissionGate`、403 页、菜单过滤、`apiClient` 401/403 处理、各业务页面按钮权限改造。
- **种子数据与升级**：46 条权限码、`admin`/`operator` 角色与账号、已有库幂等同步。
- **文档与原型**：本计划集、数据库概念与物理模型、静态 HTML/CSS/JS 原型规划。

### 1.3 不在本轮范围

智能助手（仅第十一章规划）、数据级权限、OAuth2/SSO/刷新 token、审计日志、权限缓存、对话日志/数据统计/系统扩展页（API密钥/审计日志/告警规则/系统配置）的后端与权限码、权限管理页面交互形态重构。

---

## 二、总体架构设计

### 2.1 运行拓扑

```
┌────────────────────────────┐         HTTP/JSON + Bearer JWT          ┌─────────────────────────────────────┐
│ PC 浏览器 (React 19 + TS)   │ ──────────────────────────────────────▶ │ FastAPI 后端 (Python 3.13)           │
│ Vite 开发服务 :5173         │ ◀────────────────────────────────────── │ Uvicorn :8080                        │
│ - AuthContext 权限快照      │         {code, message, data}           │ - CORS / LoggingMiddleware           │
│ - 路由守卫 / 菜单 / 按钮     │                                         │ - 全局登录守卫（公开白名单）           │
│ - apiClient 401/403 处理    │                                         │ - require_permission 依赖             │
└────────────────────────────┘                                         │ - modules: 11 个后端模块（9 业务 + auth/captcha）              │
                                                                       └───────┬──────────────┬──────────────┘
                                                                               │              │
                                                                    SQLite (chenguang.db)   fakeredis（验证码）
                                                                    SQLAlchemy async        MinIO（文档存储，可选）
```

- 前后端通过 HTTP JSON 通信；前端 `app/.env.local` 当前为 `VITE_API_BASE=http://localhost:8080/api/v1`、`VITE_USE_MOCK=false`。
- 前端无服务端渲染（SSR），无移动端/小程序客户端；UI 原型为纯静态 HTML/CSS/JS，仅用于设计评审与验收对照，不参与运行时。
- 后端开发启动命令为 `uvicorn src.main:app --port 8080 --reload`；生产/一键启动由 `start.bat` 调用 `bootstrap_db.py` → `uvicorn` 与前端 `npm run dev`，并以 `wait_ready.py` 探测 `/health`。

### 2.2 后端分层与模块边界

| 层 | 职责 | 允许依赖 | 禁止 |
|---|---|---|---|
| `api.py` | 路由声明、参数解析、权限依赖挂载、组装 `ResponseSchema` | `service`、`core` | 直接写 SQL/业务规则 |
| `service.py` | 业务规则、权限外的业务校验、ORM→Schema 转换 | `repository`、其他模块 `repository`（仅跨模块查询，如 role/permission） | 直接接收 `Request`/返回 HTTP 响应 |
| `repository.py` | 继承 `BaseRepository[T]` 的 CRUD 与分页搜索 | `model`、`Base` | 业务异常处理 |
| `model.py` | SQLAlchemy 2.0 ORM 表定义与关系 | `BaseModel` | 依赖 FastAPI/Pydantic |
| `schema.py` | Pydantic v2 入参/出参模型 | — | ORM 查询 |
| `core/auth.py`（新增） | 公开白名单、全局登录守卫、当前用户加载、权限集合计算、匹配函数、`require_permission` 工厂 | `core/exceptions`、`core/deps`/`get_db`、`user/role/permission` 模型 | 依赖任何业务模块的 `service`/`api` |

模块依赖方向（只允许箭头方向）：

```
auth ──▶ user ──▶ role ──▶ permission
                 ▲
provider ◀── model ◀── agent
prompt（独立）   knowledge（独立）   tool（独立）
所有业务模块 ──▶ core/auth（权限依赖）
```

- `agent.config` 中对 `prompt`、`knowledge`、`tool` 的引用是 JSON 逻辑引用，不建立跨模块 ORM 关系（与现有模型一致，本轮不改表）。
- 新增全局能力只放在 `core/`，不放进任何单个业务模块；业务模块只做两件事：**挂权限依赖**、**按权限矩阵保持原业务逻辑**。

### 2.3 请求处理管线（后端）

```
HTTP 请求
  │
  ├─▶ CORSMiddleware（OPTIONS 预检直接响应，不进入后续守卫；允许来源 localhost:3000 / localhost:5173）
  ├─▶ LoggingMiddleware（保持现状）
  │
  ├─▶ 全局登录守卫 authenticate_request（挂在 FastAPI 应用级依赖，所有已注册路由生效）
  │     1. 若 (method, path) 命中公开白名单（见 2.4）→ 直接放行（不解析 token）
  │     2. 从 Authorization: Bearer <token> 取 token（缺失/格式错 → HTTP 401）
  │     3. 校验 JWT（非法/过期 → HTTP 401）
  │     4. 按 sub 查 User（不存在 → HTTP 401；is_active=False → HTTP 401）
  │     5. 将 User 写入 request.state.current_user，复用本次请求的 get_db 会话
  │
  ├─▶ 路由级权限依赖 require_permission("模块:动作")（挂在各接口 decorator 的 dependencies）
  │     1. 取 request.state.current_user（get_current_user 兼容入口读取同一对象）
  │     2. is_superuser=True → 放行
  │     3. 计算有效权限集合：user.roles[*].permissions[*].code 去重并集（selectin 预加载）
  │     4. 匹配：全集含 "*" → 精确等于 required → required 含 ":" 且集合含 "模块:*" → 拒绝
  │     5. 拒绝 → HTTP 403 {code:403, message:"无权限访问该资源", data:null}
  │
  ├─▶ 接口业务处理（service → repository）
  │
  └─▶ 响应 / 异常处理器
        - BizException → HTTP 200 {code:<业务码>, message, data:null}
        - UnauthorizedException → HTTP 401 {code:401, message, data:null}
        - ForbiddenException → HTTP 403 {code:403, message, data:null}
        - 其他未捕获异常 → HTTP 500 {code:500, message:"服务器内部错误", data:null}
```

**实现决策（锁定）**

| 决策点 | 选定方案 | 理由 |
|---|---|---|
| 全局守卫形态 | FastAPI 应用级依赖 `dependencies=[Depends(authenticate_request)]`，而非纯中间件 | 仅对已匹配路由执行：不存在的路径自然返回 404；可复用 FastAPI 依赖缓存与 `get_db` 请求级会话；公开路径白名单判断集中在 `core/auth.py` |
| Bearer 提取 | 自定义/`OAuth2PasswordBearer(auto_error=False)` 可选凭据 | 避免 FastAPI 原生 401 `{"detail": ...}` 脱离统一响应格式；缺失 token 由业务侧抛统一 401 |
| 401/403 异常 | 新增 `UnauthorizedException`、`ForbiddenException`，全局处理器映射为对应 HTTP 状态 | `BizException` 保持 HTTP 200，避免破坏登录业务错误与现有前端逻辑 |
| 权限依赖元数据 | `require_permission(code)` 返回的依赖函数对象携带可读标记（如 `__permission_code__`），路由覆盖测试遍历路由依赖读取 | 无需维护第二份路径映射表；新增漏配路由测试必然失败 |
| 当前用户读取 | 守卫写入 `request.state.current_user`；`get_current_user` 从 state 读取，未经过守卫时（单测直接调用依赖）回退解析 token | 避免一次请求重复查库；兼容现有 `Depends(get_current_user)` 引用 |
| 权限加载 | 查询 User 时依赖关系 `lazy="selectin"` 预加载 `roles` 与 `role.permissions`（现有关系已配置），并显式触发 | 避免异步上下文懒加载异常；保证每次请求实时取库 |

### 2.4 公开接口白名单（集中定义）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/health` | 健康检查（`start.bat` / `wait_ready.py`） |
| GET | `/api/v1/captcha` | 获取验证码 |
| POST | `/api/v1/captcha` | 校验验证码 |
| POST | `/api/v1/auth/login` | 登录 |
| GET | `/docs`、`/docs/oauth2-redirect`、`/redoc`、`/openapi.json` | FastAPI 文档（开发/联调保持可访问） |

- 白名单逐一按「方法 + 精确路径」匹配（文档静态子路径除外，允许前缀匹配 `/docs`），禁止按模糊路径放行。
- 除白名单外所有已注册路由（含未来新增路由）默认需要登录。
- `OPTIONS` 由 CORS 中间件处理，不进守卫。

### 2.5 统一响应与错误契约

| 场景 | HTTP 状态 | 响应体 | 前端行为 |
|---|---|---|---|
| 成功 | 200 | `{code:200, message:"success", data:<payload>}`（`ResponseSchema`） | 返回 `data` |
| 登录业务错误（10001 验证码不存在/过期、10002 验证码错误/用户不存在、10003 密码错误、10004 用户已被禁用（登录侧现文案），沿用现有码值与文案） | 200 | `{code:<业务码>, message, data:null}` | 登录页展示 `message`，不跳转 |
| 未登录/token 缺失/格式错/非法/过期/用户不存在/账号禁用 | **401** | `{code:401, message:<原因>, data:null}` | 清 token 与用户状态 → 跳 `/login` |
| 已登录无权限 | **403** | `{code:403, message:"无权限访问该资源", data:null}` | 不退登；路由级显示 403 页，操作级提示“无权限” |
| 参数校验失败 | 422（保持 FastAPI/Pydantic 默认或现有处理） | 现状保持 | 现状保持 |
| 未捕获异常 | 500 | `{code:500, message:"服务器内部错误", data:null}` | 通用错误提示 |

- 现有 `ResponseSchema`、`PageResult`、`PageParams` 的字段与分页语义（`page` 从 1 开始、`page_size` 1~100）不变。
- 401/403 响应不泄露堆栈、token、权限明细等敏感信息。

### 2.6 前端架构

```
main.tsx
  └─ BrowserRouter
       └─ AuthProvider                 ← 新增：启动时若有 token 则 GET /users/me；提供 user/permissions/isSuperuser/hasPermission
            └─ Routes
                 ├─ /login             （公开）
                 ├─ /403               （RequirePermission 无权限时渲染，或直接访问）
                 └─ / (AuthGuard → DashboardLayout)
                      └─ 各路由元素包裹 RequirePermission（按 PRD 6.7.2 映射）
                           └─ 页面内操作按钮用 PermissionGate / usePermission() 控制
```

- **登录态与权限状态**：`AuthProvider` 状态 `user`、`permissions`、`isSuperuser`、`loading`、`initialized`；`loading=true` 期间渲染全局加载态，不闪现 403 或隐藏菜单。
- **权限匹配**：`hasPermission(code)` 与后端规则一致（超管 true → `*` → 精确 → `模块:*`），禁止前缀/子串匹配；`hasAnyPermission(codes)`。
- **数据层**：`services/api/auth.ts` 新增 `getCurrentUser()`；`services/auth.ts` 统一导出；Mock 实现返回 `is_superuser: true`、`permissions: ["*"]`。`services/api/client.ts` 统一处理 HTTP 401 / 业务 `code===401`（清态跳登录）与 HTTP 403（抛可识别无权限错误，不退登）。
- **类型映射**：后端 `GET /users/me` 返回 snake_case 字段（见 PRD 6.5），前端新增 `CurrentUser`/`RoleBrief` 类型并保持字段原名，不做 camelCase 转换；现有业务页面通过 `services/api/*` 适配层映射后端 snake_case，本轮不改适配层。
- **无新增依赖**：不引入状态管理库（使用 React Context）、不引入前端测试运行器（仓库现状：前端暂未配置测试运行器；验收靠 lint/build + 手工验收）。

### 2.7 关键架构决策记录（ADR 摘要）

| 编号 | 决策 | 状态 |
|---|---|---|
| ADR-01 | 授权方案选型 A：端点显式 `require_permission` + 全局默认需登录（PRD 4.2） | 已定 |
| ADR-02 | 前后端分离、React PC Web、FastAPI 分层架构 | 已定（本次输入） |
| ADR-03 | RBAC 不新增表/字段/迁移，复用现有 5 张 RBAC 表 | 已定 |
| ADR-04 | 全局守卫使用 FastAPI 应用级依赖（处理 404 与统一 401 格式） | 本计划锁定 |
| ADR-05 | JWT 不含权限、不做缓存、每次请求查库；权限变更下一次请求生效 | 已定 |
| ADR-06 | 前端权限快照仅登录/初始化/重登拉取，不随路由切换刷新 | 已定 |
| ADR-07 | 保持 6.3 矩阵“一接口一权限码”，不通过放宽下拉数据接口解决依赖（配套授予 `user:assign`+`role:list`、`role:assign`+`permission:list`） | 已定 |
| ADR-08 | 已有数据库升级由 `init_data.py` 幂等同步 + `bootstrap_db.py` 正常升级路径补执行 `init_data.py` | 已定 |
| ADR-09 | UI 原型使用纯静态 HTML/CSS/JS，现有 `docs/ui/v1~v9` 为基线；新增登录/403/系统管理细页原型 | 本计划锁定（详见 `ui-design-plan.md`） |
| ADR-10 | 数据库设计文档同时给出概念模型（类图）与物理模型（ER 图 + 字段字典），作为模块开发唯一数据依据 | 本次输入 |

### 2.8 启动与引导链路

```
start.bat (GBK + CRLF)
  ├─ bootstrap_db.py
  │    ├─ 情况 1 库不存在 → init_data.py → alembic stamp head
  │    ├─ 情况 2 有库但缺 alembic_version → 无业务数据则重建；有业务数据则 alembic stamp head 后执行 init_data.py（RBAC 同步）
  │    ├─ 情况 3 正常升级 → alembic upgrade head 成功后执行 init_data.py（幂等 RBAC 同步）
  │    └─ 情况 4 升级失败 → 备份旧库 → 重建（init_data.py）
  ├─ uvicorn src.main:app --port 8080
  ├─ cd app && npm run dev
  └─ wait_ready.py 探测 GET /health 返回 {"status":"ok"}
```

- 新增/修订文件均不得破坏 `start.bat` 既有的编码与换行约定；该文件本轮不修改。

---

## 三、文件结构总览（实施阶段将创建/修改）

```
src/
  core/
    auth.py                     # 新建：公开白名单、全局守卫、当前用户、权限匹配、require_permission
    deps.py                     # 修改：get_current_user 委托 core/auth.py（保留导入兼容）
    exceptions.py               # 修改：新增 UnauthorizedException / ForbiddenException 与处理器
  main.py                       # 修改：应用级依赖挂载全局守卫（公开白名单在 core/auth.py 内判断）
  modules/
    auth/ api.py                # 保持公开；无权限依赖
    captcha/ api.py             # 保持公开；无权限依赖
    user/ api.py                # 修改：按矩阵挂权限依赖；/users/me 仅登录；schema 增 CurrentUserRead
    role/ api.py                # 修改：按矩阵挂权限依赖
    permission/ api.py          # 修改：按矩阵挂权限依赖
    provider/ api.py            # 修改：按矩阵挂权限依赖
    model/ api.py               # 修改：按矩阵挂权限依赖
    prompt/ api.py              # 修改：按矩阵挂权限依赖
    knowledge/ api.py           # 修改：按矩阵挂权限依赖；合并/保留上传接口的 user 注入
    tool/ api.py                # 修改：按矩阵挂权限依赖
    agent/ api.py               # 修改：按矩阵挂权限依赖
init_data.py                    # 修改：46 权限码、角色/账号幂等同步（见 seed-data-plan.md）
bootstrap_db.py                 # 修改：已有库路径补执行 init_data.py
test/
  test_auth_guard.py            # 新建：白名单/401/禁用/过期
  test_permission.py            # 新建：匹配规则/多角色并集
  test_route_coverage.py        # 新建：路由覆盖检查
  test_seed_rbac.py             # 新建：种子数据与已有库升级
  test_rbac_api.py              # 新建：权限矩阵接口测试（可按模块拆分）
app/src/
  contexts/AuthContext.tsx      # 新建
  components/RequirePermission.tsx、PermissionGate.tsx  # 新建
  pages/Forbidden.tsx           # 新建（/403）
  services/api/auth.ts、services/api/client.ts、services/mock/auth.ts、services/types/auth.ts  # 修改/新建
  App.tsx、main.tsx、layouts/DashboardLayout.tsx  # 修改
  pages/**                      # 修改：按模块计划挂按钮权限
docs/
  design/plans/*.md             # 本次设计计划产物
  design/ui/                    # UI 设计说明（按 ui-design-plan.md 更新）
  ui/*.html                     # 静态原型（按 ui-design-plan.md 增补/更新）
```

---

## 四、任务分解

### Task 1: 后端全局鉴权基础设施

**Files:**
- Create: `src/core/auth.py`
- Modify: `src/core/exceptions.py`、`src/core/deps.py`、`src/main.py`
- Test: `test/test_auth_guard.py`、`test/test_permission.py`

**Interfaces:**
- Consumes: `src/modules/user/model.py::User`（含 `roles` 与 `role.permissions` selectin 关系）、`src/infra/database.py::get_db`、`src/utils/jwt_utils.py::verify_jwt`、`src/core/exceptions.py::BizException`。
- Produces（供各模块 `api.py` 与前端契约使用）：
  - `src/core/auth.py::is_public_path(method: str, path: str) -> bool`
  - `src/core/auth.py::authenticate_request(request, credentials, db) -> User | None`（应用级依赖；白名单跳过，校验失败抛 401 异常，成功写入 `request.state.current_user`）
  - `src/core/auth.py::get_current_user(request) -> User`
  - `src/core/auth.py::collect_permission_codes(user: User) -> set[str]`
  - `src/core/auth.py::has_permission(user: User, required_code: str) -> bool`
  - `src/core/auth.py::require_permission(code: str) -> Callable`（返回依赖函数，携带 `__permission_code__ = code`）
  - `src/core/exceptions.py::UnauthorizedException(message: str)`、`ForbiddenException(message: str = "无权限访问该资源")`
  - HTTP 401/403 统一响应体 `{code, message, data: null}`

- [ ] **Step 1: 在 `src/core/exceptions.py` 定义两类异常与处理器契约**
  新增 `UnauthorizedException`（code=401）与 `ForbiddenException`（code=403），处理器分别返回 `JSONResponse(status_code=401/403, content={"code":..., "message":..., "data":None})`；`BizException` 处理器保持 `status_code=200` 不变（登录业务错误 10001~10004 继续走 200）。
- [ ] **Step 2: 在 `src/core/auth.py` 定义公开白名单判定与全局守卫**
  白名单严格按 2.4 表（方法+路径；文档路径允许 `/docs` 前缀）；Bearer 凭据使用 `auto_error=False`；依次校验 token→用户存在→`is_active`；失败抛 `UnauthorizedException`，消息沿用“未登录或 token 已过期”“用户不存在”“账号已被禁用”。守卫把用户对象写入 `request.state.current_user`。
- [ ] **Step 3: 实现权限集合与匹配**
  `collect_permission_codes` 遍历 `user.roles` → `role.permissions` 的 `code` 并集去重；`has_permission` 严格实现 PRD 6.2.4 五步（超管→`*`→精确→`模块:*`→拒绝），不做前缀/子串匹配、大小写敏感；`require_permission` 返回依赖函数并设置标记属性，先取 `request.state.current_user`，无权限抛 `ForbiddenException`。
- [ ] **Step 4: 兼容旧入口并接入应用**
  `src/core/deps.py` 的 `get_current_user` 改为委托 `core/auth.py` 的 `get_current_user`（保留旧导入路径可用）；`src/main.py` 创建 FastAPI 时挂载应用级依赖 `authenticate_request`，并确认 CORS/日志中间件与异常处理器注册顺序满足 2.3 管线。
- [ ] **Step 5: 编写并运行单元测试**
  测试用例见下表；运行 `pytest test/test_auth_guard.py test/test_permission.py -v` 全部通过。

| 用例 ID | 场景 | 预期 |
|---|---|---|
| AG-01 | 无 Authorization 头访问 `GET /api/v1/agents` | HTTP 401，响应体 `code=401, data=null`（非 `{"detail":...}`） |
| AG-02 | 非法/过期 token 访问受保护接口 | HTTP 401，`code=401` |
| AG-03 | 禁用用户持有效 token 访问 | HTTP 401，`message` 为“账号已被禁用” |
| AG-04 | token 中 `sub` 对应用户不存在 | HTTP 401，`message` 为“用户不存在” |
| AG-05 | 匿名访问白名单 4 组接口（`/health`、`GET/POST /captcha`、`POST /auth/login`） | 不被守卫拦截（按各接口业务响应） |
| AG-06 | 匿名访问 `/docs`、`/openapi.json` | HTTP 200 |
| AG-07 | `OPTIONS` 预检请求 | 由 CORS 响应，不返回 401 |
| AG-08 | 不存在的路径 `GET /api/v1/not-exist`（无 token） | HTTP 404（非 401） |
| MAT-01 | 超管用户 `required=任意码` | 允许 |
| MAT-02 | 权限集合含 `*` | 允许任意码 |
| MAT-03 | 精确匹配 `agent:list` | 允许 |
| MAT-04 | 集合含 `agent:*`，required=`agent:list` | 允许 |
| MAT-05 | 集合含 `agent:*`，required=`agent:create` | 允许 |
| MAT-06 | 集合含 `agent:list`，required=`agent:delete` | 拒绝 |
| MAT-07 | 集合含 `agent:list`，required=`AGENT:LIST`（大小写不同） | 拒绝 |
| MAT-08 | 集合含 `agent`、`agent:list:foo`，required=`agent:list` | 拒绝（禁止前缀/子串） |
| MAT-09 | 集合含 `agent:*`，required=`agent`（无动作段） | 拒绝 |
| MAT-10 | 用户多角色，权限分别为 `{agent:list}` 与 `{tool:list}` | 两者均允许（并集） |
| MAT-11 | 权限集合为空 | 拒绝 |
| MAT-12 | 权限变更后重新加载用户再判定 | 新权限立即生效 |

- [ ] **Step 6: 提交**（审核通过后按 `rongchuang-review-commit-push` 流程）

### Task 2: 后端各模块权限接入与 `/users/me` 扩展

**Files:**
- Modify: `src/modules/{user,role,permission,provider,model,prompt,knowledge,tool,agent}/api.py`、`src/modules/user/schema.py`
- Test: `test/test_route_coverage.py`、`test/test_rbac_api.py`

**Interfaces:**
- Consumes: Task 1 的 `require_permission(code) -> Callable`、`get_current_user`。
- Produces: 各接口按 PRD 6.3 矩阵的权限声明；`GET /api/v1/users/me` 返回 `CurrentUserRead`（字段 `id, username, email, is_active, is_superuser, roles[{id, code, name}], permissions: list[str]`）；路由元数据可被测试遍历。

- [ ] **Step 1: 按矩阵逐模块挂载权限依赖**
  严格使用 `docs/design/plans/rbac-plan.md` 中的完整接口—权限码矩阵；`/users/me` 仅挂登录依赖（不挂权限码）；`knowledge` 上传接口保留当前用户注入（与权限依赖可同时注入）；`auth`/`captcha` 模块不挂任何权限依赖。
- [ ] **Step 2: 扩展用户模块 Schema**
  新增 `RoleBrief`（`id, code, name`）与 `CurrentUserRead`（PRD 6.5 全字段）；`GET /users/me` 返回 `permissions` 为有效权限码并集（超管也返回其角色实际权限码，可为空数组）；现有 `UserRead`/`UserWithRolesRead` 返回结构保持兼容。
- [ ] **Step 3: 路由覆盖测试支撑**
  为所有非公开、非 `users/me` 路由确认 `require_permission` 依赖可被遍历识别；测试枚举 `app.routes`，校验白名单外用方法+路径集合覆盖 PRD 6.3 全部接口，新增未声明权限的路由必须失败并打印该路由。
- [ ] **Step 4: 运行接口测试**
  运行 `pytest test/test_route_coverage.py test/test_rbac_api.py -v`，按 `testing-plan.md` 的矩阵用例全部通过（admin 全通、operator 允许/拒绝、401/403 格式、权限变更实时生效）。

### Task 3: 前端基础设施与入口集成

**Files:**
- Create: `app/src/contexts/AuthContext.tsx`、`app/src/components/RequirePermission.tsx`、`app/src/components/PermissionGate.tsx`、`app/src/pages/Forbidden.tsx`、`app/src/services/types/auth.ts`
- Modify: `app/src/services/api/auth.ts`、`app/src/services/mock/auth.ts`、`app/src/services/api/client.ts`、`app/src/App.tsx`、`app/src/main.tsx`、`app/src/layouts/DashboardLayout.tsx`
- Test: 无前端测试运行器；以 `npm run lint`、`npm run build` 与 `testing-plan.md` 手工验收用例验证

**Interfaces:**
- Consumes: 后端 `GET /api/v1/users/me`（PRD 6.5 响应）、`services/api/client.ts::apiClient`、`services/config.ts::USE_MOCK`。
- Produces:
  - `useAuth()` 返回 `{ user, permissions, isSuperuser, loading, initialized, hasPermission(code): boolean, hasAnyPermission(codes): boolean, logout(): void, refresh(): Promise<void> }`
  - `RequirePermission` 组件属性 `permission?: string`、`anyOf?: string[]`、`children`
  - `PermissionGate` 组件属性 `permission: string`（或 `anyOf`）、`children`、可选 `fallback`
  - `authService.getCurrentUser(): Promise<CurrentUser>`
  - `apiClient` 遇到 401/业务 401 清 token 并跳 `/login`；遇到 403 抛 `PermissionDeniedError`（含 `status=403`、`message`），不清 token

- [ ] **Step 1: 定义前端认证类型与服务**
  `CurrentUser`/`RoleBrief` 类型镜像后端字段；`apiAuthService.getCurrentUser` 调 `/users/me`；`mockAuthService.getCurrentUser` 返回固定超管用户（`is_superuser: true`、`permissions: ["*"]`、角色 `admin`）；`services/auth.ts` 透出 `getCurrentUser`。
- [ ] **Step 2: 实现 `AuthContext`**
  启动（有 token）调用 `getCurrentUser`，维护五个状态；无 token 直接未登录；401 清态；网络错误保留重试按钮/状态；`hasPermission` 与后端匹配规则一致；路由切换不重复请求。
- [ ] **Step 3: 实现守卫与权限组件**
  `RequirePermission` 无权限渲染 403 内容（或在 403 页面展示“返回首页”）；`PermissionGate` 无权限不渲染子元素；403 页面 `Forbidden.tsx` 为独立 `/403` 路由。
- [ ] **Step 4: 接入 `App.tsx` 与菜单过滤**
  顶层包裹 `AuthProvider`；按 `frontend-permission-plan.md` 的路由权限表包裹各路由；`DashboardLayout` 按 PRD 6.7.3 动态显示菜单与“模型管理”跳转去向；系统管理分组在无任何子菜单可见时隐藏；`loading` 期间展示加载态。
- [ ] **Step 5: 改造 `apiClient` 错误处理**
  401（HTTP 状态或响应体 `code===401`）→ 移除 token、通知 AuthContext 清态、跳转 `/login`；403 → 抛出可识别无权限错误，不跳转/不退登；其他业务码行为保持现状。
- [ ] **Step 6: 验证**
  运行 `cd app && npm run lint` 与 `cd app && npm run build`（Windows 策略禁用 npm.ps1 时使用 `npm.cmd`），两者退出码为 0；按手工验收用例检查刷新、401、403、Mock 模式。

### Task 4: 种子数据、升级链路与文档产物收口

**Files:**
- Modify: `init_data.py`、`bootstrap_db.py`
- Create: `docs/design/plans/*.md`（本次计划集）、按 `ui-design-plan.md` 增补的静态原型文件
- Test: `test/test_seed_rbac.py`

**Interfaces:**
- Consumes: Task 1/2 的权限码全集（PRD 6.8.1 共 46 条）、PRD 6.8.2 角色绑定清单。
- Produces: 已有库启动后自动具备 46 条权限、`admin`→`*`、`operator`→19 条权限、`admin/123456` 超管、`operator/123456` 普通账号。

- [ ] **Step 1: 重写 `init_data.py` RBAC 同步**
  权限按 `code` 幂等 upsert（存在更新名称/描述，不存在新增）；内置角色不存在补建、存在更新描述；每次执行将内置角色权限绑定同步覆盖为定义清单（`admin`→`*`，`operator`→19 条）；确保 `admin` 账号 `is_superuser=True` 且关联 `admin` 角色；`operator` 演示账号不存在则创建（`operator/123456`，`operator@example.com`，`is_superuser=False`，关联 `operator`），存在则只确保角色/启用状态、不重置密码；RBAC 同步不再因 `users` 表非空而跳过；业务演示数据保持"已有数据则跳过"；遗留旧权限行不删除。
- [ ] **Step 2: 修改 `bootstrap_db.py`**
  情况 2（已初始化但缺迁移版本表）与情况 3（`alembic upgrade head` 成功）均执行一次 `init_data.py`（幂等）；全新库与重建路径保持原逻辑。
- [ ] **Step 3: 测试**
  用例见 `seed-data-plan.md`：全新库计数（权限 46、`admin` 1 条 `*`、`operator` 19 条）、重复执行幂等（无重复行、无报错）、模拟旧库升级（仅含旧 12 权限与旧绑定）后补齐且业务数据保持不变、自定义角色绑定不被修改。
- [ ] **Step 4: 文档与原型收口**
  确认 `docs/design/plans/` 下各计划与 `docs/design/ui/`、`docs/ui/` 原型交付一致；原型仅静态 HTML/CSS/JS，不引入构建依赖。

---

## 五、验收标准

- [ ] PRD 第九章 9.1 后端全部条目、9.2 前端全部条目、9.3 文档条目均有对应任务与测试用例覆盖（映射见 `testing-plan.md`）。
- [ ] 架构约束逐条可验证：公开白名单匿名可访问、其余接口无 token 401、`/users/me` 仅登录、权限矩阵全覆盖、无表结构变更、JWT 不含权限、无缓存。
- [ ] 前端 `npm run lint` / `npm run build` 通过；`admin` 页面功能与改造前一致；`operator` 越权场景符合 9.2；Mock 模式正常。
- [ ] 已有 `chenguang.db` 不删除即可升级并自动获得完整 RBAC 数据。
- [ ] 本轮交付仅包含文档与静态原型规划（不包含业务代码实现），且文档之间名称、路径、权限码、字段定义一致。

---

## 六、风险与依赖

| 风险/依赖 | 说明 | 应对 |
|---|---|---|
| 权限依赖注入覆盖 | 若使用应用级依赖，需确认 FastAPI 版本对 `/health` 等直接挂在 app 上的路由同样生效；不同版本行为差异 | 路由覆盖测试逐一断言无 token 401；若应用级依赖对 app 自身路由不生效，则在 `/health` 等公开路由显式声明或统一改为 `APIRouter` 挂载 |
| 异步懒加载 | `User.roles`、`Role.permissions` 已 `lazy="selectin"`，但跨模块重新构造查询时可能遗漏 | `collect_permission_codes` 前显式访问关系或在查询处使用 selectinload；单测覆盖 |
| SQLite 外键与并发 | SQLite 连接池与 `get_db` 自动提交；当前未显式启用 `PRAGMA foreign_keys=ON`，`ON DELETE CASCADE/SET NULL` 需确认；测试需独立库文件避免污染 `chenguang.db` | 测试使用隔离 SQLite 临时库；级联相关测试在启用外键的临时库验证并记录现状；路由测试只读元数据 |
| 旧权限数据 | 旧库可能含 `agent:*` 等历史行，与新 `agent:*` 权限码同名/不同名 | 按 `code` upsert 保留旧行（PRD 6.8.4 明确不要求删除），内置角色绑定同步覆盖，因此旧行不影响内置角色判定 |
| 启动脚本编码 | `start.bat` 必须 GBK+CRLF；本轮不修改 | 任何脚本改动先确认编码，避免 CMD 解析错乱 |
| 远程仓库 | `origin` 当前指向 Gitee，推送目标为 GitHub `github` 远程 | 按 `rongchuang-review-commit-push` 推送 `github` 远程 master 分支，失败如实报告 |
