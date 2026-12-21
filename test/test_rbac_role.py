"""角色模块接口权限矩阵与业务回归测试（rbac-plan 3.2 / role-plan RL-01~RL-12）。

7 个接口：GET /roles/search、POST /roles、GET /roles/{id}、GET /roles/、
PUT /roles/{id}、DELETE /roles/{id}、PUT /roles/{id}/permissions。
"""
from __future__ import annotations

import contextlib
import io

import pytest
import pytest_asyncio
from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

import init_data
from src.modules.permission.model import Permission
from src.modules.role.model import Role, role_permissions, user_roles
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


@pytest_asyncio.fixture
async def ctx(session_factory):
    async with session_factory() as session:
        role = await create_role_with_permissions(
            session, ["role:list"], code=unique_name("target_role"), name="目标角色"
        )
        perm_list = await get_permission_by_code(session, "role:list")
        perm_create = await get_permission_by_code(session, "role:create")
        await session.commit()
        return {
            "role_id": role.id,
            "role_code": role.code,
            "new_role_code": unique_name("new_role"),
            "perm_list_id": perm_list.id,
            "perm_create_id": perm_create.id,
        }


def _check_search(body, ctx, actor):
    data = body["data"]
    assert set(data.keys()) == {"items", "total", "page", "page_size"}
    assert data["total"] >= 3
    assert any(r["code"] == ctx["role_code"] for r in data["items"])


def _check_create(body, ctx, actor):
    data = body["data"]
    assert data["code"] == ctx["new_role_code"]
    assert data["name"] == "新角色"
    assert data["description"] == "描述"


def _check_detail(body, ctx, actor):
    data = body["data"]
    assert data["id"] == ctx["role_id"]
    assert data["code"] == ctx["role_code"]
    assert "role:list" in {p["code"] for p in data["permissions"]}


def _check_list(body, ctx, actor):
    data = body["data"]
    codes = {r["code"] for r in data}
    assert {"admin", "operator", ctx["role_code"]} <= codes


def _check_update(body, ctx, actor):
    data = body["data"]
    assert data["name"] == "更新角色名"
    assert data["description"] == "更新描述"
    assert data["code"] == ctx["role_code"]


def _check_assign_perms(body, ctx, actor):
    data = body["data"]
    assert {p["code"] for p in data["permissions"]} == {"role:list", "role:create"}


CASES: list[EndpointCase] = [
    EndpointCase(
        "GET", "/api/v1/roles/search", "role:list",
        make_kwargs=lambda ctx: {"params": {"page": 1, "page_size": 10}},
        check=_check_search, name="GET /api/v1/roles/search",
    ),
    EndpointCase(
        "POST", "/api/v1/roles", "role:create",
        make_kwargs=lambda ctx: {"json": {
            "code": ctx["new_role_code"], "name": "新角色", "description": "描述",
        }},
        check=_check_create, name="POST /api/v1/roles",
    ),
    EndpointCase("GET", "/api/v1/roles/{role_id}", "role:list", check=_check_detail,
                 name="GET /api/v1/roles/{role_id}"),
    EndpointCase("GET", "/api/v1/roles/", "role:list", check=_check_list, name="GET /api/v1/roles/"),
    EndpointCase(
        "PUT", "/api/v1/roles/{role_id}", "role:update",
        make_kwargs=lambda ctx: {"json": {"name": "更新角色名", "description": "更新描述"}},
        check=_check_update, name="PUT /api/v1/roles/{role_id}",
    ),
    EndpointCase("DELETE", "/api/v1/roles/{role_id}", "role:delete", check=check_deleted,
                 name="DELETE /api/v1/roles/{role_id}"),
    EndpointCase(
        "PUT", "/api/v1/roles/{role_id}/permissions", "role:assign",
        make_kwargs=lambda ctx: {"json": {"permission_ids": [ctx["perm_list_id"], ctx["perm_create_id"]]}},
        check=_check_assign_perms, name="PUT /api/v1/roles/{role_id}/permissions",
    ),
]

