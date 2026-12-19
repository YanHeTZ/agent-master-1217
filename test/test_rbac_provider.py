"""模型供应商模块接口权限矩阵与业务回归测试（rbac-plan 3.4 / provider-plan PV-01~PV-12）。

6 个接口：POST /providers、GET /providers、GET /providers/{id}、
PUT /providers/{id}、DELETE /providers/{id}、POST /providers/{id}/test。
"""
from __future__ import annotations

import pytest
import pytest_asyncio
from sqlalchemy import func, select

from src.modules.agent.model import Agent
from src.modules.model.model import LLMModel
from src.modules.provider.model import ModelProvider
from test.api_utils import (
    EndpointCase,
    actor_for_case,
    assert_success,
    assert_unified_error,
    call_case,
    check_deleted,
)
from test.helpers import (
    auth_headers,
    create_actor,
    get_permission_by_code,
    get_user_by_username,
    make_client,
    unique_name,
)


@pytest_asyncio.fixture
async def ctx(business):
    return {
        **business,
        "new_provider_name": unique_name("新供应商"),
        "new_model_id": unique_name("new-model"),
        "dup_provider_name": unique_name("重复供应商"),
    }


def _assert_no_api_key(data: dict):
    assert "api_key" not in data, f"响应不得输出 api_key: {data}"


def _check_create(body, ctx, actor):
    data = body["data"]
    assert data["name"] == ctx["new_provider_name"]
    assert data["type"] == "openai"
    assert data["status"] == "disconnected"
    _assert_no_api_key(data)


def _check_list(body, ctx, actor):
    data = body["data"]
    assert set(data.keys()) == {"items", "total", "page", "page_size"}
    assert data["total"] >= 1
    assert data["items"]
    for item in data["items"]:
        _assert_no_api_key(item)
    assert ctx["provider_name"] in {p["name"] for p in data["items"]}


def _check_detail(body, ctx, actor):
    data = body["data"]
    assert data["id"] == ctx["provider_id"]
    assert data["name"] == ctx["provider_name"]
    _assert_no_api_key(data)


def _check_update(body, ctx, actor):
    data = body["data"]
    assert data["name"] == "更新后供应商"
    assert data["description"] == "更新描述"
    _assert_no_api_key(data)


def _check_test(body, ctx, actor):
    data = body["data"]
    assert data["success"] is True
    assert data["message"] == "连接成功"
    assert data["latency_ms"] >= 0


CASES: list[EndpointCase] = [
    EndpointCase(
        "POST", "/api/v1/providers", "provider:create",
        make_kwargs=lambda ctx: {"json": {
            "name": ctx["new_provider_name"], "type": "openai",
            "endpoint": "https://api.example.com/v1", "api_key": "sk-secret-value",
            "description": "测试供应商",
        }},
        check=_check_create,
    ),
    EndpointCase(
        "GET", "/api/v1/providers", "provider:list",
        make_kwargs=lambda ctx: {"params": {"page": 1, "page_size": 10}},
        check=_check_list,
    ),
    EndpointCase("GET", "/api/v1/providers/{provider_id}", "provider:list", check=_check_detail,
                 name="GET /api/v1/providers/{provider_id}"),
    EndpointCase(
        "PUT", "/api/v1/providers/{provider_id}", "provider:update",
        make_kwargs=lambda ctx: {"json": {"name": "更新后供应商", "description": "更新描述"}},
        check=_check_update, name="PUT /api/v1/providers/{provider_id}",
    ),
    EndpointCase("DELETE", "/api/v1/providers/{provider_id}", "provider:delete", check=check_deleted,
                 name="DELETE /api/v1/providers/{provider_id}"),
    EndpointCase("POST", "/api/v1/providers/{provider_id}/test", "provider:test", check=_check_test,
                 name="POST /api/v1/providers/{provider_id}/test"),
]

CASE_IDS = [c.id for c in CASES]
FORBIDDEN_CASES = [c for c in CASES if c.permission is not None]
FORBIDDEN_IDS = [c.id for c in FORBIDDEN_CASES]


# ---------------------------------------------------------------------------
# 通用 401 / 403 / 成功覆盖（6 个接口逐接口）
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_provider_endpoint_requires_token(client, ctx, case):
    resp = await call_case(client, case, ctx)
    assert_unified_error(resp, 401, 401)


@pytest.mark.asyncio
@pytest.mark.parametrize("case", FORBIDDEN_CASES, ids=FORBIDDEN_IDS)
async def test_provider_endpoint_forbidden_without_permission(client, ctx, outsider, case):
    resp = await call_case(client, case, ctx, outsider["headers"])
    assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_provider_endpoint_admin_success(client, ctx, admin, case):
    resp = await call_case(client, case, ctx, admin["headers"])
    body = assert_success(resp)
    case.check(body, ctx, admin)


@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_provider_endpoint_single_permission_role_success(client, ctx, session_factory, case):
    actor = await actor_for_case(session_factory, case)
    resp = await call_case(client, case, ctx, actor["headers"])
    body = assert_success(resp)
    case.check(body, ctx, actor)


