# Prompt 模块实施计划（Prompt Plan）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 本仓库本轮**只产出设计文档，不编写代码**。

**Goal:** 为 `/api/v1/prompts` 全部接口按 PRD 权限矩阵挂载授权，使 Prompt 的 CRUD、发布、版本查看、回滚受 `prompt:*` 权限码控制；前端 Prompt 页面按权限隐藏新建/编辑/删除/发布/回滚操作，并保证 `operator` 具备发布能力但无删除权限。

**Architecture:** `prompt` 模块保持 `model/schema/repository/service/api` 结构；`prompts` 为主表（当前版本号与内容），`prompt_versions` 为版本快照表（`prompt_id` CASCADE）；发布时递增版本号、清除旧 `is_current`、写入快照并更新主表；回滚按 `version_id` 恢复目标版本内容并切换 `is_current`。接口按 2.1 矩阵逐个挂载 `require_permission("模块:动作")`，业务逻辑与响应结构不变。前端路由 `/prompts`、`/prompts/:id/versions` 挂 `prompt:list`，`/prompts/create` 挂 `prompt:create`，`/prompts/:id/edit` 挂 `prompt:update`。

**Tech Stack:** FastAPI、SQLAlchemy 2.0 async、Pydantic v2、pytest + pytest-asyncio；前端 React 19 + TypeScript。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（V2.0，2026-12-17）第 6.3.6、6.7.2、6.7.4、6.8.2、9.1 节

**Related Plans:** `rbac-plan.md`、`frontend-permission-plan.md`、`database-design-plan.md`、`ui-design-plan.md`、`seed-data-plan.md`。

## Global Constraints

- 复用现有 `prompts`、`prompt_versions` 表与 Schema，不新增/修改表结构或迁移；不改变接口路径、方法、响应结构。
- 权限矩阵严格按 PRD 6.3.6：`prompt:create`、`prompt:list`（列表/详情/版本列表）、`prompt:update`、`prompt:delete`、`prompt:publish`（发布与回滚复用）。
- `operator`（运营人员）拥有 `prompt:list`、`prompt:create`、`prompt:update`、`prompt:publish`，**不含 `prompt:delete`**。
- 发布/回滚语义保持现状：发布 `vX.Y → vX.(Y+1)`，`status` 置 `published`；现有 API 未向 service 传入当前用户（`published_by` 为 NULL），本轮仅在 `api.py` 补传当前登录用户名，不改变其他逻辑与响应结构；回滚校验 `version_id` 属于该 Prompt。
- 前端按钮映射：新建 `prompt:create`、编辑/保存 `prompt:update`、删除 `prompt:delete`、发布/回滚 `prompt:publish`；无权限隐藏。
- 不实现 Prompt 执行/调试后端接口（现有页面为编辑/版本管理）。

## Review Focus

1. `operator` 可以发布/回滚但不能删除：`prompt:publish` 与 `prompt:delete` 独立控制，不能把删除按钮与发布按钮绑定同一权限判断（用例 PR-04、PR-06）。
2. 回滚接口 `POST /prompts/{id}/rollback` 使用 `prompt:publish` 而不是 `prompt:update`；仅有 `prompt:update` 的自定义角色发布/回滚均应 403（用例 PR-07）。
3. 回滚传入属于其他 Prompt 的 `version_id`：必须返回业务错误（现有逻辑校验 `target_version.prompt_id != prompt_id`），不得覆盖内容（用例 PR-10）。
4. 发布后版本快照 `content` 与主表一致、旧版本 `is_current` 清除、`status=published`；仅读取版本列表需要 `prompt:list`（用例 PR-08、PR-09）。
5. 删除 Prompt 时版本快照的级联删除依赖数据库外键配置（SQLite 当前未显式启用 `PRAGMA foreign_keys=ON`，见 `database-design-plan.md`）；测试需在启用外键的测试库验证级联，并确认 `prompts` 之外无其他表受影响（Agent 配置中的 `promptTemplateId` 为 JSON 逻辑引用，不级联，保持现状）（用例 PR-11）。

