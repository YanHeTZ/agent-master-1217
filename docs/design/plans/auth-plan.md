# 认证模块实施计划（Auth Plan）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 本仓库本轮**只产出设计文档，不编写代码**。

**Goal:** 保留现有“验证码 → 用户名/密码 → JWT（30 分钟）”登录流程与登录业务错误码，同时把受保护接口的认证失败规范化为统一 HTTP 401 响应，为前端 401 自动跳转登录提供稳定契约；认证接口（验证码、登录）作为公开白名单路由保持匿名可访问。

**Architecture:** `captcha` 模块负责生成/校验 4 位图形验证码（fakeredis，5 分钟有效、一次性）；`auth` 模块校验验证码 → 查询用户 → 校验启用状态与 bcrypt 密码 → 更新 `last_login` → 签发 HS256 JWT（payload `sub`/`username`/`email`/`iat`/`exp`，**不含权限**）；全局登录守卫（`core/auth.py`）负责后续请求的 token 校验与 401 输出。本模块不引入 refresh token、OAuth2 授权码、SSO、多端互踢。

**Tech Stack:** FastAPI、SQLAlchemy 2.0 async、Pydantic v2、fakeredis（`redis.asyncio` 兼容接口）、bcrypt（`src/utils/password_utils.py`）、PyJWT HS256（`src/utils/jwt_utils.py`）、`captcha.image.ImageCaptcha`。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（V2.0，2026-12-17）第 6.1、6.4、6.6、7.1、7.2 节

**Related Plans:** `rbac-plan.md`、`user-plan.md`、`frontend-permission-plan.md`、`seed-data-plan.md`、`ui-design-plan.md`、`database-design-plan.md`。

## Global Constraints

- 保留现有登录流程与接口路径：`GET /api/v1/captcha`、`POST /api/v1/captcha`、`POST /api/v1/auth/login`；三者必须在公开白名单中，无需 token 可访问。
- 验证码：4 位字符（大写字母+数字，`0/1/5` 分别替换为 `O/I/S`），`captcha:{uuid}` 键存于 Redis/fakeredis，5 分钟过期，校验成功后删除（一次性）；校验大小写不敏感（现有行为）。
- 登录业务错误保持 **HTTP 200 + 业务码**，不改 401：`10001` 验证码不存在或已过期、`10002` 验证码错误或用户不存在（沿用现有 `AuthService` 实际码值）、`10003` 密码错误、`10004` 用户已被禁用（登录侧现文案，区别于守卫侧“账号已被禁用”）；`message` 保持现文案，前端登录页按 `message` 提示。
- JWT 保持 HS256、`exp` 30 分钟、`iat`、payload 含 `sub`（字符串化用户 id）、`username`、`email`；**不把权限写入 token**；不提供刷新 token；token 过期后前端跳转登录页重新登录。
- 受保护接口认证失败统一 **HTTP 401** + `{"code":401,"message":"<原因>","data":null}`，原因文案贴近现有：“未登录或 token 已过期”“用户不存在”“账号已被禁用”。
- 登录成功返回 `{access_token, token_type: "bearer"}` 结构不变；更新 `last_login` 行为不变。
- 本轮不修改 `users` 表结构、不新增迁移；不实现修改密码/找回密码/用户自助注册。

## Review Focus

1. 验证码一次性校验：同一验证码第二次提交必须返回 10001（不存在/过期），而不是 10002（用例 AU-04）。
2. 登录接口本身不要求 token，且携带过期的旧 Authorization 头调用登录/验证码接口也不应被全局守卫拦截（白名单先于 token 解析；用例 AG-11）。
3. 登录业务错误不得被统一改成 HTTP 401，否则前端登录页的 `apiClient`/`rawPost` 会误触发跳转逻辑（用例 AU-05~AU-07）。
4. 被禁用用户（`is_active=False`）即使密码正确也必须登录失败（业务码 10004）；已登录但随后被禁用者，持未过期 token 的下一次请求返回 401“账号已被禁用”（用例 AU-09、AU-10）。
5. 登录请求返回的 token 中不得包含 `permissions`/`roles` 等权限信息，避免权限快照陈旧（用例 AU-08、AU-13）。

