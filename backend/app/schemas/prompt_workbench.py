"""Prompt 工作台 Pydantic schemas。"""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.services.video_models import VIDEO_ASPECTS, VIDEO_MODELS, video_model_spec


class PromptItemCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    body: str = Field(min_length=1)
    category: str | None = Field(default=None, max_length=100)
    tags: list[str] = Field(default_factory=list)
    enabled: bool = True
    pinned: bool = False
    sort_order: int = 0
    project_id: int | None = None


class PromptItemUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    body: str | None = Field(default=None, min_length=1)
    category: str | None = None
    tags: list[str] | None = None
    enabled: bool | None = None
    pinned: bool | None = None
    sort_order: int | None = None
    project_id: int | None = None


class PromptItemResponse(BaseModel):
    id: int
    user_id: int
    title: str
    body: str
    category: str | None
    tags: list[str]
    enabled: bool
    pinned: bool
    sort_order: int
    share_token: str | None = None
    project_id: int | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class SharedPromptResponse(BaseModel):
    title: str
    body: str
    category: str | None
    tags: list[str]


class VideoRequest(BaseModel):
    source: str = Field(min_length=1)
    model: Literal["seedance-2.5", "seedance-2.0", "kling-4"] = "seedance-2.5"
    aspect: Literal["21:9", "16:9", "4:3", "1:1", "3:4", "9:16"] = "16:9"
    resolution: Literal["480p", "720p", "1080p", "4k"] = "720p"
    duration_seconds: int = Field(default=15, ge=3, le=30)
    notes: str | None = None
    images: list[str] = Field(default_factory=list, max_length=4)
    provider_id: int | None = None
    flow_id: int | None = None
    use_flow_context: bool = True

    @model_validator(mode="after")
    def limits_follow_target_model(self) -> VideoRequest:
        spec = video_model_spec(self.model)
        if self.aspect not in VIDEO_ASPECTS:
            raise ValueError("不支持的画幅")
        if not spec.min_seconds <= self.duration_seconds <= spec.max_seconds:
            raise ValueError(
                f"{spec.label} 的时长是 {spec.min_seconds} 到 {spec.max_seconds} 秒"
            )
        if self.resolution not in spec.resolutions:
            raise ValueError(f"{spec.label} 不支持分辨率 {self.resolution}")
        if self.model not in VIDEO_MODELS:
            raise ValueError("不支持的视频模型")
        from app.integrations.llm.images import normalize_reference_images

        try:
            self.images = normalize_reference_images(self.images)
        except ValueError as exc:
            raise ValueError(str(exc)) from exc
        return self


class DesignRequest(BaseModel):
    goal: str = Field(min_length=1)
    notes: str | None = None
    provider_id: int | None = None
    flow_id: int | None = None
    use_flow_context: bool = True


class OptimizeRequest(BaseModel):
    source: str = Field(min_length=1)
    mode: Literal["smart", "framework"] = "smart"
    framework: str | None = None
    extra_goal: str | None = None
    provider_id: int | None = None
    persist: bool = True
    flow_id: int | None = None
    use_flow_context: bool = True


class IterateRequest(BaseModel):
    run_id: int | None = None
    current: str = Field(min_length=1)
    instruction: str = Field(min_length=1)
    provider_id: int | None = None


class DualTestRequest(BaseModel):
    prompt_a: str = Field(min_length=1)
    prompt_b: str = Field(min_length=1)
    user_message: str = Field(min_length=1)
    provider_id: int | None = None


class TextResult(BaseModel):
    result: str
    run_id: int | None = None


class DualTestResult(BaseModel):
    output_a: str
    output_b: str


class OptimizeRunResponse(BaseModel):
    id: int
    source: str
    result: str
    mode: str
    framework: str | None
    extra_goal: str | None
    versions: list
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class OptimizeRunSummary(BaseModel):
    id: int
    source: str
    result: str
    mode: str
    framework: str | None
    extra_goal: str | None
    version_count: int
    created_at: datetime
    updated_at: datetime


class ChatSessionCreate(BaseModel):
    title: str = Field(default="新对话", max_length=200)
    provider_id: int | None = None


class ChatSessionUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    provider_id: int | None = None


class ChatSessionResponse(BaseModel):
    id: int
    user_id: int
    title: str
    provider_id: int | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ChatMessageCreate(BaseModel):
    content: str = Field(min_length=1)
    provider_id: int | None = None


class ChatMessageResponse(BaseModel):
    id: int
    session_id: int
    role: str
    content: str
    created_at: datetime

    model_config = {"from_attributes": True}