---

## 一、现状与范围

### 1.1 现状

| 文件 | 现状 |
|---|---|
| `src/modules/prompt/model.py` | `Prompt(id, name, description, category, tags[JSON], content, variables[JSON], version, status, created_by)` + `versions`（selectin）；`PromptVersion(id, prompt_id FK CASCADE, version, content, changelog, is_current, published_by, published_at)` |
| `src/modules/prompt/schema.py` | `PromptCreate`、`PromptUpdate`、`PromptRead`、`PromptVersionRead`、`PublishRequest(changelog)`、`RollbackRequest(version_id)` |
| `src/modules/prompt/api.py` | 8 个接口（`POST /prompts`、`GET /prompts`、`GET /prompts/{id}`、`PUT /prompts/{id}`、`DELETE /prompts/{id}`、`POST /prompts/{id}/publish`、`GET /prompts/{id}/versions`、`POST /prompts/{id}/rollback`），均未挂权限依赖 |
| `src/modules/prompt/service.py` | 创建（v0.1 draft）、更新、删除、发布（递增版本+快照+主表更新）、版本列表、回滚（校验归属、覆盖内容、切换 current）、分页搜索 |
| 前端 | `app/src/pages/prompt/List.tsx`、`Create.tsx`、`Versions.tsx` 无权限控制；`services/api/prompt.ts` 已封装 |

### 1.2 本轮范围

- 后端：Prompt 8 个接口挂权限依赖（不改业务逻辑）。
- 前端：Prompt 路由守卫、按钮权限（新建/编辑/删除/发布/回滚）、403 提示。
- 原型：`docs/ui/v4_prompts.html` 权限视角（operator 视角：删除隐藏，发布/回滚可见）。
- 测试：权限矩阵、发布/回滚回归。

---

## 二、设计

### 2.1 接口与权限矩阵（PRD 6.3.6）

| 方法 | 路径 | 权限码 | 说明 |
|---|---|---|---|
| POST | `/api/v1/prompts` | `prompt:create` | 创建 Prompt（初始 v0.1 draft） |
| GET | `/api/v1/prompts` | `prompt:list` | 分页列表（`page`、`page_size`、`keyword`） |
| GET | `/api/v1/prompts/{prompt_id}` | `prompt:list` | Prompt 详情 |
| PUT | `/api/v1/prompts/{prompt_id}` | `prompt:update` | 更新 Prompt 内容/元数据 |
| DELETE | `/api/v1/prompts/{prompt_id}` | `prompt:delete` | 删除 Prompt（级联版本） |
| POST | `/api/v1/prompts/{prompt_id}/publish` | `prompt:publish` | 发布新版本 |
| GET | `/api/v1/prompts/{prompt_id}/versions` | `prompt:list` | 版本列表 |
| POST | `/api/v1/prompts/{prompt_id}/rollback` | `prompt:publish` | 回滚到指定版本 |

### 2.2 数据模型

**概念模型（局部类图）**

```mermaid
classDiagram
    class Prompt {
        +int id
        +string name
        +string description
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
    Prompt "1" --> "*" PromptVersion : 版本快照
```

**物理模型**：`prompts`、`prompt_versions` 字段、JSON 结构与删除行为见 `database-design-plan.md` 4.8、4.9、5.2 节；本轮无表结构变更。

- `tags` 为字符串数组 JSON；`variables` 为 `{name,type,description,default_value,required}` 对象数组 JSON。
- 版本快照 `content` 保存发布时的正文；主表 `version` 为当前版本号；`is_current` 标记当前生效快照（同一 Prompt 最多一个为 true）。
- 仅发布时 `published_by` 写入当前登录用户名（现有 API 未传为 NULL，本次仅补传 publish 的当前用户）；回滚不写该字段，保持现状。

### 2.3 前端路由与按钮权限