---

## 一、现状与范围

### 1.1 现状

| 项 | 位置 | 现状 |
|---|---|---|
| 验证码生成/校验 | `src/modules/captcha/api.py`、`service.py` | `GET /captcha` 返回 `{key, image}`（data URI PNG）；`POST /captcha` 校验；`BizException` HTTP 200 |
| 登录 | `src/modules/auth/api.py`、`service.py` | 校验验证码 → `UserRepository.get_by_username` → `is_active`（10004）→ `verify_password`（10003）→ 更新 `last_login` → `encode_jwt({"sub": str(id), "username", "email"})` |
| JWT | `src/utils/jwt_utils.py` | HS256、30 分钟、`encode_jwt`/`verify_jwt`；`oauth2_scheme` 默认 `auto_error=True` |
| 受保护接口用户解析 | `src/core/deps.py::get_current_user` | 解析 Bearer → `verify_jwt` → `db.get(User, id)` → 检查存在与 `is_active`；失败抛 `BizException(code=401)` → 经处理器返回 **HTTP 200** |
| 前端登录 | `app/src/pages/Login.tsx`、`services/api/auth.ts`、`services/mock/auth.ts` | 登录成功后仅保存 token；未拉取 `/users/me`；无 AuthProvider |

### 1.2 本轮改动范围

- 后端：不改变认证/验证码业务逻辑；新增认证失败统一异常与 HTTP 401 输出（由 `rbac-plan.md` 的全局守卫与异常体系承载）；确认三个认证接口在白名单中且不挂权限依赖。
- 前端：登录成功后接入 `AuthProvider` 拉取当前用户与权限（`frontend-permission-plan.md`）；`apiClient` 401 清态跳登录；登录页接入登录后初始化流程与新原型 `v0_login.html`。
- 测试：覆盖验证码、登录业务码、JWT 内容、受保护接口 401 规范。

### 1.3 不在本轮范围

修改密码、找回密码、用户自助注册、账号锁定/限流（现有行为不变）、刷新 token、记住我、多端互踢、OAuth2/SSO/第三方登录、审计/登录日志。

---

## 二、设计

### 2.1 登录时序（保持现有流程）

```
浏览器                             后端                              存储
  │ GET /api/v1/captcha            │ 生成 4 位码 + key(uuid)         │ fakeredis set captcha:{uuid} ex=300
  │◀─ {key, image(data uri)} ──────│                                 │
  │ POST /api/v1/auth/login        │ 1) 按 key 取验证码并比对(忽略大小写)，成功后删除
  │ {username,password,            │ 2) 按 username 查 User
  │  captcha_key, captcha_code}    │ 3) is_active 校验 / bcrypt 校验
  │                               │ 4) 更新 last_login
  │                               │ 5) 签发 JWT（sub/username/email/iat/exp）
  │◀─ {access_token, token_type} ──│                                 │
  │ GET /api/v1/users/me           │ 全局守卫校验 Bearer → 401 或放行 │ 查 users + roles + permissions
  │◀─ CurrentUser(含权限集合) ─────│                                 │
```

### 2.2 接口契约

| 接口 | 方法 | 鉴权 | 请求 | 成功响应 `data` | 业务错误（HTTP 200 + 业务码） |
|---|---|---|---|---|---|
| `/api/v1/captcha` | GET | 公开 | — | `{key: string, image: string}` | — |
| `/api/v1/captcha` | POST | 公开 | `{key, code}` | `true` | `10001` 验证码不存在或已过期；`10002` 验证码错误 |
| `/api/v1/auth/login` | POST | 公开 | `{username, password, captcha_key, captcha_code}` | `{access_token, token_type: "bearer"}` | `10001` 验证码不存在或已过期；`10002` 验证码错误/用户不存在；`10003` 密码错误；`10004` 用户已被禁用（现文案） |
| `/api/v1/users/me` | GET | 仅登录 | — | `CurrentUserRead`（见 `user-plan.md`） | 认证失败 401 |

响应包装保持 `ResponseSchema`：HTTP 200 `{code: 200, message, data}`。

