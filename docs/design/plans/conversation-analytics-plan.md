# 对话日志、数据统计与系统扩展页实施计划（Conversation & Analytics Plan）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 本仓库本轮**只产出设计文档，不编写代码**。

**Goal:** 明确本轮 RBAC 授权增强中**无真实后端接口**的页面（对话日志、数据统计、系统管理扩展页）以及后续【智能助手】的边界与处理方式：保持前端 Mock 展示与“仅需登录”可见性，不为其设计权限码、不新增后端接口/数据库表；记录后续接入真实后端时的扩展约定。

**Architecture:** 这些页面前端已有页面与 Mock 数据（`app/src/pages/conversation`、`app/src/pages/analytics`、`app/src/pages/system/{ApiKeys,Audit,Alerts,Settings}.tsx`），通过 `services/*` 的 Mock 实现提供数据，无 `/api/v1` 后端路由、无数据库表。本轮前端权限层将它们标记为“仅需登录”：所有已登录用户可见菜单、可进入路由，不受权限码限制；后端不存在对应接口，因此无需接口权限声明。智能助手仅保留 PRD 第十一章规划，不实现任何页面/接口/表。

**Tech Stack:** React 19 + TypeScript + Vite（现有页面与 Mock 服务）；后端无新增（FastAPI 不注册相关路由）；无数据库变更。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（V2.0，2026-12-17）第 2.2 非目标 6、6.4、6.7.2 注、6.7.3、10 遗留风险、第十一章

**Related Plans:** `frontend-permission-plan.md`、`ui-design-plan.md`、`database-design-plan.md`、`testing-plan.md`、`architecture-plan.md`。

## Global Constraints

- 本轮**不实现**对话日志、数据统计、API 密钥、审计日志、告警规则、系统配置的后端接口、数据库表与权限码（PRD 2.2.6、10 遗留风险表）。
- 上述页面的侧栏菜单与路由对所有已登录用户可见（仅需登录），不按权限隐藏或 403（PRD 6.7.2 注、6.7.3）。
- 保持现有 Mock 数据与页面展示不变；不新增/修改 `app/src/services/mock/*` 数据结构，除为权限上下文兼容而确保 Mock 模式下 `AuthProvider` 可用（由 `frontend-permission-plan.md` 负责）。
- 智能助手：仅在文档中保留后续规划，不新增菜单入口、页面、接口、权限码、数据表（PRD 第十一章）。
- 若未来为这些页面实现后端，需另行需求对齐并补充权限码；本轮不得提前在 `init_data.py` 添加 `conversation:*`、`analytics:*`、`assistant:*` 等权限码。
- 前端 TypeScript 严格模式与 ESLint 约束不变；页面无权限改造不改变其业务逻辑。

## Review Focus

1. 权限层包裹后这些页面仍对所有登录用户可达：无 `agent:list` 等业务权限的用户也不应因“仅需登录”页面被 `RequirePermission` 误拦（用例 CA-01）。
2. 侧栏“对话日志”“数据统计”与系统管理下的 API 密钥/审计日志/告警规则/系统配置始终保持可见（只要已登录），而系统管理分组在仅这些子项可见时仍应显示（PRD 6.7.3：分组至少有一个子菜单可见时显示）（用例 CA-02）。
3. Mock 模式下这些页面数据正常渲染；关闭 Mock（`VITE_USE_MOCK=false`）时现有行为（可能显示 Mock 数据或空态）不被本轮权限改造破坏（用例 CA-03）。
4. 不出现“智能助手”菜单/路由/原型入口；`docs/ui/` 静态原型保持现状仅加权限视角标注，不新增智能助手页面（用例 CA-04）。

---

## 一、现状与范围

### 1.1 现状清单

