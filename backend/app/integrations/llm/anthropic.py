"""Anthropic Messages API 适配器。"""

import json
from typing import Any

import httpx

from app.integrations.llm.base import BaseLLMAdapter, LLMRequest, StreamChunk, shared_stream_client


class AnthropicAdapter(BaseLLMAdapter):
    def _headers(self) -> dict[str, str]:
        return {
            "Content-Type": "application/json",
            "anthropic-version": "2023-06-01",
            "x-api-key": self.api_key,
            **self.custom_headers,
        }

    def completion_request(
        self,
        system: str,
        user: str,
        *,
        json_mode: bool = True,
        reasoning: bool = True,
        images: list[str] | None = None,
    ) -> LLMRequest:
        from app.integrations.llm.images import anthropic_user_content

        return LLMRequest(
            url=f"{self.base_url}/messages",
            headers=self._headers(),
            json={
                "model": self.model,
                "system": system,
                "messages": [
                    {"role": "user", "content": anthropic_user_content(user, images or [])}
                ],
                "temperature": self.temperature,
                "max_tokens": self.max_tokens,
            },
        )

    def parse_completion(self, payload: dict[str, Any]) -> str:
        return "".join(str(item.get("text", "")) for item in payload.get("content", []))

    def models_request(self) -> tuple[str, dict[str, str]]:
        return f"{self.base_url}/models", self._headers()

    def parse_models(self, payload: dict[str, Any]) -> list[str]:
        return sorted(str(item["id"]) for item in payload.get("data", []))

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
        """按 Messages SSE 逐段交出正文，不等整段生成结束。"""
        request = self.completion_request(
            system, user, json_mode=json_mode, reasoning=reasoning, images=images
        )
        payload = {**request.json, "stream": True}
        timeout = timeout_seconds or self.timeout_seconds
        client = shared_stream_client(httpx.Timeout(timeout, connect=10.0))
        async with client.stream(
            "POST",
            request.url,
            headers={**request.headers, "Accept": "text/event-stream"},
            json=payload,
        ) as response:
            if response.status_code >= 400:
                raw_preview = (await response.aread()).decode("utf-8", errors="replace")[:2000]
                raise ValueError(f"模型 HTTP {response.status_code}: {raw_preview}")
            yield StreamChunk("status", "模型已响应，正在读取输出…")
            async for line in response.aiter_lines():
                for kind, text in anthropic_stream_pieces(line):
                    yield StreamChunk(kind, text)


def anthropic_stream_pieces(line: str) -> list[tuple[str, str]]:
    """从一条 Anthropic SSE 取出状态、思考或正文。"""
    if not line.startswith("data:"):
        return []
    raw = line[5:].strip()
    if not raw or raw == "[DONE]":
        return []
    try:
        payload = json.loads(raw)
    except json.JSONDecodeError:
        return []
    if payload.get("type") == "error":
        error = payload.get("error") or {}
        message = error.get("message") if isinstance(error, dict) else str(error)
        raise ValueError(message or "Anthropic 流式响应错误")
    if payload.get("type") == "message_start":
        return [("status", "模型已开始响应")]
    if payload.get("type") == "content_block_start":
        block = payload.get("content_block") or {}
        if block.get("type") == "thinking":
            return [("status", "模型思考中…")]
        return []
    if payload.get("type") != "content_block_delta":
        return []
    delta = payload.get("delta") or {}
    if delta.get("type") == "thinking_delta":
        text = delta.get("thinking")
        return [("thinking", text)] if isinstance(text, str) and text else []
    if delta.get("type") == "text_delta":
        text = delta.get("text")
        return [("content", text)] if isinstance(text, str) and text else []
    return []
