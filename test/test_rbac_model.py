"""模型模块接口权限矩阵与业务回归测试（rbac-plan 3.5 / model-plan MD-01~MD-13）。

5 个接口：POST /models、GET /models、GET /models/{id}、PUT /models/{id}、DELETE /models/{id}。
"""
from __future__ import annotations

import pytest
import pytest_asyncio
from sqlalchemy import func, select

from src.modules.model.model import LLMModel
from test.api_utils import (
    EndpointCase,
    actor_for_case,
    assert_success,
    assert_unified_error,
    call_case,
    check_deleted,
)
from test.helpers import create_actor, get_permission_by_code, unique_name


@pytest_asyncio.fixture
async def ctx(business):
    return {**business, "new_model_identifier": unique_name("new-model")}


def _check_create(body, ctx, actor):
    data = body["data"]
    assert data["model_id"] == ctx["new_model_identifier"]
    assert data["name"] == "新模型"
    assert data["provider_id"] == ctx["provider_id"]
    assert data["provider_name"] == ctx["provider_name"]
    assert data["capabilities"] == ["function_call", "vision"]
    assert data["status"] == "available"


def _check_list(body, ctx, actor):
    data = body["data"]
    assert set(data.keys()) == {"items", "total", "page", "page_size"}
    assert data["total"] >= 1
    assert data["items"]
    for item in data["items"]:
        assert isinstance(item["capabilities"], list)
        assert "provider_name" in item


def _check_detail(body, ctx, actor):
    data = body["data"]
    assert data["id"] == ctx["model_id"]
    assert data["model_id"] == ctx["model_identifier"]
    assert data["capabilities"] == ["function_call", "vision"]
    assert data["provider_name"] == ctx["provider_name"]
    assert data["is_default"] is True


def _check_update(body, ctx, actor):
    data = body["data"]
    assert data["name"] == "更新模型名"
    assert data["capabilities"] == ["streaming"]


CASES: list[EndpointCase] = [
    EndpointCase(
        "POST", "/api/v1/models", "model:create",
        make_kwargs=lambda ctx: {"json": {
            "name": "新模型", "model_id": ctx["new_model_identifier"],
            "provider_id": ctx["provider_id"], "capabilities": ["function_call", "vision"],
            "context_length": 8192, "input_price": 0.5, "output_price": 1.5,
            "currency": "USD", "is_default": False, "description": "测试模型",
        }},
        check=_check_create,
    ),
    EndpointCase(
        "GET", "/api/v1/models", "model:list",
        make_kwargs=lambda ctx: {"params": {"page": 1, "page_size": 10}},
        check=_check_list,
    ),
    EndpointCase("GET", "/api/v1/models/{model_id}", "model:list", check=_check_detail,
                 name="GET /api/v1/models/{model_id}"),
    EndpointCase(
        "PUT", "/api/v1/models/{model_id}", "model:update",
        make_kwargs=lambda ctx: {"json": {"name": "更新模型名", "capabilities": ["streaming"], "status": "available"}},
        check=_check_update, name="PUT /api/v1/models/{model_id}",
    ),
    EndpointCase("DELETE", "/api/v1/models/{model_id}", "model:delete", check=check_deleted,
                 name="DELETE /api/v1/models/{model_id}"),
]

CASE_IDS = [c.id for c in CASES]
FORBIDDEN_CASES = [c for c in CASES if c.permission is not None]
FORBIDDEN_IDS = [c.id for c in FORBIDDEN_CASES]


# ---------------------------------------------------------------------------
# 通用 401 / 403 / 成功覆盖（5 个接口逐接口）
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_model_endpoint_requires_token(client, ctx, case):
    resp = await call_case(client, case, ctx)
    assert_unified_error(resp, 401, 401)


@pytest.mark.asyncio
@pytest.mark.parametrize("case", FORBIDDEN_CASES, ids=FORBIDDEN_IDS)
async def test_model_endpoint_forbidden_without_permission(client, ctx, outsider, case):
    resp = await call_case(client, case, ctx, outsider["headers"])
    assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_model_endpoint_admin_success(client, ctx, admin, case):
    resp = await call_case(client, case, ctx, admin["headers"])
    body = assert_success(resp)
    case.check(body, ctx, admin)


@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_model_endpoint_single_permission_role_success(client, ctx, session_factory, case):
    actor = await actor_for_case(session_factory, case)
    resp = await call_case(client, case, ctx, actor["headers"])
    body = assert_success(resp)
    case.check(body, ctx, actor)


