# 数据库设计实施计划（Database Design Plan）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 本仓库本轮**只产出设计文档，不编写代码**；本计划中的表结构为**现状固化与确认**，RBAC 增强不新增/修改任何表结构或迁移。

**Goal:** 固化辰光 Agent 平台的数据库设计：以**概念模型（类图）**描述业务实体及其关系，以**物理模型（ER 模型 + 字段字典）**描述 15 张表的列、类型、主外键、约束与索引，作为各模块计划与后续实施的唯一数据依据。

**Architecture:** 后端使用 SQLAlchemy 2.0 async + SQLite（`sqlite+aiosqlite:///./chenguang.db`，可选 MySQL）；所有业务表继承 `BaseModel`（`id`、`created_at`、`updated_at`）；用户—角色—权限为 N:M 关联；Agent/Prompt 以主表 + 版本快照表管理版本；知识库为 知识库 → 文档 → 分段 三级结构；数据库只保存结构化元数据与关系，文件二进制存放在 MinIO，验证码存放在 fakeredis。

**Tech Stack:** SQLite（本地默认）/ MySQL（可选）、SQLAlchemy 2.0 Declarative + `Mapped`/`mapped_column`、Alembic 迁移、Pydantic v2 Schema。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（V2.0，2026-12-17）

**Related Plans:** `docs/design/plans/architecture-plan.md`、`rbac-plan.md`、`seed-data-plan.md` 及各业务模块计划。

## Global Constraints

- **RBAC 不新增数据库表结构/迁移**（PRD 6.9.1）：复用现有 `users`、`roles`、`permissions`、`user_roles`、`role_permissions` 5 张表；如实现确需新增字段/表，必须先回退需求方确认。
- 所有业务表统一包含 `id`（BIGINT 主键自增；SQLite 用 `BigInteger().with_variant(Integer, "sqlite")` 以获得自增）、`created_at`、`updated_at`（数据库 `now()` 默认，更新时 `onupdate`）。
- 关联表 `user_roles`、`role_permissions` 使用复合主键，天然防重复；外键统一 `ondelete="CASCADE"`（`agents.model_id` 为 `SET NULL`）。
- 权限码 `permissions.code`、角色码 `roles.code`、用户名 `users.username`、邮箱 `users.email`、模型标识 `models.model_id`、工具名 `tools.name` 唯一。
- 本版本不新增对话历史、统计、审计、智能助手相关表（这些模块无真实后端或不在本轮范围）。
- 字段命名 snake_case，表名复数小写；字段含义、默认值、可空性以本计划字段字典为准。

## Review Focus

1. `documents` 表没有 `uploaded_at` 列，接口响应 `DocumentRead.uploaded_at` 来自 `created_at` 别名；若实现方误以为存在该列会写错查询（测试用例：文档列表/详情返回 `uploaded_at` 等于数据库 `created_at`）。
2. 关联表 `user_roles`/`role_permissions` 没有 `id`/`created_at`/`updated_at`（不继承 `BaseModel`）；批量替换角色/权限时若使用 ORM 删除级联不当会误删角色或权限本体（测试用例：重新分配角色/权限后 `users`/`roles`/`permissions` 行数不变）。
3. 删除供应商/模型时的 `ON DELETE CASCADE` 与 `SET NULL` 仅为 ORM 声明；当前 SQLite 连接未显式启用 `PRAGMA foreign_keys=ON`，SQLite 默认不强制外键，且 provider/model 等删除使用 `BaseRepository.delete_by_id`（核心 DELETE 语句，依赖数据库外键）→ 在默认 SQLite 下删除供应商**不会**级联删除关联模型、删除模型**不会**自动置空 `agents.model_id`（现状需在实施阶段确认/启用外键后验证，不能默认级联已生效）。
4. SQLite 对 `JSON`、`Numeric`、大小写排序的处理与 MySQL 不同（JSON 在 SQLite 存为 TEXT）；`models.capabilities` 实际是逗号分隔字符串而非 JSON 列，Schema 才转换为 `list[str]`（测试用例：模型详情 `capabilities` 列表与库中字符串互转正确）。
5. 删除知识库/文档时的级联依赖数据库外键配置（SQLite 默认未启用外键，见上条）；且当前 `KnowledgeService.delete_document` 直接调用 MinIO `delete_object`，**无 try/except 容错**，MinIO 不可用时删除文档会抛异常（接口 500），删除知识库（`delete_kb`）则不调用 MinIO 清理。测试需在 mock MinIO 客户端与外键确认/启用的前提下验证删除路径，不假设“清理失败仍成功”。

---

## 一、设计范围与总体约定

### 1.1 概念模型 vs 物理模型

- **概念模型（类图）**：面向业务，描述实体、核心属性与实体间业务关系（含不落库的逻辑引用），用于需求与设计评审。
- **物理模型（ER 模型 + 字段字典）**：面向实现，描述 15 张表的列、数据类型、可空性、默认值、主键、外键、唯一约束与删除行为，与 `src/modules/*/model.py` 一一对应。
- 本轮 RBAC 授权增强**不改变任何物理表结构**；仅 `permissions`、`roles`、`user_roles`、`role_permissions` 与 `users`（admin 超管/启用状态修正、operator 演示账号创建）的**数据内容**由种子数据同步更新（见 `seed-data-plan.md`）。

### 1.2 模块 — 表映射