### 2.3 认证失败统一 401

| 触发条件 | HTTP | 响应体 |
|---|---|---|
| 未携带 `Authorization` 头 / 非 `Bearer` 格式 | 401 | `{"code":401,"message":"未登录或 token 已过期","data":null}` |
| token 非法、签名错误、格式错误、已过期 | 401 | 同上（或按原因更具体，`code` 必须 401） |
| token 中 `sub` 对应用户不存在 | 401 | `{"code":401,"message":"用户不存在","data":null}` |
| 用户 `is_active == False` | 401 | `{"code":401,"message":"账号已被禁用","data":null}` |
| 已登录但无接口权限 | 403 | 见 `rbac-plan.md`（不由本模块产生） |

- 401 不使用 FastAPI 默认 `{"detail": ...}` 格式；实现由 `core/auth.py` 的全局守卫 + `core/exceptions.py::UnauthorizedException` 负责（见 `rbac-plan.md` Task 2）。
- 登录接口自身的账号禁用等错误仍为 HTTP 200 + 10004（不在此表范围）。

### 2.4 JWT 与数据模型

- JWT payload：`sub`（`str(user.id)`）、`username`、`email`、`iat`、`exp`（+30 分钟，UTC）；严禁放入 `permissions`、`roles`、`is_superuser`。
- 物理表：`users`（`id, username, email, hashed_password, is_active, is_superuser, last_login, created_at, updated_at`）；验证码不落库。
- 概念关系：`User 1 — * Role — * Permission`（用户每次请求从数据库实时加载角色权限，见 `database-design-plan.md` 4.1）。
- 认证访问数据库的规则：`get_current_user` 每次请求查 `/users/me` 与业务接口时实时读取用户与角色权限；权限变更下一次请求生效。

### 2.5 前端与原型

- 登录页原型：`docs/ui/v0_login.html`（见 `ui-design-plan.md` 2.2.1）：用户名/密码/验证码输入、验证码点击刷新、表单校验、业务错误展示、提交 loading；登录成功进入首页或来源页。
- 前端登录流程改造（详见 `frontend-permission-plan.md`）：`authService.login()` 保存 token 后调用 `authService.getCurrentUser()` 并初始化 `AuthContext`；初始化失败（401）清 token 留在登录页。
- Mock 模式：`mockAuthService.login` 仍接受任意非空用户名/密码并生成 mock token；`getCurrentUser` 返回超管用户（`is_superuser: true`、`permissions: ["*"]`）。
- `apiClient` 收到 HTTP 401 或响应体 `code===401`：清 token 与本地用户状态 → 跳转 `/login`；登录页调用 `rawPost/rawGet` 不经 `apiClient`，登录业务错误仅提示 message。

---

## 三、任务分解

### Task 1: 后端认证失败规范化与白名单确认

**Files:**
- Modify: `src/core/auth.py`（全局守卫部分，与 `rbac-plan.md` Task 2 同一实现）、`src/core/exceptions.py`、`src/core/deps.py`
- Reference: `src/modules/auth/api.py`、`src/modules/captcha/api.py`、`src/utils/jwt_utils.py`
- Test: `test/test_auth_guard.py`（认证相关用例）

**Interfaces:**
- Consumes: `src/utils/jwt_utils.py::verify_jwt`、`src/modules/user/model.py::User`、`src/infra/database.py::get_db`。
- Produces:
  - `src/core/auth.py::authenticate_request(request, credentials, db) -> User | None`（白名单含 `GET/POST /api/v1/captcha`、`POST /api/v1/auth/login`、`GET /health`、文档路径）
  - `src/core/exceptions.py::UnauthorizedException(message: str)` → HTTP 401 `{code:401, message, data:null}`
  - `src/core/deps.py::get_current_user(request) -> User`（委托 `core/auth.py`）

- [ ] **Step 1: 确认认证/验证码路由在公开白名单内且无权限依赖**
  `/captcha`（GET/POST）、`/auth/login`（POST）不挂 `require_permission`，且白名单按“方法+精确路径”匹配；校验带过期/非法 Authorization 头访问这三个接口时白名单先放行。
