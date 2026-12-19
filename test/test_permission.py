"""权限匹配规则单元测试（testing-plan MAT-01~MAT-12）。

对应实现：`src/core/auth.py::collect_permission_codes` / `has_permission`。
判定规则（rbac-plan 2.2 / PRD 6.2.4）：
1) is_superuser=True 放行；2) 集合含 `*`；3) 精确匹配；
4) required 为 `模块:动作` 且集合含 `模块:*`；5) 其余拒绝。
禁止前缀/子串匹配，大小写严格一致。
"""
from __future__ import annotations

import pytest
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from src.core.auth import collect_permission_codes, has_permission
from src.modules.permission.model import Permission
from src.modules.role.model import Role
from src.modules.user.model import User
from test.helpers import create_role_with_permissions, create_user, get_or_create_permission


def make_role(code: str, *perm_codes: str) -> Role:
    return Role(
        code=code,
        name=code,
        permissions=[Permission(code=c, name=c, description=None) for c in perm_codes],
    )


def make_user(*perm_codes: str, is_superuser: bool = False, roles: list[Role] | None = None) -> User:
    if roles is None:
        roles = [make_role("role_a", *perm_codes)]
    user = User(
        username="u",
        email="u@example.com",
        hashed_password="x",
        is_active=True,
        is_superuser=is_superuser,
    )
    user.roles = roles
    return user


# ---------------------------------------------------------------------------
# MAT-01 ~ MAT-11：纯内存规则验证
# ---------------------------------------------------------------------------

def test_mat01_superuser_allowed_any_code():
    """MAT-01 超管用户 required=任意码 → 允许。"""
    user = make_user(is_superuser=True, roles=[])
    assert has_permission(user, "agent:list") is True
    assert has_permission(user, "anything:at:all") is True
    assert has_permission(user, "") is True


def test_mat02_global_wildcard_allows_all():
    """MAT-02 权限集合含 `*` → 允许任意码（超管标志为 False 时仍生效）。"""
    user = make_user("*", is_superuser=False)
    assert has_permission(user, "agent:list") is True
    assert has_permission(user, "user:delete") is True
    assert has_permission(user, "custom:action") is True
    assert has_permission(user, "no-colon") is True


def test_mat03_exact_match_allowed():
    """MAT-03 精确匹配 agent:list → 允许。"""
    user = make_user("agent:list")
    assert has_permission(user, "agent:list") is True


def test_mat04_module_wildcard_matches_list():
    """MAT-04 集合含 agent:*，required=agent:list → 允许。"""
    user = make_user("agent:*")
    assert has_permission(user, "agent:list") is True


def test_mat05_module_wildcard_matches_create():
    """MAT-05 集合含 agent:*，required=agent:create → 允许。"""
    user = make_user("agent:*")
    assert has_permission(user, "agent:create") is True


def test_mat06_other_action_denied():
    """MAT-06 集合含 agent:list，required=agent:delete → 拒绝。"""
    user = make_user("agent:list")
    assert has_permission(user, "agent:delete") is False


def test_mat07_case_sensitive_denied():
    """MAT-07 集合含 agent:list，required=AGENT:LIST → 拒绝（大小写严格一致）。"""
    user = make_user("agent:list")
    assert has_permission(user, "AGENT:LIST") is False
    assert has_permission(user, "Agent:List") is False


def test_mat08_no_prefix_or_substring_matching():
    """MAT-08 集合含 `agent`、`agent:list:foo`，required=`agent:list` → 拒绝（禁止前缀/子串）。"""
    user = make_user("agent", "agent:list:foo")
    assert has_permission(user, "agent:list") is False
    # 反向：集合含 agent:list，更长的 required 也不得匹配
    assert has_permission(make_user("agent:list"), "agent:list:foo") is False
    assert has_permission(make_user("agent:list"), "agent:li") is False
    assert has_permission(make_user("agent:list"), "agent") is False


def test_mat09_module_wildcard_requires_action_segment():
    """MAT-09 集合含 agent:*，required=agent（无动作段）→ 拒绝。"""
    user = make_user("agent:*")
    assert has_permission(user, "agent") is False
    assert has_permission(user, "agent:") is False
    assert has_permission(user, ":list") is False
    # required 超过两段时不使用模块通配
    assert has_permission(user, "agent:list:extra") is False
    # 模块名不同不匹配
    assert has_permission(user, "tool:list") is False


def test_mat10_multi_role_union():
    """MAT-10 多角色权限取并集。"""
    user = make_user(roles=[make_role("r1", "agent:list"), make_role("r2", "tool:list")])
    assert collect_permission_codes(user) == {"agent:list", "tool:list"}
    assert has_permission(user, "agent:list") is True
    assert has_permission(user, "tool:list") is True
    assert has_permission(user, "agent:delete") is False


def test_mat11_empty_permission_set_denied():
    """MAT-11 权限集合为空 → 拒绝。"""
    no_roles_user = make_user(roles=[])
    empty_perm_user = make_user(roles=[make_role("empty")])
    assert collect_permission_codes(no_roles_user) == set()
    assert collect_permission_codes(empty_perm_user) == set()
    assert has_permission(no_roles_user, "agent:list") is False
    assert has_permission(empty_perm_user, "agent:list") is False


def test_collect_permission_codes_deduplicates_across_roles():
    user = make_user(roles=[make_role("r1", "agent:list", "tool:list"), make_role("r2", "agent:list")])
    assert collect_permission_codes(user) == {"agent:list", "tool:list"}


def test_collect_permission_codes_unloaded_relationship_returns_empty():
    """未加载 roles 关系时不得触发懒加载，返回空集合。"""
    user = User(username="u", email="u@example.com", hashed_password="x", is_superuser=False, is_active=True)
    # 未给 roles 赋值 → 未加载
    assert collect_permission_codes(user) == set()


def test_has_permission_none_user_denied():
    assert has_permission(None, "agent:list") is False


# ---------------------------------------------------------------------------
# MAT-12：权限变更后下一次请求立即生效（数据库验证）
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_mat12_permission_change_takes_effect_immediately(session_factory):
    """MAT-12 修改角色权限后重新加载用户再判定，新权限立即生效（无缓存）。"""
    async with session_factory() as session:
        role = await create_role_with_permissions(session, ["agent:list"])
        user = await create_user(session, roles=[role])
        await session.commit()
        user_id = user.id
        role_id = role.id

    async def load_user():
        async with session_factory() as session:
            stmt = (
                select(User)
                .options(selectinload(User.roles).selectinload(Role.permissions))
                .where(User.id == user_id)
            )
            return (await session.execute(stmt)).scalar_one()

    loaded = await load_user()
    assert has_permission(loaded, "agent:list") is True
    assert has_permission(loaded, "tool:list") is False
    assert collect_permission_codes(loaded) == {"agent:list"}

    # 变更角色权限：agent:list → tool:list
    async with session_factory() as session:
        target_role = await session.get(Role, role_id)
        target_role.permissions = [
            await get_or_create_permission(session, "tool:list"),
        ]
        await session.commit()

    reloaded = await load_user()
    assert has_permission(reloaded, "agent:list") is False
    assert has_permission(reloaded, "tool:list") is True
    assert collect_permission_codes(reloaded) == {"tool:list"}
