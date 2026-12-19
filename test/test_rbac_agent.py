"""Agent 模块接口权限矩阵与业务回归测试（rbac-plan 3.9 / agent-plan AB-01~AB-13）。

10 个接口：POST/GET /agents、GET/PUT/DELETE /agents/{id}、
POST /agents/{id}/start、/stop、/publish、GET /agents/{id}/versions、POST /agents/{id}/rollback。
"""
from __future__ import annotations

from datetime import datetime

import pytest
import pytest_asyncio
from sqlalchemy import func, select

from src.modules.agent.model import Agent, AgentVersion
from test.api_utils import (
    EndpointCase,
    actor_for_case,
    assert_success,
    assert_unified_error,
    call_case,
    check_deleted,
)
from test.helpers import create_actor, unique_name


@pytest_asyncio.fixture
async def ctx(session_factory, business):
    async with session_factory() as session:
        other = Agent(
            name="另一个 Agent", description="other", type="analysis", status="draft",
            model_id=business["model_id"], config={"system_prompt": "other"},
            version="v0.1", created_by="admin",
        )
        session.add(other)
        await session.flush()
        other_version = AgentVersion(
            agent_id=other.id, version="v0.1", config=other.config,
            changelog="初始", is_current=True, published_by="admin", published_at=datetime.now(),
        )
        session.add(other_version)
        await session.commit()
        return {
            **business,
            "other_agent_id": other.id,
            "other_agent_version_id": other_version.id,
            "new_agent_name": unique_name("新Agent"),
        }


def _check_create(body, ctx, actor):
    data = body["data"]
    assert data["name"] == ctx["new_agent_name"]
    assert data["status"] == "draft"
    assert data["version"] == "v0.1"
    assert data["model_id"] == ctx["model_id"]


def _check_list(body, ctx, actor):
    data = body["data"]
    assert set(data.keys()) == {"items", "total", "page", "page_size"}
    assert data["total"] >= 2
    assert any(a["id"] == ctx["agent_id"] for a in data["items"])


def _check_detail(body, ctx, actor):
    data = body["data"]
    assert data["id"] == ctx["agent_id"]
    assert data["name"] == "智能客服助手"
    assert data["version"] == "v0.1"


def _check_update(body, ctx, actor):
    data = body["data"]
    assert data["name"] == "更新 Agent"
    assert data["description"] == "更新描述"


def _check_start(body, ctx, actor):
    assert body["data"]["status"] == "active"


def _check_stop(body, ctx, actor):
    assert body["data"]["status"] == "inactive"


def _check_publish(body, ctx, actor):
    data = body["data"]
    assert data["version"] == "v0.2"
    assert data["status"] == "inactive"


def _check_versions(body, ctx, actor):
    data = body["data"]
    assert isinstance(data, list) and data
    assert any(v["version"] == "v0.1" and v["is_current"] is True for v in data)


def _check_rollback(body, ctx, actor):
    data = body["data"]
    assert data["version"] == "v0.1"
    assert data["config"] == ctx["agent_config"]


CASES: list[EndpointCase] = [
    EndpointCase(
        "POST", "/api/v1/agents", "agent:create",
        make_kwargs=lambda ctx: {"json": {
            "name": ctx["new_agent_name"], "description": "新描述", "type": "conversation",
            "model_id": ctx["model_id"], "config": {"system_prompt": "hi", "temperature": 0.5},
        }},
        check=_check_create,
    ),
    EndpointCase(
        "GET", "/api/v1/agents", "agent:list",
        make_kwargs=lambda ctx: {"params": {"page": 1, "page_size": 10}},
        check=_check_list,
    ),
    EndpointCase("GET", "/api/v1/agents/{agent_id}", "agent:list", check=_check_detail,
                 name="GET /api/v1/agents/{agent_id}"),
    EndpointCase(
        "PUT", "/api/v1/agents/{agent_id}", "agent:update",
        make_kwargs=lambda ctx: {"json": {"name": "更新 Agent", "description": "更新描述"}},
        check=_check_update, name="PUT /api/v1/agents/{agent_id}",
    ),
    EndpointCase("DELETE", "/api/v1/agents/{agent_id}", "agent:delete", check=check_deleted,
                 name="DELETE /api/v1/agents/{agent_id}"),
    EndpointCase("POST", "/api/v1/agents/{agent_id}/start", "agent:control", check=_check_start,
                 name="POST /api/v1/agents/{agent_id}/start"),
    EndpointCase("POST", "/api/v1/agents/{agent_id}/stop", "agent:control", check=_check_stop,
                 name="POST /api/v1/agents/{agent_id}/stop"),
    EndpointCase(
        "POST", "/api/v1/agents/{agent_id}/publish", "agent:publish",
        make_kwargs=lambda ctx: {"json": {"changelog": "发布说明"}},
        check=_check_publish, name="POST /api/v1/agents/{agent_id}/publish",
    ),
    EndpointCase("GET", "/api/v1/agents/{agent_id}/versions", "agent:list", check=_check_versions,
                 name="GET /api/v1/agents/{agent_id}/versions"),
    EndpointCase(
        "POST", "/api/v1/agents/{agent_id}/rollback", "agent:publish",
        make_kwargs=lambda ctx: {"json": {"version_id": ctx["agent_version_id"]}},
        check=_check_rollback, name="POST /api/v1/agents/{agent_id}/rollback",
    ),
]

