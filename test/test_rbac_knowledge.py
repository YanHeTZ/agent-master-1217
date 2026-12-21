"""知识库模块接口权限矩阵与业务回归测试（rbac-plan 3.7 / knowledge-plan KN-01~KN-14）。

15 个接口覆盖知识库、文档、分段与检索测试；MinIO 调用通过 monkeypatch 本地 mock，
不发起任何真实网络请求。
"""
from __future__ import annotations

from datetime import datetime

import pytest
import pytest_asyncio
from sqlalchemy import func, select

from src.modules.knowledge import service as knowledge_service
from src.modules.knowledge.model import Document, KnowledgeBase, Segment
from test.api_utils import (
    EndpointCase,
    actor_for_case,
    assert_success,
    assert_unified_error,
    call_case,
    check_deleted,
)
from test.helpers import create_actor, unique_name

UPLOAD_FILES = {"file": ("测试文档.md", b"hello world", "text/markdown")}


@pytest.fixture(autouse=True)
def minio_mock(monkeypatch):
    """隔离 MinIO：knowledge.service 中导入的 upload_file/delete_object 均替换为内存桩。"""
    calls = {"upload": [], "delete": []}

    def fake_upload(object_name, data, content_type="application/octet-stream"):
        calls["upload"].append({"object_name": object_name, "data": data, "content_type": content_type})
        return object_name

    def fake_delete(object_name):
        calls["delete"].append(object_name)

    monkeypatch.setattr(knowledge_service, "upload_file", fake_upload)
    monkeypatch.setattr(knowledge_service, "delete_object", fake_delete)
    return calls


@pytest_asyncio.fixture
async def ctx(business):
    return {
        **business,
        "new_kb_name": unique_name("新知识库"),
        "new_segment_content": "更新后的分段内容",
    }


def _check_create_kb(body, ctx, actor):
    data = body["data"]
    assert data["name"] == ctx["new_kb_name"]
    assert data["status"] == "empty"
    assert data["document_count"] == 0
    assert data["segment_count"] == 0


def _check_kb_list(body, ctx, actor):
    data = body["data"]
    assert set(data.keys()) == {"items", "total", "page", "page_size"}
    assert data["total"] >= 1
    assert any(k["id"] == ctx["kb_id"] for k in data["items"])


def _check_kb_detail(body, ctx, actor):
    data = body["data"]
    assert data["id"] == ctx["kb_id"]
    assert data["name"] == "测试知识库"
    assert data["document_count"] == 2


def _check_kb_update(body, ctx, actor):
    data = body["data"]
    assert data["name"] == "更新知识库"
    assert data["description"] == "更新描述"


def _check_kb_config(body, ctx, actor):
    data = body["data"]
    assert data["chunk_method"] == "sentence"
    assert data["chunk_size"] == 800
    assert data["chunk_overlap"] == 80
    assert data["retrieval_strategy"] == "vector"
    assert data["top_k"] == 8
    assert data["similarity_threshold"] == 0.6


def _check_upload(body, ctx, actor):
    data = body["data"]
    assert data["file_name"] == "测试文档.md"
    assert data["file_type"] == "md"
    assert data["status"] == "pending"
    assert data["uploaded_by"] == str(actor["id"])
    assert "uploaded_at" in data


def _check_doc_list(body, ctx, actor):
    data = body["data"]
    assert set(data.keys()) == {"items", "total", "page", "page_size"}
    assert data["total"] == 2
    assert all("uploaded_at" in d for d in data["items"])


def _check_retry(body, ctx, actor):
    data = body["data"]
    assert data["id"] == ctx["failed_doc_id"]
    assert data["status"] == "pending"
    assert data["error_message"] is None
    assert data["segment_count"] == 0


def _check_doc_segments(body, ctx, actor):
    data = body["data"]
    assert set(data.keys()) == {"items", "total", "page", "page_size"}
    assert data["total"] == 2


def _check_segments(body, ctx, actor):
    data = body["data"]
    assert set(data.keys()) == {"items", "total", "page", "page_size"}
    assert data["total"] == 2