| 模块/页面 | 前端路由 | 前端文件 | Mock 服务 | 后端接口 | 数据库表 | 本轮权限 |
|---|---|---|---|---|---|---|
| 对话日志列表 | `/conversations` | `pages/conversation/List.tsx` | `services/mock/conversation.ts` + `data/conversations.ts` | 无 | 无 | 仅需登录 |
| 对话详情 | `/conversations/:id` | `pages/conversation/Detail.tsx` | 同上 | 无 | 无 | 仅需登录 |
| 数据统计（用量） | `/analytics` | `pages/analytics/Usage.tsx` | `services/mock/analytics.ts` + `data/analytics.ts` | 无 | 无 | 仅需登录 |
| 数据统计（费用） | `/analytics/costs` | `pages/analytics/Costs.tsx` | 同上 | 无 | 无 | 仅需登录 |
| 数据统计（评估） | `/analytics/evaluation` | `pages/analytics/Evaluation.tsx` | 同上 | 无 | 无 | 仅需登录 |
| API 密钥 | `/system/api-keys` | `pages/system/ApiKeys.tsx` | `services/mock/system.ts` + `data/system.ts` | 无 | 无 | 仅需登录 |
| 审计日志 | `/system/audit` | `pages/system/Audit.tsx` | 同上（含“新建智能助手”Mock 字样，仅为演示数据） | 无 | 无 | 仅需登录 |
| 告警规则 | `/system/alerts` | `pages/system/Alerts.tsx` | 同上 | 无 | 无 | 仅需登录 |
| 系统配置 | `/system/settings` | `pages/system/Settings.tsx` | 同上 | 无 | 无 | 仅需登录 |
| 智能助手 | 无 | 无 | 无 | 无 | 无 | 不实现（后续规划） |

### 1.2 本轮范围

- 前端：确认这些页面不被 `RequirePermission` 包裹（仅 `AuthGuard` 登录保护）；侧栏菜单不过滤这些项；系统管理分组显示逻辑包含这些“仅需登录”子项。
- 原型：`docs/ui/v7_conversations.html`、`v8_analytics.html`、`v9_system.html` 仅补充菜单权限标注，不改造页面内容（见 `ui-design-plan.md` Task 3）。
- 文档：记录后续接真实后端时的扩展约定与智能助手规划。

### 1.3 不在本轮范围

任何这些模块的真实后端 API、数据库表、权限码、导出/筛选等新功能；智能助手任何实现。

---

## 二、设计

### 2.1 权限与路由处理

| 项 | 规则 |
|---|---|
| 路由守卫 | 仅 `AuthGuard`（登录）；不包裹 `RequirePermission` |
| 菜单显示 | 侧栏“对话日志”“数据统计”与系统管理下“API密钥/审计日志/告警规则/系统配置”始终对已登录用户显示 |
| 系统管理分组 | 分组显示条件是“任一子菜单可见”；由于四个扩展页仅需登录，已登录用户始终能看到系统管理分组及其四个扩展子菜单，但用户管理/角色管理/权限管理按 `user:list`/`role:list`/`permission:list` 分别隐藏 |
| 接口 | 无后端接口，无需权限依赖与路由覆盖清单条目（路由覆盖测试仅针对 `/api/v1` 已注册路由） |
| 按钮 | 本轮不为这些页面按钮设计权限码；保持现状（Mock 数据演示；后续接后端时再设计） |

> 兼容说明：PRD 6.7.2 表格下注明“未列出的路由（`/conversations*`、`/analytics*`、`/system/api-keys`、`/system/audit`、`/system/alerts`、`/system/settings`）本轮保持‘仅需登录’”。系统管理分组因这四个扩展子项始终可见，所以对 `operator` 而言系统管理分组仍会显示（仅含 API密钥/审计/告警/系统配置），**不显示**用户管理/角色管理/权限管理。这与 PRD 9.2“菜单不显示‘系统管理’分组（或至少不显示用户/角色/权限管理）”一致，前端验收以“不显示用户/角色/权限管理”为准（见 `testing-plan.md` FE-03）。

### 2.2 页面与原型

