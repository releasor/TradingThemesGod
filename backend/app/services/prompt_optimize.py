"""设计 / 优化 / 双测服务。"""

from __future__ import annotations

from collections.abc import AsyncIterator
from typing import Any

from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.prompt_workbench import PromptOptimizeRun
from app.schemas.prompt_workbench import (
    DesignRequest,
    VideoRequest,
    DualTestRequest,
    DualTestResult,
    IterateRequest,
    OptimizeRequest,
    OptimizeRunResponse,
    OptimizeRunSummary,
    TextResult,
)
from sqlalchemy import select
from app.integrations.llm.base import StreamChunk
from app.services.prompt_llm import PromptLLMService
from app.services.prompt_templates import (
    FRAMEWORKS,
    build_design_system,
    build_design_user,
    build_iterate_system,
    build_iterate_user,
    build_optimize_system,
    build_optimize_user,
    build_video_system,
    build_video_user,
)




_EMPTY_STREAM_RESULT_MSG = "模型返回了空内容，请更换模型或重试"
_THINK_OPEN = ("<think>", "<thinking>")
_THINK_CLOSE = {"<think>": "</think>", "<thinking>": "</thinking>"}


def _tag_prefix_len(text: str, tags: tuple[str, ...]) -> int:
    lower = text.lower()
    best = 0
    for tag in tags:
        limit = min(len(lower), len(tag) - 1)
        for size in range(limit, 0, -1):
            if lower.endswith(tag[:size]):
                best = max(best, size)
                break
    return best


class _ThinkSplit:
    """把正文里的 <think> 段拆成思考，避免写进最终 Prompt。"""

    def __init__(self) -> None:
        self._buf = ""
        self._close: str | None = None

    def feed(self, text: str) -> list[tuple[str, str]]:
        self._buf += text
        out: list[tuple[str, str]] = []
        while True:
            if self._close is None:
                lower = self._buf.lower()
                found: tuple[int, str] | None = None
                for tag in _THINK_OPEN:
                    idx = lower.find(tag)
                    if idx >= 0 and (found is None or idx < found[0]):
                        found = (idx, tag)
                if found is None:
                    hold = _tag_prefix_len(self._buf, _THINK_OPEN + tuple(_THINK_CLOSE.values()))
                    emit = self._buf[:-hold] if hold else self._buf
                    self._buf = self._buf[-hold:] if hold else ""
                    if emit:
                        out.append(("content", emit))
                    break
                idx, tag = found
                if idx:
                    out.append(("content", self._buf[:idx]))
                self._buf = self._buf[idx + len(tag) :]
                self._close = _THINK_CLOSE[tag]
                continue
            lower = self._buf.lower()
            idx = lower.find(self._close)
            if idx < 0:
                hold = _tag_prefix_len(self._buf, (self._close,))
                emit = self._buf[:-hold] if hold else self._buf
                self._buf = self._buf[-hold:] if hold else ""
                if emit:
                    out.append(("thinking", emit))
                break
            if idx:
                out.append(("thinking", self._buf[:idx]))
            self._buf = self._buf[idx + len(self._close) :]
            self._close = None
            continue
        return out

    def flush(self) -> list[tuple[str, str]]:
        if not self._buf:
            return []
        kind = "thinking" if self._close else "content"
        text = self._buf
        self._buf = ""
        return [(kind, text)]


def _piece_events(item: Any) -> list[tuple[str, str]]:
    if isinstance(item, str):
        if not item:
            return [("status", "模型思考中，正文即将开始…")]
        return [("content", item)]
    if isinstance(item, StreamChunk):
        if item.kind == "content":
            return [("content", item.text)] if item.text else []
        if item.kind == "thinking" and item.text:
            return [("thinking", item.text)]
        if item.kind == "status" and item.text:
            return [("status", item.text)]
    return []


def _require_stream_result(result: str) -> str:
    cleaned = result.strip()
    if not cleaned:
        raise HTTPException(502, _EMPTY_STREAM_RESULT_MSG)
    return cleaned


