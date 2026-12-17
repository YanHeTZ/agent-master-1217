# 知识库模块实施计划（Knowledge Plan）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 本仓库本轮**只产出设计文档，不编写代码**。

**Goal:** 为 `/api/v1/knowledge-bases` 全部 15 个接口按 PRD 权限矩阵挂载授权，使知识库、文档、分段的生命周期操作及检索测试受 `knowledge:*` 权限码控制；在保留上传接口现有当前用户注入的前提下完成权限接入；前端知识库页面按权限隐藏上传、删除、重试、分段编辑、配置修改、检索测试等操作。

**Architecture:** `knowledge` 模块保持 `model/schema/repository/service/api` 结构，三级数据模型 `knowledge_bases → documents → segments`，文档原件存 MinIO（启动降级逻辑保持不变；删除文档的 MinIO 清理当前无容错）。接口挂载按 2.1 矩阵逐个 `require_permission("模块:动作")`（上传接口同时保留 `Depends(get_current_user)` 以获取上传人）；所有业务逻辑与响应结构不变。前端路由 `/knowledge`、`/knowledge/:id`、`/knowledge/:id/documents`、`/knowledge/:id/segments`、`/knowledge/:id/test` 挂 `knowledge:list`，`/knowledge/create` 挂 `knowledge:create`；页面内操作按钮按 PRD 6.7.4 映射隐藏。

**Tech Stack:** FastAPI（`UploadFile`、`BackgroundTasks`）、SQLAlchemy 2.0 async、Pydantic v2、MinIO 客户端、pytest + pytest-asyncio；前端 React 19 + TypeScript。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（V2.0，2026-12-17）第 6.3.7、6.7.2、6.7.4、6.8.2、9.1 节

**Related Plans:** `rbac-plan.md`、`frontend-permission-plan.md`、`database-design-plan.md`、`ui-design-plan.md`、`seed-data-plan.md`。

## Global Constraints

- 复用现有 `knowledge_bases`、`documents`、`segments` 表与 Schema，不新增/修改表结构或迁移；不改变接口路径、方法、响应结构。
- 权限矩阵严格按 PRD 6.3.7（15 个接口）：`knowledge:list`、`knowledge:create`、`knowledge:update`、`knowledge:delete`、`knowledge:upload`、`knowledge:test`。
- 上传接口 `POST /knowledge-bases/{kb_id}/documents` 挂 `knowledge:upload`，并保留现有 `user: User = Depends(get_current_user)` 注入（`uploaded_by = str(user.id)` 现有行为不变）。
- 分段与文档的重试/编辑/配置/知识库基本信息更新共用 `knowledge:update`；所有删除类操作（知识库、文档、分段）共用 `knowledge:delete`；检索测试 `POST /knowledge-bases/{kb_id}/retrieval-test` 需 `knowledge:test`。
- `operator` 拥有 `knowledge:list`、`knowledge:create`、`knowledge:update`、`knowledge:upload`、`knowledge:test`，**不含 `knowledge:delete`**。
- 前端页面路由 `/knowledge/:id/test` 守卫为 `knowledge:list`（PRD 6.7.2），但页面内“执行检索测试”按钮/请求需 `knowledge:test`；仅有 `knowledge:list` 的用户可进入测试页但执行操作被隐藏/403。
- MinIO 不可用时保持现有启动降级与上传错误处理；**现状**：删除文档时直接调用 `delete_object`（无 try/except，MinIO 不可用会抛异常），删除知识库不调用 MinIO 清理；本轮不改造存储逻辑。

## Review Focus

