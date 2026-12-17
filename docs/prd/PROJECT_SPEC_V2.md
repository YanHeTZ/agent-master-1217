# 辰光Agent平台 — 需求文档 V2（RBAC 授权增强 + 智能助手规划）

| 项目 | 内容 |
|------|------|
| 文档版本 | V2.0 |
| 状态 | 待需求方评审（自审 + 独立审查已完成，审查问题已定稿，见 10.1） |
| 创建日期 | 2026-12-17 |
| 适用范围 | 辰光Agent平台（后端 `src/` + 前端 `app/`） |
| 前置文档 | `docs/PROJECT_SPEC.md`（V1，部分内容已过时，以本文档为准） |

> **本文档的定位**：在 V1 基础上，针对新增的【RBAC 模块（认证 + 授权）】进行需求对齐与设计定稿，同时为【智能助手】预留后续规划章节。本文档是后续编写实施计划、编码、测试与验收的依据。

---

## 一、背景与现状

### 1.1 项目背景

辰光Agent平台是一个企业级 AI Agent 管理平台，已具备用户/角色/权限管理、Agent、模型、Prompt、知识库（MinIO + 分段）、工具等业务模块的前后端基础能力。

### 1.2 现状梳理（基于当前代码实际状态）

> 说明：`docs/PROJECT_SPEC.md`（V1）中"MySQL/Redis、业务模块待实现"等描述已与代码实际不一致。当前实际运行形态为：SQLite（`sqlite+aiosqlite:///./chenguang.db`）+ fakeredis；业务模块后端 CRUD 已实现；前端通过 `VITE_USE_MOCK=false` 对接真实后端。

**（1）认证（登录）已基本可用：**

- 验证码：`GET /api/v1/captcha`（4 位字符，Redis/fakeredis 存储，5 分钟过期）、`POST /api/v1/captcha`（校验）。
- 登录：`POST /api/v1/auth/login`，校验验证码 → 校验用户名/密码（bcrypt）→ 更新 `last_login` → 签发 JWT（HS256，30 分钟有效，payload 含 `sub`/`username`/`email`）。
- 用户识别：`src/core/deps.py:get_current_user` 解析 Bearer token，查询 `User`（`roles` 为 `selectin` 立即加载）。

**（2）RBAC 数据模型与基础 CRUD 已存在：**

- `users`、`roles`、`permissions` 三张表，以及 `user_roles`、`role_permissions` 两张关联表（`src/modules/user/model.py`、`src/modules/role/model.py`、`src/modules/permission/model.py`）。
- 用户/角色/权限模块的 CRUD 接口已实现；支持给用户分配角色（`PUT /api/v1/users/{id}/roles`）、给角色分配权限（`PUT /api/v1/roles/{id}/permissions`）。
- `init_data.py` 预置了 `admin`（管理员）与 `operator`（运营人员）两个角色，以及 `user:list`、`role:assign`、`agent:*` 等权限编码；演示账号 `admin / 123456`。

**（3）授权（判断某用户能否操作某资源）基本为空白：**

| 现状问题 | 具体情况 |
|---|---|
| 业务接口不要求登录 | 仅有 `GET /api/v1/users/me` 与知识库上传接口使用了 `get_current_user`；Agent、模型、供应商、Prompt、知识库、工具，以及用户/角色/权限的增删改接口均可匿名访问 |
| 无权限码校验 | 后端不存在 `require_permission` 之类的依赖；`User.is_superuser` 字段存在但未被任何逻辑使用 |
| 权限编码未成体系 | `init_data.py` 中权限编码不统一：`user:list`、`user:create`、`user:update`、`user:delete`、`role:list`、`role:assign`、`permission:list`、`agent:*`、`model:*`、`prompt:*`、`knowledge:*`、`tool:*`，缺少大量动作码（如 `provider:*`、`role:create`、`prompt:publish` 等），且实际接口上没有引用任何权限码 |
| 认证失败返回不标准 | `get_current_user` 抛出的 `BizException(code=401)` 经全局异常处理器后返回 **HTTP 200** + 业务码 401；前端 `apiClient` 只在 `res.status === 401` 时清 token 并跳转登录页，因此 token 失效时前端不会自动跳转 |
| 前端无权限概念 | `AuthGuard` 只判断本地是否有 token；菜单、路由、按钮全部对所有已登录用户可见/可用；无用户信息/权限集合的获取与缓存 |
| 无权限接口/组件 | 无 `/users/me` 的权限集合返回；无 `hasPermission`、无权限守卫、无无权限页面 |

### 1.3 本次需求的由来

项目已启动并完成现有功能的验证，现需补齐 RBAC 中真正缺失的**授权**能力，并为后续的【智能助手】做好规划。本轮**只输出需求/设计文档**，不进行代码实现。

---

## 二、需求范围

### 2.1 目标（Goals）

1. **认证保持并规范化**：登录、验证码、JWT 机制保持现有流程；统一未登录/登录失效的错误响应，使前端能可靠处理。
2. **建立统一的权限模型**：以 `用户 → 角色 → 权限` 为基础，按权限编码（`模块:动作`）判定是否有权操作某个接口/资源；支持超管放行与通配符（`模块:*`、`*`）。
3. **后端默认拒绝**：除显式公开接口外，所有后端接口都必须登录；所有业务接口按权限码校验，无权限返回 403。
4. **前端按权限展示与访问控制（本次授权范围 = 接口级 + 前端菜单/按钮/路由级）**：
   - 登录后获取当前用户的角色与权限集合；
   - 侧边菜单按权限显示/隐藏；
   - 路由访问前校验权限，无权限进入 403 页面；
   - 页面内操作按钮（新增/编辑/删除/发布/启停/分配等）按权限隐藏或禁用；
   - 统一处理 401（清登录态并跳转登录页）与 403（提示无权限）。
