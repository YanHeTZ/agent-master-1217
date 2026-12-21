"""Prompt 模块接口权限矩阵与业务回归测试（rbac-plan 3.6 / prompt-plan PR-01~PR-12）。

8 个接口：POST/GET /prompts、GET/PUT/DELETE /prompts/{id}、
POST /prompts/{id}/publish、GET /prompts/{id}/versions、POST /prompts/{id}/rollback。
"""
from __future__ import annotations

import pytest
import pytest_asyncio
from sqlalchemy import func, select

from src.modules.prompt.model import Prompt, PromptVersion
from test.api_utils import (
    EndpointCase,
    actor_for_case,
    assert_success,
    assert_unified_error,
    call_case,
    check_deleted,
)
from test.helpers import auth_headers, create_actor, get_user_by_username, make_client, unique_name


@pytest_asyncio.fixture
async def ctx(session_factory, business):
    async with session_factory() as session:
        other = Prompt(
            name="另一个 Prompt", description="other", category="general", tags=[],
            content="Other content", variables=[], version="v0.1", status="draft", created_by="admin",
        )
        session.add(other)
        await session.flush()
        other_version = PromptVersion(
            prompt_id=other.id, version="v0.1", content=other.content,
            changelog="初始版本", is_current=True, published_by="admin",
        )
        session.add(other_version)
        await session.commit()
        return {
            **business,
            "other_prompt_id": other.id,
            "other_prompt_version_id": other_version.id,
            "new_prompt_name": unique_name("新Prompt"),
        }


def _check_create(body, ctx, actor):
    data = body["data"]
    assert data["name"] == ctx["new_prompt_name"]
    assert data["version"] == "v0.1"
    assert data["status"] == "draft"
    assert data["tags"] == ["a", "b"]
    assert [v["name"] for v in data["variables"]] == ["name"]


def _check_list(body, ctx, actor):
    data = body["data"]
    assert set(data.keys()) == {"items", "total", "page", "page_size"}
    assert data["total"] >= 2
    assert any(p["id"] == ctx["prompt_id"] for p in data["items"])


def _check_detail(body, ctx, actor):
    data = body["data"]
    assert data["id"] == ctx["prompt_id"]
    assert data["content"] == ctx["prompt_content"]
    assert data["version"] == "v0.1"


def _check_update(body, ctx, actor):
    data = body["data"]
    assert data["name"] == "更新 Prompt"
    assert data["content"] == "Updated {{name}}"


def _check_publish(body, ctx, actor):
    data = body["data"]
    assert data["version"] == "v0.2"
    assert data["status"] == "published"


def _check_versions(body, ctx, actor):
    data = body["data"]
    assert isinstance(data, list) and data
    assert any(v["version"] == "v0.1" and v["is_current"] is True for v in data)


def _check_rollback(body, ctx, actor):
    data = body["data"]
    assert data["version"] == "v0.1"
    assert data["content"] == ctx["prompt_content"]


