# 种子数据与数据库升级实施计划（Seed Data Plan）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 本仓库本轮**只产出设计文档，不编写代码**。

**Goal:** 将 `init_data.py` 的 RBAC 种子数据重建为完整的 46 条权限码、`admin`/`operator` 内置角色绑定及 `admin`/`operator` 演示账号，并改为**幂等同步**（不再因 `users` 表非空而跳过）；同时让 `bootstrap_db.py` 在已有数据库升级路径上执行幂等同步，使不删库升级后自动具备完整 RBAC 数据。

**Architecture:** `init_data.py` 启动时先 `Base.metadata.create_all`（无结构变更），随后顺序执行 `seed_rbac`（权限 upsert → 内置角色 upsert → 内置角色权限绑定覆盖 → admin 账号保障 → operator 演示账号保障）与现有业务演示数据种子（保持“表非空则跳过”）。`bootstrap_db.py` 在全新库、已有库缺迁移表、正常 `alembic upgrade head` 成功三类路径均保证 `init_data.py` 至少执行一次（幂等），迁移失败仍备份旧库重建。

**Tech Stack:** Python 3.13、SQLAlchemy 2.0 async（`sqlite+aiosqlite`）、`init_data.py`（`Base.metadata.create_all` + seed）、`bootstrap_db.py`（标准库 + 子进程调用 alembic/init_data）、`start.bat`（GBK + CRLF，不改动）。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（V2.0，2026-12-17）第 6.8、9.1 节（已有数据库升级验证）

**Related Plans:** `rbac-plan.md`、`permission-plan.md`、`role-plan.md`、`user-plan.md`、`database-design-plan.md`、`architecture-plan.md`、`testing-plan.md`。

## Global Constraints

- **不新增/修改数据库表结构或迁移**；只通过数据操作同步 RBAC 数据。
- 权限清单共 **46 条**（系统管理 14 + 业务模块 31 + 通配 `*` 1），以 `code` 为唯一键幂等 upsert：存在则更新 `name`/`description`，不存在则新增。
- 内置角色绑定固定为（每次执行同步覆盖，移除旧的不符绑定）：
  - `admin`（管理员）：`*`（1 条）；
  - `operator`（运营人员）：`agent:list`、`agent:create`、`agent:update`、`agent:control`、`agent:publish`、`model:list`、`provider:list`、`prompt:list`、`prompt:create`、`prompt:update`、`prompt:publish`、`knowledge:list`、`knowledge:create`、`knowledge:update`、`knowledge:upload`、`knowledge:test`、`tool:list`、`tool:update`、`tool:test`（19 条，不含任何 `:delete` 与系统管理权限）。
- 账号：`admin / 123456`（`admin@example.com`）确保 `is_superuser=True`、`is_active=True` 且关联 `admin` 角色；演示账号 `operator / 123456`（`operator@example.com`，`is_superuser=False`、`is_active=True`）关联 `operator` 角色；不存在则创建，存在则确保关联 `operator` 角色且 `is_active=True`、不重置密码、不覆盖 `is_superuser`。
- RBAC 同步**不再因 `users` 表非空而跳过**；其余业务演示数据（供应商/模型/Prompt/知识库/工具/Agent）保持“已有数据则跳过”。
- 遗留旧权限记录（如旧 `agent:*`、`knowledge:*` 等）**不要求删除**；内置角色绑定同步后不再引用它们。
- 自定义角色及已分配的用户不受同步影响。
- `start.bat` 保持 GBK + CRLF，不修改；`bootstrap_db.py`/`init_data.py` 保持可重复执行、无异常、无重复行。

## Review Focus

