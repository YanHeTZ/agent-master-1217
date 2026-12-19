"""权限模块接口权限矩阵与业务回归测试（rbac-plan 3.3 / permission-plan PM-01~PM-12）。

6 个接口：GET /permissions/search、GET /permissions/{id}、GET /permissions/、
POST /permissions、PUT /permissions/{id}、DELETE /permissions/{id}。
"""
from __future__ import annotations

import pytest
import pytest_asyncio
from sqlalchemy import func, select

import init_data
from src.modules.permission.model import Permission
from src.modules.role.model import Role, role_permissions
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
    create_role_with_permissions,
    create_user,
    get_permission_by_code,
    get_user_by_username,
    make_client,
    unique_name,
)

TMP_PERMISSION_CODE = "tmp:perm"
NEW_PERMISSION_CODE = "new:perm"


@pytest_asyncio.fixture
async def ctx(session_factory):
    async with session_factory() as session:
        existing = await get_permission_by_code(session, "user:list")
        disposable = await get_permission_by_code(session, TMP_PERMISSION_CODE)
        if disposable is None:
            disposable = Permission(code=TMP_PERMISSION_CODE, name="临时权限", description="待更新")
            session.add(disposable)
            await session.flush()
        assign_role = await create_role_with_permissions(
            session, [], code=unique_name("assign_role"), name="授权测试角色"
        )
        await session.commit()
        return {
            "existing_perm_id": existing.id,
            "existing_perm_code": existing.code,
            "tmp_perm_id": disposable.id,
            "assign_role_id": assign_role.id,
            "new_perm_code": unique_name(NEW_PERMISSION_CODE),
        }


def _check_search(body, ctx, actor):
    data = body["data"]
    assert set(data.keys()) == {"items", "total", "page", "page_size"}
    assert data["total"] >= 5
    assert all("user" in (p["code"] + p["name"]) for p in data["items"])


def _check_detail(body, ctx, actor):
    data = body["data"]
    assert data["id"] == ctx["existing_perm_id"]
    assert data["code"] == ctx["existing_perm_code"] == "user:list"


def _check_list(body, ctx, actor):
    data = body["data"]
    assert isinstance(data, list)
    codes = {p["code"] for p in data}
    assert {"*", "user:list"} <= codes
    assert len(data) >= 46


def _check_create(body, ctx, actor):
    data = body["data"]
    assert data["code"] == ctx["new_perm_code"]
    assert data["name"] == "新权限"
    assert data["description"] == "新权限描述"


def _check_update(body, ctx, actor):
    data = body["data"]
    assert data["id"] == ctx["tmp_perm_id"]
    assert data["code"] == TMP_PERMISSION_CODE
    assert data["name"] == "更新权限名"
    assert data["description"] == "更新描述"


CASES: list[EndpointCase] = [
    EndpointCase(
        "GET", "/api/v1/permissions/search", "permission:list",
        make_kwargs=lambda ctx: {"params": {"page": 1, "page_size": 10, "keyword": "user"}},
        check=_check_search,
    ),
    EndpointCase("GET", "/api/v1/permissions/{existing_perm_id}", "permission:list", check=_check_detail,
                 name="GET /api/v1/permissions/{permission_id}"),
    EndpointCase("GET", "/api/v1/permissions/", "permission:list", check=_check_list,
                 name="GET /api/v1/permissions/"),
    EndpointCase(
        "POST", "/api/v1/permissions", "permission:create",
        make_kwargs=lambda ctx: {"json": {
            "code": ctx["new_perm_code"], "name": "新权限", "description": "新权限描述",
        }},
        check=_check_create,
    ),
    EndpointCase(
        "PUT", "/api/v1/permissions/{permission_id}", "permission:update",
        make_kwargs=lambda ctx: {"json": {"name": "更新权限名", "description": "更新描述"}},
        check=_check_update, name="PUT /api/v1/permissions/{permission_id}",
    ),
    EndpointCase("DELETE", "/api/v1/permissions/{permission_id}", "permission:delete",
                 check=check_deleted, name="DELETE /api/v1/permissions/{permission_id}"),
]

CASE_IDS = [c.id for c in CASES]
FORBIDDEN_CASES = [c for c in CASES if c.permission is not None]
FORBIDDEN_IDS = [c.id for c in FORBIDDEN_CASES]


def _inject(ctx):
    return {**ctx, "permission_id": ctx["tmp_perm_id"]}


# ---------------------------------------------------------------------------
# 通用 401 / 403 / 成功覆盖（6 个接口逐接口）
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_permission_endpoint_requires_token(client, ctx, case):
    resp = await call_case(client, case, _inject(ctx))
    assert_unified_error(resp, 401, 401)


