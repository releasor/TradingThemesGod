"""项目流程 API。"""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import get_current_user
from app.core.database import get_db
from app.models.user import User
from app.schemas.prompt_projects import (
    AttachResult,
    EntryOut,
    EntryPatch,
    EntryWrite,
    FlowDetail,
    FlowMove,
    FlowOut,
    FlowWrite,
    FolderMove,
    FolderOut,
    FolderWrite,
    GenerateBody,
    LibraryAttachBody,
    MetaOut,
    NodeOut,
    NodePatch,
    NodeWrite,
    ProjectOut,
    ProjectTree,
    ProjectWrite,
    RecommendationOut,
    ReorderBody,
    SavePromptBody,
    SaveResult,
    SuggestMetaBody,
    SuggestionOut,
    SummarizeBody,
    SummaryOut,
    TreeMove,
    VersionOut,
    WorkContextIn,
    WorkContextOut,
)
from app.services.prompt_projects import PromptProjectService

router = APIRouter(prefix="/prompt", tags=["prompt-projects"])


def _service(db: AsyncSession, user: User) -> PromptProjectService:
    return PromptProjectService(db, user.id)


@router.post("/projects/suggest-meta", response_model=MetaOut)
async def suggest_meta(
    payload: SuggestMetaBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MetaOut:
    return await _service(db, user).suggest_meta(payload)


@router.post("/projects/generate", response_model=MetaOut)
async def generate_prompt(
    payload: GenerateBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MetaOut:
    return await _service(db, user).generate(payload)


@router.post("/projects/save-prompt", response_model=SaveResult)
async def save_prompt(
    payload: SavePromptBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> SaveResult:
    return await _service(db, user).save_prompt(payload)


@router.get("/projects", response_model=list[ProjectOut])
async def list_projects(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[ProjectOut]:
    return await _service(db, user).list_projects()


@router.post("/projects", response_model=ProjectOut)
async def create_project(
    payload: ProjectWrite,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ProjectOut:
    return await _service(db, user).create_project(payload)


@router.get("/projects/{project_id}", response_model=ProjectTree)
async def get_project(
    project_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ProjectTree:
    return await _service(db, user).tree(project_id)


@router.patch("/projects/{project_id}", response_model=ProjectOut)
async def update_project(
    project_id: int,
    payload: ProjectWrite,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ProjectOut:
    return await _service(db, user).update_project(project_id, payload)


@router.delete("/projects/{project_id}")
async def delete_project(
    project_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, bool]:
    await _service(db, user).delete_project(project_id)
    return {"ok": True}


@router.post("/projects/{project_id}/folders", response_model=FolderOut)
async def create_folder(
    project_id: int,
    payload: FolderWrite,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> FolderOut:
    return await _service(db, user).create_folder(project_id, payload)


@router.patch("/projects/{project_id}/folders/{folder_id}", response_model=FolderOut)
async def update_folder(
    project_id: int,
    folder_id: int,
    payload: FolderMove,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> FolderOut:
    return await _service(db, user).update_folder(project_id, folder_id, payload)


@router.delete("/projects/{project_id}/folders/{folder_id}")
async def delete_folder(
    project_id: int,
    folder_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, int]:
    return await _service(db, user).delete_folder(project_id, folder_id)


@router.post("/projects/{project_id}/summarize", response_model=SummaryOut)
async def summarize_project(
    project_id: int,
    payload: SummarizeBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> SummaryOut:
    return await _service(db, user).summarize(project_id, None, payload)


@router.post("/projects/{project_id}/folders/{folder_id}/summarize", response_model=SummaryOut)
async def summarize_folder(
    project_id: int,
    folder_id: int,
    payload: SummarizeBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> SummaryOut:
    return await _service(db, user).summarize(project_id, folder_id, payload)


@router.post("/projects/{project_id}/flows", response_model=FlowOut)
async def create_flow(
    project_id: int,
    payload: FlowWrite,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> FlowOut:
    return await _service(db, user).create_flow(project_id, payload)


@router.get("/flows/{flow_id}", response_model=FlowDetail)
async def get_flow(
    flow_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> FlowDetail:
    return await _service(db, user).flow_detail(flow_id)


@router.patch("/flows/{flow_id}", response_model=FlowOut)
async def update_flow(
    flow_id: int,
    payload: FlowMove,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> FlowOut:
    return await _service(db, user).update_flow(flow_id, payload)


@router.delete("/flows/{flow_id}")
async def delete_flow(
    flow_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, bool]:
    await _service(db, user).delete_flow(flow_id)
    return {"ok": True}


@router.post("/flows/{flow_id}/duplicate", response_model=FlowOut)
async def duplicate_flow(
    flow_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> FlowOut:
    return await _service(db, user).duplicate_flow(flow_id)


@router.post("/flows/{flow_id}/entries", response_model=EntryOut)
async def add_entry(
    flow_id: int,
    payload: EntryWrite,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> EntryOut:
    return await _service(db, user).add_entry(flow_id, payload)


@router.patch("/flows/entries/{entry_id}", response_model=EntryOut)
async def update_entry(
    entry_id: int,
    payload: EntryPatch,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> EntryOut:
    return await _service(db, user).update_entry(entry_id, payload)


@router.delete("/flows/entries/{entry_id}")
async def delete_entry(
    entry_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, bool]:
    await _service(db, user).delete_entry(entry_id)
    return {"ok": True}


@router.post("/flows/{flow_id}/entries/reorder", response_model=list[EntryOut])
async def reorder_entries(
    flow_id: int,
    payload: ReorderBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[EntryOut]:
    return await _service(db, user).reorder_entries(flow_id, payload.ordered_ids)


@router.post("/flows/{flow_id}/entries/from-library", response_model=AttachResult)
async def attach_library(
    flow_id: int,
    payload: LibraryAttachBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> AttachResult:
    return await _service(db, user).attach_library(flow_id, payload.item_ids, payload.node_id)


@router.get("/context", response_model=WorkContextOut)
async def get_context(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> WorkContextOut:
    return await _service(db, user).get_context()


@router.put("/context", response_model=WorkContextOut)
async def set_context(
    payload: WorkContextIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> WorkContextOut:
    return await _service(db, user).set_context(payload)


@router.get("/flows/{flow_id}/recommendations", response_model=RecommendationOut)
async def recommend_for_flow(
    flow_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> RecommendationOut:
    return await _service(db, user).recommend(flow_id)


@router.get("/flows/entries/{entry_id}/versions", response_model=list[VersionOut])
async def entry_versions(
    entry_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[VersionOut]:
    return await _service(db, user).entry_versions(entry_id)


@router.get("/items/{item_id}/versions", response_model=list[VersionOut])
async def item_versions(
    item_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[VersionOut]:
    return await _service(db, user).item_versions(item_id)


@router.post("/suggestions/{suggestion_id}/accept", response_model=SuggestionOut)
async def accept_suggestion(
    suggestion_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> SuggestionOut:
    return await _service(db, user).accept_suggestion(suggestion_id, accept=True)


@router.post("/suggestions/{suggestion_id}/dismiss", response_model=SuggestionOut)
async def dismiss_suggestion(
    suggestion_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> SuggestionOut:
    return await _service(db, user).accept_suggestion(suggestion_id, accept=False)


@router.post("/projects/{project_id}/tree-move")
async def move_tree_item(
    project_id: int,
    payload: TreeMove,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, bool]:
    await _service(db, user).move_tree_item(project_id, payload)
    return {"ok": True}


@router.post("/flows/{flow_id}/nodes", response_model=NodeOut)
async def create_flow_node(
    flow_id: int,
    payload: NodeWrite,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> NodeOut:
    return await _service(db, user).create_node(flow_id, payload)


@router.patch("/flows/nodes/{node_id}", response_model=NodeOut)
async def rename_flow_node(
    node_id: int,
    payload: NodePatch,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> NodeOut:
    return await _service(db, user).rename_node(node_id, payload)


@router.delete("/flows/nodes/{node_id}")
async def delete_flow_node(
    node_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, bool]:
    await _service(db, user).delete_node(node_id)
    return {"ok": True}


@router.post("/flows/{flow_id}/nodes/reorder", response_model=list[NodeOut])
async def reorder_flow_nodes(
    flow_id: int,
    payload: ReorderBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[NodeOut]:
    return await _service(db, user).reorder_nodes(flow_id, payload.ordered_ids)