1. 已有库（`users` 非空且仅有旧 12 条权限绑定）执行 `bootstrap_db.py` 或 `init_data.py` 后：新权限全部补齐、`admin` 仅绑定 `*`、`operator` 精确绑定 19 条、演示账号 `operator` 可登录，同时既有业务数据（Agent/Prompt/知识库等）行数不变（用例 SD-03、SD-04）。
2. 重复执行幂等：第二次执行 `init_data.py` 不产生重复权限/角色/关联行，不抛唯一约束异常，不修改 `operator` 已存在密码（用例 SD-02）。
3. `admin` 账号已存在但被误设为非超管或缺少 `admin` 角色：同步后恢复 `is_superuser=True`、`is_active=True` 并关联 `admin` 角色；不重置其密码（用例 SD-05）。
4. 自定义角色绑定自定义权限后再次同步：自定义角色及绑定不变；内置角色被手动改过的绑定被重置回定义清单（用例 SD-06、SD-07）。
5. `bootstrap_db.py` 正常升级路径（`alembic upgrade head` 成功）与“已有库缺 `alembic_version` 表”路径都必须执行 `init_data.py`；若遗漏则已有库升级后 `operator` 账号与权限缺失（用例 SD-08、SD-09）。

---

## 一、现状与问题

### 1.1 现状

| 文件 | 现状 |
|---|---|
| `init_data.py` | `ROLE_DEFS`：admin/operator；`PERM_DEFS` 仅 12 条旧编码（`user:list/create/update/delete`、`role:list/assign`、`permission:list`、`agent:*`、`model:*`、`prompt:*`、`knowledge:*`、`tool:*`）；`seed_auth(db)` 通过 `if await _count(db, User): return` 跳过（**已有库不会更新权限**）；operator 角色绑定旧 `viewer_perms = {user:list, role:list, permission:list}`；只创建 admin 账号，无 operator 演示账号；业务种子各自 `if await _count(...): return` |
| `bootstrap_db.py` | 情况 1 全新库 → `init_data.py` → `alembic stamp head`；情况 2 缺 `alembic_version` → `stamp head`（有数据时直接返回，不执行 init_data）；情况 3 `alembic upgrade head` 成功 → 直接返回（**不执行 init_data**）；情况 4 失败 → 备份重建 |
| `start.bat` | 调用 `bootstrap_db.py` 后启动前后端；GBK+CRLF（不改） |

### 1.2 本轮范围

- 重写 `init_data.py` 的 RBAC 定义与同步逻辑（权限 46、角色/绑定、账号），保持业务种子逻辑不变。
- 修改 `bootstrap_db.py` 在已有库路径补执行 `init_data.py`。
- 测试：全新库、幂等、旧库升级、自定义角色隔离、管理员/演示账号保障、启动脚本依赖不破坏。

---

## 二、设计

### 2.1 权限清单（46 条，seed upsert 定义）

