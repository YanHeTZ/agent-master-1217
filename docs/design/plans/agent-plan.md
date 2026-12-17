# Agent 模块实施计划（Agent Plan）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 本仓库本轮**只产出设计文档，不编写代码**。

**Goal:** 为 `/api/v1/agents` 全部接口按 PRD 权限矩阵挂载授权，使 Agent 的 CRUD、启停（control）、发布与回滚（publish）、版本查看受 `agent:*` 权限码控制；前端 Agent 页面按权限隐藏新建、编辑、删除、启停、发布/回滚操作，并保证 `operator` 可管理生命周期但不能删除 Agent。

**Architecture:** `agent` 模块保持 `model/schema/repository/service/api` 结构；`agents` 为主表（当前配置、状态、版本），`agent_versions` 为版本快照表（`agent_id` CASCADE），`agents.model_id` 外键引用 `models`（ON DELETE SET NULL）；Agent `config` JSON 中逻辑引用 Prompt/知识库/工具。接口按 2.1 矩阵逐个挂载 `require_permission("模块:动作")`，业务逻辑与响应结构不变。前端路由 `/agents`、`/agents/:id`、`/agents/:id/test`、`/agents/:id/versions`、`/agents/:id/monitor` 挂 `agent:list`，`/agents/create` 挂 `agent:create`，`/agents/:id/edit` 挂 `agent:update`。

**Tech Stack:** FastAPI、SQLAlchemy 2.0 async、Pydantic v2、pytest + pytest-asyncio；前端 React 19 + TypeScript。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（V2.0，2026-12-17）第 6.3.9、6.7.2、6.7.4、6.8.2、9.1 节

**Related Plans:** `model-plan.md`、`rbac-plan.md`、`frontend-permission-plan.md`、`database-design-plan.md`、`ui-design-plan.md`、`seed-data-plan.md`。

## Global Constraints

- 复用现有 `agents`、`agent_versions` 表与 Schema，不新增/修改表结构或迁移；不改变接口路径、方法、响应结构。
- 权限矩阵严格按 PRD 6.3.9：`agent:create`、`agent:list`（列表/详情/版本列表）、`agent:update`、`agent:delete`、`agent:control`（启动/停止）、`agent:publish`（发布/回滚）。
- `operator` 拥有 `agent:list`、`agent:create`、`agent:update`、`agent:control`、`agent:publish`，**不含 `agent:delete`**。
- 启停语义保持现状：启动将 `status` 置 `active`（已 active 报 `45002`），停止置 `inactive`（已 inactive 报 `45003`）；发布递增版本、写快照、`status` 置 `inactive`；回滚按 `version_id` 恢复配置与版本并切换 `is_current`。
- 前端按钮映射：新建 `agent:create`、编辑 `agent:update`、删除 `agent:delete`、启动/停止 `agent:control`、发布/回滚 `agent:publish`；无权限隐藏。
- 不实现真实 Agent 运行逻辑（现有 TODO 与模拟逻辑保持现状）。

## Review Focus

1. `operator` 可启动/停止与发布/回滚但不能删除：`agent:control`、`agent:publish`、`agent:delete` 三者独立，删除按钮与接口必须只认 `agent:delete`（用例 AB-03、AB-04）。
2. 自定义角色仅含 `agent:control`：启停成功，但发布/回滚/更新/删除/创建 403；仅含 `agent:publish` 时发布/回滚成功但启停 403（用例 AB-06、AB-07）。
3. 回滚传入属于其他 Agent 的 `version_id`：必须返回业务错误 `45004`，不得修改当前 Agent（用例 AB-10）。
4. 发布后 `agent.version` 递增、`status` 变为 `inactive`、新快照 `is_current=true` 且旧快照清除；发布快照的 `published_by` 应为当前登录用户（现有 API 未传时仅发布接口按 `prompt-plan.md` 同样方式补传当前用户；回滚逻辑保持现状，不写 `published_by`）（用例 AB-08、AB-09）。
5. 删除 Agent 的 `agent_versions` 级联删除依赖数据库外键配置（SQLite 当前未显式启用 `PRAGMA foreign_keys=ON` 且删除走 `BaseRepository.delete`/ORM 删除路径，需实施阶段确认/验证，见 `database-design-plan.md`）；引用的模型/Prompt/知识库/工具不受影响；`operator` 调用删除必须 403 且无数据变化（用例 AB-04、AB-11）。

---

## 一、现状与范围

### 1.1 现状