| 后端模块 | 相关表 | 本轮 RBAC 改动 |
|---|---|---|
| `auth` | `users`（读取/更新 `last_login`） | 仅接口鉴权行为，无表变更 |
| `captcha` | 无（fakeredis） | 无 |
| `user` | `users`、`user_roles`、`roles` | 权限数据同步，无表变更 |
| `role` | `roles`、`role_permissions`、`permissions` | 权限数据同步，无表变更 |
| `permission` | `permissions` | 权限清单数据同步，无表变更 |
| `provider` | `model_providers` | 无 |
| `model` | `models`（FK→`model_providers`） | 无 |
| `prompt` | `prompts`、`prompt_versions` | 无 |
| `knowledge` | `knowledge_bases`、`documents`、`segments`（文件存 MinIO） | 无 |
| `tool` | `tools` | 无 |
| `agent` | `agents`、`agent_versions`（FK→`models`） | 无 |
| 对话日志/数据统计/系统扩展页/智能助手 | 无（前端 Mock/规划） | 无 |

### 1.3 SQLite 与 MySQL 兼容要点

| 项 | SQLite（默认） | MySQL（可选） |
|---|---|---|
| 主键自增 | 主键列使用 `INTEGER`（`BigInteger().with_variant(Integer, "sqlite")`） | `BIGINT AUTO_INCREMENT` |
| `JSON` 列 | 以 TEXT 形式持久化 | 原生 JSON |
| `Numeric(10,6)` / `Numeric(5,2)` | 以数值亲和存储 | DECIMAL |
| `DateTime` | DATETIME 文本；`server_default=func.now()` | DATETIME |
| 唯一索引 | 与 MySQL 相同（`unique=True`、`index=True`） | 相同 |
| 外键约束 | 由 ORM 关系与 `ondelete` 声明；**当前代码未显式启用 `PRAGMA foreign_keys=ON`**，SQLite 默认不强制外键，`ON DELETE CASCADE/SET NULL` 可能不生效（现状未验证；实施阶段需确认或启用） | InnoDB 外键生效 |

---

## 二、概念模型（类图）

> 下列关系为业务关系。标注「逻辑引用」的关系不建立数据库外键，仅以字段值引用（字符串用户名或 JSON 内 ID 列表）。

```mermaid
classDiagram
    direction LR

    class User {
        +int id
        +string username
        +string email
        +string hashedPassword
        +bool isActive
        +bool isSuperuser
        +datetime lastLogin
    }

    class Role {
        +int id
        +string code
        +string name
        +string description
    }

    class Permission {
        +int id
        +string code
        +string name
        +string description
    }

    class ModelProvider {
        +int id
        +string name
        +string type
        +string status
        +string endpoint
        +string apiKey
        +string description
    }

    class LLMModel {
        +int id
        +string name
        +string modelId
        +int providerId
        +string capabilities
        +int contextLength
        +string status
        +decimal inputPrice
        +decimal outputPrice
        +string currency
        +bool isDefault
    }

    class Agent {
        +int id
        +string name
        +string type
        +string status
        +int modelId
        +json config
        +string version
        +float successRate
        +int callCount7d
        +string createdBy
    }

    class AgentVersion {
        +int id
        +int agentId
        +string version
        +json config
        +string changelog
        +bool isCurrent
        +string publishedBy
        +datetime publishedAt
    }

    class Prompt {
        +int id
        +string name
        +string category
        +json tags
        +text content
        +json variables
        +string version
        +string status
        +string createdBy
    }

    class PromptVersion {
        +int id
        +int promptId
        +string version
        +text content
        +string changelog
        +bool isCurrent
        +string publishedBy
        +datetime publishedAt
    }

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

    class Tool {
        +int id
        +string name
        +string type
        +string status
        +json config
        +json functionDefinition
        +int callCount7d
        +float successRate
        +int avgLatency
        +string createdBy
    }

    User "1" --> "*" Role : user_roles (N:M 拥有)
    Role "*" --> "*" Permission : role_permissions (N:M 绑定)
    ModelProvider "1" --> "*" LLMModel : 提供模型
    LLMModel "0..1" --> "*" Agent : 被选用 (SET NULL)
    Prompt "1" --> "*" PromptVersion : 版本快照
    Agent "1" --> "*" AgentVersion : 版本快照
    KnowledgeBase "1" --> "*" Document : 包含文档
    Document "1" --> "*" Segment : 切分为分段
    KnowledgeBase "1" --> "*" Segment : 冗余归属
    Agent ..> Prompt : 逻辑引用 promptTemplateId
    Agent ..> KnowledgeBase : 逻辑引用 knowledgeBaseIds
    Agent ..> Tool : 逻辑引用 toolIds
    Prompt ..> User : createdBy 逻辑引用 username
    KnowledgeBase ..> User : createdBy 逻辑引用 username
    Tool ..> User : createdBy 逻辑引用 username
    Agent ..> User : createdBy 逻辑引用 username
    Document ..> User : uploadedBy 逻辑引用 user.id 字符串
```

### 2.1 关键业务规则（概念层）

