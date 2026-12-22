"""RBAC 聚合模型层。

RBAC 复用既有 5 张表，不重复声明 ORM 映射：
- ``users`` / ``roles`` / ``permissions`` 分别由 user、role、permission 模块的
  ``model.py`` 拥有；
- ``user_roles`` / ``role_permissions`` 由 role 模块定义。

本文件把授权所需的实体与关联表聚合到一个命名空间，供 repository/service
统一引用，避免授权逻辑散落在各业务模块。
"""
from __future__ import annotations

from src.modules.permission.model import Permission
from src.modules.role.model import Role, role_permissions, user_roles
from src.modules.user.model import User

# 聚合入口：供授权服务、路由覆盖测试与后续扩展统一引用
RBAC_MODELS: tuple[type, ...] = (User, Role, Permission)
RBAC_TABLES = (user_roles, role_permissions)

__all__ = [
    "Permission",
    "RBAC_MODELS",
    "RBAC_TABLES",
    "Role",
    "User",
    "role_permissions",
    "user_roles",
]
