"""pytest 公共夹具：临时 SQLite 隔离库、fakeredis、测试客户端与种子账号。

隔离原则：
- 会话开始时用临时 SQLite 文件建表并执行 `init_data.sync_rbac`，生成模板库；
- 每个测试把模板库复制到自己的 tmp_path，得到完全独立的测试库；
- 通过 `app.dependency_overrides[get_db]` 注入测试会话，绝不连接项目根 `chenguang.db`；
- fakeredis 使用每个测试独立的新实例，并覆盖 `get_redis_client` 依赖；
- 使用 httpx.ASGITransport，不触发 lifespan（不连接 MinIO）；
- 会话结束时校验 `chenguang.db` 哈希不变（用例 T-01）。
"""
from __future__ import annotations

import asyncio
import contextlib
import hashlib
import io
import shutil
from pathlib import Path

import fakeredis.aioredis
import pytest
import pytest_asyncio
from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

import init_data
from src.core.base_model import Base
from src.infra import redis_cache
from src.main import create_app
from test.helpers import (
    auth_headers,
    create_actor,
    get_user_by_username,
    make_client,
    seed_business_data,
    unique_name,
)

ROOT = Path(__file__).resolve().parents[1]
REAL_DB = ROOT / "chenguang.db"


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


# ---------------------------------------------------------------------------
# T-01：会话级守护，确保测试不触碰项目根数据库
# ---------------------------------------------------------------------------

@pytest.fixture(scope="session", autouse=True)
def guard_real_database():
    before = _sha256(REAL_DB) if REAL_DB.exists() else None
    yield
    after = _sha256(REAL_DB) if REAL_DB.exists() else None
    assert before == after, "测试修改了项目根 chenguang.db（违反测试隔离约束）"


# ---------------------------------------------------------------------------
# 模板库：建表 + RBAC 种子（会话级，只做一次）
# ---------------------------------------------------------------------------

async def _init_template_db(path: Path) -> None:
    engine = create_async_engine(f"sqlite+aiosqlite:///{path.as_posix()}", echo=False)
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
        async with factory() as session:
            with contextlib.redirect_stdout(io.StringIO()):
                await init_data.sync_rbac(session)
            await session.commit()
    finally:
        await engine.dispose()


@pytest.fixture(scope="session")
def template_db_file(tmp_path_factory) -> Path:
    path = tmp_path_factory.mktemp("rbac_template") / "template.db"
    asyncio.run(_init_template_db(path))
    return path


# ---------------------------------------------------------------------------
# 每测试独立的测试库
# ---------------------------------------------------------------------------

@pytest_asyncio.fixture
async def db_engine(template_db_file: Path, tmp_path: Path):
    db_file = tmp_path / "test.db"
    shutil.copyfile(template_db_file, db_file)
    engine = create_async_engine(f"sqlite+aiosqlite:///{db_file.as_posix()}", echo=False)
    try:
        yield engine
    finally:
        await engine.dispose()


@pytest_asyncio.fixture
async def session_factory(db_engine):
    return async_sessionmaker(db_engine, class_=AsyncSession, expire_on_commit=False)


@pytest_asyncio.fixture
async def fk_session_factory(template_db_file: Path, tmp_path: Path):
    """启用 PRAGMA foreign_keys=ON 的独立测试库，用于验证数据库级联行为。"""
    db_file = tmp_path / "test_fk.db"
    shutil.copyfile(template_db_file, db_file)
    engine = create_async_engine(f"sqlite+aiosqlite:///{db_file.as_posix()}", echo=False)

    @event.listens_for(engine.sync_engine, "connect")
    def _enable_sqlite_fk(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    try:
        yield factory
    finally:
        await engine.dispose()


@pytest.fixture
def app():
    """每个测试全新的 FastAPI 应用实例（不触发 lifespan）。"""
    return create_app()


@pytest_asyncio.fixture
async def fake_redis():
    client = fakeredis.aioredis.FakeRedis(decode_responses=True)
    await client.flushall()
    try:
        yield client
    finally:
        await client.flushall()
        await client.aclose()


@pytest_asyncio.fixture
async def client(app, session_factory, fake_redis):
    async with make_client(app, session_factory, fake_redis) as c:
        try:
            yield c
        finally:
            # 附加清理：覆盖之外若仍有代码访问模块级 fakeredis，也不留下脏数据
            await redis_cache._redis_client.flushall()


# ---------------------------------------------------------------------------
# 种子账号（admin / operator）与无权限用户
# ---------------------------------------------------------------------------

@pytest_asyncio.fixture
async def admin(session_factory):
    async with session_factory() as session:
        user = await get_user_by_username(session, "admin")
        assert user is not None, "模板库缺少 admin 种子账号"
        return {"id": user.id, "username": user.username, "headers": auth_headers(user)}


@pytest_asyncio.fixture
async def operator(session_factory):
    async with session_factory() as session:
        user = await get_user_by_username(session, "operator")
        assert user is not None, "模板库缺少 operator 种子账号"
        return {"id": user.id, "username": user.username, "headers": auth_headers(user)}


@pytest_asyncio.fixture
async def outsider(session_factory):
    """自定义角色仅含 `unrelated:probe`（与所有矩阵权限码不匹配）的登录用户。"""
    return await create_actor(session_factory, ["unrelated:probe"], username=unique_name("outsider"))


@pytest_asyncio.fixture
async def business(session_factory):
    """最小业务演示数据（供应商/模型/Prompt/知识库/文档/分段/工具/Agent）。"""
    async with session_factory() as session:
        data = await seed_business_data(session)
        await session.commit()
    return data