1. **用户与权限**：用户可拥有多个角色，角色可绑定多个权限；用户有效权限集合 = 所有角色权限码并集（PRD 6.2.3）。`User.is_superuser=True` 绕过权限判定，但不是数据库特权。
2. **模型与 Agent**：一个供应商下有多个模型；一个模型可被多个 Agent 选用（`agents.model_id` 可空）。删除模型不删除 Agent，仅将 `model_id` 置空。
3. **版本快照**：`prompts`/`agents` 主表保持"当前版本"字段（`version`、`status` 等），每次发布在 `prompt_versions`/`agent_versions` 写入快照并将同父记录中其余快照 `is_current` 置为 False；回滚切换 `is_current` 并同步主表。
4. **知识库层级**：`knowledge_bases` 1:N `documents` 1:N `segments`；`segments.knowledge_base_id` 为冗余归属字段（便于按知识库直接检索分段），与 `documents.knowledge_base_id` 保持一致。`knowledge_bases.document_count`/`segment_count` 为统计冗余字段；`documents.segment_count` 亦为统计字段。
5. **文件存储**：文档原件存 MinIO，`documents.minio_path` 记录对象路径（现有种子示例格式 `{knowledge_base_id}/{file_name}`）；数据库不存二进制。
6. **逻辑引用**：`created_by`/`published_by` 保存用户名（`users.username`），`uploaded_by` 现有实现保存 `str(user.id)` 用户 ID 字符串；均为字符串值、不建外键（用户删除后保留历史记录）；Agent 的 `config` JSON 中引用 Prompt/知识库/工具 ID，不建外键。
7. **逻辑外键命名**：`Agent.config.model.modelId` 与 `Agent.model_id` 同时存在——前者为运行配置（前端类型 `modelId: string`），后者为数据库外键；本轮实现保持两者语义并存，不新增约束。

---

## 三、物理模型（ER 模型）

```mermaid
erDiagram
    users {
        BIGINT id PK
        VARCHAR username UK
        VARCHAR email UK
        VARCHAR hashed_password
        BOOLEAN is_active
        BOOLEAN is_superuser
        DATETIME last_login
        DATETIME created_at
        DATETIME updated_at
    }
    roles {
        BIGINT id PK
        VARCHAR code UK
        VARCHAR name
        VARCHAR description
        DATETIME created_at
        DATETIME updated_at
    }
    permissions {
        BIGINT id PK
        VARCHAR code UK
        VARCHAR name
        VARCHAR description
        DATETIME created_at
        DATETIME updated_at
    }
    user_roles {
        BIGINT user_id PK,FK
        BIGINT role_id PK,FK
    }
    role_permissions {
        BIGINT role_id PK,FK
        BIGINT permission_id PK,FK
    }
    model_providers {
        BIGINT id PK
        VARCHAR name
        VARCHAR type
        VARCHAR status
        VARCHAR endpoint
        TEXT api_key
        VARCHAR description
        DATETIME created_at
        DATETIME updated_at
    }
    models {
        BIGINT id PK
        VARCHAR name
        VARCHAR model_id UK
        BIGINT provider_id FK
        VARCHAR capabilities
        INTEGER context_length
        VARCHAR status
        NUMERIC input_price
        NUMERIC output_price
        VARCHAR currency
        BOOLEAN is_default
        TEXT description
        DATETIME created_at
        DATETIME updated_at
    }
    prompts {
        BIGINT id PK
        VARCHAR name
        VARCHAR description
        VARCHAR category
        JSON tags
        TEXT content
        JSON variables
        VARCHAR version
        VARCHAR status
        VARCHAR created_by
        DATETIME created_at
        DATETIME updated_at
    }
    prompt_versions {
        BIGINT id PK
        BIGINT prompt_id FK
        VARCHAR version
        TEXT content
        VARCHAR changelog
        BOOLEAN is_current
        VARCHAR published_by
        DATETIME published_at
        DATETIME created_at
        DATETIME updated_at
    }
    knowledge_bases {
        BIGINT id PK
        VARCHAR name
        VARCHAR description
        VARCHAR status
        INTEGER document_count
        INTEGER segment_count
        VARCHAR embedding_model
        VARCHAR chunk_method
        INTEGER chunk_size
        INTEGER chunk_overlap
        VARCHAR retrieval_strategy
        INTEGER top_k
        FLOAT similarity_threshold
        VARCHAR created_by
        DATETIME created_at
        DATETIME updated_at
    }
    documents {
        BIGINT id PK
        BIGINT knowledge_base_id FK
        VARCHAR file_name
        VARCHAR file_type
        VARCHAR file_size
        VARCHAR minio_path
        VARCHAR status
        INTEGER segment_count
        INTEGER word_count
        TEXT error_message
        VARCHAR uploaded_by
        DATETIME processed_at
        DATETIME created_at
        DATETIME updated_at
    }
    segments {
        BIGINT id PK
        BIGINT knowledge_base_id FK
        BIGINT document_id FK
        INTEGER position
        TEXT content
        INTEGER word_count
        INTEGER token_count
        INTEGER hit_count
        DATETIME created_at
        DATETIME updated_at
    }
    tools {
        BIGINT id PK
        VARCHAR name UK
        TEXT description
        VARCHAR type
        VARCHAR status
        JSON config
        JSON function_definition
        INTEGER call_count_7d
        NUMERIC success_rate
        INTEGER avg_latency
        VARCHAR created_by
        DATETIME created_at
        DATETIME updated_at
    }
    agents {
        BIGINT id PK
        VARCHAR name
        TEXT description
        VARCHAR type
        VARCHAR status
        BIGINT model_id FK
        JSON config
        NUMERIC success_rate
        INTEGER call_count_7d
        VARCHAR version
        VARCHAR created_by
        DATETIME created_at
        DATETIME updated_at
    }
    agent_versions {
        BIGINT id PK
        BIGINT agent_id FK
        VARCHAR version
        JSON config
        VARCHAR changelog
        BOOLEAN is_current
        VARCHAR published_by
        DATETIME published_at
        DATETIME created_at
        DATETIME updated_at
    }

    users ||--o{ user_roles : "拥有"
    roles ||--o{ user_roles : "被分配"
    roles ||--o{ role_permissions : "绑定"
    permissions ||--o{ role_permissions : "被绑定"
    model_providers ||--o{ models : "provider_id CASCADE"
    models |o--o{ agents : "model_id SET NULL"
    prompts ||--o{ prompt_versions : "prompt_id CASCADE"
    knowledge_bases ||--o{ documents : "knowledge_base_id CASCADE"
    documents ||--o{ segments : "document_id CASCADE"
    knowledge_bases ||--o{ segments : "knowledge_base_id CASCADE"
    agents ||--o{ agent_versions : "agent_id CASCADE"
```

