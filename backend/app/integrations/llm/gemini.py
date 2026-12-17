"""Google Gemini API 适配器。"""

import json
from typing import Any

import httpx

from app.integrations.llm.base import BaseLLMAdapter, LLMRequest, StreamChunk, shared_stream_client


class GeminiAdapter(BaseLLMAdapter):
    def completion_request(
        self,
        system: str,
        user: str,
        *,
        json_mode: bool = True,
        reasoning: bool = True,
        images: list[str] | None = None,
    ) -> LLMRequest:
        from app.integrations.llm.images import gemini_user_parts

        generation_config = {
            "temperature": self.temperature,
            "maxOutputTokens": self.max_tokens,
        }
        if json_mode:
            generation_config["responseMimeType"] = "application/json"
        return LLMRequest(
            url=(
                f"{self.base_url}/models/{self.model}:generateContent"
                f"?key={self.api_key}"
            ),
            headers={"Content-Type": "application/json", **self.custom_headers},
            json={
                "system_instruction": {"parts": [{"text": system}]},
                "contents": [
                    {"role": "user", "parts": gemini_user_parts(user, images or [])}
                ],
                "generationConfig": generation_config,
            },
        )

    def parse_completion(self, payload: dict[str, Any]) -> str:
        parts = payload["candidates"][0]["content"]["parts"]
        return "".join(str(item.get("text", "")) for item in parts)

    def models_request(self) -> tuple[str, dict[str, str]]:
        return f"{self.base_url}/models?key={self.api_key}", self.custom_headers

    def parse_models(self, payload: dict[str, Any]) -> list[str]:
        return sorted(
            str(item["name"]).removeprefix("models/")
            for item in payload.get("models", [])
        )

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
        """按 streamGenerateContent 的 SSE 逐段交出正文。"""
        request = self.completion_request(
            system, user, json_mode=json_mode, reasoning=reasoning, images=images
        )
        url = request.url.replace(":generateContent", ":streamGenerateContent")
        url += "&alt=sse" if "?" in url else "?alt=sse"
        timeout = timeout_seconds or self.timeout_seconds
        client = shared_stream_client(httpx.Timeout(timeout, connect=10.0))
        async with client.stream(
            "POST",
            url,
            headers={**request.headers, "Accept": "text/event-stream"},
            json=request.json,
        ) as response:
            if response.status_code >= 400:
                raw_preview = (await response.aread()).decode("utf-8", errors="replace")[:2000]
                raise ValueError(f"模型 HTTP {response.status_code}: {raw_preview}")
            yield StreamChunk("status", "模型已响应，正在读取输出…")
            async for line in response.aiter_lines():
                for kind, text in gemini_stream_pieces(line):
                    yield StreamChunk(kind, text)


def gemini_stream_pieces(line: str) -> list[tuple[str, str]]:
    """从一条 Gemini SSE 取出思考或正文。带 thought 标记的片段是思考。"""
    raw = line[5:].strip() if line.startswith("data:") else line.strip()
    if not raw or raw == "[DONE]" or raw.startswith(":"):
        return []
    try:
        payload = json.loads(raw)
    except json.JSONDecodeError:
        return []
    if isinstance(payload.get("error"), dict):
        raise ValueError(str(payload["error"].get("message") or "Gemini 流式响应错误"))
    candidates = payload.get("candidates") or []
    if not candidates:
        return []
    parts = (candidates[0].get("content") or {}).get("parts") or []
    pieces: list[tuple[str, str]] = []
    for item in parts:
        text = item.get("text")
        if not isinstance(text, str) or not text:
            continue
        pieces.append(("thinking" if item.get("thought") else "content", text))
    return pieces