5. **权限编码体系统一**：整理并落地覆盖全部现有后端模块的权限编码清单，并同步到种子数据 `init_data.py`。
6. **可验证**：提供权限校验的单元/接口测试与"路由覆盖"检查，确保不存在漏加保护的接口；前端通过 lint/build 及手工验收。

### 2.2 非目标（Non-Goals）

1. **不实现【智能助手】**：本轮仅在本文档中给出后续规划章节（第十一章），具体需求留待下一轮需求对齐。
2. **不做数据级权限**：不实现"只能看/改自己创建的数据"之类的行级/字段级权限（后续版本再评估）。
3. **不改造认证协议**：不引入 OAuth2 授权码、SSO、第三方登录、刷新 token（refresh token）、记住我、多端互踢等；JWT 仍为 30 分钟有效期、无刷新机制。
4. **不新增业务模块能力**：不改动各业务模块原有的业务逻辑与数据结构（Agent/模型/Prompt/知识库/工具），只在接口上补充鉴权/授权。
5. **不做完整的审计日志/登录日志**：不实现审计日志模块（现有 `/system/audit` 仍为前端 Mock 页面）。
6. **不处理前端 Mock-only 模块的权限**：`对话日志`、`数据统计` 中的页面目前无对应后端接口，本轮不为其设计权限码与接口鉴权（保持现有可见性，后续随后端模块实现再补）。
7. **不做权限缓存/分布式同步**：权限每次请求从数据库读取（见 6.9），不引入缓存层。
8. **不做权限管理 UI 增强**：不对现有角色/权限管理页面的交互形态做额外改造（除补充"权限码清单"数据与现有按钮权限控制外）。

### 2.3 反目标（Anti-Goals，出现任一项即视为失败）

- 出现可以匿名调用的业务写接口（新增/修改/删除/发布/启停等），且不在公开接口白名单内。
- 越权：无权限的用户可通过直接调用 API 完成操作（仅靠前端隐藏按钮不算完成）。
- 有权限的用户被误拦（例如 `admin` 超管或通配权限无法访问其应有权访问的接口）。
- 登录态失效后前端仍停留在业务页面且持续报错。
- 普通用户能看到并进入无权限的管理页面（如 `operator` 能进用户/角色/权限管理并操作）。
- 新增后端接口时默认暴露（必须做到默认拒绝，且路由覆盖测试能发现漏配）。

---

## 三、术语与角色

| 术语 | 含义 |
|---|---|
| 认证（Authentication） | 确认"你是谁"：验证码 + 用户名/密码登录，签发 JWT，后续请求携带 `Authorization: Bearer <token>` |
| 授权（Authorization） | 确认"你能做什么"：基于当前用户的角色权限集合，判断是否允许访问某接口/执行某操作 |
| 权限码（permission code） | 形如 `模块:动作` 的字符串，例如 `agent:create`、`role:assign`；支持通配 `模块:*` 与全局 `*` |
| 有效权限集合 | 用户所有角色的权限码并集 |
| 超管 | `User.is_superuser == True` 的用户，拥有全部权限，不受权限码限制 |
| 公开接口 | 无需登录即可访问的接口（白名单，见 6.4） |
| 仅登录接口 | 需要登录但不要求特定权限码的接口（本版本只有 `GET /api/v1/users/me`） |

**系统内置角色（种子数据）：**

- `admin`（管理员）：角色权限绑定 `*`；演示账号 `admin` 同时 `is_superuser=True`。
- `operator`（运营人员）：拥有业务模块的常用操作权限，不含系统管理（用户/角色/权限）权限与删除类权限（明细见 8.2）。

---

## 四、需求对齐结论与方案选型

### 4.1 需求对齐结论

- 需求方确认：本次 RBAC 的重点是**补全授权**；授权范围选定为 **"接口级 + 前端菜单/按钮/路由级"**，不做数据级权限。
- 【智能助手】作为后续功能写入本 PRD 的规划章节，本轮不实现、不细化。
- PRD 输出位置：`docs/prd/PROJECT_SPEC_V2.md`（覆盖 V1 中过时内容，V1 保留作历史参考）。
- 评审流程：先由实现者自审（含独立审查者检查文档可落地性），再交由需求方评审；通过后提交并推送。

### 4.2 方案选型

后端授权落地曾评估三个方案：

| 方案 | 做法 | 优点 | 缺点 | 结论 |
|---|---|---|---|---|
| **A. 端点显式声明 + 全局默认需登录** | 全局默认要求登录（仅白名单放行）；每个接口用 `Depends(require_permission("模块:动作"))` 显式声明所需权限；路由覆盖测试防漏 | 权限归属清晰、默认拒绝、Swagger 可见、易于测试和扩展，符合 FastAPI 习惯 | 每个接口需加一行依赖，改动面较广 | **已选定** |
| B. 中央权限映射表 / 中间件统一拦截 | 维护 `方法 + 路径 → 权限码` 映射表，全局拦截 | 路由代码改动少、一处总览 | 隐式、路径重构易脱节、Swagger 不可见、路径参数匹配复杂、排错难 | 未采用 |
| C. 粗粒度角色控制 | 后端只校验登录，前端按角色隐藏菜单 | 改动最小 | 没有按权限码授权，无法扩展，不满足需求 | 未采用 |

**选定方案 A。** 本文档后续章节即方案 A 的设计细化。

---

## 五、总体设计概览

```
请求
  │
  ▼
[全局登录守卫]  ── 公开接口白名单（/health、/captcha、/auth/login、docs）→ 放行
  │  否则校验 Bearer token → 查询当前用户（is_active 必须为 True）
  │  失败 → HTTP 401 {code: 401, message, data: null}
  ▼
[接口权限依赖 require_permission("模块:动作")]
  │  当前用户为超管 → 放行
  │  计算有效权限集合（用户所有角色的权限码并集，见 6.9）
  │  精确匹配 / 模块通配 / 全局通配 → 放行
  │  否则 → HTTP 403 {code: 403, message, data: null}
  ▼
接口业务处理
```