---

## 四、物理模型字段字典

> 通用列说明：`id` BIGINT 主键自增（SQLite 实际为 INTEGER PRIMARY KEY AUTOINCREMENT）；`created_at`、`updated_at` DATETIME NOT NULL 默认当前时间（`updated_at` 更新时刷新）；下表“可空”列为“是”表示允许 NULL，未列出的通用列均在每张表中存在。

### 4.1 `users`（用户表）

| 列 | 类型 | 可空 | 默认 | 约束/索引 | 说明 |
|---|---|---|---|---|---|
| id | BIGINT | 否 | 自增 | PK | 用户 ID |
| username | VARCHAR(50) | 否 | — | UNIQUE、INDEX | 用户名（登录名） |
| email | VARCHAR(100) | 否 | — | UNIQUE、INDEX | 邮箱 |
| hashed_password | VARCHAR(255) | 否 | — | — | bcrypt 密码哈希 |
| is_active | BOOLEAN | 否 | true | — | 是否启用（禁用的用户认证返回 401） |
| is_superuser | BOOLEAN | 否 | false | — | 超管，绕过权限码判定 |
| last_login | DATETIME | 是 | NULL | — | 最后登录时间（登录成功更新） |
| created_at / updated_at | DATETIME | 否 | now() | — | 通用时间戳 |

### 4.2 `roles`（角色表）

| 列 | 类型 | 可空 | 默认 | 约束/索引 | 说明 |
|---|---|---|---|---|---|
| id | BIGINT | 否 | 自增 | PK | 角色 ID |
| code | VARCHAR(100) | 否 | — | UNIQUE | 角色编码（`admin`/`operator`/自定义） |
| name | VARCHAR(100) | 否 | — | — | 角色名称 |
| description | VARCHAR(200) | 是 | NULL | — | 描述 |
| created_at / updated_at | DATETIME | 否 | now() | — | 通用时间戳 |

内置数据：`admin`（管理员，绑定 `*`）、`operator`（运营人员，绑定 19 条业务权限，见 PRD 6.8.2）。

### 4.3 `permissions`（权限表）

| 列 | 类型 | 可空 | 默认 | 约束/索引 | 说明 |
|---|---|---|---|---|---|
| id | BIGINT | 否 | 自增 | PK | 权限 ID |
| code | VARCHAR(100) | 否 | — | UNIQUE | 权限码 `模块:动作` 或 `*` |
| name | VARCHAR(100) | 否 | — | — | 权限名称 |
| description | VARCHAR(200) | 是 | NULL | — | 描述 |
| created_at / updated_at | DATETIME | 否 | now() | — | 通用时间戳 |

种子清单共 46 条（系统管理 14 + 业务模块 31 + `*` 1），明细见 PRD 6.8.1 与 `seed-data-plan.md`。

### 4.4 `user_roles`（用户-角色关联表）

| 列 | 类型 | 可空 | 主键 | 外键 | 说明 |
|---|---|---|---|---|---|
| user_id | BIGINT | 否 | 复合 PK | `users.id` ON DELETE CASCADE | 用户 ID |
| role_id | BIGINT | 否 | 复合 PK | `roles.id` ON DELETE CASCADE | 角色 ID |

不继承 `BaseModel`，无 `id`/时间戳列。

### 4.5 `role_permissions`（角色-权限关联表）

| 列 | 类型 | 可空 | 主键 | 外键 | 说明 |
|---|---|---|---|---|---|
| role_id | BIGINT | 否 | 复合 PK | `roles.id` ON DELETE CASCADE | 角色 ID |
| permission_id | BIGINT | 否 | 复合 PK | `permissions.id` ON DELETE CASCADE | 权限 ID |

不继承 `BaseModel`，无 `id`/时间戳列。

### 4.6 `model_providers`（模型供应商表）

| 列 | 类型 | 可空 | 默认 | 约束/索引 | 说明 |
|---|---|---|---|---|---|
| id | BIGINT | 否 | 自增 | PK | 供应商 ID |
| name | VARCHAR(100) | 否 | — | — | 供应商名称 |
| type | VARCHAR(50) | 否 | — | — | `openai/anthropic/aliyun/azure/local/custom` |
| status | VARCHAR(50) | 否 | `disconnected` | — | `connected/disconnected/error` |
| endpoint | VARCHAR(500) | 否 | — | — | API 端点地址 |
| api_key | TEXT | 是 | NULL | — | API 密钥（注释约定加密存储；当前为演示明文，本轮不改） |
| description | VARCHAR(500) | 是 | NULL | — | 描述 |
| created_at / updated_at | DATETIME | 否 | now() | — | 通用时间戳 |

### 4.7 `models`（大语言模型表）