| 文件 | 现状 |
|---|---|
| `src/modules/agent/model.py` | `Agent(id, name, description, type, status, model_id FK models SET NULL, config[JSON], success_rate, call_count_7d, version, created_by)` + `versions`（CASCADE）；`AgentVersion(id, agent_id FK CASCADE, version, config[JSON], changelog, is_current, published_by, published_at)` |
| `src/modules/agent/schema.py` | `AgentConfigSchema(model/prompt/rag/tools/advanced)`、`AgentCreate`、`AgentUpdate`、`AgentRead`、`AgentVersionRead`、`PublishRequest(changelog)`、`RollbackRequest(version_id)` |
| `src/modules/agent/api.py` | 10 个接口（`POST /agents`、`GET /agents`、`GET /agents/{id}`、`PUT /agents/{id}`、`DELETE /agents/{id}`、`POST /{id}/start`、`POST /{id}/stop`、`POST /{id}/publish`、`GET /{id}/versions`、`POST /{id}/rollback`），均未挂权限依赖 |
| `src/modules/agent/service.py` | 创建（v0.1 draft）、更新、删除、启动/停止、发布（版本递增+快照+状态 inactive）、版本列表、回滚（校验归属）、分页搜索；不存在 `45001`、状态冲突 `45002/45003`、版本不存在 `45004` |
| 前端 | `app/src/pages/agent/List.tsx`、`Create.tsx`、`Detail.tsx`、`Test.tsx`、`Versions.tsx`、`Monitor.tsx` 无权限控制；`services/api/agent.ts` 已封装 |

### 1.2 本轮范围

- 后端：Agent 10 个接口挂权限依赖（不改业务逻辑）。
- 前端：Agent 全部路由守卫、列表/详情按钮权限（新建/编辑/删除/启停/发布/回滚）、403 提示。
- 原型：`docs/ui/v2_agents.html` 权限视角（operator 视角：新建/编辑/启停/发布可见，删除隐藏；测试/版本/监控页只读）。
- 测试：权限矩阵、发布/回滚/启停/删除回归。

---

## 二、设计

### 2.1 接口与权限矩阵（PRD 6.3.9）

| 方法 | 路径 | 权限码 | 说明 |
|---|---|---|---|
| POST | `/api/v1/agents` | `agent:create` | 创建 Agent（v0.1 draft） |
| GET | `/api/v1/agents` | `agent:list` | Agent 分页列表 |
| GET | `/api/v1/agents/{agent_id}` | `agent:list` | Agent 详情 |
| PUT | `/api/v1/agents/{agent_id}` | `agent:update` | 更新 Agent（名称/描述/类型/模型/配置） |
| DELETE | `/api/v1/agents/{agent_id}` | `agent:delete` | 删除 Agent（级联版本） |
| POST | `/api/v1/agents/{agent_id}/start` | `agent:control` | 启动 Agent |
| POST | `/api/v1/agents/{agent_id}/stop` | `agent:control` | 停止 Agent |
| POST | `/api/v1/agents/{agent_id}/publish` | `agent:publish` | 发布新版本 |
| GET | `/api/v1/agents/{agent_id}/versions` | `agent:list` | 版本列表 |
| POST | `/api/v1/agents/{agent_id}/rollback` | `agent:publish` | 回滚到指定版本 |

### 2.2 数据模型

**概念模型（局部类图）**

```mermaid
classDiagram
    class Agent {
        +int id
        +string name
        +string description
        +string type
        +string status
        +int modelId
        +json config
        +float successRate
        +int callCount7d
        +string version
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
    class LLMModel {
        +int id
        +string name
    }
    class Prompt {
        +int id
    }
    class KnowledgeBase {
        +int id
    }
    class Tool {
        +int id
    }
    Agent "1" --> "*" AgentVersion : 版本快照
    LLMModel "0..1" --> "*" Agent : model_id (SET NULL)
    Agent ..> Prompt : config.prompt.promptTemplateId
    Agent ..> KnowledgeBase : config.rag.knowledgeBaseIds
    Agent ..> Tool : config.tools.toolIds
```

**物理模型**：`agents`、`agent_versions` 字段、`model_id` 外键 SET NULL 声明、删除行为（外键配置前提见 `database-design-plan.md` 第六章提醒）与 `config` JSON 结构见 `database-design-plan.md` 4.14、4.15、5.1 节；本轮无表结构变更。