# ---------------------------------------------------------------------------
# PV-03 ~ PV-06：operator 只读、自定义角色与测试连接独立权限
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_pv03_operator_can_read_providers(client, ctx, operator):
    listing = await client.get("/api/v1/providers", headers=operator["headers"])
    assert listing.status_code == 200 and listing.json()["code"] == 200

    detail = await client.get(f"/api/v1/providers/{ctx['provider_id']}", headers=operator["headers"])
    assert detail.status_code == 200 and detail.json()["code"] == 200
    assert "api_key" not in detail.json()["data"]


@pytest.mark.asyncio
async def test_pv04_operator_denied_write_and_test(client, ctx, operator):
    denied = [
        await client.post("/api/v1/providers", headers=operator["headers"], json={
            "name": unique_name("op_provider"), "type": "openai", "endpoint": "https://x.example.com",
        }),
        await client.put(f"/api/v1/providers/{ctx['provider_id']}", headers=operator["headers"], json={"name": "x"}),
        await client.delete(f"/api/v1/providers/{ctx['provider_id']}", headers=operator["headers"]),
        await client.post(f"/api/v1/providers/{ctx['provider_id']}/test", headers=operator["headers"]),
    ]
    for resp in denied:
        assert_unified_error(resp, 403, 403, "无权限访问该资源")

    # 无权限请求不产生副作用
    detail = await client.get(f"/api/v1/providers/{ctx['provider_id']}", headers=operator["headers"])
    assert assert_success(detail)["data"]["name"] == ctx["provider_name"]


@pytest.mark.asyncio
async def test_pv05_custom_role_provider_list_and_update(client, ctx, session_factory):
    actor = await create_actor(session_factory, ["provider:list", "provider:update"])
    h = actor["headers"]

    listing = await client.get("/api/v1/providers", headers=h)
    assert listing.status_code == 200 and listing.json()["code"] == 200
    detail = await client.get(f"/api/v1/providers/{ctx['provider_id']}", headers=h)
    assert detail.status_code == 200 and detail.json()["code"] == 200
    update = await client.put(f"/api/v1/providers/{ctx['provider_id']}", headers=h, json={"description": "已更新"})
    assert update.status_code == 200 and update.json()["code"] == 200

    denied = [
        await client.post("/api/v1/providers", headers=h, json={"name": unique_name("p"), "type": "openai", "endpoint": "https://x"}),
        await client.delete(f"/api/v1/providers/{ctx['provider_id']}", headers=h),
        await client.post(f"/api/v1/providers/{ctx['provider_id']}/test", headers=h),
    ]
    for resp in denied:
        assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
async def test_pv06_provider_test_permission_independent(client, ctx, session_factory, outsider, operator):
    actor = await create_actor(session_factory, ["provider:test"])
    h = actor["headers"]

    ok = await client.post(f"/api/v1/providers/{ctx['provider_id']}/test", headers=h)
    assert ok.status_code == 200 and ok.json()["code"] == 200
    assert ok.json()["data"]["success"] is True

    for method, url, kwargs in [
        ("GET", "/api/v1/providers", {}),
        ("GET", f"/api/v1/providers/{ctx['provider_id']}", {}),
        ("PUT", f"/api/v1/providers/{ctx['provider_id']}", {"json": {"name": "x"}}),
        ("POST", "/api/v1/providers", {"json": {"name": unique_name("p"), "type": "openai", "endpoint": "https://x"}}),
        ("DELETE", f"/api/v1/providers/{ctx['provider_id']}", {}),
    ]:
        resp = await client.request(method, url, headers=h, **kwargs)
        assert_unified_error(resp, 403, 403, "无权限访问该资源")

    # 无权限用户调用测试接口 → 403 且供应商状态不变
    async with session_factory() as session:
        from src.modules.provider.model import ModelProvider
        provider = await session.get(ModelProvider, ctx["provider_id"])
        provider.status = "disconnected"
        await session.commit()

    denied = await client.post(f"/api/v1/providers/{ctx['provider_id']}/test", headers=outsider["headers"])
    assert_unified_error(denied, 403, 403, "无权限访问该资源")
    after = await client.get(f"/api/v1/providers/{ctx['provider_id']}", headers=operator["headers"])
    assert assert_success(after)["data"]["status"] == "disconnected"


# ---------------------------------------------------------------------------
# PV-07 ~ PV-12：业务错误、通配、权限撤销与跨模块边界
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_pv07_duplicate_provider_name(client, ctx, admin, session_factory):
    from src.modules.provider.model import ModelProvider

    name = ctx["dup_provider_name"]
    first = await client.post("/api/v1/providers", headers=admin["headers"],
                              json={"name": name, "type": "openai", "endpoint": "https://x.example.com"})
    assert first.status_code == 200 and first.json()["code"] == 200

    second = await client.post("/api/v1/providers", headers=admin["headers"],
                               json={"name": name, "type": "openai", "endpoint": "https://y.example.com"})
    assert second.status_code == 200
    body = second.json()
    assert body["code"] == 40001
    assert "已存在" in body["message"]

    async with session_factory() as session:
        count = (
            await session.execute(select(func.count()).select_from(ModelProvider).where(ModelProvider.name == name))
        ).scalar_one()
        assert count == 1