前端：

```
登录成功 → 保存 token → 拉取 GET /users/me（用户信息 + 角色 + 有效权限集合）
  → AuthContext 持有 user / permissions / isSuperuser
  → 菜单按权限过滤、路由守卫 RequirePermission、按钮 PermissionGate
  → 401：清 token、清状态、跳转 /login
  → 403：展示 403 页面（路由级）或提示"无权限"（操作级）
```

---

## 六、需求详述

### 6.1 认证（登录）需求

1. **保留现有流程**：`GET /api/v1/captcha` 获取验证码；`POST /api/v1/auth/login` 校验验证码（必填、一次性、5 分钟有效）+ 用户名密码（bcrypt）+ 账号启用状态；成功后更新 `last_login` 并返回 `{access_token, token_type: "bearer"}`。
2. **登录业务错误保持不变**：验证码不存在/过期、验证码错误、用户不存在、密码错误、账号被禁用继续使用现有 HTTP 200 + 业务码（10001/10002/10003/10004），前端登录页按 `message` 提示。
3. **JWT 内容保持**：`sub`（字符串化的用户 id）、`username`、`email`、`iat`、`exp`（30 分钟）；**不把权限写入 token**（权限以数据库实时数据为准，角色/权限调整后下一次请求即刻生效）。
4. **认证失败规范化（本次改动）**：以下情况统一返回 **HTTP 401**，响应体 `{"code": 401, "message": "<原因>", "data": null}`：
   - 未携带 token / token 格式错误；
   - token 非法、签名错误或已过期；
   - token 对应用户不存在；
   - 用户 `is_active == False`（账号被禁用）。
   提示文案沿用或贴近现有："未登录或 token 已过期"、"用户不存在"、"账号已被禁用"。
5. **不提供刷新 token**：token 过期后前端跳转登录页重新登录。

### 6.2 权限模型与匹配规则

1. **模型**：用户 N:M 角色，角色 N:M 权限（现有表结构不变）。
2. **权限码格式**：`模块:动作`，全部小写字母/数字/下划线，两段式，例如 `agent:list`、`knowledge:upload`。特殊权限码：`模块:*`（该模块全部动作）、`*`（全部权限）。
3. **有效权限集合**：当前用户所有关联角色的所有权限码的并集（去重）。
4. **判定规则 `has_permission(user, required_code)`**（后端与前端实现必须一致）：
   1. 若 `user.is_superuser == True` → 允许；
   2. 若集合中包含 `*` → 允许；
   3. 若集合中包含与 `required_code` 完全相同的码 → 允许；
   4. 若 `required_code` 形如 `模块:动作`，且集合中包含 `模块:*` → 允许；
   5. 其他情况 → 拒绝。
5. **禁止的匹配**：不做任意前缀/子串匹配（例如 `agent:list` 不能被 `agent:*:foo` 或 `agent` 之类匹配；大小写必须严格一致）。
6. **用户禁用/删除**：`is_active == False` 或用户不存在时，认证阶段即返回 401。
7. **权限变更生效时机**：下一次请求即生效（无缓存）。

### 6.3 后端接口权限矩阵

> 约定：权限码中的"模块"与接口前缀对应；同一资源的所有读操作用 `模块:list`；所有接口（除 6.4 公开接口与 6.5 仅登录接口外）**必须**声明下表中的权限码。

#### 6.3.1 用户 `/api/v1/users`

| 接口 | 方法 | 权限码 |
|---|---|---|
| `/users` | POST | `user:create` |
| `/users/search` | GET | `user:list` |
| `/users/me` | GET | 仅需登录（无权限码，见 6.5） |
| `/users/{user_id}` | GET | `user:list` |
| `/users` | GET | `user:list` |
| `/users/{user_id}/roles` | PUT | `user:assign` |
| `/users/{user_id}/roles` | GET | `user:list` |
| `/users/{user_id}` | DELETE | `user:delete` |

#### 6.3.2 角色 `/api/v1/roles`

| 接口 | 方法 | 权限码 |
|---|---|---|
| `/roles/search` | GET | `role:list` |
| `/roles` | POST | `role:create` |
| `/roles/{role_id}` | GET | `role:list` |
| `/roles/` | GET | `role:list` |
| `/roles/{role_id}` | PUT | `role:update` |
| `/roles/{role_id}` | DELETE | `role:delete` |
| `/roles/{role_id}/permissions` | PUT | `role:assign` |

#### 6.3.3 权限 `/api/v1/permissions`

| 接口 | 方法 | 权限码 |
|---|---|---|
| `/permissions/search` | GET | `permission:list` |
| `/permissions/{permission_id}` | GET | `permission:list` |
| `/permissions/` | GET | `permission:list` |
| `/permissions` | POST | `permission:create` |
| `/permissions/{permission_id}` | PUT | `permission:update` |
| `/permissions/{permission_id}` | DELETE | `permission:delete` |

> **配套授权说明（设计决策）**：保持矩阵严格"一接口一权限码"，不为下拉数据放宽接口。由此带来两处配套要求：
> - 用户管理页给用户分配角色时需要加载角色列表（`GET /roles/`，需 `role:list`），因此实际使用 `user:assign` 的角色应同时拥有 `role:list`；
> - 角色管理页给角色分配权限时需要加载权限列表（`GET /permissions/`，需 `permission:list`），因此实际使用 `role:assign` 的角色应同时拥有 `permission:list`。
>
> 内置 `admin`（`*`）与 `operator`（无系统管理权限）不受影响；自定义角色由管理员按此规则配套授予。

#### 6.3.4 模型供应商 `/api/v1/providers`

| 接口 | 方法 | 权限码 |
|---|---|---|
| `/providers` | POST | `provider:create` |
| `/providers` | GET | `provider:list` |
| `/providers/{provider_id}` | GET | `provider:list` |
| `/providers/{provider_id}` | PUT | `provider:update` |
| `/providers/{provider_id}` | DELETE | `provider:delete` |
| `/providers/{provider_id}/test` | POST | `provider:test` |