| 路由/位置 | 元素 | 所需权限 | 无权限表现 |
|---|---|---|---|
| `/prompts`、`/prompts/:id/versions` | 页面访问 | `prompt:list` | 403 页 |
| `/prompts/create` | 页面访问 / 新建按钮 | `prompt:create` | 路由 403；列表新建按钮隐藏 |
| `/prompts/:id/edit` | 页面访问 / 编辑按钮 | `prompt:update` | 路由 403；列表编辑按钮隐藏 |
| Prompt 列表/详情 | 删除按钮/确认 | `prompt:delete` | 隐藏 |
| Prompt 列表/详情/版本页 | 发布按钮/回滚按钮 | `prompt:publish` | 隐藏 |

- 原型：`docs/ui/v4_prompts.html`（operator 视角：新建/编辑/发布可见，删除隐藏）。
- `operator` 进入 Prompt 列表页面仍可只读查看版本；无权限操作错误提示不退登。

### 2.4 错误与边界

- 401/403 统一格式见 `rbac-plan.md`；业务错误保持现有 HTTP 200 + 业务码（42001 Prompt 不存在、42002 版本不存在）。
- 更新不存在 Prompt、删除不存在 Prompt、发布不存在 Prompt 均保持现有业务错误。
- 发布/回滚不需要额外权限码；`publish` 与 `rollback` 共用 `prompt:publish`。

---

## 三、任务分解

### Task 1: 后端 Prompt 接口权限接入

**Files:**
- Modify: `src/modules/prompt/api.py`
- Reference: `src/modules/prompt/service.py`、`schema.py`（不改）
- Test: `test/test_rbac_prompt.py`（或并入 `test/test_rbac_api.py`）

**Interfaces:**
- Consumes: `rbac-plan.md::require_permission(code: str) -> Callable`。
- Produces: 8 个 Prompt 接口按 2.1 挂载权限依赖，路径/响应模型不变。

- [ ] **Step 1: 挂载权限依赖**
  `POST ""` → `prompt:create`；`GET ""`、`GET /{prompt_id}`、`GET /{prompt_id}/versions` → `prompt:list`；`PUT /{prompt_id}` → `prompt:update`；`DELETE /{prompt_id}` → `prompt:delete`；`POST /{prompt_id}/publish`、`POST /{prompt_id}/rollback` → `prompt:publish`。
- [ ] **Step 2: 确认发布当前用户传递**
  检查现有 `api.py` 的 publish 接口是否已把当前登录用户传给 service 的 `current_user`；未传时补充通过 `get_current_user` 注入用户名（仅发布写入 `published_by`，回滚逻辑保持现状），不改变响应结构。
- [ ] **Step 3: 编写并运行测试**
  运行 `pytest test/test_rbac_prompt.py -v`，用例 PR-01~PR-12 全部通过（见下表）。

| 用例 ID | 场景 | 预期 |
|---|---|---|
| PR-01 | 无 token 访问 `GET /prompts` | HTTP 401，`code=401` |
| PR-02 | `admin` 访问 8 个接口 | 全部成功 |
| PR-03 | `operator`：`GET /prompts`、`POST /prompts`、`PUT /prompts/{id}`、`POST /prompts/{id}/publish` 成功；`DELETE /prompts/{id}` 403 | 符合 |
| PR-04 | `operator` 调用回滚接口 | 按 `prompt:publish` 允许（operator 拥有 `prompt:publish`） |
| PR-05 | 自定义角色仅含 `prompt:list`：读接口成功，写/发布/删除 403 | 符合 |
| PR-06 | 自定义角色含 `prompt:create`/`prompt:update`，不含 `prompt:publish`/`prompt:delete` | 创建/更新成功；发布/回滚/删除 403 |
| PR-07 | 自定义角色含 `prompt:update` 不含 `prompt:publish` 调用发布与回滚 | 均 403 |
| PR-08 | 发布 Prompt：`v0.1 → v0.2` | 主表 `version="v0.2"`、`status="published"`；新版本快照 `content` 等于主表、`is_current=true`；旧版本 `is_current=false` |
| PR-09 | 连续发布两次后查询版本列表 | 最新版本排前，仅最新 `is_current=true`；版本列表接口仅需 `prompt:list` |
| PR-10 | 回滚到旧版本；回滚传入其他 Prompt 的 `version_id` | 合法回滚主表内容/版本/当前快照正确；跨 Prompt 回滚返回业务错误 `42002`，内容不变 |
| PR-11 | 删除 Prompt（测试库启用 `PRAGMA foreign_keys=ON` 场景；另记录未启用时现状） | 启用外键时 Prompt 与其 `prompt_versions` 记录删除；其他表行数不变；未启用外键时记录孤立版本行现状，不作为级联成立断言 |
| PR-12 | 权限移除后下一次请求调用发布接口 | 立即返回 403（无缓存） |

