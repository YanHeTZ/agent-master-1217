"""种子数据与旧库升级测试（testing-plan SD-01~SD-12、生产 PRAGMA 与 T-01）。

全部测试使用独立临时 SQLite 文件，不读写项目根 `chenguang.db`。
"""
from __future__ import annotations

import contextlib
import hashlib
import io
import sqlite3
import subprocess
from pathlib import Path

import fakeredis.aioredis
import pytest
import pytest_asyncio
from sqlalchemy import func, insert as sa_insert, select, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import selectinload

import bootstrap_db
import init_data
from src.core.base_model import Base
from src.main import create_app
from src.modules.agent.model import Agent, AgentVersion
from src.modules.knowledge.model import Document, KnowledgeBase, Segment
from src.modules.model.model import LLMModel
from src.modules.permission.model import Permission
from src.modules.prompt.model import Prompt, PromptVersion
from src.modules.provider.model import ModelProvider
from src.modules.role.model import Role, role_permissions, user_roles
from src.modules.tool.model import Tool
from src.modules.user.model import User
from src.utils.password_utils import hash_password, verify_password
from test.helpers import (
    auth_headers,
    get_user_by_username,
    make_client,
    seed_business_data,
    unique_name,
)

ROOT = Path(__file__).resolve().parents[1]
REAL_DB = ROOT / "chenguang.db"

# seed_knowledge / seed_agents 现在先对模块级定义做深拷贝再 pop，因此同一进程内
# 重复执行不会原地修改 KNOWLEDGE_DEFS / AGENT_DEFS。测试不再克隆定义来掩盖问题。

OLD_PERMISSION_CODES = [
    "user:list", "user:create", "user:update", "user:delete",
    "role:list", "role:assign", "permission:list",
    "agent:*", "model:*", "prompt:*", "knowledge:*", "tool:*",
]
OLD_LEGACY_ONLY_CODES = ["agent:*", "model:*", "prompt:*", "knowledge:*", "tool:*"]
EXPECTED_SEED_CODES = {code for code, _, _ in init_data.PERMISSION_DEFS}


# ---------------------------------------------------------------------------
# 辅助
# ---------------------------------------------------------------------------