| # | code | name | description |
|---|---|---|---|
| 1 | `user:list` | 查看用户 | 用户列表与详情查询 |
| 2 | `user:create` | 创建用户 | 创建用户 |
| 3 | `user:update` | 修改用户 | 修改用户信息（预留，当前无对应接口） |
| 4 | `user:delete` | 删除用户 | 删除用户 |
| 5 | `user:assign` | 分配角色 | 给用户分配角色 |
| 6 | `role:list` | 查看角色 | 角色列表与详情查询 |
| 7 | `role:create` | 创建角色 | 创建角色 |
| 8 | `role:update` | 修改角色 | 修改角色名称与描述 |
| 9 | `role:delete` | 删除角色 | 删除角色 |
| 10 | `role:assign` | 分配权限 | 给角色分配权限 |
| 11 | `permission:list` | 查看权限 | 权限列表与详情查询 |
| 12 | `permission:create` | 创建权限 | 创建权限 |
| 13 | `permission:update` | 修改权限 | 修改权限名称与描述 |
| 14 | `permission:delete` | 删除权限 | 删除权限 |
| 15 | `provider:list` | 查看供应商 | 模型供应商列表与详情查询 |
| 16 | `provider:create` | 创建供应商 | 创建模型供应商 |
| 17 | `provider:update` | 修改供应商 | 修改模型供应商 |
| 18 | `provider:delete` | 删除供应商 | 删除模型供应商 |
| 19 | `provider:test` | 测试供应商连接 | 测试模型供应商连接 |
| 20 | `model:list` | 查看模型 | 模型列表与详情查询 |
| 21 | `model:create` | 创建模型 | 添加模型 |
| 22 | `model:update` | 修改模型 | 更新模型 |
| 23 | `model:delete` | 删除模型 | 删除模型 |
| 24 | `prompt:list` | 查看 Prompt | Prompt 列表、详情与版本查询 |
| 25 | `prompt:create` | 创建 Prompt | 创建 Prompt |
| 26 | `prompt:update` | 修改 Prompt | 更新 Prompt |
| 27 | `prompt:delete` | 删除 Prompt | 删除 Prompt |
| 28 | `prompt:publish` | 发布 Prompt | 发布与回滚 Prompt 版本 |
| 29 | `knowledge:list` | 查看知识库 | 知识库、文档、分段查询 |
| 30 | `knowledge:create` | 创建知识库 | 创建知识库 |
| 31 | `knowledge:update` | 修改知识库 | 更新知识库、配置、文档重试、分段编辑 |
| 32 | `knowledge:delete` | 删除知识库 | 删除知识库、文档、分段 |
| 33 | `knowledge:upload` | 上传文档 | 上传知识库文档 |
| 34 | `knowledge:test` | 检索测试 | 知识库检索测试 |
| 35 | `tool:list` | 查看工具 | 工具列表与详情查询 |
| 36 | `tool:create` | 创建工具 | 注册工具 |
| 37 | `tool:update` | 修改工具 | 更新、启用、禁用工具 |
| 38 | `tool:delete` | 删除工具 | 删除工具 |
| 39 | `tool:test` | 测试工具 | 测试工具 |
| 40 | `agent:list` | 查看 Agent | Agent 列表、详情与版本查询 |
| 41 | `agent:create` | 创建 Agent | 创建 Agent |
| 42 | `agent:update` | 修改 Agent | 更新 Agent |
| 43 | `agent:delete` | 删除 Agent | 删除 Agent |
| 44 | `agent:control` | 启停 Agent | 启动与停止 Agent |
| 45 | `agent:publish` | 发布 Agent | 发布与回滚 Agent 版本 |
| 46 | `*` | 全部权限 | 拥有系统全部权限 |

> 数量核对：系统管理 14（#1~#14）+ 模型供应商 5（#15~#19）+ 模型 4（#20~#23）+ Prompt 5（#24~#28）+ 知识库 6（#29~#34）+ 工具 5（#35~#39）+ Agent 6（#40~#45）+ 通配 1（#46）= 46。名称与描述为种子定义值，可按产品文案微调，但 `code` 与清单数量不得变更。

### 2.2 角色与账号定义

| 角色 | code | name | description | 绑定权限 |
|---|---|---|---|---|
| 管理员 | `admin` | 管理员 | 系统管理员，拥有全部权限 | `*`（1 条） |
| 运营人员 | `operator` | 运营人员 | 日常业务操作人员 | 19 条：`agent:list`、`agent:create`、`agent:update`、`agent:control`、`agent:publish`、`model:list`、`provider:list`、`prompt:list`、`prompt:create`、`prompt:update`、`prompt:publish`、`knowledge:list`、`knowledge:create`、`knowledge:update`、`knowledge:upload`、`knowledge:test`、`tool:list`、`tool:update`、`tool:test` |

| 账号 | username | 初始密码 | email | is_superuser | is_active | 关联角色 |
|---|---|---|---|---|---|---|
| 管理员 | `admin` | `123456`（bcrypt） | `admin@example.com` | true | true | `admin` |
| 演示运营账号 | `operator` | `123456`（bcrypt） | `operator@example.com` | false | true | `operator` |

### 2.3 同步算法（幂等，每次执行）

执行顺序严格如下，全部在一个事务中提交（失败回滚）：

1. **权限 upsert**：遍历 2.1 清单，按 `code` 查询 `permissions`：存在 → 更新 `name`/`description`；不存在 → 插入。得到 `code → id` 映射（包含库中旧权限行）。
2. **内置角色 upsert**：遍历 `admin`/`operator`，按 `code` 查询 `roles`：存在 → 更新 `name`/`description`；不存在 → 插入。得到角色 id。
3. **内置角色权限绑定覆盖**：
   - 计算目标权限 id 集合：`admin` → `{* 的 id}`；`operator` → 19 条 code 对应 id；
   - 删除 `role_permissions` 中该角色不在目标集合内的旧绑定；
   - 插入缺失的目标绑定（已存在则不重复插入，利用复合主键幂等）；
   - 不改动其他角色的绑定。