1. 上传接口的权限依赖与当前用户依赖并存：`require_permission("knowledge:upload")` 与 `get_current_user` 必须同时生效；无 `knowledge:upload` 时拒绝发生在读取文件/写入 MinIO 之前（用例 KN-05）。
2. 路由顺序：`/{kb_id}` 与 `/{kb_id}/documents`、`/{kb_id}/segments` 等静态子路径与参数路径共存；确保不因路径匹配导致权限依赖挂错接口（路由覆盖测试逐接口断言）。
3. `GET /knowledge-bases/{kb_id}/documents` 返回 `DocumentRead.uploaded_at` 取自 `documents.created_at`；权限改造不得改变该映射（用例 KN-07）。
4. 删除知识库/文档/分段：无 `knowledge:delete` 的 `operator` 返回 403；有权限删除时，数据库子记录级联依赖外键配置（SQLite 当前未显式启用 `PRAGMA foreign_keys=ON`，见 `database-design-plan.md`），删除文档会调用 MinIO `delete_object` 且当前无异常吞错（MinIO 不可用会抛异常），删除知识库不调用 MinIO 清理（用例 KN-10、KN-11）。
5. 检索测试：仅有 `knowledge:list` 的自定义角色可打开测试页路由，但调用 `POST .../retrieval-test` 必须 403；`operator`（含 `knowledge:test`）可用（用例 KN-12）。

---

## 一、现状与范围

### 1.1 现状

| 文件 | 现状 |
|---|---|
| `src/modules/knowledge/model.py` | `KnowledgeBase`（状态、统计、embedding、分段/检索配置等）、`Document`（`knowledge_base_id` FK CASCADE、文件名/类型/大小/minio_path/状态/统计/错误/上传者/处理时间）、`Segment`（`knowledge_base_id` + `document_id` FK CASCADE、position、content、字数/token/命中数） |
| `src/modules/knowledge/schema.py` | 知识库创建/更新/配置更新/Read、`DocumentRead`（`uploaded_at` 来自 `created_at`）、`SegmentRead`/`SegmentUpdate`、检索测试请求/结果 |
| `src/modules/knowledge/api.py` | 15 个接口；仅上传接口使用 `Depends(get_current_user)`；其余未挂登录/权限依赖 |
| `src/modules/knowledge/service.py` | 知识库 CRUD/配置、上传（校验类型、MinIO 上传、后台处理）、文档列表/删除（MinIO 清理）/重试（仅 failed）、分段列表/编辑/删除、检索测试（模拟/现有逻辑） |
| 前端 | `app/src/pages/knowledge/List.tsx`、`Create.tsx`、`Detail.tsx`、`Documents.tsx`、`Segments.tsx`、`Test.tsx` 无权限控制；`services/api/knowledge.ts` 已封装 |

### 1.2 本轮范围

- 后端：知识库 15 个接口挂权限依赖；上传接口保留当前用户注入；不改业务逻辑。
- 前端：知识库各路由守卫、页面内上传/重试/编辑/删除/测试按钮权限、403 提示。
- 原型：`docs/ui/v5_kb.html` 权限视角（operator 视角：删除隐藏，上传/编辑/测试可见）。
- 测试：权限矩阵、文档/分段删除行为（mock MinIO、外键配置确认）、MinIO 现状回归。

---

## 二、设计

### 2.1 接口与权限矩阵（PRD 6.3.7）

| 方法 | 路径 | 权限码 | 说明 |
|---|---|---|---|
| POST | `/api/v1/knowledge-bases` | `knowledge:create` | 创建知识库 |
| GET | `/api/v1/knowledge-bases` | `knowledge:list` | 知识库分页列表 |
| GET | `/api/v1/knowledge-bases/{kb_id}` | `knowledge:list` | 知识库详情 |
| PUT | `/api/v1/knowledge-bases/{kb_id}` | `knowledge:update` | 更新知识库基本信息 |
| PUT | `/api/v1/knowledge-bases/{kb_id}/config` | `knowledge:update` | 更新分段/检索配置 |
| DELETE | `/api/v1/knowledge-bases/{kb_id}` | `knowledge:delete` | 删除知识库（ORM 声明级联文档/分段，外键前提见数据库计划） |
| POST | `/api/v1/knowledge-bases/{kb_id}/documents` | `knowledge:upload` | 上传文档（保留 `get_current_user`） |
| GET | `/api/v1/knowledge-bases/{kb_id}/documents` | `knowledge:list` | 文档分页列表 |
| DELETE | `/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}` | `knowledge:delete` | 删除文档（ORM 声明级联分段 + MinIO 清理，外键前提见数据库计划） |
| POST | `/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/retry` | `knowledge:update` | 重试失败文档（后台处理） |
| GET | `/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/segments` | `knowledge:list` | 文档分段列表 |
| GET | `/api/v1/knowledge-bases/{kb_id}/segments` | `knowledge:list` | 分段列表 |
| PUT | `/api/v1/knowledge-bases/{kb_id}/segments/{seg_id}` | `knowledge:update` | 编辑分段内容 |
| DELETE | `/api/v1/knowledge-bases/{kb_id}/segments/{seg_id}` | `knowledge:delete` | 删除分段 |
| POST | `/api/v1/knowledge-bases/{kb_id}/retrieval-test` | `knowledge:test` | 检索测试 |