@pytest.mark.asyncio
@pytest.mark.parametrize("method,path,kwargs", [
    ("GET", "/api/v1/providers/999999", {}),
    ("PUT", "/api/v1/providers/999999", {"json": {"name": "x"}}),
    ("DELETE", "/api/v1/providers/999999", {}),
    ("POST", "/api/v1/providers/999999/test", {}),
])
async def test_pv08_nonexistent_provider_returns_biz_40002(client, admin, method, path, kwargs):
    resp = await client.request(method, path, headers=admin["headers"], **kwargs)
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] == 40002
    assert body["message"] == "供应商不存在"


@pytest.mark.asyncio
async def test_pv10_provider_wildcard_allows_all_six(client, session_factory):
    actor = await create_actor(session_factory, ["provider:*"])
    h = actor["headers"]
    name = unique_name("wild_provider")

    created = await client.post("/api/v1/providers", headers=h,
                                json={"name": name, "type": "openai", "endpoint": "https://x.example.com"})
    assert created.status_code == 200 and created.json()["code"] == 200
    pid = created.json()["data"]["id"]

    calls = [
        await client.get("/api/v1/providers", headers=h),
        await client.get(f"/api/v1/providers/{pid}", headers=h),
        await client.put(f"/api/v1/providers/{pid}", headers=h, json={"description": "通配更新"}),
        await client.post(f"/api/v1/providers/{pid}/test", headers=h),
        await client.delete(f"/api/v1/providers/{pid}", headers=h),
    ]
    for resp in calls:
        assert resp.status_code == 200 and resp.json()["code"] == 200, resp.text


@pytest.mark.asyncio
async def test_pv11_removing_provider_test_permission_takes_effect_immediately(client, ctx, admin, session_factory):
    actor = await create_actor(session_factory, ["provider:test", "provider:list"])
    h = actor["headers"]

    first = await client.post(f"/api/v1/providers/{ctx['provider_id']}/test", headers=h)
    assert first.status_code == 200 and first.json()["code"] == 200

    async with session_factory() as session:
        list_perm = await get_permission_by_code(session, "provider:list")
        list_perm_id = list_perm.id

    upd = await client.put(
        f"/api/v1/roles/{actor['role_id']}/permissions", headers=admin["headers"],
        json={"permission_ids": [list_perm_id]},
    )
    assert upd.status_code == 200 and upd.json()["code"] == 200

    second = await client.post(f"/api/v1/providers/{ctx['provider_id']}/test", headers=h)
    assert_unified_error(second, 403, 403, "无权限访问该资源")
    still_list = await client.get("/api/v1/providers", headers=h)
    assert still_list.status_code == 200 and still_list.json()["code"] == 200


@pytest.mark.asyncio
async def test_pv12_provider_list_without_model_list_denied_models(client, session_factory):
    actor = await create_actor(session_factory, ["provider:list"])
    h = actor["headers"]
    ok = await client.get("/api/v1/providers", headers=h)
    assert ok.status_code == 200 and ok.json()["code"] == 200
    denied = await client.get("/api/v1/models", headers=h)
    assert_unified_error(denied, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
async def test_pv09_fk_on_delete_provider_cascades_models_and_nulls_agent(app, fk_session_factory, fake_redis):
    """PV-09 / MD-09（PRAGMA foreign_keys=ON 场景）：删除供应商级联删除模型，Agent.model_id 置 NULL。"""
    async with fk_session_factory() as session:
        provider = ModelProvider(
            name=unique_name("fk_provider"), type="openai", status="disconnected",
            endpoint="https://fk.example.com", description="FK 供应商",
        )
        session.add(provider)
        await session.flush()
        model = LLMModel(
            name="FK 模型", model_id=unique_name("fk-model"), provider_id=provider.id,
            capabilities="streaming", context_length=4096, status="available",
            input_price=1, output_price=1, currency="USD", is_default=False,
        )
        session.add(model)
        await session.flush()
        agent = Agent(
            name="FK Agent", type="conversation", status="draft", model_id=model.id,
            config={}, version="v0.1",
        )
        session.add(agent)
        await session.flush()
        admin_user = await get_user_by_username(session, "admin")
        await session.commit()
        provider_id, model_id, agent_id = provider.id, model.id, agent.id
        admin_header = auth_headers(admin_user)

    async with make_client(app, fk_session_factory, fake_redis) as client:
        resp = await client.delete(f"/api/v1/providers/{provider_id}", headers=admin_header)
        assert resp.status_code == 200 and resp.json()["code"] == 200

    async with fk_session_factory() as session:
        assert await session.get(ModelProvider, provider_id) is None
        assert await session.get(LLMModel, model_id) is None, "FK 开启时供应商下的模型应级联删除"
        agent_after = await session.get(Agent, agent_id)
        assert agent_after is not None, "Agent 记录应保留"
        assert agent_after.model_id is None, "FK 开启时 Agent.model_id 应被 SET NULL"