- [ ] **Step 2: 接入统一 401**
  全局守卫失败抛 `UnauthorizedException`（未登录/过期、用户不存在、账号禁用三类消息），由异常处理器返回 HTTP 401；确认 `get_current_user` 旧导入路径仍可用。
- [ ] **Step 3: 保持登录业务错误不变**
  确认 `AuthService.login` 的 `BizException` 业务码（10001~10004）仍返回 HTTP 200；不改 `LoginRequest`/`TokenResponse`/`CaptchaRead` Schema。
- [ ] **Step 4: 编写并运行认证测试**
  运行 `pytest test/test_auth_guard.py -v`（或独立 `test/test_auth.py`），用例 AU-01~AU-13 全部通过（见下表）。

| 用例 ID | 场景 | 预期 |
|---|---|---|
| AU-01 | `GET /api/v1/captcha` 匿名 | HTTP 200，`data.key`/`data.image` 非空；fakeredis 中存在 `captcha:{key}` 且 TTL ≤300s |
| AU-02 | `POST /api/v1/captcha` 提交正确 key+code（大小写不同） | HTTP 200，`data=true`；验证码已删除 |
| AU-03 | `POST /api/v1/captcha` 提交错误 code | HTTP 200，`code=10002`，`message="验证码错误"` |
| AU-04 | 同一验证码第二次提交 | HTTP 200，`code=10001`（不存在或已过期） |
| AU-05 | 登录提交不存在的验证码 key | HTTP 200，`code=10001` |
| AU-06 | 登录用户名不存在（验证码正确） | HTTP 200，`code=10002`，`message="用户不存在"`（沿用现有码） |
| AU-07 | 登录密码错误 | HTTP 200，`code=10003`，`message="密码错误"` |
| AU-08 | 登录成功（正确验证码+密码+启用账号） | HTTP 200，`data.access_token` 非空、`token_type="bearer"`；`users.last_login` 被更新；JWT 解码无 `permissions`/`roles` 字段，`sub` 为字符串且 `1795 <= exp-iat <= 1800` 秒 |
| AU-09 | 核对现有行为：禁用用户登录（密码正确） | HTTP 200，`code=10004`（HTTP 200 而非 401） |
| AU-10 | 禁用用户持先前签发的未过期 token 访问 `GET /api/v1/users/me` | HTTP 401，`code=401`，`message="账号已被禁用"` |
| AU-11 | 过期 token 访问受保护接口 | HTTP 401，`code=401`，`message` 含“未登录或 token 已过期” |
| AU-12 | 携带非法/缺失 Authorization 访问受保护接口 | HTTP 401，响应体为 `{code,message,data}` 结构（无 `detail` 字段） |
| AU-13 | 解码登录返回的 JWT（admin 或 operator 账号） | payload 仅含 `sub`/`username`/`email`/`iat`/`exp`，不含 `permissions`/`roles`/`is_superuser`；`1795 <= exp-iat <= 1800` 秒 |

> 注：AU-08 中若干断言分别对应验证码校验（先获取并提交正确验证码）与 JWT payload 校验；实现测试时按现有 `CaptchaService` 行为准备验证码（可通过直接读取/写入 fakeredis 或在测试中走 `GET captcha` + 解码验证码的辅助方式，具体由实现者确定，但不得修改生产逻辑）。

### Task 2: 前端登录流程接入权限初始化

**Files:**
- Modify: `app/src/pages/Login.tsx`、`app/src/services/api/auth.ts`、`app/src/services/mock/auth.ts`、`app/src/services/auth.ts`、`app/src/contexts/AuthContext.tsx`（与 `frontend-permission-plan.md` Task 1 共用）
- Reference: `docs/ui/v0_login.html`
- Test: 无前端测试运行器 → `npm run lint`、`npm run build` + 手工验收

**Interfaces:**
- Consumes: `POST /api/v1/auth/login`、`GET /api/v1/captcha`、`GET /api/v1/users/me`。
- Produces: `authService.login(data) -> Promise<TokenResponse>`（登录成功仅保存 token，不发 `/users/me`）；`authService.getCurrentUser() -> Promise<CurrentUser>`；`AuthContext.login()` 或登录页在登录成功后调用 `refresh()` 初始化用户与权限。

