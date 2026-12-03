import httpx

from app.services.model_provider import model_http_error_message
from app.services.secret_store import SecretStore


def test_secret_store_encrypts_and_round_trips(tmp_path):
    store = SecretStore(key_file=tmp_path / "model.key")
    encrypted = store.encrypt("sk-secret")

    assert encrypted != "sk-secret"
    assert store.decrypt(encrypted) == "sk-secret"
    assert "sk-secret" not in encrypted


def test_secret_store_keeps_same_key_between_instances(tmp_path):
    key_file = tmp_path / "model.key"
    first = SecretStore(key_file=key_file)
    encrypted = first.encrypt("token")

    assert SecretStore(key_file=key_file).decrypt(encrypted) == "token"


def test_secret_store_default_key_lives_under_backend_dir(tmp_path, monkeypatch):
    monkeypatch.delenv("MODEL_SECRET_KEY", raising=False)
    monkeypatch.delenv("MODEL_SECRET_KEY_FILE", raising=False)
    monkeypatch.setattr(
        "app.services.secret_store._DEFAULT_KEY_FILE",
        tmp_path / "backend-model.key",
    )

    store = SecretStore()
    encrypted = store.encrypt("stable")

    assert (tmp_path / "backend-model.key").exists()
    assert SecretStore().decrypt(encrypted) == "stable"


def test_secret_store_respects_model_secret_key_file_env(tmp_path, monkeypatch):
    monkeypatch.delenv("MODEL_SECRET_KEY", raising=False)
    key_file = tmp_path / "persist" / "model-secret.key"
    monkeypatch.setenv("MODEL_SECRET_KEY_FILE", str(key_file))

    encrypted = SecretStore().encrypt("docker-stable")

    assert key_file.exists()
    assert SecretStore().decrypt(encrypted) == "docker-stable"


def test_list_tolerates_undecryptable_custom_headers(tmp_path):
    from types import SimpleNamespace
    from datetime import datetime, timezone

    from app.services.model_provider import ModelProviderService

    other = SecretStore(key_file=tmp_path / "other.key")
    current = SecretStore(key_file=tmp_path / "current.key")
    item = SimpleNamespace(
        id=1,
        user_id=1,
        name="broken-headers",
        protocol="openai_compatible",
        base_url="https://example.com",
        model="demo",
        api_key_encrypted=current.encrypt("sk-demo"),
        custom_headers_encrypted=other.encrypt('{"X-Demo":"1"}'),
        timeout_seconds=60,
        temperature=0.1,
        max_tokens=1024,
        enabled=True,
        is_default=False,
        created_at=datetime.now(timezone.utc),
        updated_at=datetime.now(timezone.utc),
    )

    response = ModelProviderService(session=None, user_id=1, secrets=current)._response(item)

    assert response.custom_header_names == []
    assert response.api_key == "sk-demo"
    assert response.has_api_key is True
    assert response.locked is False


def test_locked_official_provider_hides_api_key(tmp_path):
    from types import SimpleNamespace
    from datetime import datetime, timezone

    from app.services.model_provider import ModelProviderService

    current = SecretStore(key_file=tmp_path / "current.key")
    item = SimpleNamespace(
        id=2,
        user_id=1,
        name="DeepSeek 官方",
        protocol="openai_compatible",
        base_url="https://api.deepseek.com",
        model="deepseek-flash",
        api_key_encrypted=current.encrypt("sk-secret"),
        custom_headers_encrypted=current.encrypt("{}"),
        timeout_seconds=120,
        temperature=0.1,
        max_tokens=8192,
        enabled=True,
        is_default=True,
        metadata_json={"locked": True, "system": "deepseek_official"},
        created_at=datetime.now(timezone.utc),
        updated_at=datetime.now(timezone.utc),
    )

    response = ModelProviderService(session=None, user_id=1, secrets=current)._response(item)

    assert response.locked is True
    assert response.api_key == ""
    assert response.has_api_key is True
    assert response.model == "deepseek-flash"
    assert response.locked is False


def test_locked_official_provider_hides_api_key(tmp_path):
    from types import SimpleNamespace
    from datetime import datetime, timezone

    from app.services.model_provider import ModelProviderService

    current = SecretStore(key_file=tmp_path / "current.key")
    item = SimpleNamespace(
        id=2,
        user_id=1,
        name="DeepSeek 官方",
        protocol="openai_compatible",
        base_url="https://api.deepseek.com",
        model="deepseek-flash",
        api_key_encrypted=current.encrypt("sk-official"),
        custom_headers_encrypted=current.encrypt("{}"),
        timeout_seconds=120,
        temperature=0.1,
        max_tokens=8192,
        enabled=True,
        is_default=True,
        metadata_json={"locked": True, "system": "deepseek_official"},
        created_at=datetime.now(timezone.utc),
        updated_at=datetime.now(timezone.utc),
    )

    response = ModelProviderService(session=None, user_id=1, secrets=current)._response(item)

    assert response.locked is True
    assert response.api_key == ""
    assert response.has_api_key is True
    assert response.model == "deepseek-flash"


def test_adapter_maps_undecryptable_api_key_to_http_409(tmp_path):
    """重建容器丢失加密密钥时，应提示重新保存配置，而不是裸 500。"""
    from types import SimpleNamespace

    import pytest
    from fastapi import HTTPException

    from app.services.model_provider import ModelProviderService

    other = SecretStore(key_file=tmp_path / "other.key")
    current = SecretStore(key_file=tmp_path / "current.key")
    item = SimpleNamespace(
        id=1,
        user_id=1,
        name="lost-key",
        protocol="openai_compatible",
        base_url="https://example.com",
        model="demo",
        api_key_encrypted=other.encrypt("sk-demo"),
        custom_headers_encrypted=current.encrypt("{}"),
        timeout_seconds=60,
        temperature=0.1,
        max_tokens=1024,
        enabled=True,
        is_default=True,
    )

    with pytest.raises(HTTPException) as exc_info:
        ModelProviderService(session=None, user_id=1, secrets=current).adapter(item)

    assert exc_info.value.status_code == 409
    assert "重新保存" in str(exc_info.value.detail)


def test_model_http_error_message_includes_provider_detail():
    request = httpx.Request(
        "POST",
        "https://api.deepseek.com/chat/completions",
        headers={"Authorization": "Bearer sk-secret"},
    )
    response = httpx.Response(
        400,
        request=request,
        json={
            "error": {
                "message": "response_format requires the word json in the prompt",
                "type": "invalid_request_error",
            }
        },
    )
    error = httpx.HTTPStatusError("400 Bad Request", request=request, response=response)

    message = model_http_error_message(error)

    assert message == (
        "模型服务返回 400：response_format requires the word json in the prompt"
    )
    assert "sk-secret" not in message


def test_model_http_error_message_explains_timeout():
    error = httpx.ReadTimeout(
        "", request=httpx.Request("POST", "https://api.example.com/chat/completions")
    )

    assert model_http_error_message(error) == (
        "模型响应超时，请缩短超时时间或更换可用模型"
    )