### 2.2 数据模型

**概念模型（局部类图）**

```mermaid
classDiagram
    class KnowledgeBase {
        +int id
        +string name
        +string status
        +int documentCount
        +int segmentCount
        +string embeddingModel
        +string chunkMethod
        +int chunkSize
        +int chunkOverlap
        +string retrievalStrategy
        +int topK
        +float similarityThreshold
        +string createdBy
    }
    class Document {
        +int id
        +int knowledgeBaseId
        +string fileName
        +string fileType
        +string fileSize
        +string minioPath
        +string status
        +int segmentCount
        +int wordCount
        +string errorMessage
        +string uploadedBy
        +datetime processedAt
    }
    class Segment {
        +int id
        +int knowledgeBaseId
        +int documentId
        +int position
        +text content
        +int wordCount
        +int tokenCount
        +int hitCount
    }
    KnowledgeBase "1" --> "*" Document : 包含
    Document "1" --> "*" Segment : 切分
    KnowledgeBase "1" --> "*" Segment : 冗余归属
```

**物理模型**：`knowledge_bases`、`documents`、`segments` 字段、删除行为（依赖数据库外键配置，见 `database-design-plan.md` 第六章提醒）、配置默认值与校验范围见 `database-design-plan.md` 4.10~4.12 节；本轮无表结构变更。文档原件存 MinIO，`minio_path` 为对象路径。

**状态枚举（沿用现有）**：知识库 `empty/indexing/ready/error`；文档 `pending/processing/completed/failed`；分段配置 `chunk_method` 为 `fixed/sentence/paragraph`，`retrieval_strategy` 为 `vector/fulltext/hybrid`。

### 2.3 前端路由与按钮权限

| 路由/位置 | 元素 | 所需权限 | 无权限表现 |
|---|---|---|---|
| `/knowledge`、`/knowledge/:id`、`/knowledge/:id/documents`、`/knowledge/:id/segments`、`/knowledge/:id/test` | 页面访问 | `knowledge:list` | 403 页 |
| `/knowledge/create` | 页面访问 / 新建按钮 | `knowledge:create` | 路由 403；列表新建按钮隐藏 |
| 知识库列表/详情 | 编辑基本信息/分段配置 | `knowledge:update` | 隐藏 |
| 知识库列表/详情 | 删除知识库/确认 | `knowledge:delete` | 隐藏 |
| 文档页 | 上传文档 | `knowledge:upload` | 隐藏 |
| 文档页 | 重试失败文档 | `knowledge:update` | 隐藏 |
| 文档页 | 删除文档/确认 | `knowledge:delete` | 隐藏 |
| 分段页 | 编辑分段/保存 | `knowledge:update` | 隐藏 |
| 分段页 | 删除分段/确认 | `knowledge:delete` | 隐藏 |
| 检索测试页 | 执行检索测试 | `knowledge:test` | 隐藏按钮或提示无权限；接口 403 |

- 原型：`docs/ui/v5_kb.html`（operator 视角：新建/编辑/上传/重试/测试可见，删除隐藏）。
- 页面中若用户仅有 `knowledge:list`：页面只读正常展示，所有写/测试按钮隐藏；直接触发接口收到 403 时提示“无权限访问该资源”，不退登。

