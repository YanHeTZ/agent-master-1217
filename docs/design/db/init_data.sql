-- =====================================================================
-- 辰光 Agent 平台 — 初始化数据脚本（MySQL 8.x）
-- =====================================================================
-- 文件：docs/design/db/init_data.sql
-- 前置条件：已执行 script.sql 创建数据库 chenguang 与 15 张表
-- 设计依据：docs/prd/PROJECT_SPEC_V3.md（7.11 种子数据）、
--          docs/design/plans/seed-data-plan.md、init_data.py
--
-- 内容：
--   1. RBAC 种子（目标口径，46 条权限 + 2 个内置角色 + 2 个演示账号）
--      - 权限 46 条：系统管理 14 + 模型供应商 5 + 模型 4 + Prompt 5 +
--        知识库 6 + 工具 5 + Agent 6 + 通配 * 1
--      - 角色：admin（管理员）绑定 *；operator（运营人员）绑定 19 条业务权限
--      - 账号：admin / 123456（is_superuser=1，关联 admin）
--              operator / 123456（is_superuser=0，关联 operator）
--   2. 业务演示数据：5 个供应商、10 个模型、4 个 Prompt（含 4 个版本）、
--      3 个知识库、4 个文档、8 个分段、4 个工具、4 个 Agent（含 4 个版本）
--
-- 幂等与安全性（第一节 RBAC 种子）：
--   - 权限（permissions）按唯一键 code upsert：仅更新 name/description，不指定 id，
--     不会改写既有主键，也不会删除遗留旧权限行（如旧 agent:*、knowledge:*）；
--   - 角色（roles）按唯一键 code upsert；
--   - 内置角色 admin/operator 的权限绑定按「先删除该角色旧绑定，再按权限码写入目标
--     绑定」同步覆盖（admin → 1 条、operator → 19 条）；自定义角色及绑定不受影响；
--   - 账号（users）按 username INSERT IGNORE：已存在时不重置密码/邮箱，仅确保
--     is_active 与 is_superuser 状态（admin=1/1，operator=1/0）；
--   - user_roles 按 username/code 动态查询 ID 后 INSERT IGNORE，不假定自增 ID。
--   因此第一节可在旧版 init_data.py 生成的既有库上安全执行，无主键改写或越权绑定。
--
-- 业务演示数据说明（第二~七节）：
--   - 采用显式主键 + INSERT IGNORE，仅建议用于「全新库初始化」或演示/开发环境；
--     已有业务数据的生产库请跳过第二~七节（或仅执行第一节 RBAC 种子），
--     以免因主键/唯一键冲突产生非预期的部分跳过。
--   - 密码哈希由项目 bcrypt（src/utils/password_utils.py）生成，明文为 123456。
--   - Redis 不包含关系表；验证码等临时数据由应用运行时写入（键 captcha:{uuid}，
--     TTL 300s），无需本脚本初始化。
-- =====================================================================

SET NAMES utf8mb4;
USE `chenguang`;

START TRANSACTION;

-- ---------------------------------------------------------------------
-- 一、RBAC 种子数据（幂等，可在已有库安全执行）
-- ---------------------------------------------------------------------

-- 1.1 权限清单（46 条，按 code 幂等 upsert）