class PromptOptimizeService:
    def __init__(self, session: AsyncSession, user_id: int):
        self.session = session
        self.user_id = user_id
        self.llm = PromptLLMService(session, user_id)

    async def _user_with_flow(self, user: str, flow_id: int | None, use_flow_context: bool) -> str:
        if not flow_id or not use_flow_context:
            return user
        from app.services.prompt_projects import PromptProjectService

        extra = await PromptProjectService(self.session, self.user_id).context_text(flow_id)
        if not extra.strip():
            return user
        return user + "\n\n当前流程按节点从开始到结束排列。请对齐用途，不要照抄：\n" + extra

    async def _forward_model_stream(
        self,
        stream: AsyncIterator[Any],
        parts: list[str],
    ) -> AsyncIterator[dict[str, Any]]:
        splitter = _ThinkSplit()
        saw_thinking = False

        def take(kind: str, text: str) -> list[dict[str, Any]]:
            nonlocal saw_thinking
            event = self._event_from_piece(kind, text, parts)
            if event is None:
                return []
            if event["type"] == "thinking":
                saw_thinking = True
                return [event]
            if event["type"] == "delta" and saw_thinking:
                saw_thinking = False
                return [{"type": "status", "message": "思考完成，开始输出"}, event]
            return [event]

        async for item in stream:
            for kind, text in _piece_events(item):
                pieces = splitter.feed(text) if kind == "content" else [(kind, text)]
                for piece_kind, piece_text in pieces:
                    for event in take(piece_kind, piece_text):
                        yield event
        for kind, text in splitter.flush():
            for event in take(kind, text):
                yield event

    @staticmethod
    def _event_from_piece(
        kind: str, text: str, parts: list[str]
    ) -> dict[str, Any] | None:
        if kind == "status" and text:
            return {"type": "status", "message": text}
        if kind == "thinking" and text:
            return {"type": "thinking", "text": text}
        if kind == "content" and text:
            parts.append(text)
            return {"type": "delta", "text": text}
        return None

    def _normalize_framework(self, payload: OptimizeRequest) -> str | None:
        if payload.mode != "framework":
            return None
        raw = payload.framework or ""
        keys: list[str] = []
        for part in raw.split(","):
            key = part.strip().upper()
            if key and key not in keys:
                keys.append(key)
        if not keys or any(key not in FRAMEWORKS for key in keys):
            raise HTTPException(
                400,
                f"不支持的框架，可选：{', '.join(FRAMEWORKS)}",
            )
        return ",".join(keys)

    async def design(self, payload: DesignRequest) -> TextResult:
        result = await self.llm.run_completion(
            build_design_system(),
            await self._user_with_flow(
                build_design_user(payload.goal, payload.notes),
                payload.flow_id,
                payload.use_flow_context,
            ),
            provider_id=payload.provider_id,
        )
        return TextResult(result=result.strip(), run_id=None)

    async def design_stream(
        self, payload: DesignRequest
    ) -> AsyncIterator[dict[str, Any]]:
        yield {"type": "start"}
        parts: list[str] = []
        async for event in self._forward_model_stream(
            self.llm.stream_completion(
                build_design_system(),
                await self._user_with_flow(
                    build_design_user(payload.goal, payload.notes),
                    payload.flow_id,
                    payload.use_flow_context,
                ),
                provider_id=payload.provider_id,
            ),
            parts,
        ):
            yield event
        result = _require_stream_result("".join(parts))
        yield {"type": "done", "result": result, "run_id": None}

    def _video_user(self, payload: VideoRequest) -> str:
        return build_video_user(
            payload.source,
            model=payload.model,
            aspect=payload.aspect,
            resolution=payload.resolution,
            duration_seconds=payload.duration_seconds,
            notes=payload.notes,
            image_count=len(payload.images),
        )

    async def video(self, payload: VideoRequest) -> TextResult:
        result = await self.llm.run_completion(
            build_video_system(),
            await self._user_with_flow(
                self._video_user(payload),
                payload.flow_id,
                payload.use_flow_context,
            ),
            provider_id=payload.provider_id,
            images=payload.images or None,
        )
        return TextResult(result=result.strip(), run_id=None)

    async def video_stream(self, payload: VideoRequest) -> AsyncIterator[dict[str, Any]]:
        yield {"type": "start"}
        parts: list[str] = []
        async for event in self._forward_model_stream(
            self.llm.stream_completion(
                build_video_system(),
                await self._user_with_flow(
                    self._video_user(payload),
                    payload.flow_id,
                    payload.use_flow_context,
                ),
                provider_id=payload.provider_id,
                images=payload.images or None,
            ),
            parts,
        ):
            yield event
        result = _require_stream_result("".join(parts))
        yield {"type": "done", "result": result, "run_id": None}

    async def optimize(self, payload: OptimizeRequest) -> TextResult:
        framework = self._normalize_framework(payload)
        result = await self.llm.run_completion(
            build_optimize_system(
                mode=payload.mode,
                framework=framework,
                extra_goal=payload.extra_goal,
            ),
            await self._user_with_flow(
                build_optimize_user(payload.source),
                payload.flow_id,
                payload.use_flow_context,
            ),
            provider_id=payload.provider_id,
        )
        result = result.strip()
        run_id = await self._persist_optimize(payload, framework, result)
        return TextResult(result=result, run_id=run_id)

    async def optimize_stream(
        self, payload: OptimizeRequest
    ) -> AsyncIterator[dict[str, Any]]:
        framework = self._normalize_framework(payload)
        # 立刻通知前端已接通，避免首 token 前右侧长时间空白
        yield {"type": "start"}
        parts: list[str] = []
        async for event in self._forward_model_stream(
            self.llm.stream_completion(
                build_optimize_system(
                    mode=payload.mode,
                    framework=framework,
                    extra_goal=payload.extra_goal,
                ),
                await self._user_with_flow(
                build_optimize_user(payload.source),
                payload.flow_id,
                payload.use_flow_context,
            ),
                provider_id=payload.provider_id,
            ),
            parts,
        ):
            yield event
        result = _require_stream_result("".join(parts))
        yield {"type": "done", "result": result, "run_id": None}
        run_id = await self._persist_optimize(payload, framework, result)
        if run_id is not None:
            yield {"type": "persisted", "run_id": run_id}

    async def _persist_optimize(
        self, payload: OptimizeRequest, framework: str | None, result: str
    ) -> int | None:
        if not payload.persist:
            return None
        run = PromptOptimizeRun(
            user_id=self.user_id,
            source=payload.source,
            result=result,
            mode=payload.mode,
            framework=framework,
            extra_goal=payload.extra_goal,
            versions=[{"result": result}],
        )
        self.session.add(run)
        await self.session.commit()
        await self.session.refresh(run)
        return run.id

    async def iterate(self, payload: IterateRequest) -> TextResult:
        result = await self.llm.run_completion(
            build_iterate_system(),
            build_iterate_user(payload.current, payload.instruction),
            provider_id=payload.provider_id,
        )
        result = result.strip()
        run_id = await self._persist_iterate(payload, result)
        return TextResult(result=result, run_id=run_id)

    async def iterate_stream(
        self, payload: IterateRequest
    ) -> AsyncIterator[dict[str, Any]]:
        yield {"type": "start"}
        parts: list[str] = []
        async for event in self._forward_model_stream(
            self.llm.stream_completion(
                build_iterate_system(),
                build_iterate_user(payload.current, payload.instruction),
                provider_id=payload.provider_id,
            ),
            parts,
        ):
            yield event
        result = _require_stream_result("".join(parts))
        yield {"type": "done", "result": result, "run_id": payload.run_id}
        run_id = await self._persist_iterate(payload, result)
        if run_id is not None:
            yield {"type": "persisted", "run_id": run_id}

    async def _persist_iterate(self, payload: IterateRequest, result: str) -> int | None:
        run_id = payload.run_id
        if run_id is None:
            return None
        run = await self.session.get(PromptOptimizeRun, run_id)
        if run is None or run.user_id != self.user_id:
            raise HTTPException(404, "优化记录不存在")
        versions = list(run.versions or [])
        versions.append({"result": result, "instruction": payload.instruction})
        run.result = result
        run.versions = versions
        await self.session.commit()
        return run_id

    async def dual_test(self, payload: DualTestRequest) -> DualTestResult:
        output_a = await self.llm.run_completion(
            payload.prompt_a,
            payload.user_message,
            provider_id=payload.provider_id,
        )
        output_b = await self.llm.run_completion(
            payload.prompt_b,
            payload.user_message,
            provider_id=payload.provider_id,
        )
        return DualTestResult(
            output_a=output_a.strip(),
            output_b=output_b.strip(),
        )

    async def get_run(self, run_id: int) -> OptimizeRunResponse:
        run = await self.session.get(PromptOptimizeRun, run_id)
        if run is None or run.user_id != self.user_id:
            raise HTTPException(404, "优化记录不存在")
        return OptimizeRunResponse.model_validate(run)

    async def list_runs(self, *, limit: int = 20) -> list[OptimizeRunSummary]:
        limit = max(1, min(limit, 50))
        rows = (
            await self.session.scalars(
                select(PromptOptimizeRun)
                .where(PromptOptimizeRun.user_id == self.user_id)
                .order_by(PromptOptimizeRun.updated_at.desc())
                .limit(limit)
            )
        ).all()
        out: list[OptimizeRunSummary] = []
        for run in rows:
            versions = list(run.versions or [])
            out.append(
                OptimizeRunSummary(
                    id=run.id,
                    source=run.source,
                    result=run.result,
                    mode=run.mode,
                    framework=run.framework,
                    extra_goal=run.extra_goal,
                    version_count=max(len(versions), 1),
                    created_at=run.created_at,
                    updated_at=run.updated_at,
                )
            )
        return out