@pytest.mark.asyncio
@pytest.mark.parametrize("case", FORBIDDEN_CASES, ids=FORBIDDEN_IDS)
async def test_permission_endpoint_forbidden_without_permission(client, ctx, outsider, case):
    resp = await call_case(client, case, _inject(ctx), outsider["headers"])
    assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_permission_endpoint_admin_success(client, ctx, admin, case):
    resp = await call_case(client, case, _inject(ctx), admin["headers"])
    body = assert_success(resp)
    case.check(body, _inject(ctx), admin)


@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_permission_endpoint_single_permission_role_success(client, ctx, session_factory, case):
    actor = await actor_for_case(session_factory, case)
    resp = await call_case(client, case, _inject(ctx), actor["headers"])
    body = assert_success(resp)
    case.check(body, _inject(ctx), actor)


# ---------------------------------------------------------------------------
# PM-03 ~ PM-08：权限边界与业务回归
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_pm03_operator_cannot_manage_permissions(client, operator):
    for method, url, kwargs in [
        ("GET", "/api/v1/permissions/search", {}),
        ("GET", "/api/v1/permissions/", {}),
        ("POST", "/api/v1/permissions", {"json": {"code": unique_name("op_perm"), "name": "x"}}),
    ]:
        resp = await client.request(method, url, headers=operator["headers"], **kwargs)
        assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
async def test_pm04_custom_role_only_permission_list(client, ctx, session_factory):
    actor = await create_actor(session_factory, ["permission:list"])
    h = actor["headers"]
    for url in ("/api/v1/permissions/search", f"/api/v1/permissions/{ctx['existing_perm_id']}", "/api/v1/permissions/"):
        resp = await client.get(url, headers=h)
        assert resp.status_code == 200 and resp.json()["code"] == 200, (url, resp.text)

    denied = [
        await client.post("/api/v1/permissions", headers=h, json={"code": unique_name("deny"), "name": "x"}),
        await client.put(f"/api/v1/permissions/{ctx['tmp_perm_id']}", headers=h, json={"name": "x"}),
        await client.delete(f"/api/v1/permissions/{ctx['tmp_perm_id']}", headers=h),
    ]
    for resp in denied:
        assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
async def test_pm05_create_duplicate_permission_code(client, admin, session_factory):
    code = unique_name("dup:perm")
    first = await client.post("/api/v1/permissions", headers=admin["headers"], json={"code": code, "name": "首次"})
    assert assert_success(first)["data"]["code"] == code

    second = await client.post("/api/v1/permissions", headers=admin["headers"], json={"code": code, "name": "重复"})
    assert second.status_code == 200
    body = second.json()
    assert body["code"] == 30001
    assert body["message"] == "权限码已存在"

    async with session_factory() as session:
        count = (
            await session.execute(select(func.count()).select_from(Permission).where(Permission.code == code))
        ).scalar_one()
        assert count == 1


@pytest.mark.asyncio
async def test_pm06_created_permission_is_listed(client, admin):
    code = unique_name("listed:perm")
    resp = await client.post("/api/v1/permissions", headers=admin["headers"], json={"code": code, "name": "新权限"})
    assert resp.status_code == 200 and resp.json()["code"] == 200

    listing = await client.get("/api/v1/permissions/", headers=admin["headers"])
    codes = {p["code"] for p in assert_success(listing)["data"]}
    assert code in codes


@pytest.mark.asyncio
async def test_pm07_update_permission_ignores_code_field(client, ctx, admin):
    resp = await client.put(
        f"/api/v1/permissions/{ctx['existing_perm_id']}", headers=admin["headers"],
        json={"name": "用户查看（改名）", "description": "新描述", "code": "hacked:code"},
    )
    data = assert_success(resp)["data"]
    assert data["code"] == "user:list"
    assert data["name"] == "用户查看（改名）"
    assert data["description"] == "新描述"