def _check_segment_update(body, ctx, actor):
    data = body["data"]
    assert data["id"] == ctx["seg_id"]
    assert data["content"] == ctx["new_segment_content"]
    assert data["word_count"] == len(ctx["new_segment_content"])


def _check_retrieval_test(body, ctx, actor):
    data = body["data"]
    assert isinstance(data, list) and data, "查询“测试”应命中两个种子分段"
    assert len(data) <= 5
    for item in data:
        assert set(item.keys()) == {
            "segment_id", "document_id", "document_name", "content", "score", "position",
        }, item
        assert item["score"] >= 0.7
        assert item["document_name"] == "快速入门.md"
        assert "测试" in item["content"]
    scores = [item["score"] for item in data]
    assert scores == sorted(scores, reverse=True)
    assert {item["segment_id"] for item in data} == {ctx["seg_id"], ctx["seg2_id"]}


CASES: list[EndpointCase] = [
    EndpointCase(
        "POST", "/api/v1/knowledge-bases", "knowledge:create",
        make_kwargs=lambda ctx: {"json": {"name": ctx["new_kb_name"], "description": "新知识库描述"}},
        check=_check_create_kb,
    ),
    EndpointCase(
        "GET", "/api/v1/knowledge-bases", "knowledge:list",
        make_kwargs=lambda ctx: {"params": {"page": 1, "page_size": 10}},
        check=_check_kb_list,
    ),
    EndpointCase("GET", "/api/v1/knowledge-bases/{kb_id}", "knowledge:list", check=_check_kb_detail,
                 name="GET /api/v1/knowledge-bases/{kb_id}"),
    EndpointCase(
        "PUT", "/api/v1/knowledge-bases/{kb_id}", "knowledge:update",
        make_kwargs=lambda ctx: {"json": {"name": "更新知识库", "description": "更新描述"}},
        check=_check_kb_update, name="PUT /api/v1/knowledge-bases/{kb_id}",
    ),
    EndpointCase(
        "PUT", "/api/v1/knowledge-bases/{kb_id}/config", "knowledge:update",
        make_kwargs=lambda ctx: {"json": {
            "chunk_method": "sentence", "chunk_size": 800, "chunk_overlap": 80,
            "retrieval_strategy": "vector", "top_k": 8, "similarity_threshold": 0.6,
        }},
        check=_check_kb_config, name="PUT /api/v1/knowledge-bases/{kb_id}/config",
    ),
    EndpointCase("DELETE", "/api/v1/knowledge-bases/{kb_id}", "knowledge:delete", check=check_deleted,
                 name="DELETE /api/v1/knowledge-bases/{kb_id}"),
    EndpointCase(
        "POST", "/api/v1/knowledge-bases/{kb_id}/documents", "knowledge:upload",
        make_kwargs=lambda ctx: {"files": UPLOAD_FILES},
        check=_check_upload, name="POST /api/v1/knowledge-bases/{kb_id}/documents",
    ),
    EndpointCase(
        "GET", "/api/v1/knowledge-bases/{kb_id}/documents", "knowledge:list",
        make_kwargs=lambda ctx: {"params": {"page": 1, "page_size": 10}},
        check=_check_doc_list, name="GET /api/v1/knowledge-bases/{kb_id}/documents",
    ),
    EndpointCase(
        "DELETE", "/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}", "knowledge:delete",
        check=check_deleted, name="DELETE /api/v1/knowledge-bases/{kb_id}/documents/{doc_id}",
    ),
    EndpointCase(
        "POST", "/api/v1/knowledge-bases/{kb_id}/documents/{failed_doc_id}/retry", "knowledge:update",
        check=_check_retry, name="POST /api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/retry",
    ),
    EndpointCase(
        "GET", "/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/segments", "knowledge:list",
        make_kwargs=lambda ctx: {"params": {"page": 1, "page_size": 10}},
        check=_check_doc_segments, name="GET /api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/segments",
    ),
    EndpointCase(
        "GET", "/api/v1/knowledge-bases/{kb_id}/segments", "knowledge:list",
        make_kwargs=lambda ctx: {"params": {"page": 1, "page_size": 10}},
        check=_check_segments, name="GET /api/v1/knowledge-bases/{kb_id}/segments",
    ),
    EndpointCase(
        "PUT", "/api/v1/knowledge-bases/{kb_id}/segments/{seg_id}", "knowledge:update",
        make_kwargs=lambda ctx: {"json": {"content": ctx["new_segment_content"]}},
        check=_check_segment_update, name="PUT /api/v1/knowledge-bases/{kb_id}/segments/{seg_id}",
    ),
    EndpointCase(
        "DELETE", "/api/v1/knowledge-bases/{kb_id}/segments/{seg_id}", "knowledge:delete",
        check=check_deleted, name="DELETE /api/v1/knowledge-bases/{kb_id}/segments/{seg_id}",
    ),
    EndpointCase(
        "POST", "/api/v1/knowledge-bases/{kb_id}/retrieval-test", "knowledge:test",
        make_kwargs=lambda ctx: {"json": {"query": "测试", "strategy": "hybrid", "top_k": 5, "similarity_threshold": 0.7}},
        check=_check_retrieval_test, name="POST /api/v1/knowledge-bases/{kb_id}/retrieval-test",
    ),
]