#### 6.3.5 模型 `/api/v1/models`

| 接口 | 方法 | 权限码 |
|---|---|---|
| `/models` | POST | `model:create` |
| `/models` | GET | `model:list` |
| `/models/{model_id}` | GET | `model:list` |
| `/models/{model_id}` | PUT | `model:update` |
| `/models/{model_id}` | DELETE | `model:delete` |

#### 6.3.6 Prompt `/api/v1/prompts`

| 接口 | 方法 | 权限码 |
|---|---|---|
| `/prompts` | POST | `prompt:create` |
| `/prompts` | GET | `prompt:list` |
| `/prompts/{prompt_id}` | GET | `prompt:list` |
| `/prompts/{prompt_id}` | PUT | `prompt:update` |
| `/prompts/{prompt_id}` | DELETE | `prompt:delete` |
| `/prompts/{prompt_id}/publish` | POST | `prompt:publish` |
| `/prompts/{prompt_id}/versions` | GET | `prompt:list` |
| `/prompts/{prompt_id}/rollback` | POST | `prompt:publish` |

#### 6.3.7 知识库 `/api/v1/knowledge-bases`

| 接口 | 方法 | 权限码 |
|---|---|---|
| `/knowledge-bases` | POST | `knowledge:create` |
| `/knowledge-bases` | GET | `knowledge:list` |
| `/knowledge-bases/{kb_id}` | GET | `knowledge:list` |
| `/knowledge-bases/{kb_id}` | PUT | `knowledge:update` |
| `/knowledge-bases/{kb_id}/config` | PUT | `knowledge:update` |
| `/knowledge-bases/{kb_id}` | DELETE | `knowledge:delete` |
| `/knowledge-bases/{kb_id}/documents` | POST | `knowledge:upload` |
| `/knowledge-bases/{kb_id}/documents` | GET | `knowledge:list` |
| `/knowledge-bases/{kb_id}/documents/{doc_id}` | DELETE | `knowledge:delete` |
| `/knowledge-bases/{kb_id}/documents/{doc_id}/retry` | POST | `knowledge:update` |
| `/knowledge-bases/{kb_id}/documents/{doc_id}/segments` | GET | `knowledge:list` |
| `/knowledge-bases/{kb_id}/segments` | GET | `knowledge:list` |
| `/knowledge-bases/{kb_id}/segments/{seg_id}` | PUT | `knowledge:update` |
| `/knowledge-bases/{kb_id}/segments/{seg_id}` | DELETE | `knowledge:delete` |
| `/knowledge-bases/{kb_id}/retrieval-test` | POST | `knowledge:test` |

#### 6.3.8 工具 `/api/v1/tools`

| 接口 | 方法 | 权限码 |
|---|---|---|
| `/tools` | POST | `tool:create` |
| `/tools` | GET | `tool:list` |
| `/tools/{tool_id}` | GET | `tool:list` |
| `/tools/{tool_id}` | PUT | `tool:update` |
| `/tools/{tool_id}` | DELETE | `tool:delete` |
| `/tools/{tool_id}/enable` | POST | `tool:update` |
| `/tools/{tool_id}/disable` | POST | `tool:update` |
| `/tools/{tool_id}/test` | POST | `tool:test` |

#### 6.3.9 Agent `/api/v1/agents`

| 接口 | 方法 | 权限码 |
|---|---|---|
| `/agents` | POST | `agent:create` |
| `/agents` | GET | `agent:list` |
| `/agents/{agent_id}` | GET | `agent:list` |
| `/agents/{agent_id}` | PUT | `agent:update` |
| `/agents/{agent_id}` | DELETE | `agent:delete` |
| `/agents/{agent_id}/start` | POST | `agent:control` |
| `/agents/{agent_id}/stop` | POST | `agent:control` |
| `/agents/{agent_id}/publish` | POST | `agent:publish` |
| `/agents/{agent_id}/versions` | GET | `agent:list` |
| `/agents/{agent_id}/rollback` | POST | `agent:publish` |

### 6.4 公开接口（无需登录白名单）

以下路径**不要求登录**，必须保持可匿名访问；白名单集中定义在后端一处（见 6.10），不得散落在各接口中：

| 路径 | 说明 |
|---|---|
| `GET /health` | 健康检查（`start.bat` / `wait_ready.py` 依赖） |
| `GET /api/v1/captcha` | 获取验证码 |
| `POST /api/v1/captcha` | 验证验证码 |
| `POST /api/v1/auth/login` | 登录 |
| `/docs`、`/redoc`、`/openapi.json` | FastAPI 接口文档（开发/联调阶段保持可访问） |

> 公开接口之外、所有已注册的路由（含未来新增路由）都必须先过登录守卫；不存在的路径按 FastAPI 默认返回 404。`OPTIONS` 预检请求由 CORS 中间件处理，不要求登录。

### 6.5 当前用户信息接口（权限集合来源）

改造现有 `GET /api/v1/users/me`：

- **鉴权要求**：仅需登录（任意已登录用户可访问，不需要权限码）。
- **响应**：`ResponseSchema[CurrentUserRead]`，`CurrentUserRead` 字段：

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | int | 用户 ID |
| `username` | string | 用户名 |
| `email` | string | 邮箱 |
| `is_active` | bool | 是否启用 |
| `is_superuser` | bool | 是否超管 |
| `roles` | list[RoleBrief] | 角色列表（至少包含 `id`、`code`、`name`） |
| `permissions` | list[string] | 有效权限码列表（角色权限码并集；超管也返回其角色实际权限码，可为空数组；前端结合 `is_superuser` 判定） |

- 兼容性：现有 `GET /api/v1/users/{user_id}`、`GET /api/v1/users` 等返回结构可保持不变；`UserRead` 是否新增 `is_superuser` 由实现决定，但 `/users/me` 必须返回上述完整字段。
- 前端在登录成功、应用初始化（有 token 的刷新场景）时调用该接口。