| 列 | 类型 | 可空 | 默认 | 约束/索引 | 说明 |
|---|---|---|---|---|---|
| id | BIGINT | 否 | 自增 | PK | 模型记录 ID |
| name | VARCHAR(100) | 否 | — | — | 显示名称 |
| model_id | VARCHAR(100) | 否 | — | UNIQUE | 模型标识符（如 `gpt-4o`） |
| provider_id | BIGINT | 否 | — | FK→`model_providers.id` ON DELETE CASCADE | 所属供应商 |
| capabilities | VARCHAR(500) | 是 | NULL | — | 能力标签，逗号分隔（`function_call,vision,streaming`）；Schema 转 `list[str]` |
| context_length | INTEGER | 否 | 4096 | — | 上下文窗口大小（tokens） |
| status | VARCHAR(50) | 否 | `available` | — | `available/unavailable/rate_limited` |
| input_price | NUMERIC(10,6) | 否 | 0 | — | 输入价格（每 1K tokens） |
| output_price | NUMERIC(10,6) | 否 | 0 | — | 输出价格（每 1K tokens） |
| currency | VARCHAR(10) | 否 | `USD` | — | 货币单位 |
| is_default | BOOLEAN | 否 | false | — | 是否默认模型 |
| description | TEXT | 是 | NULL | — | 模型描述 |
| created_at / updated_at | DATETIME | 否 | now() | — | 通用时间戳 |

### 4.8 `prompts`（Prompt 模板表）

| 列 | 类型 | 可空 | 默认 | 约束/索引 | 说明 |
|---|---|---|---|---|---|
| id | BIGINT | 否 | 自增 | PK | Prompt ID |
| name | VARCHAR(200) | 否 | — | — | 名称 |
| description | VARCHAR(500) | 是 | NULL | — | 描述 |
| category | VARCHAR(50) | 否 | `general` | — | 分类 |
| tags | JSON | 是 | NULL | — | 标签数组（`string[]`） |
| content | TEXT | 否 | — | — | Prompt 正文 |
| variables | JSON | 是 | NULL | — | 变量定义数组 `[{name,type,description,default_value,required}]` |
| version | VARCHAR(50) | 否 | `v0.1` | — | 当前版本号（语义化字符串） |
| status | VARCHAR(50) | 否 | `draft` | — | `draft/published` |
| created_by | VARCHAR(100) | 是 | NULL | — | 创建者用户名（逻辑引用 `users.username`） |
| created_at / updated_at | DATETIME | 否 | now() | — | 通用时间戳 |

### 4.9 `prompt_versions`（Prompt 版本表）

| 列 | 类型 | 可空 | 默认 | 约束/索引 | 说明 |
|---|---|---|---|---|---|
| id | BIGINT | 否 | 自增 | PK | 版本记录 ID |
| prompt_id | BIGINT | 否 | — | FK→`prompts.id` ON DELETE CASCADE | 所属 Prompt |
| version | VARCHAR(50) | 否 | — | — | 版本号 |
| content | TEXT | 否 | — | — | 该版本内容快照 |
| changelog | VARCHAR(500) | 是 | NULL | — | 变更说明 |
| is_current | BOOLEAN | 否 | false | — | 是否当前版本 |
| published_by | VARCHAR(100) | 是 | NULL | — | 发布者用户名（逻辑引用） |
| published_at | DATETIME | 是 | NULL | — | 发布时间 |
| created_at / updated_at | DATETIME | 否 | now() | — | 通用时间戳 |

### 4.10 `knowledge_bases`（知识库表）

| 列 | 类型 | 可空 | 默认 | 约束/索引 | 说明 |
|---|---|---|---|---|---|
| id | BIGINT | 否 | 自增 | PK | 知识库 ID |
| name | VARCHAR(200) | 否 | — | — | 名称 |
| description | VARCHAR(500) | 是 | NULL | — | 描述 |
| status | VARCHAR(50) | 否 | `empty` | — | `ready/indexing/error/empty` |
| document_count | INTEGER | 否 | 0 | — | 文档数量（冗余统计） |
| segment_count | INTEGER | 否 | 0 | — | 分段数量（冗余统计） |
| embedding_model | VARCHAR(100) | 否 | `text-embedding-ada-002` | — | 向量化模型 |
| chunk_method | VARCHAR(20) | 否 | `fixed` | — | 分段方式 `fixed/sentence/paragraph` |
| chunk_size | INTEGER | 否 | 500 | — | 分段大小（tokens，Schema 校验 100~2000） |
| chunk_overlap | INTEGER | 否 | 50 | — | 重叠大小（tokens，Schema 校验 0~500） |
| retrieval_strategy | VARCHAR(20) | 否 | `hybrid` | — | 检索策略 `vector/fulltext/hybrid` |
| top_k | INTEGER | 否 | 5 | — | 返回结果数（Schema 校验 1~20） |
| similarity_threshold | FLOAT | 否 | 0.7 | — | 相似度阈值（Schema 校验 0.0~1.0） |
| created_by | VARCHAR(100) | 是 | NULL | — | 创建者用户名（逻辑引用） |
| created_at / updated_at | DATETIME | 否 | now() | — | 通用时间戳 |

### 4.11 `documents`（文档表）

