"""RBAC 授权子模块测试（纯规则、服务层与 HTTP 接口）。

阶段一（RED）：验证 `src/modules/rbac/service.py` 的权限匹配、命中原因与菜单过滤。
实现前本文件应因模块不存在而失败。
"""
from __future__ import annotations

import pytest
from sqlalchemy import select

from src.core.exceptions import BizException
from src.modules.permission.model import Permission
from src.modules.rbac.repository import RBACRepository
from src.modules.rbac.service import (
    RBACService,
    accessible_menus,
    check_permission,
    collect_permission_codes,
    has_permission,
)
from src.modules.role.model import Role
from src.modules.user.model import User
from test.api_utils import assert_success, assert_unified_error
from test.helpers import (
    create_actor,
    create_role_with_permissions,
    create_user,
    unique_name,
)


def make_role(code: str, *perm_codes: str) -> Role:
    return Role(
        code=code,
        name=code,
        permissions=[Permission(code=c, name=c, description=None) for c in perm_codes],
    )


def make_user(*perm_codes: str, is_superuser: bool = False) -> User:
    user = User(
        username="u",
        email="u@example.com",
        hashed_password="x",
        is_active=True,
        is_superuser=is_superuser,
    )
    user.roles = [make_role("role_a", *perm_codes)]
    return user


def menu_keys(nodes) -> set[str]:
    keys: set[str] = set()
    for node in nodes:
        keys.add(node.key)
        keys |= menu_keys(node.children)
    return keys


# ---------------------------------------------------------------------------
# 权限匹配与命中原因
# ---------------------------------------------------------------------------

def test_superuser_allows_any_code():
    user = make_user(is_superuser=True)
    assert has_permission(user, "anything:at:all") is True
    result = check_permission(user, "anything:at:all")
    assert result.allowed is True
    assert result.matched_by == "superuser"


def test_global_wildcard_allows_any_code():
    user = make_user("*")
    assert has_permission(user, "user:delete") is True
    assert check_permission(user, "user:delete").matched_by == "global_wildcard"


def test_exact_and_module_wildcard_matches():
    user = make_user("agent:list", "tool:*")
    assert has_permission(user, "agent:list") is True
    assert has_permission(user, "tool:delete") is True
    assert check_permission(user, "agent:list").matched_by == "exact"
    assert check_permission(user, "tool:delete").matched_by == "module_wildcard"


def test_denies_unrelated_case_and_prefix_codes():
    user = make_user("agent:list", "agent:list:extra")
    assert has_permission(user, "agent:delete") is False
    assert has_permission(user, "AGENT:LIST") is False
    assert has_permission(user, "agent") is False
    assert check_permission(user, "agent:delete").matched_by == "denied"


def test_collect_permission_codes_unions_and_deduplicates_roles():
    user = make_user("agent:list")
    user.roles = [make_role("r1", "agent:list", "tool:list"), make_role("r2", "agent:list")]
    assert collect_permission_codes(user) == {"agent:list", "tool:list"}


# ---------------------------------------------------------------------------
# 菜单过滤
# ---------------------------------------------------------------------------

def test_menus_follow_permissions_and_hide_system_management():
    user = make_user("agent:list", "model:list", "prompt:list", "knowledge:list", "tool:list")
    menus = accessible_menus(user)
    keys = menu_keys(menus)

    assert {"dashboard", "agents", "models", "prompts", "knowledge", "tools"} <= keys
    assert "system" in keys
    assert {"system.users", "system.roles", "system.permissions"}.isdisjoint(keys)
    assert {"system.api-keys", "system.audit", "system.alerts", "system.settings"} <= keys


def test_model_menu_path_depends_on_model_permission():
    model_user = make_user("model:list")
    provider_user = make_user("provider:list")

    model_node = next(n for n in accessible_menus(model_user) if n.key == "models")
    provider_node = next(n for n in accessible_menus(provider_user) if n.key == "models")

    assert model_node.path == "/models"
    assert provider_node.path == "/models/providers"


def test_user_without_permissions_sees_only_login_only_menus():
    user = make_user()
    keys = menu_keys(accessible_menus(user))

    assert {"dashboard", "conversations", "analytics", "system"} <= keys
    assert {"agents", "models", "prompts", "knowledge", "tools"}.isdisjoint(keys)
    assert {"system.users", "system.roles", "system.permissions"}.isdisjoint(keys)


