"""模块 API 测试公共工具：接口用例描述、调用与响应断言。"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Callable

from test.helpers import create_actor, unique_name


def _default_kwargs(ctx: dict) -> dict:
    return {}


def _default_check(body: dict, ctx: dict, actor: dict) -> None:
    assert body["code"] == 200


@dataclass(frozen=True)
class EndpointCase:
    method: str
    path_template: str
    permission: str | None
    make_kwargs: Callable[[dict], dict] = _default_kwargs
    check: Callable[[dict, dict, dict], None] = _default_check
    name: str = ""

    @property
    def id(self) -> str:
        return self.name or f"{self.method} {self.path_template}"

    def url(self, ctx: dict) -> str:
        return self.path_template.format(**ctx)


def assert_unified_error(resp, status_code: int, code: int, message: str | None = None):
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


def assert_success(resp, code: int = 200) -> dict:
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["code"] == code, body
    return body


async def call_case(client, case: EndpointCase, ctx: dict, headers: dict | None = None):
    kwargs = case.make_kwargs(ctx) or {}
    if headers is not None:
        kwargs = {**kwargs, "headers": headers}
    return await client.request(case.method, case.url(ctx), **kwargs)


async def actor_for_case(session_factory, case: EndpointCase) -> dict:
    """创建一个仅拥有该接口权限码的自定义角色用户（/users/me 为仅登录用户）。"""
    codes = [] if case.permission is None else [case.permission]
    prefix = "login_only" if case.permission is None else "only_perm"
    return await create_actor(session_factory, codes, username=unique_name(prefix))


def check_data_has_keys(*keys: str):
    def _check(body: dict, ctx: dict, actor: dict) -> None:
        data = body["data"]
        assert isinstance(data, dict), data
        for key in keys:
            assert key in data, f"响应 data 缺少字段 {key}: {data}"
    return _check


def check_deleted(body: dict, ctx: dict, actor: dict) -> None:
    assert body["data"] is None


def make_unique_suffix(ctx: dict, key: str) -> str:
    return ctx[key]
