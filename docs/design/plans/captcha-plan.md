# 验证码模块实施计划（Captcha Plan）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 本仓库本轮**只产出设计文档，不编写代码**。

**Goal:** 明确验证码模块在本轮 RBAC 授权增强中的边界：保持现有图形验证码生成/校验逻辑与接口契约不变，确保 `/api/v1/captcha` 两个接口位于公开白名单、不挂权限依赖、业务错误码（10001/10002）保持 HTTP 200 不变，并作为登录流程的前置校验继续稳定工作。

**Architecture:** `captcha` 模块由 `src/modules/captcha/api.py`（路由）与 `service.py`（生成/校验）组成，依赖 `src/infra/redis_cache.py`（fakeredis，接口与 Redis 一致）；验证码为 4 位大写字母+数字（`0/1/5` 替换为 `O/I/S`），以 `captcha:{uuid}` 为键存储 5 分钟，校验成功后删除（一次性），大小写不敏感。无数据库表、无前端独立页面（由登录页 `Login.tsx` 与原型 `docs/ui/v0_login.html` 调用）。本轮不修改该模块业务逻辑，仅为其公开访问属性与回归测试提供约定。

**Tech Stack:** FastAPI、fakeredis（`redis.asyncio` 兼容接口）、`captcha.image.ImageCaptcha`、Pydantic v2、pytest + pytest-asyncio。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（V2.0，2026-12-17）第 6.1.1、6.4、6.6 节

**Related Plans:** `auth-plan.md`、`rbac-plan.md`、`architecture-plan.md`、`frontend-permission-plan.md`、`testing-plan.md`、`ui-design-plan.md`。

## Global Constraints

- 接口路径与方法保持不变：`GET /api/v1/captcha`（获取 `{key, image}`，image 为 `data:image/png;base64,...`）、`POST /api/v1/captcha`（提交 `{key, code}`，返回 `true`）。
- 两个接口均在公开白名单中，无需登录、不挂 `require_permission`；即使携带过期/非法 Authorization 头访问也不被全局守卫拦截（白名单先于 token 解析）。
- 验证码规则保持现状：4 位字符、5 分钟过期（fakeredis TTL 300s）、一次性（校验成功删除）、校验大小写不敏感、同码替换规则 `0→O`、`1→I`、`5→S`。
- 业务错误保持 HTTP 200 + 业务码：`10001` 验证码不存在或已过期；`10002` 验证码错误；`message` 保持现有文案（“验证码不存在或已过期”“验证码错误”）。
- 不将验证码持久化到数据库，不新增 `captcha` 表/迁移；不引入新的验证码类型（短信/滑块等）。
- 前端登录页原型 `docs/ui/v0_login.html` 中验证码支持点击刷新，真实页面 `app/src/pages/Login.tsx` 保持现有验证码调用方式（经 `services/api/auth.ts` 的 raw 请求，不走 `apiClient` 的 401 跳转）。

## Review Focus

1. 验证码一次性：先通过 `POST /captcha` 校验成功后，同一 `key` 再次提交必须返回 `10001`；登录流程同样会消耗验证码（用例 AU-04、AU-02）。
2. 白名单优先级：`GET/POST /api/v1/captcha` 不带 token 可访问，带过期/非法 token 也不返回 401（用例 AG-05、AG-11）。
3. 验证码错误与登录业务码区分：`POST /captcha` 错误码返回 10002 且仍为 HTTP 200；登录接口的验证码错误同样走业务码而非 401（用例 AU-03、AU-05）。
4. 大小写不敏感与字符替换：验证码含 `O/I/S` 时大小写不同仍校验通过；易混淆字符替换规则保持（用例 AU-01、AU-02）。
5. 验证码 TTL 与 fakeredis 降级：本地免 Docker 下 fakeredis 行为与 Redis 一致，生成的 key 在 300 秒内有效；过期后返回 10001（用例 AU-01、AU-04）。

---

## 一、现状与范围

### 1.1 现状