# ---------------------------------------------------------------------------
# MD-03 ~ MD-05：operator 只读与自定义角色通配
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_md03_operator_read_only_models(client, ctx, operator):
    listing = await client.get("/api/v1/models", headers=operator["headers"])
    assert listing.status_code == 200 and listing.json()["code"] == 200
    detail = await client.get(f"/api/v1/models/{ctx['model_id']}", headers=operator["headers"])
    assert detail.status_code == 200 and detail.json()["code"] == 200

    denied = [
        await client.post("/api/v1/models", headers=operator["headers"], json={
            "name": "op-model", "model_id": unique_name("op-model"), "provider_id": ctx["provider_id"],
        }),
        await client.put(f"/api/v1/models/{ctx['model_id']}", headers=operator["headers"], json={"name": "x"}),
        await client.delete(f"/api/v1/models/{ctx['model_id']}", headers=operator["headers"]),
    ]
    for resp in denied:
        assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
async def test_md04_custom_role_only_model_list(client, ctx, session_factory):
    actor = await create_actor(session_factory, ["model:list"])
    h = actor["headers"]
    for url in ("/api/v1/models", f"/api/v1/models/{ctx['model_id']}"):
        resp = await client.get(url, headers=h)
        assert resp.status_code == 200 and resp.json()["code"] == 200

    denied = [
        await client.post("/api/v1/models", headers=h, json={
            "name": "x", "model_id": unique_name("x-model"), "provider_id": ctx["provider_id"],
        }),
        await client.put(f"/api/v1/models/{ctx['model_id']}", headers=h, json={"name": "x"}),
        await client.delete(f"/api/v1/models/{ctx['model_id']}", headers=h),
    ]
    for resp in denied:
        assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
async def test_md05_model_wildcard_allows_all_five(client, ctx, session_factory):
    actor = await create_actor(session_factory, ["model:*"])
    h = actor["headers"]

    created = await client.post("/api/v1/models", headers=h, json={
        "name": "通配模型", "model_id": ctx["new_model_identifier"], "provider_id": ctx["provider_id"],
    })
    assert created.status_code == 200 and created.json()["code"] == 200
    mid = created.json()["data"]["id"]

    calls = [
        await client.get("/api/v1/models", headers=h),
        await client.get(f"/api/v1/models/{mid}", headers=h),
        await client.put(f"/api/v1/models/{mid}", headers=h, json={"name": "通配更新"}),
        await client.delete(f"/api/v1/models/{mid}", headers=h),
    ]
    for resp in calls:
        assert resp.status_code == 200 and resp.json()["code"] == 200, resp.text


# ---------------------------------------------------------------------------
# MD-06 ~ MD-11：capabilities 转换、默认模型、业务错误
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_md06_capabilities_roundtrip_between_db_and_api(client, ctx, admin, session_factory):
    model_identifier = unique_name("cap-model")
    resp = await client.post("/api/v1/models", headers=admin["headers"], json={
        "name": "能力模型", "model_id": model_identifier, "provider_id": ctx["provider_id"],
        "capabilities": ["function_call", "vision"],
    })
    data = assert_success(resp)["data"]
    assert data["capabilities"] == ["function_call", "vision"]

    async with session_factory() as session:
        row = (
            await session.execute(select(LLMModel).where(LLMModel.model_id == model_identifier))
        ).scalar_one()
        assert row.capabilities == "function_call,vision"

    detail = await client.get(f"/api/v1/models/{data['id']}", headers=admin["headers"])
    assert assert_success(detail)["data"]["capabilities"] == ["function_call", "vision"]


@pytest.mark.asyncio
async def test_md07_empty_capabilities_stored_as_null(client, ctx, admin, session_factory):
    model_identifier = unique_name("empty-cap-model")
    created = await client.post("/api/v1/models", headers=admin["headers"], json={
        "name": "空能力模型", "model_id": model_identifier, "provider_id": ctx["provider_id"],
        "capabilities": [],
    })
    data = assert_success(created)["data"]
    assert data["capabilities"] == []

    async with session_factory() as session:
        row = (
            await session.execute(select(LLMModel).where(LLMModel.model_id == model_identifier))
        ).scalar_one()
        assert row.capabilities is None

    # 更新为 [] 同样落库 NULL
    mid = data["id"]
    updated = await client.put(f"/api/v1/models/{mid}", headers=admin["headers"], json={"capabilities": ["vision"]})
    assert assert_success(updated)["data"]["capabilities"] == ["vision"]
    updated2 = await client.put(f"/api/v1/models/{mid}", headers=admin["headers"], json={"capabilities": []})
    assert assert_success(updated2)["data"]["capabilities"] == []
    async with session_factory() as session:
        row = await session.get(LLMModel, mid)
        assert row.capabilities is None