| 列 | 类型 | 可空 | 默认 | 约束/索引 | 说明 |
|---|---|---|---|---|---|
| id | BIGINT | 否 | 自增 | PK | 文档 ID |
| knowledge_base_id | BIGINT | 否 | — | FK→`knowledge_bases.id` ON DELETE CASCADE | 所属知识库 |
| file_name | VARCHAR(500) | 否 | — | — | 文件名 |
| file_type | VARCHAR(50) | 否 | — | — | `pdf/docx/md/txt/html/csv` |
| file_size | VARCHAR(50) | 是 | NULL | — | 文件大小（字符串展示） |
| minio_path | VARCHAR(1000) | 是 | NULL | — | MinIO 对象路径 |
| status | VARCHAR(50) | 否 | `pending` | — | `pending/processing/completed/failed` |
| segment_count | INTEGER | 否 | 0 | — | 分段数量 |
| word_count | INTEGER | 否 | 0 | — | 字数 |
| error_message | TEXT | 是 | NULL | — | 失败原因 |
| uploaded_by | VARCHAR(100) | 是 | NULL | — | 上传者标识；现有实现保存 `str(user.id)`（用户 ID 字符串，非用户名） |
| processed_at | DATETIME | 是 | NULL | — | 处理完成时间 |
| created_at / updated_at | DATETIME | 否 | now() | — | 通用时间戳；接口 `uploaded_at` 取 `created_at` |

### 4.12 `segments`（文档分段表）

| 列 | 类型 | 可空 | 默认 | 约束/索引 | 说明 |
|---|---|---|---|---|---|
| id | BIGINT | 否 | 自增 | PK | 分段 ID |
| knowledge_base_id | BIGINT | 否 | — | FK→`knowledge_bases.id` ON DELETE CASCADE | 所属知识库（冗余归属） |
| document_id | BIGINT | 否 | — | FK→`documents.id` ON DELETE CASCADE | 所属文档 |
| position | INTEGER | 否 | — | — | 在文档中的位置序号（从 1 开始） |
| content | TEXT | 否 | — | — | 分段内容 |
| word_count | INTEGER | 否 | 0 | — | 字数 |
| token_count | INTEGER | 否 | 0 | — | Token 数 |
| hit_count | INTEGER | 否 | 0 | — | 检索命中次数 |
| created_at / updated_at | DATETIME | 否 | now() | — | 通用时间戳 |

### 4.13 `tools`（工具表）

| 列 | 类型 | 可空 | 默认 | 约束/索引 | 说明 |
|---|---|---|---|---|---|
| id | BIGINT | 否 | 自增 | PK | 工具 ID |
| name | VARCHAR(200) | 否 | — | UNIQUE | 工具名称 |
| description | TEXT | 是 | NULL | — | 描述 |
| type | VARCHAR(50) | 否 | — | — | `builtin/http_api/custom_function` |
| status | VARCHAR(50) | 否 | `disabled` | — | `enabled/disabled/error` |
| config | JSON | 是 | NULL | — | 工具配置（随类型不同，如 http_api 的 url/method/headers/params） |
| function_definition | JSON | 是 | NULL | — | OpenAI Function Calling 定义 `{name,description,parameters}` |
| call_count_7d | INTEGER | 否 | 0 | — | 近 7 天调用次数 |
| success_rate | NUMERIC(5,2) | 否 | 0 | — | 成功率 % |
| avg_latency | INTEGER | 否 | 0 | — | 平均延迟（ms） |
| created_by | VARCHAR(100) | 是 | NULL | — | 创建者用户名（逻辑引用） |
| created_at / updated_at | DATETIME | 否 | now() | — | 通用时间戳 |

### 4.14 `agents`（Agent 表）

| 列 | 类型 | 可空 | 默认 | 约束/索引 | 说明 |
|---|---|---|---|---|---|
| id | BIGINT | 否 | 自增 | PK | Agent ID |
| name | VARCHAR(200) | 否 | — | — | 名称 |
| description | TEXT | 是 | NULL | — | 描述 |
| type | VARCHAR(50) | 否 | — | — | `conversation/tool/analysis/creative/workflow` |
| status | VARCHAR(50) | 否 | `draft` | — | `active/inactive/error/draft` |
| model_id | BIGINT | 是 | NULL | FK→`models.id` ON DELETE SET NULL | 关联模型 |
| config | JSON | 是 | NULL | — | Agent 完整配置（结构见 5.1） |
| success_rate | NUMERIC(5,2) | 否 | 0 | — | 成功率 % |
| call_count_7d | INTEGER | 否 | 0 | — | 近 7 天调用次数 |
| version | VARCHAR(50) | 否 | `v0.1` | — | 当前版本号 |
| created_by | VARCHAR(100) | 是 | NULL | — | 创建者用户名（逻辑引用） |
| created_at / updated_at | DATETIME | 否 | now() | — | 通用时间戳 |

### 4.15 `agent_versions`（Agent 版本表）

| 列 | 类型 | 可空 | 默认 | 约束/索引 | 说明 |
|---|---|---|---|---|---|
| id | BIGINT | 否 | 自增 | PK | 版本记录 ID |
| agent_id | BIGINT | 否 | — | FK→`agents.id` ON DELETE CASCADE | 所属 Agent |
| version | VARCHAR(50) | 否 | — | — | 版本号 |
| config | JSON | 是 | NULL | — | 该版本的配置快照（同 `agents.config`） |
| changelog | VARCHAR(500) | 是 | NULL | — | 变更说明 |
| is_current | BOOLEAN | 否 | false | — | 是否当前版本 |
| published_by | VARCHAR(100) | 是 | NULL | — | 发布者用户名（逻辑引用） |
| published_at | DATETIME | 是 | NULL | — | 发布时间 |
| created_at / updated_at | DATETIME | 否 | now() | — | 通用时间戳 |