CASE_IDS = [c.id for c in CASES]
FORBIDDEN_CASES = [c for c in CASES if c.permission is not None]
FORBIDDEN_IDS = [c.id for c in FORBIDDEN_CASES]


# ---------------------------------------------------------------------------
# 通用 401 / 403 / 成功覆盖（10 个接口逐接口）
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_agent_endpoint_requires_token(client, ctx, case):
    resp = await call_case(client, case, ctx)
    assert_unified_error(resp, 401, 401)


@pytest.mark.asyncio
@pytest.mark.parametrize("case", FORBIDDEN_CASES, ids=FORBIDDEN_IDS)
async def test_agent_endpoint_forbidden_without_permission(client, ctx, outsider, case):
    resp = await call_case(client, case, ctx, outsider["headers"])
    assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_agent_endpoint_admin_success(client, ctx, admin, case):
    resp = await call_case(client, case, ctx, admin["headers"])
    body = assert_success(resp)
    case.check(body, ctx, admin)


@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_agent_endpoint_single_permission_role_success(client, ctx, session_factory, case):
    actor = await actor_for_case(session_factory, case)
    resp = await call_case(client, case, ctx, actor["headers"])
    body = assert_success(resp)
    case.check(body, ctx, actor)


# ---------------------------------------------------------------------------
# AB-03 ~ AB-07：operator 与自定义角色边界
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_ab03_operator_full_lifecycle_except_delete(client, ctx, operator):
    h = operator["headers"]

    created = await client.post("/api/v1/agents", headers=h, json={
        "name": unique_name("op_agent"), "type": "conversation", "model_id": ctx["model_id"],
    })
    assert created.status_code == 200 and created.json()["code"] == 200
    new_id = created.json()["data"]["id"]

    calls = [
        await client.get("/api/v1/agents", headers=h),
        await client.get(f"/api/v1/agents/{new_id}", headers=h),
        await client.put(f"/api/v1/agents/{new_id}", headers=h, json={"description": "运营更新"}),
        await client.post(f"/api/v1/agents/{new_id}/start", headers=h),
        await client.post(f"/api/v1/agents/{new_id}/stop", headers=h),
        await client.post(f"/api/v1/agents/{new_id}/publish", headers=h, json={"changelog": "op 发布"}),
        await client.get(f"/api/v1/agents/{new_id}/versions", headers=h),
        await client.post(f"/api/v1/agents/{ctx['agent_id']}/rollback", headers=h,
                          json={"version_id": ctx["agent_version_id"]}),
    ]
    for resp in calls:
        assert resp.status_code == 200 and resp.json()["code"] == 200, resp.text


@pytest.mark.asyncio
async def test_ab04_operator_denied_delete_agent(client, ctx, operator, session_factory):
    resp = await client.delete(f"/api/v1/agents/{ctx['agent_id']}", headers=operator["headers"])
    assert_unified_error(resp, 403, 403, "无权限访问该资源")

    async with session_factory() as session:
        assert await session.get(Agent, ctx["agent_id"]) is not None
        versions = (
            await session.execute(
                select(func.count()).select_from(AgentVersion).where(AgentVersion.agent_id == ctx["agent_id"])
            )
        ).scalar_one()
        assert versions == 1