CASE_IDS = [c.id for c in CASES]
FORBIDDEN_CASES = [c for c in CASES if c.permission is not None]
FORBIDDEN_IDS = [c.id for c in FORBIDDEN_CASES]


# ---------------------------------------------------------------------------
# 通用 401 / 403 / 成功覆盖（15 个接口逐接口）
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_knowledge_endpoint_requires_token(client, ctx, case):
    resp = await call_case(client, case, ctx)
    assert_unified_error(resp, 401, 401)


@pytest.mark.asyncio
@pytest.mark.parametrize("case", FORBIDDEN_CASES, ids=FORBIDDEN_IDS)
async def test_knowledge_endpoint_forbidden_without_permission(client, ctx, outsider, case):
    resp = await call_case(client, case, ctx, outsider["headers"])
    assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_knowledge_endpoint_admin_success(client, ctx, admin, case, minio_mock):
    resp = await call_case(client, case, ctx, admin["headers"])
    body = assert_success(resp)
    case.check(body, ctx, admin)


@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
async def test_knowledge_endpoint_single_permission_role_success(client, ctx, session_factory, case, minio_mock):
    actor = await actor_for_case(session_factory, case)
    resp = await call_case(client, case, ctx, actor["headers"])
    body = assert_success(resp)
    case.check(body, ctx, actor)


# ---------------------------------------------------------------------------
# KN-03 ~ KN-09：operator、自定义角色与上传双依赖
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_kn03_operator_allowed_operations_and_denied_deletes(client, ctx, operator, minio_mock):
    h = operator["headers"]

    created = await client.post("/api/v1/knowledge-bases", headers=h, json={"name": unique_name("op_kb")})
    assert created.status_code == 200 and created.json()["code"] == 200

    updated = await client.put(f"/api/v1/knowledge-bases/{ctx['kb_id']}", headers=h, json={"description": "运营更新"})
    assert updated.status_code == 200 and updated.json()["code"] == 200

    config = await client.put(f"/api/v1/knowledge-bases/{ctx['kb_id']}/config", headers=h, json={"top_k": 3})
    assert config.status_code == 200 and config.json()["code"] == 200

    upload = await client.post(f"/api/v1/knowledge-bases/{ctx['kb_id']}/documents", headers=h, files=UPLOAD_FILES)
    assert upload.status_code == 200 and upload.json()["code"] == 200

    retry = await client.post(f"/api/v1/knowledge-bases/{ctx['kb_id']}/documents/{ctx['failed_doc_id']}/retry", headers=h)
    assert retry.status_code == 200 and retry.json()["code"] == 200

    seg = await client.put(
        f"/api/v1/knowledge-bases/{ctx['kb_id']}/segments/{ctx['seg_id']}", headers=h,
        json={"content": "运营编辑分段"},
    )
    assert seg.status_code == 200 and seg.json()["code"] == 200

    retrieval = await client.post(
        f"/api/v1/knowledge-bases/{ctx['kb_id']}/retrieval-test", headers=h,
        json={"query": "测试"},
    )
    assert retrieval.status_code == 200 and retrieval.json()["code"] == 200

    denied = [
        await client.delete(f"/api/v1/knowledge-bases/{ctx['kb_id']}", headers=h),
        await client.delete(f"/api/v1/knowledge-bases/{ctx['kb_id']}/documents/{ctx['doc_id']}", headers=h),
        await client.delete(f"/api/v1/knowledge-bases/{ctx['kb_id']}/segments/{ctx['seg_id']}", headers=h),
    ]
    for resp in denied:
        assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
