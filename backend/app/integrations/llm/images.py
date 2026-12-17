"""把参考图 data URL 拆成各家视觉接口能用的片段。"""

from __future__ import annotations

import base64
import re
from dataclasses import dataclass

_DATA_URL = re.compile(
    r"^data:(image/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$",
    re.IGNORECASE,
)
_MAX_CHARS = 1_600_000


@dataclass(frozen=True)
class ReferenceImage:
    media_type: str
    data: str


def parse_reference_image(value: str) -> ReferenceImage:
    match = _DATA_URL.match(value.strip())
    if match is None:
        raise ValueError("参考图需要是 JPEG、PNG 或 WebP")
    media = match.group(1).lower()
    raw = re.sub(r"\s+", "", match.group(2))
    if len(raw) > _MAX_CHARS:
        raise ValueError("单张参考图过大，请换一张较小的图")
    try:
        decoded = base64.b64decode(raw, validate=True)
    except Exception as exc:
        raise ValueError("参考图内容无法读取") from exc
    if not _matches_media(decoded, media):
        raise ValueError("参考图内容无法读取")
    return ReferenceImage(media_type=media, data=raw)


def normalize_reference_images(values: list[str]) -> list[str]:
    images = [parse_reference_image(item) for item in values]
    return [f"data:{item.media_type};base64,{item.data}" for item in images]


def _matches_media(decoded: bytes, media: str) -> bool:
    if len(decoded) < 12:
        return False
    if media == "image/jpeg":
        return decoded.startswith(b"\xff\xd8\xff")
    if media == "image/png":
        return decoded.startswith(b"\x89PNG\r\n\x1a\n")
    return decoded.startswith(b"RIFF") and decoded[8:12] == b"WEBP"


def openai_user_content(user: str, images: list[str]) -> str | list[dict[str, object]]:
    if not images:
        return user
    parts: list[dict[str, object]] = [{"type": "text", "text": user}]
    for item in images:
        image = parse_reference_image(item)
        parts.append(
            {
                "type": "image_url",
                "image_url": {"url": f"data:{image.media_type};base64,{image.data}"},
            }
        )
    return parts


def anthropic_user_content(user: str, images: list[str]) -> str | list[dict[str, object]]:
    if not images:
        return user
    parts: list[dict[str, object]] = []
    for item in images:
        image = parse_reference_image(item)
        parts.append(
            {
                "type": "image",
                "source": {
                    "type": "base64",
                    "media_type": image.media_type,
                    "data": image.data,
                },
            }
        )
    parts.append({"type": "text", "text": user})
    return parts


def gemini_user_parts(user: str, images: list[str]) -> list[dict[str, object]]:
    parts: list[dict[str, object]] = [{"text": user}]
    for item in images:
        image = parse_reference_image(item)
        parts.append({"inlineData": {"mimeType": image.media_type, "data": image.data}})
    return parts


def ollama_images(images: list[str]) -> list[str]:
    return [parse_reference_image(item).data for item in images]