CASE_IDS = [c.id for c in CASES]
FORBIDDEN_CASES = [c for c in CASES if c.permission is not None]
FORBIDDEN_IDS = [c.id for c in FORBIDDEN_CASES]


# ---------------------------------------------------------------------------
# 通用 401 / 403 / 成功覆盖（7 个接口逐接口）
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_role_endpoint_requires_token(client, ctx, case):
    resp = await call_case(client, case, ctx)
    assert_unified_error(resp, 401, 401)


@pytest.mark.asyncio
@pytest.mark.parametrize("case", FORBIDDEN_CASES, ids=FORBIDDEN_IDS)
async def test_role_endpoint_forbidden_without_permission(client, ctx, outsider, case):
    resp = await call_case(client, case, ctx, outsider["headers"])
    assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_role_endpoint_admin_success(client, ctx, admin, case):
    resp = await call_case(client, case, ctx, admin["headers"])
    body = assert_success(resp)
    case.check(body, ctx, admin)


@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_role_endpoint_single_permission_role_success(client, ctx, session_factory, case):
    actor = await actor_for_case(session_factory, case)
    resp = await call_case(client, case, ctx, actor["headers"])
    body = assert_success(resp)
    case.check(body, ctx, actor)


# ---------------------------------------------------------------------------
# RL-03 ~ RL-05：operator 与自定义角色边界
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_rl03_operator_cannot_manage_roles(client, ctx, operator):
    for method, url, kwargs in [
        ("GET", "/api/v1/roles/search", {}),
        ("GET", "/api/v1/roles/", {}),
        ("POST", "/api/v1/roles", {"json": {"code": unique_name("op_role"), "name": "x"}}),
        ("PUT", f"/api/v1/roles/{ctx['role_id']}", {"json": {"name": "x"}}),
        ("DELETE", f"/api/v1/roles/{ctx['role_id']}", {}),
    ]:
        resp = await client.request(method, url, headers=operator["headers"], **kwargs)
        assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
async def test_rl04_custom_role_only_role_list(client, ctx, session_factory):
    actor = await create_actor(session_factory, ["role:list"])
    h = actor["headers"]
    for url in ("/api/v1/roles/search", f"/api/v1/roles/{ctx['role_id']}", "/api/v1/roles/"):
        resp = await client.get(url, headers=h)
        assert resp.status_code == 200 and resp.json()["code"] == 200, (url, resp.text)

    denied = [
        await client.post("/api/v1/roles", headers=h, json={"code": unique_name("deny"), "name": "x"}),
        await client.put(f"/api/v1/roles/{ctx['role_id']}", headers=h, json={"name": "x"}),
        await client.delete(f"/api/v1/roles/{ctx['role_id']}", headers=h),
        await client.put(f"/api/v1/roles/{ctx['role_id']}/permissions", headers=h, json={"permission_ids": []}),
    ]
    for resp in denied:
        assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
