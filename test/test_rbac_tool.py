"""工具模块接口权限矩阵与业务回归测试（rbac-plan 3.8 / tool-plan TL-01~TL-12）。

8 个接口：POST/GET /tools、GET/PUT/DELETE /tools/{id}、
POST /tools/{id}/enable、/disable、/test。
"""
from __future__ import annotations

import pytest
import pytest_asyncio
from sqlalchemy import func, select

from src.modules.tool.model import Tool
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
async def ctx(business):
    return {**business, "new_tool_name": unique_name("新工具")}


def _check_create(body, ctx, actor):
    data = body["data"]
    assert data["name"] == ctx["new_tool_name"]
    assert data["type"] == "builtin"
    assert data["status"] == "disabled"
    assert data["config"] == {"precision": 5}
    assert data["function_definition"]["name"] == "calc"


def _check_list(body, ctx, actor):
    data = body["data"]
    assert set(data.keys()) == {"items", "total", "page", "page_size"}
    assert data["total"] >= 1
    assert ctx["tool_name"] in {t["name"] for t in data["items"]}


def _check_detail(body, ctx, actor):
    data = body["data"]
    assert data["id"] == ctx["tool_id"]
    assert data["name"] == ctx["tool_name"]
    assert data["status"] == "enabled"


def _check_update(body, ctx, actor):
    data = body["data"]
    assert data["name"] == "更新工具"
    assert data["description"] == "更新描述"


def _check_enable(body, ctx, actor):
    assert body["data"]["status"] == "enabled"


def _check_disable(body, ctx, actor):
    assert body["data"]["status"] == "disabled"


def _check_test(body, ctx, actor):
    data = body["data"]
    assert data["success"] is True
    assert data["output"] == {"message": "测试成功", "input": {"city": "北京"}}
    assert data["latency_ms"] >= 0


CASES: list[EndpointCase] = [
    EndpointCase(
        "POST", "/api/v1/tools", "tool:create",
        make_kwargs=lambda ctx: {"json": {
            "name": ctx["new_tool_name"], "description": "新工具", "type": "builtin",
            "config": {"precision": 5},
            "function_definition": {
                "name": "calc", "description": "计算", "parameters": {"type": "object", "properties": {}},
            },
        }},
        check=_check_create,
    ),
    EndpointCase(
        "GET", "/api/v1/tools", "tool:list",
        make_kwargs=lambda ctx: {"params": {"page": 1, "page_size": 10}},
        check=_check_list,
    ),
    EndpointCase("GET", "/api/v1/tools/{tool_id}", "tool:list", check=_check_detail,
                 name="GET /api/v1/tools/{tool_id}"),
    EndpointCase(
        "PUT", "/api/v1/tools/{tool_id}", "tool:update",
        make_kwargs=lambda ctx: {"json": {"name": "更新工具", "description": "更新描述"}},
        check=_check_update, name="PUT /api/v1/tools/{tool_id}",
    ),
    EndpointCase("DELETE", "/api/v1/tools/{tool_id}", "tool:delete", check=check_deleted,
                 name="DELETE /api/v1/tools/{tool_id}"),
    EndpointCase("POST", "/api/v1/tools/{tool_id}/enable", "tool:update", check=_check_enable,
                 name="POST /api/v1/tools/{tool_id}/enable"),
    EndpointCase("POST", "/api/v1/tools/{tool_id}/disable", "tool:update", check=_check_disable,
                 name="POST /api/v1/tools/{tool_id}/disable"),
    EndpointCase(
        "POST", "/api/v1/tools/{tool_id}/test", "tool:test",
        make_kwargs=lambda ctx: {"json": {"input": {"city": "北京"}}},
        check=_check_test, name="POST /api/v1/tools/{tool_id}/test",
    ),
]

CASE_IDS = [c.id for c in CASES]
FORBIDDEN_CASES = [c for c in CASES if c.permission is not None]
FORBIDDEN_IDS = [c.id for c in FORBIDDEN_CASES]


# ---------------------------------------------------------------------------
# 通用 401 / 403 / 成功覆盖（8 个接口逐接口）
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_tool_endpoint_requires_token(client, ctx, case):
    resp = await call_case(client, case, ctx)
    assert_unified_error(resp, 401, 401)


@pytest.mark.asyncio
@pytest.mark.parametrize("case", FORBIDDEN_CASES, ids=FORBIDDEN_IDS)
async def test_tool_endpoint_forbidden_without_permission(client, ctx, outsider, case):
    resp = await call_case(client, case, ctx, outsider["headers"])
    assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_tool_endpoint_admin_success(client, ctx, admin, case):
    resp = await call_case(client, case, ctx, admin["headers"])
    body = assert_success(resp)
    case.check(body, ctx, admin)


