"""MinIO 上传示例的隔离单元测试。

原用例直连本机 ``localhost:9000`` 的 MinIO，并依赖固定路径
``C:\\Users\\53409\\Desktop\\aaa.png``；在没有该外部服务/文件的环境中会连接失败
或长时间重试，导致全量测试挂起。这里保留“桶不存在则创建，再上传对象”的原始意图，
改为注入内存 Fake 客户端，不发起任何网络请求。
"""
from __future__ import annotations


class FakeMinioClient:
    """记录调用序列的最小 MinIO 客户端替身。"""

    def __init__(self, bucket_exists: bool = False) -> None:
        self._bucket_exists = bucket_exists
        self.created_buckets: list[str] = []
        self.put_calls: list[tuple[str, str, str]] = []

    def bucket_exists(self, bucket_name: str) -> bool:
        return self._bucket_exists

    def make_bucket(self, bucket_name: str) -> None:
        self.created_buckets.append(bucket_name)
        self._bucket_exists = True

    def fput_object(self, bucket_name: str, destination_file: str, source_file: str) -> str:
        self.put_calls.append((bucket_name, destination_file, source_file))
        return "fake-etag"


def upload(client, bucket_name: str, source_file: str, destination_file: str) -> None:
    """桶不存在则创建，然后把本地文件上传为指定对象名。"""
    if not client.bucket_exists(bucket_name):
        client.make_bucket(bucket_name)
    client.fput_object(bucket_name, destination_file, source_file)


def test_upload_creates_bucket_then_puts_object(tmp_path):
    source = tmp_path / "aaa.png"
    source.write_bytes(b"fake-png-bytes")
    client = FakeMinioClient(bucket_exists=False)

    upload(client, "python-test-bucket", str(source), "aaa-test.png")

    assert client.created_buckets == ["python-test-bucket"]
    assert client.put_calls == [("python-test-bucket", "aaa-test.png", str(source))]


def test_upload_skips_bucket_creation_when_bucket_exists(tmp_path):
    source = tmp_path / "aaa.png"
    source.write_bytes(b"fake-png-bytes")
    client = FakeMinioClient(bucket_exists=True)

    upload(client, "python-test-bucket", str(source), "aaa-test.png")

    assert client.created_buckets == []
    assert client.put_calls == [("python-test-bucket", "aaa-test.png", str(source))]
