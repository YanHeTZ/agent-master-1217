"""RBAC 授权核心：公开白名单、全局登录守卫、当前用户解析与权限判定。"""
from collections.abc import Callable
from typing import Any

from fastapi import Depends, Request
from fastapi.params import Depends as DependsParam
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer, OAuth2PasswordBearer
from sqlalchemy import inspect as sa_inspect, select
from sqlalchemy.exc import NoInspectionAvailable
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from starlette.requests import Request as StarletteRequest

from src.core.exceptions import ForbiddenException, UnauthorizedException
from src.infra.database import AsyncSessionLocal, get_db
from src.modules.role.model import Role
from src.modules.user.model import User
from src.utils.jwt_utils import verify_jwt

# 公开白名单：按“方法 + 精确路径”匹配，禁止前缀放行
PUBLIC_PATHS: frozenset[tuple[str, str]] = frozenset(
    {
        ("GET", "/health"),
        ("GET", "/api/v1/captcha"),
        ("POST", "/api/v1/captcha"),
        ("POST", "/api/v1/auth/login"),
        ("GET", "/docs"),
        ("GET", "/docs/oauth2-redirect"),
        ("GET", "/redoc"),
        ("GET", "/openapi.json"),
    }
)

# auto_error=False：缺失/格式错误的凭据交由守卫抛出统一 401 异常
_optional_bearer_scheme = HTTPBearer(auto_error=False)
_optional_oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login", auto_error=False)


def is_public_path(method: str, path: str) -> bool:
    """判断请求是否命中公开白名单（方法 + 精确路径）。"""
    if not method or not path:
        return False
    method = method.upper()
    # OPTIONS 预检由 CORS 处理，不要求登录
    if method == "OPTIONS":
        return True
    return (method, path) in PUBLIC_PATHS


def _is_relationship_unloaded(obj: Any, attr: str) -> bool:
    """异步环境下避免访问未加载关系触发懒加载。"""
    try:
        state = sa_inspect(obj)
    except NoInspectionAvailable:
        return False
    return attr in state.unloaded


def collect_permission_codes(user: User) -> set[str]:
    """汇总用户所有角色的权限 code（去重并集）；不触发未加载关系的懒加载。"""
    if user is None or _is_relationship_unloaded(user, "roles"):
        return set()
    roles = getattr(user, "roles", None) or []
    codes: set[str] = set()
    for role in roles:
        if _is_relationship_unloaded(role, "permissions"):
            continue
        for permission in getattr(role, "permissions", None) or []:
            code = getattr(permission, "code", None)
            if isinstance(code, str):
                codes.add(code)
    return codes


def has_permission(user: User, required_code: str) -> bool:
    """按 PRD 6.2.4 固定五步判定权限，禁止前缀/子串匹配与大小写归一化。"""
    if user is None:
        return False
    # 1. 超管放行
    if bool(getattr(user, "is_superuser", False)):
        return True
    codes = collect_permission_codes(user)
    # 2. 全局通配
    if "*" in codes:
        return True
    if not isinstance(required_code, str):
        return False
    # 3. 精确匹配
    if required_code in codes:
        return True
    # 4. 模块通配：required 形如 `模块:动作`（恰好一个冒号且两段非空）
    parts = required_code.split(":")
    if len(parts) == 2 and parts[0] and parts[1] and f"{parts[0]}:*" in codes:
        return True
    # 5. 其余拒绝
    return False


def _extract_bearer_token(request: StarletteRequest) -> str | None:
    """从未经守卫的请求头中回退提取 Bearer token。"""
    authorization = request.headers.get("Authorization")
    if not authorization:
        return None
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer":
        return None
    token = token.strip()
    return token or None


async def _load_user_with_roles(db: AsyncSession, user_id: int) -> User | None:
    """显式预加载 roles 与 role.permissions，避免异步懒加载。"""
    stmt = (
        select(User)
        .options(selectinload(User.roles).selectinload(Role.permissions))
        .where(User.id == user_id)
    )
    return (await db.execute(stmt)).scalar_one_or_none()


async def _resolve_user(token: str | None, db: AsyncSession) -> User:
    """校验 token 并加载用户，失败统一抛出 UnauthorizedException。"""
    if not token:
        raise UnauthorizedException("未登录或 token 已过期")
    try:
        payload = verify_jwt(token)
        user_id = int(payload.get("sub"))
    except Exception:
        raise UnauthorizedException("未登录或 token 已过期") from None

    user = await _load_user_with_roles(db, user_id)
    if not user:
        raise UnauthorizedException("用户不存在")
    if not user.is_active:
        raise UnauthorizedException("账号已被禁用")
    return user


async def authenticate_request(
    request: Request,
    credentials: HTTPAuthorizationCredentials | str | None = Depends(_optional_bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User | None:
    """全局登录守卫：公开路径直接放行；其余请求校验 Bearer token 并写入请求状态。"""
    if is_public_path(request.method, request.url.path):
        return None

    token: str | None = None
    if isinstance(credentials, HTTPAuthorizationCredentials):
        token = credentials.credentials
    elif isinstance(credentials, str):
        token = credentials
    elif credentials is not None:
        candidate = getattr(credentials, "credentials", None)
        if isinstance(candidate, str):
            token = candidate

    user = await _resolve_user(token, db)
    request.state.current_user = user
    return user


async def get_current_user(
    request: Request,
    token: str | None = Depends(_optional_oauth2_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    """获取当前登录用户：优先复用守卫结果，未经守卫时回退解析 token 查库。"""
    cached = getattr(request.state, "current_user", None)
    if cached is not None:
        return cached

    token_value = token if isinstance(token, str) else _extract_bearer_token(request)
    # 未经 Depends 注入直接调用时，db 为 Depends 占位对象或 None，回退使用独立会话
    if db is None or isinstance(db, DependsParam):
        async with AsyncSessionLocal() as session:
            return await _resolve_user(token_value, session)
    return await _resolve_user(token_value, db)


def require_permission(code: str) -> Callable[..., Any]:
    """权限依赖工厂：无权限抛出 ForbiddenException，并标记权限码供路由覆盖测试读取。"""

    async def permission_checker(current_user: User = Depends(get_current_user)) -> None:
        if not has_permission(current_user, code):
            raise ForbiddenException()

    permission_checker.__permission_code__ = code  # type: ignore[attr-defined]
    return permission_checker
