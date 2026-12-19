-- =====================================================================
-- 辰光 Agent 平台 — 数据库与表结构脚本（MySQL 8.x / InnoDB）
-- =====================================================================
-- 文件：docs/design/db/script.sql
-- 目标数据库：MySQL 8.4（docker/docker-compose.yaml 中 mysql:8.4），库名 chenguang
-- 字符集/排序规则：utf8mb4 / utf8mb4_unicode_ci
-- 设计依据：docs/prd/PROJECT_SPEC_V3.md、docs/design/plans/database-design-plan.md
--          以及 src/modules/*/model.py 的 ORM 定义
--
-- 说明：
--   1. 本脚本为「上线/生产目标」MySQL DDL；开发阶段默认使用 SQLite
--      （sqlite+aiosqlite:///./chenguang.db，由 SQLAlchemy Base.metadata.create_all
--      或 Alembic 迁移自动建表），两者字段语义保持一致，类型差异见数据库设计报告
--      「SQLite 开发模式与 MySQL 上线迁移」章节。
--   2. 共 15 张表：RBAC 5 张 + 业务 10 张；所有业务表继承 BaseModel，统一包含
--      id（BIGINT 自增主键）、created_at、updated_at；关联表 user_roles /
--      role_permissions 为复合主键、不含时间戳列。
--   3. 外键删除行为与 ORM 声明一致：
--      - 级联删除（CASCADE）：user_roles、role_permissions、models、prompt_versions、
--        documents、segments、agent_versions
--      - 置空（SET NULL）：agents.model_id → models.id
--   4. 下表在 ORM 基线（唯一约束）之外补充了面向查询与外键的二级索引，
--      属于数据库设计层面的优化建议，详见数据库设计报告「索引设计」章节。
--   5. 初始化数据由 init_data.sql 写入；验证码等临时数据存放于 Redis（非关系库表）。
-- =====================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE DATABASE IF NOT EXISTS `chenguang`
    DEFAULT CHARACTER SET utf8mb4
    DEFAULT COLLATE utf8mb4_unicode_ci;

USE `chenguang`;

-- ---------------------------------------------------------------------
-- 一、RBAC 权限模块（5 张表）
-- ---------------------------------------------------------------------

-- 1. 用户表
CREATE TABLE IF NOT EXISTS `users` (
    `id`              BIGINT       NOT NULL AUTO_INCREMENT COMMENT '用户 ID（主键）',
    `username`        VARCHAR(50)  NOT NULL                COMMENT '用户名（登录名）',
    `email`           VARCHAR(100) NOT NULL                COMMENT '邮箱',
    `hashed_password` VARCHAR(255) NOT NULL                COMMENT 'bcrypt 密码哈希',
    `is_active`       TINYINT(1)   NOT NULL DEFAULT 1      COMMENT '是否启用：1 启用，0 禁用',
    `is_superuser`    TINYINT(1)   NOT NULL DEFAULT 0      COMMENT '是否超级管理员：1 是，0 否（绕过权限码判定）',
    `last_login`      DATETIME     NULL     DEFAULT NULL   COMMENT '最后登录时间（登录成功时更新）',
    `created_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_users_username` (`username`),
    UNIQUE KEY `uk_users_email` (`email`)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = '用户表';

-- 2. 角色表
CREATE TABLE IF NOT EXISTS `roles` (
    `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '角色 ID（主键）',
    `code`        VARCHAR(100) NOT NULL                COMMENT '角色编码（admin/operator/自定义）',
    `name`        VARCHAR(100) NOT NULL                COMMENT '角色名称',
    `description` VARCHAR(200) NULL     DEFAULT NULL   COMMENT '角色描述',
    `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_roles_code` (`code`)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = '角色表';

-- 3. 权限表
CREATE TABLE IF NOT EXISTS `permissions` (
    `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '权限 ID（主键）',
    `code`        VARCHAR(100) NOT NULL                COMMENT '权限编码（模块:动作 或 *）',
    `name`        VARCHAR(100) NOT NULL                COMMENT '权限名称',
    `description` VARCHAR(200) NULL     DEFAULT NULL   COMMENT '权限描述',
    `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_permissions_code` (`code`)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = '权限表';

-- 4. 用户-角色关联表（复合主键天然防重复；不继承 BaseModel）
CREATE TABLE IF NOT EXISTS `user_roles` (
    `user_id` BIGINT NOT NULL COMMENT '用户 ID',
    `role_id` BIGINT NOT NULL COMMENT '角色 ID',
    PRIMARY KEY (`user_id`, `role_id`),
    KEY `idx_user_roles_role_id` (`role_id`),
    CONSTRAINT `fk_user_roles_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT `fk_user_roles_role_id` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = '用户-角色关联表（N:M）';

-- 5. 角色-权限关联表（复合主键天然防重复；不继承 BaseModel）
CREATE TABLE IF NOT EXISTS `role_permissions` (
    `role_id`       BIGINT NOT NULL COMMENT '角色 ID',
    `permission_id` BIGINT NOT NULL COMMENT '权限 ID',
    PRIMARY KEY (`role_id`, `permission_id`),
    KEY `idx_role_permissions_permission_id` (`permission_id`),
    CONSTRAINT `fk_role_permissions_role_id` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT `fk_role_permissions_permission_id` FOREIGN KEY (`permission_id`) REFERENCES `permissions` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = '角色-权限关联表（N:M）';

-- ---------------------------------------------------------------------
-- 二、模型供应商与模型管理（2 张表）
-- ---------------------------------------------------------------------

-- 6. 模型供应商表
CREATE TABLE IF NOT EXISTS `model_providers` (
    `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '供应商 ID（主键）',
    `name`        VARCHAR(100) NOT NULL                COMMENT '供应商名称',
    `type`        VARCHAR(50)  NOT NULL                COMMENT '供应商类型：openai/anthropic/aliyun/azure/local/custom',
    `status`      VARCHAR(50)  NOT NULL DEFAULT 'disconnected' COMMENT '连接状态：connected/disconnected/error',
    `endpoint`    VARCHAR(500) NOT NULL                COMMENT 'API 端点地址',
    `api_key`     TEXT         NULL     DEFAULT NULL   COMMENT 'API 密钥（生产环境应加密存储，禁止明文返回）',
    `description` VARCHAR(500) NULL     DEFAULT NULL   COMMENT '供应商描述',
    `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    KEY `idx_model_providers_type` (`type`)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = '模型供应商表';

-- 7. 大语言模型表
CREATE TABLE IF NOT EXISTS `models` (
    `id`             BIGINT        NOT NULL AUTO_INCREMENT COMMENT '模型记录 ID（主键）',
    `name`           VARCHAR(100)  NOT NULL                COMMENT '模型显示名称',
    `model_id`       VARCHAR(100)  NOT NULL                COMMENT '模型标识符，如 gpt-4o',
    `provider_id`    BIGINT        NOT NULL                COMMENT '所属供应商 ID（FK → model_providers.id）',
    `capabilities`   VARCHAR(500)  NULL     DEFAULT NULL   COMMENT '能力标签，逗号分隔：function_call,vision,streaming',
    `context_length` INT           NOT NULL DEFAULT 4096   COMMENT '上下文窗口大小（tokens）',
    `status`         VARCHAR(50)   NOT NULL DEFAULT 'available' COMMENT '状态：available/unavailable/rate_limited',
    `input_price`    DECIMAL(10, 6) NOT NULL DEFAULT 0.000000 COMMENT '输入价格（每 1K tokens）',
    `output_price`   DECIMAL(10, 6) NOT NULL DEFAULT 0.000000 COMMENT '输出价格（每 1K tokens）',
    `currency`       VARCHAR(10)   NOT NULL DEFAULT 'USD'  COMMENT '货币单位',
    `is_default`     TINYINT(1)    NOT NULL DEFAULT 0      COMMENT '是否为默认模型：1 是，0 否',
    `description`    TEXT          NULL     DEFAULT NULL   COMMENT '模型描述',
    `created_at`     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_models_model_id` (`model_id`),
    KEY `idx_models_provider_id` (`provider_id`),
    KEY `idx_models_status` (`status`),
    CONSTRAINT `fk_models_provider_id` FOREIGN KEY (`provider_id`) REFERENCES `model_providers` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = '大语言模型表';

-- ---------------------------------------------------------------------
-- 三、Prompt 管理（2 张表）
-- ---------------------------------------------------------------------

-- 8. Prompt 模板表
CREATE TABLE IF NOT EXISTS `prompts` (
    `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT 'Prompt ID（主键）',
    `name`        VARCHAR(200) NOT NULL                COMMENT 'Prompt 名称',
    `description` VARCHAR(500) NULL     DEFAULT NULL   COMMENT '描述',
    `category`    VARCHAR(50)  NOT NULL DEFAULT 'general' COMMENT '分类',
    `tags`        JSON         NULL     DEFAULT NULL   COMMENT '标签列表，JSON 数组',
    `content`     TEXT         NOT NULL                COMMENT 'Prompt 正文内容',
    `variables`   JSON         NULL     DEFAULT NULL   COMMENT '变量定义，JSON 数组',
    `version`     VARCHAR(50)  NOT NULL DEFAULT 'v0.1' COMMENT '当前版本号（语义化字符串）',
    `status`      VARCHAR(50)  NOT NULL DEFAULT 'draft' COMMENT '状态：draft/published',
    `created_by`  VARCHAR(100) NULL     DEFAULT NULL   COMMENT '创建者用户名（逻辑引用 users.username）',
    `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    KEY `idx_prompts_status` (`status`),
    KEY `idx_prompts_category` (`category`)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = 'Prompt 模板表';

-- 9. Prompt 版本表
CREATE TABLE IF NOT EXISTS `prompt_versions` (
    `id`           BIGINT       NOT NULL AUTO_INCREMENT COMMENT '版本记录 ID（主键）',
    `prompt_id`    BIGINT       NOT NULL                COMMENT '所属 Prompt ID（FK → prompts.id）',
    `version`      VARCHAR(50)  NOT NULL                COMMENT '版本号',
    `content`      TEXT         NOT NULL                COMMENT '该版本的内容快照',
    `changelog`    VARCHAR(500) NULL     DEFAULT NULL   COMMENT '变更说明',
    `is_current`   TINYINT(1)   NOT NULL DEFAULT 0      COMMENT '是否为当前版本：1 是，0 否',
    `published_by` VARCHAR(100) NULL     DEFAULT NULL   COMMENT '发布者用户名（逻辑引用 users.username）',
    `published_at` DATETIME     NULL     DEFAULT NULL   COMMENT '发布时间',
    `created_at`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    KEY `idx_prompt_versions_prompt_id` (`prompt_id`),
    KEY `idx_prompt_versions_current` (`prompt_id`, `is_current`),
    CONSTRAINT `fk_prompt_versions_prompt_id` FOREIGN KEY (`prompt_id`) REFERENCES `prompts` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = 'Prompt 版本表';

-- ---------------------------------------------------------------------
-- 四、知识库（RAG，3 张表）
-- ---------------------------------------------------------------------

-- 10. 知识库表
CREATE TABLE IF NOT EXISTS `knowledge_bases` (
    `id`                   BIGINT       NOT NULL AUTO_INCREMENT COMMENT '知识库 ID（主键）',
    `name`                 VARCHAR(200) NOT NULL                COMMENT '知识库名称',
    `description`          VARCHAR(500) NULL     DEFAULT NULL   COMMENT '描述',
    `status`               VARCHAR(50)  NOT NULL DEFAULT 'empty' COMMENT '状态：ready/indexing/error/empty',
    `document_count`       INT          NOT NULL DEFAULT 0      COMMENT '文档数量（冗余统计）',
    `segment_count`        INT          NOT NULL DEFAULT 0      COMMENT '分段数量（冗余统计）',
    `embedding_model`      VARCHAR(100) NOT NULL DEFAULT 'text-embedding-ada-002' COMMENT '向量化模型',
    `chunk_method`         VARCHAR(20)  NOT NULL DEFAULT 'fixed' COMMENT '分段方式：fixed/sentence/paragraph',
    `chunk_size`           INT          NOT NULL DEFAULT 500    COMMENT '分段大小（tokens）',
    `chunk_overlap`        INT          NOT NULL DEFAULT 50     COMMENT '重叠大小（tokens）',
    `retrieval_strategy`   VARCHAR(20)  NOT NULL DEFAULT 'hybrid' COMMENT '检索策略：vector/fulltext/hybrid',
    `top_k`                INT          NOT NULL DEFAULT 5      COMMENT '检索返回结果数',
    `similarity_threshold` FLOAT        NOT NULL DEFAULT 0.7    COMMENT '相似度阈值（0.0~1.0）',
    `created_by`           VARCHAR(100) NULL     DEFAULT NULL   COMMENT '创建者用户名（逻辑引用 users.username）',
    `created_at`           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    KEY `idx_knowledge_bases_status` (`status`)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = '知识库表';

-- 11. 文档表（原件存储于 MinIO，minio_path 记录对象路径）
CREATE TABLE IF NOT EXISTS `documents` (
    `id`                BIGINT        NOT NULL AUTO_INCREMENT COMMENT '文档 ID（主键）',
    `knowledge_base_id` BIGINT        NOT NULL                COMMENT '所属知识库 ID（FK → knowledge_bases.id）',
    `file_name`         VARCHAR(500)  NOT NULL                COMMENT '文件名',
    `file_type`         VARCHAR(50)   NOT NULL                COMMENT '文件类型：pdf/docx/md/txt/html/csv',
    `file_size`         VARCHAR(50)   NULL     DEFAULT NULL   COMMENT '文件大小（展示字符串，如 4.2 KB）',
    `minio_path`        VARCHAR(1000) NULL     DEFAULT NULL   COMMENT 'MinIO 存储路径（对象键）',
    `status`            VARCHAR(50)   NOT NULL DEFAULT 'pending' COMMENT '处理状态：pending/processing/completed/failed',
    `segment_count`     INT           NOT NULL DEFAULT 0      COMMENT '分段数量',
    `word_count`        INT           NOT NULL DEFAULT 0      COMMENT '字数',
    `error_message`     TEXT          NULL     DEFAULT NULL   COMMENT '失败原因',
    `uploaded_by`       VARCHAR(100)  NULL     DEFAULT NULL   COMMENT '上传者标识（现存实现保存 str(user.id)）',
    `processed_at`      DATETIME      NULL     DEFAULT NULL   COMMENT '处理完成时间',
    `created_at`        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间（接口 uploaded_at 取自该列）',
    `updated_at`        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    KEY `idx_documents_knowledge_base_id` (`knowledge_base_id`),
    KEY `idx_documents_kb_status` (`knowledge_base_id`, `status`),
    CONSTRAINT `fk_documents_knowledge_base_id` FOREIGN KEY (`knowledge_base_id`) REFERENCES `knowledge_bases` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = '知识库文档表';

-- 12. 文档分段表
CREATE TABLE IF NOT EXISTS `segments` (
    `id`                BIGINT   NOT NULL AUTO_INCREMENT COMMENT '分段 ID（主键）',
    `knowledge_base_id` BIGINT   NOT NULL                COMMENT '所属知识库 ID（冗余归属，FK → knowledge_bases.id）',
    `document_id`       BIGINT   NOT NULL                COMMENT '所属文档 ID（FK → documents.id）',
    `position`          INT      NOT NULL                COMMENT '在文档中的位置序号（从 1 开始）',
    `content`           TEXT     NOT NULL                COMMENT '分段内容',
    `word_count`        INT      NOT NULL DEFAULT 0      COMMENT '字数',
    `token_count`       INT      NOT NULL DEFAULT 0      COMMENT 'Token 数',
    `hit_count`         INT      NOT NULL DEFAULT 0      COMMENT '检索命中次数',
    `created_at`        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    KEY `idx_segments_knowledge_base_id` (`knowledge_base_id`),
    KEY `idx_segments_document_position` (`document_id`, `position`),
    -- 可选（检索策略含 fulltext/hybrid 时启用）：中文全文索引
    -- FULLTEXT KEY `ft_segments_content` (`content`) WITH PARSER ngram,
    CONSTRAINT `fk_segments_knowledge_base_id` FOREIGN KEY (`knowledge_base_id`) REFERENCES `knowledge_bases` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT `fk_segments_document_id` FOREIGN KEY (`document_id`) REFERENCES `documents` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = '文档分段表';

-- ---------------------------------------------------------------------
-- 五、工具管理（1 张表）
-- ---------------------------------------------------------------------

-- 13. 工具表
CREATE TABLE IF NOT EXISTS `tools` (
    `id`                  BIGINT       NOT NULL AUTO_INCREMENT COMMENT '工具 ID（主键）',
    `name`                VARCHAR(200) NOT NULL                COMMENT '工具名称（唯一）',
    `description`         TEXT         NULL     DEFAULT NULL   COMMENT '工具描述',
    `type`                VARCHAR(50)  NOT NULL                COMMENT '工具类型：builtin/http_api/custom_function',
    `status`              VARCHAR(50)  NOT NULL DEFAULT 'disabled' COMMENT '状态：enabled/disabled/error',
    `config`              JSON         NULL     DEFAULT NULL   COMMENT '工具配置（随类型不同）',
    `function_definition` JSON         NULL     DEFAULT NULL   COMMENT 'Function Calling 定义（OpenAI 格式）',
    `call_count_7d`       INT          NOT NULL DEFAULT 0      COMMENT '近 7 天调用次数',
    `success_rate`        DECIMAL(5, 2) NOT NULL DEFAULT 0.00  COMMENT '成功率 %',
    `avg_latency`         INT          NOT NULL DEFAULT 0      COMMENT '平均延迟（ms）',
    `created_by`          VARCHAR(100) NULL     DEFAULT NULL   COMMENT '创建者用户名（逻辑引用 users.username）',
    `created_at`          DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`          DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_tools_name` (`name`),
    KEY `idx_tools_status` (`status`),
    KEY `idx_tools_type` (`type`)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = '工具表';

-- ---------------------------------------------------------------------
-- 六、Agent 管理（2 张表）
-- ---------------------------------------------------------------------

-- 14. Agent 表
CREATE TABLE IF NOT EXISTS `agents` (
    `id`            BIGINT       NOT NULL AUTO_INCREMENT COMMENT 'Agent ID（主键）',
    `name`          VARCHAR(200) NOT NULL                COMMENT 'Agent 名称',
    `description`   TEXT         NULL     DEFAULT NULL   COMMENT '描述',
    `type`          VARCHAR(50)  NOT NULL                COMMENT '类型：conversation/tool/analysis/creative/workflow',
    `status`        VARCHAR(50)  NOT NULL DEFAULT 'draft' COMMENT '状态：active/inactive/error/draft',
    `model_id`      BIGINT       NULL     DEFAULT NULL   COMMENT '关联模型 ID（FK → models.id，删除模型时置空）',
    `config`        JSON         NULL     DEFAULT NULL   COMMENT 'Agent 完整配置（JSON）',
    `success_rate`  DECIMAL(5, 2) NOT NULL DEFAULT 0.00  COMMENT '成功率 %',
    `call_count_7d` INT          NOT NULL DEFAULT 0      COMMENT '近 7 天调用次数',
    `version`       VARCHAR(50)  NOT NULL DEFAULT 'v0.1' COMMENT '当前版本号',
    `created_by`    VARCHAR(100) NULL     DEFAULT NULL   COMMENT '创建者用户名（逻辑引用 users.username）',
    `created_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    KEY `idx_agents_model_id` (`model_id`),
    KEY `idx_agents_status` (`status`),
    KEY `idx_agents_type` (`type`),
    CONSTRAINT `fk_agents_model_id` FOREIGN KEY (`model_id`) REFERENCES `models` (`id`) ON DELETE SET NULL ON UPDATE RESTRICT
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = 'Agent 表';

-- 15. Agent 版本表
CREATE TABLE IF NOT EXISTS `agent_versions` (
    `id`           BIGINT       NOT NULL AUTO_INCREMENT COMMENT '版本记录 ID（主键）',
    `agent_id`     BIGINT       NOT NULL                COMMENT '所属 Agent ID（FK → agents.id）',
    `version`      VARCHAR(50)  NOT NULL                COMMENT '版本号',
    `config`       JSON         NULL     DEFAULT NULL   COMMENT '该版本的配置快照',
    `changelog`    VARCHAR(500) NULL     DEFAULT NULL   COMMENT '变更说明',
    `is_current`   TINYINT(1)   NOT NULL DEFAULT 0      COMMENT '是否为当前版本：1 是，0 否',
    `published_by` VARCHAR(100) NULL     DEFAULT NULL   COMMENT '发布者用户名（逻辑引用 users.username）',
    `published_at` DATETIME     NULL     DEFAULT NULL   COMMENT '发布时间',
    `created_at`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    KEY `idx_agent_versions_agent_id` (`agent_id`),
    KEY `idx_agent_versions_current` (`agent_id`, `is_current`),
    CONSTRAINT `fk_agent_versions_agent_id` FOREIGN KEY (`agent_id`) REFERENCES `agents` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci
  COMMENT = 'Agent 版本表';

SET FOREIGN_KEY_CHECKS = 1;

-- =====================================================================
-- 脚本结束：15 张表创建完成
-- 后续执行 init_data.sql 写入初始化数据（RBAC 46 条权限、内置角色/演示账号、
-- 业务演示数据）。
-- =====================================================================