def test_superuser_sees_all_menus():
    keys = menu_keys(accessible_menus(make_user(is_superuser=True)))
    assert {"dashboard", "agents", "models", "prompts", "knowledge", "tools"} <= keys
    assert {"system.users", "system.roles", "system.permissions"} <= keys


# ---------------------------------------------------------------------------
# 阶段二：repository 与 DB 服务层
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_repository_collects_permission_codes_for_user(session_factory):
    async with session_factory() as session:
        role = await create_role_with_permissions(session, ["agent:list", "tool:list"])
        user = await create_user(session, roles=[role])
        await session.commit()

        repo = RBACRepository(session)
        assert await repo.get_permission_codes_for_user(user.id) == {"agent:list", "tool:list"}
        assert await repo.get_permission_codes_for_role(role.id) == {"agent:list", "tool:list"}


@pytest.mark.asyncio
async def test_repository_loads_user_and_role_authorities(session_factory):
    async with session_factory() as session:
        role = await create_role_with_permissions(session, ["agent:list"])
        user = await create_user(session, roles=[role])
        await session.commit()

        repo = RBACRepository(session)
        loaded_user = await repo.get_user_with_authorities(user.id)
        loaded_role = await repo.get_role_with_permissions(role.id)

        assert loaded_user is not None
        assert [r.code for r in loaded_user.roles] == [role.code]
        assert [p.code for p in loaded_user.roles[0].permissions] == ["agent:list"]
        assert loaded_role is not None
        assert [p.code for p in loaded_role.permissions] == ["agent:list"]


@pytest.mark.asyncio
async def test_service_returns_user_authorization(session_factory):
    async with session_factory() as session:
        role = await create_role_with_permissions(session, ["agent:list", "tool:list"])
        user = await create_user(session, roles=[role])
        await session.commit()

        result = await RBACService(session).get_user_authorization(user.id)

        assert result.user_id == user.id
        assert result.username == user.username
        assert result.is_superuser is False
        assert result.permissions == ["agent:list", "tool:list"]
        assert result.roles[0].permissions == ["agent:list", "tool:list"]


@pytest.mark.asyncio
async def test_service_missing_user_raises_biz_exception(session_factory):
    async with session_factory() as session:
        with pytest.raises(BizException) as exc_info:
            await RBACService(session).get_user_authorization(999_999)
        assert exc_info.value.code == 30001


@pytest.mark.asyncio
async def test_service_returns_role_permissions(session_factory):
    async with session_factory() as session:
        role = await create_role_with_permissions(session, ["agent:list"])
        await session.commit()

        result = await RBACService(session).get_role_permissions(role.id)

        assert result.role_id == role.id
        assert result.code == role.code
        assert result.permissions == ["agent:list"]


@pytest.mark.asyncio
async def test_service_missing_role_raises_biz_exception(session_factory):
    async with session_factory() as session:
        with pytest.raises(BizException) as exc_info:
            await RBACService(session).get_role_permissions(999_999)
        assert exc_info.value.code == 31001


# ---------------------------------------------------------------------------
# 阶段三：API 端点
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_api_me_requires_login(client):
    resp = await client.get("/api/v1/rbac/me")
    assert_unified_error(resp, 401, 401)


@pytest.mark.asyncio
async def test_api_me_returns_authorization_context(client, operator):
    resp = await client.get("/api/v1/rbac/me", headers=operator["headers"])
    body = assert_success(resp)
    data = body["data"]

    assert data["username"] == "operator"
    assert data["is_superuser"] is False
    assert "agent:list" in data["permissions"]
    assert "user:delete" not in data["permissions"]
    assert data["roles"], "operator 应至少有一个角色"

    top_keys = {menu["key"] for menu in data["menus"]}
    assert {"dashboard", "agents", "models", "prompts", "knowledge", "tools"} <= top_keys
    system = next(menu for menu in data["menus"] if menu["key"] == "system")
    child_keys = {menu["key"] for menu in system["children"]}
    assert {"system.users", "system.roles", "system.permissions"}.isdisjoint(child_keys)
    assert {"system.api-keys", "system.audit"} <= child_keys