async def test_kn04_custom_role_only_knowledge_list(client, ctx, session_factory):
    actor = await create_actor(session_factory, ["knowledge:list"])
    h = actor["headers"]
    reads = [
        "/api/v1/knowledge-bases",
        f"/api/v1/knowledge-bases/{ctx['kb_id']}",
        f"/api/v1/knowledge-bases/{ctx['kb_id']}/documents",
        f"/api/v1/knowledge-bases/{ctx['kb_id']}/documents/{ctx['doc_id']}/segments",
        f"/api/v1/knowledge-bases/{ctx['kb_id']}/segments",
    ]
    for url in reads:
        resp = await client.get(url, headers=h)
        assert resp.status_code == 200 and resp.json()["code"] == 200, (url, resp.text)

    kb, doc, seg = ctx["kb_id"], ctx["doc_id"], ctx["seg_id"]
    denied = [
        await client.post("/api/v1/knowledge-bases", headers=h, json={"name": "x"}),
        await client.put(f"/api/v1/knowledge-bases/{kb}", headers=h, json={"name": "x"}),
        await client.put(f"/api/v1/knowledge-bases/{kb}/config", headers=h, json={"top_k": 2}),
        await client.delete(f"/api/v1/knowledge-bases/{kb}", headers=h),
        await client.post(f"/api/v1/knowledge-bases/{kb}/documents", headers=h, files=UPLOAD_FILES),
        await client.delete(f"/api/v1/knowledge-bases/{kb}/documents/{doc}", headers=h),
        await client.post(f"/api/v1/knowledge-bases/{kb}/documents/{ctx['failed_doc_id']}/retry", headers=h),
        await client.put(f"/api/v1/knowledge-bases/{kb}/segments/{seg}", headers=h, json={"content": "x"}),
        await client.delete(f"/api/v1/knowledge-bases/{kb}/segments/{seg}", headers=h),
        await client.post(f"/api/v1/knowledge-bases/{kb}/retrieval-test", headers=h, json={"query": "x"}),
    ]
    for resp in denied:
        assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
async def test_kn05_upload_denied_before_minio_and_db_side_effects(client, ctx, session_factory, outsider, minio_mock):
    resp = await client.post(
        f"/api/v1/knowledge-bases/{ctx['kb_id']}/documents",
        headers=outsider["headers"], files=UPLOAD_FILES,
    )
    assert_unified_error(resp, 403, 403, "无权限访问该资源")
    assert minio_mock["upload"] == [], "无知识库上传权限时不得调用 MinIO 上传"
    async with session_factory() as session:
        count = (
            await session.execute(
                select(func.count()).select_from(Document).where(Document.knowledge_base_id == ctx["kb_id"])
            )
        ).scalar_one()
        assert count == 2, "无权限上传不得创建文档记录"


