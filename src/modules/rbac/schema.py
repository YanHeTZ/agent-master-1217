"""RBAC 授权子模块的请求/响应 Schema。"""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

PermissionMatchReason = Literal[
    "superuser",
    "global_wildcard",
    "exact",
    "module_wildcard",
    "denied",
]


class PermissionCheckRequest(BaseModel):
    """校验当前用户是否拥有某个权限码。"""

    permission_code: str = Field(
        min_length=1,
        max_length=100,
        description="待校验的权限码，例如 agent:list 或 agent:*",
    )


class PermissionCheckResult(BaseModel):
    """权限校验结果，matched_by 说明命中的规则步骤。"""

    allowed: bool
    permission_code: str
    matched_by: PermissionMatchReason
    matched_code: str | None = Field(
        default=None,
        description="实际命中的权限码（超管/全局通配时为 None）",
    )


class MenuNode(BaseModel):
    """当前用户可见的菜单节点（已按权限过滤）。"""

    key: str
    title: str
    path: str | None = None
    permission: str | None = None
    any_of: list[str] = Field(default_factory=list)
    children: list["MenuNode"] = Field(default_factory=list)


class RoleAuthorityRead(BaseModel):
    """角色及其有效权限码。"""

    id: int
    code: str
    name: str
    permissions: list[str] = Field(default_factory=list)


class AuthorizationContextRead(BaseModel):
    """当前用户的完整授权上下文（角色、权限、菜单）。"""

    user_id: int
    username: str
    email: str
    is_superuser: bool
    roles: list[RoleAuthorityRead] = Field(default_factory=list)
    permissions: list[str] = Field(default_factory=list)
    menus: list[MenuNode] = Field(default_factory=list)


class UserAuthorizationRead(BaseModel):
    """管理员视角下指定用户的有效权限集合。"""

    user_id: int
    username: str
    is_superuser: bool
    roles: list[RoleAuthorityRead] = Field(default_factory=list)
    permissions: list[str] = Field(default_factory=list)


class RolePermissionsRead(BaseModel):
    """指定角色的有效权限码。"""

    role_id: int
    code: str
    name: str
    permissions: list[str] = Field(default_factory=list)