- `config` 结构：`model`/`prompt`/`rag`/`tools`/`advanced`（`AgentConfigSchema`），保存时 `model_dump()` 写入 JSON；版本快照保存完整 `config`。
- `type`：`conversation/tool/analysis/creative/workflow`；`status`：`active/inactive/error/draft`。

### 2.3 前端路由与按钮权限

| 路由/位置 | 元素 | 所需权限 | 无权限表现 |
|---|---|---|---|
| `/agents`、`/agents/:id`、`/agents/:id/test`、`/agents/:id/versions`、`/agents/:id/monitor` | 页面访问 | `agent:list` | 403 页 |
| `/agents/create` | 页面访问 / 新建按钮 | `agent:create` | 路由 403；列表新建按钮隐藏 |
| `/agents/:id/edit` | 页面访问 / 编辑按钮 | `agent:update` | 路由 403；列表编辑按钮隐藏 |
| Agent 列表/详情 | 删除按钮/确认 | `agent:delete` | 隐藏 |
| Agent 列表/详情 | 启动/停止按钮 | `agent:control` | 隐藏 |
| Agent 列表/详情/版本页 | 发布/回滚按钮 | `agent:publish` | 隐藏 |

- 原型：`docs/ui/v2_agents.html`（operator 视角：新建/编辑/启停/发布可见，删除隐藏）。
- 测试/监控/版本页只读展示按 `agent:list`；无权限操作错误提示不退登。

### 2.4 错误与边界

- 401/403 统一格式见 `rbac-plan.md`；业务错误保持现有 HTTP 200 + 业务码（45001 Agent 不存在、45002 已在运行、45003 已停止、45004 版本不存在）。
- 更新不存在的 Agent、删除不存在 Agent、启停不存在 Agent、发布/回滚不存在 Agent 均保持现有错误。
- Agent 删除无对模型/知识库等引用的反向校验（保持现状）。

---

## 三、任务分解

### Task 1: 后端 Agent 接口权限接入

**Files:**
- Modify: `src/modules/agent/api.py`
- Reference: `src/modules/agent/service.py`、`schema.py`（不改）
- Test: `test/test_rbac_agent.py`（或并入 `test/test_rbac_api.py`）

**Interfaces:**
- Consumes: `rbac-plan.md::require_permission(code: str) -> Callable`、`get_current_user`（补传发布当前用户时）。
- Produces: 10 个 Agent 接口按 2.1 挂载权限依赖，路径/响应模型不变。

- [ ] **Step 1: 挂载权限依赖**
  `POST ""` → `agent:create`；`GET ""`、`GET /{agent_id}`、`GET /{agent_id}/versions` → `agent:list`；`PUT /{agent_id}` → `agent:update`；`DELETE /{agent_id}` → `agent:delete`；`POST /{agent_id}/start`、`POST /{agent_id}/stop` → `agent:control`；`POST /{agent_id}/publish`、`POST /{agent_id}/rollback` → `agent:publish`。
- [ ] **Step 2: 确认发布当前用户传递**
  现有 `api.py` 调用 `svc.publish(agent_id, data)` 未传当前用户时，补充 `get_current_user` 注入并传递用户名（仅补发布快照 `published_by` 数据来源，不改其他逻辑与响应结构；回滚逻辑保持现状）。
- [ ] **Step 3: 编写并运行测试**
  运行 `pytest test/test_rbac_agent.py -v`，用例 AB-01~AB-13 全部通过（见下表）。

| 用例 ID | 场景 | 预期 |
|---|---|---|
| AB-01 | 无 token 访问 `GET /agents` | HTTP 401，`code=401` |
| AB-02 | `admin` 访问 10 个接口 | 全部成功（按业务前置准备 Agent 状态） |
| AB-03 | `operator`：创建、查询、详情、更新、启动/停止、发布/回滚、版本列表成功 | 符合 |
| AB-04 | `operator` 调用 `DELETE /agents/{id}` | HTTP 403，`code=403`，Agent 与版本未删除 |
| AB-05 | 自定义角色仅含 `agent:list`：读接口成功，其余全部 403 | 符合 |
| AB-06 | 自定义角色仅含 `agent:control`：启动/停止成功，其余（含发布/回滚/更新/删除/创建）403 | 符合 |
| AB-07 | 自定义角色仅含 `agent:publish`：发布/回滚成功，启停/更新/删除/创建/查看 403 | 符合 |
| AB-08 | 发布 Agent：`v0.1 → v0.2` | 主表 `version="v0.2"`、`status="inactive"`；新快照 `config` 等于主表、`is_current=true`、`published_by` 为当前用户名；旧快照 `is_current=false` |
| AB-09 | 连续发布两次后查询版本列表 | 仅最新 `is_current=true`；版本列表仅需 `agent:list` |
| AB-10 | 回滚到旧版本；回滚传入其他 Agent 的 `version_id` | 合法回滚恢复 `config`/`version` 并切换 `is_current`；跨 Agent 回滚返回 `45004`，数据不变 |
| AB-11 | 有权限删除 Agent（测试库启用 `PRAGMA foreign_keys=ON` 场景；另记录默认配置现状） | 启用外键时 Agent 与其 `agent_versions` 删除；未启用外键时记录版本行现状；引用的模型/Prompt/知识库/工具记录不变 |
| AB-12 | 状态冲突与权限：启动已 active Agent 返回 `45002`；停止已 inactive 返回 `45003`；权限移除后下一次发布请求立即 403 | 符合 |
| AB-13 | 自定义角色含 `agent:*` | 10 个接口全部允许 |