@pytest.mark.asyncio
async def test_kn06_upload_records_uploader_and_minio_call(client, ctx, session_factory, minio_mock):
    actor = await create_actor(session_factory, ["knowledge:upload"])
    resp = await client.post(
        f"/api/v1/knowledge-bases/{ctx['kb_id']}/documents",
        headers=actor["headers"], files={"file": ("FAQ.md", b"hello minio", "text/markdown")},
    )
    data = assert_success(resp)["data"]
    assert data["uploaded_by"] == str(actor["id"])
    assert data["status"] == "pending"

    assert len(minio_mock["upload"]) == 1
    call = minio_mock["upload"][0]
    assert call["data"] == b"hello minio"
    assert call["content_type"] == "text/markdown"
    assert call["object_name"].startswith(f"kb/{ctx['kb_id']}/")

    async with session_factory() as session:
        doc = await session.get(Document, data["id"])
        assert doc is not None
        assert doc.uploaded_by == str(actor["id"])
        assert doc.minio_path == call["object_name"]
        kb = await session.get(KnowledgeBase, ctx["kb_id"])
        assert kb.document_count == 3


@pytest.mark.asyncio
async def test_kn07_documents_uploaded_at_aliases_created_at(client, ctx, admin, session_factory):
    resp = await client.get(
        f"/api/v1/knowledge-bases/{ctx['kb_id']}/documents",
        headers=admin["headers"], params={"page": 1, "page_size": 10},
    )
    items = assert_success(resp)["data"]["items"]
    async with session_factory() as session:
        db_docs = {
            d.id: d for d in (
                await session.execute(select(Document).where(Document.knowledge_base_id == ctx["kb_id"]))
            ).scalars().all()
        }
    assert items
    for item in items:
        db_doc = db_docs[item["id"]]
        assert item["uploaded_at"] is not None
        assert datetime.fromisoformat(item["uploaded_at"]) == db_doc.created_at


@pytest.mark.asyncio
async def test_kn09_knowledge_test_without_update(client, ctx, session_factory):
    actor = await create_actor(session_factory, ["knowledge:test"])
    h = actor["headers"]
    ok = await client.post(f"/api/v1/knowledge-bases/{ctx['kb_id']}/retrieval-test", headers=h, json={"query": "测试"})
    assert ok.status_code == 200 and ok.json()["code"] == 200

    denied = [
        await client.post(f"/api/v1/knowledge-bases/{ctx['kb_id']}/documents/{ctx['failed_doc_id']}/retry", headers=h),
        await client.put(f"/api/v1/knowledge-bases/{ctx['kb_id']}/config", headers=h, json={"top_k": 2}),
        await client.put(f"/api/v1/knowledge-bases/{ctx['kb_id']}/segments/{ctx['seg_id']}", headers=h, json={"content": "x"}),
    ]
    for resp in denied:
        assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
async def test_kn08_knowledge_update_without_upload(client, ctx, session_factory):
    actor = await create_actor(session_factory, ["knowledge:update"])
    h = actor["headers"]

    retry = await client.post(f"/api/v1/knowledge-bases/{ctx['kb_id']}/documents/{ctx['failed_doc_id']}/retry", headers=h)
    assert retry.status_code == 200 and retry.json()["code"] == 200
    config = await client.put(f"/api/v1/knowledge-bases/{ctx['kb_id']}/config", headers=h, json={"top_k": 4})
    assert config.status_code == 200 and config.json()["code"] == 200
    seg = await client.put(f"/api/v1/knowledge-bases/{ctx['kb_id']}/segments/{ctx['seg_id']}", headers=h,
                           json={"content": "更新分段"})
    assert seg.status_code == 200 and seg.json()["code"] == 200

    upload = await client.post(f"/api/v1/knowledge-bases/{ctx['kb_id']}/documents", headers=h, files=UPLOAD_FILES)
    assert_unified_error(upload, 403, 403, "无权限访问该资源")