INSERT INTO `permissions` (`code`, `name`, `description`) VALUES
    ('user:list', '查看用户', '用户列表与详情查询'),
    ('user:create', '创建用户', '创建用户'),
    ('user:update', '修改用户', '修改用户信息（预留，当前无对应接口）'),
    ('user:delete', '删除用户', '删除用户'),
    ('user:assign', '分配角色', '给用户分配角色'),
    ('role:list', '查看角色', '角色列表与详情查询'),
    ('role:create', '创建角色', '创建角色'),
    ('role:update', '修改角色', '修改角色名称与描述'),
    ('role:delete', '删除角色', '删除角色'),
    ('role:assign', '分配权限', '给角色分配权限'),
    ('permission:list', '查看权限', '权限列表与详情查询'),
    ('permission:create', '创建权限', '创建权限'),
    ('permission:update', '修改权限', '修改权限名称与描述'),
    ('permission:delete', '删除权限', '删除权限'),
    ('provider:list', '查看供应商', '模型供应商列表与详情查询'),
    ('provider:create', '创建供应商', '创建模型供应商'),
    ('provider:update', '修改供应商', '修改模型供应商'),
    ('provider:delete', '删除供应商', '删除模型供应商'),
    ('provider:test', '测试供应商连接', '测试模型供应商连接'),
    ('model:list', '查看模型', '模型列表与详情查询'),
    ('model:create', '创建模型', '添加模型'),
    ('model:update', '修改模型', '更新模型'),
    ('model:delete', '删除模型', '删除模型'),
    ('prompt:list', '查看 Prompt', 'Prompt 列表、详情与版本查询'),
    ('prompt:create', '创建 Prompt', '创建 Prompt'),
    ('prompt:update', '修改 Prompt', '更新 Prompt'),
    ('prompt:delete', '删除 Prompt', '删除 Prompt'),
    ('prompt:publish', '发布 Prompt', '发布与回滚 Prompt 版本'),
    ('knowledge:list', '查看知识库', '知识库、文档、分段查询'),
    ('knowledge:create', '创建知识库', '创建知识库'),
    ('knowledge:update', '修改知识库', '更新知识库、配置、文档重试、分段编辑'),
    ('knowledge:delete', '删除知识库', '删除知识库、文档、分段'),
    ('knowledge:upload', '上传文档', '上传知识库文档'),
    ('knowledge:test', '检索测试', '知识库检索测试'),
    ('tool:list', '查看工具', '工具列表与详情查询'),
    ('tool:create', '创建工具', '注册工具'),
    ('tool:update', '修改工具', '更新、启用、禁用工具'),
    ('tool:delete', '删除工具', '删除工具'),
    ('tool:test', '测试工具', '测试工具'),
    ('agent:list', '查看 Agent', 'Agent 列表、详情与版本查询'),
    ('agent:create', '创建 Agent', '创建 Agent'),
    ('agent:update', '修改 Agent', '更新 Agent'),
    ('agent:delete', '删除 Agent', '删除 Agent'),
    ('agent:control', '启停 Agent', '启动与停止 Agent'),
    ('agent:publish', '发布 Agent', '发布与回滚 Agent 版本'),
    ('*', '全部权限', '拥有系统全部权限')
ON DUPLICATE KEY UPDATE
    `name` = VALUES(`name`),
    `description` = VALUES(`description`);

-- 1.2 内置角色（2 个，按 code 幂等 upsert）

INSERT INTO `roles` (`code`, `name`, `description`) VALUES
    ('admin', '管理员', '系统管理员，拥有全部权限'),
    ('operator', '运营人员', '日常业务操作人员')
ON DUPLICATE KEY UPDATE
    `name` = VALUES(`name`),
    `description` = VALUES(`description`);

-- 1.3 内置角色权限绑定同步：先清理 admin/operator 的旧绑定，再按权限码写入目标绑定

--     admin → *（1 条）；operator → 19 条业务权限（不含任何 :delete 与系统管理权限）

DELETE rp
FROM `role_permissions` rp
JOIN `roles` r ON r.id = rp.role_id
WHERE r.code IN ('admin', 'operator');

INSERT IGNORE INTO `role_permissions` (`role_id`, `permission_id`)
SELECT r.id, p.id
FROM `roles` r
JOIN `permissions` p ON p.code = '*'
WHERE r.code = 'admin';

