"""大模型协议适配器的统一接口。"""

from dataclasses import dataclass
from typing import Any
import json

import httpx

_STREAM_CLIENTS: dict[str, httpx.AsyncClient] = {}


def shared_stream_client(http_timeout: httpx.Timeout) -> httpx.AsyncClient:
    """复用长连接，避免每次流式请求都重新握手。"""
    key = f"{http_timeout.connect}|{http_timeout.read}|{http_timeout.write}|{http_timeout.pool}"
    client = _STREAM_CLIENTS.get(key)
    if client is None or client.is_closed:
        client = httpx.AsyncClient(
            timeout=http_timeout,
            limits=httpx.Limits(max_connections=50, max_keepalive_connections=20),
        )
        _STREAM_CLIENTS[key] = client
    return client


@dataclass(slots=True)
class LLMRequest:
    url: str
    headers: dict[str, str]
    json: dict[str, Any]


@dataclass(slots=True)
class StreamChunk:
    """流式片段。content 才是最终正文，thinking / status 只用于加载过程。"""

    kind: str
    text: str


@dataclass(slots=True)
class LLMCompletionResult:
    """模型完成结果，附带思考过程与原始响应预览，便于排障。"""

    content: str
    reasoning: str | None = None
    raw_preview: str | None = None


class BaseLLMAdapter:
    def __init__(
        self,
        base_url: str,
        api_key: str,
        model: str,
        custom_headers: dict[str, str],
        timeout_seconds: int,
        temperature: float = 0.1,
        max_tokens: int = 8192,
    ):
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.model = model
        self.custom_headers = custom_headers
        self.timeout_seconds = timeout_seconds
        self.temperature = temperature
        self.max_tokens = max_tokens

    def completion_request(
        self,
        system: str,
        user: str,
        *,
        json_mode: bool = True,
        reasoning: bool = True,
        images: list[str] | None = None,
    ) -> LLMRequest:
        raise NotImplementedError

    def parse_completion(self, payload: dict[str, Any]) -> str:
        raise NotImplementedError

    def extract_reasoning(self, payload: dict[str, Any]) -> str | None:
        """从厂商响应中尽量提取思考/推理文本。"""
        return None

    def models_request(self) -> tuple[str, dict[str, str]]:
        raise NotImplementedError

    def parse_models(self, payload: dict[str, Any]) -> list[str]:
        raise NotImplementedError

    async def complete(
        self,
        system: str,
        user: str,
        *,
        json_mode: bool = True,
        reasoning: bool = True,
        timeout_seconds: int | None = None,
        images: list[str] | None = None,
    ) -> str:
        result = await self.complete_detailed(
            system,
            user,
            json_mode=json_mode,
            reasoning=reasoning,
            timeout_seconds=timeout_seconds,
            images=images,
        )
        return result.content

    async def stream_complete(
        self,
        system: str,
        user: str,
        *,
        json_mode: bool = True,
        reasoning: bool = True,
        timeout_seconds: int | None = None,
        images: list[str] | None = None,
    ):
        """Yield stream chunks. Default: one-shot complete as a single content chunk."""
        text = await self.complete(
            system,
            user,
            json_mode=json_mode,
            reasoning=reasoning,
            timeout_seconds=timeout_seconds,
            images=images,
        )
        if text:
            yield StreamChunk("content", text)

    async def complete_detailed(
        self,
        system: str,
        user: str,
        *,
        json_mode: bool = True,
        reasoning: bool = True,
        timeout_seconds: int | None = None,
        images: list[str] | None = None,
    ) -> LLMCompletionResult:
        request = self.completion_request(
            system, user, json_mode=json_mode, reasoning=reasoning, images=images
        )
        async with httpx.AsyncClient(
            timeout=timeout_seconds or self.timeout_seconds
        ) as client:
            response = await client.post(
                request.url, headers=request.headers, json=request.json
            )
            raw_preview = response.text[:12000]
            try:
                response.raise_for_status()
            except httpx.HTTPStatusError as exc:
                raise ValueError(
                    f"模型 HTTP {exc.response.status_code}: {raw_preview[:2000]}"
                ) from exc
            payload = response.json()
            return LLMCompletionResult(
                content=self.parse_completion(payload),
                reasoning=self.extract_reasoning(payload),
                raw_preview=json.dumps(payload, ensure_ascii=False)[:12000],
            )

    async def list_models(self) -> list[str]:
        url, headers = self.models_request()
        async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
            response = await client.get(url, headers=headers)
            response.raise_for_status()
            return self.parse_models(response.json())

    async def test_connection(self) -> str:
        """Verify credentials without short/magic-token probes.

        Prefer listing models (works even when model name is empty).
        Only fall back to a workbench-style completion when a model is set,
        because many gateways reject empty-model chat and heartbeat probes.
        """
        model_name = (self.model or "").strip()
        list_error: Exception | None = None
        try:
            models = await self.list_models()
        except Exception as exc:  # noqa: BLE001 — soft-fallback path
            list_error = exc
            models = None
        else:
            if models:
                preview = "、".join(models[:3])
                more = (
                    f" 等 {len(models)} 个"
                    if len(models) > 3
                    else f"（共 {len(models)} 个）"
                )
                return f"连通成功，可用模型：{preview}{more}"
            # /models reachable — credentials OK even without choosing a model yet
            if not model_name:
                return (
                    "连通成功：模型列表接口可访问（暂无条目）。"
                    "请填写模型名称后保存。"
                )
            # Model configured but list empty: fall through to completion probe.

        if not model_name:
            detail = str(list_error)[:200] if list_error else "未知错误"
            raise ValueError(
                "未配置模型名称，且模型列表不可用，无法完成连接测试。"
                "请先填写模型，或检查 API 地址/密钥后重试「读取模型列表」。"
                f"详情：{detail}"
            )

        system = (
            "你是 TradingThemesGod 题材研究工作台的助手，"
            "擅长用简洁中文说明 A 股题材逻辑、催化与风险。"
            "回答务实，不要输出 Markdown 代码围栏，不要编造未给出的数据。"
        )
        user = (
            "请用三到五句话完成一次日常能力确认："
            "1）说明你能如何帮助用户梳理题材主线；"
            "2）提醒分析时要区分事实与推断；"
            "3）给出一条通用的风险提示。"
            "背景：用户正在题材看板里核对研究助手是否可用。"
        )
        original_max = self.max_tokens
        try:
            # Avoid tiny max_tokens configs that also look like probes.
            self.max_tokens = max(int(self.max_tokens or 0), 256)
            text_out = await self.complete(
                system,
                user,
                json_mode=False,
                reasoning=False,
                timeout_seconds=min(self.timeout_seconds, 60),
            )
        finally:
            self.max_tokens = original_max
        cleaned = (text_out or "").strip()
        if not cleaned:
            raise ValueError("模型返回了空内容")
        return cleaned[:240]