@pytest.mark.asyncio
async def test_pm08_update_nonexistent_permission(client, admin):
    resp = await client.put(
        "/api/v1/permissions/999999", headers=admin["headers"],
        json={"name": "不存在"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] == 40003
    assert body["message"] == "权限不存在"


# ---------------------------------------------------------------------------
# PM-09 ~ PM-12：删除、即时生效与种子数量
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_pm09_delete_bound_permission_updates_role_effect(client, admin, session_factory):
    async with session_factory() as session:
        perm = Permission(code=unique_name("bound:perm"), name="被绑定权限")
        session.add(perm)
        await session.flush()
        role = await create_role_with_permissions(
            session, [], code=unique_name("bound_role"),
        )
        role.permissions = [perm]
        await session.commit()
        perm_id, role_id, perm_code = perm.id, role.id, perm.code

    async with session_factory() as session:
        roles_before = (await session.execute(select(func.count()).select_from(Role))).scalar_one()

    resp = await client.delete(f"/api/v1/permissions/{perm_id}", headers=admin["headers"])
    assert resp.status_code == 200 and resp.json()["code"] == 200

    async with session_factory() as session:
        assert await session.get(Permission, perm_id) is None
        assert (await session.execute(select(func.count()).select_from(Role))).scalar_one() == roles_before

    detail = await client.get(f"/api/v1/roles/{role_id}", headers=admin["headers"])
    assert perm_code not in {p["code"] for p in assert_success(detail)["data"]["permissions"]}


@pytest.mark.asyncio
async def test_pm10_permission_deletion_takes_effect_immediately(client, admin, session_factory):
    actor = await create_actor(session_factory, ["tool:list"])
    before = await client.get("/api/v1/tools", headers=actor["headers"])
    assert before.status_code == 200 and before.json()["code"] == 200

    async with session_factory() as session:
        perm = await get_permission_by_code(session, "tool:list")
        perm_id = perm.id

    deleted = await client.delete(f"/api/v1/permissions/{perm_id}", headers=admin["headers"])
    assert deleted.status_code == 200 and deleted.json()["code"] == 200

    after = await client.get("/api/v1/tools", headers=actor["headers"])
    assert_unified_error(after, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
async def test_pm11_permission_list_returns_46_seed_permissions(client, admin):
    resp = await client.get("/api/v1/permissions/", headers=admin["headers"])
    data = assert_success(resp)["data"]
    assert len(data) == 46, f"应返回全部 46 条种子权限（无分页截断），实际 {len(data)}"
    expected = {code for code, _, _ in init_data.PERMISSION_DEFS}
    assert {p["code"] for p in data} == expected


@pytest.mark.asyncio
async def test_pm12_role_assign_without_permission_list_cannot_read_permissions(client, ctx, session_factory):
    actor = await create_actor(session_factory, ["role:assign"])
    h = actor["headers"]

    assign = await client.put(
        f"/api/v1/roles/{ctx['assign_role_id']}/permissions",
        headers=h, json={"permission_ids": [ctx["existing_perm_id"]]},
    )
    assert assign.status_code == 200 and assign.json()["code"] == 200

    perms = await client.get("/api/v1/permissions/", headers=h)
    assert_unified_error(perms, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
async def test_pm09_fk_on_delete_permission_clears_role_bindings(app, fk_session_factory, fake_redis):
    """PM-09（PRAGMA foreign_keys=ON 场景）：删除权限时 role_permissions 关联行级联清除。"""
    async with fk_session_factory() as session:
        perm = Permission(code=unique_name("fk:bound"), name="FK 绑定权限")
        session.add(perm)
        await session.flush()
        role = await create_role_with_permissions(session, [], code=unique_name("fk_bound_role"))
        role.permissions = [perm]
        admin_user = await get_user_by_username(session, "admin")
        await session.commit()
        perm_id, role_id = perm.id, role.id
        admin_header = auth_headers(admin_user)

    async with make_client(app, fk_session_factory, fake_redis) as client:
        resp = await client.delete(f"/api/v1/permissions/{perm_id}", headers=admin_header)
        assert resp.status_code == 200 and resp.json()["code"] == 200

    async with fk_session_factory() as session:
        remaining = (
            await session.execute(
                select(func.count())
                .select_from(role_permissions)
                .where(role_permissions.c.permission_id == perm_id)
            )
        ).scalar_one()
        assert remaining == 0, "FK 开启时删除权限应级联清除 role_permissions"
        assert await session.get(Permission, perm_id) is None
        assert await session.get(Role, role_id) is not None


@pytest.mark.asyncio
async def test_pm09_default_sqlite_delete_bound_permission_clears_bindings_and_revokes_access(
    client, admin, session_factory
):
    """默认 SQLite（PRAGMA foreign_keys=OFF）下：删除被绑定的权限会清理 role_permissions 且立即失效。"""
    async with session_factory() as session:
        tool_list = await get_permission_by_code(session, "tool:list")
        role = await create_role_with_permissions(session, [], code=unique_name("perm_cleanup_role"))
        role.permissions = [tool_list]
        user = await create_user(session, roles=[role])
        await session.commit()
        perm_id, role_id = tool_list.id, role.id
        user_headers = auth_headers(user)

    before = await client.get("/api/v1/tools", headers=user_headers)
    assert before.status_code == 200 and before.json()["code"] == 200

    async with session_factory() as session:
        assert (
            await session.execute(
                select(func.count())
                .select_from(role_permissions)
                .where(role_permissions.c.permission_id == perm_id)
            )
        ).scalar_one() >= 1

    resp = await client.delete(f"/api/v1/permissions/{perm_id}", headers=admin["headers"])
    assert resp.status_code == 200 and resp.json()["code"] == 200

    async with session_factory() as session:
        assert (
            await session.execute(
                select(func.count())
                .select_from(role_permissions)
                .where(role_permissions.c.permission_id == perm_id)
            )
        ).scalar_one() == 0, "默认 SQLite 下删除权限应清理 role_permissions 关联行"
        assert await session.get(Permission, perm_id) is None

    after = await client.get("/api/v1/tools", headers=user_headers)
    assert_unified_error(after, 403, 403, "无权限访问该资源")