INSERT IGNORE INTO `role_permissions` (`role_id`, `permission_id`)
SELECT r.id, p.id
FROM `roles` r
JOIN `permissions` p ON p.code IN (
    'agent:list',
    'agent:create',
    'agent:update',
    'agent:control',
    'agent:publish',
    'model:list',
    'provider:list',
    'prompt:list',
    'prompt:create',
    'prompt:update',
    'prompt:publish',
    'knowledge:list',
    'knowledge:create',
    'knowledge:update',
    'knowledge:upload',
    'knowledge:test',
    'tool:list',
    'tool:update',
    'tool:test'
)
WHERE r.code = 'operator';

-- 1.4 演示账号：不存在则创建；已存在不重置密码/邮箱，仅确保启用与超管状态

INSERT IGNORE INTO `users` (`username`, `email`, `hashed_password`, `is_active`, `is_superuser`) VALUES
    ('admin', 'admin@example.com', '$2b$12$Kuxax6Rj6z/Xsj1CNIDoROeX79a1.fPUrSZ/gRJ4FdrEkt.UQUPkq', 1, 1),
    ('operator', 'operator@example.com', '$2b$12$Kuxax6Rj6z/Xsj1CNIDoROeX79a1.fPUrSZ/gRJ4FdrEkt.UQUPkq', 1, 0);

UPDATE `users` SET `is_active` = 1, `is_superuser` = 1 WHERE `username` = 'admin';

UPDATE `users` SET `is_active` = 1, `is_superuser` = 0 WHERE `username` = 'operator';


-- 1.5 账号-角色关联（按 username / code 动态查询，INSERT IGNORE 防重复）

INSERT IGNORE INTO `user_roles` (`user_id`, `role_id`)
SELECT u.id, r.id FROM `users` u JOIN `roles` r ON r.code = 'admin' WHERE u.username = 'admin';

INSERT IGNORE INTO `user_roles` (`user_id`, `role_id`)
SELECT u.id, r.id FROM `users` u JOIN `roles` r ON r.code = 'operator' WHERE u.username = 'operator';


-- =====================================================================
-- 以下第二~七节为业务演示数据（显式主键 + INSERT IGNORE）
-- 仅用于全新库初始化或演示/开发环境；生产库请跳过本段。
-- =====================================================================


-- ---------------------------------------------------------------------
-- 二、业务演示数据：模型供应商
-- ---------------------------------------------------------------------

INSERT IGNORE INTO `model_providers` (`id`, `name`, `type`, `status`, `endpoint`, `api_key`, `description`) VALUES
    (1, 'OpenAI', 'openai', 'connected', 'https://api.openai.com/v1', 'sk-demo-openai-key', 'OpenAI 官方 API，支持 GPT-4o 等模型'),
    (2, 'Anthropic', 'anthropic', 'connected', 'https://api.anthropic.com', 'sk-ant-demo-key', 'Anthropic Claude 系列模型'),
    (3, '阿里云通义千问', 'aliyun', 'connected', 'https://dashscope.aliyuncs.com/compatible-mode/v1', 'sk-demo-aliyun-key', '阿里云通义千问大模型服务'),
    (4, '智谱AI', 'custom', 'connected', 'https://open.bigmodel.cn/api/paas/v4', 'sk-demo-zhipu-key', '智谱 AI GLM 系列模型'),
    (5, 'DeepSeek', 'custom', 'connected', 'https://api.deepseek.com', 'sk-demo-deepseek-key', '深度求索 DeepSeek 大模型');

-- ---------------------------------------------------------------------
-- 三、业务演示数据：大语言模型
-- ---------------------------------------------------------------------