| 原型文件 | 页面 | 本轮原型改动 |
|---|---|---|
| `docs/ui/v7_conversations.html` | 对话日志 | 仅补充侧栏菜单项权限标注（`data-permission` 仅需登录项不加限制） |
| `docs/ui/v8_analytics.html` | 数据统计 | 同上 |
| `docs/ui/v9_system.html` | 系统概览/告警/审计 | 同上；系统管理分组子项按权限展示的演示口径与 `v9a~v9c` 一致 |

- 不新增对话/统计/系统扩展页专用原型。
- 视觉令牌与通用组件规范见 `ui-design-plan.md`。

### 2.3 数据模型

无数据库表（`database-design-plan.md` 1.2 模块—表映射已标注“无”）。前端 Mock 数据类型位于 `app/src/services/types/{conversation,analytics,system}.ts`，仅用于界面展示，不落库、不对应后端 Schema。

### 2.4 后续接入真实后端时的扩展约定（非本轮实现）

1. 新增后端模块时遵循 `modules/<name>/{model,schema,repository,service,api}.py` 五件套与 `BaseModel` 审计字段约定。
2. 在 `docs/prd/PROJECT_SPEC_V2.md` 与 `docs/design/plans/database-design-plan.md` 中补充表结构概念/物理模型后再编码。
3. 权限码新增采用 `模块:动作`（如未来 `conversation:list`、`analytics:list`、`audit:list`、`alert:update`、`apikey:create` 等，具体待需求确认），同步更新 `init_data.py`、路由矩阵、路由覆盖测试与前端路由/按钮映射。
4. 对话历史如需关联用户/Agent/模型，需设计外键或逻辑引用并在数据库设计计划中更新 ER 图。
5. 数据统计如复用调用记录，需先落地调用日志存储与聚合口径。

### 2.5 智能助手后续规划（本轮不实现）

- 定位：平台内面向最终用户的对话式入口，与“Agent 管理”（面向管理者的配置与运维）区分。
- 当前状态：无页面、接口、数据模型；前端审计 Mock 中的“新建智能助手”字样不构成需求。
- 候选方向（待后续需求对齐，不作为承诺）：基于平台已配置的模型/Prompt/知识库/工具提供对话；复用“对话日志”概念展示历史与链路；多会话、流式输出、文件上传、助手配置管理、与 RBAC 权限联动（如 `assistant:*` 权限码）等待确认。
- 后续需明确：目标用户、入口位置、与 Agent 的关系、权限要求、数据存储与流式协议。
- 本轮唯一要求：文档保留规划，不实现代码、不设计接口细节、不在原型/菜单中增加入口。

---

## 三、任务分解

### Task 1: 前端权限层边界确认

**Files:**
- Modify: `app/src/App.tsx`（仅确认不包裹这些路由，与 `frontend-permission-plan.md` Task 2 同步）
- Modify: `app/src/layouts/DashboardLayout.tsx`（确认菜单过滤规则，与 `frontend-permission-plan.md` Task 2 同步）
- Reference: `app/src/pages/conversation/*`、`pages/analytics/*`、`pages/system/{ApiKeys,Audit,Alerts,Settings}.tsx`

**Interfaces:**
- Consumes: `AuthGuard`、`RequirePermission`、`usePermission()`。
- Produces: 仅需登录页面不被权限拦截；菜单按 2.1 显示。

- [ ] **Step 1: 路由检查**
  确认 `/conversations`、`/conversations/:id`、`/analytics`、`/analytics/costs`、`/analytics/evaluation`、`/system/api-keys`、`/system/audit`、`/system/alerts`、`/system/settings` 不包裹 `RequirePermission`，仅受 `AuthGuard` 保护。
- [ ] **Step 2: 菜单检查**
  确认“对话日志”“数据统计”菜单对所有已登录用户显示；系统管理分组包含四个扩展子项且始终可见时显示分组；用户/角色/权限子项按对应权限隐藏。
- [ ] **Step 3: Mock 模式与严格模式验证**
  `cd app && npm run lint`、`npm run build` 通过；Mock 模式下这些页面正常打开；真实模式下已登录用户可打开页面。