4. **admin 账号保障**：按 `username="admin"` 查询：存在 → 设置 `is_superuser=True`、`is_active=True`，确保存在 `user_roles(admin_user.id, admin_role.id)`；不存在 → 创建账号（bcrypt 密码、email、`is_superuser=True`、`is_active=True`）并关联 `admin` 角色。已存在时不重置密码。
5. **operator 演示账号保障**：按 `username="operator"` 查询：不存在 → 创建账号（bcrypt 密码 `123456`、email `operator@example.com`、`is_superuser=False`、`is_active=True`）并关联 `operator` 角色；存在 → 确保关联 `operator` 角色（如缺失则补上）且 `is_active=True`、不重置密码、不修改 `is_superuser`（若需严格保证为 false，可仅在新建时设 false；已有账号不覆盖密码，PRD 6.8.3 约定“若当前已存在则幂等跳过”）。
6. **业务种子**：保持现有 `seed_providers_and_models`、`seed_prompts`、`seed_knowledge`、`seed_tools`、`seed_agents` 的 `if count: return` 逻辑不变。
7. **同步日志**：输出权限/角色/账号同步结果（新增/更新/跳过计数），便于验收。

- RBAC 同步入口不再被 `if await _count(db, User): return` 包裹；`seed_auth` 改为可独立调用的幂等同步函数。
- 旧权限行保留在 `permissions` 表中（不删除），仅不会被内置角色绑定。
- `role_permissions` 清理逻辑只针对内置角色，自定义角色不受影响。

### 2.4 `bootstrap_db.py` 调整

| 情况 | 调整后的行为 |
|---|---|
| 情况 1：库文件不存在 | 保持：`init_data.py` → `alembic stamp head` |
| 情况 2：有库但缺 `alembic_version` 表 | 无业务数据 → 保持重建（`init_data.py` → `stamp head`）；已有业务数据 → `alembic stamp head` 后**执行一次 `init_data.py`**（幂等 RBAC 同步） |
| 情况 3：正常升级 | `alembic upgrade head` 成功后**执行一次 `init_data.py`**（幂等 RBAC 同步），再报告“数据库已是最新” |
| 情况 4：迁移失败 | 保持：备份旧库 → 重建（含 `init_data.py`） |

- 每次执行 `init_data.py` 都会重置内置角色绑定（PRD 6.8.4 约定）；日志中明确提示内置角色权限已同步。
- `start.bat` 不修改（编码与换行约定不变）；通过 `bootstrap_db.py` 的上述调整实现启动自动同步。

### 2.5 错误与边界

- `init_data.py` 任一步失败：事务回滚并打印错误，非零退出码；`bootstrap_db.py` 对子进程返回码进行判定并如实输出失败原因（不静默成功）。
- 并发重复启动导致两个 `init_data.py` 同时执行：SQLite 下可能锁等待；保持现有单次启动链路假设，不在本轮引入分布式锁；失败时提示可重新执行 `bootstrap_db.py`。
- 已存在 `admin` 账号但用户名相同而邮箱不同：按 username 定位，不因 email 冲突创建新账号；若与已有邮箱冲突记录错误并提示人工处理。

---

## 三、任务分解

### Task 1: 重写 `init_data.py` RBAC 同步

**Files:**
- Modify: `init_data.py`
- Reference: `src/modules/user/model.py`、`src/modules/role/model.py`、`src/modules/permission/model.py`、`src/utils/password_utils.py`
- Test: `test/test_seed_rbac.py`

**Interfaces:**
- Consumes: `AsyncSessionLocal`、`Base.metadata.create_all`、`role_permissions`/`user_roles` Table、`hash_password`。
- Produces:
  - `PERMISSION_DEFS`: 46 项 `(code, name, description)`
  - `OPERATOR_PERMISSION_CODES`: 19 项权限码集合
  - `sync_rbac(db) -> None`（或保持 `seed_auth(db)` 名称但移除提前 return，实现 2.3 的 5 步幂等同步）
  - `init_data.py` 可重复执行、幂等、输出同步统计

