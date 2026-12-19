from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from src.modules.permission.schema import PermissionUpdate
from src.core.exceptions import ERR_PERM_NOT_FOUND, ERR_PERM_NOT_FOUND_MSG
from src.core.exceptions import BizException
from src.modules.permission.model import Permission
from src.modules.permission.repository import PermissionRepository
from src.modules.permission.schema import PermissionCreate
from src.modules.role.model import role_permissions


class PermissionService:
    def __init__(self,db: AsyncSession) -> None:
        self.repo = PermissionRepository(db)

    async def create_permission(self, data: PermissionCreate) -> Permission:
        # 1. 检查 code 是否已存在，已存在则抛 BizException
        perm = await self.repo.get_by_code(data.code)
        if perm:
            raise BizException(code=30001, message="权限码已存在")

        # 2. 创建 Permission 对象
        perm = Permission(code=data.code,name=data.name,description=data.description)
        # 3. 调用 repo.create() 保存； 数据库保存后，perm对象中还会有 id 字段
        await self.repo.create(perm)
        return perm

    async def get_permission(self, permission_id: int) -> Permission:
        # 查不到抛 BizException(code=404)
        perm = await self.repo.get_by_id(permission_id)
        if not perm:
            raise BizException(code=ERR_PERM_NOT_FOUND, message=ERR_PERM_NOT_FOUND_MSG)

        return perm

    async def list_permissions(self) -> list[Permission]:
        # 调用 repo.get_all()
        perms = await self.repo.get_all()
        return perms


    async def update_permission(self, permission_id: int, data: PermissionUpdate) -> Permission:
        # 1. 查找权限，不存在抛异常
        perm = await self.get_permission(permission_id)

        # 2. 只更新 data 中非 None 的字段
        if data.name:
            perm.name = data.name
        if data.description:
            perm.description = data.description

        # 3. 调用 repo.update()
        return await self.repo.update(perm)


    async def delete_permission(self, permission_id: int) -> None:
        # SQLite 默认未开启 PRAGMA foreign_keys，ON DELETE CASCADE 不生效；
        # 在同一事务内显式清理 role_permissions 关联行，避免残留。
        await self.repo.db.execute(
            delete(role_permissions).where(role_permissions.c.permission_id == permission_id)
        )
        await self.repo.delete_by_id(permission_id)

    async def search_page(self, offset: int,
                          limit: int,
                          keyword: str | None) -> tuple[list[Permission], int]:
        return await self.repo.search_page(offset, limit, keyword)