@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_tool_endpoint_single_permission_role_success(client, ctx, session_factory, case):
    actor = await actor_for_case(session_factory, case)
    resp = await call_case(client, case, ctx, actor["headers"])
    body = assert_success(resp)
    case.check(body, ctx, actor)


# ---------------------------------------------------------------------------
# TL-03 ~ TL-07：operator 与自定义角色权限边界
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_tl03_operator_can_update_enable_disable_test(client, ctx, operator):
    h = operator["headers"]
    ok_calls = [
        await client.get("/api/v1/tools", headers=h),
        await client.get(f"/api/v1/tools/{ctx['tool_id']}", headers=h),
        await client.put(f"/api/v1/tools/{ctx['tool_id']}", headers=h, json={"description": "运营更新"}),
        await client.post(f"/api/v1/tools/{ctx['tool_id']}/disable", headers=h),
        await client.post(f"/api/v1/tools/{ctx['tool_id']}/enable", headers=h),
        await client.post(f"/api/v1/tools/{ctx['tool_id']}/test", headers=h, json={"input": {"city": "上海"}}),
    ]
    for resp in ok_calls:
        assert resp.status_code == 200 and resp.json()["code"] == 200, resp.text


@pytest.mark.asyncio
async def test_tl04_operator_denied_create_and_delete(client, ctx, operator, session_factory):
    h = operator["headers"]
    created = await client.post("/api/v1/tools", headers=h, json={"name": unique_name("op_tool"), "type": "builtin"})
    assert_unified_error(created, 403, 403, "无权限访问该资源")
    deleted = await client.delete(f"/api/v1/tools/{ctx['tool_id']}", headers=h)
    assert_unified_error(deleted, 403, 403, "无权限访问该资源")

    async with session_factory() as session:
        assert (await session.execute(select(func.count()).select_from(Tool))).scalar_one() == 1
        assert await session.get(Tool, ctx["tool_id"]) is not None


@pytest.mark.asyncio
async def test_tl05_custom_role_only_tool_list(client, ctx, session_factory):
    actor = await create_actor(session_factory, ["tool:list"])
    h = actor["headers"]
    for url in ("/api/v1/tools", f"/api/v1/tools/{ctx['tool_id']}"):
        resp = await client.get(url, headers=h)
        assert resp.status_code == 200 and resp.json()["code"] == 200

    tid = ctx["tool_id"]
    denied = [
        await client.post("/api/v1/tools", headers=h, json={"name": unique_name("x"), "type": "builtin"}),
        await client.put(f"/api/v1/tools/{tid}", headers=h, json={"name": "x"}),
        await client.delete(f"/api/v1/tools/{tid}", headers=h),
        await client.post(f"/api/v1/tools/{tid}/enable", headers=h),
        await client.post(f"/api/v1/tools/{tid}/disable", headers=h),
        await client.post(f"/api/v1/tools/{tid}/test", headers=h, json={"input": {}}),
    ]
    for resp in denied:
        assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
async def test_tl06_custom_role_only_tool_test(client, ctx, session_factory):
    actor = await create_actor(session_factory, ["tool:test"])
    h = actor["headers"]
    ok = await client.post(f"/api/v1/tools/{ctx['tool_id']}/test", headers=h, json={"input": {"city": "北京"}})
    assert ok.status_code == 200 and ok.json()["code"] == 200

    tid = ctx["tool_id"]
    denied = [
        await client.get("/api/v1/tools", headers=h),
        await client.get(f"/api/v1/tools/{tid}", headers=h),
        await client.put(f"/api/v1/tools/{tid}", headers=h, json={"name": "x"}),
        await client.post(f"/api/v1/tools/{tid}/enable", headers=h),
        await client.post(f"/api/v1/tools/{tid}/disable", headers=h),
        await client.post("/api/v1/tools", headers=h, json={"name": unique_name("x"), "type": "builtin"}),
        await client.delete(f"/api/v1/tools/{tid}", headers=h),
    ]
    for resp in denied:
        assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
async def test_tl07_custom_role_only_tool_update(client, ctx, session_factory):
    actor = await create_actor(session_factory, ["tool:update"])
    h = actor["headers"]
    tid = ctx["tool_id"]

    ok_calls = [
        await client.put(f"/api/v1/tools/{tid}", headers=h, json={"description": "更新权限用户"}),
        await client.post(f"/api/v1/tools/{tid}/disable", headers=h),
        await client.post(f"/api/v1/tools/{tid}/enable", headers=h),
    ]
    for resp in ok_calls:
        assert resp.status_code == 200 and resp.json()["code"] == 200, resp.text

    denied = [
        await client.post(f"/api/v1/tools/{tid}/test", headers=h, json={"input": {}}),
        await client.post("/api/v1/tools", headers=h, json={"name": unique_name("x"), "type": "builtin"}),
        await client.delete(f"/api/v1/tools/{tid}", headers=h),
    ]
    for resp in denied:
        assert_unified_error(resp, 403, 403, "无权限访问该资源")


