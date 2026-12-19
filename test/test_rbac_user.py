"""用户模块接口权限矩阵与业务回归测试（rbac-plan 3.1 / user-plan US-01~US-13）。

8 个接口：POST /users、GET /users/search、GET /users/me、GET /users/{id}、
GET /users、PUT /users/{id}/roles、GET /users/{id}/roles、DELETE /users/{id}。
"""
from __future__ import annotations

import pytest
import pytest_asyncio
from sqlalchemy import func, select

import init_data
from src.modules.permission.model import Permission
from src.modules.role.model import Role, user_roles
from src.modules.user.model import User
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
    unique_name,
)

ME_KEYS = {"id", "username", "email", "is_active", "is_superuser", "roles", "permissions"}


# ---------------------------------------------------------------------------
# 上下文夹具
# ---------------------------------------------------------------------------

@pytest_asyncio.fixture
async def ctx(session_factory):
    async with session_factory() as session:
        role = await create_role_with_permissions(
            session, ["user:list"], code=unique_name("target_role"), name="目标角色"
        )
        role_a = await create_role_with_permissions(session, ["user:list"], code=unique_name("role_a"), name="角色A")
        role_b = await create_role_with_permissions(session, ["agent:list"], code=unique_name("role_b"), name="角色B")
        target = await create_user(session, unique_name("target_user"))
        assigned = await create_user(session, unique_name("assigned_user"), roles=[role])
        await session.commit()
        return {
            "target_user_id": target.id,
            "target_username": target.username,
            "assigned_user_id": assigned.id,
            "target_role_id": role.id,
            "target_role_code": role.code,
            "role_a_id": role_a.id,
            "role_a_code": role_a.code,
            "role_b_id": role_b.id,
            "role_b_code": role_b.code,
            "new_username": unique_name("created_user"),
            "new_email": f"{unique_name('created_user')}@example.com",
        }


# ---------------------------------------------------------------------------
# 检查函数
# ---------------------------------------------------------------------------

def _check_create(body, ctx, actor):
    data = body["data"]
    assert data["username"] == ctx["new_username"]
    assert data["email"] == ctx["new_email"]
    assert data["is_active"] is True
    assert "hashed_password" not in data


def _check_search(body, ctx, actor):
    data = body["data"]
    assert set(data.keys()) == {"items", "total", "page", "page_size"}
    assert isinstance(data["items"], list)


def _check_me(body, ctx, actor):
    data = body["data"]
    assert set(data.keys()) == ME_KEYS
    assert data["username"] == actor["username"]
    assert isinstance(data["roles"], list)
    for role in data["roles"]:
        assert set(role.keys()) == {"id", "code", "name"}, role
    assert isinstance(data["permissions"], list)


def _check_detail(body, ctx, actor):
    data = body["data"]
    assert data["id"] == ctx["target_user_id"]
    assert data["username"] == ctx["target_username"]
    assert isinstance(data["roles"], list)


def _check_list(body, ctx, actor):
    data = body["data"]
    assert isinstance(data, list)
    usernames = {u["username"] for u in data}
    assert {"admin", "operator", ctx["target_username"]} <= usernames


def _check_assign(body, ctx, actor):
    data = body["data"]
    assert ctx["target_role_code"] in {r["code"] for r in data["roles"]}


def _check_roles(body, ctx, actor):
    data = body["data"]
    assert isinstance(data, list)
    assert ctx["target_role_code"] in {r["code"] for r in data}


CASES: list[EndpointCase] = [
    EndpointCase(
        "POST", "/api/v1/users", "user:create",
        make_kwargs=lambda ctx: {"json": {
            "username": ctx["new_username"], "email": ctx["new_email"], "password": "123456",
        }},
        check=_check_create,
    ),
    EndpointCase(
        "GET", "/api/v1/users/search", "user:list",
        make_kwargs=lambda ctx: {"params": {"page": 1, "page_size": 10}},
        check=_check_search,
    ),
    EndpointCase("GET", "/api/v1/users/me", None, check=_check_me),
    EndpointCase("GET", "/api/v1/users/{user_id}", "user:list", check=_check_detail),
    EndpointCase("GET", "/api/v1/users", "user:list", check=_check_list),
    EndpointCase(
        "PUT", "/api/v1/users/{user_id}/roles", "user:assign",
        make_kwargs=lambda ctx: {"json": {"role_ids": [ctx["target_role_id"]]}},
        check=_check_assign,
    ),
    EndpointCase("GET", "/api/v1/users/{assigned_user_id}/roles", "user:list", check=_check_roles),
    EndpointCase("DELETE", "/api/v1/users/{user_id}", "user:delete", check=check_deleted),
]