INSERT IGNORE INTO `models` (`id`, `name`, `model_id`, `provider_id`, `capabilities`, `context_length`, `status`, `input_price`, `output_price`, `currency`, `is_default`, `description`) VALUES
    (1, 'GPT-4o', 'gpt-4o', 1, 'function_call,vision,streaming', 128000, 'available', 5.000000, 15.000000, 'USD', 1, 'OpenAI 旗舰多模态模型，支持视觉与工具调用'),
    (2, 'GPT-4o Mini', 'gpt-4o-mini', 1, 'function_call,streaming', 128000, 'available', 0.150000, 0.600000, 'USD', 0, '轻量高效，适合日常对话与简单任务'),
    (3, 'Claude 3.5 Sonnet', 'claude-3-5-sonnet-20241022', 2, 'function_call,streaming', 200000, 'available', 3.000000, 15.000000, 'USD', 0, 'Anthropic 新一代主力模型，长上下文表现优秀'),
    (4, 'Claude 3.5 Haiku', 'claude-3-5-haiku-20241022', 2, 'streaming', 200000, 'available', 0.800000, 4.000000, 'USD', 0, 'Anthropic 轻量快速模型'),
    (5, '通义千问 Qwen-Max', 'qwen-max', 3, 'function_call,streaming', 32000, 'available', 0.800000, 2.000000, 'USD', 0, '阿里云旗舰推理模型'),
    (6, '通义千问 Qwen-Plus', 'qwen-plus', 3, 'function_call,streaming', 128000, 'available', 0.280000, 0.920000, 'USD', 0, '通义千问高性价比模型'),
    (7, '智谱 GLM-4', 'glm-4', 4, 'function_call,streaming', 128000, 'available', 1.000000, 1.000000, 'USD', 0, '智谱 AI 通用大模型'),
    (8, '智谱 GLM-4-Flash', 'glm-4-flash', 4, 'streaming', 128000, 'available', 0.050000, 0.050000, 'USD', 0, '智谱免费轻量模型'),
    (9, 'DeepSeek Chat', 'deepseek-chat', 5, 'function_call,streaming', 64000, 'available', 0.050000, 0.280000, 'USD', 0, 'DeepSeek 通用对话模型'),
    (10, 'DeepSeek Coder', 'deepseek-coder', 5, 'function_call,streaming', 128000, 'available', 0.140000, 0.280000, 'USD', 0, 'DeepSeek 代码生成专用模型');

-- ---------------------------------------------------------------------
-- 四、业务演示数据：Prompt 与版本
-- ---------------------------------------------------------------------

INSERT IGNORE INTO `prompts` (`id`, `name`, `description`, `category`, `tags`, `content`, `variables`, `version`, `status`, `created_by`) VALUES
    (1, '智能客服助手', '通用智能客服系统提示词', 'customer_service', '["客服","问答","通用"]', '你是一位专业、耐心的智能客服助手。\n请遵循以下原则：\n1. 始终使用礼貌、友好的语气回复用户。\n2. 当不确定答案时，诚实告知并建议联系人工客服。\n3. 优先使用知识库中的信息回答，不要编造事实。\n4. 回复简洁明了，避免长篇大论。\n\n用户问题：{{question}}', '[{"name":"question","description":"用户提出的问题","type":"string"}]', 'v1.0', 'published', 'admin'),
    (2, '代码审查专家', '对代码进行专业审查并给出改进建议', 'development', '["代码","审查","开发"]', '你是一位资深代码审查专家。请对以下代码进行审查：\n\n代码：\n```{{language}}\n{{code}}\n```\n\n请从以下维度分析：\n1. 正确性：是否存在逻辑错误或边界问题\n2. 性能：是否有可优化的空间\n3. 安全性：是否存在潜在安全隐患\n4. 可读性：命名、结构是否清晰\n5. 给出具体改进建议', '[{"name":"language","description":"编程语言","type":"string"},{"name":"code","description":"待审查的代码","type":"text"}]', 'v1.0', 'published', 'admin'),
    (3, '文案润色助手', '润色和优化中文文案', 'writing', '["文案","润色","中文"]', '你是一位资深中文文案编辑。请对以下文案进行润色优化：\n\n原文：\n{{text}}\n\n要求：\n- 保持原意不变\n- 语言更流畅、专业\n- 突出核心卖点\n- 控制在 {{max_length}} 字以内', '[{"name":"text","description":"原始文案","type":"text"},{"name":"max_length","description":"最大字数","type":"number"}]', 'v1.0', 'published', 'admin'),
    (4, '多语言翻译', '将文本翻译为指定语言', 'translation', '["翻译","多语言"]', '你是一位专业翻译。请将以下文本翻译为 {{target_language}}。\n要求：\n- 准确传达原意\n- 符合目标语言表达习惯\n- 保留专业术语\n\n原文：\n{{text}}', '[{"name":"target_language","description":"目标语言","type":"string"},{"name":"text","description":"待翻译文本","type":"text"}]', 'v1.0', 'draft', 'admin');