@pytest.mark.asyncio
async def test_ab05_custom_role_only_agent_list(client, ctx, session_factory):
    actor = await create_actor(session_factory, ["agent:list"])
    h = actor["headers"]
    for url in ("/api/v1/agents", f"/api/v1/agents/{ctx['agent_id']}", f"/api/v1/agents/{ctx['agent_id']}/versions"):
        resp = await client.get(url, headers=h)
        assert resp.status_code == 200 and resp.json()["code"] == 200, (url, resp.text)

    aid = ctx["agent_id"]
    denied = [
        await client.post("/api/v1/agents", headers=h, json={"name": unique_name("x"), "type": "conversation"}),
        await client.put(f"/api/v1/agents/{aid}", headers=h, json={"name": "x"}),
        await client.delete(f"/api/v1/agents/{aid}", headers=h),
        await client.post(f"/api/v1/agents/{aid}/start", headers=h),
        await client.post(f"/api/v1/agents/{aid}/stop", headers=h),
        await client.post(f"/api/v1/agents/{aid}/publish", headers=h, json={}),
        await client.post(f"/api/v1/agents/{aid}/rollback", headers=h, json={"version_id": ctx["agent_version_id"]}),
    ]
    for resp in denied:
        assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
async def test_ab06_custom_role_only_agent_control(client, ctx, session_factory):
    actor = await create_actor(session_factory, ["agent:control"])
    h = actor["headers"]
    aid = ctx["agent_id"]

    started = await client.post(f"/api/v1/agents/{aid}/start", headers=h)
    assert started.status_code == 200 and started.json()["code"] == 200
    assert started.json()["data"]["status"] == "active"
    stopped = await client.post(f"/api/v1/agents/{aid}/stop", headers=h)
    assert stopped.status_code == 200 and stopped.json()["code"] == 200
    assert stopped.json()["data"]["status"] == "inactive"

    denied = [
        await client.get("/api/v1/agents", headers=h),
        await client.get(f"/api/v1/agents/{aid}", headers=h),
        await client.post("/api/v1/agents", headers=h, json={"name": unique_name("x"), "type": "conversation"}),
        await client.put(f"/api/v1/agents/{aid}", headers=h, json={"name": "x"}),
        await client.delete(f"/api/v1/agents/{aid}", headers=h),
        await client.post(f"/api/v1/agents/{aid}/publish", headers=h, json={}),
        await client.post(f"/api/v1/agents/{aid}/rollback", headers=h, json={"version_id": ctx["agent_version_id"]}),
    ]
    for resp in denied:
        assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
async def test_ab07_custom_role_only_agent_publish(client, ctx, session_factory):
    actor = await create_actor(session_factory, ["agent:publish"])
    h = actor["headers"]
    aid = ctx["agent_id"]

    published = await client.post(f"/api/v1/agents/{aid}/publish", headers=h, json={"changelog": "发布"})
    assert published.status_code == 200 and published.json()["code"] == 200
    rolled = await client.post(f"/api/v1/agents/{aid}/rollback", headers=h, json={"version_id": ctx["agent_version_id"]})
    assert rolled.status_code == 200 and rolled.json()["code"] == 200

    denied = [
        await client.get("/api/v1/agents", headers=h),
        await client.get(f"/api/v1/agents/{aid}", headers=h),
        await client.get(f"/api/v1/agents/{aid}/versions", headers=h),
        await client.post("/api/v1/agents", headers=h, json={"name": unique_name("x"), "type": "conversation"}),
        await client.put(f"/api/v1/agents/{aid}", headers=h, json={"name": "x"}),
        await client.delete(f"/api/v1/agents/{aid}", headers=h),
        await client.post(f"/api/v1/agents/{aid}/start", headers=h),
        await client.post(f"/api/v1/agents/{aid}/stop", headers=h),
    ]
    for resp in denied:
        assert_unified_error(resp, 403, 403, "无权限访问该资源")