### Task 2: 原型标注与文档一致性

**Files:**
- Modify: `docs/ui/v7_conversations.html`、`v8_analytics.html`、`v9_system.html`（仅权限视角标注，见 `ui-design-plan.md` Task 3）
- Reference: `docs/prd/PROJECT_SPEC_V2.md` 第十一章、`ui-design-plan.md`

**Interfaces:**
- Consumes: `ui-design-plan.md` 的 `data-permission` 标注约定与视角切换控件。
- Produces: 原型中仅需登录菜单不过滤、“系统管理”分组按子项显示；无智能助手入口。

- [ ] **Step 1: 补充菜单标注**
  在三个原型侧栏按统一约定标注权限；切换为 `operator` 视角时，对话日志/数据统计/系统管理四个扩展子项可见，用户/角色/权限管理隐藏。
- [ ] **Step 2: 检查无智能助手入口**
  搜索原型与页面确认无新增智能助手菜单、路由或页面；审计原型中可能出现的 Mock 文案保持现状并在文档说明不构成需求。
- [ ] **Step 3: 文档一致性**
  本计划、`frontend-permission-plan.md`、`ui-design-plan.md`、`database-design-plan.md` 对“无后端模块”的描述一致。

### Task 3: 测试与验收补充

**Files:**
- Reference: `testing-plan.md` FE 用例、各模块计划

**Interfaces:**
- Consumes: Task 1、Task 2 结果。
- Produces: 对应用例 CA-01~CA-04 验收记录，并补充到前端手工验收结果。

| 用例 ID | 场景 | 预期 |
|---|---|---|
| CA-01 | 仅拥有 `user:list`（无业务权限）的用户登录后访问 `/conversations`、`/analytics` | 正常打开，不显示 403 |
| CA-02 | `operator` 登录查看侧栏 | 显示对话日志、数据统计、系统管理（仅 API密钥/审计日志/告警规则/系统配置）；不显示用户/角色/权限管理 |
| CA-03 | Mock 模式（`VITE_USE_MOCK=true`）打开对话日志/数据统计/系统扩展页 | Mock 数据正常渲染，无控制台错误 |
| CA-04 | 检查菜单、路由表、原型文件 | 不存在智能助手入口与新后端接口；`init_data.py` 无 `conversation:*`/`analytics:*`/`assistant:*` 权限码 |

- [ ] **Step 1: 执行 CA-01~CA-04** 记录结果并反馈到 `testing-plan.md` 验收记录。

---

## 四、验收标准

- [ ] 对话日志、数据统计、系统扩展页对全部已登录用户可见可访问，不受权限码限制。
- [ ] 系统管理分组对 `operator` 仅显示四个扩展子项；用户/角色/权限子项隐藏在 `operator` 下。
- [ ] 未新增这些模块的后端接口、数据库表、权限码；Mock 数据与页面展示保持现状。
- [ ] 原型仅补充权限标注，无智能助手入口；PRD 第十一章规划在文档中保留。
- [ ] `npm run lint`、`npm run build` 通过；CA-01~CA-04 通过。

---

## 五、风险与依赖

| 风险/依赖 | 说明 | 应对 |
|---|---|---|
| 与 PRD 9.2 文案差异 | PRD 9.2 写“菜单不显示‘系统管理’分组（或至少不显示用户/角色/权限管理）”；由于系统扩展页仅需登录，分组仍显示但仅含扩展项 | 以后半句为准；在 `frontend-permission-plan.md` 与手工验收 FE-03 中明确口径 |
| 后续接真实后端 | 无权限码/接口，若有人提前加接口将默认受全局守卫保护但缺少权限声明导致路由覆盖测试失败 | 路由覆盖测试强制新增路由声明权限；新模块需另立需求并更新本计划与数据库设计 |
| 审计 Mock 中含“智能助手”字样 | 可能被误解为需求 | 文档明确其仅为 Mock 数据，不实现 |