INSERT IGNORE INTO `prompt_versions` (`id`, `prompt_id`, `version`, `content`, `changelog`, `is_current`, `published_by`, `published_at`) VALUES
    (1, 1, 'v1.0', '你是一位专业、耐心的智能客服助手。\n请遵循以下原则：\n1. 始终使用礼貌、友好的语气回复用户。\n2. 当不确定答案时，诚实告知并建议联系人工客服。\n3. 优先使用知识库中的信息回答，不要编造事实。\n4. 回复简洁明了，避免长篇大论。\n\n用户问题：{{question}}', '初始版本', 1, 'admin', NOW()),
    (2, 2, 'v1.0', '你是一位资深代码审查专家。请对以下代码进行审查：\n\n代码：\n```{{language}}\n{{code}}\n```\n\n请从以下维度分析：\n1. 正确性：是否存在逻辑错误或边界问题\n2. 性能：是否有可优化的空间\n3. 安全性：是否存在潜在安全隐患\n4. 可读性：命名、结构是否清晰\n5. 给出具体改进建议', '初始版本', 1, 'admin', NOW()),
    (3, 3, 'v1.0', '你是一位资深中文文案编辑。请对以下文案进行润色优化：\n\n原文：\n{{text}}\n\n要求：\n- 保持原意不变\n- 语言更流畅、专业\n- 突出核心卖点\n- 控制在 {{max_length}} 字以内', '初始版本', 1, 'admin', NOW()),
    (4, 4, 'v1.0', '你是一位专业翻译。请将以下文本翻译为 {{target_language}}。\n要求：\n- 准确传达原意\n- 符合目标语言表达习惯\n- 保留专业术语\n\n原文：\n{{text}}', '初始版本', 1, 'admin', NOW());

-- ---------------------------------------------------------------------
-- 五、业务演示数据：知识库、文档、分段
-- ---------------------------------------------------------------------

INSERT IGNORE INTO `knowledge_bases` (`id`, `name`, `description`, `status`, `document_count`, `segment_count`, `embedding_model`, `chunk_method`, `chunk_size`, `chunk_overlap`, `retrieval_strategy`, `top_k`, `similarity_threshold`, `created_by`) VALUES
    (1, '产品帮助中心', '产品使用文档、常见问题与操作指南', 'ready', 2, 4, 'text-embedding-ada-002', 'paragraph', 500, 50, 'hybrid', 5, 0.7, 'admin'),
    (2, '公司规章制度', '公司内部制度、考勤、报销等规范文档', 'ready', 1, 2, 'text-embedding-ada-002', 'fixed', 500, 50, 'vector', 3, 0.75, 'admin'),
    (3, '技术知识库', '研发团队技术文档、架构设计与最佳实践', 'indexing', 1, 2, 'text-embedding-ada-002', 'sentence', 300, 30, 'hybrid', 5, 0.7, 'admin');

INSERT IGNORE INTO `documents` (`id`, `knowledge_base_id`, `file_name`, `file_type`, `file_size`, `minio_path`, `status`, `segment_count`, `word_count`, `error_message`, `uploaded_by`, `processed_at`) VALUES
    (1, 1, '快速入门指南.md', 'md', '4.2 KB', '1/快速入门指南.md', 'completed', 2, 320, NULL, 'admin', NOW()),
    (2, 1, '常见问题FAQ.md', 'md', '2.8 KB', '1/常见问题FAQ.md', 'completed', 2, 280, NULL, 'admin', NOW()),
    (3, 2, '员工考勤制度.pdf', 'pdf', '156 KB', '2/员工考勤制度.pdf', 'completed', 2, 410, NULL, 'admin', NOW()),
    (4, 3, '后端架构设计.md', 'md', '6.5 KB', '3/后端架构设计.md', 'completed', 2, 580, NULL, 'admin', NOW());