# ---------------------------------------------------------------------------
# TL-09 ~ TL-12：重复名、删除引用、启停状态与权限撤销
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_tl09_duplicate_tool_name(client, ctx, admin, session_factory):
    name = ctx["new_tool_name"]
    first = await client.post("/api/v1/tools", headers=admin["headers"], json={"name": name, "type": "builtin"})
    assert first.status_code == 200 and first.json()["code"] == 200

    second = await client.post("/api/v1/tools", headers=admin["headers"], json={"name": name, "type": "builtin"})
    assert second.status_code == 200
    body = second.json()
    assert body["code"] == 44001
    assert "已存在" in body["message"]

    async with session_factory() as session:
        count = (
            await session.execute(select(func.count()).select_from(Tool).where(Tool.name == name))
        ).scalar_one()
        assert count == 1


@pytest.mark.asyncio
async def test_tl10_delete_tool_referenced_by_agent_keeps_agent(client, ctx, admin):
    # 让 Agent 配置引用该工具
    upd = await client.put(
        f"/api/v1/agents/{ctx['agent_id']}", headers=admin["headers"],
        json={"config": {"tools": {"enabled": True, "toolIds": [ctx["tool_id"]]}}},
    )
    assert upd.status_code == 200 and upd.json()["code"] == 200

    deleted = await client.delete(f"/api/v1/tools/{ctx['tool_id']}", headers=admin["headers"])
    assert deleted.status_code == 200 and deleted.json()["code"] == 200

    agent = await client.get(f"/api/v1/agents/{ctx['agent_id']}", headers=admin["headers"])
    assert agent.status_code == 200 and agent.json()["code"] == 200
    assert agent.json()["data"]["config"]["tools"]["toolIds"] == [ctx["tool_id"]]


@pytest.mark.asyncio
async def test_tl11_enable_disable_reflected_in_detail(client, ctx, admin):
    tid = ctx["tool_id"]
    disabled = await client.post(f"/api/v1/tools/{tid}/disable", headers=admin["headers"])
    assert assert_success(disabled)["data"]["status"] == "disabled"
    detail = await client.get(f"/api/v1/tools/{tid}", headers=admin["headers"])
    assert assert_success(detail)["data"]["status"] == "disabled"

    enabled = await client.post(f"/api/v1/tools/{tid}/enable", headers=admin["headers"])
    assert assert_success(enabled)["data"]["status"] == "enabled"
    detail2 = await client.get(f"/api/v1/tools/{tid}", headers=admin["headers"])
    assert assert_success(detail2)["data"]["status"] == "enabled"


@pytest.mark.asyncio
@pytest.mark.parametrize("method,path,kwargs", [
    ("GET", "/api/v1/tools/999999", {}),
    ("PUT", "/api/v1/tools/999999", {"json": {"name": "x"}}),
    ("DELETE", "/api/v1/tools/999999", {}),
    ("POST", "/api/v1/tools/999999/enable", {}),
    ("POST", "/api/v1/tools/999999/disable", {}),
    ("POST", "/api/v1/tools/999999/test", {"json": {"input": {}}}),
])
async def test_tl11_nonexistent_tool_returns_44002(client, admin, method, path, kwargs):
    resp = await client.request(method, path, headers=admin["headers"], **kwargs)
    assert resp.status_code == 200
    assert resp.json()["code"] == 44002
    assert resp.json()["message"] == "工具不存在"


@pytest.mark.asyncio
async def test_tl12_revoked_tool_test_permission_takes_effect_immediately(client, ctx, admin, session_factory):
    actor = await create_actor(session_factory, ["tool:test"])
    h = actor["headers"]

    first = await client.post(f"/api/v1/tools/{ctx['tool_id']}/test", headers=h, json={"input": {}})
    assert first.status_code == 200 and first.json()["code"] == 200

    strip = await client.put(
        f"/api/v1/roles/{actor['role_id']}/permissions", headers=admin["headers"],
        json={"permission_ids": []},
    )
    assert strip.status_code == 200 and strip.json()["code"] == 200

    second = await client.post(f"/api/v1/tools/{ctx['tool_id']}/test", headers=h, json={"input": {}})
    assert_unified_error(second, 403, 403, "无权限访问该资源")