@pytest_asyncio.fixture
async def fresh_db(tmp_path: Path):
    """全新临时库（仅建表、不执行任何种子）。"""
    path = tmp_path / "fresh.db"
    engine = create_async_engine(f"sqlite+aiosqlite:///{path.as_posix()}", echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    try:
        yield factory
    finally:
        await engine.dispose()


async def sync_quiet(session) -> None:
    with contextlib.redirect_stdout(io.StringIO()):
        await init_data.sync_rbac(session)


async def count_rows(session, model) -> int:
    return (await session.execute(select(func.count()).select_from(model))).scalar_one()


async def role_codes(session, role_code: str) -> set[str]:
    stmt = select(Role).options(selectinload(Role.permissions)).where(Role.code == role_code)
    role = (await session.execute(stmt)).scalar_one()
    return {p.code for p in role.permissions}


async def role_rows(session, role_code: str) -> int:
    stmt = (
        select(func.count())
        .select_from(role_permissions)
        .join(Role, Role.id == role_permissions.c.role_id)
        .where(Role.code == role_code)
    )
    return (await session.execute(stmt)).scalar_one()


async def user_role_codes(session, username: str) -> set[str]:
    stmt = select(User).options(selectinload(User.roles)).where(User.username == username)
    user = (await session.execute(stmt)).scalar_one()
    return {r.code for r in user.roles}


async def table_names(factory) -> set[str]:
    async with factory() as session:
        rows = (await session.execute(text("SELECT name FROM sqlite_master WHERE type='table'"))).all()
    return {row[0] for row in rows}


def file_sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


# ---------------------------------------------------------------------------
# SD-01 ~ SD-02：全新库与幂等
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_sd01_fresh_db_seed(fresh_db):
    expected_tables = {
        "users", "roles", "permissions", "user_roles", "role_permissions",
        "model_providers", "models", "prompts", "prompt_versions",
        "knowledge_bases", "documents", "segments", "tools", "agents", "agent_versions",
    }
    actual_tables = await table_names(fresh_db)
    assert expected_tables <= actual_tables
    assert len(Base.metadata.tables) == 15

    async with fresh_db() as session:
        await sync_quiet(session)
        # 直接调用种子函数：生产实现内部深拷贝后再 pop，模块级定义不应被原地修改
        with contextlib.redirect_stdout(io.StringIO()):
            await init_data.seed_providers_and_models(session)
            await init_data.seed_prompts(session)
            await init_data.seed_knowledge(session)
            await init_data.seed_tools(session)
            await init_data.seed_agents(session)
        await session.commit()

    # 首次播种后即校验模块级定义完整（若进行原地 pop，此处会立即失败）
    assert all("documents" in kd for kd in init_data.KNOWLEDGE_DEFS), "KNOWLEDGE_DEFS 被原地 pop"
    assert all(
        all("segments" in d for d in kd["documents"]) for kd in init_data.KNOWLEDGE_DEFS
    ), "KNOWLEDGE_DEFS 的嵌套 documents 被原地 pop"
    assert all("model_idx" in ad for ad in init_data.AGENT_DEFS), "AGENT_DEFS 被原地 pop"

    async with fresh_db() as session:
        perms = (await session.execute(select(Permission))).scalars().all()
        assert len(perms) == 46
        assert {p.code for p in perms} == EXPECTED_SEED_CODES

        roles = (await session.execute(select(Role))).scalars().all()
        assert {"admin", "operator"} <= {r.code for r in roles}
        assert await role_codes(session, "admin") == {"*"}
        assert await role_rows(session, "admin") == 1
        assert await role_codes(session, "operator") == set(init_data.OPERATOR_PERMISSION_CODES)
        assert await role_rows(session, "operator") == 19

        admin = await get_user_by_username(session, "admin")
        operator = await get_user_by_username(session, "operator")
        assert admin is not None and operator is not None
        assert admin.is_superuser is True and admin.is_active is True
        assert operator.is_superuser is False and operator.is_active is True
        assert await user_role_codes(session, "admin") == {"admin"}
        assert await user_role_codes(session, "operator") == {"operator"}
        assert verify_password("123456", admin.hashed_password)
        assert verify_password("123456", operator.hashed_password)

        # 业务种子数据存在
        assert await count_rows(session, ModelProvider) == 5
        assert await count_rows(session, LLMModel) == 10
        assert await count_rows(session, Prompt) == 4
        assert await count_rows(session, PromptVersion) == 4
        assert await count_rows(session, KnowledgeBase) == 3
        assert await count_rows(session, Document) == 4
        assert await count_rows(session, Segment) == 8
        assert await count_rows(session, Tool) == 4
        assert await count_rows(session, Agent) == 4
        assert await count_rows(session, AgentVersion) == 4


@pytest.mark.asyncio
async def test_sd02_sync_rbac_is_idempotent(fresh_db):
    async with fresh_db() as session:
        await sync_quiet(session)
        await session.commit()

    async with fresh_db() as session:
        operator = await get_user_by_username(session, "operator")
        operator_hash_before = operator.hashed_password
        snapshot = {
            "permissions": await count_rows(session, Permission),
            "roles": await count_rows(session, Role),
            "role_permissions": (await session.execute(select(func.count()).select_from(role_permissions))).scalar_one(),
            "users": await count_rows(session, User),
            "admin_rows": await role_rows(session, "admin"),
            "operator_rows": await role_rows(session, "operator"),
        }

    async with fresh_db() as session:
        await sync_quiet(session)
        await session.commit()

    async with fresh_db() as session:
        assert await count_rows(session, Permission) == snapshot["permissions"] == 46
        assert await count_rows(session, Role) == snapshot["roles"] == 2
        assert (await session.execute(select(func.count()).select_from(role_permissions))).scalar_one() == snapshot["role_permissions"] == 20
        assert await count_rows(session, User) == snapshot["users"] == 2
        assert await role_rows(session, "admin") == snapshot["admin_rows"] == 1
        assert await role_rows(session, "operator") == snapshot["operator_rows"] == 19
        operator = await get_user_by_username(session, "operator")
        assert operator.hashed_password == operator_hash_before, "重复同步不得重置 operator 密码"


async def _seed_business_into(factory) -> None:
    """在一个全新库中执行一次业务演示种子（供应商/模型/知识库/工具/Agent）。"""
    async with factory() as session:
        with contextlib.redirect_stdout(io.StringIO()):
            await init_data.seed_providers_and_models(session)
            await init_data.seed_knowledge(session)
            await init_data.seed_tools(session)
            await init_data.seed_agents(session)
        await session.commit()


@pytest.mark.asyncio
async def test_sd12_repeated_business_seed_same_process_keeps_defs_and_data(tmp_path):
    """同一进程内对两个全新库连续播种：不抛 KeyError，数据正确，模块级定义不被原地修改。

    该用例同时覆盖 seed_knowledge（pop 顶层 documents 与嵌套 segments）与
    seed_agents（pop model_idx）的深拷贝修复。修复前第一轮会原地 pop 模块级定义，
    第二轮将抛 ``KeyError``（敏感性说明见测试报告）。
    """
    kd_keys_before = [tuple(kd.keys()) for kd in init_data.KNOWLEDGE_DEFS]
    kd_doc_keys_before = [[tuple(d.keys()) for d in kd["documents"]] for kd in init_data.KNOWLEDGE_DEFS]
    ad_keys_before = [tuple(ad.keys()) for ad in init_data.AGENT_DEFS]
    kd_len_before = len(init_data.KNOWLEDGE_DEFS)
    ad_len_before = len(init_data.AGENT_DEFS)

    snapshots: list[dict] = []
    for index in (1, 2):
        path = tmp_path / f"seed_run_{index}.db"
        engine = create_async_engine(f"sqlite+aiosqlite:///{path.as_posix()}", echo=False)
        try:
            async with engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
            # 连续两次播种都不得抛 KeyError
            await _seed_business_into(factory)

            async with factory() as session:
                counts = {
                    "providers": await count_rows(session, ModelProvider),
                    "models": await count_rows(session, LLMModel),
                    "knowledge_bases": await count_rows(session, KnowledgeBase),
                    "documents": await count_rows(session, Document),
                    "segments": await count_rows(session, Segment),
                    "tools": await count_rows(session, Tool),
                    "agents": await count_rows(session, Agent),
                    "agent_versions": await count_rows(session, AgentVersion),
                }
                kb_names = set((await session.execute(select(KnowledgeBase.name))).scalars().all())
                agent_rows = [
                    tuple(row) for row in (
                        await session.execute(select(Agent.name, Agent.model_id, Agent.version))
                    ).all()
                ]
            snapshots.append({
                **counts,
                "kb_names": kb_names,
                "agent_rows": sorted(agent_rows),
            })
        finally:
            await engine.dispose()

    expected_counts = {
        "providers": 5, "models": 10, "knowledge_bases": 3, "documents": 4,
        "segments": 8, "tools": 4, "agents": 4, "agent_versions": 4,
    }
    for snapshot in snapshots:
        assert {key: snapshot[key] for key in expected_counts} == expected_counts
        assert snapshot["kb_names"] == {"产品帮助中心", "公司规章制度", "技术知识库"}
        # Agent 关键字段：名称集合、绑定到有效模型、版本与定义一致
        assert [row[0] for row in snapshot["agent_rows"]] == sorted(ad["name"] for ad in init_data.AGENT_DEFS)
        assert all(row[1] is not None for row in snapshot["agent_rows"])
        assert {row[2] for row in snapshot["agent_rows"]} == {ad["version"] for ad in init_data.AGENT_DEFS}

    assert snapshots[0] == snapshots[1], "两次全新库播种结果应完全一致"

    # 模块级定义未被原地 pop（含嵌套键）
    assert [tuple(kd.keys()) for kd in init_data.KNOWLEDGE_DEFS] == kd_keys_before
    assert [[tuple(d.keys()) for d in kd["documents"]] for kd in init_data.KNOWLEDGE_DEFS] == kd_doc_keys_before
    assert [tuple(ad.keys()) for ad in init_data.AGENT_DEFS] == ad_keys_before
    assert len(init_data.KNOWLEDGE_DEFS) == kd_len_before
    assert len(init_data.AGENT_DEFS) == ad_len_before


# ---------------------------------------------------------------------------
# 旧库模拟（旧 12 条权限 + 旧绑定 + 已有业务数据 + 旧 admin）
# ---------------------------------------------------------------------------

async def prepare_legacy_db(factory) -> dict:
    async with factory() as session:
        perms = [Permission(code=c, name=f"旧权限 {c}", description="legacy") for c in OLD_PERMISSION_CODES]
        session.add_all(perms)
        await session.flush()
        perm_by_code = {p.code: p for p in perms}

        admin_role = Role(
            code="admin", name="管理员", description="系统管理员，拥有全部权限",
            permissions=list(perms),
        )
        operator_role = Role(
            code="operator", name="运营人员", description="日常业务操作人员",
            permissions=[perm_by_code[c] for c in ("user:list", "role:list", "permission:list")],
        )
        session.add_all([admin_role, operator_role])
        await session.flush()

        admin = User(
            username="admin", email="admin@example.com",
            hashed_password=hash_password("oldpass"),
            is_superuser=True, is_active=True, roles=[admin_role],
        )
        session.add(admin)
        await session.flush()

        provider = ModelProvider(
            name="旧供应商", type="openai", status="connected",
            endpoint="https://old.example.com", description="legacy",
        )
        session.add(provider)
        await session.flush()
        model = LLMModel(
            name="旧模型", model_id="old-model", provider_id=provider.id,
            capabilities="streaming", context_length=4096, status="available",
            input_price=1, output_price=1, currency="USD", is_default=False,
        )
        session.add(model)
        await session.flush()
        prompt = Prompt(
            name="旧Prompt", description="legacy", category="general", tags=[],
            content="hi", variables=[], version="v1.0", status="draft", created_by="admin",
        )
        kb = KnowledgeBase(
            name="旧知识库", description="legacy", status="empty",
            document_count=0, segment_count=0, created_by="admin",
        )
        tool = Tool(
            name="旧工具", description="legacy", type="builtin", status="disabled",
            config={}, created_by="admin",
        )
        agent = Agent(
            name="旧Agent", description="legacy", type="conversation", status="draft",
            model_id=model.id, config={}, version="v0.1", created_by="admin",
        )
        session.add_all([prompt, kb, tool, agent])
        await session.commit()
        return {"provider_id": provider.id, "model_id": model.id, "agent_id": agent.id}


async def business_counts(session) -> dict[str, int]:
    return {
        "providers": await count_rows(session, ModelProvider),
        "models": await count_rows(session, LLMModel),
        "prompts": await count_rows(session, Prompt),
        "knowledge_bases": await count_rows(session, KnowledgeBase),
        "tools": await count_rows(session, Tool),
        "agents": await count_rows(session, Agent),
    }


@pytest.mark.asyncio
async def test_sd03_legacy_db_upgrade(fresh_db):
    await prepare_legacy_db(fresh_db)
    async with fresh_db() as session:
        before_counts = await business_counts(session)

    async with fresh_db() as session:
        await sync_quiet(session)
        await session.commit()

    async with fresh_db() as session:
        perm_codes = {p.code for p in (await session.execute(select(Permission))).scalars().all()}
        # 46 条新权限全部补齐，旧统配权限行保留（不删除）
        assert EXPECTED_SEED_CODES <= perm_codes
        assert set(OLD_LEGACY_ONLY_CODES) <= perm_codes
        assert len(perm_codes) == 46 + 5, f"旧库同步后应保留 5 条旧通配权限，实际 {len(perm_codes)}"

        assert await role_codes(session, "admin") == {"*"}
        assert await role_rows(session, "admin") == 1
        assert await role_codes(session, "operator") == set(init_data.OPERATOR_PERMISSION_CODES)
        assert await role_rows(session, "operator") == 19

        assert await business_counts(session) == before_counts, "同步 RBAC 不得改变业务表数据"

        operator = await get_user_by_username(session, "operator")
        assert operator is not None, "旧库升级应新增 operator 演示账号"
        assert operator.is_superuser is False and operator.is_active is True
        assert verify_password("123456", operator.hashed_password)
        assert await user_role_codes(session, "operator") == {"operator"}

        admin = await get_user_by_username(session, "admin")
        assert admin is not None and admin.is_superuser is True and admin.is_active is True
        assert verify_password("oldpass", admin.hashed_password), "已有 admin 密码不得被重置"


@pytest.mark.asyncio
async def test_sd04_legacy_db_operator_login_and_me_permissions(fresh_db):
    await prepare_legacy_db(fresh_db)
    async with fresh_db() as session:
        await sync_quiet(session)
        await session.commit()

    redis = fakeredis.aioredis.FakeRedis(decode_responses=True)
    app = create_app()
    try:
        async with make_client(app, fresh_db, redis) as client:
            await redis.set("captcha:login-key", "ABCD", ex=300)
            resp = await client.post(
                "/api/v1/auth/login",
                json={"username": "operator", "password": "123456", "captcha_key": "login-key", "captcha_code": "ABCD"},
            )
            assert resp.status_code == 200
            body = resp.json()
            assert body["code"] == 200, body
            token = body["data"]["access_token"]

            me = await client.get("/api/v1/users/me", headers={"Authorization": f"Bearer {token}"})
            assert me.status_code == 200
            me_body = me.json()
            assert me_body["code"] == 200
            data = me_body["data"]
            assert data["username"] == "operator"
            assert data["is_superuser"] is False
            assert data["permissions"] == sorted(init_data.OPERATOR_PERMISSION_CODES)
            assert [r["code"] for r in data["roles"]] == ["operator"]
    finally:
        await redis.aclose()


# ---------------------------------------------------------------------------
# SD-05 ~ SD-07：账号保障、自定义角色隔离、内置角色绑定覆盖
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_sd05_existing_admin_is_repaired_without_password_reset(fresh_db):
    async with fresh_db() as session:
        session.add(User(
            username="admin", email="old-admin@example.com",
            hashed_password=hash_password("custom-secret"),
            is_superuser=False, is_active=False,
        ))
        await session.commit()

    async with fresh_db() as session:
        await sync_quiet(session)
        await session.commit()

    async with fresh_db() as session:
        admin = await get_user_by_username(session, "admin")
        assert admin.is_superuser is True
        assert admin.is_active is True
        assert await user_role_codes(session, "admin") == {"admin"}
        assert admin.email == "old-admin@example.com"
        assert verify_password("custom-secret", admin.hashed_password), "不得重置已有 admin 密码"

    async with fresh_db() as session:
        # 再次同步保持幂等（admin + operator 两个内置账号，不重复创建）
        await sync_quiet(session)
        await session.commit()
        assert await count_rows(session, User) == 2
        admin_again = await get_user_by_username(session, "admin")
        assert verify_password("custom-secret", admin_again.hashed_password)


@pytest.mark.asyncio
async def test_sd06_custom_role_isolation(fresh_db):
    async with fresh_db() as session:
        await sync_quiet(session)
        await session.commit()

    async with fresh_db() as session:
        custom_perm = Permission(code="custom:foo", name="自定义权限", description="custom")
        session.add(custom_perm)
        await session.flush()
        custom_role = Role(code="custom_role", name="自定义角色", description="custom", permissions=[custom_perm])
        session.add(custom_role)
        await session.flush()
        custom_user = User(
            username="custom_user", email="custom_user@example.com",
            hashed_password=hash_password("123456"), is_superuser=False, is_active=True,
            roles=[custom_role],
        )
        session.add(custom_user)
        await session.commit()

    async with fresh_db() as session:
        await sync_quiet(session)
        await session.commit()

    async with fresh_db() as session:
        assert await role_codes(session, "custom_role") == {"custom:foo"}
        assert await user_role_codes(session, "custom_user") == {"custom_role"}
        assert await role_rows(session, "custom_role") == 1
        assert await role_codes(session, "admin") == {"*"}
        assert await role_codes(session, "operator") == set(init_data.OPERATOR_PERMISSION_CODES)
        assert await get_user_by_username(session, "custom_user") is not None


@pytest.mark.asyncio
async def test_sd07_builtin_role_bindings_are_reset(fresh_db):
    async with fresh_db() as session:
        await sync_quiet(session)
        await session.commit()

    async with fresh_db() as session:
        # 人为篡改内置角色绑定
        operator_role = (
            await session.execute(select(Role).options(selectinload(Role.permissions)).where(Role.code == "operator"))
        ).scalar_one()
        agent_delete = (await session.execute(select(Permission).where(Permission.code == "agent:delete"))).scalar_one()
        operator_role.permissions.append(agent_delete)

        admin_role = (
            await session.execute(select(Role).options(selectinload(Role.permissions)).where(Role.code == "admin"))
        ).scalar_one()
        agent_list = (await session.execute(select(Permission).where(Permission.code == "agent:list"))).scalar_one()
        admin_role.permissions.append(agent_list)
        await session.commit()

    async with fresh_db() as session:
        await sync_quiet(session)
        await session.commit()

    async with fresh_db() as session:
        assert await role_codes(session, "operator") == set(init_data.OPERATOR_PERMISSION_CODES)
        assert "agent:delete" not in await role_codes(session, "operator")
        assert await role_rows(session, "operator") == 19
        assert await role_codes(session, "admin") == {"*"}
        assert await role_rows(session, "admin") == 1


# ---------------------------------------------------------------------------
# SD-08 ~ SD-09：bootstrap_db 情况 2 / 情况 3 调用序列
# ---------------------------------------------------------------------------

def _make_bootstrap_db(path: Path, *, with_alembic: bool, with_user_row: bool) -> None:
    conn = sqlite3.connect(path)
    try:
        if with_user_row:
            conn.execute("CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT)")
            conn.execute("INSERT INTO users (username) VALUES ('existing')")
        if with_alembic:
            conn.execute("CREATE TABLE alembic_version (version_num VARCHAR(32))")
            conn.execute("INSERT INTO alembic_version VALUES ('oldrev')")
        conn.commit()
    finally:
        conn.close()


def _patch_bootstrap(monkeypatch, db_file: Path, upgrade_returncode: int = 0, fail_init_data: bool = False):
    calls: list[tuple[str, ...]] = []

    def fake_run(*args, check=True, **kwargs):
        calls.append(tuple(args))
        if fail_init_data and tuple(args) == ("init_data.py",):
            raise subprocess.CalledProcessError(returncode=1, cmd=list(args))
        if "upgrade" in args:
            if check and upgrade_returncode != 0:
                raise subprocess.CalledProcessError(returncode=upgrade_returncode, cmd=list(args))
            return subprocess.CompletedProcess(args=list(args), returncode=upgrade_returncode)
        return subprocess.CompletedProcess(args=list(args), returncode=0)

    monkeypatch.setattr(bootstrap_db, "DB_FILE", db_file)
    monkeypatch.setattr(bootstrap_db, "ROOT", db_file.parent)
    monkeypatch.setattr(bootstrap_db, "run", fake_run)
    return calls


def test_sd08_bootstrap_missing_alembic_with_data_calls_stamp_then_init(tmp_path, monkeypatch):
    db_file = tmp_path / "chenguang.db"
    _make_bootstrap_db(db_file, with_alembic=False, with_user_row=True)
    calls = _patch_bootstrap(monkeypatch, db_file)

    assert bootstrap_db.main() == 0
    assert calls == [("-m", "alembic", "stamp", "head"), ("init_data.py",)]


def test_sd08_bootstrap_missing_alembic_without_data_rebuilds_fresh(tmp_path, monkeypatch):
    db_file = tmp_path / "chenguang.db"
    _make_bootstrap_db(db_file, with_alembic=False, with_user_row=False)
    calls = _patch_bootstrap(monkeypatch, db_file)

    assert bootstrap_db.main() == 0
    assert calls == [("init_data.py",), ("-m", "alembic", "stamp", "head")]


def test_sd08_bootstrap_fresh_when_db_file_missing(tmp_path, monkeypatch):
    db_file = tmp_path / "chenguang.db"
    calls = _patch_bootstrap(monkeypatch, db_file)

    assert bootstrap_db.main() == 0
    assert calls == [("init_data.py",), ("-m", "alembic", "stamp", "head")]


def test_sd09_bootstrap_upgrade_success_calls_init_data(tmp_path, monkeypatch):
    db_file = tmp_path / "chenguang.db"
    _make_bootstrap_db(db_file, with_alembic=True, with_user_row=True)
    calls = _patch_bootstrap(monkeypatch, db_file, upgrade_returncode=0)

    assert bootstrap_db.main() == 0
    assert calls == [("-m", "alembic", "upgrade", "head"), ("init_data.py",)]


def test_sd09_bootstrap_upgrade_failure_backs_up_and_rebuilds(tmp_path, monkeypatch):
    db_file = tmp_path / "chenguang.db"
    _make_bootstrap_db(db_file, with_alembic=True, with_user_row=True)
    calls = _patch_bootstrap(monkeypatch, db_file, upgrade_returncode=1)

    assert bootstrap_db.main() == 0
    # 迁移失败：备份旧库 → 重建（init_data + stamp），不执行成功路径的 init_data 同步
    assert calls == [("-m", "alembic", "upgrade", "head"), ("init_data.py",), ("-m", "alembic", "stamp", "head")]
    backups = list(tmp_path.glob("chenguang.db.bak_*"))
    assert len(backups) == 1


def test_sd09_bootstrap_init_data_failure_propagates_in_upgrade_path(tmp_path, monkeypatch):
    """情况 3：alembic 升级成功后 init_data.py 失败 → CalledProcessError 向上传播（不静默成功）。"""
    db_file = tmp_path / "chenguang.db"
    _make_bootstrap_db(db_file, with_alembic=True, with_user_row=True)
    calls = _patch_bootstrap(monkeypatch, db_file, fail_init_data=True)

    with pytest.raises(subprocess.CalledProcessError) as exc_info:
        bootstrap_db.main()
    assert exc_info.value.returncode == 1
    assert calls == [("-m", "alembic", "upgrade", "head"), ("init_data.py",)]


def test_sd08_bootstrap_init_data_failure_propagates_in_missing_alembic_path(tmp_path, monkeypatch):
    """情况 2（已有业务数据）：stamp 成功后 init_data.py 失败 → CalledProcessError 向上传播。"""
    db_file = tmp_path / "chenguang.db"
    _make_bootstrap_db(db_file, with_alembic=False, with_user_row=True)
    calls = _patch_bootstrap(monkeypatch, db_file, fail_init_data=True)

    with pytest.raises(subprocess.CalledProcessError) as exc_info:
        bootstrap_db.main()
    assert exc_info.value.returncode == 1
    assert calls == [("-m", "alembic", "stamp", "head"), ("init_data.py",)]


def test_bootstrap_cli_entry_exits_non_zero_when_init_data_fails(tmp_path, monkeypatch):
    """脚本入口（__main__）在 init_data.py 失败时输出错误并以非零状态码退出。

    将 bootstrap_db.py 复制到临时目录执行（其 ROOT 指向临时目录），并 monkeypatch
    subprocess.run，确保不接触项目根 chenguang.db 且不启动真实子进程。
    """
    import runpy

    script = tmp_path / "bootstrap_db.py"
    script.write_bytes((ROOT / "bootstrap_db.py").read_bytes())
    db_file = tmp_path / "chenguang.db"
    _make_bootstrap_db(db_file, with_alembic=True, with_user_row=True)

    calls: list[tuple[str, ...]] = []

    def fake_subprocess_run(args, check=False, **kwargs):
        calls.append(tuple(args))
        if "init_data.py" in args:
            raise subprocess.CalledProcessError(returncode=1, cmd=args)
        return subprocess.CompletedProcess(args=args, returncode=0)

    monkeypatch.setattr(subprocess, "run", fake_subprocess_run)

    stdout = io.StringIO()
    stderr = io.StringIO()
    with pytest.raises(SystemExit) as exc_info, \
            contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
        runpy.run_path(str(script), run_name="__main__")

    assert exc_info.value.code == 1
    assert "命令执行失败" in stderr.getvalue()
    assert any("init_data.py" in c for c in calls)


# ---------------------------------------------------------------------------
# SD-11：孤儿关联行与子记录清理（init_data.main() 在 sync_rbac 之前调用独立的 cleanup_orphans）
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_sd11_sync_rbac_cleans_orphan_rows_without_touching_valid_data(fresh_db):
    """启动序列先执行 cleanup_orphans 再执行 sync_rbac；本测试按此顺序显式调用，验证孤儿关联/子记录被清理且合法业务与 RBAC 数据保持不变。"""
    async with fresh_db() as session:
        await sync_quiet(session)
        await session.commit()

    # 先构造一整套合法业务数据（供应商/模型/Prompt+版本/知识库+文档+分段/工具/Agent+版本）
    async with fresh_db() as session:
        valid = await seed_business_data(session)
        await session.commit()

    async with fresh_db() as session:
        admin_role = (await session.execute(select(Role).where(Role.code == "admin"))).scalar_one()
        admin_user = await get_user_by_username(session, "admin")
        some_perm = (await session.execute(select(Permission).limit(1))).scalar_one()
        admin_role_id, admin_user_id, some_perm_id = admin_role.id, admin_user.id, some_perm.id

        # 无外键约束（fresh_db 未开启 PRAGMA）时直接写入孤儿数据
        await session.execute(sa_insert(user_roles).values(user_id=999999, role_id=admin_role_id))
        await session.execute(sa_insert(user_roles).values(user_id=admin_user_id, role_id=999999))
        await session.execute(
            sa_insert(role_permissions).values(role_id=999999, permission_id=some_perm_id)
        )
        await session.execute(
            sa_insert(role_permissions).values(role_id=admin_role_id, permission_id=999999)
        )
        session.add_all([
            PromptVersion(prompt_id=999999, version="v9", content="orphan"),
            AgentVersion(agent_id=999999, version="v9", config={}),
            Document(knowledge_base_id=999999, file_name="orphan.md", file_type="md"),
            Segment(knowledge_base_id=999999, document_id=999999, position=1, content="orphan"),
            LLMModel(name="孤儿模型", model_id=unique_name("orphan-model"), provider_id=999999),
            Agent(name="孤儿 Agent", type="conversation", model_id=999999, config={}),
        ])
        await session.commit()

    # main() 的启动序列：先 cleanup_orphans，再 sync_rbac
    async with fresh_db() as session:
        with contextlib.redirect_stdout(io.StringIO()):
            cleanup_counts = await init_data.cleanup_orphans(session)
            await init_data.sync_rbac(session)
        await session.commit()

    async with fresh_db() as session:
        # 关联表孤儿行被清理
        assert (
            await session.execute(
                select(func.count()).select_from(user_roles).where(
                    (user_roles.c.user_id == 999999) | (user_roles.c.role_id == 999999)
                )
            )
        ).scalar_one() == 0
        assert (
            await session.execute(
                select(func.count()).select_from(role_permissions).where(
                    (role_permissions.c.role_id == 999999) | (role_permissions.c.permission_id == 999999)
                )
            )
        ).scalar_one() == 0

        # 子记录孤儿被清理
        assert (
            await session.execute(
                select(func.count()).select_from(PromptVersion).where(PromptVersion.prompt_id == 999999)
            )
        ).scalar_one() == 0
        assert (
            await session.execute(
                select(func.count()).select_from(AgentVersion).where(AgentVersion.agent_id == 999999)
            )
        ).scalar_one() == 0
        assert (
            await session.execute(
                select(func.count()).select_from(Document).where(Document.knowledge_base_id == 999999)
            )
        ).scalar_one() == 0
        assert (
            await session.execute(
                select(func.count()).select_from(Segment).where(Segment.knowledge_base_id == 999999)
            )
        ).scalar_one() == 0
        assert (
            await session.execute(
                select(func.count()).select_from(LLMModel).where(LLMModel.provider_id == 999999)
            )
        ).scalar_one() == 0

        # agents.model_id 指向不存在模型 → 置 NULL，Agent 行本身保留
        orphan_agent = (
            await session.execute(select(Agent).where(Agent.name == "孤儿 Agent"))
        ).scalar_one()
        assert orphan_agent.model_id is None

        # 各类孤儿行均被清理（逐类计数，而不是只验证最终删除结果）
        assert cleanup_counts == {
            "role_permissions": 2,
            "user_roles": 2,
            "prompt_versions": 1,
            "agent_versions": 1,
            "documents": 1,
            "segments": 1,
            "models": 1,
            "agents_model_null": 1,
        }, cleanup_counts

        # 合法业务数据全部保留（供应商/模型/Agent/知识库/文档/分段/Prompt/版本/工具）
        assert await session.get(ModelProvider, valid["provider_id"]) is not None
        assert await session.get(LLMModel, valid["model_id"]) is not None
        valid_agent = await session.get(Agent, valid["agent_id"])
        assert valid_agent is not None
        assert valid_agent.model_id == valid["model_id"], "合法 Agent 的模型绑定不得被清空"
        assert await session.get(KnowledgeBase, valid["kb_id"]) is not None
        assert await session.get(Document, valid["doc_id"]) is not None
        assert await session.get(Segment, valid["seg_id"]) is not None
        assert await session.get(Segment, valid["seg2_id"]) is not None
        assert await session.get(Prompt, valid["prompt_id"]) is not None
        assert await session.get(PromptVersion, valid["prompt_version_id"]) is not None
        assert await session.get(AgentVersion, valid["agent_version_id"]) is not None
        assert await session.get(Tool, valid["tool_id"]) is not None

        # 合法 RBAC 数据不受影响
        assert await count_rows(session, Permission) == 46
        assert await role_codes(session, "admin") == {"*"}
        assert await role_codes(session, "operator") == set(init_data.OPERATOR_PERMISSION_CODES)
        assert await get_user_by_username(session, "admin") is not None
        assert await get_user_by_username(session, "operator") is not None


# ---------------------------------------------------------------------------
# SD-10：种子清单与权限矩阵一致性
# ---------------------------------------------------------------------------

def test_sd10_seed_list_and_matrix_consistency():
    from test.test_route_coverage import EXPECTED_PERMISSIONS

    codes = [code for code, _, _ in init_data.PERMISSION_DEFS]
    assert len(codes) == 46
    assert len(set(codes)) == 46

    prefixes = {
        "user": 5, "role": 5, "permission": 4,
        "provider": 5, "model": 4, "prompt": 5,
        "knowledge": 6, "tool": 5, "agent": 6,
    }
    for prefix, expected_count in prefixes.items():
        assert sum(1 for c in codes if c.startswith(f"{prefix}:")) == expected_count, prefix
    assert "*" in codes

    operator_codes = init_data.OPERATOR_PERMISSION_CODES
    assert len(operator_codes) == 19
    assert len(set(operator_codes)) == 19
    assert set(operator_codes) <= set(codes)
    assert not any(c.endswith(":delete") for c in operator_codes)
    assert not any(c.startswith(("user:", "role:", "permission:")) for c in operator_codes)
    assert "agent:create" in operator_codes and "agent:delete" not in operator_codes

    matrix_codes = {c for c in EXPECTED_PERMISSIONS.values() if c is not None}
    assert matrix_codes <= set(codes)


# ---------------------------------------------------------------------------
# T-01：测试不触碰项目根 chenguang.db
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_t01_tests_do_not_touch_root_chenguang_db(client, admin, db_engine):
    before = file_sha256(REAL_DB) if REAL_DB.exists() else None

    resp = await client.post(
        "/api/v1/permissions",
        headers=admin["headers"],
        json={"code": unique_name("t01:probe"), "name": "T01 探针", "description": "isolation probe"},
    )
    assert resp.status_code == 200 and resp.json()["code"] == 200
    resp2 = await client.get("/api/v1/permissions/", headers=admin["headers"])
    assert resp2.status_code == 200

    after = file_sha256(REAL_DB) if REAL_DB.exists() else None
    assert before == after, "测试读写影响了项目根 chenguang.db"
    assert Path(str(db_engine.url.database)).resolve() != REAL_DB.resolve()


# ---------------------------------------------------------------------------
# 生产引擎 PRAGMA 防回归：SQLite 每条连接必须外键开启
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_production_engine_enables_sqlite_foreign_keys():
    """直接断言生产 ``src.infra.database.engine`` 的连接启用 ``PRAGMA foreign_keys=ON``。

    该用例只读取 PRAGMA（不写任何表），用于防止连接事件注册被误删导致级联语义失效。
    根库文件不存在时跳过：``connect()`` 会创建空 SQLite 文件，破坏会话级
    ``guard_real_database`` 的哈希校验。
    """
    from sqlalchemy.engine import make_url

    from src.core.config import get_settings
    from src.infra.database import engine as production_engine

    database_url = get_settings().DATABASE_URL
    if not database_url.startswith("sqlite"):
        pytest.skip("当前 DATABASE_URL 不是 SQLite，跳过 PRAGMA 外键断言")

    # 建立连接之前先确认目标文件已存在；相对路径按仓库根解析。
    database_path = make_url(database_url).database
    if not database_path or database_path == ":memory:":
        pytest.skip("SQLite 内存库或缺少文件路径，跳过生产 engine PRAGMA 检查")
    db_file = Path(database_path)
    if not db_file.is_absolute():
        db_file = (ROOT / db_file).resolve()
    if not db_file.exists() or not REAL_DB.exists():
        pytest.skip("根库不存在，跳过生产 engine PRAGMA 检查")

    async with production_engine.connect() as conn:
        foreign_keys = (await conn.exec_driver_sql("PRAGMA foreign_keys")).scalar_one()
    assert foreign_keys == 1, "生产 SQLite 连接未开启外键约束（PRAGMA foreign_keys != 1）"