### 2.4 错误与边界

- 401/403 统一格式见 `rbac-plan.md`；业务错误保持现有 HTTP 200 + 业务码（43001 知识库不存在、43002 文档不存在/不支持类型、43003 分段不存在、43011 仅失败文档可重试等）。
- 上传文件类型校验、大小与类型转换保持现状；无权限 403 时不得读取/存储文件。
- 删除文档时 MinIO 清理失败当前会抛异常并导致接口失败（现状，无 try/except）；删除知识库不调用 MinIO 清理；数据库侧删除行为取决于 SQLite 外键是否启用（见数据库计划）。本轮不改造这些行为。

---

## 三、任务分解

### Task 1: 后端知识库接口权限接入

**Files:**
- Modify: `src/modules/knowledge/api.py`
- Reference: `src/modules/knowledge/service.py`、`schema.py`（不改）
- Test: `test/test_rbac_knowledge.py`（或并入 `test/test_rbac_api.py`）

**Interfaces:**
- Consumes: `rbac-plan.md::require_permission(code: str) -> Callable`、`src/core/deps.py::get_current_user`。
- Produces: 15 个知识库接口按 2.1 挂载权限依赖；上传接口同时保留 `user=Depends(get_current_user)`；路径/响应模型不变。

- [ ] **Step 1: 挂载权限依赖**
  按 2.1 逐接口挂载：创建 `knowledge:create`；所有 GET → `knowledge:list`；基本信息/配置/重试/分段编辑 → `knowledge:update`；所有 DELETE → `knowledge:delete`；上传 → `knowledge:upload`（保留 `user: User = Depends(get_current_user)`）；检索测试 → `knowledge:test`。
- [ ] **Step 2: 确认路由顺序与依赖不冲突**
  确认参数化 `/{kb_id}` 与静态子路径注册顺序与现有行为一致；上传接口同时注入 `User` 与权限依赖时复用同一请求用户对象（守卫已加载）。
- [ ] **Step 3: 编写并运行测试**
  运行 `pytest test/test_rbac_knowledge.py -v`，用例 KN-01~KN-14 全部通过（见下表）。

| 用例 ID | 场景 | 预期 |
|---|---|---|
| KN-01 | 无 token 访问 `GET /knowledge-bases` | HTTP 401，`code=401` |
| KN-02 | `admin` 访问全部 15 个接口 | 全部成功（按业务前置条件准备数据） |
| KN-03 | `operator`：创建知识库、更新基本信息/配置、上传文档、重试文档、编辑分段、检索测试成功；删除知识库/文档/分段均 403 | 符合 |
| KN-04 | 自定义角色仅含 `knowledge:list`：全部 GET 成功，其他接口 403 | 符合 |
| KN-05 | 无 `knowledge:upload` 调用上传接口 | HTTP 403；未创建文档记录、未调用 MinIO 上传 |
| KN-06 | 上传接口上传人字段 `uploaded_by` | 等于当前登录用户 id 字符串（现有 `str(user.id)` 行为不变） |
| KN-07 | `GET /knowledge-bases/{kb_id}/documents` 返回 `uploaded_at` | 等于数据库 `documents.created_at`（别名映射不变） |
| KN-08 | 自定义角色含 `knowledge:update` 不含 `knowledge:upload`：重试/配置/编辑分段成功，上传 403 | 符合 |
| KN-09 | 自定义角色含 `knowledge:test` 不含 `knowledge:update`：检索测试成功，重试/配置/编辑分段 403 | 符合 |
| KN-10 | `operator` 删除知识库/文档/分段 | 均 HTTP 403，数据未变化 |
| KN-11 | 有权限删除知识库/文档（mock MinIO 客户端；外键启用场景） | 删除知识库：接口成功，子记录在测试库启用 `PRAGMA foreign_keys=ON` 时级联删除（未启用时记录现状）；删除文档：mock `delete_object` 被调用且记录删除；MinIO 抛异常时当前实现返回异常（记录现状，不要求吞错） |
| KN-12 | 仅 `knowledge:list` 用户访问检索测试接口 | HTTP 403 |
| KN-13 | 重试非 failed 状态文档 | 业务错误 `43011`（HTTP 200），状态未变 |
| KN-14 | 权限移除后下一次请求调用分段编辑接口 | 立即 HTTP 403（无缓存） |