- [ ] **Step 1: 替换权限与角色定义**
  以 2.1 的 46 条替换 `PERM_DEFS`；以 2.2 定义内置角色描述与 `OPERATOR_PERMISSION_CODES`（19 条）；移除旧 12 条定义与 `viewer_perms` 旧绑定逻辑。
- [ ] **Step 2: 实现权限 upsert 与角色 upsert**
  按 `code` 查询 → 存在更新 `name`/`description`，不存在插入；flush 后构建 `code → id` 映射；对 `admin`/`operator` 角色同样按 `code` upsert。
- [ ] **Step 3: 实现内置角色绑定同步覆盖**
  对每个内置角色：读取现有 `role_permissions` 的 permission_id 集合，删除不在目标集合中的绑定，插入目标集合中缺失的绑定；不清空自定义角色绑定。
- [ ] **Step 4: 实现账号保障**
  admin：存在则确保 `is_superuser=True`、`is_active=True`、关联 `admin` 角色；不存在则创建（`123456`、`admin@example.com`）。operator：不存在则创建（`123456`、`operator@example.com`、`is_superuser=False`、`is_active=True`）并关联 `operator` 角色；存在则确保关联 `operator` 角色、`is_active=True`、不重置密码。
- [ ] **Step 5: 移除跳过条件并保留业务种子**
  删除 `seed_auth` 中“`users` 非空即 return”的逻辑；保持 `seed_providers_and_models`/`seed_prompts`/`seed_knowledge`/`seed_tools`/`seed_agents` 的空表判断与数据不变；`main()` 顺序执行 create_all → RBAC 同步 → 业务种子 → commit。
- [ ] **Step 6: 编写并运行种子测试**
  运行 `pytest test/test_seed_rbac.py -v`，用例 SD-01~SD-10 全部通过（见下表）。

| 用例 ID | 场景 | 预期 |
|---|---|---|
| SD-01 | 全新临时库执行 `init_data.py` | 15 张表存在；`permissions` 46 行；`roles` 含 admin/operator；`role_permissions` admin 1 行（`*`）、operator 19 行且恰为 2.2 清单；账号 admin（超管、admin 角色）、operator（非超管、operator 角色）；业务种子数据存在 |
| SD-02 | 连续执行 `init_data.py` 两次 | 权限 46 行、角色数、关联行数、账号数均不增加；无异常；`operator` 密码哈希不变（未被重置） |
| SD-03 | 构造旧库（仅有旧 12 条权限与旧绑定、已有业务数据），执行同步 | 46 条新权限补齐（旧行保留）；admin 绑定仅 `*`；operator 绑定恰为 19 条；业务表行数不变；新增 `operator` 账号 |
| SD-04 | 旧库执行同步后用 `operator/123456` 登录（业务层验证） | 登录成功；`/users/me` 权限集合为 19 条 |
| SD-05 | 已有 admin 账号但 `is_superuser=False` 且无 admin 角色，执行同步 | admin 变为 `is_superuser=True`、`is_active=True`、关联 admin 角色；密码未被重置 |
| SD-06 | 自定义角色绑定 `custom:foo` 权限与自定义用户，执行同步 | 自定义角色、绑定、用户角色关联完全不变 |
| SD-07 | 手动给 `operator` 增加 `agent:delete` 绑定，执行同步 | `agent:delete` 绑定被移除，恢复 19 条；`admin` 的非 `*` 绑定被移除 |
| SD-08 | 模拟已有库（缺 `alembic_version`、有业务数据），运行 `bootstrap_db.py` | 执行 `stamp head` 后调用 `init_data.py`，权限/角色/账号补齐，业务数据不变 |
| SD-09 | 模拟已有库（有 `alembic_version` 且 `upgrade head` 成功），运行 `bootstrap_db.py` | `upgrade head` 后调用 `init_data.py`，RBAC 数据补齐；两次触发均幂等 |
| SD-10 | 种子清单与权限矩阵一致性 | 2.1 的 46 条 code 去重后数量为 46；`rbac-plan.md` 3.1~3.9 使用的所有权限码均存在于清单中；`operator` 19 条与 PRD 6.8.2 完全一致 |