# ---------------------------------------------------------------------------
# KN-10 ~ KN-14：删除、重试状态、业务错误与权限撤销
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_kn10_operator_delete_denied_data_unchanged(client, ctx, operator):
    h = operator["headers"]
    for url in [
        f"/api/v1/knowledge-bases/{ctx['kb_id']}",
        f"/api/v1/knowledge-bases/{ctx['kb_id']}/documents/{ctx['doc_id']}",
        f"/api/v1/knowledge-bases/{ctx['kb_id']}/segments/{ctx['seg_id']}",
    ]:
        resp = await client.delete(url, headers=h)
        assert_unified_error(resp, 403, 403, "无权限访问该资源")

    kb = await client.get(f"/api/v1/knowledge-bases/{ctx['kb_id']}", headers=h)
    assert assert_success(kb)["data"]["document_count"] == 2
    docs = await client.get(f"/api/v1/knowledge-bases/{ctx['kb_id']}/documents", headers=h)
    assert assert_success(docs)["data"]["total"] == 2
    segs = await client.get(f"/api/v1/knowledge-bases/{ctx['kb_id']}/segments", headers=h)
    assert assert_success(segs)["data"]["total"] == 2


@pytest.mark.asyncio
async def test_kn11_delete_document_calls_minio_and_updates_counts(client, ctx, admin, session_factory, minio_mock):
    async with session_factory() as session:
        doc = await session.get(Document, ctx["doc_id"])
        minio_path = doc.minio_path

    resp = await client.delete(
        f"/api/v1/knowledge-bases/{ctx['kb_id']}/documents/{ctx['doc_id']}", headers=admin["headers"],
    )
    assert resp.status_code == 200 and resp.json()["code"] == 200
    assert minio_mock["delete"] == [minio_path]

    async with session_factory() as session:
        assert await session.get(Document, ctx["doc_id"]) is None
        kb = await session.get(KnowledgeBase, ctx["kb_id"])
        assert kb.document_count == 1
        assert kb.segment_count == 0
        seg_count = (
            await session.execute(select(func.count()).select_from(Segment).where(Segment.document_id == ctx["doc_id"]))
        ).scalar_one()
        assert seg_count == 0, "删除文档应同时清理其分段（ORM cascade）"


@pytest.mark.asyncio
async def test_kn11_delete_knowledge_base_removes_kb(client, ctx, admin, session_factory, minio_mock):
    resp = await client.delete(f"/api/v1/knowledge-bases/{ctx['kb_id']}", headers=admin["headers"])
    assert resp.status_code == 200 and resp.json()["code"] == 200

    async with session_factory() as session:
        assert await session.get(KnowledgeBase, ctx["kb_id"]) is None
        remaining_docs = (
            await session.execute(
                select(func.count()).select_from(Document).where(Document.knowledge_base_id == ctx["kb_id"])
            )
        ).scalar_one()
        remaining_segs = (
            await session.execute(
                select(func.count()).select_from(Segment).where(Segment.knowledge_base_id == ctx["kb_id"])
            )
        ).scalar_one()
    # 记录当前 SQLite 配置（未启用 PRAGMA foreign_keys）下的级联现状：
    # ORM 关系配置了 cascade="all, delete-orphan"，删除知识库同步删除子记录。
    assert remaining_docs == 0
    assert remaining_segs == 0


@pytest.mark.asyncio
async def test_kn12_list_only_role_cannot_run_retrieval_test(client, ctx, session_factory):
    actor = await create_actor(session_factory, ["knowledge:list"])
    resp = await client.post(
        f"/api/v1/knowledge-bases/{ctx['kb_id']}/retrieval-test",
        headers=actor["headers"], json={"query": "测试"},
    )
    assert_unified_error(resp, 403, 403, "无权限访问该资源")


@pytest.mark.asyncio
async def test_kn13_retry_non_failed_document_returns_43011(client, ctx, admin, session_factory):
    resp = await client.post(
        f"/api/v1/knowledge-bases/{ctx['kb_id']}/documents/{ctx['doc_id']}/retry",
        headers=admin["headers"],
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] == 43011
    assert body["message"] == "只有失败的文档才能重试"

    async with session_factory() as session:
        doc = await session.get(Document, ctx["doc_id"])
        assert doc.status == "completed"


