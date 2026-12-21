from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from src.modules.role.model import user_roles
from src.modules.role.repository import RoleRepository
from src.core.exceptions import BizException
from src.modules.user.model import User
from src.modules.user.schema import UserCreate
from src.modules.user.repository import UserRepository
from src.utils.password_utils import hash_password

class UserService:
    def __init__(self, db: AsyncSession):
        self.repo = UserRepository(db)
        self.role_repo = RoleRepository(db)

    async def create_user(self, data: UserCreate) -> User:
        if await self.repo.get_by_username(data.username):
            raise BizException(code=400, message="用户名已存在")
        if await self.repo.get_by_email(data.email):
            raise BizException(code=400, message="邮箱已存在")

        user = User(
            username=data.username,
            email=data.email,
            hashed_password=hash_password(data.password),  # 项目开发时用 bcrypt 等加密
        )
        return await self.repo.create(user)

    async def get_user(self, user_id: int) -> User:
        user = await self.repo.get_by_id(user_id)
        if not user:
            raise BizException(code=404, message="用户不存在")
        return user

    async def list_users(self, offset: int = 0, limit: int = 100):
        return await self.repo.get_all(offset=offset, limit=limit)

    async def _load_user_with_roles(self, user_id: int) -> User | None:
        """显式预加载 roles，避免异步会话中触发懒加载（MissingGreenlet）。"""
        stmt = (
            select(User)
            .options(selectinload(User.roles))
            .where(User.id == user_id)
        )
        return (await self.repo.db.execute(stmt)).scalar_one_or_none()

    async def assign_roles(self, user_id: int, role_ids: list[int]) -> User:
        # 1. 查找用户（显式预加载 roles），不存在抛异常
        user = await self._load_user_with_roles(user_id)
        if not user:
            raise BizException(code=30001, message="用户不存在")

        # 2. 通过 RoleRepository.get_by_ids(role_ids) 批量查询角色
        role_list = await self.role_repo.get_by_ids(role_ids)

        # 3. 校验数量是否匹配
        if len(role_list) != len(role_ids):
            raise BizException(code=30002, message="有部分角色不存在")

        # 4. user.roles = role_list（整体替换）
        user.roles = role_list
        # 5. flush + refresh；随后重新预加载 roles，保证返回值关系完整可用
        await self.repo.update(user)
        return await self._load_user_with_roles(user_id) or user

    async def get_user_with_roles(self, user_id: int) -> User:
        """查询用户并显式预加载 roles，避免异步懒加载。"""
        user = await self._load_user_with_roles(user_id)
        if not user:
            raise BizException(code=30001, message="用户不存在")
        return user

    async def search_page(self, offset: int,
                          limit: int,
                          keyword: str | None) -> tuple[list[User], int]:
        return await self.repo.search_page(offset, limit, keyword)

    async def delete_user(self, user_id: int) -> None:
        # SQLite 默认未开启 PRAGMA foreign_keys，ON DELETE CASCADE 不生效；
        # 在同一事务内显式清理 user_roles 关联行，避免残留并被新用户继承。
        await self.repo.db.execute(
            delete(user_roles).where(user_roles.c.user_id == user_id)
        )
        await self.repo.delete_by_id(user_id)