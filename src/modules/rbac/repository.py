"""RBAC 数据访问层：聚合用户、角色、权限及关联表查询。"""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from src.modules.rbac.model import Permission, Role, User, role_permissions, user_roles


class RBACRepository:
    """授权相关查询；只做数据访问，不含判定规则。

    ``get_permission_codes_for_user`` / ``get_permission_codes_for_role`` 提供
    联表权限码查询，供服务层与测试按需使用；已预加载关系时服务层可直接遍历 ORM。
    """

    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_user_with_authorities(self, user_id: int) -> User | None:
        """加载用户并预加载 roles → permissions，避免异步懒加载。"""
        stmt = (
            select(User)
            .options(selectinload(User.roles).selectinload(Role.permissions))
            .where(User.id == user_id)
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_role_with_permissions(self, role_id: int) -> Role | None:
        stmt = (
            select(Role)
            .options(selectinload(Role.permissions))
            .where(Role.id == role_id)
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_permission_codes_for_user(self, user_id: int) -> set[str]:
        """通过 user_roles → role_permissions → permissions 联表取权限码并集。"""
        stmt = (
            select(Permission.code)
            .select_from(user_roles)
            .join(role_permissions, role_permissions.c.role_id == user_roles.c.role_id)
            .join(Permission, Permission.id == role_permissions.c.permission_id)
            .where(user_roles.c.user_id == user_id)
            .distinct()
        )
        return set((await self.db.execute(stmt)).scalars().all())

    async def get_permission_codes_for_role(self, role_id: int) -> set[str]:
        stmt = (
            select(Permission.code)
            .select_from(role_permissions)
            .join(Permission, Permission.id == role_permissions.c.permission_id)
            .where(role_permissions.c.role_id == role_id)
            .distinct()
        )
        return set((await self.db.execute(stmt)).scalars().all())