### 6.6 错误响应规范

1. **未登录/登录失效**：HTTP **401**，JSON：`{"code": 401, "message": "未登录或 token 已过期", "data": null}`（不同原因可有更具体 message，如"账号已被禁用"，但 `code` 必须为 401）。
2. **已登录但无权限**：HTTP **403**，JSON：`{"code": 403, "message": "无权限访问该资源", "data": null}`。
3. **登录业务错误**（验证码/密码等）：沿用现有 HTTP 200 + 业务码（10001~10004），不改为 401，避免前端登录页按统一 401 逻辑误跳转（登录页本身不依赖 token）。
4. 全局异常处理器需保证上述响应体格式统一为 `{code, message, data}`；FastAPI 默认的 `{"detail": ...}` 格式不再用于 401/403（包括缺失 Authorization 头的情况）。
5. 前端 `apiClient`：
   - 收到 HTTP 401：清除 token 与本地用户状态 → 跳转 `/login`；
   - 收到 HTTP 403：不退出登录，抛出可识别的错误（含"无权限"提示），页面展示提示信息；
   - 兼容业务响应体中 `code === 401` 的情况（按 401 处理）。

### 6.7 前端权限控制需求

#### 6.7.1 认证状态与权限上下文

1. 新增全局 `AuthProvider`（React Context）+ `useAuth()`，应用启动时包裹整个路由：
   - 状态：`user`、`permissions`、`isSuperuser`、`loading`、`initialized`；
   - 有 token 时调用 `GET /users/me` 初始化；无 token 或接口返回 401 时置为未登录；
   - **权限集合拉取时机（设计决策）**：只在登录成功、应用初始化（含页面刷新）与重新登录时拉取 `/users/me`；**路由切换不重新请求**。权限是当前登录会话的快照，管理员修改权限后用户刷新页面/重新登录即可看到变化，期间后端 403 兜底生效（见 7.4）；
   - 401 时清 token、清状态；`logout()` 清 token、清状态、跳转 `/login`；
   - 提供 `hasPermission(code: string): boolean`，实现与后端一致的匹配逻辑（超管 true、`*`、精确、`模块:*`）；
   - 提供 `hasAnyPermission(codes: string[]): boolean` 便于菜单/页面使用。
2. `authService` 增加 `getCurrentUser()`；Mock 模式下返回模拟用户（`is_superuser: true`、`permissions: ["*"]`），保证 Mock 模式页面正常。
3. 刷新页面时：在 `loading` 期间展示加载态，不因权限集合尚未返回而闪现 403 或错误隐藏菜单。

#### 6.7.2 路由守卫与 403 页面

1. 保留 `AuthGuard`（未登录 → `/login`）。
2. 新增 `RequirePermission`（可包裹单个路由元素或路由组），按权限码校验；无权限时渲染/跳转到 403 页面（建议新增独立 `/403` 页面或统一无权限组件，含"返回首页"按钮），不展示业务内容。
3. 路由 → 权限映射（涉及真实后端的页面）：

| 路由 | 所需权限 |
|---|---|
| `/`（工作台）、`/profile`、`/settings` | 仅需登录 |
| `/agents`、`/agents/:id`、`/agents/:id/test`、`/agents/:id/versions`、`/agents/:id/monitor` | `agent:list` |
| `/agents/create` | `agent:create` |
| `/agents/:id/edit` | `agent:update` |
| `/models` | `model:list` |
| `/models/create` | `model:create` |
| `/models/:id/edit` | `model:update` |
| `/models/:id/test` | `model:list` |
| `/models/providers` | `provider:list` |
| `/prompts`、`/prompts/:id/versions` | `prompt:list` |
| `/prompts/create` | `prompt:create` |
| `/prompts/:id/edit` | `prompt:update` |
| `/knowledge`、`/knowledge/:id`、`/knowledge/:id/documents`、`/knowledge/:id/segments`、`/knowledge/:id/test` | `knowledge:list` |
| `/knowledge/create` | `knowledge:create` |
| `/tools`、`/tools/:id` | `tool:list` |
| `/tools/create` | `tool:create` |
| `/system/users` | `user:list` |
| `/system/roles` | `role:list` |
| `/system/permissions` | `permission:list` |

> 未列出的路由（`/conversations*`、`/analytics*`、`/system/api-keys`、`/system/audit`、`/system/alerts`、`/system/settings`）本轮保持"仅需登录"。

4. 页面内如果用户无对应操作权限，直接访问创建/编辑页时由路由守卫拦截为 403。
5. 401 时统一由 `apiClient` / `AuthContext` 跳转 `/login`，登录后回到原页面或首页。

#### 6.7.3 菜单可见性

侧边栏菜单（`DashboardLayout`）按权限过滤：

| 菜单 | 显示条件（满足其一即可） | 点击去向 |
|---|---|---|
| 工作台 | 仅需登录 | `/` |
| Agent管理 | `agent:list` | `/agents` |
| 模型管理 | `model:list` 或 `provider:list` | 有 `model:list` 时去 `/models`；仅有 `provider:list` 时去 `/models/providers` |
| Prompt管理 | `prompt:list` | `/prompts` |
| 知识库 | `knowledge:list` | `/knowledge` |
| 工具管理 | `tool:list` | `/tools` |
| 对话日志、数据统计 | 仅需登录（本轮不控制） | 各自路由 |
| 系统管理（分组） | 至少有一个子菜单可见时显示分组；分组下：用户管理 `user:list`、角色管理 `role:list`、权限管理 `permission:list`；API密钥/审计日志/告警规则/系统配置本轮仅需登录 | 各自路由 |

#### 6.7.4 按钮/操作级权限组件

1. 新增权限组件（如 `<PermissionGate permission="agent:create">` 或 `<Can permission="...">`）以及 hook `usePermission()`，供页面统一使用。
2. 按钮权限映射规则（适用于所有业务页面）：

