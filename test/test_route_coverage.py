"""路由覆盖检查（testing-plan RC-01~RC-08）。

遍历 `create_app()` 的真实路由与依赖树，读取 `__permission_code__` 标记，
断言实际路由/权限码与 rbac-plan 3.1~3.9 的 73 个接口加本轮新增 RBAC 授权 5 个
接口（共 78 个）完全一致，并能反向捕获运行期注册的未声明权限路由。
"""
from __future__ import annotations

import re

import pytest
from fastapi.routing import APIRoute

import init_data
from src.core.auth import PUBLIC_PATHS, authenticate_request, is_public_path
from src.main import create_app

# ---------------------------------------------------------------------------
# 期望矩阵：rbac-plan 3.1~3.9（73 个接口；72 个带权限码 + /users/me 仅登录）
# + 本轮新增 RBAC 授权 5 个（共 78；74 个带权限码 + 4 个仅登录）
# ---------------------------------------------------------------------------

EXPECTED_PERMISSIONS: dict[tuple[str, str], str | None] = {
    # 3.1 用户（8）
    ("POST", "/api/v1/users"): "user:create",
    ("GET", "/api/v1/users/search"): "user:list",
    ("GET", "/api/v1/users/me"): None,
    ("GET", "/api/v1/users/{user_id}"): "user:list",
    ("GET", "/api/v1/users"): "user:list",
    ("PUT", "/api/v1/users/{user_id}/roles"): "user:assign",
    ("GET", "/api/v1/users/{user_id}/roles"): "user:list",
    ("DELETE", "/api/v1/users/{user_id}"): "user:delete",
    # 3.2 角色（7）
    ("GET", "/api/v1/roles/search"): "role:list",
    ("POST", "/api/v1/roles"): "role:create",
    ("GET", "/api/v1/roles/{role_id}"): "role:list",
    ("GET", "/api/v1/roles/"): "role:list",
    ("PUT", "/api/v1/roles/{role_id}"): "role:update",
    ("DELETE", "/api/v1/roles/{role_id}"): "role:delete",
    ("PUT", "/api/v1/roles/{role_id}/permissions"): "role:assign",
    # 3.3 权限（6）
    ("GET", "/api/v1/permissions/search"): "permission:list",
    ("GET", "/api/v1/permissions/{permission_id}"): "permission:list",
    ("GET", "/api/v1/permissions/"): "permission:list",
    ("POST", "/api/v1/permissions"): "permission:create",
    ("PUT", "/api/v1/permissions/{permission_id}"): "permission:update",
    ("DELETE", "/api/v1/permissions/{permission_id}"): "permission:delete",
    # 3.4 模型供应商（6）
    ("POST", "/api/v1/providers"): "provider:create",
    ("GET", "/api/v1/providers"): "provider:list",
    ("GET", "/api/v1/providers/{provider_id}"): "provider:list",
    ("PUT", "/api/v1/providers/{provider_id}"): "provider:update",
    ("DELETE", "/api/v1/providers/{provider_id}"): "provider:delete",
    ("POST", "/api/v1/providers/{provider_id}/test"): "provider:test",
    # 3.5 模型（5）
    ("POST", "/api/v1/models"): "model:create",
    ("GET", "/api/v1/models"): "model:list",
    ("GET", "/api/v1/models/{model_id}"): "model:list",
    ("PUT", "/api/v1/models/{model_id}"): "model:update",
    ("DELETE", "/api/v1/models/{model_id}"): "model:delete",
    # 3.6 Prompt（8）
    ("POST", "/api/v1/prompts"): "prompt:create",
    ("GET", "/api/v1/prompts"): "prompt:list",
    ("GET", "/api/v1/prompts/{prompt_id}"): "prompt:list",
    ("PUT", "/api/v1/prompts/{prompt_id}"): "prompt:update",
    ("DELETE", "/api/v1/prompts/{prompt_id}"): "prompt:delete",
    ("POST", "/api/v1/prompts/{prompt_id}/publish"): "prompt:publish",
    ("GET", "/api/v1/prompts/{prompt_id}/versions"): "prompt:list",
    ("POST", "/api/v1/prompts/{prompt_id}/rollback"): "prompt:publish",
    # 3.7 知识库（15）
    ("POST", "/api/v1/knowledge-bases"): "knowledge:create",
    ("GET", "/api/v1/knowledge-bases"): "knowledge:list",
    ("GET", "/api/v1/knowledge-bases/{kb_id}"): "knowledge:list",
    ("PUT", "/api/v1/knowledge-bases/{kb_id}"): "knowledge:update",
    ("PUT", "/api/v1/knowledge-bases/{kb_id}/config"): "knowledge:update",
    ("DELETE", "/api/v1/knowledge-bases/{kb_id}"): "knowledge:delete",
    ("POST", "/api/v1/knowledge-bases/{kb_id}/documents"): "knowledge:upload",
    ("GET", "/api/v1/knowledge-bases/{kb_id}/documents"): "knowledge:list",
    ("DELETE", "/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}"): "knowledge:delete",
    ("POST", "/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/retry"): "knowledge:update",
    ("GET", "/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/segments"): "knowledge:list",
    ("GET", "/api/v1/knowledge-bases/{kb_id}/segments"): "knowledge:list",
    ("PUT", "/api/v1/knowledge-bases/{kb_id}/segments/{seg_id}"): "knowledge:update",
    ("DELETE", "/api/v1/knowledge-bases/{kb_id}/segments/{seg_id}"): "knowledge:delete",
    ("POST", "/api/v1/knowledge-bases/{kb_id}/retrieval-test"): "knowledge:test",
    # 3.8 工具（8）
    ("POST", "/api/v1/tools"): "tool:create",
    ("GET", "/api/v1/tools"): "tool:list",
    ("GET", "/api/v1/tools/{tool_id}"): "tool:list",
    ("PUT", "/api/v1/tools/{tool_id}"): "tool:update",
    ("DELETE", "/api/v1/tools/{tool_id}"): "tool:delete",
    ("POST", "/api/v1/tools/{tool_id}/enable"): "tool:update",
    ("POST", "/api/v1/tools/{tool_id}/disable"): "tool:update",
    ("POST", "/api/v1/tools/{tool_id}/test"): "tool:test",
    # 3.9 Agent（10）
    ("POST", "/api/v1/agents"): "agent:create",
    ("GET", "/api/v1/agents"): "agent:list",
    ("GET", "/api/v1/agents/{agent_id}"): "agent:list",
    ("PUT", "/api/v1/agents/{agent_id}"): "agent:update",
    ("DELETE", "/api/v1/agents/{agent_id}"): "agent:delete",
    ("POST", "/api/v1/agents/{agent_id}/start"): "agent:control",
    ("POST", "/api/v1/agents/{agent_id}/stop"): "agent:control",
    ("POST", "/api/v1/agents/{agent_id}/publish"): "agent:publish",
    ("GET", "/api/v1/agents/{agent_id}/versions"): "agent:list",
    ("POST", "/api/v1/agents/{agent_id}/rollback"): "agent:publish",
    # RBAC 授权（本轮新增 5；3 个仅登录 + 2 个管理查询）
    ("GET", "/api/v1/rbac/me"): None,
    ("POST", "/api/v1/rbac/check"): None,
    ("GET", "/api/v1/rbac/menus"): None,
    ("GET", "/api/v1/rbac/users/{user_id}/permissions"): "user:list",
    ("GET", "/api/v1/rbac/roles/{role_id}/permissions"): "role:list",
}