# ---------------------------------------------------------------------------
# AB-08 ~ AB-13：发布/回滚快照、跨 Agent 校验、权限撤销与通配
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_ab08_publish_creates_snapshot(client, ctx, admin):
    resp = await client.post(f"/api/v1/agents/{ctx['agent_id']}/publish", headers=admin["headers"],
                             json={"changelog": "v0.2 发布"})
    data = assert_success(resp)["data"]
    assert data["version"] == "v0.2"
    assert data["status"] == "inactive"

    versions = assert_success(
        await client.get(f"/api/v1/agents/{ctx['agent_id']}/versions", headers=admin["headers"])
    )["data"]
    newest = versions[0]
    assert newest["version"] == "v0.2"
    assert newest["is_current"] is True
    assert newest["config"] == data["config"]
    assert newest["changelog"] == "v0.2 发布"
    assert newest["published_at"] is not None
    old = [v for v in versions if v["version"] == "v0.1"]
    assert old and old[0]["is_current"] is False


@pytest.mark.asyncio
async def test_ab08_publish_records_published_by_current_user(client, ctx, admin):
    """agent-plan AB-08：发布快照的 published_by 应为当前登录用户名。"""
    resp = await client.post(f"/api/v1/agents/{ctx['agent_id']}/publish", headers=admin["headers"],
                             json={"changelog": "记录发布人"})
    assert_success(resp)

    versions = assert_success(
        await client.get(f"/api/v1/agents/{ctx['agent_id']}/versions", headers=admin["headers"])
    )["data"]
    newest = versions[0]
    assert newest["version"] == "v0.2"
    assert newest["published_by"] == "admin", f"期望 published_by='admin'，实际 {newest['published_by']!r}"


@pytest.mark.asyncio
async def test_ab09_publish_twice_keeps_single_current_and_versions_need_list_only(client, ctx, admin, session_factory):
    await client.post(f"/api/v1/agents/{ctx['agent_id']}/publish", headers=admin["headers"], json={"changelog": "第一次"})
    second = await client.post(f"/api/v1/agents/{ctx['agent_id']}/publish", headers=admin["headers"], json={"changelog": "第二次"})
    assert assert_success(second)["data"]["version"] == "v0.3"

    versions = assert_success(
        await client.get(f"/api/v1/agents/{ctx['agent_id']}/versions", headers=admin["headers"])
    )["data"]
    assert [v["version"] for v in versions[:2]] == ["v0.3", "v0.2"]
    assert sum(1 for v in versions if v["is_current"]) == 1
    assert versions[0]["is_current"] is True

    reader = await create_actor(session_factory, ["agent:list"])
    listed = await client.get(f"/api/v1/agents/{ctx['agent_id']}/versions", headers=reader["headers"])
    assert listed.status_code == 200 and listed.json()["code"] == 200


@pytest.mark.asyncio
async def test_ab10_rollback_and_cross_agent_rejection(client, ctx, admin):
    # 修改配置并发布 v0.2，再回滚到 v0.1
    await client.put(f"/api/v1/agents/{ctx['agent_id']}", headers=admin["headers"],
                     json={"config": {"system_prompt": "changed"}})
    await client.post(f"/api/v1/agents/{ctx['agent_id']}/publish", headers=admin["headers"], json={"changelog": "变更"})

    rb = await client.post(
        f"/api/v1/agents/{ctx['agent_id']}/rollback", headers=admin["headers"],
        json={"version_id": ctx["agent_version_id"]},
    )
    data = assert_success(rb)["data"]
    assert data["version"] == "v0.1"
    assert data["config"] == ctx["agent_config"]

    versions = assert_success(
        await client.get(f"/api/v1/agents/{ctx['agent_id']}/versions", headers=admin["headers"])
    )["data"]
    current = [v for v in versions if v["is_current"]]
    assert len(current) == 1 and current[0]["version"] == "v0.1"

    cross = await client.post(
        f"/api/v1/agents/{ctx['agent_id']}/rollback", headers=admin["headers"],
        json={"version_id": ctx["other_agent_version_id"]},
    )
    assert cross.status_code == 200
    body = cross.json()
    assert body["code"] == 45004
    assert body["message"] == "版本不存在"

    unchanged = await client.get(f"/api/v1/agents/{ctx['agent_id']}", headers=admin["headers"])
    assert assert_success(unchanged)["data"]["config"] == ctx["agent_config"]