CASE_IDS = [c.id for c in CASES]
FORBIDDEN_CASES = [c for c in CASES if c.permission is not None]
FORBIDDEN_IDS = [c.id for c in FORBIDDEN_CASES]


def _inject_user_id(ctx):
    return {**ctx, "user_id": ctx["target_user_id"]}


# ---------------------------------------------------------------------------
# 通用 401 / 403 / 成功覆盖（8 个接口逐接口）
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_user_endpoint_requires_token(client, ctx, case):
    resp = await call_case(client, case, _inject_user_id(ctx))
    assert_unified_error(resp, 401, 401)


@pytest.mark.asyncio
@pytest.mark.parametrize("case", FORBIDDEN_CASES, ids=FORBIDDEN_IDS)
async def test_user_endpoint_forbidden_without_permission(client, ctx, outsider, case):
    resp = await call_case(client, case, _inject_user_id(ctx), outsider["headers"])
    assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_user_endpoint_admin_success(client, ctx, admin, case):
    resp = await call_case(client, case, _inject_user_id(ctx), admin["headers"])
    body = assert_success(resp)
    case.check(body, _inject_user_id(ctx), admin)


@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_user_endpoint_single_permission_role_success(client, ctx, session_factory, case):
    actor = await actor_for_case(session_factory, case)
    resp = await call_case(client, case, _inject_user_id(ctx), actor["headers"])
    body = assert_success(resp)
    case.check(body, _inject_user_id(ctx), actor)


# ---------------------------------------------------------------------------
# US-03 ~ US-05：operator 与自定义角色权限边界
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_us03_operator_cannot_access_user_management(client, ctx, operator, admin):
    resp = await client.get("/api/v1/users/search", headers=operator["headers"])
    assert_unified_error(resp, 403, 403, "无权限访问该资源")

    resp2 = await client.delete(f"/api/v1/users/{ctx['target_user_id']}", headers=operator["headers"])
    assert_unified_error(resp2, 403, 403, "无权限访问该资源")

    # 无权限请求不得产生副作用：目标用户仍存在
    check = await client.get(f"/api/v1/users/{ctx['target_user_id']}", headers=admin["headers"])
    assert check.status_code == 200 and check.json()["code"] == 200


@pytest.mark.asyncio
async def test_us04_custom_role_only_user_list(client, ctx, session_factory):
    actor = await create_actor(session_factory, ["user:list"])
    h = actor["headers"]
    uid = ctx["target_user_id"]

    for url in ("/api/v1/users/search", f"/api/v1/users/{uid}", "/api/v1/users", f"/api/v1/users/{uid}/roles"):
        resp = await client.get(url, headers=h)
        assert resp.status_code == 200 and resp.json()["code"] == 200, (url, resp.text)

    denied = [
        await client.post("/api/v1/users", headers=h, json={
            "username": unique_name("denied"), "email": f"{unique_name('d')}@example.com", "password": "123456",
        }),
        await client.put(f"/api/v1/users/{uid}/roles", headers=h, json={"role_ids": [ctx["target_role_id"]]}),
        await client.delete(f"/api/v1/users/{uid}", headers=h),
    ]
    for resp in denied:
        assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
async def test_us05_custom_role_only_user_assign(client, ctx, session_factory):
    actor = await create_actor(session_factory, ["user:assign"])
    h = actor["headers"]

    resp = await client.put(
        f"/api/v1/users/{ctx['target_user_id']}/roles", headers=h,
        json={"role_ids": [ctx["target_role_id"]]},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] == 200
    assert ctx["target_role_code"] in {r["code"] for r in body["data"]["roles"]}

    # 不隐式要求 user:list
    resp2 = await client.get("/api/v1/users", headers=h)
    assert_unified_error(resp2, 403, 403, "无权限访问该资源")


