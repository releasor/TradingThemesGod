"""Ollama 原生协议适配器。"""

import json
from typing import Any

import httpx

from app.integrations.llm.base import BaseLLMAdapter, LLMRequest, StreamChunk, shared_stream_client


class OllamaAdapter(BaseLLMAdapter):
    def completion_request(
        self,
        system: str,
        user: str,
        *,
        json_mode: bool = True,
        reasoning: bool = True,
        images: list[str] | None = None,
    ) -> LLMRequest:
        from app.integrations.llm.images import ollama_images

        user_message: dict[str, object] = {"role": "user", "content": user}
        if images:
            user_message["images"] = ollama_images(images)
        payload = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": system},
                user_message,
            ],
            "stream": False,
            "options": {"temperature": self.temperature},
        }
        if json_mode:
            payload["format"] = "json"
        return LLMRequest(
            url=f"{self.base_url}/api/chat",
            headers={"Content-Type": "application/json", **self.custom_headers},
            json=payload,
        )

    def parse_completion(self, payload: dict[str, Any]) -> str:
        return str(payload["message"]["content"])

    def models_request(self) -> tuple[str, dict[str, str]]:
        return f"{self.base_url}/api/tags", self.custom_headers

    def parse_models(self, payload: dict[str, Any]) -> list[str]:
        return sorted(str(item["name"]) for item in payload.get("models", []))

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
        request = self.completion_request(
            system, user, json_mode=json_mode, reasoning=reasoning, images=images
        )
        payload = {**request.json, "stream": True}
        timeout = timeout_seconds or self.timeout_seconds
        client = shared_stream_client(httpx.Timeout(timeout, connect=10.0))
        async with client.stream(
            "POST",
            request.url,
            headers=request.headers,
            json=payload,
        ) as response:
            if response.status_code >= 400:
                raw_preview = (await response.aread()).decode("utf-8", errors="replace")[:2000]
                raise ValueError(f"模型 HTTP {response.status_code}: {raw_preview}")
            async for line in response.aiter_lines():
                for kind, text in ollama_stream_pieces(line):
                    yield StreamChunk(kind, text)


def ollama_stream_pieces(line: str) -> list[tuple[str, str]]:
    raw = line.strip()
    if not raw:
        return []
    try:
        payload = json.loads(raw)
    except json.JSONDecodeError:
        return []
    message = payload.get("message") or {}
    pieces: list[tuple[str, str]] = []
    thinking = message.get("thinking")
    if isinstance(thinking, str) and thinking:
        pieces.append(("thinking", thinking))
    content = message.get("content")
    if isinstance(content, str) and content:
        pieces.append(("content", content))
    return pieces