| 文件 | 现状 |
|---|---|
| `src/modules/captcha/api.py` | `router = APIRouter(prefix="/captcha", tags=["验证码"])`；`GET ""`、`POST ""` 两个接口，无登录/权限依赖 |
| `src/modules/captcha/service.py` | `CaptchaService(redis)`：`random_code()` 4 位码并替换易混淆字符；`create_captcha()` 写入 `captcha:{uuid}`（`ex=300`）并返回 `CaptchaRead(key, image)`；`verify_captcha()` 不存在/过期抛 `BizException(10001)`、不匹配抛 `BizException(10002)`、成功后 `delete(key)` |
| `src/modules/captcha/schema.py` | `CaptchaRead(key, image)`、`CaptchaVerifyRequest(key, code)` |
| `src/infra/redis_cache.py` | fakeredis（本地免 Docker）提供 `get_redis_client` 依赖 |
| 前端 | `app/src/services/api/auth.ts` 的 `getCaptcha()` 调用 `GET /captcha`；`Login.tsx` 使用；Mock 模式返回固定 key 不校验验证码 |

### 1.2 本轮范围

- 确认两个验证码接口在公开白名单内且不挂权限依赖（与 `rbac-plan.md` 白名单一致）。
- 补充/确认验证码回归测试（AU-01~AU-04）。
- 登录页原型 `v0_login.html` 中包含验证码展示与刷新交互设计（由 `ui-design-plan.md` Task 1 交付）。
- 不改任何验证码生成/校验业务逻辑、不新增接口或字段。

### 1.3 不在本轮范围

短信验证码、邮箱验证码、滑块/行为验证、验证码频率限制/防刷策略、验证码图片样式改造、前端验证码组件重写。

---

## 二、设计

### 2.1 接口契约

| 方法 | 路径 | 鉴权 | 请求 | 成功响应 `data` | 业务错误（HTTP 200 + 业务码） |
|---|---|---|---|---|---|
| GET | `/api/v1/captcha` | 公开（白名单） | 无 | `{key: string, image: string}`（image 为 data URI PNG） | — |
| POST | `/api/v1/captcha` | 公开（白名单） | `{key: string, code: string}` | `true` | `10001` 验证码不存在或已过期；`10002` 验证码错误 |

- 响应统一 `ResponseSchema` 包装：HTTP 200 + `{code: 200, message, data}`。
- `key` 为验证码唯一 ID（uuid 字符串），与对外 `key` 对应的 Redis 存储键（`captcha:{key}`）拼装规则由服务内部维护，对外保持现有 `CaptchaRead.key` 语义不变。

### 2.2 数据模型

- **无数据库表**：验证码数据仅存于 Redis/fakeredis，键 `captcha:{uuid}`，值 4 位验证码，TTL 300 秒；校验成功即删除。见 `database-design-plan.md` 1.2 模块—表映射（`captcha` 无表）。
- 概念关系：`Login` 流程依赖验证码（一次性凭证），不落库、不关联用户表。

### 2.3 前端与原型

- 登录页原型 `docs/ui/v0_login.html`：验证码输入框 + 图片（点击刷新，纯前端模拟刷新效果）、错误提示区；设计说明见 `ui-design-plan.md` 2.2.1。
- 正式前端：`services/api/auth.ts::getCaptcha()` 调用 `GET /captcha`；登录页错误提示按 `message` 展示；`POST /captcha` 校验接口不直接被登录页调用（登录接口内部调用 `CaptchaService.verify_captcha`），保持现状。
- Mock 模式：`mockAuthService.getCaptcha()` 返回固定 `mock-captcha-key` 与空图片，登录不校验验证码，保持现状。

### 2.4 与全局鉴权的关系

- 白名单按“方法 + 精确路径”匹配 `GET /api/v1/captcha` 与 `POST /api/v1/captcha`，在 token 解析之前放行（`rbac-plan.md` 4.2）。
- 不挂 `require_permission`；路由覆盖测试将这两个路径列为公开白名单（`testing-plan.md` RC-04、AG-05、AG-11）。

---

## 三、任务分解

### Task 1: 白名单与权限边界确认

**Files:**
- Reference: `src/modules/captcha/api.py`（不修改业务逻辑）、`src/core/auth.py`（白名单，随 `rbac-plan.md` Task 2 实现）
- Test: `test/test_auth_guard.py`（验证码相关用例）

**Interfaces:**
- Consumes: `src/core/auth.py::is_public_path(method: str, path: str) -> bool`。
- Produces: `GET /api/v1/captcha`、`POST /api/v1/captcha` 在公开白名单中；captcha 路由无 `require_permission` 依赖；路由覆盖测试将其归入白名单集合。

- [ ] **Step 1: 确认白名单条目**
  在 `is_public_path` 的精确方法+路径表中包含 `("GET", "/api/v1/captcha")`、`("POST", "/api/v1/captcha")`；不得使用前缀模糊放行其他 `/api/v1/*` 路径。
