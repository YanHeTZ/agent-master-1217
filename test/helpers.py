"""测试辅助工具：构造用户/角色/权限、签发 token、封装测试客户端与业务演示数据。

所有辅助函数只用于测试，不修改生产代码。
"""
from __future__ import annotations

import contextlib
import io
import uuid
from typing import Any

from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.infra.database import get_db
from src.infra.redis_cache import get_redis_client
from src.modules.agent.model import Agent, AgentVersion
from src.modules.knowledge.model import Document, KnowledgeBase, Segment
from src.modules.model.model import LLMModel
from src.modules.permission.model import Permission
from src.modules.prompt.model import Prompt, PromptVersion
from src.modules.provider.model import ModelProvider
from src.modules.role.model import Role
from src.modules.tool.model import Tool
from src.modules.user.model import User
from src.utils.jwt_utils import encode_jwt
from src.utils.password_utils import hash_password

TEST_PASSWORD = "123456"
# bcrypt 计算较慢，测试用户共用同一密码哈希（明文均为 123456）
TEST_PASSWORD_HASH = hash_password(TEST_PASSWORD)


def unique_name(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:8]}"


# ---------------------------------------------------------------------------
# Token / Header 辅助
# ---------------------------------------------------------------------------

def token_for(user: User | int) -> str:
    """为指定用户签发 30 分钟有效的 JWT（沿用生产 encode_jwt）。"""
    user_id = user.id if isinstance(user, User) else user
    with contextlib.redirect_stdout(io.StringIO()):
        return encode_jwt({"sub": str(user_id), "username": "test", "email": "test@example.com"})


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def auth_headers(user: User | int) -> dict[str, str]:
    return bearer(token_for(user))


# ---------------------------------------------------------------------------
# 数据库构造辅助
# ---------------------------------------------------------------------------

async def get_user_by_username(session: AsyncSession, username: str) -> User | None:
    stmt = select(User).where(User.username == username)
    return (await session.execute(stmt)).scalar_one_or_none()


async def get_permission_by_code(session: AsyncSession, code: str) -> Permission | None:
    stmt = select(Permission).where(Permission.code == code)
    return (await session.execute(stmt)).scalar_one_or_none()


async def get_or_create_permission(session: AsyncSession, code: str) -> Permission:
    permission = await get_permission_by_code(session, code)
    if permission is None:
        permission = Permission(code=code, name=f"测试权限 {code}", description="测试辅助创建")
        session.add(permission)
        await session.flush()
    return permission


async def create_role_with_permissions(
    session: AsyncSession,
    codes: list[str],
    *,
    code: str | None = None,
    name: str | None = None,
    description: str = "测试角色",
) -> Role:
    permissions = [await get_or_create_permission(session, c) for c in codes]
    role = Role(
        code=code or unique_name("role"),
        name=name or "测试角色",
        description=description,
        permissions=permissions,
    )
    session.add(role)
    await session.flush()
    return role


async def create_user(
    session: AsyncSession,
    username: str | None = None,
    *,
    email: str | None = None,
    password_hash: str = TEST_PASSWORD_HASH,
    is_superuser: bool = False,
    is_active: bool = True,
    roles: list[Role] | None = None,
) -> User:
    username = username or unique_name("user")
    user = User(
        username=username,
        email=email or f"{username}@example.com",
        hashed_password=password_hash,
        is_superuser=is_superuser,
        is_active=is_active,
    )
    user.roles = list(roles or [])
    session.add(user)
    await session.flush()
    return user


async def create_actor(
    session_factory,
    codes: list[str] | None,
    *,
    username: str | None = None,
    is_superuser: bool = False,
    is_active: bool = True,
    with_role: bool = True,
) -> dict[str, Any]:
    """创建一个测试用户（默认绑定仅含指定权限码的自定义角色）并返回 id/token/角色信息。"""
    username = username or unique_name("actor")
    async with session_factory() as session:
        role: Role | None = None
        if with_role:
            role = await create_role_with_permissions(session, list(codes or []))
        user = await create_user(
            session,
            username,
            is_superuser=is_superuser,
            is_active=is_active,
            roles=[role] if role is not None else [],
        )
        await session.commit()
        return {
            "id": user.id,
            "username": user.username,
            "headers": auth_headers(user),
            "role_id": role.id if role is not None else None,
            "role_code": role.code if role is not None else None,
        }


# ---------------------------------------------------------------------------
# 测试客户端
# ---------------------------------------------------------------------------

@contextlib.asynccontextmanager
async def make_client(app, session_factory, redis_client=None):
    """构造绑定到隔离数据库（与可选 fakeredis）的 httpx 异步客户端。"""

    async def override_get_db():
        async with session_factory() as session:
            try:
                yield session
                await session.commit()
            except Exception:
                await session.rollback()
                raise

    app.dependency_overrides[get_db] = override_get_db
    if redis_client is not None:
        async def override_redis():
            return redis_client

        app.dependency_overrides[get_redis_client] = override_redis

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        try:
            yield client
        finally:
            app.dependency_overrides.clear()