| 操作类型 | 所需权限 |
|---|---|
| 列表/详情查看、进入只读页面 | `模块:list`（路由级已控制） |
| 新建/创建按钮 | `模块:create`（用户为 `user:create`，角色为 `role:create`，权限为 `permission:create`） |
| 编辑/保存按钮 | `模块:update` |
| 删除按钮/确认删除 | `模块:delete` |
| Agent 启动/停止 | `agent:control` |
| Agent 发布/回滚 | `agent:publish` |
| Prompt 发布/回滚 | `prompt:publish` |
| 工具启用/禁用 | `tool:update` |
| 工具测试 | `tool:test` |
| 模型供应商连接测试 | `provider:test` |
| 知识库上传文档 | `knowledge:upload` |
| 知识库文档重试、分段编辑、配置修改 | `knowledge:update` |
| 知识库检索测试 | `knowledge:test` |
| 用户分配角色 | `user:assign` |
| 角色分配权限 | `role:assign` |

3. 无权限时的表现：**新增/删除/发布/启停/分配/上传/测试等操作按钮不渲染（隐藏）**；页面主体只读信息正常展示。若某页面因缺少操作权限而只能只读，页面本身仍可访问（只要具备 `模块:list`）。
4. 对无权限的接口请求若仍被触发（如并发降权），前端应展示 403 提示，不崩溃、不退出登录。

### 6.8 种子数据（`init_data.py`）与默认账号

1. **权限清单**：`init_data.py` 以权限编码为唯一键幂等 upsert 下列全部权限码（覆盖第六章矩阵中用到的所有权限码，共 46 个，含通配 `*`）：

   - 系统管理：`user:list`、`user:create`、`user:update`、`user:delete`、`user:assign`、`role:list`、`role:create`、`role:update`、`role:delete`、`role:assign`、`permission:list`、`permission:create`、`permission:update`、`permission:delete`
   - 业务模块：`provider:list`、`provider:create`、`provider:update`、`provider:delete`、`provider:test`；`model:list`、`model:create`、`model:update`、`model:delete`；`prompt:list`、`prompt:create`、`prompt:update`、`prompt:delete`、`prompt:publish`；`knowledge:list`、`knowledge:create`、`knowledge:update`、`knowledge:delete`、`knowledge:upload`、`knowledge:test`；`tool:list`、`tool:create`、`tool:update`、`tool:delete`、`tool:test`；`agent:list`、`agent:create`、`agent:update`、`agent:delete`、`agent:control`、`agent:publish`
   - 通配：`*`（名称：全部权限）
   （数量核对：系统管理 14 + 业务模块 31 + 通配 1 = 46 条；`user:update` 为预留权限码，当前无对应用户更新接口，保留在清单中。）

2. **角色**：
   - `admin`（管理员）：绑定权限 `*`；
   - `operator`（运营人员）：绑定业务模块的读取/创建/更新及专属动作，绑定清单：`agent:list`、`agent:create`、`agent:update`、`agent:control`、`agent:publish`、`model:list`、`provider:list`、`prompt:list`、`prompt:create`、`prompt:update`、`prompt:publish`、`knowledge:list`、`knowledge:create`、`knowledge:update`、`knowledge:upload`、`knowledge:test`、`tool:list`、`tool:update`、`tool:test`（不含任何 `:delete` 及用户/角色/权限管理权限）。
3. **账号**：`admin / 123456`，`is_superuser=True`，关联 `admin` 角色；`init_data.py` 可再为演示创建一个 `operator` 账号（如 `operator / 123456`，`is_superuser=False`），用于验收越权场景（若当前已存在则幂等跳过）。
4. **同步机制与已有数据库升级（设计决策）**：
   - 不新增数据库表结构/迁移，但必须保证**已有数据库**在升级后也获得新权限清单与内置角色绑定，不能要求开发者手工删库重来。
   - `init_data.py` 中的 RBAC 同步逻辑不再因 `users` 表非空而跳过：权限清单按 `code` 幂等 upsert（存在则更新名称/描述，不存在则新增）；内置角色 `admin`/`operator` 不存在则补建，其权限绑定按本节清单**同步覆盖**（`admin` → `*`，`operator` → 2 中的 19 个权限码，移除旧的不符绑定）；`admin` 账号存在则确保 `is_superuser=True` 且关联 `admin` 角色；演示账号 `operator / 123456`（`is_superuser=False`，关联 `operator` 角色）不存在则创建。其余业务演示数据仍保持"已有数据则跳过"。
   - `bootstrap_db.py` 在现有库的**正常升级路径**（`alembic upgrade head` 成功后）也要执行一次 `init_data.py`（幂等），使 `start.bat` 启动时自动完成 RBAC 数据同步；全新库路径原本就会执行 `init_data.py`。
   - 约定内置角色（`admin`、`operator`）由种子数据管理：每次执行 `init_data.py`/启动引导都会把它们的权限绑定重置为定义值。管理员如需长期定制权限，应新建自定义角色；自定义角色与已分配的用户不受同步影响。
   - 历史遗留的旧权限记录（如旧的 `agent:*`、`knowledge:*` 行）不要求删除；如需干净库可手动删除 `chenguang.db` 后重新执行 `bootstrap_db.py`。

### 6.9 后端实现约束与建议

