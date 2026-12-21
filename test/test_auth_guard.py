"""认证守卫、统一 401/403 响应格式与认证/验证码业务回归测试。

覆盖 testing-plan 的 AG-01~AG-12 与 auth-plan 的 AU-01~AU-13。
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import jwt
import pytest

from src.infra.redis_cache import get_redis_client  # noqa: F401  (覆盖依赖引用)
from src.utils.jwt_utils import ALGORITHM, SECRET_KEY
from test.helpers import create_actor, create_user, get_user_by_username, token_for


def assert_unified_error(resp, status_code: int, code: int, message: str | None = None):
    """统一错误响应：HTTP 状态码 + {code, message, data:null}，且无 detail 字段。"""
    assert resp.status_code == status_code, resp.text
    body = resp.json()
    assert set(body.keys()) == {"code", "message", "data"}, body
    assert body["code"] == code
    assert body["data"] is None
    assert "detail" not in body
    assert isinstance(body["message"], str) and body["message"]
    if message is not None:
        assert body["message"] == message
    return body


def expired_token(user_id: int) -> str:
    now = datetime.now(timezone.utc)
    payload = {"sub": str(user_id), "exp": now - timedelta(minutes=5), "iat": now - timedelta(minutes=35)}
    return jwt.encode(payload, key=SECRET_KEY, algorithm=ALGORITHM)


async def set_captcha(fake_redis, key: str = "login-key", code: str = "ABCD") -> None:
    await fake_redis.set(f"captcha:{key}", code, ex=300)


# ---------------------------------------------------------------------------
# AG-01 ~ AG-04：认证失败统一 401
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_ag01_missing_authorization_returns_401_unified_format(client):
    resp = await client.get("/api/v1/agents")
    assert_unified_error(resp, 401, 401, "未登录或 token 已过期")


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "auth_value",
    ["Basic dXNlcjpwYXNz", "Bearer", "Bearer   ", "Token abcdef"],
    ids=["basic-scheme", "bearer-no-token", "bearer-spaces", "token-scheme"],
)
async def test_ag01_non_bearer_authorization_returns_401(client, auth_value):
    resp = await client.get("/api/v1/agents", headers={"Authorization": auth_value})
    assert_unified_error(resp, 401, 401, "未登录或 token 已过期")


@pytest.mark.asyncio
async def test_ag02_invalid_token_returns_401(client):
    resp = await client.get("/api/v1/agents", headers={"Authorization": "Bearer not-a-jwt"})
    assert_unified_error(resp, 401, 401, "未登录或 token 已过期")


@pytest.mark.asyncio
async def test_ag02_expired_token_returns_401(client, admin):
    resp = await client.get("/api/v1/agents", headers={"Authorization": f"Bearer {expired_token(admin['id'])}"})
    body = assert_unified_error(resp, 401, 401)
    assert "未登录或 token 已过期" in body["message"]


@pytest.mark.asyncio
async def test_ag03_disabled_user_returns_401(client, session_factory):
    actor = await create_actor(session_factory, ["agent:list"], is_active=False)
    resp = await client.get("/api/v1/agents", headers=actor["headers"])
    assert_unified_error(resp, 401, 401, "账号已被禁用")


@pytest.mark.asyncio
async def test_ag04_nonexistent_user_returns_401(client):
    resp = await client.get("/api/v1/agents", headers={"Authorization": f"Bearer {token_for(999999)}"})
    assert_unified_error(resp, 401, 401, "用户不存在")


# ---------------------------------------------------------------------------
# AG-05 ~ AG-08：白名单、文档、OPTIONS、404
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_ag05_health_is_public(client):
    resp = await client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


@pytest.mark.asyncio
async def test_ag05_captcha_get_and_post_are_public(client, fake_redis):
    resp = await client.get("/api/v1/captcha")
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] == 200
    key = body["data"]["key"]
    assert key
    assert body["data"]["image"].startswith("data:image/png;base64,")

    stored = await fake_redis.get(f"captcha:{key}")
    assert stored
    resp2 = await client.post("/api/v1/captcha", json={"key": key, "code": stored})
    assert resp2.status_code == 200
    assert resp2.json()["code"] == 200
    assert resp2.json()["data"] is True


@pytest.mark.asyncio
async def test_ag05_login_endpoint_is_public(client):
    resp = await client.post(
        "/api/v1/auth/login",
        json={"username": "admin", "password": "123456", "captcha_key": "missing", "captcha_code": "ABCD"},
    )
    # 未被守卫拦截：按登录业务逻辑返回 HTTP 200 + 业务码 10001
    assert resp.status_code == 200
    assert resp.json()["code"] == 10001


@pytest.mark.asyncio
@pytest.mark.parametrize("path", ["/docs", "/redoc", "/openapi.json", "/docs/oauth2-redirect"])
async def test_ag06_docs_are_public(client, path):
    resp = await client.get(path)
    assert resp.status_code == 200, f"{path} -> {resp.status_code}"


@pytest.mark.asyncio
async def test_ag07_options_preflight_not_blocked(client):
    resp = await client.options(
        "/api/v1/agents",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "authorization",
        },
    )
    assert resp.status_code == 200, resp.text
    assert resp.headers.get("access-control-allow-origin") == "http://localhost:5173"


@pytest.mark.asyncio
async def test_ag08_unknown_path_returns_404_not_401(client):
    resp = await client.get("/api/v1/not-exist")
    body = assert_unified_error(resp, 404, 404, "资源不存在")
    assert body["data"] is None


@pytest.mark.asyncio
async def test_ag08_http_405_and_422_use_unified_format(client, admin):
    """遗留回归：405/422 不再返回 FastAPI 默认 {"detail": ...}，404/405 文案已中文化。"""
    # 405：已注册路径使用未注册的方法（/agents 仅 GET/POST）
    resp = await client.patch("/api/v1/agents")
    assert resp.status_code == 405, resp.text
    body = resp.json()
    assert set(body.keys()) == {"code", "message", "data"}, body
    assert body["code"] == 405
    assert body["message"] == "方法不允许", body
    assert body["data"] is None

    # 422：公开登录接口请求体缺字段（守卫不介入）
    resp2 = await client.post("/api/v1/auth/login", json={})
    assert resp2.status_code == 422, resp2.text
    body2 = resp2.json()
    assert set(body2.keys()) == {"code", "message", "data"}, body2
    assert body2["code"] == 422
    assert body2["message"] == "请求参数校验失败"
    assert isinstance(body2["data"], list) and body2["data"]

    # 422：已认证业务接口请求体缺字段
    resp3 = await client.post("/api/v1/roles", headers=admin["headers"], json={})
    assert resp3.status_code == 422, resp3.text
    body3 = resp3.json()
    assert set(body3.keys()) == {"code", "message", "data"}, body3
    assert body3["code"] == 422
    assert body3["message"] == "请求参数校验失败"


# ---------------------------------------------------------------------------
# AG-09 ~ AG-12：403 格式、登录态保持、401 优先、白名单忽略无效头、响应统一
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_ag09_forbidden_403_format_and_token_still_valid(client, operator):
    resp = await client.delete("/api/v1/agents/1", headers=operator["headers"])
    assert_unified_error(resp, 403, 403, "无权限访问该资源")

    # 403 不改变登录态：同一 token 访问有权限接口仍成功
    resp2 = await client.get("/api/v1/agents", headers=operator["headers"])
    assert resp2.status_code == 200
    assert resp2.json()["code"] == 200


@pytest.mark.asyncio
async def test_ag10_401_has_priority_over_403(client):
    # 无 token 访问 operator 也无权限的接口 → 必须 401（守卫先于权限依赖）
    resp = await client.delete("/api/v1/agents/1")
    assert_unified_error(resp, 401, 401)


@pytest.mark.asyncio
@pytest.mark.parametrize("headers", [
    {"Authorization": "Bearer invalid-token"},
    {"Authorization": f"Bearer {'x' * 40}"},
    {"Authorization": "Basic abc"},
], ids=["garbage", "long-garbage", "basic"])
async def test_ag11_public_login_ignores_invalid_authorization_header(client, headers):
    resp = await client.post(
        "/api/v1/auth/login",
        headers=headers,
        json={"username": "admin", "password": "123456", "captcha_key": "missing", "captcha_code": "ABCD"},
    )
    assert resp.status_code == 200
    assert resp.json()["code"] == 10001


@pytest.mark.asyncio
async def test_ag11_public_captcha_ignores_expired_authorization_header(client, admin):
    resp = await client.get(
        "/api/v1/captcha",
        headers={"Authorization": f"Bearer {expired_token(admin['id'])}"},
    )
    assert resp.status_code == 200
    assert resp.json()["code"] == 200


@pytest.mark.asyncio
async def test_ag12_error_response_uniformity_no_detail(client, operator):
    cases = [
        (await client.get("/api/v1/agents"), 401, 401),
        (await client.get("/api/v1/agents", headers={"Authorization": "Bearer bad"}), 401, 401),
        (await client.delete("/api/v1/agents/1", headers=operator["headers"]), 403, 403),
    ]
    for resp, status_code, code in cases:
        assert_unified_error(resp, status_code, code)


# ---------------------------------------------------------------------------
# AU-01 ~ AU-04：验证码
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_au01_get_captcha_creates_redis_entry(client, fake_redis):
    resp = await client.get("/api/v1/captcha")
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] == 200
    data = body["data"]
    assert data["key"]
    assert data["image"].startswith("data:image/png;base64,")
    key = f"captcha:{data['key']}"
    assert await fake_redis.get(key) is not None
    ttl = await fake_redis.ttl(key)
    assert 0 < ttl <= 300


@pytest.mark.asyncio
async def test_au02_verify_captcha_case_insensitive_and_deleted(client, fake_redis):
    resp = await client.get("/api/v1/captcha")
    key = resp.json()["data"]["key"]
    code = await fake_redis.get(f"captcha:{key}")
    assert code is not None

    resp2 = await client.post("/api/v1/captcha", json={"key": key, "code": code.lower()})
    assert resp2.status_code == 200
    assert resp2.json()["code"] == 200
    assert resp2.json()["data"] is True
    assert await fake_redis.get(f"captcha:{key}") is None


@pytest.mark.asyncio
async def test_au03_verify_captcha_wrong_code(client, fake_redis):
    await set_captcha(fake_redis, key="cap-wrong", code="ABCD")
    resp = await client.post("/api/v1/captcha", json={"key": "cap-wrong", "code": "ZZZZ"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] == 10002
    assert body["message"] == "验证码错误"


@pytest.mark.asyncio
async def test_au04_captcha_is_one_time(client, fake_redis):
    await set_captcha(fake_redis, key="cap-once", code="ABCD")
    first = await client.post("/api/v1/captcha", json={"key": "cap-once", "code": "ABCD"})
    assert first.status_code == 200 and first.json()["data"] is True

    second = await client.post("/api/v1/captcha", json={"key": "cap-once", "code": "ABCD"})
    assert second.status_code == 200
    body = second.json()
    assert body["code"] == 10001
    assert body["message"] == "验证码不存在或已过期"


# ---------------------------------------------------------------------------
# AU-05 ~ AU-09：登录业务码与 JWT
# ---------------------------------------------------------------------------

async def login(client, *, username, password, captcha_key="login-key", captcha_code="ABCD"):
    return await client.post(
        "/api/v1/auth/login",
        json={
            "username": username,
            "password": password,
            "captcha_key": captcha_key,
            "captcha_code": captcha_code,
        },
    )


@pytest.mark.asyncio
async def test_au05_login_missing_captcha_key(client, fake_redis):
    resp = await login(client, username="admin", password="123456", captcha_key="no-such-key")
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] == 10001
    assert body["message"] == "验证码不存在或已过期"


@pytest.mark.asyncio
async def test_au06_login_unknown_user(client, fake_redis):
    await set_captcha(fake_redis)
    resp = await login(client, username="ghost", password="123456")
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] == 10002
    assert body["message"] == "用户不存在"


@pytest.mark.asyncio
async def test_au07_login_wrong_password(client, fake_redis):
    await set_captcha(fake_redis)
    resp = await login(client, username="admin", password="wrong-password")
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] == 10003
    assert body["message"] == "密码错误"


@pytest.mark.asyncio
async def test_au08_login_success_updates_last_login_and_jwt(client, fake_redis, session_factory):
    await set_captcha(fake_redis)
    resp = await login(client, username="admin", password="123456", captcha_code="abcd")
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] == 200
    data = body["data"]
    assert data["access_token"]
    assert data["token_type"] == "bearer"

    async with session_factory() as session:
        user = await get_user_by_username(session, "admin")
        assert user.last_login is not None

    payload = jwt.decode(data["access_token"], key=SECRET_KEY, algorithms=[ALGORITHM])
    assert isinstance(payload["sub"], str)
    assert "permissions" not in payload and "roles" not in payload and "is_superuser" not in payload
    assert 1795 <= payload["exp"] - payload["iat"] <= 1800


@pytest.mark.asyncio
async def test_au09_disabled_user_login_returns_biz_10004_http_200(client, fake_redis, session_factory):
    async with session_factory() as session:
        await create_user(session, username="disabled_login", is_active=False)
        await session.commit()
    await set_captcha(fake_redis)
    resp = await login(client, username="disabled_login", password="123456")
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] == 10004
    assert body["message"] == "用户已被禁用"


# ---------------------------------------------------------------------------
# AU-10 ~ AU-13：禁用/过期 token、非法头、JWT payload
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_au10_disabled_user_existing_token_rejected(client, session_factory):
    actor = await create_actor(session_factory, ["agent:list"], is_active=False)
    resp = await client.get("/api/v1/users/me", headers=actor["headers"])
    assert_unified_error(resp, 401, 401, "账号已被禁用")


@pytest.mark.asyncio
async def test_au11_expired_token_rejected(client, admin):
    resp = await client.get("/api/v1/users/me", headers={"Authorization": f"Bearer {expired_token(admin['id'])}"})
    body = assert_unified_error(resp, 401, 401)
    assert "未登录或 token 已过期" in body["message"]


@pytest.mark.asyncio
@pytest.mark.parametrize("headers", [None, {"Authorization": "Bearer invalid"}, {"Authorization": "Basic x"}],
                         ids=["missing", "invalid", "basic"])
async def test_au12_auth_failures_unified_structure(client, headers):
    kwargs = {"headers": headers} if headers is not None else {}
    resp = await client.get("/api/v1/users/me", **kwargs)
    assert_unified_error(resp, 401, 401)


@pytest.mark.asyncio
@pytest.mark.parametrize("username", ["admin", "operator"])
async def test_au13_login_jwt_payload_has_no_permission_fields(client, fake_redis, session_factory, username):
    await set_captcha(fake_redis)
    resp = await login(client, username=username, password="123456")
    assert resp.status_code == 200
    assert resp.json()["code"] == 200
    token = resp.json()["data"]["access_token"]
    payload = jwt.decode(token, key=SECRET_KEY, algorithms=[ALGORITHM])

    assert set(payload.keys()) == {"sub", "username", "email", "iat", "exp"}
    for forbidden in ("permissions", "roles", "is_superuser"):
        assert forbidden not in payload
    assert payload["username"] == username
    assert 1795 <= payload["exp"] - payload["iat"] <= 1800

    async with session_factory() as session:
        user = await get_user_by_username(session, username)
        assert payload["sub"] == str(user.id)