INSERT IGNORE INTO `segments` (`id`, `knowledge_base_id`, `document_id`, `position`, `content`, `word_count`, `token_count`, `hit_count`) VALUES
    (1, 1, 1, 1, '辰光Agent平台是一个一站式 AI Agent 管理平台，支持模型管理、Prompt 编排、知识库 RAG、工具调用和 Agent 版本发布。登录后，管理员可在左侧导航栏进入各模块。', 92, 46, 7),
    (2, 1, 1, 2, '快速创建第一个 Agent：进入「Agent 管理」点击「新建」，填写名称、选择绑定模型和知识库，配置系统提示词后保存即可。发布版本后可在对话测试中体验效果。', 79, 39, 4),
    (3, 1, 2, 1, '如何重置密码？管理员可在「用户管理」中对指定用户执行重置密码操作，重置后密码为 123456，建议用户首次登录后修改。', 59, 29, 7),
    (4, 1, 2, 2, '知识库支持哪些文件格式？目前支持 TXT、Markdown、PDF、DOCX、HTML、CSV 六种格式，单个文件建议不超过 10MB。', 68, 34, 4),
    (5, 2, 3, 1, '公司实行标准工时制，工作日为周一至周五，上午 9:00 至下午 18:00，午休 12:00-13:30。迟到 30 分钟以内扣半天年假，超过 30 分钟计旷工半天。', 83, 41, 7),
    (6, 2, 3, 2, '报销流程：员工在 OA 系统提交报销单，附发票原件照片，经部门主管审批后转交财务复核，一般 5 个工作日内到账。单次报销超过 5000 元需总监加签。', 75, 37, 4),
    (7, 3, 4, 1, '后端采用 FastAPI + SQLAlchemy 2.0 异步架构，按模块划分 model/schema/repository/service/api 五层结构。数据库支持 MySQL 8.4，缓存使用 Redis，对象存储使用 MinIO。', 122, 61, 7),
    (8, 3, 4, 2, '认证采用 JWT Bearer Token，登录态与验证码存储于 Redis。接口统一返回 ResponseSchema 结构 {code, message, data}，业务异常通过 BizException 抛出。', 109, 54, 4);

-- ---------------------------------------------------------------------
-- 六、业务演示数据：工具
-- ---------------------------------------------------------------------

INSERT IGNORE INTO `tools` (`id`, `name`, `description`, `type`, `status`, `config`, `function_definition`, `call_count_7d`, `success_rate`, `avg_latency`, `created_by`) VALUES
    (1, '天气查询', '查询指定城市的实时天气信息', 'http_api', 'enabled', '{"method":"GET","url":"https://api.weather.example.com/current","headers":{"X-API-Key":"demo-key"}}', '{"name":"get_weather","description":"查询指定城市的天气","parameters":{"type":"object","properties":{"city":{"type":"string","description":"城市名称，如 北京"}},"required":["city"]}}', 128, 98.50, 230, 'admin'),
    (2, '网络搜索', '调用搜索引擎获取最新信息', 'http_api', 'enabled', '{"method":"POST","url":"https://api.search.example.com/v1/search"}', '{"name":"web_search","description":"搜索互联网信息","parameters":{"type":"object","properties":{"query":{"type":"string","description":"搜索关键词"},"num":{"type":"integer","description":"返回结果数","default":5}},"required":["query"]}}', 356, 95.20, 480, 'admin'),
    (3, '计算器', '执行数学表达式计算', 'builtin', 'enabled', '{"precision":10}', '{"name":"calculator","description":"计算数学表达式","parameters":{"type":"object","properties":{"expression":{"type":"string","description":"数学表达式，如 2+3*4"}},"required":["expression"]}}', 89, 99.80, 12, 'admin'),
    (4, '代码执行器', '在沙箱环境中执行 Python 代码并返回结果', 'builtin', 'disabled', '{"timeout":30,"memory_limit":"512M"}', '{"name":"run_code","description":"执行 Python 代码","parameters":{"type":"object","properties":{"code":{"type":"string","description":"Python 代码"}},"required":["code"]}}', 0, 0.00, 0, 'admin');

