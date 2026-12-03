import json

import httpx
import pytest

from app.integrations.llm.anthropic import anthropic_stream_pieces
from app.integrations.llm.base import StreamChunk
from app.integrations.llm.factory import build_llm_adapter
from app.integrations.llm.gemini import gemini_stream_pieces
from app.integrations.llm.ollama import ollama_stream_pieces


def test_anthropic_stream_pieces_split_thinking_and_text():
    thinking = 'data: ' + json.dumps(
        {"type": "content_block_delta", "delta": {"type": "thinking_delta", "thinking": "先想"}}
    )
    text = 'data: ' + json.dumps(
        {"type": "content_block_delta", "delta": {"type": "text_delta", "text": "你好"}}
    )
    assert anthropic_stream_pieces(thinking) == [("thinking", "先想")]
    assert anthropic_stream_pieces(text) == [("content", "你好")]
    assert anthropic_stream_pieces("event: content_block_delta") == []
    assert anthropic_stream_pieces('data: {"type":"message_stop"}') == []


def test_anthropic_stream_pieces_raise_on_error_event():
    line = 'data: ' + json.dumps({"type": "error", "error": {"message": "余额不足"}})
    with pytest.raises(ValueError, match="余额不足"):
        anthropic_stream_pieces(line)


def test_gemini_and_ollama_stream_pieces():
    gemini = 'data: ' + json.dumps(
        {
            "candidates": [
                {
                    "content": {
                        "parts": [
                            {"text": "思考", "thought": True},
                            {"text": "一段"},
                        ]
                    }
                }
            ]
        }
    )
    assert gemini_stream_pieces(gemini) == [("thinking", "思考"), ("content", "一段")]
    assert ollama_stream_pieces(json.dumps({"message": {"thinking": "想", "content": "下一段"}})) == [
        ("thinking", "想"),
        ("content", "下一段"),
    ]
    assert ollama_stream_pieces(json.dumps({"done": True})) == []


class _FakeResponse:
    def __init__(self, lines: list[str], status_code: int = 200):
        self.status_code = status_code
        self._lines = lines

    async def aiter_lines(self):
        for line in self._lines:
            yield line

    async def aread(self):
        return b"bad"


class _FakeStream:
    def __init__(self, lines: list[str]):
        self._lines = lines

    async def __aenter__(self):
        return _FakeResponse(self._lines)

    async def __aexit__(self, *args):
        return False


@pytest.mark.asyncio
async def test_anthropic_stream_complete_yields_each_text_delta(monkeypatch):
    lines = [
        'data: {"type":"message_start"}',
        'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"甲"}}',
        'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"乙"}}',
        'data: {"type":"message_stop"}',
    ]
    monkeypatch.setattr(httpx.AsyncClient, "stream", lambda self, *args, **kwargs: _FakeStream(lines))
    adapter = build_llm_adapter(
        protocol="anthropic",
        base_url="https://api.example.com",
        api_key="secret",
        model="claude-test",
        custom_headers={},
        timeout_seconds=30,
    )
    chunks = [
        item
        async for item in adapter.stream_complete("system", "user", json_mode=False, reasoning=False)
    ]
    assert [item.text for item in chunks if isinstance(item, StreamChunk) and item.kind == "content"] == [
        "甲",
        "乙",
    ]
