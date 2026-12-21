from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from loguru import logger
from starlette.exceptions import HTTPException as StarletteHTTPException

# 定义常用的错误码，错误消息
ERROR_CODE_400 = 400
ERROR_MSG_400 = "请求参数错误"

ERROR_CODE_404 = 404
ERROR_MSG_404 = "资源不存在"

ERROR_CODE_500 = 500
ERROR_MSG_500 = "服务器内部错误"

ERR_PERM_NOT_FOUND = 40003
ERR_PERM_NOT_FOUND_MSG = "权限不存在"

# 角色模块整数业务码
ERR_ROLE_NOT_FOUND = 31001
ERR_ROLE_EXISTS = 31002
ERR_ROLE_PERMISSION_INVALID = 31003

# HTTP 状态码对应的中文默认可读消息（已知状态码优先于 Starlette 英文 detail）
_HTTP_STATUS_MESSAGES: dict[int, str] = {
    ERROR_CODE_400: ERROR_MSG_400,
    ERROR_CODE_404: ERROR_MSG_404,
    405: "方法不允许",
    422: "请求参数校验失败",
    500: ERROR_MSG_500,
}


class BizException(Exception):
    """业务异常"""
    def __init__(self, code: int = 400, message: str = "业务异常"):
        self.code = code
        self.message = message


class UnauthorizedException(Exception):
    """认证失败异常，映射为 HTTP 401"""
    def __init__(self, message: str = "未登录或 token 已过期"):
        self.message = message
        super().__init__(message)


class ForbiddenException(Exception):
    """授权失败异常，映射为 HTTP 403"""
    def __init__(self, message: str = "无权限访问该资源"):
        self.message = message
        super().__init__(message)


def register_exception_handlers(app: FastAPI) -> None:

    @app.exception_handler(BizException)
    async def biz_exception_handler(request: Request, exc: BizException) -> JSONResponse:
        return JSONResponse(
            status_code=200,
            content={"code": exc.code, "message": exc.message, "data": None},
        )

    @app.exception_handler(UnauthorizedException)
    async def unauthorized_exception_handler(
        request: Request, exc: UnauthorizedException
    ) -> JSONResponse:
        return JSONResponse(
            status_code=401,
            content={"code": 401, "message": exc.message, "data": None},
        )

    @app.exception_handler(ForbiddenException)
    async def forbidden_exception_handler(
        request: Request, exc: ForbiddenException
    ) -> JSONResponse:
        return JSONResponse(
            status_code=403,
            content={"code": 403, "message": exc.message, "data": None},
        )

    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(
        request: Request, exc: StarletteHTTPException
    ) -> JSONResponse:
        """统一 Starlette/FastAPI HTTPException（404、405、422 等）的响应格式。

        保留原始 HTTP 状态码，响应体统一为 ``{code, message, data}``，避免
        FastAPI 默认的 ``{"detail": ...}`` 结构。已知状态码（见
        ``_HTTP_STATUS_MESSAGES``）一律使用中文默认文案，不被 Starlette 的
        英文 detail 覆盖；未知状态码回退到 ``exc.detail``（字符串）或通用兜底。
        """
        detail = exc.detail
        if exc.status_code in _HTTP_STATUS_MESSAGES:
            message = _HTTP_STATUS_MESSAGES[exc.status_code]
        elif isinstance(detail, str) and detail:
            message = detail
        else:
            message = "请求处理失败"
        return JSONResponse(
            status_code=exc.status_code,
            content={"code": exc.status_code, "message": message, "data": None},
            headers=getattr(exc, "headers", None),
        )

    @app.exception_handler(RequestValidationError)
    async def request_validation_exception_handler(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        """请求参数校验失败（422）：返回可 JSON 序列化的错误明细列表。"""
        return JSONResponse(
            status_code=422,
            content={
                "code": 422,
                "message": "请求参数校验失败",
                "data": jsonable_encoder(exc.errors()),
            },
        )

    @app.exception_handler(Exception)
    async def global_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        logger.exception(f"Unhandled exception: {exc}")
        return JSONResponse(
            status_code=500,
            content={"code": 500, "message": "服务器内部错误", "data": None},
        )