# ---------------------------------------------------------------------------
# 业务演示数据（各业务模块测试共用，避免依赖外部服务）
# ---------------------------------------------------------------------------

async def seed_business_data(session: AsyncSession) -> dict[str, Any]:
    """写入最小业务数据：供应商、模型、Prompt+版本、知识库+文档+分段、工具、Agent+版本。"""
    from datetime import datetime

    now = datetime.now()

    provider = ModelProvider(
        name="OpenAI",
        type="openai",
        status="disconnected",
        endpoint="https://api.openai.com/v1",
        api_key="sk-fixture-secret",
        description="测试供应商",
    )
    session.add(provider)
    await session.flush()

    model = LLMModel(
        name="GPT-4o",
        model_id="gpt-4o-fixture",
        provider_id=provider.id,
        capabilities="function_call,vision",
        context_length=128000,
        status="available",
        input_price=5.0,
        output_price=15.0,
        currency="USD",
        is_default=True,
        description="测试模型",
    )
    session.add(model)
    await session.flush()

    prompt = Prompt(
        name="测试 Prompt",
        description="测试用 Prompt",
        category="general",
        tags=["tag1"],
        content="Hello {{name}}",
        variables=[{"name": "name", "type": "string", "description": "名称"}],
        version="v0.1",
        status="draft",
        created_by="admin",
    )
    session.add(prompt)
    await session.flush()
    prompt_version = PromptVersion(
        prompt_id=prompt.id,
        version="v0.1",
        content=prompt.content,
        changelog="初始版本",
        is_current=True,
        published_by="admin",
        published_at=now,
    )
    session.add(prompt_version)
    await session.flush()

    kb = KnowledgeBase(
        name="测试知识库",
        description="测试用知识库",
        status="ready",
        document_count=2,
        segment_count=2,
        embedding_model="text-embedding-ada-002",
        chunk_method="fixed",
        chunk_size=500,
        chunk_overlap=50,
        retrieval_strategy="hybrid",
        top_k=5,
        similarity_threshold=0.7,
        created_by="admin",
    )
    session.add(kb)
    await session.flush()

    doc = Document(
        knowledge_base_id=kb.id,
        file_name="快速入门.md",
        file_type="md",
        file_size="1.0KB",
        minio_path=f"kb/{kb.id}/doc.md",
        status="completed",
        segment_count=2,
        word_count=20,
        uploaded_by="1",
        processed_at=now,
    )
    session.add(doc)
    await session.flush()

    failed_doc = Document(
        knowledge_base_id=kb.id,
        file_name="失败文档.pdf",
        file_type="pdf",
        file_size="2.0KB",
        minio_path=f"kb/{kb.id}/failed.pdf",
        status="failed",
        segment_count=0,
        word_count=0,
        error_message="解析失败",
        uploaded_by="1",
    )
    session.add(failed_doc)
    await session.flush()

    seg1 = Segment(
        knowledge_base_id=kb.id,
        document_id=doc.id,
        position=1,
        content="第一段测试内容",
        word_count=7,
        token_count=3,
        hit_count=2,
    )
    seg2 = Segment(
        knowledge_base_id=kb.id,
        document_id=doc.id,
        position=2,
        content="第二段测试内容",
        word_count=7,
        token_count=3,
        hit_count=1,
    )
    session.add_all([seg1, seg2])
    await session.flush()

    tool = Tool(
        name="天气查询",
        description="查询天气",
        type="http_api",
        status="enabled",
        config={"method": "GET", "url": "https://api.weather.example.com"},
        function_definition={
            "name": "get_weather",
            "description": "查询天气",
            "parameters": {"type": "object", "properties": {"city": {"type": "string"}}},
        },
        call_count_7d=10,
        success_rate=98.5,
        avg_latency=230,
        created_by="admin",
    )
    session.add(tool)
    await session.flush()

    agent = Agent(
        name="智能客服助手",
        description="测试 Agent",
        type="conversation",
        status="draft",
        model_id=model.id,
        config={"system_prompt": "你好", "temperature": 0.7},
        success_rate=0,
        call_count_7d=0,
        version="v0.1",
        created_by="admin",
    )
    session.add(agent)
    await session.flush()
    agent_version = AgentVersion(
        agent_id=agent.id,
        version="v0.1",
        config=agent.config,
        changelog="初始版本",
        is_current=True,
        published_by="admin",
        published_at=now,
    )
    session.add(agent_version)
    await session.flush()

    return {
        "provider_id": provider.id,
        "provider_name": provider.name,
        "model_id": model.id,
        "model_identifier": model.model_id,
        "prompt_id": prompt.id,
        "prompt_version_id": prompt_version.id,
        "prompt_content": prompt.content,
        "kb_id": kb.id,
        "doc_id": doc.id,
        "failed_doc_id": failed_doc.id,
        "seg_id": seg1.id,
        "seg2_id": seg2.id,
        "tool_id": tool.id,
        "tool_name": tool.name,
        "agent_id": agent.id,
        "agent_version_id": agent_version.id,
        "agent_config": agent.config,
    }