---

## 五、JSON 字段结构约定

### 5.1 `agents.config` / `agent_versions.config`

| 字段路径 | 类型 | 说明 |
|---|---|---|
| model | object \| null | `{modelId, temperature, maxTokens, topP}` |
| prompt | object \| null | `{systemPrompt, promptTemplateId}`，`promptTemplateId` 逻辑引用 `prompts.id` |
| rag | object \| null | `{enabled, knowledgeBaseIds: number[], retrievalStrategy, topK, similarityThreshold}`，逻辑引用 `knowledge_bases.id` |
| tools | object \| null | `{enabled, toolIds: number[]}`，逻辑引用 `tools.id` |
| advanced | object \| null | `{welcomeMessage, suggestedQuestions: string[], maxTurns, timeout}` |

### 5.2 `prompts.tags` / `prompts.variables`

- `tags`: `string[]`，如 `["客服", "问答"]`。
- `variables`: 对象数组，元素 `{name: string, type: "string"|"number"|"boolean"|"text", description: string, default_value: string|null, required: boolean}`。

### 5.3 `tools.config` / `tools.function_definition`

- `function_definition`: OpenAI Function Calling 格式 `{name: string, description: string, parameters: JSON Schema object}`。
- `config`: 按 `type` 解释——`builtin` 为内置工具参数；`http_api` 为 `{url, method, headers, params, timeout}` 等；`custom_function` 为自定义函数元数据。字段结构由既有业务种子与前端类型约定，不在本轮改造范围。

### 5.4 接口字段与表字段的映射注意

| 接口字段 | 来源 | 说明 |
|---|---|---|
| `DocumentRead.uploaded_at` | `documents.created_at` | 由 `from_orm_with_alias` 别名转换，非物理列 |
| `ModelRead.capabilities: list[str]` | `models.capabilities` 字符串 | 按逗号拆分；写入时按逗号拼接 |
| `ProviderRead.model_count` | 关联模型数量 | 非物理列；现有实现未计算，恒为默认值 0（本轮不改业务逻辑） |
| `UserWithRolesRead.roles[*].permissions` | `role_permissions` + `permissions` | 关系预加载返回 |

---

## 六、索引、约束与删除行为汇总

| 表 | 唯一约束/索引 | 外键与删除行为 |
|---|---|---|
| users | `username` UNIQUE + INDEX、`email` UNIQUE + INDEX | 被 `user_roles` 级联删除关联 |
| roles | `code` UNIQUE | 被 `user_roles`、`role_permissions` 级联删除关联 |
| permissions | `code` UNIQUE | 被 `role_permissions` 级联删除关联 |
| user_roles | 复合 PK `(user_id, role_id)` | `users.id` CASCADE、`roles.id` CASCADE |
| role_permissions | 复合 PK `(role_id, permission_id)` | `roles.id` CASCADE、`permissions.id` CASCADE |
| model_providers | — | 被 `models.provider_id` CASCADE 删除 |
| models | `model_id` UNIQUE | `provider_id`→`model_providers.id` CASCADE；被 `agents.model_id` SET NULL |
| prompts | — | 被 `prompt_versions.prompt_id` CASCADE 删除 |
| prompt_versions | — | `prompt_id`→`prompts.id` CASCADE |
| knowledge_bases | — | 被 `documents.knowledge_base_id`、`segments.knowledge_base_id` CASCADE 删除 |
| documents | — | `knowledge_base_id`→`knowledge_bases.id` CASCADE；被 `segments.document_id` CASCADE 删除 |
| segments | — | `knowledge_base_id` CASCADE、`document_id` CASCADE |
| tools | `name` UNIQUE | 无外键（被 Agent JSON 逻辑引用） |
| agents | — | `model_id`→`models.id` SET NULL；被 `agent_versions.agent_id` CASCADE 删除 |
| agent_versions | — | `agent_id`→`agents.id` CASCADE |

> **SQLite 外键现状提醒**：上表“删除行为”为 ORM/MySQL 外键声明语义。当前代码（`src/infra/database.py` 等）未显式开启 `PRAGMA foreign_keys=ON`，SQLite 默认不执行 `ON DELETE CASCADE/SET NULL`；ORM 关系上的 `cascade="all, delete-orphan"` 仅在使用 ORM `session.delete(obj)` 并加载关系时生效，而 `BaseRepository.delete_by_id` 走核心 DELETE 语句。实施阶段须先验证/决定是否开启 SQLite 外键，并据此编写级联相关测试（RL-11、PV-09、MD-09、PR-11、AB-11、PM-09、DB-05、DB-06、DB-08），不得默认级联已生效。

说明：当前物理模型未显式声明除唯一列之外的二级索引（如 `documents.knowledge_base_id`、`segments.document_id`、`agent_versions.agent_id`、`prompt_versions.prompt_id`、`models.provider_id`、`agents.model_id`）。**本轮不新增索引迁移**；数据量增长后如需优化，作为独立数据库优化任务评估（涉及迁移需另立需求）。

---

## 七、种子数据与升级影响（数据层）