### Task 2: 修改 `bootstrap_db.py` 已有库升级路径

**Files:**
- Modify: `bootstrap_db.py`
- Reference: `start.bat`（不修改）、`init_data.py`
- Test: 由 `test/test_seed_rbac.py` 通过子进程/函数调用覆盖（SD-08、SD-09）

**Interfaces:**
- Consumes: `bootstrap_db.py::run("init_data.py")`、`table_exists`、`has_rows`、`build_fresh`、`rebuild_from_backup`。
- Produces: 情况 2（有数据）与情况 3 成功后执行 `init_data.py`；失败时如实输出。

- [ ] **Step 1: 调整情况 2**
  当缺 `alembic_version` 且已有业务数据：执行 `stamp head` 后调用 `run("init_data.py")`，打印同步日志。
- [ ] **Step 2: 调整情况 3**
  `alembic upgrade head` 返回码为 0 后调用 `run("init_data.py")`，再输出“数据库已是最新”及 RBAC 同步完成信息。
- [ ] **Step 3: 失败处理**
  `init_data.py` 执行失败按 `CalledProcessError` 走现有错误输出与非零退出；不静默吞错。
- [ ] **Step 4: 验证**
  在临时目录/临时 SQLite 库场景验证 SD-08、SD-09；确认 `start.bat` 未被修改且编码保持 GBK + CRLF（`file`/十六进制检查）。

### Task 3: 升级验收文档与回归

**Files:**
- Reference: `testing-plan.md`、PRD 9.1 已有数据库升级验证条目

**Interfaces:**
- Consumes: Task 1、Task 2 结果。
- Produces: 已有库升级验收步骤与结果记录。

- [ ] **Step 1: 本地已有库升级演练**
  在不删除 `chenguang.db` 前提下执行 `python bootstrap_db.py`（等价 `start.bat` 启动），核对：46 条权限、admin/operator 角色绑定、`operator/123456` 可登录、既有业务演示数据完整。
- [ ] **Step 2: 回归现有测试**
  运行全量 `pytest` 通过；确认种子脚本可重复执行。

---

## 四、验收标准（PRD 6.8、9.1 对应）

- [ ] `init_data.py` 含 46 条权限码定义，按 `code` 幂等 upsert；`admin`→`*`、`operator`→19 条，其他角色不受影响。
- [ ] `admin / 123456` 为超管且关联 `admin` 角色；`operator / 123456` 为非超管且关联 `operator` 角色；已存在账号不重置密码。
- [ ] RBAC 同步不因 `users` 非空跳过；业务演示数据保持“已有数据则跳过”。
- [ ] 不删除 `chenguang.db`，执行 `bootstrap_db.py` 后缺失的新权限补齐、角色绑定同步、演示账号可用。
- [ ] 启动脚本与迁移机制不破坏；无新增表结构/迁移。
- [ ] 用例 SD-01~SD-10 通过。

---

## 五、风险与依赖

| 风险/依赖 | 说明 | 应对 |
|---|---|---|
| 旧权限行与新权限同名/异名 | 旧库含 `agent:*` 等旧通配行，且可能与新权限无冲突 | 按 `code` upsert；旧行保留但不绑定内置角色；权限判定中 `agent:*` 若被自定义角色绑定仍合法生效 |
| 每次启动重置内置角色绑定 | 管理员对内置角色的手动修改会在下次启动被还原 | PRD 6.8.4 已明确约定；日志输出提示；长期定制使用自定义角色 |
| `operator` 已有账号的 `is_superuser` | 若数据库存在同名 `operator` 超管账号，同步不覆盖其标记（按 PRD 幂等跳过语义） | 文档记录；如需强制修正可人工处理或后续需求明确 |
| SQLite 锁与并发启动 | 多个启动脚本同时执行 init_data 可能锁库 | 单次启动假设；失败可重试 `bootstrap_db.py` |
| 启动脚本编码 | `start.bat` 必须保持 GBK + CRLF | 本计划不修改 `start.bat`；任何改动需先验证编码 |