### Task 2: 前端知识库页面路由与按钮权限

**Files:**
- Modify: `app/src/App.tsx`、`app/src/pages/knowledge/List.tsx`、`Create.tsx`、`Detail.tsx`、`Documents.tsx`、`Segments.tsx`、`Test.tsx`
- Reference: `docs/ui/v5_kb.html`、PRD 6.7.2、6.7.4
- Test: `npm run lint`、`npm run build` + 手工验收

**Interfaces:**
- Consumes: `RequirePermission`、`PermissionGate`、`usePermission()`、`apiKnowledgeService`。
- Produces: 路由 `/knowledge`、`/knowledge/:id`、`/knowledge/:id/documents`、`/knowledge/:id/segments`、`/knowledge/:id/test`→`knowledge:list`；`/knowledge/create`→`knowledge:create`；按钮显隐按 2.3。

- [ ] **Step 1: 路由守卫**
  `App.tsx` 按 2.3 包裹知识库全部相关路由；`Create.tsx`/`Detail.tsx` 如共用组件按路由区分权限。
- [ ] **Step 2: 按钮权限**
  新建知识库 `knowledge:create`；编辑基本信息/分段配置/重试/分段编辑 `knowledge:update`；删除知识库/文档/分段 `knowledge:delete`；上传文档 `knowledge:upload`；检索测试执行 `knowledge:test`；全部 `PermissionGate` 控制。
- [ ] **Step 3: 403 处理**
  操作返回 403 时提示“无权限访问该资源”，保持登录态；上传失败/重试失败展示 `message`。
- [ ] **Step 4: 验证**
  `cd app && npm run lint`、`cd app && npm run build` 通过；以 `admin`、`operator`、仅 `knowledge:list` 自定义角色手工验收。

---

## 四、验收标准

- [ ] 知识库 15 个接口权限矩阵与 PRD 6.3.7 一致；`operator` 可创建/更新/上传/测试，不可删除。
- [ ] 上传接口保留当前用户注入与原有上传逻辑；无权限时不读取文件/不写入存储。
- [ ] 知识库 CRUD、文档上传/删除/重试、分段编辑/删除、检索测试行为与响应结构不变。
- [ ] 前端知识库路由与按钮权限符合 PRD 6.7.2/6.7.4；403 提示不退登。
- [ ] 测试用例 KN-01~KN-14 通过；`npm run lint` / `npm run build` 通过。

---

## 五、风险与依赖

| 风险/依赖 | 说明 | 应对 |
|---|---|---|
| 上传接口双依赖 | 权限依赖与 `get_current_user` 同时存在 | 权限依赖与用户注入均通过 FastAPI 依赖缓存复用；测试 KN-05/KN-06 固化 |
| MinIO 不可用 | 启动阶段 `ensure_bucket_exists` 失败有降级日志；上传与删除文档调用 MinIO 无容错，当前会抛异常 | 测试使用 mock MinIO 客户端验证删除路径；不改生产降级/容错逻辑，作为遗留风险记录 |
| 文件上传鉴权边界 | 403 必须发生在读取文件内容之前 | 权限依赖挂路由装饰器，FastAPI 在进入处理函数前解析依赖；测试用无权限请求确认不产生存储副作用 |
| 检索测试为现有模拟逻辑 | 本轮不改业务语义 | 仅控制权限与页面按钮展示 |
| `knowledge:test` 与页面路由权限差异 | 测试页路由 `knowledge:list`、执行接口 `knowledge:test` | 页面按钮/请求按 `knowledge:test` 控制并处理 403；测试 KN-12 |