@pytest.mark.asyncio
async def test_ab11_delete_agent_removes_agent_and_versions(client, ctx, admin, session_factory):
    resp = await client.delete(f"/api/v1/agents/{ctx['agent_id']}", headers=admin["headers"])
    assert resp.status_code == 200 and resp.json()["code"] == 200

    async with session_factory() as session:
        assert await session.get(Agent, ctx["agent_id"]) is None
        remaining_versions = (
            await session.execute(
                select(func.count()).select_from(AgentVersion).where(AgentVersion.agent_id == ctx["agent_id"])
            )
        ).scalar_one()
        assert remaining_versions == 0, "删除 Agent 应同步清理其版本（ORM cascade）"
        # 其他 Agent 与模型不受影响
        assert await session.get(Agent, ctx["other_agent_id"]) is not None


@pytest.mark.asyncio
async def test_ab12_status_conflicts(client, ctx, admin):
    started = await client.post(f"/api/v1/agents/{ctx['agent_id']}/start", headers=admin["headers"])
    assert started.status_code == 200 and started.json()["code"] == 200

    start_again = await client.post(f"/api/v1/agents/{ctx['agent_id']}/start", headers=admin["headers"])
    assert start_again.status_code == 200
    assert start_again.json()["code"] == 45002
    assert start_again.json()["message"] == "Agent 已在运行中"

    stopped = await client.post(f"/api/v1/agents/{ctx['agent_id']}/stop", headers=admin["headers"])
    assert stopped.status_code == 200 and stopped.json()["code"] == 200

    stop_again = await client.post(f"/api/v1/agents/{ctx['agent_id']}/stop", headers=admin["headers"])
    assert stop_again.status_code == 200
    assert stop_again.json()["code"] == 45003
    assert stop_again.json()["message"] == "Agent 已停止"


@pytest.mark.asyncio
async def test_ab12_revoked_publish_permission_takes_effect_immediately(client, ctx, admin, session_factory):
    actor = await create_actor(session_factory, ["agent:publish"])
    h = actor["headers"]

    first = await client.post(f"/api/v1/agents/{ctx['agent_id']}/publish", headers=h, json={"changelog": "首次"})
    assert first.status_code == 200 and first.json()["code"] == 200

    strip = await client.put(
        f"/api/v1/roles/{actor['role_id']}/permissions", headers=admin["headers"],
        json={"permission_ids": []},
    )
    assert strip.status_code == 200 and strip.json()["code"] == 200

    second = await client.post(f"/api/v1/agents/{ctx['agent_id']}/publish", headers=h, json={"changelog": "再次"})
    assert_unified_error(second, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
async def test_ab13_agent_wildcard_allows_all_ten(client, ctx, session_factory):
    actor = await create_actor(session_factory, ["agent:*"])
    h = actor["headers"]

    created = await client.post("/api/v1/agents", headers=h, json={
        "name": ctx["new_agent_name"], "type": "conversation", "model_id": ctx["model_id"],
    })
    assert created.status_code == 200 and created.json()["code"] == 200
    aid = created.json()["data"]["id"]

    calls = [
        await client.get("/api/v1/agents", headers=h),
        await client.get(f"/api/v1/agents/{aid}", headers=h),
        await client.put(f"/api/v1/agents/{aid}", headers=h, json={"description": "通配更新"}),
        await client.post(f"/api/v1/agents/{aid}/start", headers=h),
        await client.post(f"/api/v1/agents/{aid}/stop", headers=h),
        await client.post(f"/api/v1/agents/{aid}/publish", headers=h, json={"changelog": "通配发布"}),
    ]
    for resp in calls:
        assert resp.status_code == 200 and resp.json()["code"] == 200, resp.text

    versions = assert_success(await client.get(f"/api/v1/agents/{aid}/versions", headers=h))["data"]
    assert versions
    rolled = await client.post(f"/api/v1/agents/{aid}/rollback", headers=h, json={"version_id": versions[0]["id"]})
    assert rolled.status_code == 200 and rolled.json()["code"] == 200
    deleted = await client.delete(f"/api/v1/agents/{aid}", headers=h)
    assert deleted.status_code == 200 and deleted.json()["code"] == 200