-- ---------------------------------------------------------------------
-- 七、业务演示数据：Agent 与版本
-- ---------------------------------------------------------------------

INSERT IGNORE INTO `agents` (`id`, `name`, `description`, `type`, `status`, `model_id`, `config`, `success_rate`, `call_count_7d`, `version`, `created_by`) VALUES
    (1, '智能客服助手', '基于知识库的智能客服，回答产品使用问题', 'conversation', 'active', 1, '{"system_prompt":"你是辰光Agent平台的智能客服助手，请基于知识库回答用户问题。","temperature":0.7,"max_tokens":2048,"knowledge_base":"产品帮助中心"}', 96.80, 1240, 'v1.2', 'admin'),
    (2, '代码审查助手', '自动审查代码质量并给出改进建议', 'analysis', 'active', 9, '{"system_prompt":"你是资深代码审查专家，从正确性、性能、安全、可读性维度审查代码。","temperature":0.3,"max_tokens":4096}', 92.30, 568, 'v1.0', 'admin'),
    (3, '营销文案生成器', '根据产品信息生成营销推广文案', 'creative', 'active', 6, '{"system_prompt":"你是资深营销文案编辑，擅长撰写吸引人的产品推广文案。","temperature":0.9,"max_tokens":1500}', 88.50, 320, 'v1.1', 'admin'),
    (4, '数据分析助手', '帮助分析数据并生成可视化报告建议', 'analysis', 'draft', 3, '{"system_prompt":"你是数据分析专家，能够解读数据并给出业务洞察。","temperature":0.5,"max_tokens":3000}', 0.00, 0, 'v0.1', 'admin');

INSERT IGNORE INTO `agent_versions` (`id`, `agent_id`, `version`, `config`, `changelog`, `is_current`, `published_by`, `published_at`) VALUES
    (1, 1, 'v1.2', '{"system_prompt":"你是辰光Agent平台的智能客服助手，请基于知识库回答用户问题。","temperature":0.7,"max_tokens":2048,"knowledge_base":"产品帮助中心"}', '初始发布版本', 1, 'admin', NOW()),
    (2, 2, 'v1.0', '{"system_prompt":"你是资深代码审查专家，从正确性、性能、安全、可读性维度审查代码。","temperature":0.3,"max_tokens":4096}', '初始发布版本', 1, 'admin', NOW()),
    (3, 3, 'v1.1', '{"system_prompt":"你是资深营销文案编辑，擅长撰写吸引人的产品推广文案。","temperature":0.9,"max_tokens":1500}', '初始发布版本', 1, 'admin', NOW()),
    (4, 4, 'v0.1', '{"system_prompt":"你是数据分析专家，能够解读数据并给出业务洞察。","temperature":0.5,"max_tokens":3000}', '初始发布版本', 1, 'admin', NOW());

COMMIT;

-- =====================================================================
-- 脚本结束：初始化数据写入完成
-- 全新库核对：permissions 46 行；roles 2 行；role_permissions 20 行（1 + 19）；
--       users 2 行；user_roles 2 行；model_providers 5 行；models 10 行；
--       prompts 4 行；prompt_versions 4 行；knowledge_bases 3 行；
--       documents 4 行；segments 8 行；tools 4 行；agents 4 行；agent_versions 4 行。
-- =====================================================================
