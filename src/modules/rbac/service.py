"""RBAC 授权领域服务：有效权限集合、五步匹配、命中原因与菜单过滤。

本模块只负责授权规则，不处理 HTTP；API 层通过 ``api.py`` 调用。
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from sqlalchemy import inspect as sa_inspect
from sqlalchemy.exc import NoInspectionAvailable
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.exceptions import ERR_ROLE_NOT_FOUND, BizException
from src.modules.rbac.model import User
from src.modules.rbac.repository import RBACRepository
from src.modules.rbac.schema import (
    AuthorizationContextRead,
    MenuNode,
    PermissionCheckResult,
    RoleAuthorityRead,
    RolePermissionsRead,
    UserAuthorizationRead,
)

GLOBAL_PERMISSION_CODE = "*"
MODULE_WILDCARD_SUFFIX = ":*"

# 用户不存在沿用 user 模块整数业务码
ERR_USER_NOT_FOUND = 30001

MATCH_SUPERUSER = "superuser"
MATCH_GLOBAL_WILDCARD = "global_wildcard"
MATCH_EXACT = "exact"
MATCH_MODULE_WILDCARD = "module_wildcard"
MATCH_DENIED = "denied"


def _is_relationship_unloaded(obj: Any, attr: str) -> bool:
    """异步环境下避免访问未加载关系触发懒加载。"""
    if obj is None:
        return True
    try:
        state = sa_inspect(obj)
    except NoInspectionAvailable:
        return False
    return attr in state.unloaded


def collect_permission_codes(user: User | None) -> set[str]:
    """汇总用户所有角色的权限码（去重并集）。

    不触发未加载关系的懒加载。
    """
    if user is None or _is_relationship_unloaded(user, "roles"):
        return set()

    codes: set[str] = set()
    for role in getattr(user, "roles", None) or []:
        if _is_relationship_unloaded(role, "permissions"):
            continue
        for permission in getattr(role, "permissions", None) or []:
            code = getattr(permission, "code", None)
            if isinstance(code, str):
                codes.add(code)
    return codes


def check_permission(user: User | None, required_code: str) -> PermissionCheckResult:
    """按固定五步判定权限，并返回命中原因。

    顺序：超管 → 全局通配 ``*`` → 精确匹配 →
    模块通配 ``模块:*`` → 拒绝。禁止前缀/子串匹配与大小写归一化。
    """
    normalized_code = required_code if isinstance(required_code, str) else str(required_code)

    if user is not None and bool(getattr(user, "is_superuser", False)):
        return PermissionCheckResult(
            allowed=True,
            permission_code=normalized_code,
            matched_by=MATCH_SUPERUSER,
        )

    codes = collect_permission_codes(user)
    if GLOBAL_PERMISSION_CODE in codes:
        return PermissionCheckResult(
            allowed=True,
            permission_code=normalized_code,
            matched_by=MATCH_GLOBAL_WILDCARD,
        )

    if not isinstance(required_code, str):
        return PermissionCheckResult(
            allowed=False,
            permission_code=normalized_code,
            matched_by=MATCH_DENIED,
        )

    if required_code in codes:
        return PermissionCheckResult(
            allowed=True,
            permission_code=required_code,
            matched_by=MATCH_EXACT,
            matched_code=required_code,
        )

    parts = required_code.split(":")
    if len(parts) == 2 and all(parts):
        module_code = f"{parts[0]}{MODULE_WILDCARD_SUFFIX}"
        if module_code in codes:
            return PermissionCheckResult(
                allowed=True,
                permission_code=required_code,
                matched_by=MATCH_MODULE_WILDCARD,
                matched_code=module_code,
            )

    return PermissionCheckResult(
        allowed=False,
        permission_code=required_code,
        matched_by=MATCH_DENIED,
    )


def has_permission(user: User | None, required_code: str) -> bool:
    """判权便捷入口。"""
    return check_permission(user, required_code).allowed


# ---------------------------------------------------------------------------
# 菜单定义与过滤
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class MenuDefinition:
    """静态菜单定义；permission/any_of 为空表示仅需登录。"""

    key: str
    title: str
    path: str | None = None
    permission: str | None = None
    any_of: tuple[str, ...] = ()
    children: tuple["MenuDefinition", ...] = ()


DEFAULT_MENUS: tuple[MenuDefinition, ...] = (
    MenuDefinition("dashboard", "工作台", "/"),
    MenuDefinition("agents", "Agent管理", "/agents", permission="agent:list"),
    MenuDefinition(
        "models",
        "模型管理",
        "/models",
        any_of=("model:list", "provider:list"),
    ),
    MenuDefinition("prompts", "Prompt管理", "/prompts", permission="prompt:list"),
    MenuDefinition("knowledge", "知识库", "/knowledge", permission="knowledge:list"),
    MenuDefinition("tools", "工具管理", "/tools", permission="tool:list"),
    MenuDefinition("conversations", "对话日志", "/conversations"),
    MenuDefinition("analytics", "数据统计", "/analytics"),
    MenuDefinition(
        "system",
        "系统管理",
        children=(
            MenuDefinition("system.users", "用户管理", "/system/users", permission="user:list"),
            MenuDefinition("system.roles", "角色管理", "/system/roles", permission="role:list"),
            MenuDefinition(
                "system.permissions",
                "权限管理",
                "/system/permissions",
                permission="permission:list",
            ),
            MenuDefinition("system.api-keys", "API密钥", "/system/api-keys"),
            MenuDefinition("system.audit", "审计日志", "/system/audit"),
            MenuDefinition("system.alerts", "告警规则", "/system/alerts"),
            MenuDefinition("system.settings", "系统配置", "/system/settings"),
        ),
    ),
)


def _is_menu_visible(definition: MenuDefinition, user: User | None) -> bool:
    if definition.children:
        return any(_is_menu_visible(child, user) for child in definition.children)
    if definition.permission is not None:
        return has_permission(user, definition.permission)
    if definition.any_of:
        return any(has_permission(user, code) for code in definition.any_of)
    return True


def _resolve_menu_path(definition: MenuDefinition, user: User | None) -> str | None:
    if definition.key == "models":
        if has_permission(user, "model:list"):
            return "/models"
        if has_permission(user, "provider:list"):
            return "/models/providers"
    return definition.path


def _build_menu(definition: MenuDefinition, user: User | None) -> MenuNode | None:
    if not _is_menu_visible(definition, user):
        return None

    children: list[MenuNode] = []
    for child in definition.children:
        built = _build_menu(child, user)
        if built is not None:
            children.append(built)

    return MenuNode(
        key=definition.key,
        title=definition.title,
        path=_resolve_menu_path(definition, user),
        permission=definition.permission,
        any_of=list(definition.any_of),
        children=children,
    )


def accessible_menus(user: User | None) -> list[MenuNode]:
    """返回按权限过滤后的菜单树；分组仅在至少一个子菜单可见时保留。"""
    menus: list[MenuNode] = []
    for definition in DEFAULT_MENUS:
        built = _build_menu(definition, user)
        if built is not None:
            menus.append(built)
    return menus


def _build_role_authorities(user: User) -> list[RoleAuthorityRead]:
    if _is_relationship_unloaded(user, "roles"):
        return []

    roles: list[RoleAuthorityRead] = []
    for role in getattr(user, "roles", None) or []:
        permission_codes: list[str] = []
        if not _is_relationship_unloaded(role, "permissions"):
            permission_codes = sorted(
                permission.code
                for permission in getattr(role, "permissions", None) or []
                if isinstance(getattr(permission, "code", None), str)
            )
        roles.append(
            RoleAuthorityRead(
                id=role.id,
                code=role.code,
                name=role.name,
                permissions=permission_codes,
            )
        )
    return roles


def get_authorization_context(user: User) -> AuthorizationContextRead:
    """组装当前用户的角色、有效权限与可见菜单。"""
    return AuthorizationContextRead(
        user_id=user.id,
        username=user.username,
        email=user.email,
        is_superuser=bool(user.is_superuser),
        roles=_build_role_authorities(user),
        permissions=sorted(collect_permission_codes(user)),
        menus=accessible_menus(user),
    )


class RBACService:
    """授权领域服务：组合数据访问与判定规则。"""

    def __init__(self, db: AsyncSession):
        self.repo = RBACRepository(db)

    def get_context(self, user: User) -> AuthorizationContextRead:
        return get_authorization_context(user)

    def check(self, user: User | None, permission_code: str) -> PermissionCheckResult:
        return check_permission(user, permission_code)

    def menus(self, user: User | None) -> list[MenuNode]:
        return accessible_menus(user)

    async def get_user_authorization(self, user_id: int) -> UserAuthorizationRead:
        user = await self.repo.get_user_with_authorities(user_id)
        if user is None:
            raise BizException(code=ERR_USER_NOT_FOUND, message="用户不存在")
        return UserAuthorizationRead(
            user_id=user.id,
            username=user.username,
            is_superuser=bool(user.is_superuser),
            roles=_build_role_authorities(user),
            permissions=sorted(collect_permission_codes(user)),
        )

    async def get_role_permissions(self, role_id: int) -> RolePermissionsRead:
        role = await self.repo.get_role_with_permissions(role_id)
        if role is None:
            raise BizException(code=ERR_ROLE_NOT_FOUND, message=f"角色 {role_id} 不存在")
        return RolePermissionsRead(
            role_id=role.id,
            code=role.code,
            name=role.name,
            permissions=sorted(
                permission.code
                for permission in role.permissions
                if isinstance(getattr(permission, "code", None), str)
            ),
        )
