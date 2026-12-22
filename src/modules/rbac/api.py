"""RBAC 授权接口：当前用户权限上下文、权限校验、菜单与管理员查询。"""
from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.auth import get_current_user, require_permission
from src.core.base_schema import ResponseSchema
from src.infra.database import get_db
from src.modules.rbac.schema import (
    AuthorizationContextRead,
    MenuNode,
    PermissionCheckRequest,
    PermissionCheckResult,
    RolePermissionsRead,
    UserAuthorizationRead,
)
from src.modules.rbac.service import RBACService
from src.modules.user.model import User

router = APIRouter(prefix="/rbac", tags=["RBAC 授权"])


def get_rbac_service(db: AsyncSession = Depends(get_db)) -> RBACService:
    return RBACService(db)


@router.get(
    "/me",
    response_model=ResponseSchema[AuthorizationContextRead],
    summary="获取当前用户授权上下文",
)
async def read_my_authorization(
    current_user: User = Depends(get_current_user),
    svc: RBACService = Depends(get_rbac_service),
) -> ResponseSchema[AuthorizationContextRead]:
    """返回当前登录用户的角色、有效权限码与可见菜单（仅需登录）。"""
    return ResponseSchema(data=svc.get_context(current_user))


@router.post(
    "/check",
    response_model=ResponseSchema[PermissionCheckResult],
    summary="校验当前用户是否拥有指定权限",
)
async def check_my_permission(
    payload: PermissionCheckRequest,
    current_user: User = Depends(get_current_user),
    svc: RBACService = Depends(get_rbac_service),
) -> ResponseSchema[PermissionCheckResult]:
    """判断登录用户是否可执行某个操作/菜单；命中原因见 matched_by。"""
    return ResponseSchema(data=svc.check(current_user, payload.permission_code))


@router.get(
    "/menus",
    response_model=ResponseSchema[list[MenuNode]],
    summary="获取当前用户可见菜单",
)
async def read_my_menus(
    current_user: User = Depends(get_current_user),
    svc: RBACService = Depends(get_rbac_service),
) -> ResponseSchema[list[MenuNode]]:
    return ResponseSchema(data=svc.menus(current_user))


@router.get(
    "/users/{user_id}/permissions",
    response_model=ResponseSchema[UserAuthorizationRead],
    summary="查看指定用户的有效权限",
    dependencies=[Depends(require_permission("user:list"))],
)
async def read_user_permissions(
    user_id: int,
    svc: RBACService = Depends(get_rbac_service),
) -> ResponseSchema[UserAuthorizationRead]:
    return ResponseSchema(data=await svc.get_user_authorization(user_id))


@router.get(
    "/roles/{role_id}/permissions",
    response_model=ResponseSchema[RolePermissionsRead],
    summary="查看指定角色的权限码",
    dependencies=[Depends(require_permission("role:list"))],
)
async def read_role_permissions(
    role_id: int,
    svc: RBACService = Depends(get_rbac_service),
) -> ResponseSchema[RolePermissionsRead]:
    return ResponseSchema(data=await svc.get_role_permissions(role_id))