async def test_rl05_custom_role_only_role_create(client, ctx, session_factory):
    actor = await create_actor(session_factory, ["role:create"])
    resp = await client.post(
        "/api/v1/roles", headers=actor["headers"],
        json={"code": ctx["new_role_code"], "name": "仅创建权限"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] == 200
    assert body["data"]["code"] == ctx["new_role_code"]


# ---------------------------------------------------------------------------
# RL-06 ~ RL-10：业务回归
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_rl06_duplicate_role_code_returns_biz_error_without_insert(client, admin, session_factory):
    code = unique_name("dup_role")
    first = await client.post("/api/v1/roles", headers=admin["headers"], json={"code": code, "name": "首次"})
    assert first.status_code == 200 and first.json()["code"] == 200

    second = await client.post("/api/v1/roles", headers=admin["headers"], json={"code": code, "name": "重复"})
    assert second.status_code == 200, second.text
    body = second.json()
    assert body["code"] == 31002, f"重复角色码应返回整数业务码 31002，实际 {body}"
    assert "已经存在" in body["message"]

    async with session_factory() as session:
        count = (
            await session.execute(select(func.count()).select_from(Role).where(Role.code == code))
        ).scalar_one()
        assert count == 1


@pytest.mark.asyncio
async def test_rl07_update_role_ignores_extra_code_field(client, ctx, admin):
    resp = await client.put(
        f"/api/v1/roles/{ctx['role_id']}", headers=admin["headers"],
        json={"name": "改名后", "description": "改描述", "code": "hacked_code"},
    )
    data = assert_success(resp)["data"]
    assert data["code"] == ctx["role_code"]
    assert data["name"] == "改名后"
    assert data["description"] == "改描述"

    detail = await client.get(f"/api/v1/roles/{ctx['role_id']}", headers=admin["headers"])
    detail_data = assert_success(detail)["data"]
    assert detail_data["code"] == ctx["role_code"]
    assert detail_data["name"] == "改名后"


@pytest.mark.asyncio
async def test_rl08_assign_permissions_with_nonexistent_id_keeps_bindings(client, ctx, admin):
    resp = await client.put(
        f"/api/v1/roles/{ctx['role_id']}/permissions", headers=admin["headers"],
        json={"permission_ids": [ctx["perm_list_id"], 999999]},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] == 31003, f"无效权限 ID 应返回整数业务码 31003，实际 {body}"
    assert "无效" in body["message"] or "不存在" in body["message"]

    detail = await client.get(f"/api/v1/roles/{ctx['role_id']}", headers=admin["headers"])
    assert {p["code"] for p in assert_success(detail)["data"]["permissions"]} == {"role:list"}


@pytest.mark.asyncio
async def test_rl08_nonexistent_role_returns_integer_31001(client, admin):
    """遗留回归：RoleService 缺省不存在角色使用整数业务码 31001。"""
    detail = await client.get("/api/v1/roles/999999", headers=admin["headers"])
    assert detail.status_code == 200
    body = detail.json()
    assert body["code"] == 31001, body
    assert "不存在" in body["message"]

    updated = await client.put("/api/v1/roles/999999", headers=admin["headers"], json={"name": "x"})
    assert updated.status_code == 200
    body2 = updated.json()
    assert body2["code"] == 31001, body2
    assert "不存在" in body2["message"]


@pytest.mark.asyncio
async def test_rl09_assign_permissions_replaces_whole_set(client, admin, session_factory):
    async with session_factory() as session:
        role = await create_role_with_permissions(session, [], code=unique_name("replace_role"))
        perm_a = await get_permission_by_code(session, "role:list")
        perm_b = await get_permission_by_code(session, "role:create")
        await session.commit()
        role_id, perm_a_id, perm_b_id = role.id, perm_a.id, perm_b.id
        perm_count_before = (await session.execute(select(func.count()).select_from(Permission))).scalar_one()

    first = await client.put(
        f"/api/v1/roles/{role_id}/permissions", headers=admin["headers"],
        json={"permission_ids": [perm_a_id, perm_b_id]},
    )
    assert {p["code"] for p in assert_success(first)["data"]["permissions"]} == {"role:list", "role:create"}

    second = await client.put(
        f"/api/v1/roles/{role_id}/permissions", headers=admin["headers"],
        json={"permission_ids": [perm_a_id]},
    )
    assert {p["code"] for p in assert_success(second)["data"]["permissions"]} == {"role:list"}

    async with session_factory() as session:
        assert (await session.execute(select(func.count()).select_from(Permission))).scalar_one() == perm_count_before


@pytest.mark.asyncio
async def test_rl10_role_assign_does_not_imply_permission_list(client, ctx, session_factory):
    actor = await create_actor(session_factory, ["role:assign"])
    h = actor["headers"]

    resp = await client.put(
        f"/api/v1/roles/{ctx['role_id']}/permissions", headers=h,
        json={"permission_ids": [ctx["perm_list_id"]]},
    )
    assert resp.status_code == 200 and resp.json()["code"] == 200

    perms = await client.get("/api/v1/permissions/", headers=h)
    assert_unified_error(perms, 403, 403, "无权限访问该资源")


# ---------------------------------------------------------------------------
# RL-11 ~ RL-12：删除角色与内置角色绑定重置
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_rl11_delete_role_removes_role_and_its_permission_effect(client, admin, session_factory):
    async with session_factory() as session:
        role = await create_role_with_permissions(session, ["agent:list"], code=unique_name("del_role"))
        user = await create_user(session, roles=[role])
        await session.commit()
        role_id, user_id = role.id, user.id

    # 删除前：用户拥有 agent:list
    before = await client.get("/api/v1/users/me", headers={"Authorization": _token(user_id, user.username)})
    assert "agent:list" in before.json()["data"]["permissions"]

    resp = await client.delete(f"/api/v1/roles/{role_id}", headers=admin["headers"])
    assert assert_success(resp)["data"] is None

    async with session_factory() as session:
        assert await session.get(Role, role_id) is None
        # permissions 表行数不受影响
        assert (await session.execute(select(func.count()).select_from(Permission))).scalar_one() >= 46

    # 被删除角色不再贡献权限（关联行是否残留取决于 SQLite 外键配置）
    after = await client.get("/api/v1/users/me", headers={"Authorization": _token(user_id, user.username)})
    assert after.status_code == 200
    assert "agent:list" not in after.json()["data"]["permissions"]

    roles = await client.get(f"/api/v1/users/{user_id}/roles", headers=admin["headers"])
    assert assert_success(roles)["data"] == []


def _token(user_id: int, username: str | None = None) -> str:
    from test.helpers import bearer, token_for
    return bearer(token_for(user_id))["Authorization"]


@pytest.mark.asyncio
async def test_rl11_fk_on_delete_role_clears_join_tables(app, fk_session_factory, fake_redis):
    """RL-11（PRAGMA foreign_keys=ON 场景）：删除角色时关联行被级联清除。"""
    async with fk_session_factory() as session:
        role = await create_role_with_permissions(session, ["agent:list"], code=unique_name("fk_role"))
        user = await create_user(session, roles=[role])
        admin_user = await get_user_by_username(session, "admin")
        await session.commit()
        role_id, user_id = role.id, user.id
        admin_header = auth_headers(admin_user)

    async with make_client(app, fk_session_factory, fake_redis) as client:
        resp = await client.delete(f"/api/v1/roles/{role_id}", headers=admin_header)
        assert resp.status_code == 200 and resp.json()["code"] == 200

    async with fk_session_factory() as session:
        remaining_role_perms = (
            await session.execute(
                select(func.count()).select_from(role_permissions).where(role_permissions.c.role_id == role_id)
            )
        ).scalar_one()
        remaining_user_roles = (
            await session.execute(
                select(func.count()).select_from(user_roles).where(user_roles.c.user_id == user_id)
            )
        ).scalar_one()
        assert remaining_role_perms == 0, "FK 开启时 role_permissions 应级联删除"
        assert remaining_user_roles == 0, "FK 开启时 user_roles 应级联删除"
        # 用户与权限行本身不受影响
        from src.modules.user.model import User
        assert await session.get(User, user_id) is not None
        assert (await session.execute(select(func.count()).select_from(Permission))).scalar_one() == 46


@pytest.mark.asyncio
async def test_rl12_resync_restores_operator_bindings_and_keeps_custom_role(client, session_factory):
    async with session_factory() as session:
        operator_role = (
            await session.execute(select(Role).options(selectinload(Role.permissions)).where(Role.code == "operator"))
        ).scalar_one()
        extra = await get_permission_by_code(session, "agent:delete")
        operator_role.permissions.append(extra)
        custom = await create_role_with_permissions(session, ["custom:keep"], code=unique_name("custom_keep"))
        await session.commit()
        custom_code = custom.code

    async with session_factory() as session:
        with contextlib.redirect_stdout(io.StringIO()):
            await init_data.sync_rbac(session)
        await session.commit()

    async with session_factory() as session:
        operator_role = (
            await session.execute(select(Role).options(selectinload(Role.permissions)).where(Role.code == "operator"))
        ).scalar_one()
        assert {p.code for p in operator_role.permissions} == set(init_data.OPERATOR_PERMISSION_CODES)
        assert len(operator_role.permissions) == 19

        custom_role = (
            await session.execute(select(Role).options(selectinload(Role.permissions)).where(Role.code == custom_code))
        ).scalar_one()
        assert {p.code for p in custom_role.permissions} == {"custom:keep"}

        # operator 种子账号未被破坏
        operator_user = await get_user_by_username(session, "operator")
        assert operator_user is not None and operator_user.is_active is True


@pytest.mark.asyncio
async def test_rl11_default_sqlite_delete_role_clears_associations_and_prevents_id_reuse_leak(
    client, admin, session_factory
):
    """默认 SQLite（PRAGMA foreign_keys=OFF）下，删除角色由服务层显式清理关联行。"""
    async with session_factory() as session:
        role = await create_role_with_permissions(session, ["agent:list"], code=unique_name("legacy_role"))
        user = await create_user(session, roles=[role])
        await session.commit()
        role_id, user_id = role.id, user.id

    async with session_factory() as session:
        role_perm_rows = (
            await session.execute(
                select(func.count()).select_from(role_permissions).where(role_permissions.c.role_id == role_id)
            )
        ).scalar_one()
        user_role_rows = (
            await session.execute(
                select(func.count()).select_from(user_roles).where(user_roles.c.role_id == role_id)
            )
        ).scalar_one()
        assert role_perm_rows == 1
        assert user_role_rows == 1

    resp = await client.delete(f"/api/v1/roles/{role_id}", headers=admin["headers"])
    assert resp.status_code == 200 and resp.json()["code"] == 200

    async with session_factory() as session:
        assert (
            await session.execute(
                select(func.count()).select_from(role_permissions).where(role_permissions.c.role_id == role_id)
            )
        ).scalar_one() == 0, "默认 SQLite 下删除角色应清理 role_permissions 关联行"
        assert (
            await session.execute(
                select(func.count()).select_from(user_roles).where(user_roles.c.role_id == role_id)
            )
        ).scalar_one() == 0, "默认 SQLite 下删除角色应清理 user_roles 关联行"

    # 再创建角色：SQLite 默认会复用被删除的最大 rowid；若复用同 id，新角色不得继承旧关联
    new_code = unique_name("recreated_role")
    created = await client.post(
        "/api/v1/roles", headers=admin["headers"], json={"code": new_code, "name": "重建角色"},
    )
    new_data = assert_success(created)["data"]
    new_role_id = new_data["id"]
    assert new_role_id == role_id, "前提校验：SQLite 默认应复用被删除的最大 rowid"

    detail = await client.get(f"/api/v1/roles/{new_role_id}", headers=admin["headers"])
    detail_data = assert_success(detail)["data"]
    assert detail_data["code"] == new_code
    assert detail_data["permissions"] == [], "复用 id 的新角色不得继承旧角色的权限绑定"

    async with session_factory() as session:
        assert (
            await session.execute(
                select(func.count())
                .select_from(role_permissions)
                .where(role_permissions.c.role_id == new_role_id)
            )
        ).scalar_one() == 0
        assert (
            await session.execute(
                select(func.count()).select_from(user_roles).where(user_roles.c.role_id == new_role_id)
            )
        ).scalar_one() == 0

        from src.modules.user.model import User
        user_after = (
            await session.execute(select(User).options(selectinload(User.roles)).where(User.id == user_id))
        ).scalar_one()
        assert user_after.roles == [], "原用户不得因 id 复用而重新获得该角色"

    roles_resp = await client.get(f"/api/v1/users/{user_id}/roles", headers=admin["headers"])
    assert assert_success(roles_resp)["data"] == []