1. **后端无数据库表结构变更**：复用现有 5 张 RBAC 表；不新增迁移（如实现需要新增字段/表，必须先回退到需求方确认）。
2. **权限计算**：每次请求加载用户 → 其角色 → 其权限（需保证 `roles` 与 `role.permissions` 已加载或显式查询，避免异步懒加载异常），汇总为权限码集合；缓存可在后续版本考虑，本版本不缓存。
3. **鉴权与授权代码组织建议（由实现者确定细节）**：
   - 公开路径白名单 + 全局登录守卫集中在一处（如 `src/core/auth.py` / `src/core/deps.py`），并在 `src/main.py` 应用到整个应用，实现"默认需登录"；
   - 权限匹配函数与 `require_permission(code)` 依赖集中实现，复用于所有模块；依赖工厂名称/参数保持统一；
   - 401/403 使用统一异常类型或 HTTPException + 全局异常处理器，返回体格式按 6.6；
   - 各模块 `api.py` 按 6.3 矩阵为每个接口添加权限依赖；`knowledge` 上传接口现有的 `user: User = Depends(get_current_user)` 需保留/合并为权限依赖（仍需拿到 current_user 时可同时注入）。
4. **路由覆盖检查**：提供自动化测试遍历 FastAPI 应用的路由，断言：
   - 白名单外的每个路由都要求登录（或由全局守卫覆盖）；
   - 除 `/api/v1/users/me` 外，每个非公开路由都带有权限码声明（若实现无法从路由依赖元数据读取，应提供可检查的权限注册清单/标记，测试强制校验）；
   - 新增路由未声明权限时测试失败。
5. **Swagger 文档**：权限依赖尽量不影响现有接口文档描述；可在接口 summary/description 中体现权限码（可选）。
6. **不修改现有业务接口的响应结构**（除鉴权失败的 401/403 新响应外）。

---

## 七、数据流与交互时序（关键场景）

### 7.1 登录与会话初始化

1. 用户打开 `/login` → 获取验证码 → 提交登录。
2. 后端校验成功返回 `{access_token}`；前端保存 token。
3. 前端调用 `GET /api/v1/users/me` 获取用户/角色/有效权限；初始化 `AuthContext`。
4. 跳转首页；菜单按权限渲染。

### 7.2 页面刷新

1. 本地有 token → `AuthProvider` 调用 `GET /users/me`（期间显示加载态）。
2. 成功 → 恢复用户与权限；失败 401 → 清 token 跳 `/login`；网络错误 → 提示重试。

### 7.3 越权访问

- 直接访问无权限的前端路由 → 403 页面（不请求业务数据）。
- 直接调用无权限的后端接口（curl/Postman/绕过前端）→ HTTP 403 + `{code: 403, ...}`。
- 未登录/过期调用任意受保护接口 → HTTP 401 + `{code: 401, ...}`。

### 7.4 权限变更

- 管理员修改某角色权限或某用户角色 → 该用户**下一次请求**即按新权限判定（后端每次实时查库，无缓存）。
- 前端权限集合是登录会话的快照：不随路由切换重新拉取；已打开页面的菜单/按钮在**刷新页面或重新登录**后更新为新权限；在更新前若触发无权限操作，由后端 403 兜底并提示"无权限"（设计决策，见 6.7.1）。

---

## 八、非功能需求与约束

1. **兼容性**：现有前端全部页面在 `admin` 账号下功能不变；`VITE_USE_MOCK=true` 的 Mock 模式仍可正常使用（Mock 用户拥有全部权限）。
2. **性能**：单次请求增加一次用户/角色/权限查询，在本地 SQLite / 小型部署下可接受；暂不引入缓存。
3. **安全**：权限判定必须在后端执行；前端隐藏/拦截只是体验优化。401/403 响应不泄露敏感信息。
4. **运行环境**：本地免 Docker（SQLite + fakeredis）；MinIO 不可用时启动降级逻辑保持不变。
5. **代码规范**：遵循项目现有分层（api → service → repository）、类型提示与 `ResponseSchema` 包装；前端遵循 TypeScript 严格模式与 ESLint。
6. **不破坏启动脚本**：`start.bat`、`bootstrap_db.py`、`init_data.py`、`wait_ready.py` 继续可用。

---

## 九、验收标准

### 9.1 后端

- [ ] 公开接口（6.4）无需 token 可正常访问；`/health` 返回 `{"status":"ok"}`。
- [ ] 除公开接口和 `/api/v1/users/me` 外的所有现有接口，**无 token 访问返回 HTTP 401** 且响应体为 `{code:401, message, data:null}`。
- [ ] 以 `*` 权限或 `is_superuser=True` 的 `admin` 账号访问全部接口成功。
- [ ] 以 `operator` 账号：
  - 访问其有权限的接口成功（如 `GET /agents`、`POST /agents`）；
  - 访问其无权限的接口返回 **HTTP 403** `{code:403, ...}`，包括：`DELETE /agents/{id}`、`GET /users/search`、`POST /roles`、`GET /permissions/search` 等；
  - 访问 `GET /users/me` 成功，返回 `is_superuser=false`、`roles` 含 `operator`、`permissions` 与其角色权限并集一致。
- [ ] 权限匹配覆盖：精确匹配、`模块:*` 通配、`*` 通配、超管放行、无权限拒绝、大小写敏感；多角色用户权限取并集。
- [ ] token 过期/非法/用户禁用 → 401；禁用用户即使 token 未过期也不可访问。
- [ ] 权限变更（给角色增删权限或给用户换角色）后下一次请求立即生效。
- [ ] 已有数据库升级验证：不删除 `chenguang.db`、重新执行 `bootstrap_db.py`（等价于 `start.bat` 启动）后，缺失的新权限被补齐，`admin` 角色拥有 `*`、`operator` 角色权限被同步为 6.8.2 定义清单，演示账号 `operator / 123456` 可用。
- [ ] 路由覆盖测试通过：无任何白名单外接口漏掉权限声明。
- [ ] 现有后端测试通过；新增权限相关单元测试/接口测试通过。

### 9.2 前端

- [ ] `npm run lint`、`npm run build` 通过。
- [ ] `admin` 登录：菜单、页面、按钮与改造前一致，全部可用。
- [ ] `operator` 登录：
  - 菜单不显示"系统管理"分组（或至少不显示用户/角色/权限管理），显示其有权限的业务菜单；
  - 进入 Agent/Prompt/知识库/工具等页面，创建/编辑/发布等有权限按钮可见；删除按钮不可见；无权限的测试/上传按钮按 6.7.4 隐藏；
  - 直接访问 `/system/users` 或 `/agents/create`（若等无权限）显示 403 页面；
  - 直接调用无权限接口收到 403 时页面给出"无权限"提示且不退登。