@pytest.mark.asyncio
async def test_kn13_upload_unsupported_mime_type_rejected(client, ctx, admin, minio_mock):
    resp = await client.post(
        f"/api/v1/knowledge-bases/{ctx['kb_id']}/documents",
        headers=admin["headers"],
        files={"file": ("evil.exe", b"MZ...", "application/x-msdownload")},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["code"] == 43002
    assert body["message"].startswith("不支持的文件类型")
    assert minio_mock["upload"] == []


@pytest.mark.asyncio
async def test_kn14_revoked_update_permission_takes_effect_immediately(client, ctx, admin, session_factory):
    actor = await create_actor(session_factory, ["knowledge:update"])
    h = actor["headers"]

    first = await client.put(
        f"/api/v1/knowledge-bases/{ctx['kb_id']}/segments/{ctx['seg_id']}",
        headers=h, json={"content": "首次编辑"},
    )
    assert first.status_code == 200 and first.json()["code"] == 200

    strip = await client.put(
        f"/api/v1/roles/{actor['role_id']}/permissions", headers=admin["headers"],
        json={"permission_ids": []},
    )
    assert strip.status_code == 200 and strip.json()["code"] == 200

    second = await client.put(
        f"/api/v1/knowledge-bases/{ctx['kb_id']}/segments/{ctx['seg_id']}",
        headers=h, json={"content": "再次编辑"},
    )
    assert_unified_error(second, 403, 403, "无权限访问该资源")


# ---------------------------------------------------------------------------
# 遗留回归：retrieval-test 真实检索行为（此前实现为 TODO 返回 None）
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_kn_retrieval_test_ranks_filters_and_truncates(client, ctx, admin):
    url = f"/api/v1/knowledge-bases/{ctx['kb_id']}/retrieval-test"
    h = admin["headers"]

    # 1) 子串命中：两个种子分段分数一致且按分数降序，结果字段完整
    full = await client.post(url, headers=h, json={"query": "测试", "top_k": 5, "similarity_threshold": 0.7})
    items = assert_success(full)["data"]
    assert len(items) == 2
    assert all(item["score"] >= 0.7 for item in items)
    assert [item["score"] for item in items] == sorted((i["score"] for i in items), reverse=True)

    # 2) top_k 截断
    top1 = await client.post(url, headers=h, json={"query": "测试", "top_k": 1})
    assert len(assert_success(top1)["data"]) == 1

    # 3) 阈值过滤：子串命中得分为 0.95，阈值 0.99 时不应返回
    strict = await client.post(url, headers=h, json={"query": "测试", "similarity_threshold": 0.99})
    assert assert_success(strict)["data"] == []

    # 4) 无关查询与空查询返回空列表
    unrelated = await client.post(url, headers=h, json={"query": "zzz_no_match_zzz"})
    assert assert_success(unrelated)["data"] == []
    empty = await client.post(url, headers=h, json={"query": "   "})
    assert assert_success(empty)["data"] == []

    # 5) 知识库不存在 → 业务码 43001
    missing = await client.post(
        "/api/v1/knowledge-bases/999999/retrieval-test", headers=h, json={"query": "测试"},
    )
    assert missing.status_code == 200
    body = missing.json()
    assert body["code"] == 43001
    assert body["message"] == "知识库不存在"


@pytest.mark.asyncio
async def test_kn15_retrieval_checks_kb_existence_before_empty_query(client, ctx, admin):
    """顺序边界：知识库存在性校验先于空查询短路。"""
    h = admin["headers"]
    existing_url = f"/api/v1/knowledge-bases/{ctx['kb_id']}/retrieval-test"
    missing_url = "/api/v1/knowledge-bases/999999/retrieval-test"

    # 知识库存在 + 空查询 → 成功返回空列表
    for empty_query in ("", "   "):
        ok = await client.post(existing_url, headers=h, json={"query": empty_query})
        body = assert_success(ok)
        assert body["data"] == [], f"query={empty_query!r} 应返回空列表"

    # 知识库不存在 + 空查询 → 必须先报 43001，而不是返回 []
    for empty_query in ("", "   "):
        missing = await client.post(missing_url, headers=h, json={"query": empty_query})
        assert missing.status_code == 200, missing.text
        body = missing.json()
        assert body["code"] == 43001, f"query={empty_query!r} 应先校验知识库存在，实际 {body}"
        assert body["message"] == "知识库不存在"
