"""项目流程的请求与响应。"""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

SourceKind = Literal["manual", "ai", "library", "flow_copy"]
SaveDestination = Literal["library", "flow", "both", "draft"]
GenerateKind = Literal["optimize", "design", "rewrite", "styled"]


class ProjectWrite(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str | None = None
    category: str | None = Field(default=None, max_length=100)
    tags: list[str] = Field(default_factory=list)


class FolderWrite(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    parent_id: int | None = None


class FolderMove(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    parent_id: int | None = None
    sort_order: int | None = None
    parent_set: bool = False


class FlowWrite(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str | None = None
    category: str | None = Field(default=None, max_length=100)
    tags: list[str] = Field(default_factory=list)
    status: str = Field(default="active", max_length=40)
    folder_id: int | None = None


class FlowMove(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    category: str | None = None
    tags: list[str] | None = None
    status: str | None = Field(default=None, max_length=40)
    folder_id: int | None = None
    folder_set: bool = False
    sort_order: int | None = None


class EntryWrite(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    body: str = Field(min_length=1)
    category: str | None = None
    tags: list[str] = Field(default_factory=list)
    note: str | None = None
    source: SourceKind = "manual"
    node_id: int | None = None


class NodeWrite(BaseModel):
    name: str = Field(min_length=1, max_length=200)


class NodePatch(BaseModel):
    name: str = Field(min_length=1, max_length=200)


class TreeMove(BaseModel):
    kind: Literal["folder", "flow"]
    id: int
    parent_id: int | None = None
    before_kind: Literal["folder", "flow"] | None = None
    before_id: int | None = None


class EntryPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    body: str | None = Field(default=None, min_length=1)
    category: str | None = None
    tags: list[str] | None = None
    note: str | None = None


class ReorderBody(BaseModel):
    ordered_ids: list[int] = Field(min_length=1)


class LibraryAttachBody(BaseModel):
    item_ids: list[int] = Field(min_length=1)
    node_id: int | None = None


class SuggestMetaBody(BaseModel):
    body: str = Field(min_length=1)
    kind: GenerateKind = "optimize"
    source: str | None = None
    provider_id: int | None = None


class GenerateBody(BaseModel):
    kind: GenerateKind = "optimize"
    source: str = Field(min_length=1)
    instruction: str | None = None
    category: str | None = None
    tags: list[str] = Field(default_factory=list)
    provider_id: int | None = None
    project_id: int | None = None
    flow_id: int | None = None


class SavePromptBody(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    body: str = Field(min_length=1)
    category: str | None = None
    tags: list[str] = Field(default_factory=list)
    explanation: str | None = None
    destination: SaveDestination
    kind: GenerateKind = "optimize"
    source_text: str | None = None
    project_id: int | None = None
    flow_id: int | None = None
    node_id: int | None = None


class SummarizeBody(BaseModel):
    provider_id: int | None = None


class ProjectOut(BaseModel):
    id: int
    name: str
    description: str | None
    category: str | None
    tags: list[str]
    created_at: datetime
    updated_at: datetime


class FolderOut(BaseModel):
    id: int
    project_id: int
    parent_id: int | None
    name: str
    sort_order: int


class FlowOut(BaseModel):
    id: int
    project_id: int
    folder_id: int | None
    name: str
    description: str | None
    category: str | None
    tags: list[str]
    status: str
    sort_order: int
    created_at: datetime
    updated_at: datetime


class EntryOut(BaseModel):
    id: int
    flow_id: int
    title: str
    body: str
    category: str | None
    tags: list[str]
    source: str
    source_item_id: int | None
    source_flow_id: int | None
    note: str | None
    sort_order: int
    created_at: datetime
    updated_at: datetime
    linked: bool = False
    node_id: int | None = None


class NodeOut(BaseModel):
    id: int
    flow_id: int
    name: str
    sort_order: int
    prompts: list[EntryOut] = Field(default_factory=list)


class SuggestionOut(BaseModel):
    id: int
    summary_id: int
    title: str
    action: str
    detail: str
    status: str


class SummaryOut(BaseModel):
    id: int
    project_id: int
    folder_id: int | None
    content: str
    created_at: datetime
    truncated: bool = False
    suggestions: list[SuggestionOut] = Field(default_factory=list)


class ProjectTree(BaseModel):
    project: ProjectOut
    folders: list[FolderOut]
    flows: list[FlowOut]
    summaries: list[SummaryOut]


class FlowDetail(BaseModel):
    flow: FlowOut
    entries: list[EntryOut]
    nodes: list[NodeOut] = Field(default_factory=list)
    copy_note: str


class MetaOut(BaseModel):
    title: str
    body: str
    category: str | None
    tags: list[str]
    explanation: str
    record_id: int | None = None


class SaveResult(BaseModel):
    destination: SaveDestination
    library_item_id: int | None = None
    entry_id: int | None = None
    record_id: int
    title: str


class WorkContextOut(BaseModel):
    project_id: int | None = None
    flow_id: int | None = None
    project_name: str | None = None
    flow_name: str | None = None


class WorkContextIn(BaseModel):
    project_id: int | None = None
    flow_id: int | None = None


class RecommendationHit(BaseModel):
    id: int
    title: str
    category: str | None
    tags: list[str]
    reason: str


class RecommendationOut(BaseModel):
    missing: list[RecommendationHit]
    similar: list[RecommendationHit]


class VersionOut(BaseModel):
    version_no: int
    title: str
    body: str
    category: str | None
    tags: list[str]
    created_at: datetime


class AttachResult(BaseModel):
    added: list[EntryOut]
    skipped_ids: list[int]
    copy_note: str