# ---------------------------------------------------------------------------
# US-06 ~ US-09：/users/me 契约与权限集合
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_us06_users_me_requires_login(client, operator):
    resp = await client.get("/api/v1/users/me")
    assert_unified_error(resp, 401, 401)

    resp2 = await client.get("/api/v1/users/me", headers=operator["headers"])
    assert resp2.status_code == 200
    body = resp2.json()
    assert body["code"] == 200
    assert set(body["data"].keys()) == ME_KEYS


@pytest.mark.asyncio
async def test_us07_operator_users_me_permissions(client, operator):
    resp = await client.get("/api/v1/users/me", headers=operator["headers"])
    data = assert_success(resp)["data"]

    assert data["username"] == "operator"
    assert data["is_superuser"] is False
    assert data["is_active"] is True
    assert len(data["roles"]) == 1
    assert data["roles"][0]["code"] == "operator"
    assert data["roles"][0]["name"] == "运营人员"
    assert set(data["roles"][0].keys()) == {"id", "code", "name"}
    assert data["permissions"] == sorted(init_data.OPERATOR_PERMISSION_CODES)
    assert len(data["permissions"]) == 19


@pytest.mark.asyncio
async def test_us08_admin_users_me_permissions(client, admin):
    resp = await client.get("/api/v1/users/me", headers=admin["headers"])
    data = assert_success(resp)["data"]

    assert data["username"] == "admin"
    assert data["is_superuser"] is True
    assert [r["code"] for r in data["roles"]] == ["admin"]
    assert data["permissions"] == ["*"]


@pytest.mark.asyncio
async def test_us09_superuser_without_roles_users_me(client, session_factory):
    actor = await create_actor(session_factory, [], is_superuser=True, with_role=False)
    resp = await client.get("/api/v1/users/me", headers=actor["headers"])
    data = assert_success(resp)["data"]

    assert data["is_superuser"] is True
    assert data["roles"] == []
    assert data["permissions"] == []


# ---------------------------------------------------------------------------
# US-10 ~ US-13：搜索、角色分配与权限变更即时生效
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_us10_users_search_pagination_and_keyword(client, admin, session_factory):
    suffix = unique_name("kw")
    async with session_factory() as session:
        u1 = await create_user(session, f"{suffix}_alpha", email=f"alpha_{suffix}@example.com")
        u2 = await create_user(session, f"{suffix}_beta", email=f"beta_{suffix}@example.com")
        await session.commit()
        usernames = {u1.username, u2.username}

    resp = await client.get(
        "/api/v1/users/search", headers=admin["headers"],
        params={"page": 1, "page_size": 1, "keyword": suffix},
    )
    data = assert_success(resp)["data"]
    assert data["total"] == 2
    assert data["page"] == 1 and data["page_size"] == 1
    assert len(data["items"]) == 1

    resp2 = await client.get(
        "/api/v1/users/search", headers=admin["headers"],
        params={"page": 2, "page_size": 1, "keyword": suffix},
    )
    data2 = assert_success(resp2)["data"]
    assert len(data2["items"]) == 1
    assert {data["items"][0]["username"], data2["items"][0]["username"]} == usernames

    # 仅匹配用户名/邮箱关键字
    resp3 = await client.get(
        "/api/v1/users/search", headers=admin["headers"],
        params={"page": 1, "page_size": 10, "keyword": "no_such_keyword_zzz"},
    )
    assert assert_success(resp3)["data"]["total"] == 0


@pytest.mark.asyncio
async def test_us11_assign_nonexistent_role_keeps_roles_unchanged(client, ctx, admin):
    resp = await client.put(
        f"/api/v1/users/{ctx['target_user_id']}/roles", headers=admin["headers"],
        json={"role_ids": [ctx["target_role_id"], 999999]},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] == 30002
    assert body["message"] == "有部分角色不存在"

    resp2 = await client.get(f"/api/v1/users/{ctx['target_user_id']}/roles", headers=admin["headers"])
    assert assert_success(resp2)["data"] == []