### Task 2: 前端 Prompt 页面路由与按钮权限

**Files:**
- Modify: `app/src/App.tsx`、`app/src/pages/prompt/List.tsx`、`app/src/pages/prompt/Create.tsx`、`app/src/pages/prompt/Versions.tsx`
- Reference: `docs/ui/v4_prompts.html`、PRD 6.7.2、6.7.4
- Test: `npm run lint`、`npm run build` + 手工验收

**Interfaces:**
- Consumes: `RequirePermission`、`PermissionGate`、`usePermission()`、`apiPromptService`。
- Produces: 路由 `/prompts`、`/prompts/:id/versions`→`prompt:list`；`/prompts/create`→`prompt:create`；`/prompts/:id/edit`→`prompt:update`；按钮显隐按 2.3。

- [ ] **Step 1: 路由守卫**
  `App.tsx` 按 2.3 包裹 Prompt 各路由（`Create.tsx` 同时承载创建/编辑路由，按路由分别传权限）。
- [ ] **Step 2: 按钮权限**
  列表页新建 `prompt:create`、编辑 `prompt:update`、删除 `prompt:delete`、发布 `prompt:publish`；版本页回滚按钮 `prompt:publish`；全部用 `PermissionGate` 隐藏。
- [ ] **Step 3: 403 处理**
  操作接口 403 时提示无权限，不退出登录；发布/回滚失败展示 `message`。
- [ ] **Step 4: 验证**
  `cd app && npm run lint`、`cd app && npm run build` 通过；以 `admin`、`operator`、仅 `prompt:list` 自定义角色手工验收。

---

## 四、验收标准

- [ ] Prompt 8 个接口权限矩阵与 PRD 6.3.6 一致；`operator` 可创建/编辑/发布/回滚，不可删除。
- [ ] Prompt CRUD、发布/回滚业务行为与响应结构不变。
- [ ] 前端 Prompt 路由与按钮权限符合 PRD 6.7.2/6.7.4；403 提示不退登。
- [ ] 测试用例 PR-01~PR-12 通过；`npm run lint` / `npm run build` 通过。

---

## 五、风险与依赖

| 风险/依赖 | 说明 | 应对 |
|---|---|---|
| 发布 `published_by` 传入 | 现有 publish API 未传入当前用户（调用 service 默认 None；rollback 不写该字段） | Task 1 Step 2 仅发布接口补传当前用户，不改其他逻辑 |
| 发布按钮与保存按钮语义 | 编辑页“发布”属于 `prompt:publish`，保存属于 `prompt:update` | 两个按钮分别包裹权限；页面无 `prompt:update` 时编辑路由已 403 |
| 删除 Prompt 的逻辑引用 | Agent 配置中 `promptTemplateId` 不级联 | 现有行为保持；风险记录，后续可在删除前增加引用检查（范围外） |
| SQLite 外键未启用 | 删除 Prompt 依赖外键级联删除 `prompt_versions`，而当前连接未显式启用外键 | 实施阶段确认/在测试库启用 `PRAGMA foreign_keys=ON` 后验证；见 `database-design-plan.md` 第 1.3、六章 |
