/* 辰光 Agent 平台 · 原型公共交互层：应用外壳、RBAC 视角、图标、弹窗、Toast、表格与分页 */
(function () {
  'use strict';

  const ICONS = {
    'layout-dashboard': '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    bot: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01M9.5 16.5h5"/><circle cx="12" cy="2.5" r="1"/>',
    sparkles: '<path d="m12 3 1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3Z"/><path d="m19 15 .8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2Z"/>',
    'book-open': '<path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H11v17H4.5A2.5 2.5 0 0 0 2 22V5.5Z"/><path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H13v17h6.5A2.5 2.5 0 0 1 22 22V5.5Z"/>',
    database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
    wrench: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-3-3 2.6-2.6Z"/>',
    'message-square': '<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10Z"/>',
    'bar-chart-3': '<path d="M3 3v18h18"/><rect x="7" y="11" width="3" height="7" rx="1"/><rect x="12" y="7" width="3" height="11" rx="1"/><rect x="17" y="13" width="3" height="5" rx="1"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>',
    'key-round': '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 8.8-8.8M16 7l2.5 2.5M19 4l2 2"/>',
    'scroll-text': '<path d="M8 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a3 3 0 0 1-3-3V4a1 1 0 0 1 1-1h1"/><path d="M7 8h8M7 12h8M7 16h5"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Z"/><path d="M10 21h4"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 8.9 4.6h.09A1.7 1.7 0 0 0 10 3.05V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15.1 4.6a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 8.9v.09A1.7 1.7 0 0 0 20.95 10H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1Z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    filter: '<path d="M3 5h18l-7 8v6l-4 2v-8L3 5Z"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5M5 21h14"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4"/>',
    play: '<path d="m7 4 13 8-13 8V4Z"/>',
    pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v5M14 11v5"/>',
    pencil: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5Z"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    ellipsis: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    'chevron-right': '<path d="m9 6 6 6-6 6"/>',
    'chevron-left': '<path d="m15 6-6 6 6 6"/>',
    'chevron-up': '<path d="m6 15 6-6 6 6"/>',
    'arrow-up-right': '<path d="M7 17 17 7M8 7h9v9"/>',
    'arrow-down-right': '<path d="m7 7 10 10M17 8v9H8"/>',
    'arrow-left': '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    'arrow-right': '<path d="M5 12h14M13 6l6 6-6 6"/>',
    'arrow-up': '<path d="M12 19V5M6 11l6-6 6 6"/>',
    'arrow-down': '<path d="M12 5v14M6 13l6 6 6-6"/>',
    check: '<path d="m4 12 5 5L20 6"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    'alert-triangle': '<path d="M10.3 3.6 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.6a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    zap: '<path d="M13 2 3 14h8l-1 8 11-13h-8l0-7Z"/>',
    activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
    layers: '<path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 17l9 5 9-5"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.2 1.2"/><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.2-1.2"/>',
    code: '<path d="m8 6-6 6 6 6M16 6l6 6-6 6M14 4l-4 16"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    'external-link': '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3"/>',
    'log-out': '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    'log-in': '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/>',
    star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3Z"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 1 1 4.8 2.4c-.9.7-1.9 1.2-1.9 2.6M12 17h.01"/>',
    command: '<path d="M18 3a3 3 0 0 0-3 3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 0 0 0-6Z"/>',
    sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    'file-text': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Z"/><path d="M14 2v6h6M8 13h8M8 17h8M8 9h2"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    terminal: '<path d="m4 17 6-5-6-5M12 19h8"/>',
    'check-circle': '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
    'x-circle': '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>',
    loader: '<path d="M12 2v4M12 18v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M2 12h4M18 12h4M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8"/>',
    'git-branch': '<circle cx="6" cy="5" r="2.5"/><circle cx="6" cy="19" r="2.5"/><circle cx="18" cy="7" r="2.5"/><path d="M6 7.5v9M18 9.5c0 4-6 3-11 5"/>',
    rocket: '<path d="M4.5 16.5c-1.5 1.3-2 5-2 5s3.7-.5 5-2c.7-.8.7-2.1-.1-2.9a2.1 2.1 0 0 0-2.9-.1Z"/><path d="m12 15-3-3c.8-4.2 3.2-7.7 7-10 2.2-1.3 5-2 5-2s-.7 2.8-2 5c-2.3 3.8-5.8 6.2-10 7l3 3Z"/><path d="M9 12H4s.5-2.8 2-4c1.7-1.4 5 0 5 0M12 15v5s2.8-.5 4-2c1.4-1.7 0-5 0-5"/>',
    wallet: '<rect x="2" y="6" width="20" height="14" rx="2"/><path d="M2 10h20M16 15h2"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.5 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.5A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.5Z"/>',
    send: '<path d="m22 2-7 20-4-9-9-4 20-7Z"/><path d="M22 2 11 13"/>',
    server: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 8h.01M7 17h.01"/>',
    cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/>',
    power: '<path d="M12 2v10M18.4 6.6a9 9 0 1 1-12.8 0"/>',
    workflow: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><path d="M10 6.5h4a3 3 0 0 1 3 3V14M17.5 11.5 17 14l-2.5-.5"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/>',
    'trending-up': '<path d="m3 17 6-6 4 4 8-8M15 7h6v6"/>',
    package: '<path d="m12 2 9 5v10l-9 5-9-5V7l9-5Z"/><path d="m3 7 9 5 9-5M12 12v10"/>',
    plug: '<path d="M12 22v-5M9 8V2M15 8V2M6 8h12v4a6 6 0 0 1-12 0V8Z"/>',
    cloud: '<path d="M17.5 19a4.5 4.5 0 0 0 .4-9 6 6 0 0 0-11.6 1.5A3.5 3.5 0 0 0 6.5 19h11Z"/>',
    'hard-drive': '<path d="M4 15h16l-2-9H6l-2 9Z"/><path d="M4 15v4h16v-4M8 18h.01M12 18h.01"/>',
    archive: '<rect x="3" y="3" width="18" height="5" rx="1"/><path d="M5 8v11a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4"/>',
    history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
    calendar: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 2v4M16 2v4M3 10h18"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
    minus: '<path d="M5 12h14"/>',
    circle: '<circle cx="12" cy="12" r="9"/>',
    'user-plus': '<circle cx="9" cy="8" r="4"/><path d="M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1M19 8v6M16 11h6"/>',
    rotate: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'
  };

  const VIEWS = {
    admin: { key: 'admin', label: '管理员', roleLabel: '超级管理员', username: 'admin', email: 'admin@chenguang.ai', initial: '管', superuser: true, perms: ['*'] },
    operator: { key: 'operator', label: '运营人员', roleLabel: '运营人员 · 19 项权限', username: 'operator', email: 'operator@chenguang.ai', initial: '运', superuser: false, perms: (window.DB && window.DB.operatorPermissions) || [] },
    ro: { key: 'ro', label: '只读访客', roleLabel: '只读访客 · 6 项权限', username: 'viewer', email: 'viewer@chenguang.ai', initial: '访', superuser: false, perms: ['agent:list', 'model:list', 'provider:list', 'prompt:list', 'knowledge:list', 'tool:list'] }
  };

  const NAV = [
    {
      label: '总览',
      items: [{ id: 'dashboard', label: '工作台', icon: 'layout-dashboard', href: 'dashboard.html' }]
    },
    {
      label: '智能体资产',
      items: [
        { id: 'agents', label: 'Agent 管理', icon: 'bot', href: 'agents.html', perm: 'agent:list' },
        { id: 'prompts', label: 'Prompt 管理', icon: 'book-open', href: 'prompts.html', perm: 'prompt:list' },
        { id: 'knowledge', label: '知识库', icon: 'database', href: 'knowledge.html', perm: 'knowledge:list' },
        { id: 'tools', label: '工具管理', icon: 'wrench', href: 'tools.html', perm: 'tool:list' }
      ]
    },
    {
      label: '模型与洞察',
      items: [
        { id: 'models', label: '模型管理', icon: 'cpu', href: 'models.html', any: ['model:list', 'provider:list'], modelMenu: true },
        { id: 'conversations', label: '对话日志', icon: 'message-square', href: 'conversations.html' },
        { id: 'analytics', label: '数据统计', icon: 'bar-chart-3', href: 'analytics.html' }
      ]
    },
    {
      label: '系统',
      group: 'system',
      items: [
        { id: 'system-users', label: '用户管理', icon: 'users', href: 'system-users.html', perm: 'user:list', sub: true },
        { id: 'system-roles', label: '角色管理', icon: 'shield', href: 'system-roles.html', perm: 'role:list', sub: true },
        { id: 'system-permissions', label: '权限管理', icon: 'key-round', href: 'system-permissions.html', perm: 'permission:list', sub: true },
        { id: 'system-api-keys', label: 'API 密钥', icon: 'lock', href: 'system-api-keys.html', sub: true },
        { id: 'system-audit', label: '审计日志', icon: 'scroll-text', href: 'system-audit.html', sub: true },
        { id: 'system-alerts', label: '告警规则', icon: 'bell', href: 'system-alerts.html', sub: true },
        { id: 'system-settings', label: '系统配置', icon: 'sliders', href: 'system-settings.html', sub: true }
      ]
    }
  ];

  const ACTIVE_MAP = {
    dashboard: 'dashboard', agents: 'agents', 'agent-detail': 'agents', 'agent-create': 'agents',
    prompts: 'prompts', 'prompt-editor': 'prompts', knowledge: 'knowledge', 'knowledge-detail': 'knowledge',
    tools: 'tools', 'tool-detail': 'tools', models: 'models', providers: 'models',
    conversations: 'conversations', 'conversation-detail': 'conversations', analytics: 'analytics',
    'system-users': 'system-users', 'system-roles': 'system-roles', 'system-permissions': 'system-permissions',
    'system-api-keys': 'system-api-keys', 'system-audit': 'system-audit', 'system-alerts': 'system-alerts',
    'system-settings': 'system-settings', profile: 'dashboard'
  };

  const CRUMB_LINKS = {
    'Agent 管理': 'agents.html', 'Prompt 管理': 'prompts.html', '知识库': 'knowledge.html', '工具管理': 'tools.html',
    '模型管理': 'models.html', '对话日志': 'conversations.html', '数据统计': 'analytics.html',
    '用户管理': 'system-users.html', '角色管理': 'system-roles.html', '权限管理': 'system-permissions.html',
    'API 密钥': 'system-api-keys.html', '审计日志': 'system-audit.html', '告警规则': 'system-alerts.html', '系统配置': 'system-settings.html'
  };

  const PALETTE_PAGES = [
    { label: '工作台', group: '总览', href: 'dashboard.html', icon: 'layout-dashboard' },
    { label: 'Agent 管理', group: '智能体资产', href: 'agents.html', icon: 'bot', perm: 'agent:list' },
    { label: '创建 Agent', group: '智能体资产', href: 'agent-create.html', icon: 'plus', perm: 'agent:create' },
    { label: 'Prompt 管理', group: '智能体资产', href: 'prompts.html', icon: 'book-open', perm: 'prompt:list' },
    { label: '知识库', group: '智能体资产', href: 'knowledge.html', icon: 'database', perm: 'knowledge:list' },
    { label: '工具管理', group: '智能体资产', href: 'tools.html', icon: 'wrench', perm: 'tool:list' },
    { label: '模型管理', group: '模型与洞察', href: 'models.html', icon: 'cpu', perm: 'model:list' },
    { label: '模型供应商', group: '模型与洞察', href: 'providers.html', icon: 'server', perm: 'provider:list' },
    { label: '对话日志', group: '模型与洞察', href: 'conversations.html', icon: 'message-square' },
    { label: '数据统计', group: '模型与洞察', href: 'analytics.html', icon: 'bar-chart-3' },
    { label: '用户管理', group: '系统管理', href: 'system-users.html', icon: 'users', perm: 'user:list' },
    { label: '角色管理', group: '系统管理', href: 'system-roles.html', icon: 'shield', perm: 'role:list' },
    { label: '权限管理', group: '系统管理', href: 'system-permissions.html', icon: 'key-round', perm: 'permission:list' },
    { label: 'API 密钥', group: '系统管理', href: 'system-api-keys.html', icon: 'lock' },
    { label: '审计日志', group: '系统管理', href: 'system-audit.html', icon: 'scroll-text' },
    { label: '告警规则', group: '系统管理', href: 'system-alerts.html', icon: 'bell' },
    { label: '系统配置', group: '系统管理', href: 'system-settings.html', icon: 'sliders' },
    { label: '个人中心', group: '账户', href: 'profile.html', icon: 'user' },
    { label: '无权限页（403）', group: '异常状态', href: '403.html', icon: 'lock' }
  ];

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function icon(name, cls) {
    const paths = ICONS[name] || ICONS.circle;
    return '<svg class="icon ' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
  }

  function num(value) { return Number(value).toLocaleString('zh-CN'); }

  function badge(label, tone) {
    return '<span class="badge badge--' + (tone || 'neutral') + '"><i class="badge-dot"></i>' + esc(label) + '</span>';
  }

  const TONE = {
    active: 'success', inactive: 'neutral', draft: 'neutral', error: 'failed', ready: 'success', indexing: 'info',
    empty: 'neutral', completed: 'success', processing: 'info', failed: 'failed', enabled: 'success', disabled: 'neutral',
    available: 'success', limited: 'warning', unavailable: 'failed', connected: 'success', pending: 'warning',
    firing: 'warning', ok: 'success', muted: 'neutral', published: 'success', success: 'success', watching: 'info',
    draft_prompt: 'neutral'
  };
  function status(label, tone) { return badge(label, tone || 'neutral'); }

  const AVATAR_TONES = ['a', 'b', 'c', 'd', 'e'];
  function toneFor(text) {
    let sum = 0;
    String(text || '').split('').forEach(function (ch) { sum += ch.charCodeAt(0); });
    return AVATAR_TONES[sum % AVATAR_TONES.length];
  }
  function avatar(name, size) {
    const first = String(name || '?').trim().slice(0, 1);
    return '<span class="avatar avatar--' + toneFor(name) + (size ? ' avatar--' + size : '') + '" aria-hidden="true">' + esc(first) + '</span>';
  }

  function matches(view, code) {
    const v = VIEWS[view] || VIEWS.admin;
    if (v.superuser) return true;
    const perms = v.perms || [];
    if (perms.indexOf('*') !== -1) return true;
    if (perms.indexOf(code) !== -1) return true;
    const parts = String(code).split(':');
    if (parts.length === 2 && perms.indexOf(parts[0] + ':*') !== -1) return true;
    return false;
  }

  function can(code) {
    const view = document.body.dataset.view || document.body.dataset.defaultView || 'admin';
    return matches(view, code);
  }

  function getView() {
    return document.body.dataset.view || document.body.dataset.defaultView || 'admin';
  }

  /* ---------- 应用外壳 ---------- */
  function brandMarkSVG() {
    return '<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">' +
      '<path d="M5 23.5a11 11 0 0 1 22 0" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
      '<path d="M2.5 23.5h27" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
      '<path d="M16 7.5v3M8.6 10.4l1.9 2M23.4 10.4l-1.9 2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
      '<circle cx="16" cy="19" r="3.4" fill="currentColor"/>' +
      '</svg>';
  }

  function sidebarHTML(page) {
    const active = ACTIVE_MAP[page] || page;
    let nav = '';
    NAV.forEach(function (group) {
      const isSystem = group.group === 'system';
      const items = group.items.map(function (item) {
        const attrs = [];
        if (item.perm) attrs.push('data-permission="' + item.perm + '"');
        if (item.any) attrs.push('data-any-permission="' + item.any.join(' ') + '"');
        if (item.id === 'models') attrs.push('data-nav-models');
        const cls = 'nav-item' + (item.sub ? ' nav-item--sub' : '') + (item.id === active ? ' is-active' : '');
        return '<a class="' + cls + '" href="' + item.href + '" data-nav-id="' + item.id + '" ' + attrs.join(' ') + '>' +
          icon(item.icon, 'nav-icon') + '<span class="nav-text">' + esc(item.label) + '</span>' +
          (item.id === active ? '<span class="nav-active-dot"></span>' : '') + '</a>';
      }).join('');
      if (isSystem) {
        nav += '<div class="nav-group" data-nav-group="system">' +
          '<button type="button" class="nav-label nav-label--toggle" data-group-toggle aria-expanded="true"><span>系统管理</span>' + icon('chevron-down', 'nav-caret') + '</button>' +
          '<div class="nav-sub">' + items + '</div></div>';
      } else {
        nav += '<div class="nav-group"><span class="nav-label">' + esc(group.label) + '</span>' + items + '</div>';
      }
    });
    return '<a class="brand" href="dashboard.html" aria-label="辰光 Agent 首页">' +
      '<span class="brand-mark">' + brandMarkSVG() + '</span>' +
      '<span class="brand-text"><strong>辰光 Agent</strong><span>企业智能体运营平台</span></span></a>' +
      '<div class="workspace"><span class="workspace-dot"></span><span class="workspace-name">企业空间</span><span class="workspace-sep">/</span><span class="workspace-cur">默认工作区</span>' + icon('chevron-down', 'workspace-caret') + '</div>' +
      '<nav class="side-nav" aria-label="主导航">' + nav + '</nav>' +
      '<div class="side-foot">' +
        '<div class="side-status"><span class="pulse-dot"></span><span>服务运行正常</span><span class="side-status-meta">SQLite · 本地模式</span></div>' +
        '<div class="side-user"><span class="avatar avatar--sm avatar--a" data-user-avatar>管</span>' +
          '<div class="side-user-text"><strong data-user-name>管理员</strong><span data-user-email>admin@chenguang.ai</span></div>' +
          '<a class="icon-btn icon-btn--quiet" href="login.html" title="退出登录" aria-label="退出登录">' + icon('log-out') + '</a></div>' +
      '</div>';
  }

  function crumbHTML(page) {
    const raw = document.body.dataset.crumb || '';
    const parts = raw ? raw.split('>').map(function (s) { return s.trim(); }).filter(Boolean) : [];
    let html = '<nav class="crumbs" aria-label="面包屑"><a class="crumb-home" href="dashboard.html">' + icon('layout-dashboard') + '<span>首页</span></a>';
    if (!parts.length) {
      html += '<span class="crumb-sep">' + icon('chevron-right') + '</span><span class="crumb-current" aria-current="page">' + esc(document.body.dataset.title || '工作台') + '</span>';
    } else {
      parts.forEach(function (part, i) {
        html += '<span class="crumb-sep">' + icon('chevron-right') + '</span>';
        const isLast = i === parts.length - 1;
        if (!isLast && CRUMB_LINKS[part]) html += '<a class="crumb-link" href="' + CRUMB_LINKS[part] + '">' + esc(part) + '</a>';
        else if (isLast) html += '<span class="crumb-current" aria-current="page">' + esc(part) + '</span>';
        else html += '<span class="crumb-plain">' + esc(part) + '</span>';
      });
    }
    return html + '</nav>';
  }

  function topbarHTML(page) {
    const views = ['admin', 'operator', 'ro'].map(function (key) {
      return '<button type="button" class="view-btn" data-view-set="' + key + '" aria-pressed="false" title="切换到' + VIEWS[key].label + '视角">' + VIEWS[key].label + '</button>';
    }).join('');
    return '<div class="topbar-left">' + crumbHTML(page) + '</div>' +
      '<div class="top-actions">' +
        '<button type="button" class="global-search" data-palette-open aria-label="搜索页面与功能"><span class="global-search-text">' + icon('search') + '<span>搜索页面与功能</span></span><span class="kbd">⌘ K</span></button>' +
        '<div class="view-switch" role="group" aria-label="原型视角切换" title="原型演示：切换角色查看 RBAC 菜单与按钮的显隐效果">' +
          '<span class="view-switch-label">' + icon('eye') + '<span>视角</span></span>' + views +
        '</div>' +
        '<div class="popover-wrap">' +
          '<button type="button" class="icon-btn" data-popover-toggle="notify-panel" aria-label="通知" aria-haspopup="true">' + icon('bell') + '<i class="notify-dot"></i></button>' +
          '<div class="popover popover--notify" id="notify-panel" hidden>' +
            '<div class="popover-head"><span>通知</span><span class="popover-count">3</span></div>' +
            '<a class="notice-item" href="system-alerts.html"><span class="notice-icon notice-icon--warn">' + icon('alert-triangle') + '</span><span class="notice-body"><strong>模型调用失败率异常</strong><em>失败率 6.8%，持续 5 分钟 · 09:36</em></span></a>' +
            '<a class="notice-item" href="system-alerts.html"><span class="notice-icon notice-icon--warn">' + icon('clock') + '</span><span class="notice-body"><strong>智能客服助手响应超时</strong><em>P95 延迟 9.2s · 09:31</em></span></a>' +
            '<a class="notice-item" href="system-alerts.html"><span class="notice-icon notice-icon--info">' + icon('database') + '</span><span class="notice-body"><strong>技术知识库索引延迟</strong><em>36 篇文档待处理 · 08:58</em></span></a>' +
            '<a class="popover-foot-link" href="system-alerts.html">查看全部告警规则</a>' +
          '</div>' +
        '</div>' +
        '<div class="popover-wrap">' +
          '<button type="button" class="user-chip" data-popover-toggle="user-panel" aria-haspopup="true">' +
            '<span class="avatar avatar--sm avatar--a" data-user-avatar>管</span>' +
            '<span class="user-chip-text"><strong data-user-name>管理员</strong><em data-user-role>超级管理员</em></span>' +
            icon('chevron-down', 'user-chip-caret') +
          '</button>' +
          '<div class="popover popover--user" id="user-panel" hidden>' +
            '<div class="popover-user"><span class="avatar avatar--lg avatar--a" data-user-avatar>管</span><div><strong data-user-name>管理员</strong><span data-user-email>admin@chenguang.ai</span></div></div>' +
            '<div class="popover-meta"><span>当前视角权限</span><b data-user-perm-count>通配 * · 全部权限</b></div>' +
            '<div class="popover-menu">' +
              '<a href="profile.html">' + icon('user') + '<span>个人中心</span></a>' +
              '<a href="system-settings.html">' + icon('settings') + '<span>系统配置</span></a>' +
              '<a href="403.html">' + icon('lock') + '<span>403 无权限页演示</span></a>' +
              '<a href="login.html">' + icon('log-out') + '<span>退出登录</span></a>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  function renderShell(page) {
    const body = document.body;
    const shell = document.getElementById('app-shell');
    if (!shell) return;
    shell.innerHTML =
      '<aside class="sidebar" id="sidebar">' + sidebarHTML(page) + '</aside>' +
      '<div class="app-frame">' +
        '<header class="topbar" id="topbar">' + topbarHTML(page) + '</header>' +
        '<div class="app-main">' +
          '<main class="page" id="page"></main>' +
        '</div>' +
      '</div>';
    const pageContent = body.querySelector('[data-page-content]');
    const main = document.getElementById('page');
    if (pageContent && main) {
      main.innerHTML = pageContent.innerHTML;
      pageContent.remove();
    }
    body.dataset.view = body.dataset.defaultView || 'admin';
  }

  /* ---------- 权限视角 ---------- */
  function saveView(view) {
    try { sessionStorage.setItem('cg_view', view); } catch (e) { /* file:// 下不可用时忽略 */ }
  }
  function storedView() {
    try {
      const v = sessionStorage.getItem('cg_view');
      return v && VIEWS[v] ? v : '';
    } catch (e) { return ''; }
  }

  function applyView(view, silent) {
    if (!VIEWS[view]) view = 'admin';
    if (!silent) saveView(view);
    const body = document.body;
    body.dataset.view = view;
    const v = VIEWS[view];

    document.querySelectorAll('[data-view-set]').forEach(function (btn) {
      const on = btn.dataset.viewSet === view;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    document.querySelectorAll('[data-permission]').forEach(function (el) {
      el.hidden = !matches(view, el.dataset.permission);
    });
    document.querySelectorAll('[data-any-permission]').forEach(function (el) {
      const codes = el.dataset.anyPermission.split(/\s+/).filter(Boolean);
      el.hidden = !codes.some(function (code) { return matches(view, code); });
    });
    document.querySelectorAll('[data-only-view]').forEach(function (el) {
      el.hidden = el.dataset.onlyView.split(/\s+/).indexOf(view) === -1;
    });

    // 模型管理菜单动态去向：仅有 provider:list 时进入供应商页
    const modelNav = document.querySelector('[data-nav-models]');
    if (modelNav) modelNav.setAttribute('href', matches(view, 'model:list') ? 'models.html' : 'providers.html');

    // 系统管理分组：至少一个子项可见时显示
    document.querySelectorAll('.nav-group[data-nav-group="system"]').forEach(function (group) {
      const anyVisible = Array.prototype.some.call(group.querySelectorAll('.nav-item'), function (el) { return !el.hidden; });
      group.hidden = !anyVisible;
    });

    document.querySelectorAll('[data-user-avatar]').forEach(function (el) {
      el.textContent = v.initial;
      el.className = el.className.replace(/avatar--[a-e]/, 'avatar--' + ({ admin: 'a', operator: 'b', ro: 'c' }[view] || 'a'));
    });
    document.querySelectorAll('[data-user-name]').forEach(function (el) { el.textContent = v.username === 'admin' ? '管理员' : (v.username === 'operator' ? '运营人员' : '只读访客'); });
    document.querySelectorAll('[data-user-email]').forEach(function (el) { el.textContent = v.email; });
    document.querySelectorAll('[data-user-role]').forEach(function (el) { el.textContent = v.roleLabel; });
    document.querySelectorAll('[data-user-perm-count]').forEach(function (el) {
      el.textContent = view === 'admin' ? '通配 * · 全部权限（46 项）' : (view === 'operator' ? '19 项 · 不可删除与系统管理' : '6 项 · 仅业务模块只读');
    });

    // 页面级权限守卫：无权限时展示 403，不渲染业务内容
    const pagePerm = body.dataset.pagePermission || '';
    const pageEl = document.getElementById('page');
    const appMain = document.querySelector('.app-main');
    if (pagePerm && appMain) {
      const allowed = matches(view, pagePerm);
      if (pageEl) pageEl.hidden = !allowed;
      let fb = document.getElementById('inline-forbidden');
      if (!allowed) {
        if (!fb) {
          fb = document.createElement('section');
          fb.id = 'inline-forbidden';
          fb.className = 'page page--forbidden';
          appMain.appendChild(fb);
        }
        fb.innerHTML = forbiddenHTML({ code: pagePerm, inline: true, view: view });
        fb.hidden = false;
      } else if (fb) {
        fb.hidden = true;
      }
    }
    if (!silent) {
      if (view === 'admin') toast('已切换为管理员视角，全部菜单与操作均可见', 'info');
      else if (view === 'operator') toast('已切换为运营人员视角，无权限菜单与操作已按 RBAC 隐藏', 'info');
      else toast('已切换为只读访客视角，仅保留业务模块浏览权限', 'info');
    }
  }

  function forbiddenHTML(opts) {
    opts = opts || {};
    const view = VIEWS[opts.view || getView()] || VIEWS.admin;
    return '<div class="forbidden-wrap">' +
      '<div class="forbidden-art" aria-hidden="true">' +
        '<svg viewBox="0 0 420 220" fill="none">' +
          '<path class="fa-arc" d="M40 190a170 170 0 0 1 340 0" stroke-width="1.5"/>' +
          '<path class="fa-arc fa-arc--soft" d="M85 190a125 125 0 0 1 250 0" stroke-width="1.5"/>' +
          '<path class="fa-arc fa-arc--soft" d="M130 190a80 80 0 0 1 160 0" stroke-width="1.5"/>' +
          '<path class="fa-horizon" d="M18 190h384" stroke-width="1.5"/>' +
          '<path class="fa-tick" d="M40 190v-8M130 190v-8M210 190v-12M290 190v-8M380 190v-8" stroke-width="1.5"/>' +
          '<circle class="fa-sun" cx="210" cy="132" r="18"/>' +
          '<text x="210" y="82" text-anchor="middle" class="fa-code">403</text>' +
        '</svg>' +
      '</div>' +
      '<div class="forbidden-copy">' +
        '<span class="forbidden-kicker">' + icon('lock') + '<span>访问受限 · Access Restricted</span></span>' +
        '<h1>该页面暂未向你开放</h1>' +
        '<p>当前视角为「' + esc(view.roleLabel) + '」，缺少访问该页面所需的权限。权限判定在后端执行，前端的隐藏与阻断只是体验优化。</p>' +
        '<div class="forbidden-checks">' +
          '<span class="forbidden-check"><em>所需权限</em><code>' + esc(opts.code || 'user:list') + '</code></span>' +
          '<span class="forbidden-check"><em>当前角色</em><b>' + esc(view.roleLabel) + '</b></span>' +
          '<span class="forbidden-check"><em>处理方式</em><b>联系管理员分配权限</b></span>' +
        '</div>' +
        '<div class="forbidden-actions">' +
          '<a class="btn btn--primary" href="dashboard.html">' + icon('layout-dashboard') + '<span>返回工作台</span></a>' +
          (opts.inline ? '<button type="button" class="btn btn--outline" data-view-set="admin">' + icon('eye') + '<span>切换为管理员视角</span></button>' : '<a class="btn btn--outline" href="login.html">' + icon('rotate') + '<span>切换账号</span></a>') +
          '<a class="btn btn--ghost" href="403.html">' + icon('external-link') + '<span>查看 403 页面</span></a>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  /* ---------- Toast ---------- */
  let toastRoot;
  function toast(message, tone) {
    if (!toastRoot) {
      toastRoot = document.createElement('div');
      toastRoot.className = 'toast-stack';
      toastRoot.id = 'toast-root';
      toastRoot.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastRoot);
    }
    const el = document.createElement('div');
    const t = tone || 'success';
    el.className = 'toast toast--' + t;
    const ic = t === 'success' ? 'check-circle' : (t === 'error' ? 'alert-triangle' : (t === 'warn' ? 'alert-triangle' : 'info'));
    el.innerHTML = icon(ic) + '<span>' + esc(message) + '</span>';
    toastRoot.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('is-in'); });
    setTimeout(function () {
      el.classList.remove('is-in');
      setTimeout(function () { el.remove(); }, 220);
    }, 3200);
  }

  /* ---------- 弹窗 ---------- */
  let modalRoot;
  function ensureModalRoot() {
    if (!modalRoot) {
      modalRoot = document.createElement('div');
      modalRoot.id = 'modal-root';
      document.body.appendChild(modalRoot);
    }
    return modalRoot;
  }
  function closeModal() {
    if (!modalRoot) return;
    modalRoot.innerHTML = '';
    document.body.classList.remove('modal-open');
  }
  function openModal(opts) {
    opts = opts || {};
    const root = ensureModalRoot();
    root.innerHTML = '<div class="modal-backdrop" data-modal-backdrop>' +
      '<div class="modal modal--' + (opts.size || 'md') + '" role="dialog" aria-modal="true" aria-labelledby="modal-title">' +
        '<div class="modal-head"><div><h2 id="modal-title">' + esc(opts.title || '') + '</h2>' + (opts.subtitle ? '<p>' + esc(opts.subtitle) + '</p>' : '') + '</div>' +
          '<button type="button" class="icon-btn" data-modal-close aria-label="关闭弹窗">' + icon('x') + '</button></div>' +
        '<div class="modal-body">' + (opts.body || '') + '</div>' +
        (opts.footer ? '<div class="modal-foot">' + opts.footer + '</div>' : '') +
      '</div></div>';
    document.body.classList.add('modal-open');
    const modal = root.querySelector('.modal');
    const focusable = modal.querySelector('input:not([type=hidden]),textarea,select,button.btn--primary');
    if (focusable) setTimeout(function () { focusable.focus(); }, 20);
    return { el: modal, close: closeModal };
  }
  function confirm(opts) {
    opts = opts || {};
    const iconTone = opts.tone === 'primary' ? 'info' : 'warn';
    openModal({
      title: opts.title || '确认操作',
      size: 'sm',
      body: '<div class="confirm-body"><span class="confirm-icon confirm-icon--' + iconTone + '">' + icon(opts.icon || 'trash') + '</span>' +
        '<div><p>' + esc(opts.message || '') + '</p>' + (opts.detail ? '<span class="confirm-detail">' + esc(opts.detail) + '</span>' : '') + '</div></div>',
      footer: '<button type="button" class="btn btn--outline" data-modal-close>取消</button>' +
        '<button type="button" class="btn ' + (opts.confirmClass || 'btn--confirm') + '" data-confirm-ok>' + esc(opts.confirmText || '确认') + '</button>',
      onReady: null
    });
    modalRoot.querySelector('[data-confirm-ok]').addEventListener('click', function () {
      closeModal();
      if (typeof opts.onConfirm === 'function') opts.onConfirm();
    });
  }

  /* ---------- 表格 / 分页 ---------- */
  function table(container, config) {
    if (!container) return;
    const cols = config.columns || [];
    const rows = config.rows || [];
    let html = '<div class="table-wrap"><table class="data-table' + (config.compact ? ' data-table--compact' : '') + '"><thead><tr>';
    cols.forEach(function (c) { html += '<th' + (c.className ? ' class="' + c.className + '"' : '') + '>' + esc(c.label) + '</th>'; });
    html += '</tr></thead><tbody>';
    if (!rows.length) {
      html += '<tr class="empty-row"><td colspan="' + cols.length + '"><div class="empty"><span class="empty-icon">' + icon(config.emptyIcon || 'inbox') + '</span><strong>' + esc(config.emptyTitle || '暂无匹配数据') + '</strong><span>' + esc(config.emptyDesc || '调整筛选条件后重试') + '</span></div></td></tr>';
    } else {
      rows.forEach(function (row, ri) {
        html += '<tr' + (row.href ? ' data-href="' + esc(row.href) + '" class="is-clickable"' : '') + (row.attrs ? ' ' + row.attrs : '') + '>';
        cols.forEach(function (c) {
          const content = c.render ? c.render(row, ri) : esc(row[c.key]);
          html += '<td' + (c.className ? ' class="' + c.className + '"' : '') + '>' + content + '</td>';
        });
        html += '</tr>';
      });
    }
    html += '</tbody></table></div>';
    container.innerHTML = html;
    if (!container.dataset.rowBound) {
      container.dataset.rowBound = '1';
      container.addEventListener('click', function (e) {
        if (e.target.closest('a,button,input,select,textarea,label')) return;
        const tr = e.target.closest('tr[data-href]');
        if (tr && tr.dataset.href) window.location.href = tr.dataset.href;
      });
    }
  }

  function pagination(container, config) {
    if (!container) return;
    const total = config.total || 0;
    const page = config.page || 1;
    const pageSize = config.pageSize || 8;
    const pages = Math.max(1, Math.ceil(total / pageSize));
    let btns = '';
    for (let i = 1; i <= pages; i++) {
      btns += '<button type="button" class="page-btn' + (i === page ? ' is-active' : '') + '" data-page="' + i + '" aria-current="' + (i === page ? 'page' : 'false') + '">' + i + '</button>';
    }
    container.innerHTML = '<div class="pagination">' +
      '<span class="page-info">共 <b>' + total + '</b> 条 · 每页 ' + pageSize + ' 条</span>' +
      '<div class="page-controls">' +
        '<button type="button" class="page-btn page-btn--nav" data-page="' + (page - 1) + '"' + (page <= 1 ? ' disabled' : '') + ' aria-label="上一页">' + icon('chevron-left') + '</button>' +
        btns +
        '<button type="button" class="page-btn page-btn--nav" data-page="' + (page + 1) + '"' + (page >= pages ? ' disabled' : '') + ' aria-label="下一页">' + icon('chevron-right') + '</button>' +
      '</div></div>';
    container.querySelectorAll('.page-btn[data-page]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const p = Number(btn.dataset.page);
        if (btn.disabled || p < 1 || p > pages || p === page) return;
        if (typeof config.onChange === 'function') config.onChange(p);
      });
    });
  }

  function debounce(fn, wait) {
    let timer;
    return function () {
      const args = arguments;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(null, args); }, wait || 200);
    };
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('已复制到剪贴板', 'success'); }).catch(function () { toast('复制失败，请手动选择文本', 'warn'); });
    } else {
      toast('已模拟复制：' + text, 'success');
    }
  }

  function param(name, fallback) {
    const q = new URLSearchParams(window.location.search);
    return q.get(name) || fallback;
  }

  /* ---------- 命令面板 ---------- */
  function openPalette() {
    const items = PALETTE_PAGES.map(function (p) {
      const allowed = !p.perm || can(p.perm);
      return '<a class="palette-item" href="' + (allowed ? p.href : '403.html') + '" data-palette-item data-label="' + esc((p.label + ' ' + p.group).toLowerCase()) + '">' +
        '<span class="palette-icon">' + icon(allowed ? p.icon : 'lock') + '</span>' +
        '<span class="palette-label"><strong>' + esc(p.label) + '</strong><em>' + esc(p.group) + (allowed ? '' : ' · 当前视角无权限') + '</em></span>' +
        (allowed ? icon('arrow-up-right', 'palette-arrow') : '<span class="badge badge--neutral">403</span>') + '</a>';
    }).join('');
    const m = openModal({
      title: '快速跳转',
      subtitle: '搜索页面名称或模块，回车跳转 · 无权限页面会进入 403',
      size: 'md',
      body: '<div class="palette-search">' + icon('search') + '<input type="text" class="input" placeholder="搜索页面，例如：Agent、权限、告警…" data-palette-input aria-label="搜索页面"></div>' +
        '<div class="palette-list" data-palette-list>' + items + '</div>'
    });
    const input = m.el.querySelector('[data-palette-input]');
    const list = m.el.querySelector('[data-palette-list]');
    input.addEventListener('input', function () {
      const q = input.value.trim().toLowerCase();
      list.querySelectorAll('[data-palette-item]').forEach(function (a) {
        a.hidden = q && a.dataset.label.indexOf(q) === -1;
      });
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        const visible = Array.prototype.find.call(list.querySelectorAll('[data-palette-item]'), function (a) { return !a.hidden; });
        if (visible) window.location.href = visible.getAttribute('href');
      }
    });
  }

  /* ---------- 全局事件 ---------- */
  function bindGlobal() {
    document.addEventListener('click', function (e) {
      const viewBtn = e.target.closest('[data-view-set]');
      if (viewBtn) {
        applyView(viewBtn.dataset.viewSet);
        return;
      }
      const modalClose = e.target.closest('[data-modal-close]');
      if (modalClose) { closeModal(); return; }
      if (e.target.matches && e.target.matches('[data-modal-backdrop]')) { closeModal(); return; }

      const popToggle = e.target.closest('[data-popover-toggle]');
      if (popToggle) {
        const id = popToggle.dataset.popoverToggle;
        const panel = document.getElementById(id);
        const wasOpen = panel && !panel.hidden;
        document.querySelectorAll('.popover').forEach(function (p) { p.hidden = true; });
        if (panel && !wasOpen) panel.hidden = false;
        return;
      }
      if (!e.target.closest('.popover')) {
        document.querySelectorAll('.popover').forEach(function (p) { p.hidden = true; });
      }

      const groupToggle = e.target.closest('[data-group-toggle]');
      if (groupToggle) {
        const group = groupToggle.closest('.nav-group');
        const collapsed = group.classList.toggle('is-collapsed');
        groupToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        return;
      }

      const paletteBtn = e.target.closest('[data-palette-open]');
      if (paletteBtn) { openPalette(); return; }

      const copyBtn = e.target.closest('[data-copy]');
      if (copyBtn) { copyText(copyBtn.dataset.copy); return; }

      const toastBtn = e.target.closest('[data-toast]');
      if (toastBtn) { toast(toastBtn.dataset.toast, toastBtn.dataset.toastTone || 'success'); return; }
    });

    document.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openPalette();
      }
      if (e.key === 'Escape') {
        closeModal();
        document.querySelectorAll('.popover').forEach(function (p) { p.hidden = true; });
      }
    });
  }

  function hydrateIcons(root) {
    Array.prototype.forEach.call((root || document).querySelectorAll('[data-icon]'), function (el) {
      const tmp = document.createElement('span');
      tmp.innerHTML = icon(el.dataset.icon, el.dataset.iconClass || '');
      if (tmp.firstChild) el.replaceWith(tmp.firstChild);
    });
  }

  window.UI = {
    esc: esc, icon: icon, hydrateIcons: hydrateIcons, num: num, badge: badge, status: status, TONE: TONE, avatar: avatar,
    toneFor: toneFor, matches: matches, can: can, getView: getView, getViewMeta: function () { return VIEWS[getView()]; },
    toast: toast, openModal: openModal, closeModal: closeModal, confirm: confirm,
    table: table, pagination: pagination, debounce: debounce, copyText: copyText, param: param,
    applyView: applyView, refreshPermissions: function () { applyView(getView(), true); }, forbiddenHTML: forbiddenHTML,
    statusTone: function (key) { return TONE[key] || 'neutral'; }
  };
  window.PageInits = window.PageInits || {};

  document.addEventListener('DOMContentLoaded', function () {
    const body = document.body;
    if (body.dataset.layout === 'none' || body.classList.contains('login-page')) {
      try { sessionStorage.removeItem('cg_view'); } catch (e) { /* 忽略 */ }
      hydrateIcons(document);
      const init = window.PageInits[body.dataset.page];
      if (init) init();
      if (window.Charts) window.Charts.auto(document);
      return;
    }
    if (!document.getElementById('app-shell')) {
      // 原型索引等纯静态页面
      hydrateIcons(document);
      return;
    }
    const page = body.dataset.page || 'dashboard';
    renderShell(page);
    hydrateIcons(document);
    bindGlobal();
    const fallbackView = body.dataset.defaultView || 'admin';
    const initialView = page === '403' ? fallbackView : (storedView() || fallbackView);
    applyView(initialView, true);
    const init = window.PageInits[page];
    if (init) init();
    if (window.Charts) window.Charts.auto(document);
  });
})();