| 对象 | 种子同步策略 | 关联表 |
|---|---|---|
| 权限 46 条 | 按 `code` 幂等 upsert（存在更新 `name`/`description`，不存在新增） | `permissions` |
| 内置角色 `admin`/`operator` | 不存在补建；存在更新 `name`/`description` | `roles` |
| 内置角色权限绑定 | 每次执行同步覆盖：`admin`→`*`；`operator`→19 条指定权限码；移除旧的不符绑定 | `role_permissions` |
| `admin` 账号 | 存在则确保 `is_superuser=True`、`is_active=True`、关联 `admin` 角色；不存在则创建（密码 `123456`、`admin@example.com`） | `users`、`user_roles` |
| `operator` 演示账号 | 不存在则创建（`operator/123456`、`operator@example.com`、`is_superuser=False`、关联 `operator` 角色）；存在则确保关联 `operator` 角色且不重置密码 | `users`、`user_roles` |
| 业务演示数据（供应商/模型/Prompt/知识库/工具/Agent） | 保持既有“表非空则跳过” | 对应业务表 |
| 遗留旧权限行（如旧 `agent:*` 等） | 不删除（PRD 6.8.4） | `permissions` |

- 每次执行 `init_data.py` 会把内置角色权限绑定重置为定义值；**自定义角色及已分配用户不受影响**。
- 详细升级流程、幂等与测试用例见 `seed-data-plan.md`。

---

## 八、任务分解（文档产物，不写代码）

### Task 1: 固化概念模型与物理模型文档

**Files:**
- Create: `docs/design/plans/database-design-plan.md`（本文件）
- Reference: `src/modules/*/model.py`、`src/core/base_model.py`、`alembic/versions/`

**Interfaces:**
- Consumes: 全部 11 个后端模块的 ORM 模型定义与基线迁移。
- Produces: 概念类图（13 个业务实体 + 关系）、物理 ER 图（15 张表）、字段字典、JSON 结构约定、删除/约束汇总，供各模块计划引用。

- [ ] **Step 1: 核对表清单与字段**
  逐表核对字段名、类型、长度、可空性、默认值、`unique`/`index` 与外键 `ondelete` 与 ORM 定义一致。
- [ ] **Step 2: 核对关系与逻辑引用**
  确认 N:M 关联表、1:N 版本/知识库层级关系、逻辑引用（created_by/published_by 引用用户名、uploaded_by 引用用户 ID 字符串、Agent JSON 引用）均已标注。
- [ ] **Step 3: 确认无 RBAC 表结构变更**
  核对 `permissions`/`roles`/`user_roles`/`role_permissions` 现有结构足以承载 46 权限码与角色绑定，无需新迁移。
- [ ] **Step 4: 与模块计划交叉引用**
  各模块计划的数据模型小节引用本计划对应章节，不重复定义字段。

### Task 2: 建立数据库设计一致性检查清单（供实施阶段）

**Files:**
- Reference: `test/`（实施阶段新增测试）、`docs/design/plans/testing-plan.md`

**Interfaces:**
- Consumes: 本计划第七章种子策略、第六章约束汇总。
- Produces: 实施阶段数据层验证用例清单（见下表）。

| 用例 ID | 场景 | 预期 |
|---|---|---|
| DB-01 | 全新库执行 `init_data.py` | 15 张表均创建；`permissions` 46 行；`roles` 含 admin/operator；`role_permissions` 中 admin 1 行、operator 19 行 |
| DB-02 | 重复执行 `init_data.py` | 各行数不变；无唯一约束冲突；`operator` 密码未被重置 |
| DB-03 | 模拟旧库（旧权限 12 条 + 旧绑定）执行同步 | 新权限码补齐；admin 绑定变为仅 `*`；operator 绑定为 19 条定义清单；旧权限行仍存在且未被绑定给内置角色 |
| DB-04 | 自定义角色绑定自定义权限后再次执行同步 | 自定义角色及其权限绑定保持不变 |
| DB-05 | 删除供应商（测试库启用 `PRAGMA foreign_keys=ON` 前后各验证一次） | 启用外键时：关联 `models` 删除、引用模型的 `agents.model_id` 变为 NULL、Agent 保留；未启用外键时：记录当前 SQLite 实际行为（不视为级联成立），并作为实施前置风险处理 |
| DB-06 | 删除知识库/文档（mock MinIO 客户端；外键启用场景） | 删除知识库：数据库子记录按外键配置级联删除（测试库启用外键时验证）；删除文档：mock 的 `delete_object` 被调用后删除文档及其分段；MinIO 客户端抛异常时当前实现返回异常（记录现状，不要求吞错） |
| DB-07 | 文档列表/详情接口 | 返回 `uploaded_at` 等于数据库 `documents.created_at` |
| DB-08 | 重新分配用户角色/角色权限 | 仅 `user_roles`/`role_permissions` 变化，`users`/`roles`/`permissions` 行数不变 |

- [ ] **Step 1: 将 DB-01~DB-08 纳入 `testing-plan.md` 的数据层测试范围**
- [ ] **Step 2: 实施阶段按用例编写 pytest 并全部通过**

---

## 九、验收标准

- [ ] 概念模型（类图）覆盖全部 13 个业务实体并标明 N:M/1:N/逻辑引用关系。
- [ ] 物理 ER 图覆盖全部 15 张表，字段名与 ORM/迁移一致。
- [ ] 字段字典包含每张表的类型、可空、默认、约束/索引、说明；JSON 字段结构明确。
- [ ] 明确 RBAC 本轮无表结构/迁移变更；种子数据同步只影响数据行。
- [ ] 删除行为、唯一约束、SQLite/MySQL 差异、接口字段映射注意点均已记录。
- [ ] DB-01~DB-08 用例在 `testing-plan.md` 中有归属并可在实施阶段执行。