# 仅需登录、不声明权限码的路由
LOGIN_ONLY_ROUTES: set[tuple[str, str]] = {
    ("GET", "/api/v1/users/me"),
    ("GET", "/api/v1/rbac/me"),
    ("POST", "/api/v1/rbac/check"),
    ("GET", "/api/v1/rbac/menus"),
}

PUBLIC_API_ENDPOINTS: set[tuple[str, str]] = {
    ("GET", "/api/v1/captcha"),
    ("POST", "/api/v1/captcha"),
    ("POST", "/api/v1/auth/login"),
}

EXPECTED_PUBLIC_PATHS: frozenset[tuple[str, str]] = frozenset(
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


# ---------------------------------------------------------------------------
# 路由元数据读取辅助
# ---------------------------------------------------------------------------

def iter_api_routes(app):
    """遍历应用内全部 API 路由，产出 (method, path, route)。"""
    for route in app.routes:
        if isinstance(route, APIRoute):
            for method in sorted(route.methods):
                yield method, route.path, route


def collect_permission_codes(route: APIRoute) -> list[str]:
    """读取路由依赖树与 route.dependencies 中声明的 `__permission_code__`（去重保序）。"""
    found: list[str] = []

    def add(code):
        if code and code not in found:
            found.append(code)

    def walk(dependant):
        add(getattr(dependant.call, "__permission_code__", None))
        for sub in dependant.dependencies:
            walk(sub)

    walk(route.dependant)
    for param in route.dependencies:
        add(getattr(param.dependency, "__permission_code__", None))
    return found


def has_authenticate_dependency(route: APIRoute) -> bool:
    """检查路由依赖树中是否挂载了应用级守卫 `authenticate_request`。"""
    def walk(dependant) -> bool:
        if dependant.call is authenticate_request:
            return True
        return any(walk(sub) for sub in dependant.dependencies)

    if any(getattr(p.dependency, "__name__", None) == "authenticate_request" for p in route.dependencies):
        return True
    return walk(route.dependant)


def build_actual_table(app) -> dict[tuple[str, str], list[str]]:
    table: dict[tuple[str, str], list[str]] = {}
    for method, path, route in iter_api_routes(app):
        if path.startswith("/api/v1"):
            table[(method, path)] = collect_permission_codes(route)
    return table


def permission_violations(app, expected: dict[tuple[str, str], str | None] = EXPECTED_PERMISSIONS) -> list[str]:
    """按 rbac-plan 4.3 检查权限声明，返回违规描述列表（空列表代表通过）。"""
    issues: list[str] = []
    actual: dict[tuple[str, str], list[str]] = {}
    for method, path, route in iter_api_routes(app):
        if not path.startswith("/api/v1"):
            continue
        if (method, path) in PUBLIC_API_ENDPOINTS:
            continue
        actual[(method, path)] = collect_permission_codes(route)

        codes = actual[(method, path)]
        if not has_authenticate_dependency(route):
            issues.append(f"{method} {path}: 缺少应用级登录守卫 authenticate_request")
        if (method, path) in LOGIN_ONLY_ROUTES:
            if codes:
                issues.append(f"{method} {path}: 仅登录路由不应声明权限码，实际为 {codes}")
            continue
        if len(codes) != 1:
            issues.append(f"{method} {path}: 必须且只能声明一个权限码，实际为 {codes}")
            continue
        if (method, path) not in expected:
            issues.append(f"{method} {path}: 未在权限矩阵中声明（新增路由漏配）")
        elif expected[(method, path)] != codes[0]:
            issues.append(
                f"{method} {path}: 权限码与矩阵不一致，期望 {expected[(method, path)]!r}，实际 {codes[0]!r}"
            )

    for key in expected:
        if key not in actual:
            issues.append(f"{key[0]} {key[1]}: 矩阵中的路由在应用中不存在")
    return issues


# ---------------------------------------------------------------------------
# RC-01 ~ RC-04：路由声明与矩阵
# ---------------------------------------------------------------------------

def test_rc01_every_non_public_route_declares_permission():
    app = create_app()
    assert permission_violations(app) == []


def test_rc02_route_matrix_matches_rbac_plan_exactly():
    assert len(EXPECTED_PERMISSIONS) == 78, "原 73 个业务接口 + RBAC 授权 5 个 = 78"
    with_code = [c for c in EXPECTED_PERMISSIONS.values() if c is not None]
    assert len(with_code) == 74, "其中 74 个带权限码，4 个仅登录"

    actual = build_actual_table(create_app())
    public_in_actual = {k for k in actual if k in PUBLIC_API_ENDPOINTS}
    business_actual = {k: v for k, v in actual.items() if k not in PUBLIC_API_ENDPOINTS}

    assert public_in_actual == PUBLIC_API_ENDPOINTS
    assert len(business_actual) == 78

    missing = sorted(set(EXPECTED_PERMISSIONS) - set(business_actual))
    extra = sorted(set(business_actual) - set(EXPECTED_PERMISSIONS))
    assert not missing, f"矩阵中的接口在应用中缺失: {missing}"
    assert not extra, f"应用多出未在矩阵登记的接口: {extra}"

    mismatched = []
    for key, expected_code in EXPECTED_PERMISSIONS.items():
        codes = business_actual[key]
        actual_code = codes[0] if len(codes) == 1 else codes
        if expected_code is None:
            if codes != []:
                mismatched.append((key, expected_code, codes))
        elif actual_code != expected_code:
            mismatched.append((key, expected_code, codes))
    assert not mismatched, f"方法+路径+权限码不一致: {mismatched}"


def test_rc03_matrix_permission_codes_are_subset_of_seed_permissions():
    seed_codes = [code for code, _, _ in init_data.PERMISSION_DEFS]
    assert len(seed_codes) == 46
    assert len(set(seed_codes)) == 46, "种子权限码必须去重后为 46 条"

    matrix_codes = {code for code in EXPECTED_PERMISSIONS.values() if code is not None}
    assert matrix_codes <= set(seed_codes), f"矩阵使用了未定义的权限码: {matrix_codes - set(seed_codes)}"

    # 模型模块不设 model:test；user:update 为预留码，当前矩阵不使用
    assert "model:test" not in seed_codes
    assert "user:update" not in matrix_codes
    assert "user:update" in seed_codes


def test_rc04_public_routes_have_no_permission_dependency():
    app = create_app()
    table = build_actual_table(app)
    for key in PUBLIC_API_ENDPOINTS:
        assert key in table, f"公开接口 {key} 未注册"
        assert table[key] == [], f"公开接口 {key} 不应挂载权限依赖: {table[key]}"
        assert is_public_path(*key), f"{key} 应在公开白名单中"

    # /health 也是公开路由且不挂权限依赖
    health_routes = [
        r for r in app.routes if isinstance(r, APIRoute) and r.path == "/health"
    ]
    assert len(health_routes) == 1
    assert collect_permission_codes(health_routes[0]) == []
    assert is_public_path("GET", "/health")

    # 文档路径在 PUBLIC_PATHS 中
    for path in ("/docs", "/docs/oauth2-redirect", "/redoc", "/openapi.json"):
        assert is_public_path("GET", path)
    doc_paths = {r.path for r in app.routes if not isinstance(r, APIRoute)}
    for path in ("/docs", "/docs/oauth2-redirect", "/redoc", "/openapi.json"):
        assert path in doc_paths


# ---------------------------------------------------------------------------
# RC-05：无 token 遍历全部非公开路由必须 401
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_rc05_all_non_public_routes_return_401_without_token(client):
    failures = []
    for method, path in EXPECTED_PERMISSIONS:
        url = re.sub(r"\{[^}]+\}", "1", path)
        resp = await client.request(method, url)
        body = resp.json()
        if resp.status_code != 401 or body.get("code") != 401 or set(body.keys()) != {"code", "message", "data"}:
            failures.append(f"{method} {path} -> HTTP {resp.status_code} {body}")
    assert not failures, "以下非公开路由未返回统一 401:\n" + "\n".join(failures)


# ---------------------------------------------------------------------------
# RC-06：反向验证——未声明权限的新增路由必须被检查逻辑捕获
# ---------------------------------------------------------------------------

def test_rc06_reverse_validation_captures_undeclared_route():
    app = create_app()

    @app.get("/api/v1/_probe_unprotected")
    async def _probe_unprotected():
        return {"ok": True}

    @app.get("/api/v1/_probe_missing", dependencies=[])
    async def _probe_missing():
        return {"ok": True}

    violations = permission_violations(app)
    assert any("/api/v1/_probe_unprotected" in v for v in violations), violations
    assert any("/api/v1/_probe_missing" in v for v in violations), violations
    # 原矩阵内的 78 个接口不应被误报
    genuine = [v for v in violations if "_probe_" not in v]
    assert genuine == [], genuine


def test_rc06_reverse_validation_captures_wrong_permission_code():
    from fastapi import Depends
    from src.core.auth import require_permission

    app = create_app()

    @app.get("/api/v1/_probe_wrong_code", dependencies=[Depends(require_permission("agent:list"))])
    async def _probe_wrong_code():
        return {"ok": True}

    violations = permission_violations(app)
    assert any("/api/v1/_probe_wrong_code" in v for v in violations), violations


# ---------------------------------------------------------------------------
# RC-07：路由顺序与尾斜杠一致性
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_rc07_users_me_not_shadowed_by_user_id(client, admin):
    app = create_app()
    api_paths = [r.path for r in app.routes if isinstance(r, APIRoute)]
    assert api_paths.index("/api/v1/users/me") < api_paths.index("/api/v1/users/{user_id}")

    resp = await client.get("/api/v1/users/me", headers=admin["headers"])
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["code"] == 200
    assert body["data"]["username"] == "admin"
    assert body["data"]["is_superuser"] is True

    # 无效 token 访问 /users/me → 401（而不是被 /{user_id} 解析为 422）
    resp2 = await client.get("/api/v1/users/me", headers={"Authorization": "Bearer bad"})
    assert resp2.status_code == 401


def test_rc07_trailing_slash_routes_registered_exactly():
    app = create_app()
    api_paths = {r.path for r in app.routes if isinstance(r, APIRoute)}
    for path in (
        "/api/v1/roles/",
        "/api/v1/permissions/",
        "/api/v1/roles/search",
        "/api/v1/permissions/search",
        "/api/v1/users/search",
        "/api/v1/users/me",
    ):
        assert path in api_paths, f"缺少路由 {path}"


# ---------------------------------------------------------------------------
# RC-08：白名单无模糊前缀放行
# ---------------------------------------------------------------------------

def test_rc08_whitelist_is_exact_and_has_no_prefix_wildcard():
    assert PUBLIC_PATHS == EXPECTED_PUBLIC_PATHS
    for _method, path in PUBLIC_PATHS:
        assert "*" not in path
        assert path not in ("/", "/api", "/api/v1", "/api/v1/")

    protected_probes = [
        ("GET", "/api/v1"),
        ("GET", "/api/v1/"),
        ("GET", "/api/v1/agents"),
        ("GET", "/api/v1/users"),
        ("GET", "/api/v1/roles/"),
        ("GET", "/api/v1/auth/login"),
        ("GET", "/api/v1/captcha/"),
        ("GET", "/api/v1/captcha/extra"),
        ("POST", "/api/v1/auth/login/"),
        ("POST", "/health"),
        ("GET", "/health/extra"),
        ("GET", "/docs/extra"),
        ("GET", "/api/v1/permissions/"),
    ]
    for method, path in protected_probes:
        assert is_public_path(method, path) is False, f"{method} {path} 不应被白名单放行"

    assert is_public_path("get", "/health") is True, "方法应大小写不敏感归一"
    assert is_public_path("OPTIONS", "/api/v1/agents") is True, "OPTIONS 预检由 CORS 处理"


@pytest.mark.asyncio
async def test_rc08_non_whitelisted_paths_require_auth(client, app):
    registered_paths = {r.path for r in app.routes if isinstance(r, APIRoute)}

    # 已注册的非白名单路径：必须返回统一 401
    registered_protected = ["/api/v1/agents", "/api/v1/roles/", "/api/v1/users/me"]
    for path in registered_protected:
        assert path in registered_paths, f"测试前提失效：{path} 未注册"
        assert is_public_path("GET", path) is False
        resp = await client.get(path)
        assert resp.status_code == 401, f"{path} -> {resp.status_code}"
        body = resp.json()
        assert set(body.keys()) == {"code", "message", "data"}
        assert body["code"] == 401

    # 未注册路径：必须 404（不得被全局守卫改成 401）
    unregistered = [
        "/api/v1",
        "/api/v1/",
        "/api/v1/health-probe",
        "/health/extra",
        "/api/v1/agents/1/not-exist-extra",
    ]
    for path in unregistered:
        assert path not in registered_paths, f"测试前提失效：{path} 实际已注册"
        assert is_public_path("GET", path) is False
        resp = await client.get(path)
        assert resp.status_code == 404, f"{path} -> {resp.status_code}"