@pytest.mark.asyncio
async def test_us12_assign_roles_replaces_whole_set(client, ctx, admin, session_factory):
    uid = ctx["target_user_id"]
    async with session_factory() as session:
        roles_before = (await session.execute(select(func.count()).select_from(Role))).scalar_one()
        perms_before = (await session.execute(select(func.count()).select_from(Permission))).scalar_one()

    first = await client.put(
        f"/api/v1/users/{uid}/roles", headers=admin["headers"],
        json={"role_ids": [ctx["role_a_id"]]},
    )
    assert [r["code"] for r in assert_success(first)["data"]["roles"]] == [ctx["role_a_code"]]

    second = await client.put(
        f"/api/v1/users/{uid}/roles", headers=admin["headers"],
        json={"role_ids": [ctx["role_b_id"]]},
    )
    data = assert_success(second)["data"]
    assert [r["code"] for r in data["roles"]] == [ctx["role_b_code"]]

    async with session_factory() as session:
        assert (await session.execute(select(func.count()).select_from(Role))).scalar_one() == roles_before
        assert (await session.execute(select(func.count()).select_from(Permission))).scalar_one() == perms_before


@pytest.mark.asyncio
async def test_us13_role_change_takes_effect_on_next_request(client, admin, session_factory):
    actor = await create_actor(session_factory, ["user:list"])
    me1 = await client.get("/api/v1/users/me", headers=actor["headers"])
    assert assert_success(me1)["data"]["permissions"] == ["user:list"]

    async with session_factory() as session:
        new_role = await create_role_with_permissions(session, ["agent:list"], code=unique_name("swap_role"))
        await session.commit()
        new_role_id = new_role.id

    upd = await client.put(
        f"/api/v1/users/{actor['id']}/roles", headers=admin["headers"],
        json={"role_ids": [new_role_id]},
    )
    assert upd.status_code == 200 and upd.json()["code"] == 200

    me2 = await client.get("/api/v1/users/me", headers=actor["headers"])
    assert assert_success(me2)["data"]["permissions"] == ["agent:list"]
    # 旧权限立即失效
    denied = await client.get("/api/v1/users", headers=actor["headers"])
    assert_unified_error(denied, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
async def test_us14_default_sqlite_delete_user_clears_user_roles_and_prevents_id_reuse_leak(
    client, admin, session_factory
):
    """默认 SQLite（PRAGMA foreign_keys=OFF）下，删除用户由服务层显式清理 user_roles 关联行。"""
    async with session_factory() as session:
        admin_role = (
            await session.execute(select(Role).where(Role.code == "admin"))
        ).scalar_one()
        target = await create_user(session, unique_name("legacy_user"), roles=[admin_role])
        await session.commit()
        user_id = target.id
        user_headers = auth_headers(target)

    async with session_factory() as session:
        assert (
            await session.execute(
                select(func.count()).select_from(user_roles).where(user_roles.c.user_id == user_id)
            )
        ).scalar_one() == 1

    # 删除前：目标用户通过 admin 角色（绑定通配权限 `*`）可访问 /users/search
    before = await client.get(
        "/api/v1/users/search", headers=user_headers, params={"page": 1, "page_size": 10},
    )
    assert before.status_code == 200 and before.json()["code"] == 200

    resp = await client.delete(f"/api/v1/users/{user_id}", headers=admin["headers"])
    assert resp.status_code == 200 and resp.json()["code"] == 200

    async with session_factory() as session:
        assert (
            await session.execute(
                select(func.count()).select_from(user_roles).where(user_roles.c.user_id == user_id)
            )
        ).scalar_one() == 0, "默认 SQLite 下删除用户应清理 user_roles 关联行"
        assert await session.get(User, user_id) is None

    # 再创建用户：SQLite 默认会复用被删除的最大 rowid；若复用同 id，新用户不得继承旧角色
    new_username = unique_name("recreated_user")
    created = await client.post(
        "/api/v1/users", headers=admin["headers"],
        json={
            "username": new_username,
            "email": f"{new_username}@example.com",
            "password": "123456",
        },
    )
    new_user_id = assert_success(created)["data"]["id"]
    assert new_user_id == user_id, "前提校验：SQLite 默认应复用被删除的最大 rowid"

    new_headers = auth_headers(new_user_id)
    me = await client.get("/api/v1/users/me", headers=new_headers)
    me_data = assert_success(me)["data"]
    assert me_data["username"] == new_username
    assert me_data["roles"] == [], "复用 id 的新用户不得继承旧用户的角色绑定"
    assert me_data["permissions"] == [], "复用 id 的新用户不得继承旧用户角色对应的权限"

    denied = await client.get(
        "/api/v1/users/search", headers=new_headers, params={"page": 1, "page_size": 10},
    )
    assert_unified_error(denied, 403, 403, "无权限访问该资源")