### Task 2: 前端 Agent 页面路由与按钮权限

**Files:**
- Modify: `app/src/App.tsx`、`app/src/pages/agent/List.tsx`、`Create.tsx`、`Detail.tsx`、`Test.tsx`、`Versions.tsx`、`Monitor.tsx`
- Reference: `docs/ui/v2_agents.html`、PRD 6.7.2、6.7.4
- Test: `npm run lint`、`npm run build` + 手工验收

**Interfaces:**
- Consumes: `RequirePermission`、`PermissionGate`、`usePermission()`、`apiAgentService`。
- Produces: 路由权限映射按 2.3；按钮显隐按 2.3；403 提示不退登。

- [ ] **Step 1: 路由守卫**
  `App.tsx` 为 7 条 Agent 路由包裹 `RequirePermission`：`/agents`、`/agents/:id`、`/agents/:id/test`、`/agents/:id/versions`、`/agents/:id/monitor` → `agent:list`；`/agents/create` → `agent:create`；`/agents/:id/edit` → `agent:update`（`Create.tsx` 共用组件时按路由传入）。
- [ ] **Step 2: 按钮权限**
  列表/详情页：新建 `agent:create`、编辑 `agent:update`、删除 `agent:delete`、启动/停止 `agent:control`、发布 `agent:publish`；版本页回滚 `agent:publish`；全部用 `PermissionGate` 隐藏。
- [ ] **Step 3: 403 处理**
  操作接口 403 时提示“无权限访问该资源”且不退登；状态冲突等业务错误展示 `message`。
- [ ] **Step 4: 验证**
  `cd app && npm run lint`、`cd app && npm run build` 通过；以 `admin`、`operator`、仅 `agent:list` 自定义角色手工验收。

---

## 四、验收标准

- [ ] Agent 10 个接口权限矩阵与 PRD 6.3.9 一致；`operator` 可创建/编辑/启停/发布，不可删除。
- [ ] Agent CRUD、启停、发布/回滚、版本行为与响应结构不变；发布快照 `published_by` 为当前用户（回滚逻辑不变）。
- [ ] 前端 Agent 路由与按钮权限符合 PRD 6.7.2/6.7.4；403 提示不退登。
- [ ] 测试用例 AB-01~AB-13 通过；`npm run lint` / `npm run build` 通过。

---

## 五、风险与依赖

| 风险/依赖 | 说明 | 应对 |
|---|---|---|
| 发布 `published_by` 未传 | 现有 `api.py` 调用 `svc.publish` 未传当前用户（回滚不写该字段） | Task 1 Step 2 仅发布接口补传，不改响应结构 |
| 与模型/知识库/工具的逻辑引用 | `config` JSON 内引用无外键 | 删除 Agent 不影响被引用实体；测试 AB-11 |
| 状态机语义 | 启动/停止/发布修改 `status` 的现有规则保持不变 | 不在本轮增加新状态约束；测试固化现有错误码 |
| 多条 Agent 路由共用 `Create.tsx` | `/agents/create` 与 `/agents/:id/edit` 共用组件 | `App.tsx` 分别在路由外包 `RequirePermission`，组件内不重复判断路由 |
| SQLite 外键未启用 | 删除 Agent 级联 `agent_versions` 依赖外键配置 | 实施阶段确认/启用 `PRAGMA foreign_keys=ON` 后验证 AB-11；见 `database-design-plan.md` |