@pytest.mark.asyncio
async def test_api_check_allows_and_denies(client, operator):
    allowed = await client.post(
        "/api/v1/rbac/check",
        json={"permission_code": "agent:list"},
        headers=operator["headers"],
    )
    denied = await client.post(
        "/api/v1/rbac/check",
        json={"permission_code": "user:delete"},
        headers=operator["headers"],
    )

    allowed_body = assert_success(allowed)["data"]
    denied_body = assert_success(denied)["data"]
    assert allowed_body == {
        "allowed": True,
        "permission_code": "agent:list",
        "matched_by": "exact",
        "matched_code": "agent:list",
    }
    assert denied_body["allowed"] is False
    assert denied_body["matched_by"] == "denied"


@pytest.mark.asyncio
async def test_api_check_superuser_allows_everything(client, admin):
    resp = await client.post(
        "/api/v1/rbac/check",
        json={"permission_code": "user:delete"},
        headers=admin["headers"],
    )
    data = assert_success(resp)["data"]
    assert data["allowed"] is True
    assert data["matched_by"] == "superuser"


@pytest.mark.asyncio
async def test_api_check_rejects_empty_permission_code(client, admin):
    resp = await client.post(
        "/api/v1/rbac/check",
        json={"permission_code": ""},
        headers=admin["headers"],
    )
    assert resp.status_code == 422
    body = resp.json()
    assert set(body.keys()) == {"code", "message", "data"}
    assert body["code"] == 422
    assert body["message"] == "请求参数校验失败"
    assert isinstance(body["data"], list) and body["data"]


@pytest.mark.asyncio
async def test_api_menus_filters_by_permission(client, outsider):
    resp = await client.get("/api/v1/rbac/menus", headers=outsider["headers"])
    menus = assert_success(resp)["data"]

    keys = {menu["key"] for menu in menus}
    assert {"dashboard", "conversations", "analytics", "system"} <= keys
    assert {"agents", "models", "prompts", "knowledge", "tools"}.isdisjoint(keys)

    system = next(menu for menu in menus if menu["key"] == "system")
    child_keys = {menu["key"] for menu in system["children"]}
    assert {"system.users", "system.roles", "system.permissions"}.isdisjoint(child_keys)


@pytest.mark.asyncio
async def test_api_user_permissions_requires_user_list(client, operator, admin):
    url = f"/api/v1/rbac/users/{admin['id']}/permissions"

    forbidden = await client.get(url, headers=operator["headers"])
    assert_unified_error(forbidden, 403, 403, "无权限访问该资源")

    allowed = await client.get(url, headers=admin["headers"])
    data = assert_success(allowed)["data"]
    assert data["user_id"] == admin["id"]
    assert data["is_superuser"] is True


@pytest.mark.asyncio
async def test_api_role_permissions_requires_role_list(client, operator, admin, session_factory):
    async with session_factory() as session:
        role_id = (
            await session.execute(select(Role.id).where(Role.code == "operator"))
        ).scalar_one()
    url = f"/api/v1/rbac/roles/{role_id}/permissions"

    forbidden = await client.get(url, headers=operator["headers"])
    assert_unified_error(forbidden, 403, 403, "无权限访问该资源")

    allowed = await client.get(url, headers=admin["headers"])
    data = assert_success(allowed)["data"]
    assert data["role_id"] == role_id
    assert "agent:list" in data["permissions"]
    assert "user:delete" not in data["permissions"]


@pytest.mark.asyncio
async def test_api_permission_change_takes_effect_on_next_request(client, session_factory):
    actor = await create_actor(session_factory, ["agent:list"], username=unique_name("rbac_change"))
    check_url = "/api/v1/rbac/check"

    before = await client.post(
        check_url,
        json={"permission_code": "agent:list"},
        headers=actor["headers"],
    )
    assert assert_success(before)["data"]["allowed"] is True

    async with session_factory() as session:
        role = await session.get(Role, actor["role_id"])
        role.permissions = [
            await session.scalar(select(Permission).where(Permission.code == "tool:list"))
        ]
        await session.commit()

    after_old = await client.post(
        check_url,
        json={"permission_code": "agent:list"},
        headers=actor["headers"],
    )
    after_new = await client.post(
        check_url,
        json={"permission_code": "tool:list"},
        headers=actor["headers"],
    )
    assert assert_success(after_old)["data"]["allowed"] is False
    assert assert_success(after_new)["data"]["allowed"] is True