- [ ] token 过期或被清除后发起请求：自动跳转 `/login`，重新登录后可用。
- [ ] 刷新页面保持登录态与权限，不出现菜单闪现/误拦截。
- [ ] Mock 模式（`VITE_USE_MOCK=true`）可登录并按全部权限正常运行。

### 9.3 文档与流程

- [ ] `docs/prd/PROJECT_SPEC_V2.md` 经实现者自审 + 独立审查者检查 + 需求方评审通过。
- [ ] 评审通过后提交到本地 git，并推送至远程仓库（见 9.4 备注）。

### 9.4 备注：远程仓库

当前本地仓库的 `origin` 指向 Gitee（`https://gitee.com/leifengyang/chenguang-agent-platform.git`），并非 GitHub。推送前需与需求方确认目标远程（继续推送到 gitee 的 origin，或添加/切换到指定的 GitHub 仓库）。

---

## 十、遗留风险与待确认事项

| 事项 | 说明 | 处理 |
|---|---|---|
| 远程仓库地址 | 需求描述为"推送到 github"，但当前 origin 为 Gitee | 推送环节前向需求方确认（评审时一并确认即可） |
| 旧权限数据 | 现有 `chenguang.db` 可能含旧权限编码（如 `agent:*`） | `init_data.py` 幂等补齐新权限；不强制清理旧数据 |
| 前端无后端模块 | 对话日志、数据统计、系统 API密钥/审计/告警/系统配置无真实后端 | 本轮不设权限，仅登录可见；后续实现后端时再补权限码 |
| 智能助手 | 尚未有需求细节 | 见第十一章，下一轮再需求对齐 |

### 10.1 自审 / 独立审查问题处理记录（均为本轮设计决策）

| # | 审查提出的问题 | 定稿结论 | 文档位置 |
|---|---|---|---|
| 1 | 已有数据库如何获得新权限清单与 `operator` 角色同步？是否改启动链路？ | `init_data.py` 的 RBAC 同步不再因 `users` 非空跳过；`bootstrap_db.py` 正常升级路径也执行 `init_data.py`，使 `start.bat` 启动即自动同步。内置 `admin`/`operator` 角色由种子管理（每次同步覆盖绑定），自定义角色不受影响 | 6.8.4 |
| 2 | 路由切换是否重新拉取 `/users/me`？ | 不重新拉取。只在登录成功、应用初始化/刷新、重新登录时获取权限快照；权限变更后刷新/重新登录体现，期间由后端 403 兜底 | 6.7.1、7.4 |
| 3 | 仅有 `provider:list` 的用户点击"模型管理"菜单会进 `/models` 导致 403？ | 菜单按"`model:list` 或 `provider:list`"显示；点击去向动态决定：有 `model:list` 去 `/models`，仅有 `provider:list` 去 `/models/providers` | 6.7.3 |
| 4 | 分配角色/权限页面依赖 `role:list`、`permission:list` 下拉数据 | 保持严格"一接口一权限码"，不放宽接口；在权限分配说明中明确配套要求：`user:assign` 配套 `role:list`，`role:assign` 配套 `permission:list` | 6.3.3 说明 |

> 以上决策如需求方有不同意见，评审时提出即可调整；其余实现细节由实现者在编写实施计划时确定。

---

## 十一、后续规划：智能助手（本轮不实现）

> 本章节仅为路线图说明，**不构成本轮开发范围**，详细需求将在后续单独进行需求对齐并更新本 PRD。

- **定位**：在平台内提供一个面向最终用户的智能助手入口（对话式交互），与现有"Agent 管理"（面向管理者的 Agent 配置与运维）相区分。
- **当前状态**：项目内尚无智能助手相关页面、接口或数据模型；前端 `系统审计` Mock 数据中出现过"新建智能助手"字样，但不构成需求。
- **候选方向（待确认，不作为承诺）**：基于平台已配置的模型/Prompt/知识库/工具提供对话能力；对话历史记录与链路展示复用现有"对话日志"概念；是否需要多会话、流式输出、文件上传、助手配置管理、与 RBAC 权限联动（如 `assistant:*` 权限码）等均待后续对齐。
- **后续需要明确的问题**：目标用户（管理员/普通用户/外部客户）、入口位置（主导航独立菜单/悬浮入口）、与现有 Agent 的关系、权限要求、数据存储与流式协议等。
- **本轮唯一要求**：在 PRD 中保留该规划，不实现代码、不设计接口细节。

---

## 十二、附录：与 V1 文档的主要差异

| 项目 | V1 `docs/PROJECT_SPEC.md` | V2 本文档 |
|---|---|---|
| 数据库/缓存 | MySQL + Redis | SQLite + fakeredis（本地免 Docker）；可选真实服务 |
| 业务模块状态 | 待实现 | 已实现 CRUD（Agent/模型/供应商/Prompt/知识库/工具） |
| RBAC 现状 | 认证与基础 CRUD 已实现 | 认证已可用，授权空白——本次重点 |
| 新增内容 | — | 权限编码体系、接口权限矩阵、默认拒绝、401/403 规范、前端权限上下文/菜单/路由/按钮控制、种子数据清单、验收标准、智能助手规划 |
| 文档位置 | `docs/PROJECT_SPEC.md` | `docs/prd/PROJECT_SPEC_V2.md` |

---

## 十三、变更记录

| 日期 | 版本 | 说明 |
|---|---|---|
| 2026-12-17 | V2.0 | 初稿：RBAC 授权增强需求对齐（方案 A：端点显式声明 + 全局默认需登录；范围：接口级 + 前端菜单/按钮/路由级）；智能助手列入后续规划 |