- [ ] **Step 1: 明确登录成功后的初始化顺序**
  登录表单 → `authService.login`（保存 token）→ `AuthProvider.refresh()`（`GET /users/me`）→ 成功跳转来源页/首页；`/users/me` 失败（401）则清除 token、停留登录页并提示；网络错误提示重试，不置为“已登录无权限”。
- [ ] **Step 2: 登录页错误处理**
  验证码错误/过期提供“刷新验证码”操作并自动刷新验证码图片；登录业务码 10001~10004 展示 `message`；提交中禁用按钮；不触发 `apiClient` 的 401 跳转。
- [ ] **Step 3: Mock 模式**
  `mockAuthService.getCurrentUser` 返回 `{id:1, username:<登录名>, email, is_active:true, is_superuser:true, roles:[{id:1, code:"admin", name:"管理员"}], permissions:["*"]}`；Mock 登录保持任意非空账号密码可用。
- [ ] **Step 4: 验证**
  运行 `cd app && npm run build`、`npm run lint`；手工验证登录成功跳转、错误提示、刷新页面恢复登录态、token 失效跳 `/login`。

### Task 3: 认证契约测试与回归

**Files:**
- Test: `test/test_auth_guard.py`、`test/test_jwt.py`（沿用现有）
- Reference: `testing-plan.md` 认证用例

**Interfaces:**
- Consumes: Task 1、Task 2 结果。
- Produces: 认证相关回归通过记录。

- [ ] **Step 1: 回归现有 JWT/密码测试**
  运行 `pytest test/test_jwt.py test/test_password.py -v` 保持通过。
- [ ] **Step 2: 运行认证测试集**
  运行 `pytest test/test_auth_guard.py -v` 全部通过；核对 401 响应体格式、业务码不变、JWT 无权限字段。

---

## 四、验收标准（PRD 6.1、9.1 对应）

- [ ] `GET /api/v1/captcha` 匿名可用，验证码 4 位、5 分钟有效、一次性、大小写不敏感（现有行为）。
- [ ] `POST /api/v1/auth/login` 匿名可用；验证码/用户不存在/密码错误/账号禁用分别返回 HTTP 200 + 原业务码，前端登录页按 `message` 提示。
- [ ] 登录成功更新 `last_login` 并返回 `{access_token, token_type:"bearer"}`；JWT 30 分钟有效、无权限字段、无刷新机制。
- [ ] 受保护接口：缺失/非法/过期 token、用户不存在、账号禁用 → HTTP 401 + `{code:401,message,data:null}`。
- [ ] 三个认证接口在公开白名单中，带无效 token 也可访问；不挂权限依赖。
- [ ] 前端登录成功拉取 `/users/me` 初始化权限；401 清态跳登录；Mock 模式登录正常。

---

## 五、风险与依赖

| 风险/依赖 | 说明 | 应对 |
|---|---|---|
| 依赖 `rbac-plan.md` Task 2 | 统一 401 由全局守卫与异常体系提供 | 两计划同一实现文件 `core/auth.py`，实施时按 rbac-plan 先完成守卫 |
| 验证码测试可重复性 | `ImageCaptcha` 随机文本难以在测试中读取 | 测试通过 fakeredis 写入已知验证码或注入受控随机；不改生产逻辑 |
| 现有 `10002` 同时用于验证码错误与用户不存在 | 与 PRD 列举的 10001~10004 顺序描述略有差异 | 保持现有实际业务码不变（PRD 6.1.2 要求“保持不变”），在测试中固化 |
| 前端登录页 `rawPost` 与 `apiClient` 分流 | 登录接口走独立请求，不走 401 跳转逻辑 | `services/api/auth.ts` 保持 raw 请求；`apiClient` 仅用于已认证接口 |
| Token 过期后的并发请求 | 多个请求同时 401 可能重复跳转/清态 | `apiClient` 清态幂等，跳转 `/login` 由路由处理；`AuthProvider` 同步置未登录 |