def test_md08_model_module_uses_only_four_permission_codes():
    from test.test_route_coverage import EXPECTED_PERMISSIONS
    codes = {c for (m, p), c in EXPECTED_PERMISSIONS.items() if p.startswith("/api/v1/models")}
    assert codes == {"model:list", "model:create", "model:update", "model:delete"}
    assert all(not (c or "").startswith("model:test") for c in EXPECTED_PERMISSIONS.values())


@pytest.mark.asyncio
async def test_md10_setting_new_default_model_unsets_previous(client, ctx, admin):
    new_identifier = unique_name("default-model")
    created = await client.post("/api/v1/models", headers=admin["headers"], json={
        "name": "新默认模型", "model_id": new_identifier, "provider_id": ctx["provider_id"], "is_default": True,
    })
    new_data = assert_success(created)["data"]
    assert new_data["is_default"] is True

    old = await client.get(f"/api/v1/models/{ctx['model_id']}", headers=admin["headers"])
    assert assert_success(old)["data"]["is_default"] is False

    new_detail = await client.get(f"/api/v1/models/{new_data['id']}", headers=admin["headers"])
    assert assert_success(new_detail)["data"]["is_default"] is True


@pytest.mark.asyncio
async def test_md11_duplicate_model_id_and_missing_provider(client, ctx, admin, session_factory):
    async with session_factory() as session:
        models_before = (await session.execute(select(func.count()).select_from(LLMModel))).scalar_one()

    dup = await client.post("/api/v1/models", headers=admin["headers"], json={
        "name": "重复模型", "model_id": ctx["model_identifier"], "provider_id": ctx["provider_id"],
    })
    assert dup.status_code == 200
    assert dup.json()["code"] == 41001
    assert "已存在" in dup.json()["message"]

    missing_provider = await client.post("/api/v1/models", headers=admin["headers"], json={
        "name": "无供应商模型", "model_id": unique_name("orphan-model"), "provider_id": 999999,
    })
    assert missing_provider.status_code == 200
    assert missing_provider.json()["code"] == 41002
    assert missing_provider.json()["message"] == "供应商不存在"

    async with session_factory() as session:
        models_after = (await session.execute(select(func.count()).select_from(LLMModel))).scalar_one()
        assert models_after == models_before


# ---------------------------------------------------------------------------
# MD-12 ~ MD-13：不存在资源、权限撤销与跨模块边界
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
@pytest.mark.parametrize("method,path,kwargs", [
    ("PUT", "/api/v1/models/999999", {"json": {"name": "x"}}),
    ("DELETE", "/api/v1/models/999999", {}),
])
async def test_md12_nonexistent_model_returns_41003(client, admin, method, path, kwargs):
    resp = await client.request(method, path, headers=admin["headers"], **kwargs)
    assert resp.status_code == 200
    assert resp.json()["code"] == 41003
    assert resp.json()["message"] == "模型不存在"


@pytest.mark.asyncio
async def test_md12_revoked_model_update_permission_takes_effect_immediately(client, ctx, admin, session_factory):
    actor = await create_actor(session_factory, ["model:list", "model:update"])
    h = actor["headers"]

    first = await client.put(f"/api/v1/models/{ctx['model_id']}", headers=h, json={"description": "首次更新"})
    assert first.status_code == 200 and first.json()["code"] == 200

    async with session_factory() as session:
        list_perm = await get_permission_by_code(session, "model:list")
        list_perm_id = list_perm.id

    upd = await client.put(
        f"/api/v1/roles/{actor['role_id']}/permissions", headers=admin["headers"],
        json={"permission_ids": [list_perm_id]},
    )
    assert upd.status_code == 200 and upd.json()["code"] == 200

    second = await client.put(f"/api/v1/models/{ctx['model_id']}", headers=h, json={"description": "再次更新"})
    assert_unified_error(second, 403, 403, "无权限访问该资源")
    still_read = await client.get(f"/api/v1/models/{ctx['model_id']}", headers=h)
    assert still_read.status_code == 200 and still_read.json()["code"] == 200


@pytest.mark.asyncio
async def test_md13_provider_list_only_role_cannot_read_models(client, ctx, session_factory):
    actor = await create_actor(session_factory, ["provider:list"])
    h = actor["headers"]
    for url in ("/api/v1/models", f"/api/v1/models/{ctx['model_id']}"):
        resp = await client.get(url, headers=h)
        assert_unified_error(resp, 403, 403, "无权限访问该资源")