- [ ] **Step 2: 确认无权限依赖**
  检查 `src/modules/captcha/api.py` 路由装饰器未挂载 `require_permission`；不修改 `CaptchaService` 任何逻辑。
- [ ] **Step 3: 编写并运行用例**
  运行 `pytest test/test_auth_guard.py -v` 中 AU-01~AU-04、AG-05、AG-11 全部通过。

| 用例 ID | 场景 | 预期 |
|---|---|---|
| AU-01 | `GET /api/v1/captcha` 匿名访问 | HTTP 200，`data.key` 非空、`data.image` 以 `data:image/png;base64,` 开头；fakeredis 存在 `captcha:{key}` 且 TTL ≤300s |
| AU-02 | `POST /api/v1/captcha` 提交正确 key + code（大小写不同） | HTTP 200，`data=true`；验证码键已删除 |
| AU-03 | `POST /api/v1/captcha` 提交错误 code | HTTP 200，`code=10002`，`message="验证码错误"` |
| AU-04 | 同一 key 第二次提交（曾校验成功或已过期） | HTTP 200，`code=10001`，`message="验证码不存在或已过期"` |
| AG-05 | 匿名访问白名单（含含验证码两个接口） | 不被全局守卫拦截 |
| AG-11 | 携带过期/非法 Authorization 头访问 `GET/POST /api/v1/captcha` | 不被全局守卫拦截，按验证码业务逻辑返回 |

### Task 2: 登录页原型与前端调用确认

**Files:**
- Reference: `app/src/pages/Login.tsx`、`app/src/services/api/auth.ts`、`app/src/services/mock/auth.ts`（不改调用协议，仅由 `auth-plan.md` Task 2 接入权限初始化）
- Create/Modify（设计交付，实施阶段执行）: `docs/ui/v0_login.html`（由 `ui-design-plan.md` Task 1 创建）
- Test: `npm run lint`、`npm run build` + 手工用例 FE-19

**Interfaces:**
- Consumes: `authService.getCaptcha()`、`GET /api/v1/captcha`、登录页错误展示约定。
- Produces: 登录页验证码展示、点击刷新与错误提示设计；前端调用方式不变。

- [ ] **Step 1: 确认前端调用路径**
  `Login.tsx` 使用 `authService.getCaptcha()`；验证码错误/过期时展示 `message` 并可刷新验证码；登录请求经 `rawPost` 不走 `apiClient` 401 跳转。
- [ ] **Step 2: 原型确认**
  `docs/ui/v0_login.html` 呈现验证码输入与图片刷新交互（纯静态 JS 模拟，无外部依赖），符合 `ui-design-plan.md` 2.2.1。
- [ ] **Step 3: 验证**
  `cd app && npm run lint`、`npm run build` 通过；手工 FE-19 通过（验证码刷新、错误提示、登录成功初始化权限）。

---

## 四、验收标准

- [ ] `GET/POST /api/v1/captcha` 匿名可访问且携带无效 token 不被拦截；不挂权限依赖。
- [ ] 验证码 4 位、5 分钟有效、一次性、大小写不敏感、易混淆字符替换规则不变。
- [ ] 验证码业务错误保持 HTTP 200 + 10001/10002 与原文案。
- [ ] 无新增数据库表/迁移；fakeredis 存储方式不变。
- [ ] 用例 AU-01~AU-04、AG-05、AG-11 与前端 FE-19 通过。

---

## 五、风险与依赖

| 风险/依赖 | 说明 | 应对 |
|---|---|---|
| 依赖全局白名单实现 | 白名单由 `rbac-plan.md` Task 2 在 `core/auth.py` 实现 | 本计划 Task 1 与 rbac-plan 同步实施；路由覆盖与 AG 用例双向校验 |
| 验证码测试读取图片文本困难 | `ImageCaptcha` 随机生成，测试用例断言正确校验需已知验证码 | 测试通过直接向 fakeredis 写入受控验证码或可控随机源，不改生产逻辑（见 `auth-plan.md` 风险表） |
| 重复提交与登录消费 | 登录内部调用 `verify_captcha` 会删除验证码 | 保持一次性语义；登录成功后前端应重新获取验证码用于下次登录 |
| fakeredis 与真实 Redis 差异 | 本地使用 fakeredis，TTL 语义与 Redis 一致 | 测试断言 TTL ≤300s；如需切换真实 Redis 仅替换依赖实现，不改模块代码 |
