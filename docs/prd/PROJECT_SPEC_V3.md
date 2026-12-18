# 辰光Agent平台 — 全量需求与设计说明书（PRD V3）

| 项目 | 内容 |
|------|------|
| 文档版本 | V3.0（全量整合版） |
| 状态 | 待审核（整合稿） |
| 创建日期 | 2026-12-18 |
| 适用范围 | 辰光Agent平台（后端 `src/` + 前端 `app/`） |
| 前置文档 | `docs/PROJECT_SPEC.md`（V1 项目说明书）、`docs/prd/PROJECT_SPEC_V2.md`（V2 增量 PRD：RBAC 授权增强 + 智能助手规划） |
| 文档定位 | **全量 PRD**：合并 V1 的既有项目说明与 V2 的增量需求，作为后续实施计划、编码、测试与验收的统一依据；如与 V1、V2 冲突，以本文档为准 |

> **文档说明**：本文档为自包含的全量版本，读者无需再翻阅 V1/V2 即可了解项目全貌与 RBAC 新增需求。V1、V2 作为历史文档保留。

---

## 目录

1. [项目概述](#一项目概述)
2. [需求范围与目标](#二需求范围与目标)
3. [目录结构](#三目录结构)
4. [后端架构详解](#四后端架构详解)
5. [前端架构详解](#五前端架构详解)
6. [数据模型速查](#六数据模型速查)
7. [新增需求：RBAC 模块（认证 + 授权）](#七新增需求rbac-模块认证--授权)
8. [后续规划：智能助手（本轮不实现）](#八后续规划智能助手本轮不实现)
9. [开发约定与规范](#九开发约定与规范)
10. [环境搭建与运行](#十环境搭建与运行)
11. [关键依赖清单](#十一关键依赖清单)
12. [待实现功能清单与路线图](#十二待实现功能清单与路线图)
13. [前端 API 接口规范](#十三前端-api-接口规范)
14. [设计文档索引](#十四设计文档索引)
15. [遗留风险与待确认事项](#十五遗留风险与待确认事项)
16. [变更记录](#十六变更记录)
17. [附录 A：文档整合说明（V1、V2 → V3）](#附录-a文档整合说明v1v2--v3)

---

## 一、项目概述

### 1.1 项目定位

辰光Agent平台是一个**企业级 AI Agent 管理平台**，提供 Agent 全生命周期管理、知识库（RAG）管理、Prompt 工程、模型管理、工具编排、对话日志分析等能力；RBAC（用户/角色/权限）作为平台的权限基础，正在补齐完整的授权能力。

项目采用**前后端分离**架构：

- **后端**：Python 3.13+ + FastAPI（异步），位于根目录 `src/`
- **前端**：React 19 + TypeScript + Vite，位于 `app/` 目录
- **数据库**：默认 SQLite（SQLAlchemy 2.0 异步 ORM，`sqlite+aiosqlite:///./chenguang.db`，本地免 Docker）；`docker/docker-compose.yaml` 提供可选的 MySQL/Redis/MinIO 真实服务
- **缓存**：默认 fakeredis（内存实现，接口与 Redis 一致）；可选真实 Redis
- **对象存储**：MinIO（知识库文档上传/下载/删除；MinIO 不可用时启动降级，仅日志报错、服务继续运行）
- **数据库迁移**：Alembic

### 1.2 当前开发状态

| 层 | 状态 |
|---|---|
| 后端 — RBAC 数据模型与基础 CRUD（用户/角色/权限/认证/验证码） | ✅ 已实现 |
| 后端 — RBAC 授权（接口权限校验、默认拒绝、401/403 规范化） | ⏳ 待实现（本 PRD 第七章） |
| 后端 — 业务模块（供应商/模型/Prompt/知识库/工具/Agent）CRUD | ✅ 已实现 |
| 后端 — 工作台 / 对话日志 / 数据统计 / 系统管理扩展（API Key、审计、告警、系统配置） | ❌ 待实现（前端 UI 已存在、后端接口未实现；对应 Mock 数据仅在该模块 Mock 模式下可用） |
| 后端 — 智能助手 | ❌ 待实现（后续规划，见第八章） |
| 前端 — 全部页面 UI + Mock 数据 | ✅ 已实现 |
| 前端 — 对接真实后端 API（认证、系统管理、Agent/Prompt/知识库/工具等） | ✅ 已基本完成 |
| 前端 — 按权限控制菜单/路由/按钮 | ⏳ 待实现（本 PRD 第 7.10 节） |
| 前端 — 表单校验（React Hook Form + Zod）、图表集成（Recharts） | ❌ 待完善 |

### 1.3 文档说明与版本演进

| 文档 | 定位 | 状态 |
|------|------|------|
| `docs/PROJECT_SPEC.md`（V1） | 项目说明书：架构、模块、规范、环境、历史变更记录 | 部分内容已过时（如 MySQL/Redis、业务模块待实现等描述），保留作历史参考 |
| `docs/prd/PROJECT_SPEC_V2.md`（V2） | 增量 PRD：RBAC 授权增强 + 智能助手规划 | 已由需求方评审确认通过（2026-12-17；V2 文件内状态字段未同步更新），作为本文档第七章、第八章的整合来源 |
| `docs/prd/PROJECT_SPEC_V3.md`（V3，本文档） | 全量 PRD：V1 全量既有内容（按实际状态修正）+ V2 新增需求 | 当前版本，唯一有效基线 |

> 补充说明：当前实际运行形态为 SQLite + fakeredis（本地免 Docker）；业务模块后端 CRUD 已实现；前端 `app/.env.local` 设置 `VITE_USE_MOCK=false` 对接真实后端。

### 1.4 仓库与远程

- 本地仓库远程 `github`：`https://github.com/YanHeTZ/agent-master-1217.git`（当前主推送远程）
- 历史远程 `origin`：`https://gitee.com/leifengyang/chenguang-agent-platform.git`

---

## 二、需求范围与目标

> 本章定义本次新增需求（RBAC 模块：认证 + 授权）的范围；【智能助手】本轮仅作规划。

### 2.1 目标（Goals）

1. **认证保持并规范化**：登录、验证码、JWT 机制保持现有流程；统一未登录/登录失效的错误响应，使前端能可靠处理。
2. **建立统一的权限模型**：以 `用户 → 角色 → 权限` 为基础，按权限编码（`模块:动作`）判定是否有权操作某个接口/资源；支持超管放行与通配符（`模块:*`、`*`）。
3. **后端默认拒绝**：除显式公开接口外，所有后端接口都必须登录；所有业务接口按权限码校验，无权限返回 403。
4. **前端按权限展示与访问控制（本次授权范围 = 接口级 + 前端菜单/按钮/路由级）**：
   - 登录后获取当前用户的角色与权限集合；
   - 侧边菜单按权限显示/隐藏；
   - 路由访问前校验权限，无权限进入 403 页面；
   - 页面内操作按钮（新增/编辑/删除/发布/启停/分配等）按权限隐藏；
   - 统一处理 401（清登录态并跳转登录页）与 403（提示无权限）。
5. **权限编码体系统一**：整理并落地覆盖全部现有后端模块的权限编码清单，并同步到种子数据 `init_data.py`。
6. **可验证**：提供权限校验的单元/接口测试与"路由覆盖"检查，确保不存在漏加保护的接口；前端通过 lint/build 及手工验收。

### 2.2 非目标（Non-Goals）

1. **不实现【智能助手】**：本轮仅在本文档中给出后续规划章节（第八章），具体需求留待下一轮需求对齐。
2. **不做数据级权限**：不实现"只能看/改自己创建的数据"之类的行级/字段级权限（后续版本再评估）。
3. **不改造认证协议**：不引入 OAuth2 授权码、SSO、第三方登录、刷新 token（refresh token）、记住我、多端互踢等；JWT 仍为 30 分钟有效期、无刷新机制。
4. **不新增业务模块能力**：不改动各业务模块原有的业务逻辑与数据结构（Agent/模型/Prompt/知识库/工具），只在接口上补充鉴权/授权。
5. **不做完整的审计日志/登录日志**：不实现审计日志模块（现有 `/system/audit` 前端 UI 已存在，后端接口未实现）。
6. **不处理前端无后端模块的权限**：`工作台`、`对话日志`、`数据统计` 中的页面目前无对应后端接口，本轮不为其设计权限码与接口鉴权（保持现有可见性，后续随后端模块实现再补）。
7. **不做权限缓存/分布式同步**：权限每次请求从数据库读取（见 7.12），不引入缓存层。
8. **不做权限管理 UI 增强**：不对现有角色/权限管理页面的交互形态做额外改造（除补充"权限码清单"数据与现有按钮权限控制外）。

### 2.3 反目标（Anti-Goals，出现任一项即视为失败）

- 出现可以匿名调用的业务写接口（新增/修改/删除/发布/启停等），且不在公开接口白名单内。
- 越权：无权限的用户可通过直接调用 API 完成操作（仅靠前端隐藏按钮不算完成）。
- 有权限的用户被误拦（例如 `admin` 超管或通配权限无法访问其应有权访问的接口）。
- 登录态失效后前端仍停留在业务页面且持续报错。
- 普通用户能看到并进入无权限的管理页面（如 `operator` 能进用户/角色/权限管理并操作）。
- 新增后端接口时默认暴露（必须做到默认拒绝，且路由覆盖测试能发现漏配）。

### 2.4 术语与角色

| 术语 | 含义 |
|---|---|
| 认证（Authentication） | 确认"你是谁"：验证码 + 用户名/密码登录，签发 JWT，后续请求携带 `Authorization: Bearer <token>` |
| 授权（Authorization） | 确认"你能做什么"：基于当前用户的角色权限集合，判断是否允许访问某接口/执行某操作 |
| 权限码（permission code） | 形如 `模块:动作` 的字符串，例如 `agent:create`、`role:assign`；支持通配 `模块:*` 与全局 `*` |
| 有效权限集合 | 用户所有角色的权限码并集 |
| 超管 | `User.is_superuser == True` 的用户，拥有全部权限，不受权限码限制 |
| 公开接口 | 无需登录即可访问的接口（白名单，见 7.7） |
| 仅登录接口 | 需要登录但不要求特定权限码的接口（本版本只有 `GET /api/v1/users/me`） |

**系统内置角色（目标种子定义，实施第七章后生效）：**

- `admin`（管理员）：角色权限绑定 `*`；演示账号 `admin` 同时 `is_superuser=True`。
- `operator`（运营人员）：拥有业务模块的常用操作权限，不含系统管理（用户/角色/权限）权限与删除类权限（明细见 7.11.2）。

> **现状提示**：当前 `init_data.py` 中 `admin` 角色绑定的是旧 12 条权限码（如 `agent:*`、`knowledge:*` 等通配），`operator` 仅绑定 `user:list`、`role:list`、`permission:list`（与目标定义不同），且尚未创建 `operator` 演示账号；实现第七章时将通过 7.11.4 的同步机制补建并覆盖为上述目标定义。

---

## 三、目录结构

```
chenguang-agent-platform/
├── .env / .env.example          # 后端环境变量
├── alembic.ini                  # Alembic 配置
├── alembic/                     # 数据库迁移脚本（env.py 异步引擎 + versions/）
├── requirements.txt             # Python 依赖
├── start.bat                    # 一键启动（GBK 编码 + CRLF 换行）
├── bootstrap_db.py              # 数据库引导：建库/迁移/损坏时备份重建
├── init_data.py                 # 演示数据（幂等）
├── wait_ready.py                # 轮询等待前后端就绪
├── docker/docker-compose.yaml   # 可选基础设施（MySQL/Redis/MinIO）
├── docs/                        # 项目文档（V1 说明书、prd/ 下 V2/V3、ui/、design/、openapi.json）
├── src/                         # ===== 后端源码 =====
│   ├── main.py                  # FastAPI 入口：lifespan、CORS、路由注册、异常处理器
│   ├── core/                    # 核心基础设施
│   │   ├── config.py            # 配置管理（pydantic-settings）
│   │   ├── base_model.py        # ORM 基类（id + created_at + updated_at）
│   │   ├── base_repository.py   # 通用 Repository（CRUD + 分页搜索）
│   │   ├── base_schema.py       # 通用响应 Schema（ResponseSchema + PageResult）
│   │   ├── deps.py              # 依赖注入（get_current_user、PageParams）
│   │   ├── exceptions.py        # 业务异常 + 全局异常处理器
│   │   └── logger.py            # Loguru 日志配置
│   ├── infra/                   # 基础设施
│   │   ├── database.py          # SQLAlchemy 异步引擎 + 会话工厂
│   │   ├── redis_cache.py       # Redis/fakeredis 异步客户端
│   │   └── minio_client.py      # MinIO 客户端（桶检查、上传/下载/删除）
│   ├── middlewares/
│   │   └── logging.py           # 请求日志中间件
│   ├── modules/                 # 功能模块（每个模块 api/service/repository/model/schema）
│   │   ├── auth/                # 认证
│   │   ├── captcha/             # 验证码
│   │   ├── user/                # 用户
│   │   ├── role/                # 角色
│   │   ├── permission/          # 权限
│   │   ├── provider/            # 模型供应商
│   │   ├── model/               # 模型
│   │   ├── prompt/              # Prompt
│   │   ├── knowledge/           # 知识库
│   │   ├── tool/                # 工具
│   │   └── agent/               # Agent
│   └── utils/
│       ├── jwt_utils.py         # JWT 编解码
│       └── password_utils.py    # bcrypt 密码加密
├── app/                         # ===== 前端源码 =====
│   ├── .env.local               # 前端环境变量（VITE_USE_MOCK=false 等）
│   ├── package.json             # 前端依赖
│   ├── src/
│   │   ├── main.tsx             # 入口
│   │   ├── App.tsx              # 路由定义
│   │   ├── layouts/DashboardLayout.tsx  # 主布局（侧边栏+面包屑+内容区）
│   │   ├── pages/               # 页面组件（按模块分目录）
│   │   ├── components/ui/       # Shadcn/Radix UI 组件
│   │   ├── services/            # 数据服务层（config、各模块切换入口、api/、mock/、types/）
│   │   └── hooks/               # 自定义 Hooks
│   └── docs/                    # 前端设计文档（各模块详细设计）
├── test/                        # 后端测试（pytest）
└── README.md
```

---

## 四、后端架构详解

### 4.1 启动入口 (`src/main.py`)

```python
# 启动命令
uvicorn src.main:app --port 8080 --reload
```

`create_app()` 函数中：
1. 创建 FastAPI 实例
2. 注册 `LoggingMiddleware`（请求耗时日志）
3. 注册 CORS 中间件（允许 `http://localhost:3000`、`http://localhost:5173`）
4. 注册全局异常处理器（`BizException` → HTTP 200 + 业务错误码，`Exception` → HTTP 500）
5. 注册路由（所有模块统一 `/api/v1` 前缀）
6. `lifespan` 上下文管理器负责启动/关闭时的资源管理：启动时配置日志、记录启动信息、尝试确保 MinIO 桶存在（失败仅记录错误，不阻断启动）；关闭时释放数据库连接池
7. 应用级健康检查：`GET /health` → `{"status": "ok"}`

### 4.2 已注册的 API 路由总览

| 前缀 | 模块 | 关键接口 |
|------|------|---------|
| `/api/v1/auth` | 认证 | `POST /login` |
| `/api/v1/captcha` | 验证码 | `GET ""`（获取）、`POST ""`（验证） |
| `/api/v1/users` | 用户 | 创建/查询/列表/删除、`GET /me`、`GET /search`、`PUT /{id}/roles`、`GET /{id}/roles`（无用户更新接口） |
| `/api/v1/roles` | 角色 | CRUD、`GET /search`、`PUT /{id}/permissions` |
| `/api/v1/permissions` | 权限 | CRUD、`GET /search` |
| `/api/v1/providers` | 模型供应商 | CRUD、`POST /{id}/test`（连接测试） |
| `/api/v1/models` | 模型 | CRUD |
| `/api/v1/prompts` | Prompt | CRUD、`POST /{id}/publish`、`GET /{id}/versions`、`POST /{id}/rollback` |
| `/api/v1/knowledge-bases` | 知识库 | CRUD、`PUT /{id}/config`、文档上传/列表/删除/重试、分段列表/编辑/删除、`POST /{id}/retrieval-test` |
| `/api/v1/tools` | 工具 | CRUD、`POST /{id}/enable`、`POST /{id}/disable`、`POST /{id}/test` |
| `/api/v1/agents` | Agent | CRUD、`POST /{id}/start`、`POST /{id}/stop`、`POST /{id}/publish`、`GET /{id}/versions`、`POST /{id}/rollback` |

> 各接口对应的权限码见 7.6「后端接口权限矩阵」；当前仅有 `GET /users/me` 与知识库上传接口使用了 `get_current_user`，授权增强为本 PRD 第七章需求。

### 4.3 分层架构（每个模块统一结构）

```
modules/<module_name>/
├── api.py          # 路由层：接收请求 → 调用 Service → 封装 ResponseSchema 返回
├── service.py      # 业务层：业务逻辑 + 校验 → 调用 Repository
├── repository.py   # 数据层：继承 BaseRepository，提供特定查询方法
├── model.py        # ORM 模型：继承 BaseModel（自带 id/created_at/updated_at）
└── schema.py       # Pydantic 模型：请求体(Create/Update) + 响应体(Read)
```

> 注：`auth`、`captcha` 为认证/验证码模块，只有 `api.py`、`service.py`、`schema.py`（无独立模型/仓储）。

**依赖注入链**：
```
API 层 ← Depends(get_xxx_service)
  └── Service ← __init__(db: AsyncSession)
        └── Repository ← __init__(Model, db)
              └── BaseRepository（通用 CRUD + 分页搜索）
```

### 4.4 核心基类

**BaseModel** (`src/core/base_model.py`)：
- 所有 ORM 模型继承此类
- 自带字段：`id`（BigInteger，自增主键）、`created_at`、`updated_at`（数据库自动维护）

**BaseRepository** (`src/core/base_repository.py`)：
- 泛型类 `BaseRepository[T]`，T 必须是 BaseModel 子类
- 提供：`get_by_id`、`get_all`、`create`、`update`、`delete`、`delete_by_id`
- 核心方法 `get_page(offset, limit, keyword, search_fields)` → 通用分页 + 模糊搜索

**ResponseSchema** (`src/core/base_schema.py`)：
```python
class ResponseSchema(BaseModel, Generic[T]):
    code: int = 200
    message: str = "success"
    data: Optional[T] = None

class PageResult(BaseModel, Generic[T]):
    items: list[T] = []
    total: int = 0
    page: int = 1
    page_size: int = 20
```

### 4.5 认证机制（现状基线）

1. **登录流程**：`POST /api/v1/auth/login`
   - 前端提交 `{username, password, captcha_key, captcha_code}`
   - 后端先验证验证码（Redis/fakeredis 存储，5 分钟过期）
   - 再校验用户名/密码（bcrypt）
   - 成功返回 JWT token（30 分钟有效期，HS256 算法，payload 含 `sub`/`username`/`email`）
2. **接口鉴权**：通过 `Depends(get_current_user)` 注入
   - 从 `Authorization: Bearer <token>` 提取 token
   - 解码 JWT 获取 `user_id`（`sub` 必须为字符串）
   - 查询数据库返回完整 User 对象（含角色信息，`lazy="selectin"` 立即加载）；
   - 当前认证失败通过 `BizException(code=401)` 返回 HTTP 200 + 业务码；**本 PRD 第七章要求将其规范化为 HTTP 401**（见 7.4、7.9）。
3. **验证码**：`GET /api/v1/captcha`
   - 生成 4 位随机字符 + UUID key
   - 存入 Redis（`captcha:{uuid}` → code，5 分钟过期）
   - 返回 base64 图片 + key
4. **验证码校验**：`POST /api/v1/captcha`（校验并删除已用验证码）。

### 4.6 数据库模型关系（RBAC）

```
Users ──M:N──> Roles ──M:N──> Permissions
       (user_roles)     (role_permissions)
```

- `user_roles`：用户-角色关联表（复合主键 user_id + role_id）
- `role_permissions`：角色-权限关联表（复合主键 role_id + permission_id）
- 关联关系使用 `lazy="selectin"` 立即加载
- `User.is_superuser` 字段已存在；授权增强后用于超管放行（见 7.5）

业务模块 ORM 关系（摘要）：`model_providers` 1:N `models`；`prompts` 1:N `prompt_versions`；`knowledge_bases` 1:N `documents` 1:N `segments`；`agents` 1:N `agent_versions`；`tools` 独立表。

### 4.7 基础设施

| 文件 | 作用 | 当前实现 |
|---|---|---|
| `src/infra/database.py` | 数据库引擎与会话工厂 | SQLAlchemy 2.0 异步引擎，SQLite（`sqlite+aiosqlite:///./chenguang.db`），提供 `get_db` 依赖 |
| `src/infra/redis_cache.py` | 缓存客户端 | 默认 fakeredis（内存实现，接口与 Redis 一致）；验证码、缓存等使用异步 Redis 接口 |
| `src/infra/minio_client.py` | 对象存储客户端 | `Minio` 客户端封装：`ensure_bucket_exists`、`upload_file`、`download_file`、`delete_object`；启动时尝试确保桶存在，失败仅记录错误降级 |
| `src/middlewares/logging.py` | 请求日志中间件 | 记录请求方法、路径、耗时等 |

> 可选真实服务通过 `docker/docker-compose.yaml` 启动（MySQL/Redis/MinIO）；本地默认无需 Docker。

### 4.8 配置管理

通过 `.env` 文件 + `pydantic-settings` 管理（`core/config.py:Settings`，`get_settings()` 为 `lru_cache` 单例）：

| 配置项 | 默认值/说明 |
|---|---|
| `APP_NAME` | `MyApp`（`.env` 中可覆盖为辰光Agent） |
| `APP_ENV` | `development` |
| `APP_DEBUG` | `True` |
| `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` | 本地开发 SQLite 下不参与实际连接；保留用于可选 MySQL 配置 |
| `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` / `REDIS_DB` | 可选真实 Redis 配置；本地使用 fakeredis |
| `MINIO_ENDPOINT` / `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY` / `MINIO_BUCKET` / `MINIO_SECURE` | 默认 `localhost:9000`、`minioadmin`/`minioadmin`、`knowledge-docs`、`False` |
| `LOG_LEVEL` / `LOG_DIR` | `DEBUG`、`logs` |

`Settings.DATABASE_URL` 当前固定返回 `sqlite+aiosqlite:///./chenguang.db`（本地免 Docker）；环境变量文件为 `.env`（UTF-8）。复制 `.env.example` → `.env` 后按需修改。

### 4.9 数据库迁移与引导脚本

**Alembic**：
```bash
# 生成迁移脚本
alembic revision --autogenerate -m "描述本次变更"
# 执行迁移
alembic upgrade head
# 回滚
alembic downgrade -1
```
`alembic/env.py` 已配置异步引擎，复用 `settings.DATABASE_URL`。

**引导脚本**（根目录）：

| 文件 | 作用 |
|---|---|
| `start.bat` | 一键启动：检查 Python/虚拟环境 → 安装后端依赖 → `bootstrap_db.py` → 检查前端依赖 → 启动前后端 → 等待就绪并打开浏览器（**必须保持 GBK 编码 + CRLF 换行**） |
| `bootstrap_db.py` | 数据库引导：首次无库时执行 `init_data.py` + `alembic stamp head`；有库时执行 `alembic upgrade head`；迁移失败时备份旧库（`chenguang.db.bak_<时间戳>`）并重建 |
| `init_data.py` | 建表并写入演示数据（幂等）：RBAC 种子、供应商/模型、Prompt、知识库、工具、Agent 等 |
| `wait_ready.py` | 轮询等待前后端就绪（脚本默认超时 90 秒；`start.bat` 调用时传入 120 秒） |

> **RBAC 相关变更要求**：按 7.11.4，实现 RBAC 时需扩展 `init_data.py` 的 RBAC 同步逻辑（不再因已有用户跳过），并让 `bootstrap_db.py` 正常升级路径也执行 `init_data.py`，以保证已有数据库自动获得新权限清单与内置角色绑定。

---

## 五、前端架构详解

### 5.1 技术栈

| 类别 | 技术 | 版本 |
|------|------|------|
| 框架 | React + TypeScript | React 19, TS 5.9 |
| 构建 | Vite | 7.x |
| 路由 | React Router | v7 |
| UI 组件库 | Shadcn UI (Radix UI) | 最新 |
| 样式 | Tailwind CSS | v4 |
| 图标 | Lucide React | 最新 |
| 状态管理 | React useState（无全局状态库；RBAC 将新增 AuthContext） | - |
| HTTP 客户端 | 原生 fetch 封装 | - |

### 5.2 启动方式

```bash
cd app
npm install
npm run dev          # 默认 Mock 模式（VITE_USE_MOCK 仅在显式为 'false' 时关闭）

# 连接真实后端（当前 app/.env.local 已配置）
# VITE_USE_MOCK=false
# VITE_API_BASE=http://localhost:8080/api/v1
npm run dev
```

- `services/config.ts`：`USE_MOCK = import.meta.env.VITE_USE_MOCK !== 'false'`；`API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:8080/api'`。
- 当前 `app/.env.local` 设置 `VITE_USE_MOCK=false`、`VITE_API_BASE=http://localhost:8080/api/v1`。

### 5.3 路由结构 (`App.tsx`)

```
/login                          → Login（独立页面，无侧边栏）
/                               → AuthGuard + DashboardLayout 包裹
  ├── /                         → Dashboard（工作台）
  ├── /profile                  → Profile（个人信息）
  ├── /settings                 → Settings（个人设置）
  ├── /agents                   → AgentList
  ├── /agents/create            → AgentCreate
  ├── /agents/:id               → AgentDetail
  ├── /agents/:id/edit          → AgentCreate（复用）
  ├── /agents/:id/test          → AgentTest
  ├── /agents/:id/versions      → AgentVersions
  ├── /agents/:id/monitor       → AgentMonitor
  ├── /models                   → ModelList
  ├── /models/create            → ModelCreate
  ├── /models/:id/edit          → ModelCreate（复用）
  ├── /models/:id/test          → ModelTest
  ├── /models/providers         → ModelProviders
  ├── /prompts                  → PromptList
  ├── /prompts/create           → PromptCreate
  ├── /prompts/:id/edit         → PromptCreate（复用）
  ├── /prompts/:id/versions     → PromptVersions
  ├── /knowledge                → KnowledgeList
  ├── /knowledge/create         → KnowledgeCreate
  ├── /knowledge/:id            → KnowledgeDetail
  ├── /knowledge/:id/documents  → KnowledgeDocuments
  ├── /knowledge/:id/segments   → KnowledgeSegments
  ├── /knowledge/:id/test       → KnowledgeTest
  ├── /tools                    → ToolList
  ├── /tools/create             → ToolCreate
  ├── /tools/:id                → ToolDetail
  ├── /conversations            → ConversationList
  ├── /conversations/:id        → ConversationDetail
  ├── /analytics                → AnalyticsUsage
  ├── /analytics/costs          → AnalyticsCosts
  ├── /analytics/evaluation     → AnalyticsEvaluation
  ├── /system/users             → SystemUsers
  ├── /system/roles             → SystemRoles
  ├── /system/permissions       → SystemPermissions
  ├── /system/api-keys          → SystemApiKeys
  ├── /system/audit             → SystemAudit
  ├── /system/alerts            → SystemAlerts
  ├── /system/settings          → SystemSettings
  └── *                         → 页面开发中占位
```

> 规划：RBAC 授权实现后新增 `/403` 无权限页面及 `RequirePermission` 路由守卫（见 7.10.2）。

### 5.4 数据服务层（核心设计）

这是前端最重要的架构设计——**Mock/API 无缝切换**。

```
app/src/services/
├── config.ts              # USE_MOCK 开关 + API_BASE
├── auth.ts                # 认证服务切换入口（mock/api）
├── agent.ts               # 对外暴露：export const agentService = USE_MOCK ? mock : api
├── model.ts               # 同上模式
├── prompt.ts
├── knowledge.ts
├── tool.ts
├── conversation.ts
├── analytics.ts
├── dashboard.ts
├── system.ts
├── types/                 # TypeScript 类型定义（历史/通用类型目录）
│   ├── common.ts          # ApiResponse, PaginatedResponse, PaginationParams
│   ├── agent.ts           # Agent, AgentConfig, AgentVersion, AgentStats
│   ├── model.ts           # Model, ModelProvider, ModelCapability
│   ├── prompt.ts          # Prompt, PromptVariable, PromptVersion
│   ├── knowledge.ts       # KnowledgeBase, Document, Segment, RetrievalResult
│   ├── tool.ts            # Tool, ToolDetail, HttpApiConfig, FunctionDefinition
│   ├── conversation.ts    # Conversation, ConversationTurn, TurnTrace
│   ├── analytics.ts       # AnalyticsOverview, DailyStats, CostAnalysis, Evaluation
│   ├── dashboard.ts       # DashboardStats, TrendData, AgentRanking, Alert
│   └── system.ts          # User, Role, Permission, ApiKey, AuditLog, AlertRule
├── mock/                  # Mock 实现（带模拟延迟，内存数据操作）
│   ├── auth.ts            # Mock 认证（前端自生成验证码）
│   ├── agent.ts / model.ts / prompt.ts / knowledge.ts / tool.ts / ...
│   ├── system.ts
│   └── data/              # Mock 静态数据（中文内容，15-20 条/列表）
└── api/                   # 真实 API 实现（调用 apiClient / 原生 fetch）
    ├── client.ts          # fetch 封装（GET/POST/PUT/DELETE，自动解析 data 字段）
    ├── auth.ts
    ├── agent.ts
    ├── model.ts
    └── ...
```

**切换原理**：
```typescript
// services/config.ts
export const USE_MOCK = import.meta.env.VITE_USE_MOCK !== 'false'
export const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:8080/api'

// services/agent.ts（每个模块都是这个模式）
import { USE_MOCK } from './config'
import { mockAgentService } from './mock/agent'
import { apiAgentService } from './api/agent'
export const agentService = USE_MOCK ? mockAgentService : apiAgentService
```

**页面调用方式**（所有页面统一）：
```typescript
import { agentService } from '@/services/agent'
const data = await agentService.getAgentList({ page: 1, pageSize: 20 })
```

> 说明：业务模块页面已逐步改用各模块 `services/api/<module>.ts` 导出的类型（字段为 snake_case），`services/types/` 目录保留作为通用/历史类型定义。

### 5.5 API 客户端 (`services/api/client.ts`)

基于原生 `fetch` 封装的 `ApiClient` 类：
- 支持 `get`、`post`、`put`、`delete` 方法
- GET 请求自动拼接 query params
- 自动解析响应中的 `data` 字段
- 统一 `Content-Type: application/json`
- **自动注入 `Authorization: Bearer <token>`**（从 `localStorage` 读取）
- **401 自动跳转 `/login`**（token 过期处理）
- 业务错误码（`code !== 200` 且 `code !== 0`）自动抛出 `Error`
- 权限增强后的 401/403 处理要求见 7.9、7.10。

Token 管理通过 `tokenStorage` 工具统一操作：
```typescript
import { tokenStorage } from '@/services/api/client'
tokenStorage.set(token)   // 登录后存储
tokenStorage.get()        // 读取
tokenStorage.remove()     // 退出时清除
```

### 5.6 认证服务 (`services/auth.ts`)

统一管理登录/登出/验证码，Mock/API 自动切换：

```typescript
import { authService } from '@/services/auth'

// 获取验证码（返回 { key, image }）
const captcha = await authService.getCaptcha()

// 登录（成功后自动存储 token）
await authService.login({ username, password, captcha_key, captcha_code })

// 退出（清除 token）
authService.logout()

// 检查是否已登录
authService.isLoggedIn()
```

Mock 模式下：验证码前端自生成（4 位随机字符），登录不校验密码强度，直接生成 mock token。
权限增强后需为 `authService` 增加 `getCurrentUser()` 并在 Mock 模式返回拥有全部权限的模拟用户（见 7.10.1）。

### 5.7 主布局 (`layouts/DashboardLayout.tsx`)

- 左侧固定侧边栏：导航菜单（工作台/Agent管理/模型管理/Prompt管理/知识库/工具管理/对话日志/数据统计）+ 系统管理子菜单（用户管理/角色管理/权限管理/API密钥/审计日志/告警规则/系统配置）
- 顶部面包屑导航（根据路由自动生成）
- 右上角用户头像下拉菜单（个人信息/设置/退出）
- 内容区通过 `<Outlet />` 渲染子路由
- 权限增强后菜单需按当前用户权限过滤（见 7.10.3）

### 5.8 页面组件结构

每个模块的页面文件位于 `app/src/pages/<module>/`，通过 `index.ts` 统一导出：

```typescript
// pages/agent/index.ts
export { default as AgentList } from './List'
export { default as AgentCreate } from './Create'
export { default as AgentDetail } from './Detail'
// ...
```

页面组件的通用模式：
1. `useState` 管理本地状态
2. `useEffect` 中调用 service 加载数据
3. 使用 Shadcn UI 组件（Card, Table, Badge, Button 等）构建 UI
4. 列表页支持搜索、筛选、分页
5. 详情页支持编辑、删除确认对话框
6. 权限增强后操作按钮需使用权限组件/hook 控制（见 7.10.4）

---

## 六、数据模型速查

### 6.1 后端 ORM 模型

所有模型继承 `BaseModel`（`id`、`created_at`、`updated_at`）。

**RBAC 相关：**

| 表名 | 模型类 | 关键字段 |
|------|--------|---------|
| `users` | `User` | username, email, hashed_password, is_active, is_superuser, last_login, roles(M:N) |
| `roles` | `Role` | code, name, description, permissions(M:N) |
| `permissions` | `Permission` | code, name, description |
| `user_roles` | 关联表 | user_id, role_id（复合主键） |
| `role_permissions` | 关联表 | role_id, permission_id（复合主键） |

**业务模块：**

| 表名 | 模型类 | 关键字段 |
|------|--------|---------|
| `model_providers` | `ModelProvider` | name, type, status, endpoint, api_key, description |
| `models` | `LLMModel` | name, model_id, provider_id(FK), capabilities, context_length, status, input_price, output_price, currency, is_default, description |
| `prompts` | `Prompt` | name, description, category, tags, content, variables, version, status, created_by, versions(1:N) |
| `prompt_versions` | `PromptVersion` | prompt_id(FK), version, content, changelog, is_current, published_by, published_at |
| `knowledge_bases` | `KnowledgeBase` | name, description, status, document_count, segment_count, embedding_model, chunk_method, chunk_size, chunk_overlap, retrieval_strategy, top_k, similarity_threshold, created_by, documents(1:N) |
| `documents` | `Document` | knowledge_base_id(FK), file_name, file_type, file_size, minio_path, status, segment_count, word_count, error_message, uploaded_by, processed_at |
| `segments` | `Segment` | knowledge_base_id(FK), document_id(FK), position, content, word_count, token_count, hit_count |
| `tools` | `Tool` | name(unique), description, type, status, config, function_definition, call_count_7d, success_rate, avg_latency, created_by |
| `agents` | `Agent` | name, description, type, status, model_id, config, success_rate, call_count_7d, version, created_by, versions(1:N) |
| `agent_versions` | `AgentVersion` | agent_id(FK), version, config, changelog, is_current, published_by, published_at |

> RBAC 授权增强不新增/修改表结构（见 7.12）。

### 6.2 前端类型定义

**Agent** (`types/agent.ts`)：
- `Agent`：id, name, description, type(conversation/tool/analysis/creative/workflow), status(active/inactive/error/draft), modelId, config(AgentConfig), successRate, callCount7d, version, ...
- `AgentConfig`：model(模型参数), prompt(系统提示词), rag(知识库检索配置), tools(工具列表), advanced(欢迎语/建议问题/超时)
- `AgentVersion`：版本管理，含 changelog, isCurrent

**Model** (`types/model.ts`)：
- `Model`：id, name, modelId, providerId, capabilities[], contextLength, status, inputPrice, outputPrice, callCount7d, isDefault
- `ModelProvider`：id, name, type(openai/anthropic/aliyun/azure/local/custom), status, endpoint, modelCount

**Prompt** (`types/prompt.ts`)：
- `Prompt`：id, name, description, category, tags[], content, variables(PromptVariable[]), version, status(draft/published), usageCount
- `PromptVariable`：name, type(string/number/boolean/text), description, defaultValue, required

**KnowledgeBase** (`types/knowledge.ts`)：
- `KnowledgeBase`：id, name, description, status(ready/indexing/error/empty), documentCount, segmentCount, vectorCount, storageSize, embeddingModel
- `Document`：id, fileName, fileType(pdf/docx/md/txt/html/csv), status(pending/processing/completed/failed), segmentCount, wordCount
- `Segment`：id, content, wordCount, tokenCount, keywords[], hitCount

**Tool** (`types/tool.ts`)：
- `Tool`：id, name, description, type(builtin/http_api/custom_function), status, callCount7d, successRate, avgLatency
- `ToolDetail`：extends Tool + config(HttpApiConfig | CustomFunctionConfig) + functionDefinition

**Conversation** (`types/conversation.ts`)：
- `Conversation`：id, agentId, agentName, turnCount, totalTokens, totalCost, satisfaction
- `ConversationTurn`：role(user/assistant), content, trace(TurnTrace)
- `TurnTrace`：steps[](receive/retrieval/tool_call/prompt_build/llm_call/response), inputTokens, outputTokens

**System** (`types/system.ts`)：
- `User`：id, username, name, email, roleId, roleName, status
- `Role`：id, name, description, permissions[], userCount, isSystem
- `ApiKey`：id, name, key, permissions, status, rateLimit, callCount
- `AuditLog`：id, userId, action, module, targetId, detail, ipAddress
- `AlertRule`：id, name, condition(metric/operator/threshold/duration), status
- `SystemSettings`：systemName, defaultModel, defaultTemperature, smtpServer, ...

> 业务页面实际使用的类型以 `services/api/<module>.ts` 导出的后端对齐类型（snake_case 字段）为准，例如 `AgentRead`、`PromptRead`、`ToolRead`、`KnowledgeBaseRead`、`DocumentRead`、`SegmentRead`、`RetrievalTestResult` 等。

---

## 七、新增需求：RBAC 模块（认证 + 授权）

### 7.1 背景与现状

**现状梳理（基于当前代码实际状态）：**

**（1）认证（登录）已基本可用：**

- 验证码：`GET /api/v1/captcha`（4 位字符，Redis/fakeredis 存储，5 分钟过期）、`POST /api/v1/captcha`（校验）。
- 登录：`POST /api/v1/auth/login`，校验验证码 → 校验用户名/密码（bcrypt）→ 更新 `last_login` → 签发 JWT（HS256，30 分钟有效，payload 含 `sub`/`username`/`email`）。
- 用户识别：`src/core/deps.py:get_current_user` 解析 Bearer token，查询 `User`（`roles` 为 `selectin` 立即加载）。

**（2）RBAC 数据模型与基础 CRUD 已存在：**

- `users`、`roles`、`permissions` 三张表，以及 `user_roles`、`role_permissions` 两张关联表。
- 用户（创建/查询/删除）/角色/权限模块的 CRUD 接口已实现；支持给用户分配角色（`PUT /api/v1/users/{id}/roles`）、给角色分配权限（`PUT /api/v1/roles/{id}/permissions`）。
- `init_data.py` 预置了 `admin`（管理员）与 `operator`（运营人员）两个角色，以及 `user:list`、`role:assign`、`agent:*` 等权限编码；演示账号 `admin / 123456`。

**（3）授权（判断某用户能否操作某资源）基本为空白：**

| 现状问题 | 具体情况 |
|---|---|
| 业务接口不要求登录 | 仅有 `GET /api/v1/users/me` 与知识库上传接口使用了 `get_current_user`；Agent、模型、供应商、Prompt、知识库、工具，以及用户（创建/查询/删除）、角色/权限（增删改查）接口均可匿名访问 |
| 无权限码校验 | 后端不存在 `require_permission` 之类的依赖；`User.is_superuser` 字段存在但未被任何逻辑使用 |
| 权限编码未成体系 | `init_data.py` 中权限编码不统一：`user:list`、`user:create`、`user:update`、`user:delete`、`role:list`、`role:assign`、`permission:list`、`agent:*`、`model:*`、`prompt:*`、`knowledge:*`、`tool:*`，缺少大量动作码（如 `provider:*`、`role:create`、`prompt:publish` 等），且实际接口上没有引用任何权限码 |
| 认证失败返回不标准 | `get_current_user` 抛出的 `BizException(code=401)` 经全局异常处理器后返回 **HTTP 200** + 业务码 401；前端 `apiClient` 只在 `res.status === 401` 时清 token 并跳转登录页，因此 token 失效时前端不会自动跳转 |
| 前端无权限概念 | `AuthGuard` 只判断本地是否有 token；菜单、路由、按钮全部对所有已登录用户可见/可用；无用户信息/权限集合的获取与缓存 |
| 无权限接口/组件 | `/users/me` 已存在，但仅返回基础用户字段，未返回角色/权限集合；无 `hasPermission`、无权限守卫、无无权限页面 |
| 种子数据与现状差异 | 当前 `init_data.py` 中 `admin` 绑定旧 12 条权限码（含 `agent:*` 等通配），`operator` 仅绑定 `user:list`/`role:list`/`permission:list`，且尚未创建 `operator` 演示账号；目标种子见 7.11 |

**本次需求的由来**：项目已启动并完成现有功能的验证，现需补齐 RBAC 中真正缺失的**授权**能力，并为后续的【智能助手】做好规划。

### 7.2 方案选型

后端授权落地曾评估三个方案：

| 方案 | 做法 | 优点 | 缺点 | 结论 |
|---|---|---|---|---|
| **A. 端点显式声明 + 全局默认需登录** | 全局默认要求登录（仅白名单放行）；每个接口用 `Depends(require_permission("模块:动作"))` 显式声明所需权限；路由覆盖测试防漏 | 权限归属清晰、默认拒绝、Swagger 可见、易于测试和扩展，符合 FastAPI 习惯 | 每个接口需加一行依赖，改动面较广 | **已选定** |
| B. 中央权限映射表 / 中间件统一拦截 | 维护 `方法 + 路径 → 权限码` 映射表，全局拦截 | 路由代码改动少、一处总览 | 隐式、路径重构易脱节、Swagger 不可见、路径参数匹配复杂、排错难 | 未采用 |
| C. 粗粒度角色控制 | 后端只校验登录，前端按角色隐藏菜单 | 改动最小 | 没有按权限码授权，无法扩展，不满足需求 | 未采用 |

**选定方案 A。** 本章后续内容即方案 A 的设计细化。

### 7.3 总体设计概览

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
  │  计算有效权限集合（用户所有角色的权限码并集，见 7.12）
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

### 7.4 认证（登录）需求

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

### 7.5 权限模型与匹配规则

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

### 7.6 后端接口权限矩阵

> 约定：权限码中的"模块"与接口前缀对应；同一资源的所有读操作用 `模块:list`；所有接口（除 7.7 公开接口与 7.8 仅登录接口外）**必须**声明下表中的权限码。

#### 7.6.1 用户 `/api/v1/users`

| 接口 | 方法 | 权限码 |
|---|---|---|
| `/users` | POST | `user:create` |
| `/users/search` | GET | `user:list` |
| `/users/me` | GET | 仅需登录（无权限码，见 7.8） |
| `/users/{user_id}` | GET | `user:list` |
| `/users` | GET | `user:list` |
| `/users/{user_id}/roles` | PUT | `user:assign` |
| `/users/{user_id}/roles` | GET | `user:list` |
| `/users/{user_id}` | DELETE | `user:delete` |

#### 7.6.2 角色 `/api/v1/roles`

| 接口 | 方法 | 权限码 |
|---|---|---|
| `/roles/search` | GET | `role:list` |
| `/roles` | POST | `role:create` |
| `/roles/{role_id}` | GET | `role:list` |
| `/roles/` | GET | `role:list` |
| `/roles/{role_id}` | PUT | `role:update` |
| `/roles/{role_id}` | DELETE | `role:delete` |
| `/roles/{role_id}/permissions` | PUT | `role:assign` |

#### 7.6.3 权限 `/api/v1/permissions`

| 接口 | 方法 | 权限码 |
|---|---|---|
| `/permissions/search` | GET | `permission:list` |
| `/permissions/{permission_id}` | GET | `permission:list` |
| `/permissions/` | GET | `permission:list` |
| `/permissions` | POST | `permission:create` |
| `/permissions/{permission_id}` | PUT | `permission:update` |
| `/permissions/{permission_id}` | DELETE | `permission:delete` |

> **配套授权说明（设计决策）**：保持矩阵严格"一接口一权限码"，不为下拉数据放宽接口。由此带来以下配套要求：
> - 用户管理页给用户分配角色时需要加载角色列表（`GET /roles/`，需 `role:list`），因此实际使用 `user:assign` 的角色应同时拥有 `role:list`；
> - 角色管理页给角色分配权限时需要加载权限列表（`GET /permissions/`，需 `permission:list`），因此实际使用 `role:assign` 的角色应同时拥有 `permission:list`；
> - 模型新建/编辑页需要加载供应商下拉数据（`GET /providers`，需 `provider:list`），因此实际使用 `model:create`/`model:update` 的角色应同时拥有 `provider:list`。
>
> 内置 `admin`（`*`）与 `operator`（无系统管理权限）不受影响；自定义角色由管理员按此规则配套授予。

#### 7.6.4 模型供应商 `/api/v1/providers`

| 接口 | 方法 | 权限码 |
|---|---|---|
| `/providers` | POST | `provider:create` |
| `/providers` | GET | `provider:list` |
| `/providers/{provider_id}` | GET | `provider:list` |
| `/providers/{provider_id}` | PUT | `provider:update` |
| `/providers/{provider_id}` | DELETE | `provider:delete` |
| `/providers/{provider_id}/test` | POST | `provider:test` |

#### 7.6.5 模型 `/api/v1/models`

| 接口 | 方法 | 权限码 |
|---|---|---|
| `/models` | POST | `model:create` |
| `/models` | GET | `model:list` |
| `/models/{model_id}` | GET | `model:list` |
| `/models/{model_id}` | PUT | `model:update` |
| `/models/{model_id}` | DELETE | `model:delete` |

#### 7.6.6 Prompt `/api/v1/prompts`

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

#### 7.6.7 知识库 `/api/v1/knowledge-bases`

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

#### 7.6.8 工具 `/api/v1/tools`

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

#### 7.6.9 Agent `/api/v1/agents`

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

### 7.7 公开接口（无需登录白名单）

以下路径**不要求登录**，必须保持可匿名访问；白名单集中定义在后端一处（见 7.12），不得散落在各接口中：

| 路径 | 说明 |
|---|---|
| `GET /health` | 健康检查（`start.bat` / `wait_ready.py` 依赖） |
| `GET /api/v1/captcha` | 获取验证码 |
| `POST /api/v1/captcha` | 验证验证码 |
| `POST /api/v1/auth/login` | 登录 |
| `/docs`、`/redoc`、`/openapi.json` | FastAPI 接口文档（开发/联调阶段保持可访问） |

> 公开接口之外、所有已注册的路由（含未来新增路由）都必须先过登录守卫；不存在的路径按 FastAPI 默认返回 404。`OPTIONS` 预检请求由 CORS 中间件处理，不要求登录。

### 7.8 当前用户信息接口（权限集合来源）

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

### 7.9 错误响应规范

1. **未登录/登录失效**：HTTP **401**，JSON：`{"code": 401, "message": "未登录或 token 已过期", "data": null}`（不同原因可有更具体 message，如"账号已被禁用"，但 `code` 必须为 401）。
2. **已登录但无权限**：HTTP **403**，JSON：`{"code": 403, "message": "无权限访问该资源", "data": null}`。
3. **登录业务错误**（验证码/密码等）：沿用现有 HTTP 200 + 业务码（10001~10004），不改为 401，避免前端登录页按统一 401 逻辑误跳转（登录页本身不依赖 token）。
4. 全局异常处理器需保证上述响应体格式统一为 `{code, message, data}`；FastAPI 默认的 `{"detail": ...}` 格式不再用于 401/403（包括缺失 Authorization 头的情况）。
5. 前端 `apiClient`：
   - 收到 HTTP 401：清除 token 与本地用户状态 → 跳转 `/login`；
   - 收到 HTTP 403：不退出登录，抛出可识别的错误（含"无权限"提示），页面展示提示信息；
   - 兼容业务响应体中 `code === 401` 的情况（按 401 处理）。

### 7.10 前端权限控制需求

#### 7.10.1 认证状态与权限上下文

1. 新增全局 `AuthProvider`（React Context）+ `useAuth()`，应用启动时包裹整个路由：
   - 状态：`user`、`permissions`、`isSuperuser`、`loading`、`initialized`；
   - 有 token 时调用 `GET /users/me` 初始化；无 token 或接口返回 401 时置为未登录；
   - **权限集合拉取时机（设计决策）**：只在登录成功、应用初始化（含页面刷新）与重新登录时拉取 `/users/me`；**路由切换不重新请求**。权限是当前登录会话的快照，管理员修改权限后用户刷新页面/重新登录即可看到变化，期间后端 403 兜底生效（见 7.13.4）；
   - 401 时清 token、清状态；`logout()` 清 token、清状态、跳转 `/login`；
   - 提供 `hasPermission(code: string): boolean`，实现与后端一致的匹配逻辑（超管 true、`*`、精确、`模块:*`）；
   - 提供 `hasAnyPermission(codes: string[]): boolean` 便于菜单/页面使用。
2. `authService` 增加 `getCurrentUser()`；Mock 模式下返回模拟用户（`is_superuser: true`、`permissions: ["*"]`），保证 Mock 模式页面正常。
3. 刷新页面时：在 `loading` 期间展示加载态，不因权限集合尚未返回而闪现 403 或错误隐藏菜单。

#### 7.10.2 路由守卫与 403 页面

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

#### 7.10.3 菜单可见性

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

#### 7.10.4 按钮/操作级权限组件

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

### 7.11 种子数据（`init_data.py`）与默认账号

1. **权限清单**：`init_data.py` 以权限编码为唯一键幂等 upsert 下列全部权限码（共 46 个 = 第七章矩阵实际使用的 44 个 + 预留 `user:update` 1 个 + 通配 `*` 1 个）：

   - 系统管理：`user:list`、`user:create`、`user:update`、`user:delete`、`user:assign`、`role:list`、`role:create`、`role:update`、`role:delete`、`role:assign`、`permission:list`、`permission:create`、`permission:update`、`permission:delete`
   - 业务模块：`provider:list`、`provider:create`、`provider:update`、`provider:delete`、`provider:test`；`model:list`、`model:create`、`model:update`、`model:delete`；`prompt:list`、`prompt:create`、`prompt:update`、`prompt:delete`、`prompt:publish`；`knowledge:list`、`knowledge:create`、`knowledge:update`、`knowledge:delete`、`knowledge:upload`、`knowledge:test`；`tool:list`、`tool:create`、`tool:update`、`tool:delete`、`tool:test`；`agent:list`、`agent:create`、`agent:update`、`agent:delete`、`agent:control`、`agent:publish`
   - 通配：`*`（名称：全部权限）
   （数量核对：系统管理 14 + 业务模块 31 + 通配 1 = 46 条；其中 `user:update` 为预留权限码，当前无对应用户更新接口，矩阵实际使用 44 个权限码。）

2. **角色**：
   - `admin`（管理员）：绑定权限 `*`；
   - `operator`（运营人员）：绑定业务模块的读取/创建/更新及专属动作，绑定清单：`agent:list`、`agent:create`、`agent:update`、`agent:control`、`agent:publish`、`model:list`、`provider:list`、`prompt:list`、`prompt:create`、`prompt:update`、`prompt:publish`、`knowledge:list`、`knowledge:create`、`knowledge:update`、`knowledge:upload`、`knowledge:test`、`tool:list`、`tool:update`、`tool:test`（不含任何 `:delete` 及用户/角色/权限管理权限）。
3. **账号**：`admin / 123456`，`is_superuser=True`，关联 `admin` 角色；同时创建演示账号 `operator / 123456`（`is_superuser=False`，`is_active=True`，关联 `operator` 角色），用于验收越权场景（若已存在则按 7.11.4 同步其属性）。
4. **同步机制与已有数据库升级（设计决策）**：
   - 不新增数据库表结构/迁移，但必须保证**已有数据库**在升级后也获得新权限清单与内置角色绑定，不能要求开发者手工删库重来。
   - `init_data.py` 中的 RBAC 同步逻辑不再因 `users` 表非空而跳过：权限清单按 `code` 幂等 upsert（存在则更新名称/描述，不存在则新增）；内置角色 `admin`/`operator` 不存在则补建，其权限绑定按本节清单**同步覆盖**（`admin` → `*`，`operator` → 2 中的 19 个权限码，移除旧的不符绑定）；`admin` 账号存在则确保 `is_superuser=True` 且关联 `admin` 角色；演示账号 `operator / 123456` 不存在则创建，若已存在则确保 `is_superuser=False`、`is_active=True` 且关联 `operator` 角色（与 admin 账号处理对称）。其余业务演示数据仍保持"已有数据则跳过"。
   - `bootstrap_db.py` 在现有库的**正常升级路径**（`alembic upgrade head` 成功后）也要执行一次 `init_data.py`（幂等），使 `start.bat` 启动时自动完成 RBAC 数据同步；全新库路径原本就会执行 `init_data.py`。
   - 约定内置角色（`admin`、`operator`）由种子数据管理：每次执行 `init_data.py`/启动引导都会把它们的权限绑定重置为定义值。管理员如需长期定制权限，应新建自定义角色；自定义角色与已分配的用户不受同步影响。
   - 历史遗留的旧权限记录（如旧的 `agent:*`、`knowledge:*` 行）不要求删除；如需干净库可手动删除 `chenguang.db` 后重新执行 `bootstrap_db.py`。

### 7.12 后端实现约束与建议

1. **后端无数据库表结构变更**：复用现有 5 张 RBAC 表；不新增迁移（如实现需要新增字段/表，必须先回退到需求方确认）。
2. **权限计算**：每次请求加载用户 → 其角色 → 其权限（需保证 `roles` 与 `role.permissions` 已加载或显式查询，避免异步懒加载异常），汇总为权限码集合；缓存可在后续版本考虑，本版本不缓存。
3. **鉴权与授权代码组织建议（由实现者确定细节）**：
   - 公开路径白名单 + 全局登录守卫集中在一处（如 `src/core/auth.py` / `src/core/deps.py`），并在 `src/main.py` 应用到整个应用，实现"默认需登录"；
   - 权限匹配函数与 `require_permission(code)` 依赖集中实现，复用于所有模块；依赖工厂名称/参数保持统一；
   - 401/403 使用统一异常类型或 HTTPException + 全局异常处理器，返回体格式按 7.9；
   - 各模块 `api.py` 按 7.6 矩阵为每个接口添加权限依赖；`knowledge` 上传接口现有的 `user: User = Depends(get_current_user)` 需保留/合并为权限依赖（仍需拿到 current_user 时可同时注入）。
4. **路由覆盖检查**：提供自动化测试遍历 FastAPI 应用的路由，断言：
   - 白名单外的每个路由都要求登录（或由全局守卫覆盖）；
   - 除 `/api/v1/users/me` 外，每个非公开路由都带有权限码声明（若实现无法从路由依赖元数据读取，应提供可检查的权限注册清单/标记，测试强制校验）；
   - 新增路由未声明权限时测试失败。
5. **Swagger 文档**：权限依赖尽量不影响现有接口文档描述；可在接口 summary/description 中体现权限码（可选）。
6. **不修改现有业务接口的响应结构**（除鉴权失败的 401/403 新响应外）。

### 7.13 数据流与交互时序（关键场景）

#### 7.13.1 登录与会话初始化

1. 用户打开 `/login` → 获取验证码 → 提交登录。
2. 后端校验成功返回 `{access_token}`；前端保存 token。
3. 前端调用 `GET /api/v1/users/me` 获取用户/角色/有效权限；初始化 `AuthContext`。
4. 跳转首页；菜单按权限渲染。

#### 7.13.2 页面刷新

1. 本地有 token → `AuthProvider` 调用 `GET /users/me`（期间显示加载态）。
2. 成功 → 恢复用户与权限；失败 401 → 清 token 跳 `/login`；网络错误 → 提示重试。

#### 7.13.3 越权访问

- 直接访问无权限的前端路由 → 403 页面（不请求业务数据）。
- 直接调用无权限的后端接口（curl/Postman/绕过前端）→ HTTP 403 + `{code: 403, ...}`。
- 未登录/过期调用任意受保护接口 → HTTP 401 + `{code: 401, ...}`。

#### 7.13.4 权限变更

- 管理员修改某角色权限或某用户角色 → 该用户**下一次请求**即按新权限判定（后端每次实时查库，无缓存）。
- 前端权限集合是登录会话的快照：不随路由切换重新拉取；已打开页面的菜单/按钮在**刷新页面或重新登录**后更新为新权限；在更新前若触发无权限操作，由后端 403 兜底并提示"无权限"（设计决策，见 7.10.1）。

### 7.14 非功能需求与约束

1. **兼容性**：现有前端全部页面在 `admin` 账号下功能不变；`VITE_USE_MOCK=true` 的 Mock 模式仍可正常使用（Mock 用户拥有全部权限）。
2. **性能**：单次请求增加一次用户/角色/权限查询，在本地 SQLite / 小型部署下可接受；暂不引入缓存。
3. **安全**：权限判定必须在后端执行；前端隐藏/拦截只是体验优化。401/403 响应不泄露敏感信息。
4. **运行环境**：本地免 Docker（SQLite + fakeredis）；MinIO 不可用时启动降级逻辑保持不变。
5. **代码规范**：遵循项目现有分层（api → service → repository）、类型提示与 `ResponseSchema` 包装；前端遵循 TypeScript 严格模式与 ESLint。
6. **不破坏启动脚本**：`start.bat`、`bootstrap_db.py`、`init_data.py`、`wait_ready.py` 继续可用。

### 7.15 验收标准

#### 7.15.1 后端

- [ ] 公开接口（7.7）无需 token 可正常访问；`/health` 返回 `{"status":"ok"}`。
- [ ] 除公开接口和 `/api/v1/users/me` 外的所有现有接口，**无 token 访问返回 HTTP 401** 且响应体为 `{code:401, message, data:null}`。
- [ ] 以 `*` 权限或 `is_superuser=True` 的 `admin` 账号访问全部接口成功。
- [ ] 以 `operator` 账号：
  - 访问其有权限的接口成功（如 `GET /agents`、`POST /agents`）；
  - 访问其无权限的接口返回 **HTTP 403** `{code:403, ...}`，包括：`DELETE /agents/{id}`、`GET /users/search`、`POST /roles`、`GET /permissions/search` 等；
  - 访问 `GET /users/me` 成功，返回 `is_superuser=false`、`roles` 含 `operator`、`permissions` 与其角色权限并集一致。
- [ ] 权限匹配覆盖：精确匹配、`模块:*` 通配、`*` 通配、超管放行、无权限拒绝、大小写敏感；多角色用户权限取并集。
- [ ] token 过期/非法/用户禁用 → 401；禁用用户即使 token 未过期也不可访问。
- [ ] 权限变更（给角色增删权限或给用户换角色）后下一次请求立即生效。
- [ ] 已有数据库升级验证：不删除 `chenguang.db`、重新执行 `bootstrap_db.py`（等价于 `start.bat` 启动）后，缺失的新权限被补齐，`admin` 角色拥有 `*`、`operator` 角色权限被同步为 7.11.2 定义清单，演示账号 `operator / 123456` 可用。
- [ ] 路由覆盖测试通过：无任何白名单外接口漏掉权限声明。
- [ ] 现有后端测试通过；新增权限相关单元测试/接口测试通过。

#### 7.15.2 前端

- [ ] `npm run lint`、`npm run build` 通过。
- [ ] `admin` 登录：菜单、页面、按钮与改造前一致，全部可用。
- [ ] `operator` 登录：
  - "系统管理"分组下不显示用户管理、角色管理、权限管理；API 密钥、审计日志、告警规则、系统配置按 7.10.3 仍可见；显示其有权限的业务菜单；
  - 进入 Agent/Prompt/知识库/工具等页面：创建/编辑/发布/启停/上传文档/知识库检索测试/工具测试等 operator 拥有的按钮可见；删除按钮不可见；模型页新建/编辑/删除按钮、模型供应商页连接测试/新建/编辑/删除按钮、工具页新建/删除按钮等无权限按钮按 7.10.4 隐藏；
  - 直接访问 `/system/users`、`/system/roles`、`/system/permissions` 显示 403 页面；对不具备 `agent:create` 的自定义角色访问 `/agents/create` 显示 403 页面；
  - 直接调用无权限接口收到 403 时页面给出"无权限"提示且不退登。
- [ ] token 过期或被清除后发起请求：自动跳转 `/login`，重新登录后可用。
- [ ] 刷新页面保持登录态与权限，不出现菜单闪现/误拦截。
- [ ] Mock 模式（`VITE_USE_MOCK=true`）可登录并按全部权限正常运行。

#### 7.15.3 文档与流程

- [ ] 本文档经实现者自审 + 独立审查者检查 + 需求方评审通过。
- [ ] 评审通过后提交到本地 git，并推送至远程 `github`（`https://github.com/YanHeTZ/agent-master-1217.git`）。

### 7.16 审查问题处理记录（设计决策）

| # | 审查提出的问题 | 定稿结论 | 文档位置 |
|---|---|---|---|
| 1 | 已有数据库如何获得新权限清单与 `operator` 角色同步？是否改启动链路？ | `init_data.py` 的 RBAC 同步不再因 `users` 非空跳过；`bootstrap_db.py` 正常升级路径也执行 `init_data.py`，使 `start.bat` 启动即自动同步。内置 `admin`/`operator` 角色由种子管理（每次同步覆盖绑定），自定义角色不受影响 | 7.11.4 |
| 2 | 路由切换是否重新拉取 `/users/me`？ | 不重新拉取。只在登录成功、应用初始化/刷新、重新登录时获取权限快照；权限变更后刷新/重新登录体现，期间由后端 403 兜底 | 7.10.1、7.13.4 |
| 3 | 仅有 `provider:list` 的用户点击"模型管理"菜单会进 `/models` 导致 403？ | 菜单按"`model:list` 或 `provider:list`"显示；点击去向动态决定：有 `model:list` 去 `/models`，仅有 `provider:list` 去 `/models/providers` | 7.10.3 |
| 4 | 分配角色/权限页面依赖 `role:list`、`permission:list` 下拉数据；模型新建/编辑页依赖 `provider:list` 加载供应商下拉 | 保持严格"一接口一权限码"，不放宽接口；在配套授权说明中明确：`user:assign` 配套 `role:list`，`role:assign` 配套 `permission:list`，`model:create`/`model:update` 配套 `provider:list` | 7.6.3 说明 |

> 其余实现细节由实现者在编写实施计划时确定。

---

## 八、后续规划：智能助手（本轮不实现）

> 本章节仅为路线图说明，**不构成本轮开发范围**，详细需求将在后续单独进行需求对齐并更新本 PRD。

- **定位**：在平台内提供一个面向最终用户的智能助手入口（对话式交互），与现有"Agent 管理"（面向管理者的 Agent 配置与运维）相区分。
- **当前状态**：项目内尚无智能助手相关页面、接口或数据模型；前端 `系统审计` Mock 数据中出现过"新建智能助手"字样，但不构成需求。
- **候选方向（待确认，不作为承诺）**：基于平台已配置的模型/Prompt/知识库/工具提供对话能力；对话历史记录与链路展示复用现有"对话日志"概念；是否需要多会话、流式输出、文件上传、助手配置管理、与 RBAC 权限联动（如 `assistant:*` 权限码）等均待后续对齐。
- **后续需要明确的问题**：目标用户（管理员/普通用户/外部客户）、入口位置（主导航独立菜单/悬浮入口）、与现有 Agent 的关系、权限要求、数据存储与流式协议等。
- **本轮唯一要求**：在 PRD 中保留该规划，不实现代码、不设计接口细节。

---

## 九、开发约定与规范

### 9.1 后端开发规范

**新增业务模块的标准步骤**：
1. 在 `src/modules/` 下创建模块目录
2. 创建 `model.py`（继承 `BaseModel`）
3. 创建 `schema.py`（Pydantic: XxxCreate, XxxUpdate, XxxRead）
4. 创建 `repository.py`（继承 `BaseRepository[Model]`，定义 `SEARCH_FIELDS`）
5. 创建 `service.py`（注入 Repository，实现业务逻辑）
6. 创建 `api.py`（定义路由，通过 `Depends` 注入 Service）
7. 在 `src/main.py` 中注册路由：`app.include_router(router, prefix="/api/v1")`
8. 在 `alembic/env.py` 中导入新模型
9. 执行 `alembic revision --autogenerate -m "xxx"` + `alembic upgrade head`
10. **RBAC 要求（第七章实现后生效）**：所有非公开接口必须声明权限码依赖 `Depends(require_permission("模块:动作"))`，并在 `init_data.py` 权限清单中登记对应权限码；补充路由覆盖测试，确保无接口遗漏鉴权。

**API 响应格式**（统一）：
```json
{
  "code": 200,
  "message": "success",
  "data": { ... }
}
```

**分页响应**：
```json
{
  "code": 200,
  "message": "success",
  "data": {
    "items": [...],
    "total": 100,
    "page": 1,
    "page_size": 20
  }
}
```

**业务异常**：
```python
raise BizException(code=10001, message="验证码不存在或已过期")
# 返回 HTTP 200，body: {"code": 10001, "message": "...", "data": null}
```
> 说明：登录业务错误维持上述 HTTP 200 + 业务码；RBAC 的未登录（401）与无权限（403）例外，按 7.9 返回对应 HTTP 状态码与 `{code, message, data}` 结构。

### 9.2 前端开发规范

**新增页面的标准步骤**：
1. 在 `app/src/pages/<module>/` 下创建页面组件
2. 在 `index.ts` 中导出
3. 在 `App.tsx` 中添加路由
4. 在 `DashboardLayout.tsx` 中添加导航菜单项（如需要）
5. **RBAC 要求（第七章实现后生效）**：为路由配置对应权限守卫（`RequirePermission`），菜单项配置显示条件，页面内操作按钮使用权限组件/hook 控制（见 7.10）。

**新增服务接口的标准步骤**：
1. 在 `services/api/<module>.ts` 中定义类型并实现 API 方法（或 `services/types/<module>.ts` 定义通用类型）
2. 在 `services/mock/<module>.ts` 中实现 Mock 版本
3. 在 `services/<module>.ts` 中做 Mock/API 切换导出

**文件命名**：
- 页面组件：PascalCase（`AgentList.tsx`）
- 服务文件：camelCase（`agent.ts`）
- 类型文件：camelCase（`agent.ts`）

**路径别名**：`@/` 映射到 `app/src/`

**认证与错误处理约定**：
- Token 统一由 `tokenStorage` 管理（`services/api/client.ts`），业务代码不直接操作 `localStorage` token 键。
- 403 响应不退出登录，仅提示无权限；401 响应清除登录态并跳转 `/login`（见 7.9）。

---

## 十、环境搭建与运行

### 10.1 一键启动（推荐）

直接双击项目根目录的 `start.bat`，自动完成：检查/创建 Python 虚拟环境（校验虚拟环境有效性，无效时自动重建）→ 安装后端依赖 → `bootstrap_db.py` 准备数据库 → 检查/安装前端依赖 → 启动前后端 → 等待就绪并打开浏览器。

- 前端界面：http://localhost:5173
- 后端接口：http://localhost:8080
- API 文档：http://localhost:8080/docs
- 默认账号：`admin / 123456`
- 服务已在运行时重复执行是安全的：脚本会检测到端口占用并跳过启动。
- `start.bat` 必须保持 **GBK 编码 + CRLF 换行**。

### 10.2 手动启动

**后端**（项目根目录）：

```bash
# 1. 创建并激活 Python 虚拟环境（也可使用 conda，Python 3.13+）
python -m venv .venv
.venv\Scripts\activate          # Windows；Linux/macOS 使用 source .venv/bin/activate

# 2. 安装依赖
pip install -r requirements.txt

# 3. 配置环境变量（可选，默认值可本地运行）
cp .env.example .env

# 4. 准备数据库（建表/迁移/演示数据）
python bootstrap_db.py

# 5. 启动
uvicorn src.main:app --port 8080 --reload
```

**前端**：

```bash
cd app
npm install
npm run dev          # 访问 http://localhost:5173
```

如需连接真实后端，在 `app/.env.local` 中配置：
```env
VITE_USE_MOCK=false
VITE_API_BASE=http://localhost:8080/api/v1
```

### 10.3 数据库迁移与辅助脚本

- 迁移：`alembic upgrade head`（`bootstrap_db.py` 会自动执行）
- `bootstrap_db.py`：首次无库 → 执行 `init_data.py` 建表灌演示数据 + `alembic stamp head`；有库缺 `alembic_version` → stamp；正常升级 → `alembic upgrade head`；迁移失败 → 备份旧库并重建。
- `init_data.py`：幂等写入演示数据；**RBAC 实现时需按 7.11.4 调整其同步行为**。
- `wait_ready.py`：等待前后端就绪（脚本默认超时 90 秒；`start.bat` 调用时传入 120 秒）。
- 可选真实基础设施：`docker compose -f docker/docker-compose.yaml up -d`（MySQL/Redis/MinIO）。

### 10.4 健康检查

- 后端：`GET http://localhost:8080/health` → `{"status":"ok"}`
- 前端：浏览器访问 `http://localhost:5173`

---

## 十一、关键依赖清单

### 11.1 后端（Python）

| 包 | 用途 |
|---|---|
| fastapi | Web 框架 |
| uvicorn | ASGI 服务器 |
| sqlalchemy | 异步 ORM |
| aiosqlite | SQLite 异步驱动（本地默认数据库） |
| asyncmy | MySQL 异步驱动（可选） |
| alembic | 数据库迁移 |
| pydantic / pydantic-settings | 数据校验 / 配置管理 |
| fakeredis / redis | 缓存（本地默认 fakeredis；可选真实 Redis 客户端） |
| PyJWT | JWT 编解码 |
| bcrypt | 密码加密 |
| captcha + pillow | 图片验证码生成 |
| loguru | 日志 |
| python-multipart | 表单/文件上传 |
| minio | MinIO 对象存储客户端（知识库文档） |

### 11.2 前端（Node.js）

| 包 | 用途 |
|---|---|
| react / react-dom | UI 框架 |
| react-router-dom | 路由 |
| radix-ui | 无样式 UI 原语（Shadcn 底层） |
| tailwindcss | 原子 CSS |
| lucide-react | 图标库 |
| class-variance-authority + clsx + tailwind-merge | 样式工具 |
| vite | 构建工具 |
| typescript | 类型系统 |
| eslint + typescript-eslint + eslint-plugin-react-hooks + eslint-plugin-react-refresh | 代码检查 |

---

## 十二、待实现功能清单与路线图

### 12.1 后端

| 功能 | 状态 | 说明 |
|---|---|---|
| RBAC 基础（用户/角色/权限 CRUD、认证/验证码） | ✅ 已实现 | — |
| RBAC 授权增强 | ⏳ 待实现 | 本 PRD 第七章：默认拒绝、权限码校验、401/403 规范化、种子同步 |
| Agent 管理 CRUD、版本管理、启动/停止、发布、回滚 | ✅ 已实现（CRUD 与版本相关接口） | 测试、监控、真实运行等能力可按迭代继续完善 |
| 模型管理 CRUD、供应商管理、连接测试 | ✅ 已实现 | — |
| Prompt 管理 CRUD、版本管理、发布、回滚 | ✅ 已实现 | Prompt 测试等能力后续完善 |
| 知识库管理 CRUD、配置、文档上传（MinIO）、分段管理、检索测试 | ✅ 已实现 | 重新索引、向量检索/真实 embedding 等能力后续增强 |
| 工具管理 CRUD、启用/禁用、测试 | ✅ 已实现 | 工具调用日志等后续增强 |
| 工作台数据统计 | ❌ 待实现 | 前端 UI 已存在（`pages/Dashboard.tsx` 调用 `/dashboard/stats` 等），后端接口未实现；Mock 数据仅在 Mock 模式下可用 |
| 对话日志 | ❌ 待实现 | 范围：对话列表/详情、标注、导出；前端 UI 已存在，后端接口未实现 |
| 数据统计 | ❌ 待实现 | 范围：用量统计、费用分析、效果评估；前端 UI 已存在，后端接口未实现 |
| 系统管理扩展 | ❌ 待实现 | 范围：API Key 管理、审计日志、告警规则、系统配置；前端 UI 已存在，后端接口未实现 |
| 智能助手 | ❌ 后续规划 | 见第八章，下一轮需求对齐 |

**待实现功能明细（整合 V1 第九章，按当前状态更新）：**

1. **Agent管理**：Agent CRUD、版本管理、启动/停止、发布、回滚 ✅ 已实现；测试、监控、真实运行等后续完善
2. **模型管理**：模型 CRUD、供应商管理、连接测试 ✅ 已实现
3. **Prompt管理**：Prompt CRUD、版本管理、发布、回滚 ✅ 已实现；测试能力后续完善
4. **知识库管理**：知识库 CRUD、文档上传/处理（MinIO）、配置、分段管理、检索测试 ✅ 已实现；重新索引、向量检索/真实 embedding 后续完善
5. **工具管理**：工具注册/CRUD、测试、启用/禁用 ✅ 已实现；调用日志后续完善
6. **工作台**：数据大盘统计接口 ❌ 待实现（前端 UI 已存在，Mock 仅在 Mock 模式下可用）
7. **对话日志**：对话列表/详情、标注、导出 ❌ 待实现（前端 UI 已存在，Mock 仅在 Mock 模式下可用）
8. **数据统计**：用量统计、费用分析、效果评估 ❌ 待实现（前端 UI 已存在，Mock 仅在 Mock 模式下可用）
9. **系统管理扩展**：API Key 管理、审计日志、告警规则、系统配置 ❌ 待实现（前端 UI 已存在，Mock 仅在 Mock 模式下可用）

### 12.2 前端

1. ~~**API客户端增强**：添加 Authorization header（JWT token 注入）~~ ✅ 已完成
2. ~~**登录页对接**：调用真实 `/api/v1/auth/login`，存储 token~~ ✅ 已完成
3. ~~**路由守卫**：未登录重定向到 `/login`~~ ✅ 已完成
4. 🟡 **错误处理**：统一处理 401（token 过期）→ 跳转登录：已有基础 401 跳转；待按 7.9 补齐 HTTP 401 兼容与 403 提示（不退出登录）处理
5. ~~**用户管理页对接**：`/system/users` 对接真实后端 CRUD + 分配角色 + 分页~~ ✅ 已完成
6. ~~**角色管理页对接**：`/system/roles` 对接真实后端 CRUD + 分配权限 + 分页~~ ✅ 已完成
7. ~~**权限管理页**：`/system/permissions` 完整 CRUD + 分页 + 模块分类~~ ✅ 已完成
8. ~~**业务模块页面对接**：Agent/Prompt/Knowledge/Tool 的创建、详情、版本管理页面全部使用新 API 类型~~ ✅ 已完成
9. **RBAC 前端权限控制**：AuthProvider、`getCurrentUser`、`RequirePermission`、403 页面、菜单过滤、按钮权限组件（`PermissionGate`/`usePermission`）⏳ 待实现（见第七章）
10. **表单校验**：集成 React Hook Form + Zod
11. **图表集成**：集成 Recharts 展示趋势图

---

## 十三、前端 API 接口规范

### 13.1 通用响应格式

前端已定义的完整 API 接口列表，后端实现时需遵循此规范。详见 `app/docs/10-API接口规范.md`。

通用响应格式（后端统一包装）：
```json
{
  "code": 200,
  "message": "success",
  "data": { ... }
}
```

分页响应：
```json
{
  "code": 200,
  "message": "success",
  "data": {
    "items": [...],
    "total": 100,
    "page": 1,
    "page_size": 20
  }
}
```

前端通用响应类型（`app/src/services/types/common.ts`）：
```typescript
interface ApiResponse<T> {
  code: 0          // 成功
  message: 'success'
  data: T
}

interface PaginatedResponse<T> {
  code: 0
  message: 'success'
  data: {
    items: T[]
    total: number
    page: number
    pageSize: number
    totalPages: number
  }
}
```

**注意**：前端 `apiClient` 会自动提取 `response.data`，所以后端返回 `{"code": 200, "message": "success", "data": {...}}` 即可，前端拿到的就是 `data` 部分；业务错误码（`code !== 200 && code !== 0`）会抛出 `Error`（`message` 为后端 message）。

### 13.2 认证与权限相关接口

| 接口 | 说明 |
|---|---|
| `GET /api/v1/captcha` | 获取验证码（`{key, image}`） |
| `POST /api/v1/captcha` | 校验验证码 |
| `POST /api/v1/auth/login` | 登录（返回 `{access_token, token_type}`） |
| `GET /api/v1/users/me` | 当前登录用户信息 + 角色 + 有效权限集合（字段见 7.8） |

### 13.3 错误状态码约定

| 情况 | HTTP 状态 | 响应体 |
|---|---|---|
| 业务错误（登录验证码/密码错误等） | 200 | `{"code": 10001~10004, "message": "...", "data": null}` |
| 未登录 / token 过期或非法 / 用户禁用 | 401 | `{"code": 401, "message": "...", "data": null}` |
| 已登录但无权限 | 403 | `{"code": 403, "message": "无权限访问该资源", "data": null}` |
| 服务器内部错误 | 500 | `{"code": 500, "message": "服务器内部错误", "data": null}` |

---

## 十四、设计文档索引

前端详细设计文档位于 `app/docs/`：

| 文件 | 内容 |
|------|------|
| `00-架构总览.md` | 系统架构、路由、技术栈、数据服务层设计、开发约定 |
| `01-工作台.md` | Dashboard 数据大盘设计 |
| `02-Agent管理.md` | Agent 全生命周期管理设计 |
| `03-模型管理.md` | 模型和供应商管理设计 |
| `04-Prompt管理.md` | Prompt 工程化管理设计 |
| `05-知识库管理.md` | RAG 知识库全流程设计 |
| `06-工具管理.md` | 工具注册和编排设计 |
| `07-对话日志.md` | 对话记录和链路追踪设计 |
| `08-数据统计.md` | 用量、费用、效果评估设计 |
| `09-系统管理.md` | 用户、角色、安全、审计设计 |
| `10-API接口规范.md` | 完整接口定义、Mock 层设计、切换方案 |
| `知识库文档管理使用指南.md` | 知识库文档管理使用指南 |
| `账户功能说明.md` | 账户/个人信息相关说明 |
| `布局设计说明.md` / `删除确认对话框更新说明.md` | UI 布局与交互说明 |

其他文档：`docs/PROJECT_SPEC.md`（V1 历史）、`docs/prd/PROJECT_SPEC_V2.md`（V2 增量）、`docs/ui/`（UI 原型）、`docs/design/ui/ChenguangAgentDesign.md`（UI 设计）、`docs/design/plans/`（模块化设计与实施计划，含 `rbac-plan.md`、`frontend-permission-plan.md`、`architecture-plan.md` 等 19 份）、`docs/openapi.json`、`docs/全模块更新后crud.json`。

---

## 十五、遗留风险与待确认事项

| 事项 | 说明 | 处理 |
|---|---|---|
| 远程仓库地址 | 当前主推送远程为 `github`（`https://github.com/YanHeTZ/agent-master-1217.git`）；历史 `origin` 为 Gitee | 后续提交统一推送到 `github` 远程 |
| 旧权限数据 | 现有 `chenguang.db` 可能含旧权限编码（如 `agent:*`） | `init_data.py` 幂等补齐新权限；不强制清理旧数据（见 7.11.4） |
| 前端无后端模块 | 工作台、对话日志、数据统计、系统 API 密钥/审计/告警/系统配置无真实后端（前端 UI 已存在，Mock 仅在 Mock 模式可用） | 本轮不设权限，仅登录可见；后续实现后端时再补权限码 |
| 智能助手 | 尚未有需求细节 | 见第八章，下一轮再需求对齐 |
| 知识库真实检索能力 | 后端已具备知识库/分段/检索测试接口，但向量检索、真实 embedding 等能力需后续迭代完善 | 后续版本增强 |
| 表单校验与图表 | React Hook Form + Zod、Recharts 尚未集成 | 后续版本完善 |

---

## 十六、变更记录

### 2026-12-18 — V3.0 全量 PRD 整合

- 合并 `docs/PROJECT_SPEC.md`（V1 项目说明书）与 `docs/prd/PROJECT_SPEC_V2.md`（V2 增量 PRD）为 `docs/prd/PROJECT_SPEC_V3.md`。
- 按当前代码实际状态修正 V1 中过时内容（SQLite/fakeredis 默认运行形态、业务模块已实现、前端已对接真实后端、目录结构与路由更新等）。
- 新增第七章 RBAC 模块详细需求（含 7.16 审查问题处理记录）、第八章智能助手规划章节，更新验收标准与风险项。
- 经 AI-Review-Agent 与 My-Review-Agent 并行审核，并按审查意见修订验收表述、待实现明细、种子账号同步、配套权限说明与若干事实/措辞细节后复审通过。

### 2026-12-17 — V2.0 RBAC 授权增强需求对齐

- 现状梳理：认证已可用、RBAC 基础 CRUD 已存在，授权为空白；方案选型采用方案 A（端点显式声明 + 全局默认需登录）；授权范围：接口级 + 前端菜单/按钮/路由级。
- 新增权限模型、接口权限矩阵、401/403 规范、前端权限控制、种子数据清单、验收标准、智能助手规划章节。
- 详见 `docs/prd/PROJECT_SPEC_V2.md`。

### 2026-03-20（二）— 知识库管理完整功能（MinIO + 配置 + 分段预览）

**涉及文件**：

| 文件 | 变更内容 |
|------|---------|
| `app/src/services/api/knowledge.ts` | 扩展类型：`KnowledgeBaseRead` 新增分段策略/检索策略字段；`DocumentRead` 新增 `minio_path`；新增 `KnowledgeBaseConfig`、`RetrievalTestResult` 类型；新增 `updateKnowledgeBaseConfig`、`retryDocument`、`getDocumentSegments`、`testRetrieval` 接口 |
| `app/src/services/mock/knowledge.ts` | 对应补充所有新接口的 Mock 实现 |
| `app/src/services/knowledge.ts` | 重新导出新类型和方法 |
| `app/src/pages/knowledge/Create.tsx` | 重写：左右两栏，左=基本信息+Embedding，右=分段策略+检索策略 |
| `app/src/pages/knowledge/Detail.tsx` | 重写：文档管理Tab（表格+分页+Sheet分段预览）、概览Tab、配置Tab（可编辑） |
| `app/src/pages/knowledge/Documents.tsx` | 重写：文档列表分页，"查看分段"打开 Sheet 抽屉，支持重试失败文档 |
| `app/src/pages/knowledge/Segments.tsx` | 重写：新增文档下拉过滤，支持 `document_id` 参数 |
| `app/src/pages/knowledge/Test.tsx` | 重写：左右两栏，调用真实 `testRetrieval` API |
| `app/docs/知识库后端开发流程.md` | 新增：后端完整开发流程文档（MinIO、异步分段处理、pgvector）——历史记录，该文件当前不存在 |

**新增 API 接口**：

| 接口 | 说明 |
|------|------|
| `PUT /knowledge-bases/{id}/config` | 更新分段策略/检索策略配置 |
| `POST /knowledge-bases/{kb_id}/documents/{doc_id}/retry` | 重试失败文档 |
| `GET /knowledge-bases/{kb_id}/documents/{doc_id}/segments` | 按文档查询分段 |
| `GET /knowledge-bases/{kb_id}/segments?document_id=` | 按文档过滤分段 |
| `POST /knowledge-bases/{kb_id}/retrieval-test` | 检索测试 |

### 2026-03-20 — 业务模块页面全面对接新 API 类型

**涉及文件**：

| 文件 | 变更内容 |
|------|---------|
| `app/src/pages/agent/Create.tsx` | 重写：支持创建/编辑模式，使用 snake_case 字段（`model_id`, `config.system_prompt` 等），加载已有 Agent 数据回填 |
| `app/src/pages/agent/Detail.tsx` | 重写：使用 `AgentRead` 类型，展示 `call_count_7d`/`success_rate`，内嵌版本历史列表 |
| `app/src/pages/agent/Versions.tsx` | 重写：调用真实 `getAgentVersions` + `rollbackAgent` API，支持回滚操作 |
| `app/src/pages/prompt/Create.tsx` | 重写：支持创建/编辑/发布，使用 `PromptVariableSchema` 类型，变量管理 + 预览 |
| `app/src/pages/prompt/Versions.tsx` | 重写：调用真实 `getPromptVersions` + `rollbackPrompt` API，点击版本查看内容 |
| `app/src/pages/knowledge/Create.tsx` | 重写：调用真实 `createKnowledgeBase` API，创建后跳转详情页 |
| `app/src/pages/tool/Create.tsx` | 重写：调用真实 `createTool` API，自动生成 `function_definition` |
| `app/src/pages/tool/Detail.tsx` | 重写：使用 `ToolRead` 类型，展示统计数据，支持 JSON 参数测试工具 |

**关键变化**：
- 所有页面不再引用旧 `@/services/types/` 目录下的类型，改用各模块 API 服务导出的类型
- 字段名全部改为 snake_case（`model_id`, `call_count_7d`, `success_rate`, `avg_latency` 等）
- 版本管理页面（Agent/Prompt）均支持真实回滚操作
- Tool Detail 支持 JSON 格式参数输入并调用 `testTool` API

### 2026-03-19（二）— 用户/角色/权限分页 + 权限管理完整页面

**变更内容**：

| 文件 | 变更内容 |
|------|---------|
| `app/src/components/Pagination.tsx` | 新增：通用分页组件，支持省略号、页码跳转 |
| `app/src/pages/system/Users.tsx` | 重写：加入分页（PAGE_SIZE=10），搜索时自动重置页码 |
| `app/src/pages/system/Roles.tsx` | 重写：加入分页，支持关键词搜索，编辑/删除/分配权限 |
| `app/src/pages/system/Permissions.tsx` | 新增：权限完整 CRUD 页面，含分页、模块分类标签、创建/编辑/删除弹窗 |
| `app/src/pages/system/index.ts` | 更新：导出 `SystemPermissions` |
| `app/src/App.tsx` | 更新：注册 `/system/permissions` 路由 |
| `app/src/layouts/DashboardLayout.tsx` | 更新：侧边栏加入「权限管理」菜单项 |
| `app/src/services/mock/system.ts` | 更新：新增 `getRolesPaged`、`getPermissionsPaged`、`createPermission`、`updatePermission`、`deletePermission` |
| `app/src/services/mock/data/system.ts` | 更新：新增 25 条 `mockPermissions` 数据 |

**分页组件使用方式**：
```tsx
import Pagination from '@/components/Pagination'

<Pagination page={page} total={total} pageSize={10} onChange={setPage} />
```

**权限页面功能**：
- 列表展示：ID、模块标签（颜色区分）、权限编码（code 格式）、名称、描述
- 搜索：按编码/名称关键词过滤，搜索时自动回到第 1 页
- 创建：填写编码（格式建议 `模块:操作`）、名称、描述
- 编辑：可修改名称和描述（编码不可改）
- 删除：二次确认，提示影响范围
- 统计卡片：总权限数 + 当前页前 3 个模块的权限数

### 2026-03-19 — 前端对接真实后端（认证 + 系统管理）

**涉及文件**：

| 文件 | 变更内容 |
|------|---------|
| `app/src/services/api/client.ts` | 重写：自动注入 JWT token、401 自动跳转登录、业务错误码处理 |
| `app/src/services/api/auth.ts` | 新增：对接 `/api/v1/captcha`、`/api/v1/auth/login` |
| `app/src/services/mock/auth.ts` | 新增：Mock 认证服务（前端自生成验证码） |
| `app/src/services/auth.ts` | 新增：Mock/API 切换入口 |
| `app/src/services/api/system.ts` | 重写：对接真实后端用户/角色/权限 CRUD 接口 |
| `app/src/services/system.ts` | 更新：导出真实后端类型 |
| `app/src/components/AuthGuard.tsx` | 新增：路由守卫，未登录跳转 `/login` |
| `app/src/App.tsx` | 更新：所有受保护路由包裹 `AuthGuard` |
| `app/src/pages/Login.tsx` | 重写：对接真实验证码图片 + 登录接口，Mock 模式兼容 |
| `app/src/pages/system/Users.tsx` | 重写：支持真实后端分页搜索、创建用户、分配角色 |
| `app/src/pages/system/Roles.tsx` | 重写：支持真实后端 CRUD、分配权限 |
| `app/src/layouts/DashboardLayout.tsx` | 更新：退出登录调用 `authService.logout()` |

**接口对应关系**：

| 功能 | 前端调用 | 后端接口 |
|------|---------|---------|
| 获取验证码 | `authService.getCaptcha()` | `GET /api/v1/captcha` |
| 用户登录 | `authService.login(...)` | `POST /api/v1/auth/login` |
| 用户列表（分页） | `apiSystemService.getUsers(...)` | `GET /api/v1/users/search` |
| 创建用户 | `apiSystemService.createUser(...)` | `POST /api/v1/users` |
| 删除用户 | `apiSystemService.deleteUser(id)` | `DELETE /api/v1/users/{id}` |
| 分配用户角色 | `apiSystemService.assignUserRoles(...)` | `PUT /api/v1/users/{id}/roles` |
| 角色列表 | `apiSystemService.getRoles()` | `GET /api/v1/roles/` |
| 创建角色 | `apiSystemService.createRole(...)` | `POST /api/v1/roles` |
| 更新角色 | `apiSystemService.updateRole(...)` | `PUT /api/v1/roles/{id}` |
| 删除角色 | `apiSystemService.deleteRole(id)` | `DELETE /api/v1/roles/{id}` |
| 分配角色权限 | `apiSystemService.assignRolePermissions(...)` | `PUT /api/v1/roles/{id}/permissions` |
| 权限列表 | `apiSystemService.getPermissions()` | `GET /api/v1/permissions/` |
| 创建权限 | `apiSystemService.createPermission(...)` | `POST /api/v1/permissions` |
| 更新权限 | `apiSystemService.updatePermission(...)` | `PUT /api/v1/permissions/{id}` |
| 删除权限 | `apiSystemService.deletePermission(id)` | `DELETE /api/v1/permissions/{id}` |

**切换到真实后端**：
```bash
cd app
# 历史命令（当前 API 前缀已为 /api/v1，见 5.2 / 10.2）
VITE_USE_MOCK=false VITE_API_BASE=http://localhost:8080/api npm run dev
```

### 2026-03-19 之前 — 早期基线

- RBAC 模块基础功能完成（用户/角色/权限模型与 CRUD、认证/验证码、JWT）
- 前端项目结构、Mock 数据层、业务模块页面 UI 原型与 CRUD 功能页面
- 后端业务模块（供应商/模型/Prompt/知识库/工具/Agent）CRUD 接口实现

---

## 附录 A：文档整合说明（V1、V2 → V3）

| 项目 | V1 `docs/PROJECT_SPEC.md` | V2 `docs/prd/PROJECT_SPEC_V2.md` | V3（本文档） |
|------|---------------------------|----------------------------------|--------------|
| 定位 | 项目说明书（增量前基线） | 增量 PRD（RBAC 授权 + 智能助手规划） | **全量 PRD**：V1 既有内容 + V2 新增需求 |
| 数据库/缓存 | MySQL + Redis | SQLite + fakeredis（本地免 Docker）；可选真实服务 | SQLite + fakeredis 默认；可选 MySQL/Redis/MinIO（已统一） |
| 业务模块状态 | 待实现 | 已实现 CRUD（Agent/模型/供应商/Prompt/知识库/工具） | 已实现（已统一） |
| 认证/RBAC | 认证与基础 CRUD 已实现 | 认证已可用，授权空白——本次重点 | 现状基线 + 第七章完整 RBAC 授权需求 |
| 权限体系 | 未涉及 | 权限编码、接口权限矩阵、默认拒绝、401/403、前端权限控制、种子清单、验收标准 | 已整合进第七章，并作为开发规范/验收标准 |
| 智能助手 | 未涉及 | 后续规划章节 | 第八章 |
| 历史变更记录 | 完整记录 | 无 | 保留完整历史并追加 V2/V3 记录 |
| 远程仓库说明 | 无 | Gitee/GitHub 待确认 | 更新为当前 `github` 远程 |
