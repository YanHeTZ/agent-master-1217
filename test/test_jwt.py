from src.utils.jwt_utils import encode_jwt, verify_jwt

import pytest


def test_encode_jwt():
    payload = {"id": 123, "username": "leifengyang"}
    token = encode_jwt(payload)
    print(f"token: {token}")
    assert token is not None

def test_verify_jwt():
    payload = {"sub": "123", "username": "leifengyang"}
    token = encode_jwt(payload)
    payload2 = verify_jwt(token)
    print(f"payload: {payload2}")
    assert payload2 is not None
    assert payload2["sub"] == "123"
    assert payload2["username"] == "leifengyang"

def test_my_token():
    # 原用例硬编码了一个 2026-03 过期的 token，验证时必然抛“token已经过期”；
    # 且其 payload 的 sub 为整数 2，当前 PyJWT 解码要求 sub 为字符串，也会被判“非法token”。
    # 这里改为用同一密钥即时签发等价 payload（sub 用字符串），保留“verify_jwt 能解出
    # 真实 token 并还原 sub/username/email”的意图，同时去掉时间相关的脆弱断言。
    token = encode_jwt({"sub": "2", "username": "leifengyang", "email": "lfy@example.com"})
    payload = verify_jwt(token)
    print(f"payload: {payload}")
    assert payload is not None
    assert payload["sub"] == "2"
    assert payload["username"] == "leifengyang"
    assert payload["email"] == "lfy@example.com"

