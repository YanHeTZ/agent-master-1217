/* 辰光 Agent 平台 · 静态原型演示数据（与 PRD V3 的权限码、角色和业务模块保持一致） */
(function () {
  'use strict';

  const OPERATOR_PERMISSIONS = [
    'agent:list', 'agent:create', 'agent:update', 'agent:control', 'agent:publish',
    'model:list', 'provider:list',
    'prompt:list', 'prompt:create', 'prompt:update', 'prompt:publish',
    'knowledge:list', 'knowledge:create', 'knowledge:update', 'knowledge:upload', 'knowledge:test',
    'tool:list', 'tool:update', 'tool:test'
  ];

  const MODULE_NAMES = {
    user: '用户', role: '角色', permission: '权限', provider: '供应商', model: '模型',
    prompt: 'Prompt', knowledge: '知识库', tool: '工具', agent: 'Agent', wildcard: '通配'
  };

  const PERMISSION_DEFS = [
    ['user', 'user:list', '查看用户列表', '分页查询用户、查看用户详情与角色'],
    ['user', 'user:create', '创建用户', '创建新的平台用户并设置初始密码'],
    ['user', 'user:update', '更新用户（预留）', '预留权限码，当前版本无用户更新接口'],
    ['user', 'user:delete', '删除用户', '删除指定用户账号'],
    ['user', 'user:assign', '分配用户角色', '为用户绑定或解绑角色（需配套 role:list）'],
    ['role', 'role:list', '查看角色列表', '分页查询角色与角色详情'],
    ['role', 'role:create', '创建角色', '创建自定义角色'],
    ['role', 'role:update', '更新角色', '修改角色名称、编码与描述'],
    ['role', 'role:delete', '删除角色', '删除自定义角色'],
    ['role', 'role:assign', '分配角色权限', '为角色绑定或解绑权限（需配套 permission:list）'],
    ['permission', 'permission:list', '查看权限列表', '分页查询权限码与权限详情'],
    ['permission', 'permission:create', '创建权限', '登记新的权限码'],
    ['permission', 'permission:update', '更新权限', '修改权限名称与描述'],
    ['permission', 'permission:delete', '删除权限', '删除权限码'],
    ['provider', 'provider:list', '查看供应商', '查看模型供应商列表与详情'],
    ['provider', 'provider:create', '新增供应商', '接入新的模型供应商'],
    ['provider', 'provider:update', '更新供应商', '修改供应商配置与凭证'],
    ['provider', 'provider:delete', '删除供应商', '删除模型供应商'],
    ['provider', 'provider:test', '测试供应商连接', '检测供应商端点连通性与鉴权'],
    ['model', 'model:list', '查看模型', '查看模型列表与模型详情'],
    ['model', 'model:create', '添加模型', '添加新的大语言模型（需配套 provider:list）'],
    ['model', 'model:update', '更新模型', '修改模型参数与计价（需配套 provider:list）'],
    ['model', 'model:delete', '删除模型', '删除已接入的模型'],
    ['prompt', 'prompt:list', '查看 Prompt', '查看 Prompt 列表、详情与版本'],
    ['prompt', 'prompt:create', '新建 Prompt', '创建 Prompt 模板'],
    ['prompt', 'prompt:update', '编辑 Prompt', '修改 Prompt 内容、变量与元信息'],
    ['prompt', 'prompt:delete', '删除 Prompt', '删除 Prompt 模板'],
    ['prompt', 'prompt:publish', '发布 Prompt', '发布新版本或回滚历史版本'],
    ['knowledge', 'knowledge:list', '查看知识库', '查看知识库、文档与分段'],
    ['knowledge', 'knowledge:create', '新建知识库', '创建知识库并配置分段与检索策略'],
    ['knowledge', 'knowledge:update', '更新知识库', '修改配置、重试文档、编辑分段'],
    ['knowledge', 'knowledge:delete', '删除知识库资源', '删除知识库、文档或分段'],
    ['knowledge', 'knowledge:upload', '上传文档', '向知识库上传文档文件'],
    ['knowledge', 'knowledge:test', '知识库检索测试', '执行检索测试并查看召回结果'],
    ['tool', 'tool:list', '查看工具', '查看工具列表与工具详情'],
    ['tool', 'tool:create', '注册工具', '注册 HTTP API、内置或自定义函数工具'],
    ['tool', 'tool:update', '更新工具', '编辑配置并启用或停用工具'],
    ['tool', 'tool:delete', '删除工具', '删除已注册的工具'],
    ['tool', 'tool:test', '测试工具', '在线调试工具并查看返回结果'],
    ['agent', 'agent:list', '查看 Agent', '查看 Agent 列表、详情与版本'],
    ['agent', 'agent:create', '新建 Agent', '创建新的 Agent'],
    ['agent', 'agent:update', '编辑 Agent', '修改 Agent 配置与编排'],
    ['agent', 'agent:delete', '删除 Agent', '删除 Agent 及其版本记录'],
    ['agent', 'agent:control', '启动/停止 Agent', '控制 Agent 的运行状态'],
    ['agent', 'agent:publish', '发布 Agent', '发布新版本或回滚历史版本'],
    ['wildcard', '*', '全部权限', '通配权限，匹配系统内全部权限码']
  ];

  const permissions = PERMISSION_DEFS.map((p, index) => ({
    id: index + 1,
    module: p[0],
    moduleName: MODULE_NAMES[p[0]],
    code: p[1],
    name: p[2],
    desc: p[3],
    createdAt: '2026-11-02'
  }));

  const roles = [
    {
      id: 1, code: 'admin', name: '管理员', builtin: true, users: 2,
      desc: '平台超级管理员，绑定通配权限 *，可访问全部功能并管理用户、角色与权限。',
      permissions: ['*'], updatedAt: '2026-12-18 08:00'
    },
    {
      id: 2, code: 'operator', name: '运营人员', builtin: true, users: 5,
      desc: '负责智能体日常运营：可创建与编辑业务资产、发布与启停 Agent，不含删除类与系统管理权限。',
      permissions: OPERATOR_PERMISSIONS, updatedAt: '2026-12-18 08:00'
    },
    {
      id: 3, code: 'knowledge_ops', name: '知识库运营', builtin: false, users: 2,
      desc: '维护知识库文档、分段与检索质量，可更新关联的 Prompt。',
      permissions: ['knowledge:list', 'knowledge:create', 'knowledge:update', 'knowledge:upload', 'knowledge:test', 'prompt:list', 'prompt:update', 'tool:list'],
      updatedAt: '2026-12-12 15:24'
    },
    {
      id: 4, code: 'model_engineer', name: '模型工程师', builtin: false, users: 2,
      desc: '负责模型与供应商接入、连通性测试及工具调试。',
      permissions: ['model:list', 'model:create', 'model:update', 'model:delete', 'provider:list', 'provider:create', 'provider:update', 'provider:delete', 'provider:test', 'tool:list', 'tool:test'],
      updatedAt: '2026-12-10 11:08'
    },
    {
      id: 5, code: 'auditor', name: '审计观察员', builtin: false, users: 1,
      desc: '只读访问系统管理与业务模块列表，用于合规审计与巡检。',
      permissions: ['user:list', 'role:list', 'permission:list', 'agent:list', 'model:list', 'provider:list', 'prompt:list', 'knowledge:list', 'tool:list'],
      updatedAt: '2026-12-08 09:30'
    },
    {
      id: 6, code: 'viewer', name: '只读访客', builtin: false, users: 4,
      desc: '仅可浏览业务模块的列表与详情，不具备任何写入或执行权限。',
      permissions: ['agent:list', 'model:list', 'provider:list', 'prompt:list', 'knowledge:list', 'tool:list'],
      updatedAt: '2026-12-05 16:42'
    }
  ];

  const users = [
    { id: 1, username: 'admin', name: '管理员', email: 'admin@chenguang.ai', roleCodes: ['admin'], isSuperuser: true, active: true, lastLogin: '2026-12-18 09:38', createdAt: '2026-11-02 10:00' },
    { id: 2, username: 'operator', name: '运营人员', email: 'operator@chenguang.ai', roleCodes: ['operator'], isSuperuser: false, active: true, lastLogin: '2026-12-18 09:12', createdAt: '2026-11-02 10:05' },
    { id: 3, username: 'lin.zhixia', name: '林知夏', email: 'lin.zhixia@chenguang.ai', roleCodes: ['admin', 'knowledge_ops'], isSuperuser: false, active: true, lastLogin: '2026-12-18 08:56', createdAt: '2026-11-03 09:20' },
    { id: 4, username: 'chen.yan', name: '陈砚', email: 'chen.yan@chenguang.ai', roleCodes: ['operator'], isSuperuser: false, active: true, lastLogin: '2026-12-17 18:40', createdAt: '2026-11-05 14:12' },
    { id: 5, username: 'su.he', name: '苏禾', email: 'su.he@chenguang.ai', roleCodes: ['model_engineer'], isSuperuser: false, active: true, lastLogin: '2026-12-18 09:05', createdAt: '2026-11-06 11:30' },
    { id: 6, username: 'zhou.yu', name: '周屿', email: 'zhou.yu@chenguang.ai', roleCodes: ['viewer'], isSuperuser: false, active: true, lastLogin: '2026-12-17 16:22', createdAt: '2026-11-08 10:45' },
    { id: 7, username: 'shen.xing', name: '沈星', email: 'shen.xing@chenguang.ai', roleCodes: ['knowledge_ops'], isSuperuser: false, active: true, lastLogin: '2026-12-18 08:31', createdAt: '2026-11-09 13:18' },
    { id: 8, username: 'gu.yan', name: '顾言', email: 'gu.yan@chenguang.ai', roleCodes: ['operator', 'viewer'], isSuperuser: false, active: true, lastLogin: '2026-12-17 15:08', createdAt: '2026-11-10 09:54' },
    { id: 9, username: 'ye.cheng', name: '叶澄', email: 'ye.cheng@chenguang.ai', roleCodes: ['model_engineer'], isSuperuser: false, active: false, lastLogin: '2026-12-02 14:30', createdAt: '2026-11-12 16:06' },
    { id: 10, username: 'xu.mo', name: '许墨', email: 'xu.mo@chenguang.ai', roleCodes: ['viewer'], isSuperuser: false, active: true, lastLogin: '2026-12-16 11:14', createdAt: '2026-11-15 10:28' },
    { id: 11, username: 'lu.yao', name: '陆遥', email: 'lu.yao@chenguang.ai', roleCodes: ['operator'], isSuperuser: false, active: true, lastLogin: '2026-12-17 09:47', createdAt: '2026-11-18 09:12' },
    { id: 12, username: 'jiang.wan', name: '江晚', email: 'jiang.wan@chenguang.ai', roleCodes: ['viewer', 'auditor'], isSuperuser: false, active: true, lastLogin: '2026-12-15 17:36', createdAt: '2026-11-20 15:00' },
    { id: 13, username: 'song.qiao', name: '宋乔', email: 'song.qiao@chenguang.ai', roleCodes: ['operator'], isSuperuser: false, active: true, lastLogin: '2026-12-17 13:25', createdAt: '2026-11-24 11:42' }
  ];

  const agents = [
    {
      id: 1, name: '智能客服助手', desc: '基于产品帮助中心知识库，回答产品使用、订单与售后问题', type: 'conversation', typeLabel: '对话型', status: 'active', statusLabel: '运行中',
      modelId: 5, modelName: '通义千问 Qwen-Max', version: 'v2.4', calls7d: 193610, successRate: 98.4, avgLatency: 1.8, cost7d: 452.0, updatedAt: '2026-12-18 09:42', owner: '林知夏',
      tags: ['客服', 'RAG'], promptName: '智能客服助手', temperature: 0.3, maxTokens: 2048, topP: 0.8,
      systemPrompt: '你是辰光 Agent 平台的智能客服助手「小辰」。请优先依据知识库中的内容回答用户问题；当知识库没有明确依据时，如实说明并建议转人工客服。回答保持简洁、礼貌，必要时先确认订单号或账号信息。',
      knowledge: ['产品帮助中心', '售后服务 FAQ 库'], tools: ['订单查询', '企业微信通知'], welcome: '你好，我是小辰。可以帮你查询订单、了解产品功能或处理售后问题。',
      suggestions: ['如何申请退换货？', '帮我查询订单 CG202612180042', '企业版如何升级套餐？'],
      versions: [
        { version: 'v2.4', changelog: '接入订单查询工具，优化退换货话术', publishedBy: '林知夏', publishedAt: '2026-12-18 09:42', current: true },
        { version: 'v2.3', changelog: '补充售后服务 FAQ 知识库，提高召回阈值至 0.72', publishedBy: '沈星', publishedAt: '2026-12-11 16:20', current: false },
        { version: 'v2.2', changelog: '调整系统提示词，增加转人工判断', publishedBy: '林知夏', publishedAt: '2026-12-04 10:05', current: false },
        { version: 'v2.1', changelog: '切换模型为 Qwen-Max，温度由 0.5 降至 0.3', publishedBy: '苏禾', publishedAt: '2026-11-26 14:48', current: false }
      ]
    },
    {
      id: 2, name: '代码审查助手', desc: '自动审查代码质量、安全风险并给出可执行的改进建议', type: 'analysis', typeLabel: '分析型', status: 'active', statusLabel: '运行中',
      modelId: 10, modelName: 'DeepSeek Coder', version: 'v1.6', calls7d: 116910, successRate: 94.7, avgLatency: 3.4, cost7d: 162.6, updatedAt: '2026-12-18 09:15', owner: '苏禾',
      tags: ['研发', '代码'], promptName: '代码审查专家', temperature: 0.2, maxTokens: 4096, topP: 0.9,
      systemPrompt: '你是资深代码审查专家，从正确性、性能、安全性与可读性四个维度审查代码，并给出具体、可执行的修改建议。',
      knowledge: ['技术知识库'], tools: ['代码执行器'], welcome: '粘贴代码片段或合并请求链接，我会给出结构化的审查意见。',
      suggestions: ['审查这段 FastAPI 路由代码', '找出潜在的 SQL 注入风险', '优化这段循环的性能'],
      versions: [
        { version: 'v1.6', changelog: '增加安全审查维度', publishedBy: '苏禾', publishedAt: '2026-12-18 09:15', current: true },
        { version: 'v1.5', changelog: '支持多文件上下文合并', publishedBy: '苏禾', publishedAt: '2026-12-06 11:30', current: false },
        { version: 'v1.4', changelog: '调整输出格式为「问题-依据-建议」', publishedBy: '陈砚', publishedAt: '2026-11-28 17:02', current: false }
      ]
    },
    {
      id: 3, name: '营销文案生成器', desc: '根据产品卖点与目标人群生成多风格营销推广文案', type: 'creative', typeLabel: '创作型', status: 'active', statusLabel: '运行中',
      modelId: 6, modelName: '通义千问 Qwen-Plus', version: 'v1.8', calls7d: 92000, successRate: 91.2, avgLatency: 2.6, cost7d: 206.3, updatedAt: '2026-12-17 18:20', owner: '陈砚',
      tags: ['营销', '文案'], promptName: '文案润色助手', temperature: 0.8, maxTokens: 1500, topP: 0.95,
      systemPrompt: '你是资深品牌营销文案编辑，擅长为不同渠道撰写简洁、有记忆点的中文推广文案。',
      knowledge: ['产品帮助中心'], tools: [], welcome: '告诉我产品卖点、目标人群和投放渠道，我来生成文案。',
      suggestions: ['为新品发布会写一段朋友圈文案', '生成 3 版小红书标题', '把这段介绍压缩到 80 字'],
      versions: [
        { version: 'v1.8', changelog: '新增小红书与短视频脚本模板', publishedBy: '陈砚', publishedAt: '2026-12-17 18:20', current: true },
        { version: 'v1.7', changelog: '支持指定字数与语气', publishedBy: '陈砚', publishedAt: '2026-12-09 15:36', current: false }
      ]
    },
    {
      id: 4, name: '数据分析助手', desc: '解读业务数据、生成分析结论与可视化建议', type: 'analysis', typeLabel: '分析型', status: 'active', statusLabel: '运行中',
      modelId: 3, modelName: 'Claude 3.5 Sonnet', version: 'v1.2', calls7d: 81110, successRate: 96.1, avgLatency: 3.9, cost7d: 573.2, updatedAt: '2026-12-17 16:04', owner: '苏禾',
      tags: ['分析', 'BI'], promptName: '数据分析洞察', temperature: 0.4, maxTokens: 3000, topP: 0.9,
      systemPrompt: '你是数据分析专家。请基于给定的指标与明细数据，先给出核心结论，再列出支撑依据与下一步行动建议。',
      knowledge: ['行业研报库'], tools: ['计算器', '文件解析'], welcome: '上传或粘贴数据摘要，我会帮你提炼关键洞察。',
      suggestions: ['分析本月调用量增长原因', '对比各 Agent 的成功率', '生成一份周度运营简报'],
      versions: [
        { version: 'v1.2', changelog: '输出结构升级为结论-依据-行动', publishedBy: '苏禾', publishedAt: '2026-12-17 16:04', current: true },
        { version: 'v1.1', changelog: '接入 SQL 查询工具', publishedBy: '苏禾', publishedAt: '2026-12-03 10:12', current: false }
      ]
    },
    {
      id: 5, name: '工单分流助手', desc: '识别工单意图与紧急程度，自动路由到对应处理队列', type: 'workflow', typeLabel: '工作流', status: 'active', statusLabel: '运行中',
      modelId: 6, modelName: '通义千问 Qwen-Plus', version: 'v1.4', calls7d: 71340, successRate: 97.8, avgLatency: 1.1, cost7d: 87.3, updatedAt: '2026-12-18 08:50', owner: '林知夏',
      tags: ['工单', '自动化'], promptName: '工单分流分类', temperature: 0.1, maxTokens: 1024, topP: 0.8,
      systemPrompt: '你是工单分流助手。根据工单内容判断业务分类与紧急等级，并输出 JSON：{category, priority, queue, reason}。',
      knowledge: ['客服话术库'], tools: ['工单创建', '企业微信通知'], welcome: '提交工单文本即可获得分类与路由建议。',
      suggestions: ['这条工单应该分给哪个队列？', '判断该问题的紧急等级'],
      versions: [
        { version: 'v1.4', changelog: '新增退款类工单优先级规则', publishedBy: '林知夏', publishedAt: '2026-12-18 08:50', current: true },
        { version: 'v1.3', changelog: '接入工单创建工具', publishedBy: '陈砚', publishedAt: '2026-12-08 13:40', current: false }
      ]
    },
    {
      id: 6, name: '合同条款审查', desc: '识别合同中的风险条款、缺失条款并生成审查意见', type: 'tool', typeLabel: '工具型', status: 'active', statusLabel: '运行中',
      modelId: 7, modelName: '智谱 GLM-4', version: 'v1.1', calls7d: 27920, successRate: 93.4, avgLatency: 4.2, cost7d: 100.0, updatedAt: '2026-12-16 15:30', owner: '林知夏',
      tags: ['法务', '审查'], promptName: '合同条款审查', temperature: 0.2, maxTokens: 4096, topP: 0.85,
      systemPrompt: '你是企业法务助手。请以审慎、客观的语气指出合同条款中的风险点，并标注相关条款编号。',
      knowledge: ['合同模板库', '公司规章制度'], tools: ['文件解析'], welcome: '上传合同文档，我会按风险等级输出审查清单。',
      suggestions: ['审查这份采购合同的违约责任条款', '检查保密条款是否完整'],
      versions: [
        { version: 'v1.1', changelog: '新增付款周期风险检测', publishedBy: '林知夏', publishedAt: '2026-12-16 15:30', current: true },
        { version: 'v1.0', changelog: '首次发布', publishedBy: '林知夏', publishedAt: '2026-11-29 09:18', current: false }
      ]
    },
    {
      id: 7, name: '会议纪要整理', desc: '将会议录音转写文本整理为决议、待办与负责人清单', type: 'conversation', typeLabel: '对话型', status: 'active', statusLabel: '运行中',
      modelId: 2, modelName: 'GPT-4o Mini', version: 'v1.3', calls7d: 21690, successRate: 96.8, avgLatency: 2.2, cost7d: 33.8, updatedAt: '2026-12-17 11:12', owner: '陈砚',
      tags: ['效率', '会议'], promptName: '会议纪要整理', temperature: 0.3, maxTokens: 3000, topP: 0.9,
      systemPrompt: '你是会议纪要助手。请提取会议主题、关键结论、待办事项及负责人，并以清晰的分点结构输出。',
      knowledge: [], tools: ['文件解析', '日历日程'], welcome: '粘贴会议转写文本，我会整理成结构化纪要。',
      suggestions: ['整理今天的周会记录', '提取待办事项与负责人'],
      versions: [
        { version: 'v1.3', changelog: '增加待办负责人与截止时间识别', publishedBy: '陈砚', publishedAt: '2026-12-17 11:12', current: true },
        { version: 'v1.2', changelog: '接入文件解析工具', publishedBy: '陈砚', publishedAt: '2026-12-01 14:26', current: false }
      ]
    },
    {
      id: 8, name: '海外客服助手', desc: '面向海外用户的英文客服问答，支持多语言回复', type: 'conversation', typeLabel: '对话型', status: 'active', statusLabel: '运行中',
      modelId: 4, modelName: 'Claude 3.5 Haiku', version: 'v1.0', calls7d: 16620, successRate: 95.2, avgLatency: 1.6, cost7d: 78.9, updatedAt: '2026-12-15 17:45', owner: '林知夏',
      tags: ['海外', '多语言'], promptName: '海外客服助手', temperature: 0.4, maxTokens: 2048, topP: 0.9,
      systemPrompt: 'You are a helpful customer support assistant for overseas users. Answer clearly and politely in the user language. Use the knowledge base whenever possible.',
      knowledge: ['产品帮助中心'], tools: ['发送邮件'], welcome: 'Hi! I can help with product questions, orders, and after-sales requests.',
      suggestions: ['How do I reset my password?', 'What is your refund policy?'],
      versions: [
        { version: 'v1.0', changelog: '首次发布，支持英语与日语问答', publishedBy: '林知夏', publishedAt: '2026-12-15 17:45', current: true }
      ]
    },
    {
      id: 9, name: '日报生成助手', desc: '汇总当日运营数据与关键事件，生成团队日报草稿', type: 'creative', typeLabel: '创作型', status: 'inactive', statusLabel: '已停用',
      modelId: 5, modelName: '通义千问 Qwen-Max', version: 'v0.9', calls7d: 6950, successRate: 90.6, avgLatency: 2.8, cost7d: 23.9, updatedAt: '2026-12-12 10:20', owner: '陈砚',
      tags: ['运营', '效率'], promptName: '周报生成助手', temperature: 0.5, maxTokens: 2048, topP: 0.9,
      systemPrompt: '你是运营日报助手。请将给定的事件与数据整理为简洁的日报，分为今日进展、风险与明日计划。',
      knowledge: [], tools: ['计算器'], welcome: '给我今日数据摘要，我帮你生成日报草稿。',
      suggestions: ['生成本日运营日报', '提炼今日风险项'],
      versions: [
        { version: 'v0.9', changelog: '调整日报结构，增加风险项', publishedBy: '陈砚', publishedAt: '2026-12-12 10:20', current: true },
        { version: 'v0.8', changelog: '首次内部试用', publishedBy: '陈砚', publishedAt: '2026-12-02 09:48', current: false }
      ]
    },
    {
      id: 10, name: '招聘初筛助手', desc: '依据岗位要求对候选人简历进行结构化初筛评分', type: 'workflow', typeLabel: '工作流', status: 'draft', statusLabel: '草稿',
      modelId: 1, modelName: 'GPT-4o', version: 'v0.3', calls7d: 0, successRate: 0, avgLatency: 0, cost7d: 0, updatedAt: '2026-12-16 14:10', owner: '宋乔',
      tags: ['人力', '草稿'], promptName: '招聘初筛评估', temperature: 0.2, maxTokens: 2048, topP: 0.85,
      systemPrompt: '你是招聘初筛助手。请基于岗位 JD 与候选人简历，从技能匹配、经验相关性、稳定性三个维度给出评分与依据。',
      knowledge: [], tools: ['文件解析'], welcome: '粘贴岗位 JD 与简历内容，我会给出初筛建议。',
      suggestions: ['评估这位候选人与岗位的匹配度', '生成面试追问清单'],
      versions: [
        { version: 'v0.3', changelog: '草稿：补充评分维度说明', publishedBy: '宋乔', publishedAt: '2026-12-16 14:10', current: true }
      ]
    },
    {
      id: 11, name: '内部知识问答', desc: '面向员工的制度、流程与技术文档问答助手', type: 'conversation', typeLabel: '对话型', status: 'active', statusLabel: '运行中',
      modelId: 9, modelName: 'DeepSeek Chat', version: 'v1.5', calls7d: 45930, successRate: 94.9, avgLatency: 1.9, cost7d: 51.4, updatedAt: '2026-12-18 08:10', owner: '沈星',
      tags: ['内部', 'RAG'], promptName: '内部知识问答', temperature: 0.2, maxTokens: 2048, topP: 0.85,
      systemPrompt: '你是企业内部知识助手，仅依据提供的知识库内容回答员工问题，并在答案末尾标注引用来源。',
      knowledge: ['公司规章制度', '技术知识库'], tools: ['企业微信通知'], welcome: '可以问我考勤制度、报销流程或技术规范。',
      suggestions: ['迟到多久会扣年假？', '报销需要哪些材料？', '后端 API 如何做权限校验？'],
      versions: [
        { version: 'v1.5', changelog: '补充引用来源标注', publishedBy: '沈星', publishedAt: '2026-12-18 08:10', current: true },
        { version: 'v1.4', changelog: '接入技术知识库', publishedBy: '沈星', publishedAt: '2026-12-07 09:36', current: false }
      ]
    },
    {
      id: 12, name: '告警诊断助手', desc: '聚合告警上下文，给出可能原因与排查建议', type: 'tool', typeLabel: '工具型', status: 'error', statusLabel: '异常',
      modelId: 8, modelName: '智谱 GLM-4-Flash', version: 'v0.7', calls7d: 4170, successRate: 86.2, avgLatency: 5.6, cost7d: 4.2, updatedAt: '2026-12-18 09:31', owner: '苏禾',
      tags: ['运维', 'SRE'], promptName: '告警诊断模板', temperature: 0.3, maxTokens: 2048, topP: 0.85,
      systemPrompt: '你是 SRE 告警诊断助手。请结合告警指标、近期变更与日志摘要，给出最可能的原因排序和可执行的排查步骤。',
      knowledge: ['技术知识库'], tools: ['网络搜索'], welcome: '粘贴告警内容，我会给出排查路径。',
      suggestions: ['分析模型调用失败率升高原因', '这个超时告警应该先查什么？'],
      versions: [
        { version: 'v0.7', changelog: '增加模型供应商状态检查', publishedBy: '苏禾', publishedAt: '2026-12-18 09:31', current: true },
        { version: 'v0.6', changelog: '首次上线', publishedBy: '苏禾', publishedAt: '2026-12-11 14:15', current: false }
      ]
    },
    {
      id: 13, name: '产品需求分析', desc: '拆解需求描述，输出用户故事、验收标准与风险点', type: 'analysis', typeLabel: '分析型', status: 'inactive', statusLabel: '已停用',
      modelId: 3, modelName: 'Claude 3.5 Sonnet', version: 'v1.0', calls7d: 2690, successRate: 92.0, avgLatency: 4.4, cost7d: 28.9, updatedAt: '2026-12-10 17:00', owner: '宋乔',
      tags: ['产品', '分析'], promptName: '需求拆解模板', temperature: 0.4, maxTokens: 3000, topP: 0.9,
      systemPrompt: '你是资深产品经理助手。请把需求拆解为背景、用户故事、验收标准、边界与风险。',
      knowledge: ['行业研报库'], tools: ['工单创建'], welcome: '描述你的需求想法，我帮你整理成结构化需求说明。',
      suggestions: ['拆解「批量导入用户」需求', '补充这个需求的验收标准'],
      versions: [
        { version: 'v1.0', changelog: '首次发布', publishedBy: '宋乔', publishedAt: '2026-12-10 17:00', current: true }
      ]
    },
    {
      id: 14, name: 'SQL 查询助手', desc: '把自然语言问题转换为只读 SQL 并解释查询逻辑', type: 'tool', typeLabel: '工具型', status: 'active', statusLabel: '运行中',
      modelId: 10, modelName: 'DeepSeek Coder', version: 'v1.2', calls7d: 37640, successRate: 97.1, avgLatency: 1.4, cost7d: 40.1, updatedAt: '2026-12-17 10:32', owner: '苏禾',
      tags: ['数据', 'SQL'], promptName: 'SQL 生成助手', temperature: 0.1, maxTokens: 2048, topP: 0.8,
      systemPrompt: '你是 SQL 生成助手。根据给定的表结构与问题生成只读 SELECT 语句，并简要解释每个子句的作用。',
      knowledge: ['技术知识库'], tools: ['计算器'], welcome: '描述你想查询的指标，我会生成只读 SQL。',
      suggestions: ['统计近 7 天每个 Agent 的调用量', '查询成功率低于 90% 的 Agent'],
      versions: [
        { version: 'v1.2', changelog: '增加 SQL 安全校验提示', publishedBy: '苏禾', publishedAt: '2026-12-17 10:32', current: true },
        { version: 'v1.1', changelog: '支持多表关联查询', publishedBy: '苏禾', publishedAt: '2026-12-02 15:20', current: false }
      ]
    }
  ];

  const providers = [
    { id: 1, name: 'OpenAI', type: 'openai', typeLabel: 'OpenAI 兼容', status: 'connected', statusLabel: '已连接', endpoint: 'https://api.openai.com/v1', desc: 'OpenAI 官方 API，支持 GPT-4o 系列模型', latency: 820, lastCheck: '2026-12-18 09:30', keyMasked: 'sk-proj-••••••••7d2a' },
    { id: 2, name: 'Anthropic', type: 'anthropic', typeLabel: 'Anthropic', status: 'connected', statusLabel: '已连接', endpoint: 'https://api.anthropic.com', desc: 'Anthropic Claude 系列模型，长上下文表现优秀', latency: 760, lastCheck: '2026-12-18 09:28', keyMasked: 'sk-ant-••••••••c41f' },
    { id: 3, name: '阿里云通义千问', type: 'aliyun', typeLabel: '阿里云百炼', status: 'connected', statusLabel: '已连接', endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1', desc: '阿里云通义千问大模型服务，国内低延迟接入', latency: 340, lastCheck: '2026-12-18 09:32', keyMasked: 'sk-••••••••b93e' },
    { id: 4, name: '智谱AI', type: 'custom', typeLabel: '自定义端点', status: 'connected', statusLabel: '已连接', endpoint: 'https://open.bigmodel.cn/api/paas/v4', desc: '智谱 AI GLM 系列模型，支持工具调用与流式输出', latency: 460, lastCheck: '2026-12-18 09:26', keyMasked: 'sk-••••••••52a0' },
    { id: 5, name: 'DeepSeek', type: 'custom', typeLabel: '自定义端点', status: 'connected', statusLabel: '已连接', endpoint: 'https://api.deepseek.com', desc: '深度求索 DeepSeek 大模型，代码与推理能力突出', latency: 510, lastCheck: '2026-12-18 09:34', keyMasked: 'sk-••••••••e8b1' },
    { id: 6, name: '本地推理', type: 'local', typeLabel: '本地部署', status: 'pending', statusLabel: '待验证', endpoint: 'http://localhost:11434/v1', desc: '内网 Ollama 推理服务，用于敏感数据场景与离线测试', latency: 0, lastCheck: '2026-12-17 22:10', keyMasked: '无需密钥' }
  ];

  const models = [
    { id: 1, name: 'GPT-4o', modelId: 'gpt-4o', providerId: 1, providerName: 'OpenAI', capabilities: ['工具调用', '视觉', '流式输出'], contextLength: '128K', inputPrice: 5.0, outputPrice: 15.0, currency: 'USD', status: 'available', statusLabel: '可用', isDefault: true, calls7d: 113990, latency: 1180, desc: 'OpenAI 旗舰多模态模型，支持视觉与工具调用' },
    { id: 2, name: 'GPT-4o Mini', modelId: 'gpt-4o-mini', providerId: 1, providerName: 'OpenAI', capabilities: ['工具调用', '流式输出'], contextLength: '128K', inputPrice: 0.15, outputPrice: 0.6, currency: 'USD', status: 'available', statusLabel: '可用', isDefault: false, calls7d: 56760, latency: 640, desc: '轻量高效，适合日常对话与简单任务' },
    { id: 3, name: 'Claude 3.5 Sonnet', modelId: 'claude-3-5-sonnet-20241022', providerId: 2, providerName: 'Anthropic', capabilities: ['工具调用', '流式输出'], contextLength: '200K', inputPrice: 3.0, outputPrice: 15.0, currency: 'USD', status: 'available', statusLabel: '可用', isDefault: false, calls7d: 65590, latency: 1320, desc: 'Anthropic 主力模型，长上下文与复杂任务表现优秀' },
    { id: 4, name: 'Claude 3.5 Haiku', modelId: 'claude-3-5-haiku-20241022', providerId: 2, providerName: 'Anthropic', capabilities: ['流式输出'], contextLength: '200K', inputPrice: 0.8, outputPrice: 4.0, currency: 'USD', status: 'available', statusLabel: '可用', isDefault: false, calls7d: 33510, latency: 720, desc: 'Anthropic 轻量快速模型，适合高并发问答' },
    { id: 5, name: '通义千问 Qwen-Max', modelId: 'qwen-max', providerId: 3, providerName: '阿里云通义千问', capabilities: ['工具调用', '流式输出'], contextLength: '32K', inputPrice: 0.8, outputPrice: 2.0, currency: 'CNY', status: 'available', statusLabel: '可用', isDefault: false, calls7d: 124500, latency: 860, desc: '阿里云旗舰推理模型，中文理解与工具调用稳定' },
    { id: 6, name: '通义千问 Qwen-Plus', modelId: 'qwen-plus', providerId: 3, providerName: '阿里云通义千问', capabilities: ['工具调用', '流式输出'], contextLength: '128K', inputPrice: 0.28, outputPrice: 0.92, currency: 'CNY', status: 'available', statusLabel: '可用', isDefault: false, calls7d: 136370, latency: 560, desc: '通义千问高性价比模型，适合大规模生产调用' },
    { id: 7, name: '智谱 GLM-4', modelId: 'glm-4', providerId: 4, providerName: '智谱AI', capabilities: ['工具调用', '流式输出'], contextLength: '128K', inputPrice: 1.0, outputPrice: 1.0, currency: 'CNY', status: 'available', statusLabel: '可用', isDefault: false, calls7d: 58430, latency: 760, desc: '智谱 AI 通用大模型，中文知识问答表现均衡' },
    { id: 8, name: '智谱 GLM-4-Flash', modelId: 'glm-4-flash', providerId: 4, providerName: '智谱AI', capabilities: ['流式输出'], contextLength: '128K', inputPrice: 0.05, outputPrice: 0.05, currency: 'CNY', status: 'available', statusLabel: '可用', isDefault: false, calls7d: 24840, latency: 420, desc: '轻量快速模型，适合分类、抽取等短任务' },
    { id: 9, name: 'DeepSeek Chat', modelId: 'deepseek-chat', providerId: 5, providerName: 'DeepSeek', capabilities: ['工具调用', '流式输出'], contextLength: '64K', inputPrice: 0.05, outputPrice: 0.28, currency: 'CNY', status: 'available', statusLabel: '可用', isDefault: false, calls7d: 47200, latency: 690, desc: 'DeepSeek 通用对话模型，推理与代码能力突出' },
    { id: 10, name: 'DeepSeek Coder', modelId: 'deepseek-coder', providerId: 5, providerName: 'DeepSeek', capabilities: ['工具调用', '流式输出'], contextLength: '128K', inputPrice: 0.14, outputPrice: 0.28, currency: 'CNY', status: 'limited', statusLabel: '限流', isDefault: false, calls7d: 57390, latency: 740, desc: 'DeepSeek 代码生成专用模型，适用于研发场景' }
  ];

  const prompts = [
    { id: 1, name: '智能客服助手', desc: '通用智能客服系统提示词，约束语气、知识边界与转人工条件', category: '客服', tags: ['客服', '问答', 'RAG'], version: 'v2.4', status: 'published', statusLabel: '已发布', usage: 193610, updatedBy: '林知夏', updatedAt: '2026-12-18 09:42', content: '你是一位专业、耐心的智能客服助手「小辰」。\n\n请遵循以下原则：\n1. 优先依据知识库与订单上下文回答，不编造事实；\n2. 语气礼貌、简洁，先给结论再补充说明；\n3. 无法确认时明确说明，并建议转人工客服；\n4. 涉及退款、赔付等承诺时，使用规范话术。\n\n知识库上下文：\n{{knowledge_context}}\n\n订单上下文：\n{{order_context}}\n\n用户问题：{{user_question}}', variables: [{ name: 'knowledge_context', type: 'text', desc: '检索到的知识库片段', required: true }, { name: 'order_context', type: 'text', desc: '订单查询结果摘要', required: false }, { name: 'user_question', type: 'string', desc: '用户提出的问题', required: true }] },
    { id: 2, name: '代码审查专家', desc: '从正确性、性能、安全、可读性四个维度审查代码', category: '研发', tags: ['代码', '审查', '研发'], version: 'v1.6', status: 'published', statusLabel: '已发布', usage: 116910, updatedBy: '苏禾', updatedAt: '2026-12-18 09:15', content: '你是一位资深代码审查专家。请对以下 {{language}} 代码进行审查：\n\n```{{language}}\n{{code}}\n```\n\n请按「问题-依据-建议」的结构，从正确性、性能、安全性、可读性四个维度输出审查意见。', variables: [{ name: 'language', type: 'string', desc: '编程语言', required: true }, { name: 'code', type: 'text', desc: '待审查代码', required: true }] },
    { id: 3, name: '文案润色助手', desc: '润色中文营销文案，保持原意并突出核心卖点', category: '营销', tags: ['文案', '润色', '营销'], version: 'v1.8', status: 'published', statusLabel: '已发布', usage: 92000, updatedBy: '陈砚', updatedAt: '2026-12-17 18:20', content: '你是一位资深中文文案编辑。请对以下文案进行润色优化：\n\n原文：\n{{text}}\n\n要求：\n- 保持原意不变，语言更流畅、专业；\n- 突出核心卖点，避免夸张承诺；\n- 控制在 {{max_length}} 字以内。', variables: [{ name: 'text', type: 'text', desc: '原始文案', required: true }, { name: 'max_length', type: 'number', desc: '最大字数', required: false }] },
    { id: 4, name: '数据分析洞察', desc: '基于业务指标输出结论、依据与行动建议', category: '分析', tags: ['分析', 'BI'], version: 'v1.2', status: 'published', statusLabel: '已发布', usage: 81110, updatedBy: '苏禾', updatedAt: '2026-12-17 16:04', content: '你是数据分析专家。请基于以下数据摘要，先给出 3 条核心结论，再列出支撑依据，最后给出可执行的下一步行动建议。\n\n指标范围：{{period}}\n数据摘要：\n{{data_summary}}', variables: [{ name: 'period', type: 'string', desc: '统计周期', required: true }, { name: 'data_summary', type: 'text', desc: '指标与明细摘要', required: true }] },
    { id: 5, name: '工单分流分类', desc: '判断工单业务分类、紧急等级与目标处理队列', category: '客服', tags: ['工单', '分类', '自动化'], version: 'v1.4', status: 'published', statusLabel: '已发布', usage: 71340, updatedBy: '林知夏', updatedAt: '2026-12-18 08:50', content: '你是工单分流助手。请阅读工单内容并输出 JSON：\n{"category": "...", "priority": "P0|P1|P2", "queue": "...", "reason": "..."}\n\n工单内容：{{ticket_content}}', variables: [{ name: 'ticket_content', type: 'text', desc: '工单正文', required: true }] },
    { id: 6, name: '合同条款审查', desc: '识别合同风险条款与缺失条款，输出审查清单', category: '法务', tags: ['法务', '审查'], version: 'v1.1', status: 'published', statusLabel: '已发布', usage: 27920, updatedBy: '林知夏', updatedAt: '2026-12-16 15:30', content: '你是企业法务助手。请审查以下合同文本，按「高风险 / 中风险 / 低风险」输出问题条款、风险说明与修改建议，并标注条款编号。\n\n合同文本：{{contract_text}}', variables: [{ name: 'contract_text', type: 'text', desc: '合同正文', required: true }] },
    { id: 7, name: '会议纪要整理', desc: '提取会议主题、决议、待办与负责人', category: '运营', tags: ['效率', '会议'], version: 'v1.3', status: 'published', statusLabel: '已发布', usage: 21690, updatedBy: '陈砚', updatedAt: '2026-12-17 11:12', content: '你是会议纪要助手。请将以下会议转写内容整理为：会议主题、关键结论、待办事项（负责人 + 截止时间）。\n\n会议转写：{{transcript}}', variables: [{ name: 'transcript', type: 'text', desc: '会议转写文本', required: true }] },
    { id: 8, name: '海外客服助手', desc: '面向海外用户的英文客服问答模板', category: '客服', tags: ['海外', '多语言'], version: 'v1.0', status: 'published', statusLabel: '已发布', usage: 16620, updatedBy: '林知夏', updatedAt: '2026-12-15 17:45', content: 'You are a helpful customer support assistant for overseas users. Answer clearly and politely in the user language. Use the provided knowledge context first.\n\nKnowledge:\n{{knowledge_context}}\n\nQuestion: {{user_question}}', variables: [{ name: 'knowledge_context', type: 'text', desc: '检索上下文', required: true }, { name: 'user_question', type: 'string', desc: '用户问题', required: true }] },
    { id: 9, name: 'SQL 生成助手', desc: '将自然语言问题转换为只读 SQL 并解释查询逻辑', category: '研发', tags: ['数据', 'SQL'], version: 'v1.0', status: 'published', statusLabel: '已发布', usage: 37640, updatedBy: '苏禾', updatedAt: '2026-12-17 10:32', content: '你是 SQL 生成助手。根据表结构生成只读 SELECT 查询并解释。\n\n表结构：{{schema}}\n问题：{{question}}', variables: [{ name: 'schema', type: 'text', desc: '表结构定义', required: true }, { name: 'question', type: 'string', desc: '自然语言问题', required: true }] },
    { id: 10, name: '招聘初筛评估', desc: '基于岗位 JD 与简历给出结构化初筛评分', category: '人力', tags: ['人力', '草稿'], version: 'v0.3', status: 'draft', statusLabel: '草稿', usage: 0, updatedBy: '宋乔', updatedAt: '2026-12-16 14:10', content: '你是招聘初筛助手。请基于岗位 JD 与候选人简历，从技能匹配、经验相关性、稳定性三个维度给出评分与依据。\n\nJD：{{jd}}\n简历：{{resume}}', variables: [{ name: 'jd', type: 'text', desc: '岗位描述', required: true }, { name: 'resume', type: 'text', desc: '候选人简历', required: true }] },
    { id: 11, name: '营销邮件撰写', desc: '根据活动信息撰写分层营销邮件', category: '营销', tags: ['邮件', '草稿'], version: 'v0.2', status: 'draft', statusLabel: '草稿', usage: 0, updatedBy: '陈砚', updatedAt: '2026-12-14 13:30', content: '你是一位 B2B 营销邮件撰写专家。请根据活动信息撰写一封结构清晰的营销邮件，包含主题、正文与行动号召。\n\n活动信息：{{campaign_info}}', variables: [{ name: 'campaign_info', type: 'text', desc: '活动信息', required: true }] },
    { id: 12, name: '周报生成助手', desc: '汇总本周工作项，生成结构清晰的团队周报', category: '运营', tags: ['运营', '效率'], version: 'v1.1', status: 'published', statusLabel: '已发布', usage: 6950, updatedBy: '陈砚', updatedAt: '2026-12-13 09:05', content: '你是团队周报助手。请将本周工作项整理为「本周进展 / 数据表现 / 风险与阻塞 / 下周计划」四部分。\n\n工作项：{{work_items}}', variables: [{ name: 'work_items', type: 'text', desc: '本周工作项列表', required: true }] },
    { id: 13, name: '内部知识问答', desc: '面向员工的制度、流程与技术文档问答，要求标注引用来源', category: '内部', tags: ['内部', '问答', 'RAG'], version: 'v1.5', status: 'published', statusLabel: '已发布', usage: 45930, updatedBy: '沈星', updatedAt: '2026-12-18 08:10', content: '你是企业内部知识助手，仅依据提供的知识库内容回答员工问题，并在答案末尾标注引用来源。\n\n知识库上下文：\n{{knowledge_context}}\n\n员工问题：\n{{user_question}}', variables: [{ name: 'knowledge_context', type: 'text', desc: '检索到的知识库片段', required: true }, { name: 'user_question', type: 'string', desc: '员工提出的问题', required: true }] },
    { id: 14, name: '告警诊断模板', desc: '结合告警指标、近期变更与日志摘要，输出可能原因与排查步骤', category: '运维', tags: ['运维', 'SRE', '告警'], version: 'v0.7', status: 'published', statusLabel: '已发布', usage: 4170, updatedBy: '苏禾', updatedAt: '2026-12-18 09:31', content: '你是 SRE 告警诊断助手。请结合告警指标、近期变更与日志摘要，给出最可能的原因排序和可执行的排查步骤。\n\n告警上下文：\n{{alert_context}}\n\n关键指标：\n{{metrics}}', variables: [{ name: 'alert_context', type: 'text', desc: '告警内容与日志摘要', required: true }, { name: 'metrics', type: 'text', desc: '相关监控指标', required: false }] },
    { id: 15, name: '需求拆解模板', desc: '把需求描述拆解为背景、用户故事、验收标准与风险点', category: '产品', tags: ['产品', '需求', '分析'], version: 'v1.0', status: 'published', statusLabel: '已发布', usage: 2690, updatedBy: '宋乔', updatedAt: '2026-12-10 17:00', content: '你是资深产品经理助手。请把需求拆解为背景与目标、用户故事、验收标准、边界与风险五部分。\n\n需求描述：\n{{requirement}}', variables: [{ name: 'requirement', type: 'text', desc: '原始需求描述', required: true }] }
  ];

  const knowledgeBases = [
    { id: 1, name: '产品帮助中心', desc: '产品使用文档、常见问题与操作指南，面向全体客服与用户', status: 'ready', statusLabel: '就绪', documents: 18, segments: 1284, embedding: 'bge-m3', chunkMethod: '按段落', chunkSize: 500, chunkOverlap: 50, strategy: '混合检索', topK: 5, threshold: 0.72, size: '42.6 MB', updatedAt: '2026-12-18 09:20', owner: '林知夏' },
    { id: 2, name: '售后服务 FAQ 库', desc: '退换货、维修与退款政策，以及标准客服话术', status: 'ready', statusLabel: '就绪', documents: 24, segments: 964, embedding: 'bge-m3', chunkMethod: '按段落', chunkSize: 400, chunkOverlap: 40, strategy: '混合检索', topK: 5, threshold: 0.72, size: '36.2 MB', updatedAt: '2026-12-18 08:45', owner: '沈星' },
    { id: 3, name: '公司规章制度', desc: '考勤、报销、假期与员工行为规范等内部制度文档', status: 'ready', statusLabel: '就绪', documents: 12, segments: 418, embedding: 'bge-m3', chunkMethod: '固定长度', chunkSize: 500, chunkOverlap: 50, strategy: '向量检索', topK: 3, threshold: 0.75, size: '12.8 MB', updatedAt: '2026-12-16 17:10', owner: '沈星' },
    { id: 4, name: '技术知识库', desc: '研发团队架构设计、接口规范与最佳实践文档', status: 'indexing', statusLabel: '索引中', documents: 36, segments: 2140, embedding: 'text-embedding-3-large', chunkMethod: '按句子', chunkSize: 300, chunkOverlap: 30, strategy: '混合检索', topK: 5, threshold: 0.70, size: '86.4 MB', updatedAt: '2026-12-18 09:28', owner: '苏禾' },
    { id: 5, name: '合同模板库', desc: '标准合同模板、采购协议与条款审查对照表', status: 'ready', statusLabel: '就绪', documents: 8, segments: 240, embedding: 'bge-m3', chunkMethod: '按段落', chunkSize: 600, chunkOverlap: 60, strategy: '向量检索', topK: 4, threshold: 0.74, size: '8.6 MB', updatedAt: '2026-12-15 14:36', owner: '林知夏' },
    { id: 6, name: '行业研报库', desc: '企业服务与 AI 行业研究报告，支持市场分析问答', status: 'ready', statusLabel: '就绪', documents: 42, segments: 3620, embedding: 'text-embedding-3-large', chunkMethod: '按段落', chunkSize: 800, chunkOverlap: 80, strategy: '混合检索', topK: 6, threshold: 0.68, size: '126.8 MB', updatedAt: '2026-12-14 11:20', owner: '林知夏' },
    { id: 7, name: '客服话术库', desc: '标准开场白、异议处理与升级话术，供工单分流助手引用', status: 'ready', statusLabel: '就绪', documents: 15, segments: 680, embedding: 'bge-m3', chunkMethod: '按句子', chunkSize: 300, chunkOverlap: 30, strategy: '混合检索', topK: 5, threshold: 0.72, size: '18.2 MB', updatedAt: '2026-12-12 16:48', owner: '沈星' },
    { id: 8, name: '培训课件库', desc: '新员工入职培训与产品认证课程材料（待上传）', status: 'empty', statusLabel: '空', documents: 0, segments: 0, embedding: 'bge-m3', chunkMethod: '按段落', chunkSize: 500, chunkOverlap: 50, strategy: '混合检索', topK: 5, threshold: 0.70, size: '0 B', updatedAt: '2026-12-10 09:00', owner: '陈砚' }
  ];

  const kbDocuments = [
    { id: 101, kbId: 1, name: '快速入门指南.md', type: 'md', size: '4.2 KB', status: 'completed', statusLabel: '已完成', segments: 56, words: 3280, uploadedBy: '林知夏', uploadedAt: '2026-12-17 14:20' },
    { id: 102, kbId: 1, name: '常见问题 FAQ.md', type: 'md', size: '2.8 KB', status: 'completed', statusLabel: '已完成', segments: 38, words: 2140, uploadedBy: '沈星', uploadedAt: '2026-12-17 11:05' },
    { id: 103, kbId: 1, name: 'Agent 配置手册.pdf', type: 'pdf', size: '1.8 MB', status: 'completed', statusLabel: '已完成', segments: 186, words: 12480, uploadedBy: '林知夏', uploadedAt: '2026-12-16 16:42' },
    { id: 104, kbId: 1, name: '知识库与 RAG 最佳实践.pdf', type: 'pdf', size: '3.2 MB', status: 'completed', statusLabel: '已完成', segments: 240, words: 18620, uploadedBy: '沈星', uploadedAt: '2026-12-16 10:18' },
    { id: 105, kbId: 1, name: '计费与套餐说明.docx', type: 'docx', size: '680 KB', status: 'completed', statusLabel: '已完成', segments: 72, words: 5320, uploadedBy: '陈砚', uploadedAt: '2026-12-15 15:30' },
    { id: 106, kbId: 1, name: 'API 接入指南.md', type: 'md', size: '6.4 KB', status: 'completed', statusLabel: '已完成', segments: 64, words: 4180, uploadedBy: '苏禾', uploadedAt: '2026-12-14 09:52' },
    { id: 107, kbId: 1, name: '权限与角色说明.pdf', type: 'pdf', size: '512 KB', status: 'completed', statusLabel: '已完成', segments: 42, words: 2960, uploadedBy: '林知夏', uploadedAt: '2026-12-13 17:14' },
    { id: 108, kbId: 1, name: '版本发布记录.md', type: 'md', size: '18 KB', status: 'processing', statusLabel: '处理中', segments: 0, words: 0, uploadProgress: 68, uploadedBy: '陈砚', uploadedAt: '2026-12-18 09:18' },
    { id: 109, kbId: 1, name: '旧版操作手册.pdf', type: 'pdf', size: '2.1 MB', status: 'failed', statusLabel: '失败', segments: 0, words: 0, error: 'PDF 已加密，无法解析文本内容', uploadedBy: '陈砚', uploadedAt: '2026-12-18 08:56' },
    { id: 110, kbId: 1, name: '数据导出指南.docx', type: 'docx', size: '420 KB', status: 'completed', statusLabel: '已完成', segments: 28, words: 1860, uploadedBy: '沈星', uploadedAt: '2026-12-12 13:08' },
    { id: 111, kbId: 1, name: 'Agent 接入指南.pdf', type: 'pdf', size: '1.4 MB', status: 'completed', statusLabel: '已完成', segments: 96, words: 6840, uploadedBy: '苏禾', uploadedAt: '2026-12-11 16:20' },
    { id: 112, kbId: 1, name: '知识库检索调优.md', type: 'md', size: '7.6 KB', status: 'completed', statusLabel: '已完成', segments: 54, words: 3260, uploadedBy: '林知夏', uploadedAt: '2026-12-10 14:05' },
    { id: 113, kbId: 1, name: '工具开发规范.pdf', type: 'pdf', size: '980 KB', status: 'completed', statusLabel: '已完成', segments: 78, words: 5120, uploadedBy: '苏禾', uploadedAt: '2026-12-09 11:32' },
    { id: 114, kbId: 1, name: '模型计费说明.docx', type: 'docx', size: '360 KB', status: 'completed', statusLabel: '已完成', segments: 36, words: 2480, uploadedBy: '陈砚', uploadedAt: '2026-12-08 17:48' },
    { id: 115, kbId: 1, name: '告警与监控手册.md', type: 'md', size: '5.2 KB', status: 'completed', statusLabel: '已完成', segments: 44, words: 2740, uploadedBy: '林知夏', uploadedAt: '2026-12-07 10:15' },
    { id: 116, kbId: 1, name: '审计日志字段说明.pdf', type: 'pdf', size: '640 KB', status: 'completed', statusLabel: '已完成', segments: 32, words: 2140, uploadedBy: '沈星', uploadedAt: '2026-12-06 15:26' },
    { id: 117, kbId: 1, name: '账户与团队管理.md', type: 'md', size: '4.8 KB', status: 'completed', statusLabel: '已完成', segments: 40, words: 2520, uploadedBy: '沈星', uploadedAt: '2026-12-05 09:44' },
    { id: 118, kbId: 1, name: '常见报错排查.pdf', type: 'pdf', size: '1.1 MB', status: 'completed', statusLabel: '已完成', segments: 62, words: 4120, uploadedBy: '苏禾', uploadedAt: '2026-12-04 13:52' }
  ];

  const kbSegments = [
    { kbId: 1, id: 1, docId: 101, position: 1, content: '辰光 Agent 平台是一站式企业级 AI Agent 管理平台，覆盖模型管理、Prompt 编排、知识库 RAG、工具调用与 Agent 全生命周期管理。登录后可在左侧导航进入各功能模块。', words: 92, tokens: 118, hits: 46 },
    { kbId: 1, id: 2, docId: 101, position: 2, content: '快速创建第一个 Agent：进入「Agent 管理」点击「新建」，填写名称与描述，选择绑定模型，配置系统提示词、知识库与工具后保存并发布版本。', words: 78, tokens: 102, hits: 38 },
    { kbId: 1, id: 3, docId: 101, position: 3, content: '首次使用建议先在「模型管理」确认至少一个可用模型，并在「模型供应商」完成连通性测试；知识库文档上传后需等待分段与向量化完成。', words: 74, tokens: 96, hits: 27 },
    { kbId: 1, id: 4, docId: 102, position: 1, content: '如何重置密码？联系管理员在「用户管理」中处理账号密码重置，重置后请首次登录尽快修改为个人密码。平台当前不支持自助找回密码。', words: 68, tokens: 88, hits: 52 },
    { kbId: 1, id: 5, docId: 102, position: 2, content: '知识库支持 TXT、Markdown、PDF、DOCX、HTML、CSV 六种格式，单个文件建议不超过 20MB；加密 PDF 无法解析，请先解除密码保护。', words: 70, tokens: 92, hits: 61 },
    { kbId: 1, id: 6, docId: 103, position: 12, content: 'Agent 配置包含模型、系统提示词、知识库检索与工具四部分。温度建议客服类 Agent 设为 0.2~0.4，创作类 Agent 可提高至 0.7~0.9。', words: 86, tokens: 112, hits: 33 },
    { kbId: 1, id: 7, docId: 103, position: 13, content: '发布 Agent 前应完成测试对话与版本说明填写。发布后不会影响正在进行中的会话，新会话将立即使用最新版本配置。', words: 72, tokens: 94, hits: 19 },
    { kbId: 1, id: 8, docId: 104, position: 28, content: '混合检索结合向量相似度与关键词匹配，适合包含大量专有名词的企业文档。建议起始阈值设为 0.70，Top K 设为 5，再根据召回评估结果微调。', words: 84, tokens: 110, hits: 42 }
  ];

  const retrievalResults = [
    { rank: 1, score: 0.92, doc: '常见问题 FAQ.md', segment: '如何重置密码？联系管理员在「用户管理」中处理账号密码重置……', preview: '联系管理员在「用户管理」中处理账号密码重置，重置后请首次登录尽快修改为个人密码。' },
    { rank: 2, score: 0.86, doc: '快速入门指南.md', segment: '辰光 Agent 平台是一站式企业级 AI Agent 管理平台……', preview: '登录后可在左侧导航进入各功能模块，管理员可在「用户管理」维护账号。' },
    { rank: 3, score: 0.78, doc: '权限与角色说明.pdf', segment: '管理员角色绑定通配权限 *，可管理用户、角色与权限……', preview: '如用户忘记密码，可由管理员协助重置，需核验身份信息。' },
    { rank: 4, score: 0.71, doc: 'Agent 配置手册.pdf', segment: 'Agent 配置包含模型、系统提示词、知识库检索与工具四部分……', preview: '发布前应确认账号与权限配置，避免上线后无法访问管理功能。' }
  ];

  const tools = [
    { id: 1, name: '天气查询', slug: 'get_weather', desc: '查询指定城市的实时天气与未来 24 小时预报', type: 'http_api', typeLabel: 'HTTP API', status: 'enabled', statusLabel: '已启用', calls7d: 128, successRate: 98.5, avgLatency: 230, updatedAt: '2026-12-10 11:20', method: 'GET', url: 'https://api.weather.example.com/v1/current' },
    { id: 2, name: '网络搜索', slug: 'web_search', desc: '调用搜索引擎获取网页摘要与参考链接', type: 'http_api', typeLabel: 'HTTP API', status: 'enabled', statusLabel: '已启用', calls7d: 356, successRate: 95.2, avgLatency: 480, updatedAt: '2026-12-12 14:36', method: 'POST', url: 'https://api.search.example.com/v1/search' },
    { id: 3, name: '计算器', slug: 'calculator', desc: '执行数学表达式计算并返回高精度结果', type: 'builtin', typeLabel: '内置工具', status: 'enabled', statusLabel: '已启用', calls7d: 89, successRate: 99.8, avgLatency: 12, updatedAt: '2026-11-28 09:08', method: '—', url: '内置运行时' },
    { id: 4, name: '代码执行器', slug: 'run_code', desc: '在隔离沙箱中执行 Python 代码片段并返回标准输出', type: 'builtin', typeLabel: '内置工具', status: 'disabled', statusLabel: '已停用', calls7d: 0, successRate: 0, avgLatency: 0, updatedAt: '2026-12-02 16:40', method: '—', url: '内置运行时' },
    { id: 5, name: '订单查询', slug: 'query_order', desc: '根据订单号查询订单状态、物流与售后信息', type: 'http_api', typeLabel: 'HTTP API', status: 'enabled', statusLabel: '已启用', calls7d: 1842, successRate: 97.6, avgLatency: 186, updatedAt: '2026-12-18 09:12', method: 'GET', url: 'https://api.crm.example.com/v2/orders/{order_no}' },
    { id: 6, name: '企业微信通知', slug: 'wecom_notify', desc: '向指定企业微信群或成员发送文本与卡片消息', type: 'http_api', typeLabel: 'HTTP API', status: 'enabled', statusLabel: '已启用', calls7d: 642, successRate: 99.1, avgLatency: 94, updatedAt: '2026-12-16 10:22', method: 'POST', url: 'https://qyapi.weixin.qq.com/cgi-bin/message/send' },
    { id: 7, name: '工单创建', slug: 'create_ticket', desc: '在工单系统中创建工单并返回工单编号', type: 'http_api', typeLabel: 'HTTP API', status: 'enabled', statusLabel: '已启用', calls7d: 318, successRate: 96.4, avgLatency: 312, updatedAt: '2026-12-15 17:08', method: 'POST', url: 'https://api.ticket.example.com/v1/tickets' },
    { id: 8, name: 'CRM 客户查询', slug: 'crm_lookup', desc: '按手机号或客户编号检索客户档案与会员等级', type: 'http_api', typeLabel: 'HTTP API', status: 'enabled', statusLabel: '已启用', calls7d: 504, successRate: 94.8, avgLatency: 268, updatedAt: '2026-12-14 13:44', method: 'GET', url: 'https://api.crm.example.com/v2/customers/{customer_id}' },
    { id: 9, name: '文件解析', slug: 'parse_document', desc: '解析 PDF、DOCX 与 Markdown 文件并提取纯文本', type: 'custom_function', typeLabel: '自定义函数', status: 'enabled', statusLabel: '已启用', calls7d: 214, successRate: 97.2, avgLatency: 420, updatedAt: '2026-12-13 09:18', method: '—', url: 'python://tools.parse_document' },
    { id: 10, name: '发送邮件', slug: 'send_email', desc: '通过企业 SMTP 服务发送模板邮件', type: 'custom_function', typeLabel: '自定义函数', status: 'enabled', statusLabel: '已启用', calls7d: 96, successRate: 98.9, avgLatency: 350, updatedAt: '2026-12-11 15:30', method: '—', url: 'python://tools.send_email' },
    { id: 11, name: '日历日程', slug: 'calendar_events', desc: '读取或创建指定日期范围的日程安排', type: 'builtin', typeLabel: '内置工具', status: 'enabled', statusLabel: '已启用', calls7d: 72, successRate: 99.3, avgLatency: 65, updatedAt: '2026-12-08 11:16', method: '—', url: '内置运行时' },
    { id: 12, name: '电子签章', slug: 'esign_seal', desc: '调用电子签章服务对合同文件进行签署', type: 'http_api', typeLabel: 'HTTP API', status: 'disabled', statusLabel: '已停用', calls7d: 0, successRate: 0, avgLatency: 0, updatedAt: '2026-12-01 08:40', method: 'POST', url: 'https://api.esign.example.com/v3/seals' }
  ];

  const toolDetail = {
    id: 5,
    name: '订单查询',
    slug: 'query_order',
    desc: '根据订单号查询订单状态、物流与售后信息',
    typeLabel: 'HTTP API',
    status: 'enabled',
    statusLabel: '已启用',
    method: 'GET',
    url: 'https://api.crm.example.com/v2/orders/{order_no}',
    authType: 'Bearer Token',
    authValue: 'Bearer ••••••••••••••••',
    timeout: 8000,
    headers: [
      { key: 'Authorization', value: 'Bearer ••••••••••••••••', desc: '访问凭证' },
      { key: 'X-Tenant-Id', value: 'chenguang-prod', desc: '租户标识' },
      { key: 'Accept', value: 'application/json', desc: '响应格式' }
    ],
    params: [
      { name: 'order_no', type: 'string', required: true, desc: '订单编号，例如 CG202612180042' },
      { name: 'include_logistics', type: 'boolean', required: false, desc: '是否返回物流轨迹，默认 true' }
    ],
    functionDef: {
      name: 'query_order',
      description: '根据订单号查询订单状态、物流与售后信息',
      parameters: {
        type: 'object',
        properties: {
          order_no: { type: 'string', description: '订单编号，例如 CG202612180042' },
          include_logistics: { type: 'boolean', description: '是否返回物流轨迹', default: true }
        },
        required: ['order_no']
      }
    },
    testInput: '{\n  "order_no": "CG202612180042",\n  "include_logistics": true\n}',
    testOutput: '{\n  "code": 0,\n  "message": "ok",\n  "data": {\n    "order_no": "CG202612180042",\n    "status": "shipped",\n    "status_text": "运输中",\n    "carrier": "顺丰速运",\n    "tracking_no": "SF1428036194",\n    "estimated_delivery": "2026-12-19",\n    "items": [{ "sku": "CG-PRO-ANNUAL", "name": "辰光 Agent 企业版年付", "qty": 1 }]\n  }\n}',
    testMeta: { status: 200, latency: 186, size: '1.2 KB', time: '2026-12-18 09:42:16' },
    recentCalls: [
      { time: '09:42:16', trace: 'TR-9f3a2c', args: '{"order_no":"CG202612180042"}', status: 200, latency: 186 },
      { time: '09:40:52', trace: 'TR-81e0ba', args: '{"order_no":"CG202612170118"}', status: 200, latency: 204 },
      { time: '09:38:27', trace: 'TR-7c2d91', args: '{"order_no":"CG202612160077"}', status: 200, latency: 172 },
      { time: '09:35:09', trace: 'TR-64b3f8', args: '{"order_no":"CG202612150030"}', status: 404, latency: 148 }
    ]
  };

  const toolDetailExtras = {
    1: {
      authType: 'API Key', timeout: 5000,
      headers: [
        { key: 'X-API-Key', value: 'cg_live_••••••••••••', desc: '天气服务访问密钥' },
        { key: 'Accept', value: 'application/json', desc: '响应格式' }
      ],
      params: [
        { name: 'city', type: 'string', required: true, desc: '城市名称，例如：杭州' },
        { name: 'days', type: 'integer', required: false, desc: '预报天数，取值 1~3，默认 1' }
      ],
      functionDef: { name: 'get_weather', description: '查询指定城市的实时天气与未来预报', parameters: { type: 'object', properties: { city: { type: 'string', description: '城市名称，例如：杭州' }, days: { type: 'integer', description: '预报天数，取值 1~3', default: 1 } }, required: ['city'] } },
      testInput: '{\n  "city": "杭州",\n  "days": 1\n}',
      testOutput: '{\n  "code": 0,\n  "message": "ok",\n  "data": {\n    "city": "杭州",\n    "weather": "晴",\n    "temperature": "8~15℃",\n    "wind": "东北风 2 级",\n    "updated_at": "2026-12-18 10:00"\n  }\n}',
      testMeta: { status: 200, latency: 230, size: '0.6 KB', time: '2026-12-18 10:02:11' },
      recentCalls: [
        { time: '10:02:11', trace: 'TR-2a81c4', args: '{"city":"杭州"}', status: 200, latency: 230 },
        { time: '09:58:40', trace: 'TR-1f92be', args: '{"city":"上海"}', status: 200, latency: 214 },
        { time: '09:51:08', trace: 'TR-0c47d2', args: '{"city":"北京","days":3}', status: 200, latency: 262 }
      ]
    },
    2: {
      authType: 'Bearer Token', timeout: 10000,
      headers: [
        { key: 'Authorization', value: 'Bearer ••••••••••••••••', desc: '访问凭证' },
        { key: 'Content-Type', value: 'application/json', desc: '请求体格式' }
      ],
      params: [
        { name: 'query', type: 'string', required: true, desc: '搜索关键词或自然语言问题' },
        { name: 'top_k', type: 'integer', required: false, desc: '返回结果条数，默认 5' }
      ],
      functionDef: { name: 'web_search', description: '调用搜索引擎获取网页摘要与参考链接', parameters: { type: 'object', properties: { query: { type: 'string', description: '搜索关键词' }, top_k: { type: 'integer', description: '返回结果条数', default: 5 } }, required: ['query'] } },
      testInput: '{\n  "query": "辰光 Agent 平台 RBAC 权限设计",\n  "top_k": 5\n}',
      testOutput: '{\n  "code": 0,\n  "message": "ok",\n  "data": {\n    "results": [\n      { "title": "辰光 Agent 平台 · 权限模型设计", "url": "https://docs.chenguang.example.com/rbac", "snippet": "RBAC 权限模型包含 46 项权限码，支持模块通配与超管放行……" },\n      { "title": "PROJECT_SPEC_V3 · RBAC 授权增强", "url": "https://docs.chenguang.example.com/spec-v3", "snippet": "权限匹配按超管、通配、精确、模块通配顺序判定……" }\n    ]\n  }\n}',
      testMeta: { status: 200, latency: 480, size: '2.8 KB', time: '2026-12-18 09:55:40' },
      recentCalls: [
        { time: '09:55:40', trace: 'TR-5d10a3', args: '{"query":"RBAC 权限设计"}', status: 200, latency: 480 },
        { time: '09:48:12', trace: 'TR-4a77c9', args: '{"query":"企业级 Agent 平台选型"}', status: 200, latency: 512 },
        { time: '09:31:55', trace: 'TR-2b9e10', args: '{"query":"大模型成本优化"}', status: 200, latency: 468 }
      ]
    },
    3: {
      method: 'LOCAL', url: 'builtin://calculator', authType: '无需鉴权', timeout: 2000, headers: [],
      params: [
        { name: 'expression', type: 'string', required: true, desc: '数学表达式，例如 (128460 - 117640) / 117640 * 100' },
        { name: 'precision', type: 'integer', required: false, desc: '结果保留小数位数，默认 2' }
      ],
      functionDef: { name: 'calculator', description: '执行数学表达式计算并返回高精度结果', parameters: { type: 'object', properties: { expression: { type: 'string', description: '数学表达式' }, precision: { type: 'integer', description: '小数位数', default: 2 } }, required: ['expression'] } },
      testInput: '{\n  "expression": "(128460 - 117640) / 117640 * 100",\n  "precision": 2\n}',
      testOutput: '{\n  "result": 9.2,\n  "expression": "(128460 - 117640) / 117640 * 100",\n  "elapsed_ms": 3\n}',
      testMeta: { status: 200, latency: 12, size: '0.2 KB', time: '2026-12-18 10:01:08' },
      recentCalls: [
        { time: '10:01:08', trace: 'TR-8c2f11', args: '{"expression":"(128460-117640)/117640*100"}', status: 200, latency: 12 },
        { time: '09:47:36', trace: 'TR-6e1a04', args: '{"expression":"34260/180540*100"}', status: 200, latency: 10 },
        { time: '09:22:19', trace: 'TR-5b0c98', args: '{"expression":"128*0.95"}', status: 200, latency: 11 }
      ]
    },
    4: {
      method: 'LOCAL', url: 'builtin://run_code', authType: '无需鉴权', timeout: 5000, headers: [],
      params: [
        { name: 'language', type: 'string', required: true, desc: '脚本语言，支持 python / javascript' },
        { name: 'code', type: 'string', required: true, desc: '待执行的代码片段' }
      ],
      functionDef: { name: 'run_code', description: '在隔离沙箱中执行代码片段并返回标准输出', parameters: { type: 'object', properties: { language: { type: 'string', description: '脚本语言，例如 python' }, code: { type: 'string', description: '待执行的代码片段' } }, required: ['language', 'code'] } },
      testInput: '{\n  "language": "python",\n  "code": "print(sum(range(1, 11)))"\n}',
      testOutput: '{\n  "exit_code": 0,\n  "stdout": "55\\n",\n  "stderr": "",\n  "elapsed_ms": 86\n}',
      testMeta: { status: 200, latency: 86, size: '0.3 KB', time: '2026-12-15 16:20:04' },
      recentCalls: [
        { time: '16:20:04', trace: 'TR-3f9a20', args: '{"language":"python","code":"print(sum(range(1, 11)))"}', status: 200, latency: 86 },
        { time: '15:42:18', trace: 'TR-2d7c15', args: '{"language":"python","code":"print(2 ** 10)"}', status: 200, latency: 104 }
      ]
    },
    6: {
      authType: 'Access Token', timeout: 6000,
      headers: [
        { key: 'Authorization', value: 'Bearer ••••••••••••••••', desc: '应用访问凭证' },
        { key: 'Content-Type', value: 'application/json', desc: '请求体格式' }
      ],
      params: [
        { name: 'touser', type: 'string', required: true, desc: '企业微信成员账号，多个用 | 分隔，@all 表示全员' },
        { name: 'msgtype', type: 'string', required: false, desc: '消息类型：text / markdown，默认 text' },
        { name: 'content', type: 'string', required: true, desc: '消息正文，最长 2048 字节' }
      ],
      functionDef: { name: 'wecom_notify', description: '向指定企业微信群或成员发送文本与卡片消息', parameters: { type: 'object', properties: { touser: { type: 'string', description: '成员账号或 @all' }, msgtype: { type: 'string', description: '消息类型', default: 'text' }, content: { type: 'string', description: '消息正文' } }, required: ['touser', 'content'] } },
      testInput: '{\n  "touser": "@all",\n  "msgtype": "text",\n  "content": "今日调用量 128,460 次，平均成功率 97.6%"\n}',
      testOutput: '{\n  "errcode": 0,\n  "errmsg": "ok",\n  "msgid": "WX20261218001",\n  "invaliduser": ""\n}',
      testMeta: { status: 200, latency: 94, size: '0.4 KB', time: '2026-12-18 09:40:02' },
      recentCalls: [
        { time: '09:40:02', trace: 'TR-1a8f6b', args: '{"touser":"@all","msgtype":"text"}', status: 200, latency: 94 },
        { time: '09:31:14', trace: 'TR-0f2c73', args: '{"touser":"ops_oncall","msgtype":"markdown"}', status: 200, latency: 88 },
        { time: '08:56:40', trace: 'TR-7e4d19', args: '{"touser":"service_group","msgtype":"text"}', status: 200, latency: 102 }
      ]
    },
    7: {
      authType: 'Bearer Token', timeout: 8000,
      headers: [
        { key: 'Authorization', value: 'Bearer ••••••••••••••••', desc: '工单系统访问凭证' },
        { key: 'Content-Type', value: 'application/json', desc: '请求体格式' }
      ],
      params: [
        { name: 'title', type: 'string', required: true, desc: '工单标题' },
        { name: 'priority', type: 'string', required: false, desc: '优先级：low / medium / high，默认 medium' },
        { name: 'description', type: 'string', required: false, desc: '问题描述与补充信息' }
      ],
      functionDef: { name: 'create_ticket', description: '在工单系统中创建工单并返回工单编号', parameters: { type: 'object', properties: { title: { type: 'string', description: '工单标题' }, priority: { type: 'string', description: '优先级：low / medium / high', default: 'medium' }, description: { type: 'string', description: '问题描述' } }, required: ['title'] } },
      testInput: '{\n  "title": "订单物流信息三天未更新",\n  "priority": "high",\n  "description": "订单 CG202612180042 物流轨迹停滞，客户要求核查。"\n}',
      testOutput: '{\n  "code": 0,\n  "message": "ok",\n  "data": {\n    "ticket_no": "TK-20261218-0075",\n    "status": "open",\n    "assignee": "售后退换组"\n  }\n}',
      testMeta: { status: 200, latency: 312, size: '0.8 KB', time: '2026-12-18 09:33:47' },
      recentCalls: [
        { time: '09:33:47', trace: 'TR-7d2a55', args: '{"title":"订单物流信息三天未更新","priority":"high"}', status: 200, latency: 312 },
        { time: '09:12:20', trace: 'TR-6a90c2', args: '{"title":"企业版发票抬头修改"}', status: 200, latency: 298 },
        { time: '08:47:03', trace: 'TR-5c18e4', args: '{"title":"API 调用返回 401"}', status: 200, latency: 326 }
      ]
    },
    8: {
      authType: 'Bearer Token', timeout: 6000,
      headers: [
        { key: 'Authorization', value: 'Bearer ••••••••••••••••', desc: 'CRM 访问凭证' },
        { key: 'X-Tenant-Id', value: 'chenguang-prod', desc: '租户标识' }
      ],
      params: [
        { name: 'customer_id', type: 'string', required: true, desc: '客户编号，例如 C-100286' },
        { name: 'fields', type: 'string', required: false, desc: '返回字段，逗号分隔，默认返回全部基础字段' }
      ],
      functionDef: { name: 'crm_lookup', description: '按手机号或客户编号检索客户档案与会员等级', parameters: { type: 'object', properties: { customer_id: { type: 'string', description: '客户编号，例如 C-100286' }, fields: { type: 'string', description: '返回字段，逗号分隔' } }, required: ['customer_id'] } },
      testInput: '{\n  "customer_id": "C-100286",\n  "fields": "name,level,phone"\n}',
      testOutput: '{\n  "code": 0,\n  "message": "ok",\n  "data": {\n    "customer_id": "C-100286",\n    "name": "王雨桐",\n    "level": "企业版 VIP",\n    "phone": "138****2461",\n    "owner": "沈星"\n  }\n}',
      testMeta: { status: 200, latency: 268, size: '0.9 KB', time: '2026-12-18 09:28:16' },
      recentCalls: [
        { time: '09:28:16', trace: 'TR-9b21f0', args: '{"customer_id":"C-100286","fields":"name,level,phone"}', status: 200, latency: 268 },
        { time: '09:07:42', trace: 'TR-8a73d1', args: '{"customer_id":"C-100311"}', status: 200, latency: 254 },
        { time: '08:51:09', trace: 'TR-6f2c88', args: '{"customer_id":"C-099842"}', status: 404, latency: 196 }
      ]
    },
    9: {
      method: 'FUNCTION', url: 'python://tools.parse_document', authType: '无需鉴权', timeout: 15000, headers: [],
      params: [
        { name: 'file_url', type: 'string', required: true, desc: '待解析文件的下载地址或对象存储路径' },
        { name: 'output_format', type: 'string', required: false, desc: '输出格式：markdown / text，默认 markdown' }
      ],
      functionDef: { name: 'parse_document', description: '解析 PDF、DOCX 与 Markdown 文件并提取纯文本', parameters: { type: 'object', properties: { file_url: { type: 'string', description: '待解析文件的地址' }, output_format: { type: 'string', description: '输出格式：markdown / text', default: 'markdown' } }, required: ['file_url'] } },
      testInput: '{\n  "file_url": "https://files.chenguang.example.com/kb/faq.pdf",\n  "output_format": "markdown"\n}',
      testOutput: '{\n  "file_name": "faq.pdf",\n  "pages": 12,\n  "chars": 4820,\n  "format": "markdown",\n  "preview": "# 常见问题 FAQ\\n\\n## 如何重置密码……"\n}',
      testMeta: { status: 200, latency: 420, size: '3.1 KB', time: '2026-12-18 09:21:50' },
      recentCalls: [
        { time: '09:21:50', trace: 'TR-4c8e21', args: '{"file_url":".../faq.pdf","output_format":"markdown"}', status: 200, latency: 420 },
        { time: '08:44:05', trace: 'TR-3b7d64', args: '{"file_url":".../policy.docx"}', status: 200, latency: 386 }
      ]
    },
    10: {
      method: 'FUNCTION', url: 'python://tools.send_email', authType: '无需鉴权', timeout: 8000, headers: [],
      params: [
        { name: 'to', type: 'string', required: true, desc: '收件人邮箱地址' },
        { name: 'subject', type: 'string', required: true, desc: '邮件主题' },
        { name: 'body', type: 'string', required: true, desc: '邮件正文，支持纯文本' }
      ],
      functionDef: { name: 'send_email', description: '通过企业 SMTP 服务发送模板邮件', parameters: { type: 'object', properties: { to: { type: 'string', description: '收件人邮箱' }, subject: { type: 'string', description: '邮件主题' }, body: { type: 'string', description: '邮件正文' } }, required: ['to', 'subject', 'body'] } },
      testInput: '{\n  "to": "ops@chenguang.example.com",\n  "subject": "【辰光 Agent】12-18 运营日报",\n  "body": "今日调用 128,460 次，平均成功率 97.6%。"\n}',
      testOutput: '{\n  "success": true,\n  "message_id": "<MAIL-20261218-0042@chenguang.example.com>",\n  "accepted": ["ops@chenguang.example.com"]\n}',
      testMeta: { status: 200, latency: 350, size: '0.5 KB', time: '2026-12-18 09:10:05' },
      recentCalls: [
        { time: '09:10:05', trace: 'TR-2e5b77', args: '{"to":"ops@chenguang.example.com","subject":"运营日报"}', status: 200, latency: 350 },
        { time: '08:30:12', trace: 'TR-1d4a90', args: '{"to":"finance@chenguang.example.com","subject":"月度账单"}', status: 200, latency: 372 }
      ]
    },
    11: {
      method: 'LOCAL', url: 'builtin://calendar_events', authType: '无需鉴权', timeout: 3000, headers: [],
      params: [
        { name: 'action', type: 'string', required: true, desc: '操作类型：create 创建 / list 查询' },
        { name: 'title', type: 'string', required: false, desc: '日程标题，action=create 时必填' },
        { name: 'start_time', type: 'string', required: false, desc: '开始时间，格式 YYYY-MM-DD HH:mm' }
      ],
      functionDef: { name: 'calendar_events', description: '读取或创建指定日期范围的日程安排', parameters: { type: 'object', properties: { action: { type: 'string', description: 'create 或 list' }, title: { type: 'string', description: '日程标题' }, start_time: { type: 'string', description: '开始时间' } }, required: ['action'] } },
      testInput: '{\n  "action": "create",\n  "title": "周会 · Agent 运营复盘",\n  "start_time": "2026-12-19 10:00"\n}',
      testOutput: '{\n  "event_id": "EV-20261219-003",\n  "title": "周会 · Agent 运营复盘",\n  "start_time": "2026-12-19 10:00",\n  "status": "created"\n}',
      testMeta: { status: 200, latency: 65, size: '0.4 KB', time: '2026-12-18 09:05:30' },
      recentCalls: [
        { time: '09:05:30', trace: 'TR-8e1c42', args: '{"action":"create","title":"周会 · Agent 运营复盘"}', status: 200, latency: 65 },
        { time: '08:20:16', trace: 'TR-7c90a5', args: '{"action":"list","start_time":"2026-12-18"}', status: 200, latency: 58 }
      ]
    },
    12: {
      authType: 'App Secret', timeout: 12000,
      headers: [
        { key: 'Authorization', value: 'Bearer ••••••••••••••••', desc: '电子签章服务凭证' },
        { key: 'Content-Type', value: 'application/json', desc: '请求体格式' }
      ],
      params: [
        { name: 'contract_id', type: 'string', required: true, desc: '合同编号，例如 HT-2026-0182' },
        { name: 'signer', type: 'string', required: true, desc: '签署人姓名或工号' }
      ],
      functionDef: { name: 'esign_seal', description: '调用电子签章服务对合同文件进行签署', parameters: { type: 'object', properties: { contract_id: { type: 'string', description: '合同编号' }, signer: { type: 'string', description: '签署人姓名或工号' } }, required: ['contract_id', 'signer'] } },
      testInput: '{\n  "contract_id": "HT-2026-0182",\n  "signer": "顾言"\n}',
      testOutput: '{\n  "code": 0,\n  "message": "ok",\n  "data": {\n    "seal_id": "SEAL-20261218-0012",\n    "status": "signed",\n    "signed_at": "2026-12-18 10:06:22"\n  }\n}',
      testMeta: { status: 200, latency: 980, size: '0.7 KB', time: '2026-12-01 08:30:12' },
      recentCalls: [
        { time: '08:30:12', trace: 'TR-4a2f18', args: '{"contract_id":"HT-2026-0182","signer":"顾言"}', status: 200, latency: 980 }
      ]
    }
  };

  const toolDetails = {};
  tools.forEach(function (t) {
    if (t.id === 5) { toolDetails[t.id] = toolDetail; return; }
    toolDetails[t.id] = Object.assign({
      id: t.id, name: t.name, slug: t.slug, desc: t.desc, typeLabel: t.typeLabel, status: t.status, statusLabel: t.statusLabel,
      method: t.type === 'http_api' ? t.method : (t.type === 'custom_function' ? 'FUNCTION' : 'LOCAL'),
      url: t.url === '内置运行时' ? 'builtin://' + t.slug : t.url,
      authType: '无需鉴权', timeout: 5000, headers: [], params: [],
      functionDef: { name: t.slug, description: t.desc, parameters: { type: 'object', properties: {}, required: [] } },
      testInput: '{}', testOutput: '{}', testMeta: { status: 200, latency: t.avgLatency || 120, size: '0.5 KB', time: '2026-12-18 10:00:00' }, recentCalls: []
    }, toolDetailExtras[t.id] || {});
  });
  toolDetails[5] = toolDetail;

  const conversations = [
    { id: 'CV-20261218-0421', title: '退换货政策咨询', agent: '智能客服助手', user: '王雨桐', turns: 4, tokens: 2418, cost: 0.024, satisfaction: '满意', duration: 2.4, time: '今天 09:42', channel: 'Web 组件', preview: '用户咨询七天无理由退换货的适用条件与申请路径……' },
    { id: 'CV-20261218-0418', title: '订单物流进度查询', agent: '智能客服助手', user: '赵一诺', turns: 3, tokens: 1680, cost: 0.018, satisfaction: '满意', duration: 1.8, time: '今天 09:36', channel: 'Web 组件', preview: '用户提供了订单号，希望确认包裹当前所在位置与预计送达时间……' },
    { id: 'CV-20261218-0412', title: '企业版套餐升级与计费', agent: '工单分流助手', user: '陈思远', turns: 6, tokens: 3820, cost: 0.042, satisfaction: '满意', duration: 3.1, time: '今天 09:21', channel: '企业微信', preview: '用户询问从团队版升级到企业版的差价计算方式与发票开具……' },
    { id: 'CV-20261218-0407', title: '代码审查请求：FastAPI 鉴权中间件', agent: '代码审查助手', user: '苏禾', turns: 5, tokens: 6420, cost: 0.086, satisfaction: '满意', duration: 5.6, time: '今天 09:08', channel: 'API', preview: '审查 FastAPI 全局鉴权依赖实现，重点关注异步会话与异常处理……' },
    { id: 'CV-20261218-0398', title: '发票开具流程咨询', agent: '智能客服助手', user: '刘知微', turns: 4, tokens: 2140, cost: 0.021, satisfaction: '一般', duration: 2.9, time: '今天 08:52', channel: 'Web 组件', preview: '用户需要开具企业抬头的增值税专用发票，询问所需资料……' },
    { id: 'CV-20261218-0391', title: '新员工考勤与报销制度', agent: '内部知识问答', user: '周屿', turns: 5, tokens: 2860, cost: 0.011, satisfaction: '满意', duration: 2.1, time: '今天 08:40', channel: '企业微信', preview: '询问迟到扣假规则、差旅报销标准以及审批流程……' },
    { id: 'CV-20261217-0376', title: '会员积分兑换规则', agent: '智能客服助手', user: '孙可', turns: 3, tokens: 1420, cost: 0.014, satisfaction: '满意', duration: 1.6, time: '昨天 18:26', channel: 'Web 组件', preview: '用户想了解积分有效期与兑换路径，客服给出了分步说明……' },
    { id: 'CV-20261217-0369', title: '产品 API 鉴权配置问题', agent: '智能客服助手', user: '林墨', turns: 7, tokens: 4680, cost: 0.038, satisfaction: '一般', duration: 3.8, time: '昨天 17:54', channel: 'API', preview: '用户反馈 API 调用返回 401，排查后发现 token 已过期……' },
    { id: 'CV-20261217-0358', title: '年度合同条款疑问', agent: '合同条款审查', user: '顾言', turns: 4, tokens: 5240, cost: 0.062, satisfaction: '满意', duration: 4.2, time: '昨天 16:30', channel: 'Web 组件', preview: '审查年度采购合同中的付款周期与违约责任条款……' },
    { id: 'CV-20261217-0344', title: '双十二活动文案生成', agent: '营销文案生成器', user: '陈砚', turns: 3, tokens: 1180, cost: 0.008, satisfaction: '满意', duration: 1.3, time: '昨天 15:12', channel: 'Web 组件', preview: '根据产品卖点生成 3 版朋友圈与社群推广文案……' },
    { id: 'CV-20261217-0331', title: '退款进度查询', agent: '智能客服助手', user: '何夕', turns: 4, tokens: 1920, cost: 0.017, satisfaction: '未评价', duration: 2.0, time: '昨天 14:08', channel: 'Web 组件', preview: '用户申请退款三天后仍未到账，客服查询了退款单状态……' },
    { id: 'CV-20261217-0320', title: '周会纪要整理', agent: '会议纪要整理', user: '宋乔', turns: 2, tokens: 3260, cost: 0.007, satisfaction: '满意', duration: 2.7, time: '昨天 11:45', channel: 'API', preview: '将 42 分钟周会转写文本整理为决议与待办清单……' },
    { id: 'CV-20261216-0312', title: '数据导出格式咨询', agent: '智能客服助手', user: '江晚', turns: 3, tokens: 1560, cost: 0.013, satisfaction: '一般', duration: 1.9, time: '12-16 17:24', channel: 'Web 组件', preview: '用户需要导出对话日志为 CSV，询问字段与时间范围……' },
    { id: 'CV-20261216-0298', title: '海外用户退款政策', agent: '海外客服助手', user: 'Alex Chen', turns: 5, tokens: 2980, cost: 0.031, satisfaction: '满意', duration: 2.5, time: '12-16 15:02', channel: 'Web 组件', preview: 'Overseas customer asking about refund policy and processing time……' }
  ];

  const conversationDetail = {
    id: 'CV-20261218-0421',
    title: '退换货政策咨询',
    agent: '智能客服助手',
    agentVersion: 'v2.4',
    user: '王雨桐',
    time: '2026-12-18 09:42:03',
    channel: 'Web 组件',
    satisfaction: '满意',
    turns: 4,
    totalTokens: 2418,
    promptTokens: 1860,
    completionTokens: 558,
    cost: '¥0.024',
    duration: '2.4s',
    messages: [
      { role: 'user', time: '09:42:03', content: '你好，我昨天买的企业版套餐，现在想退换，请问七天无理由退换货适用吗？' },
      { role: 'assistant', time: '09:42:05', content: '你好，我是小辰。企业版套餐支持签收后 7 天内无理由退换，但需要满足：1）服务尚未激活使用；2）订单与发票信息完整。你昨天购买的企业版如果还未激活，可以申请退换。需要我帮你查询当前订单状态吗？', meta: '检索 2 条 · 模型 1,284 tokens · 2.1s' },
      { role: 'user', time: '09:42:12', content: '还没有激活，订单号是 CG202612180042，帮我看看。' },
      { role: 'assistant', time: '09:42:15', content: '已为你查询到订单 CG202612180042：企业版年付 1 份，当前状态为「运输中」，尚未激活。你可以在订单签收后的 7 天内，在「订单详情 → 申请售后」提交退换申请。提交后我们会在 1 个工作日内完成审核。', meta: '工具 订单查询 · 186ms · 模型 1,134 tokens · 2.4s' }
    ],
    trace: [
      { step: '接收请求', time: '09:42:03.118', duration: '12ms', icon: 'inbox', desc: '接收用户消息，会话 ID CV-20261218-0421', meta: ['渠道：Web 组件', '轮次：第 1 轮'] },
      { step: '知识检索', time: '09:42:03.184', duration: '420ms', icon: 'database', desc: '在「产品帮助中心」召回 3 个分段', meta: ['混合检索', 'Top K = 5', '阈值 0.72'], hits: [{ title: '退换货政策', score: 0.92 }, { title: '企业版服务协议', score: 0.86 }, { title: '售后申请流程', score: 0.81 }] },
      { step: 'Prompt 组装', time: '09:42:03.604', duration: '18ms', icon: 'file-text', desc: '注入系统提示词、知识上下文与对话历史', meta: ['Prompt 智能客服助手 v2.4', '1,284 tokens'] },
      { step: '模型推理', time: '09:42:03.622', duration: '1,980ms', icon: 'sparkles', desc: '调用 通义千问 Qwen-Max 生成回复', meta: ['输入 1,122 tokens', '输出 162 tokens', '首 token 380ms'] },
      { step: '工具调用', time: '09:42:05.204', duration: '186ms', icon: 'wrench', desc: 'query_order(order_no="CG202612180042")', meta: ['HTTP 200', '顺丰速运 SF1428036194', '运输中'] },
      { step: '模型推理', time: '09:42:05.390', duration: '520ms', icon: 'sparkles', desc: '基于工具结果生成最终回复', meta: ['输入 1,258 tokens', '输出 124 tokens'] },
      { step: '返回响应', time: '09:42:05.910', duration: '24ms', icon: 'send', desc: '流式响应结束，记录调用日志与指标', meta: ['总耗时 2.4s', '总 Token 2,418', '费用 ¥0.024'] }
    ]
  };

  const apiKeys = [
    { id: 1, name: '生产环境 · 客服集成', prefix: 'ck_live_7f3a', last4: '9c2e', scopes: ['对话调用', '知识库检索'], rateLimit: '60 次/分钟', calls: 128640, active: true, statusLabel: '生效中', createdAt: '2026-11-08 10:20', lastUsed: '2 分钟前', owner: '林知夏' },
    { id: 2, name: '测试环境 · 自动化脚本', prefix: 'ck_test_2b8d', last4: '41af', scopes: ['对话调用', 'Agent 只读'], rateLimit: '30 次/分钟', calls: 18420, active: true, statusLabel: '生效中', createdAt: '2026-11-15 14:36', lastUsed: '1 小时前', owner: '苏禾' },
    { id: 3, name: '数据看板 · 只读', prefix: 'ck_live_9a1c', last4: '7d03', scopes: ['对话日志只读', '统计只读'], rateLimit: '20 次/分钟', calls: 6420, active: true, statusLabel: '生效中', createdAt: '2026-11-22 09:12', lastUsed: '今天 08:50', owner: '周屿' },
    { id: 4, name: '企业微信机器人', prefix: 'ck_live_4e6f', last4: 'b8c1', scopes: ['对话调用', '工单创建'], rateLimit: '60 次/分钟', calls: 28640, active: true, statusLabel: '生效中', createdAt: '2026-12-01 16:08', lastUsed: '12 分钟前', owner: '陈砚' },
    { id: 5, name: '旧版门户（待下线）', prefix: 'ck_live_1c7b', last4: '20fe', scopes: ['对话调用'], rateLimit: '10 次/分钟', calls: 3180, active: false, statusLabel: '已吊销', createdAt: '2026-10-18 11:42', lastUsed: '12-02 18:30', owner: '林知夏' }
  ];

  const auditLogs = [
    { id: 1, time: '2026-12-18 09:42:18', user: '林知夏', action: '发布 Agent 版本', module: 'Agent', target: '智能客服助手 v2.4', ip: '10.12.8.34', result: '成功' },
    { id: 2, time: '2026-12-18 09:38:02', user: 'admin', action: '登录系统', module: '认证', target: '管理员账号', ip: '10.12.8.12', result: '成功' },
    { id: 3, time: '2026-12-18 09:31:45', user: '苏禾', action: '更新工具配置', module: '工具', target: '订单查询', ip: '10.12.8.51', result: '成功' },
    { id: 4, time: '2026-12-18 09:28:10', user: '苏禾', action: '测试供应商连接', module: '供应商', target: '本地推理', ip: '10.12.8.51', result: '失败' },
    { id: 5, time: '2026-12-18 09:20:36', user: '沈星', action: '上传知识库文档', module: '知识库', target: '产品帮助中心 / 版本发布记录.md', ip: '10.12.8.27', result: '成功' },
    { id: 6, time: '2026-12-18 09:12:14', user: 'operator', action: '登录系统', module: '认证', target: '运营人员账号', ip: '10.12.8.44', result: '成功' },
    { id: 7, time: '2026-12-18 08:56:40', user: '陈砚', action: '上传知识库文档', module: '知识库', target: '产品帮助中心 / 旧版操作手册.pdf', ip: '10.12.8.19', result: '成功' },
    { id: 8, time: '2026-12-18 08:50:22', user: '林知夏', action: '发布 Agent 版本', module: 'Agent', target: '工单分流助手 v1.4', ip: '10.12.8.34', result: '成功' },
    { id: 9, time: '2026-12-18 08:30:05', user: '沈星', action: '更新知识库配置', module: '知识库', target: '售后服务 FAQ 库', ip: '10.12.8.27', result: '成功' },
    { id: 10, time: '2026-12-17 18:40:31', user: '陈砚', action: '更新 Prompt', module: 'Prompt', target: '文案润色助手 v1.8', ip: '10.12.8.19', result: '成功' },
    { id: 11, time: '2026-12-17 18:22:09', user: '陈砚', action: '发布 Prompt 版本', module: 'Prompt', target: '文案润色助手 v1.8', ip: '10.12.8.19', result: '成功' },
    { id: 12, time: '2026-12-17 16:04:52', user: '苏禾', action: '发布 Agent 版本', module: 'Agent', target: '数据分析助手 v1.2', ip: '10.12.8.51', result: '成功' },
    { id: 13, time: '2026-12-17 15:22:18', user: 'admin', action: '分配角色权限', module: '角色', target: '知识库运营', ip: '10.12.8.12', result: '成功' },
    { id: 14, time: '2026-12-17 11:12:07', user: '陈砚', action: '发布 Agent 版本', module: 'Agent', target: '会议纪要整理 v1.3', ip: '10.12.8.19', result: '成功' },
    { id: 15, time: '2026-12-17 10:32:44', user: '苏禾', action: '更新 Agent 配置', module: 'Agent', target: 'SQL 查询助手', ip: '10.12.8.51', result: '成功' },
    { id: 16, time: '2026-12-17 09:47:12', user: '陆遥', action: '登录系统', module: '认证', target: '运营人员账号', ip: '10.12.8.63', result: '成功' },
    { id: 17, time: '2026-12-16 16:42:28', user: '林知夏', action: '上传知识库文档', module: '知识库', target: '产品帮助中心 / Agent 配置手册.pdf', ip: '10.12.8.34', result: '成功' },
    { id: 18, time: '2026-12-16 14:10:33', user: '宋乔', action: '创建 Agent', module: 'Agent', target: '招聘初筛助手', ip: '10.12.8.71', result: '成功' }
  ];

  const alerts = [
    { id: 1, name: '模型调用失败率异常', metric: '模型调用失败率', operator: '大于', threshold: '5%', duration: '持续 5 分钟', target: '全部模型', status: 'firing', statusLabel: '触发中', channels: ['企业微信', '邮件'], lastTriggered: '2026-12-18 09:36', desc: '最近 5 分钟模型调用失败率达到 6.8%，主要来自 DeepSeek Coder 限流。' },
    { id: 2, name: 'Agent 响应超时', metric: 'P95 响应延迟', operator: '大于', threshold: '8 s', duration: '持续 3 分钟', target: '智能客服助手', status: 'firing', statusLabel: '触发中', channels: ['企业微信'], lastTriggered: '2026-12-18 09:31', desc: '智能客服助手 P95 延迟达到 9.2s，疑似订单查询工具响应变慢。' },
    { id: 3, name: '知识库索引失败', metric: '失败文档数', operator: '大于等于', threshold: '3 篇', duration: '单次检查', target: '技术知识库', status: 'ok', statusLabel: '正常', channels: ['邮件'], lastTriggered: '2026-12-17 21:40', desc: '因 PDF 加密导致解析失败，近 24 小时共 2 篇失败，未达到阈值。' },
    { id: 4, name: '日费用超预算', metric: '当日估算费用', operator: '大于', threshold: '¥500', duration: '单日累计', target: '全平台', status: 'ok', statusLabel: '正常', channels: ['邮件', '短信'], lastTriggered: '2026-12-12 16:20', desc: '当日费用 ¥386.20，处于预算的 77%，趋势平稳。' },
    { id: 5, name: '供应商连接异常', metric: '连接测试结果', operator: '连续失败', threshold: '3 次', duration: '10 分钟内', target: '全部供应商', status: 'ok', statusLabel: '正常', channels: ['企业微信'], lastTriggered: '2026-12-10 08:14', desc: '本地推理服务处于待验证状态，其余供应商连接正常。' },
    { id: 6, name: 'Token 消耗突增', metric: 'Token 日环比', operator: '大于', threshold: '40%', duration: '持续 2 小时', target: '全平台', status: 'muted', statusLabel: '已静默', channels: ['邮件'], lastTriggered: '2026-12-15 14:05', desc: '活动期间预期流量增长，已临时静默至 2026-12-20。' }
  ];

  const dashboard = {
    hero: {
      calls: 128460, callsDelta: '+12.8%', online: '10 / 14', onlineLabel: '在线 Agent', successRate: '97.6%', successDelta: '+0.9%', cost: '¥386.20', costDelta: '-4.2%',
      trend: [1840, 1620, 1380, 1260, 1560, 2420, 3860, 5120, 6240, 7180, 8020, 8640, 8420, 7900, 8320, 9140, 9860, 10420, 9820, 8740, 7620, 6480, 5420, 4260],
      updatedAt: '06:42'
    },
    trend: {
      labels: ['12-12', '12-13', '12-14', '12-15', '12-16', '12-17', '12-18'],
      values: [86240, 92480, 88960, 98420, 106380, 117640, 128460]
    },
    ranking: [
      { name: '智能客服助手', type: '对话型', calls: 193610, rate: 98.4 },
      { name: '代码审查助手', type: '分析型', calls: 116910, rate: 94.7 },
      { name: '营销文案生成器', type: '创作型', calls: 92000, rate: 91.2 },
      { name: '数据分析助手', type: '分析型', calls: 81110, rate: 96.1 },
      { name: '工单分流助手', type: '工作流', calls: 71340, rate: 97.8 }
    ],
    modelUsage: [
      { name: '通义千问 Qwen-Plus', calls: 136370, pct: 62 },
      { name: '通义千问 Qwen-Max', calls: 124500, pct: 56 },
      { name: 'GPT-4o', calls: 113990, pct: 52 },
      { name: 'Claude 3.5 Sonnet', calls: 65590, pct: 30 },
      { name: 'DeepSeek Coder', calls: 57390, pct: 26 },
      { name: '其他模型', calls: 220740, pct: 100 }
    ],
    recentAlerts: [
      { title: '模型调用失败率异常', meta: '全部模型 · 失败率 6.8%', time: '09:36', status: 'firing', label: '触发中' },
      { title: '智能客服助手响应超时', meta: 'P95 延迟 9.2s', time: '09:31', status: 'firing', label: '触发中' },
      { title: '技术知识库索引延迟', meta: '36 篇文档待处理', time: '08:58', status: 'watching', label: '关注' }
    ],
    recentPublishes: [
      { name: '智能客服助手', version: 'v2.4', by: '林知夏', time: '09:42' },
      { name: '工单分流助手', version: 'v1.4', by: '林知夏', time: '08:50' },
      { name: '知识库运营', version: '角色权限更新', by: 'admin', time: '昨天 15:22' },
      { name: '文案润色助手', version: 'v1.8', by: '陈砚', time: '昨天 18:20' }
    ]
  };

  const analytics = {
    periodLabel: '2026-12-12 至 2026-12-18',
    kpis: {
      calls: 718580, callsDelta: '+11.4%', tokens: '22.8M', tokensDelta: '+9.6%', cost: '¥1,842.60', costDelta: '-3.8%', successRate: '97.4%', successDelta: '+0.7%', satisfaction: '92.6%', satisfactionDelta: '+1.2%'
    },
    trend: {
      labels: ['12-12', '12-13', '12-14', '12-15', '12-16', '12-17', '12-18'],
      calls: [86240, 92480, 88960, 98420, 106380, 117640, 128460],
      success: [96.4, 96.8, 97.1, 97.0, 97.6, 97.2, 97.6]
    },
    modelMix: [
      { name: '通义千问 Qwen-Plus', calls: 136370, cost: 286.4 },
      { name: '通义千问 Qwen-Max', calls: 124500, cost: 412.8 },
      { name: 'GPT-4o', calls: 113990, cost: 524.6 },
      { name: 'Claude 3.5 Sonnet', calls: 65590, cost: 386.2 },
      { name: 'DeepSeek Coder', calls: 57390, cost: 68.4 },
      { name: '其他模型', calls: 220740, cost: 164.2 }
    ],
    evaluation: [
      { name: '智能客服助手', type: '对话型', calls: 193610, success: 98.4, satisfaction: 94.2, latency: '1.8s', trend: 'up' },
      { name: '代码审查助手', type: '分析型', calls: 116910, success: 94.7, satisfaction: 90.8, latency: '3.4s', trend: 'flat' },
      { name: '营销文案生成器', type: '创作型', calls: 92000, success: 91.2, satisfaction: 88.6, latency: '2.6s', trend: 'down' },
      { name: '数据分析助手', type: '分析型', calls: 81110, success: 96.1, satisfaction: 92.4, latency: '3.9s', trend: 'up' },
      { name: '工单分流助手', type: '工作流', calls: 71340, success: 97.8, satisfaction: 93.6, latency: '1.1s', trend: 'up' }
    ],
    heatmap: {
      rows: ['周一', '周二', '周三', '周四', '周五', '周六', '周日'],
      cols: ['00', '02', '04', '06', '08', '10', '12', '14', '16', '18', '20', '22'],
      values: [
        [1, 0, 0, 1, 2, 3, 2, 3, 3, 2, 1, 1],
        [1, 0, 1, 1, 3, 4, 3, 4, 3, 2, 1, 1],
        [1, 0, 0, 1, 3, 4, 4, 4, 3, 3, 2, 1],
        [1, 0, 1, 2, 3, 4, 4, 4, 4, 3, 2, 1],
        [2, 1, 1, 2, 4, 4, 4, 3, 3, 3, 2, 2],
        [1, 0, 0, 1, 2, 2, 2, 2, 2, 1, 1, 1],
        [0, 0, 0, 1, 1, 2, 2, 2, 1, 1, 1, 0]
      ]
    }
  };

  window.DB = {
    currentView: 'admin',
    operatorPermissions: OPERATOR_PERMISSIONS,
    permissions,
    roles,
    users,
    agents,
    providers,
    models,
    prompts,
    knowledgeBases,
    kbDocuments,
    kbSegments,
    retrievalResults,
    tools,
    toolDetail,
    toolDetails,
    conversations,
    conversationDetail,
    apiKeys,
    auditLogs,
    alerts,
    dashboard,
    analytics
  };
})();