CASES: list[EndpointCase] = [
    EndpointCase(
        "POST", "/api/v1/prompts", "prompt:create",
        make_kwargs=lambda ctx: {"json": {
            "name": ctx["new_prompt_name"], "description": "新描述", "category": "general",
            "tags": ["a", "b"], "content": "Hello {{name}}",
            "variables": [{"name": "name", "type": "string", "description": "名称"}],
        }},
        check=_check_create,
    ),
    EndpointCase(
        "GET", "/api/v1/prompts", "prompt:list",
        make_kwargs=lambda ctx: {"params": {"page": 1, "page_size": 10}},
        check=_check_list,
    ),
    EndpointCase("GET", "/api/v1/prompts/{prompt_id}", "prompt:list", check=_check_detail,
                 name="GET /api/v1/prompts/{prompt_id}"),
    EndpointCase(
        "PUT", "/api/v1/prompts/{prompt_id}", "prompt:update",
        make_kwargs=lambda ctx: {"json": {"name": "更新 Prompt", "content": "Updated {{name}}"}},
        check=_check_update, name="PUT /api/v1/prompts/{prompt_id}",
    ),
    EndpointCase("DELETE", "/api/v1/prompts/{prompt_id}", "prompt:delete", check=check_deleted,
                 name="DELETE /api/v1/prompts/{prompt_id}"),
    EndpointCase(
        "POST", "/api/v1/prompts/{prompt_id}/publish", "prompt:publish",
        make_kwargs=lambda ctx: {"json": {"changelog": "发布说明"}},
        check=_check_publish, name="POST /api/v1/prompts/{prompt_id}/publish",
    ),
    EndpointCase("GET", "/api/v1/prompts/{prompt_id}/versions", "prompt:list", check=_check_versions,
                 name="GET /api/v1/prompts/{prompt_id}/versions"),
    EndpointCase(
        "POST", "/api/v1/prompts/{prompt_id}/rollback", "prompt:publish",
        make_kwargs=lambda ctx: {"json": {"version_id": ctx["prompt_version_id"]}},
        check=_check_rollback, name="POST /api/v1/prompts/{prompt_id}/rollback",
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
async def test_prompt_endpoint_requires_token(client, ctx, case):
    resp = await call_case(client, case, ctx)
    assert_unified_error(resp, 401, 401)


@pytest.mark.asyncio
@pytest.mark.parametrize("case", FORBIDDEN_CASES, ids=FORBIDDEN_IDS)
async def test_prompt_endpoint_forbidden_without_permission(client, ctx, outsider, case):
    resp = await call_case(client, case, ctx, outsider["headers"])
    assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_prompt_endpoint_admin_success(client, ctx, admin, case):
    resp = await call_case(client, case, ctx, admin["headers"])
    body = assert_success(resp)
    case.check(body, ctx, admin)


@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_prompt_endpoint_single_permission_role_success(client, ctx, session_factory, case):
    actor = await actor_for_case(session_factory, case)
    resp = await call_case(client, case, ctx, actor["headers"])
    body = assert_success(resp)
    case.check(body, ctx, actor)


# ---------------------------------------------------------------------------
# PR-03 ~ PR-07：operator 与自定义角色边界
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_pr03_pr04_operator_can_manage_and_publish_but_not_delete(client, ctx, operator):
    h = operator["headers"]
    listing = await client.get("/api/v1/prompts", headers=h)
    assert listing.status_code == 200 and listing.json()["code"] == 200

    created = await client.post("/api/v1/prompts", headers=h, json={
        "name": unique_name("op_prompt"), "content": "operator content",
    })
    assert created.status_code == 200 and created.json()["code"] == 200
    pid = created.json()["data"]["id"]

    updated = await client.put(f"/api/v1/prompts/{pid}", headers=h, json={"content": "operator updated"})
    assert updated.status_code == 200 and updated.json()["code"] == 200

    published = await client.post(f"/api/v1/prompts/{pid}/publish", headers=h, json={"changelog": "op publish"})
    assert published.status_code == 200 and published.json()["code"] == 200
    assert published.json()["data"]["version"] == "v0.2"

    # PR-04：operator 拥有 prompt:publish，可回滚
    rollback = await client.post(
        f"/api/v1/prompts/{ctx['prompt_id']}/rollback", headers=h,
        json={"version_id": ctx["prompt_version_id"]},
    )
    assert rollback.status_code == 200 and rollback.json()["code"] == 200

    # PR-03：operator 不可删除
    deleted = await client.delete(f"/api/v1/prompts/{pid}", headers=h)
    assert_unified_error(deleted, 403, 403, "无权限访问该资源")
    still = await client.get(f"/api/v1/prompts/{pid}", headers=h)
    assert still.status_code == 200 and still.json()["code"] == 200


@pytest.mark.asyncio
async def test_pr05_custom_role_only_prompt_list(client, ctx, session_factory):
    actor = await create_actor(session_factory, ["prompt:list"])
    h = actor["headers"]
    for url in ("/api/v1/prompts", f"/api/v1/prompts/{ctx['prompt_id']}", f"/api/v1/prompts/{ctx['prompt_id']}/versions"):
        resp = await client.get(url, headers=h)
        assert resp.status_code == 200 and resp.json()["code"] == 200, (url, resp.text)

    denied = [
        await client.post("/api/v1/prompts", headers=h, json={"name": "x", "content": "y"}),
        await client.put(f"/api/v1/prompts/{ctx['prompt_id']}", headers=h, json={"name": "x"}),
        await client.delete(f"/api/v1/prompts/{ctx['prompt_id']}", headers=h),
        await client.post(f"/api/v1/prompts/{ctx['prompt_id']}/publish", headers=h, json={}),
        await client.post(f"/api/v1/prompts/{ctx['prompt_id']}/rollback", headers=h, json={"version_id": ctx["prompt_version_id"]}),
    ]
    for resp in denied:
        assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
async def test_pr06_custom_role_create_and_update_cannot_publish(client, ctx, session_factory):
    actor = await create_actor(session_factory, ["prompt:create", "prompt:update"])
    h = actor["headers"]

    created = await client.post("/api/v1/prompts", headers=h, json={"name": unique_name("p6"), "content": "c"})
    assert created.status_code == 200 and created.json()["code"] == 200
    updated = await client.put(f"/api/v1/prompts/{ctx['prompt_id']}", headers=h, json={"description": "只读角色更新"})
    assert updated.status_code == 200 and updated.json()["code"] == 200

    denied = [
        await client.post(f"/api/v1/prompts/{ctx['prompt_id']}/publish", headers=h, json={}),
        await client.post(f"/api/v1/prompts/{ctx['prompt_id']}/rollback", headers=h, json={"version_id": ctx["prompt_version_id"]}),
        await client.delete(f"/api/v1/prompts/{ctx['prompt_id']}", headers=h),
    ]
    for resp in denied:
        assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
async def test_pr07_custom_role_update_only_cannot_publish(client, ctx, session_factory):
    actor = await create_actor(session_factory, ["prompt:update"])
    h = actor["headers"]
    ok = await client.put(f"/api/v1/prompts/{ctx['prompt_id']}", headers=h, json={"description": "更新"})
    assert ok.status_code == 200 and ok.json()["code"] == 200

    pub = await client.post(f"/api/v1/prompts/{ctx['prompt_id']}/publish", headers=h, json={})
    assert_unified_error(pub, 403, 403, "无权限访问该资源")
    rb = await client.post(f"/api/v1/prompts/{ctx['prompt_id']}/rollback", headers=h, json={"version_id": ctx["prompt_version_id"]})
    assert_unified_error(rb, 403, 403, "无权限访问该资源")


# ---------------------------------------------------------------------------
# PR-08 ~ PR-12：发布/回滚快照、归属校验与权限撤销
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_pr08_publish_creates_version_snapshot(client, ctx, admin):
    resp = await client.post(f"/api/v1/prompts/{ctx['prompt_id']}/publish", headers=admin["headers"],
                             json={"changelog": "v0.2 发布"})
    data = assert_success(resp)["data"]
    assert data["version"] == "v0.2"
    assert data["status"] == "published"

    versions_resp = await client.get(f"/api/v1/prompts/{ctx['prompt_id']}/versions", headers=admin["headers"])
    versions = assert_success(versions_resp)["data"]
    assert versions[0]["version"] == "v0.2"
    assert versions[0]["is_current"] is True
    assert versions[0]["content"] == data["content"]
    assert versions[0]["changelog"] == "v0.2 发布"
    old = [v for v in versions if v["version"] == "v0.1"]
    assert old and old[0]["is_current"] is False


@pytest.mark.asyncio
async def test_pr08_publish_records_published_by_current_user(client, ctx, admin):
    """prompt-plan：发布接口需补传当前登录用户名写入版本快照 published_by。"""
    resp = await client.post(f"/api/v1/prompts/{ctx['prompt_id']}/publish", headers=admin["headers"],
                             json={"changelog": "记录发布人"})
    assert_success(resp)

    versions_resp = await client.get(f"/api/v1/prompts/{ctx['prompt_id']}/versions", headers=admin["headers"])
    versions = assert_success(versions_resp)["data"]
    newest = versions[0]
    assert newest["version"] == "v0.2"
    assert newest["published_by"] == "admin", f"期望 published_by='admin'，实际 {newest['published_by']!r}"


@pytest.mark.asyncio
async def test_pr09_publish_twice_keeps_single_current_and_versions_need_list_only(client, ctx, admin, session_factory):
    await client.post(f"/api/v1/prompts/{ctx['prompt_id']}/publish", headers=admin["headers"], json={"changelog": "第一次"})
    second = await client.post(f"/api/v1/prompts/{ctx['prompt_id']}/publish", headers=admin["headers"], json={"changelog": "第二次"})
    assert assert_success(second)["data"]["version"] == "v0.3"

    versions_resp = await client.get(f"/api/v1/prompts/{ctx['prompt_id']}/versions", headers=admin["headers"])
    versions = assert_success(versions_resp)["data"]
    assert [v["version"] for v in versions[:2]] == ["v0.3", "v0.2"]
    assert sum(1 for v in versions if v["is_current"]) == 1
    assert versions[0]["is_current"] is True

    reader = await create_actor(session_factory, ["prompt:list"])
    listed = await client.get(f"/api/v1/prompts/{ctx['prompt_id']}/versions", headers=reader["headers"])
    assert listed.status_code == 200 and listed.json()["code"] == 200


@pytest.mark.asyncio
async def test_pr10_rollback_and_cross_prompt_rejection(client, ctx, admin):
    # 先修改内容并发布 v0.2，再回滚到 v0.1
    await client.put(f"/api/v1/prompts/{ctx['prompt_id']}", headers=admin["headers"], json={"content": "Changed content"})
    await client.post(f"/api/v1/prompts/{ctx['prompt_id']}/publish", headers=admin["headers"], json={"changelog": "变更"})

    rb = await client.post(
        f"/api/v1/prompts/{ctx['prompt_id']}/rollback", headers=admin["headers"],
        json={"version_id": ctx["prompt_version_id"]},
    )
    data = assert_success(rb)["data"]
    assert data["version"] == "v0.1"
    assert data["content"] == ctx["prompt_content"]

    versions = assert_success(
        await client.get(f"/api/v1/prompts/{ctx['prompt_id']}/versions", headers=admin["headers"])
    )["data"]
    current = [v for v in versions if v["is_current"]]
    assert len(current) == 1 and current[0]["version"] == "v0.1"

    # 跨 Prompt 回滚：使用另一个 Prompt 的 version_id
    cross = await client.post(
        f"/api/v1/prompts/{ctx['prompt_id']}/rollback", headers=admin["headers"],
        json={"version_id": ctx["other_prompt_version_id"]},
    )
    assert cross.status_code == 200
    body = cross.json()
    assert body["code"] == 42002
    assert body["message"] == "版本不存在"

    unchanged = await client.get(f"/api/v1/prompts/{ctx['prompt_id']}", headers=admin["headers"])
    assert assert_success(unchanged)["data"]["content"] == ctx["prompt_content"]


@pytest.mark.asyncio
async def test_pr11_delete_prompt_removes_prompt(client, ctx, admin, session_factory):
    # 默认 SQLite 未开启外键：先确认版本行存在，删除后必须由服务层显式清空
    async with session_factory() as session:
        versions_before = (
            await session.execute(
                select(func.count()).select_from(PromptVersion).where(PromptVersion.prompt_id == ctx["prompt_id"])
            )
        ).scalar_one()
    assert versions_before >= 1, "前置条件：种子 Prompt 应至少有一个版本记录"

    resp = await client.delete(f"/api/v1/prompts/{ctx['prompt_id']}", headers=admin["headers"])
    assert resp.status_code == 200 and resp.json()["code"] == 200

    detail = await client.get(f"/api/v1/prompts/{ctx['prompt_id']}", headers=admin["headers"])
    assert detail.status_code == 200
    assert detail.json()["code"] == 42001
    assert detail.json()["message"] == "Prompt 不存在"

    async with session_factory() as session:
        versions_after = (
            await session.execute(
                select(func.count()).select_from(PromptVersion).where(PromptVersion.prompt_id == ctx["prompt_id"])
            )
        ).scalar_one()
    assert versions_after == 0, "外键关闭时服务层必须显式删除 prompt_versions，不能依赖 FK 级联"


@pytest.mark.asyncio
async def test_pr12_revoked_publish_permission_takes_effect_immediately(client, ctx, admin, session_factory):
    actor = await create_actor(session_factory, ["prompt:publish"])
    h = actor["headers"]

    first = await client.post(f"/api/v1/prompts/{ctx['prompt_id']}/publish", headers=h, json={"changelog": "首次"})
    assert first.status_code == 200 and first.json()["code"] == 200

    strip = await client.put(
        f"/api/v1/roles/{actor['role_id']}/permissions", headers=admin["headers"],
        json={"permission_ids": []},
    )
    assert strip.status_code == 200 and strip.json()["code"] == 200

    second = await client.post(f"/api/v1/prompts/{ctx['prompt_id']}/publish", headers=h, json={"changelog": "再次"})
    assert_unified_error(second, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
async def test_pr11_fk_on_delete_prompt_cascades_versions(app, fk_session_factory, fake_redis):
    """PR-11（PRAGMA foreign_keys=ON 场景）：删除 Prompt 时 prompt_versions 级联删除。"""
    async with fk_session_factory() as session:
        prompt = Prompt(
            name=unique_name("fk_prompt"), description="fk", category="general", tags=[],
            content="fk content", variables=[], version="v0.1", status="draft", created_by="admin",
        )
        session.add(prompt)
        await session.flush()
        session.add(PromptVersion(
            prompt_id=prompt.id, version="v0.1", content=prompt.content,
            changelog="初始", is_current=True, published_by="admin",
        ))
        admin_user = await get_user_by_username(session, "admin")
        await session.commit()
        prompt_id = prompt.id
        admin_header = auth_headers(admin_user)

    async with make_client(app, fk_session_factory, fake_redis) as client:
        resp = await client.delete(f"/api/v1/prompts/{prompt_id}", headers=admin_header)
        assert resp.status_code == 200 and resp.json()["code"] == 200

    async with fk_session_factory() as session:
        assert await session.get(Prompt, prompt_id) is None
        versions = (
            await session.execute(
                select(func.count()).select_from(PromptVersion).where(PromptVersion.prompt_id == prompt_id)
            )
        ).scalar_one()
        assert versions == 0, "FK 开启时删除 Prompt 应级联清除版本记录"
