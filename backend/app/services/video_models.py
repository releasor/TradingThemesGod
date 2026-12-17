"""视频提示词可选项。数值对齐火山方舟与可灵公开文档，改动时同步前端 videoModels.ts。"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class VideoModelSpec:
    label: str
    min_seconds: int
    max_seconds: int
    resolutions: tuple[str, ...]
    default_resolution: str
    fps: int | None


VIDEO_MODELS: dict[str, VideoModelSpec] = {
    "seedance-2.5": VideoModelSpec(
        label="Seedance 2.5",
        min_seconds=4,
        max_seconds=30,
        resolutions=("480p", "720p", "1080p", "4k"),
        default_resolution="720p",
        fps=24,
    ),
    "seedance-2.0": VideoModelSpec(
        label="Seedance 2.0",
        min_seconds=4,
        max_seconds=15,
        resolutions=("480p", "720p", "1080p", "4k"),
        default_resolution="720p",
        fps=24,
    ),
    "kling-4": VideoModelSpec(
        label="可灵 4.0",
        min_seconds=3,
        max_seconds=30,
        resolutions=("720p", "1080p", "4k"),
        default_resolution="1080p",
        fps=None,
    ),
}

VIDEO_ASPECTS = ("21:9", "16:9", "4:3", "1:1", "3:4", "9:16")


def video_model_spec(model: str) -> VideoModelSpec:
    try:
        return VIDEO_MODELS[model]
    except KeyError as exc:
        raise ValueError(f"不支持的视频模型：{model}") from exc
