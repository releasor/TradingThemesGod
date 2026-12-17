"""项目、目录、流程与 Prompt 副本。"""

from __future__ import annotations

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.prompt_workbench import (
    PromptDirectorySummary,
    PromptFlow,
    PromptFlowEntry,
    PromptFlowEntryVersion,
    PromptFlowNode,
    PromptFolder,
    PromptGenerationRecord,
    PromptItem,
    PromptItemVersion,
    PromptProject,
    PromptSummarySuggestion,
    PromptWorkContext,
)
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
    MetaOut,
    NodeOut,
    NodePatch,
    NodeWrite,
    ProjectOut,
    ProjectTree,
    ProjectWrite,
    RecommendationOut,
    RecommendationHit,
    SavePromptBody,
    SaveResult,
    SuggestMetaBody,
    SuggestionOut,
    SummarizeBody,
    SummaryOut,
    VersionOut,
    WorkContextIn,
    WorkContextOut,
)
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
    MetaOut,
    NodeOut,
    NodePatch,
    NodeWrite,
    ProjectOut,
    ProjectTree,
    ProjectWrite,
    SavePromptBody,
    SaveResult,
    SuggestMetaBody,
    SummarizeBody,
    TreeMove,
    SummaryOut,
)
from app.services.prompt_flow_tree import (
    build_flow_context,
    build_summary_digest,
    clip,
    parse_generation,
    parse_suggestions,
    place_item,
    recommend_library,
    subtree_ids,
    would_cycle,
)
from app.services.prompt_llm import PromptLLMService
from app.services.prompt_versions import snapshot_entry, snapshot_item

COPY_NOTE = "流程引用库中的原文。在流程里修改正文会写回库，并同步到所有引用它的流程。已有内容保存在版本 1。"
_META_SYSTEM = (
    "你给一段 Prompt 起标题并标注。严格按下面五行输出，不要加别的说明：\n"
    "标题：不超过20个字，概括用途，不要空泛词\n"
    "分类：一个短分类\n"
    "标签：用逗号分隔，最多4个\n"
    "说明：一句话说明这次生成做了什么\n"
    "正文：原样保留用户给出的 Prompt 正文"
)
_GEN_SYSTEM = (
    "你是 Prompt 设计助手。根据用户要求写出可直接使用的 Prompt，并同时给出标题。\n"
    "严格按五行输出：\n"
    "标题：不超过20个字，能看出用途\n"
    "分类：一个短分类\n"
    "标签：逗号分隔，最多4个\n"
    "说明：一句话\n"
    "正文：完整 Prompt，不要代码围栏"
)
_SUMMARY_SYSTEM = (
    "你在总结一个项目目录里的流程和 Prompt。必须覆盖用户给出的全部摘录，不要编造摘录里没有的项目。\n"
    "先用中文分节输出：目录内容概览、主要主题、关键 Prompt 用途、重复或可合并的内容、可优化点、后续建议。\n"
    "最后另起一段，每条建议单独一行，格式严格为：- 标题｜补分类｜分类名 或 - 标题｜补标签｜标签名 或 - 标题｜合并｜与哪一条重复。"
    "没有建议就写：- 无｜补标签｜无"
)


def _tags(value: object) -> list[str]:
    if not isinstance(value, list):
        return []
    return [str(item) for item in value if str(item).strip()]


class PromptProjectService:
    def __init__(self, session: AsyncSession, user_id: int):
        self.session = session
        self.user_id = user_id
        self.llm = PromptLLMService(session, user_id)

    def _project_out(self, item: PromptProject) -> ProjectOut:
        return ProjectOut(
            id=item.id,
            name=item.name,
            description=item.description,
            category=item.category,
            tags=_tags(item.tags),
            created_at=item.created_at,
            updated_at=item.updated_at,
        )

    def _folder_out(self, item: PromptFolder) -> FolderOut:
        return FolderOut(
            id=item.id,
            project_id=item.project_id,
            parent_id=item.parent_id,
            name=item.name,
            sort_order=item.sort_order,
        )

    def _flow_out(self, item: PromptFlow) -> FlowOut:
        return FlowOut(
            id=item.id,
            project_id=item.project_id,
            folder_id=item.folder_id,
            name=item.name,
            description=item.description,
            category=item.category,
            tags=_tags(item.tags),
            status=item.status,
            sort_order=item.sort_order,
            created_at=item.created_at,
            updated_at=item.updated_at,
        )

    async def _entry_out(self, item: PromptFlowEntry) -> EntryOut:
        title, body, category, tags = item.title, item.body, item.category, _tags(item.tags)
        linked = False
        if item.source_item_id is not None:
            library = await self.session.get(PromptItem, item.source_item_id)
            if library is not None and library.user_id == self.user_id:
                title, body, category, tags = library.title, library.body, library.category, _tags(library.tags)
                linked = True
        return EntryOut(
            id=item.id,
            flow_id=item.flow_id,
            title=title,
            body=body,
            category=category,
            tags=tags,
            source=item.source,
            source_item_id=item.source_item_id,
            source_flow_id=item.source_flow_id,
            note=item.note,
            sort_order=item.sort_order,
            created_at=item.created_at,
            updated_at=item.updated_at,
            linked=linked,
            node_id=item.node_id,
        )

    async def _owned_project(self, project_id: int) -> PromptProject:
        item = await self.session.get(PromptProject, project_id)
        if item is None or item.user_id != self.user_id:
            raise HTTPException(404, "项目不存在")
        return item

    async def _folders(self, project_id: int) -> list[PromptFolder]:
        result = await self.session.execute(
            select(PromptFolder)
            .where(PromptFolder.project_id == project_id)
            .order_by(PromptFolder.sort_order.asc(), PromptFolder.id.asc())
        )
        return list(result.scalars())

    async def _flows(self, project_id: int) -> list[PromptFlow]:
        result = await self.session.execute(
            select(PromptFlow)
            .where(PromptFlow.project_id == project_id)
            .order_by(PromptFlow.sort_order.asc(), PromptFlow.id.asc())
        )
        return list(result.scalars())

    async def list_projects(self) -> list[ProjectOut]:
        result = await self.session.execute(
            select(PromptProject)
            .where(PromptProject.user_id == self.user_id)
            .order_by(PromptProject.updated_at.desc(), PromptProject.id.desc())
        )
        return [self._project_out(item) for item in result.scalars()]

    async def create_project(self, payload: ProjectWrite) -> ProjectOut:
        item = PromptProject(
            user_id=self.user_id,
            name=payload.name.strip(),
            description=payload.description,
            category=payload.category,
            tags=list(payload.tags),
        )
        self.session.add(item)
        await self.session.commit()
        await self.session.refresh(item)
        return self._project_out(item)

    async def update_project(self, project_id: int, payload: ProjectWrite) -> ProjectOut:
        item = await self._owned_project(project_id)
        item.name = payload.name.strip()
        item.description = payload.description
        item.category = payload.category
        item.tags = list(payload.tags)
        await self.session.commit()
        await self.session.refresh(item)
        return self._project_out(item)

    async def delete_project(self, project_id: int) -> None:
        item = await self._owned_project(project_id)
        await self.session.delete(item)
        await self.session.commit()

    async def tree(self, project_id: int) -> ProjectTree:
        project = await self._owned_project(project_id)
        folders = await self._folders(project_id)
        flows = await self._flows(project_id)
        summaries = list(
            (
                await self.session.execute(
                    select(PromptDirectorySummary)
                    .where(PromptDirectorySummary.project_id == project_id)
                    .order_by(PromptDirectorySummary.id.desc())
                )
            ).scalars()
        )
        suggestion_rows = list(
            (
                await self.session.execute(
                    select(PromptSummarySuggestion).where(
                        PromptSummarySuggestion.summary_id.in_([item.id for item in summaries] or [-1])
                    )
                )
            ).scalars()
        )
        grouped: dict[int, list[SuggestionOut]] = {}
        for row in suggestion_rows:
            grouped.setdefault(row.summary_id, []).append(
                SuggestionOut(
                    id=row.id,
                    summary_id=row.summary_id,
                    title=row.title,
                    action=row.action,
                    detail=row.detail,
                    status=row.status,
                )
            )
        return ProjectTree(
            project=self._project_out(project),
            folders=[self._folder_out(item) for item in folders],
            flows=[self._flow_out(item) for item in flows],
            summaries=[
                SummaryOut(
                    id=item.id,
                    project_id=item.project_id,
                    folder_id=item.folder_id,
                    content=item.content,
                    created_at=item.created_at,
                    truncated=bool(item.truncated),
                    suggestions=grouped.get(item.id, []),
                )
                for item in summaries
            ],
        )

    async def _folder(self, project_id: int, folder_id: int) -> PromptFolder:
        item = await self.session.get(PromptFolder, folder_id)
        if item is None or item.project_id != project_id:
            raise HTTPException(404, "目录不存在")
        return item

    async def create_folder(self, project_id: int, payload: FolderWrite) -> FolderOut:
        await self._owned_project(project_id)
        if payload.parent_id is not None:
            await self._folder(project_id, payload.parent_id)
        item = PromptFolder(
            project_id=project_id,
            parent_id=payload.parent_id,
            name=payload.name.strip(),
            sort_order=await self._next_tree_sort(project_id, payload.parent_id),
        )
        self.session.add(item)
        await self.session.commit()
        await self.session.refresh(item)
        return self._folder_out(item)

    async def update_folder(self, project_id: int, folder_id: int, payload: FolderMove) -> FolderOut:
        await self._owned_project(project_id)
        item = await self._folder(project_id, folder_id)
        folders = await self._folders(project_id)
        parents = {folder.id: folder.parent_id for folder in folders}
        new_parent = payload.parent_id if payload.parent_set else item.parent_id
        if payload.parent_set and new_parent is not None:
            await self._folder(project_id, new_parent)
        if would_cycle(parents, folder_id, new_parent):
            raise HTTPException(400, "不能把目录移动到自己或它的子目录下面")
        if payload.name is not None:
            item.name = payload.name.strip()
        if payload.parent_set:
            item.parent_id = new_parent
        if payload.sort_order is not None:
            item.sort_order = payload.sort_order
        await self.session.commit()
        await self.session.refresh(item)
        return self._folder_out(item)

    async def delete_folder(self, project_id: int, folder_id: int) -> dict[str, int]:
        await self._owned_project(project_id)
        await self._folder(project_id, folder_id)
        folders = await self._folders(project_id)
        parents = {folder.id: folder.parent_id for folder in folders}
        folder_ids = subtree_ids(parents, folder_id)
        flows = [flow for flow in await self._flows(project_id) if flow.folder_id in folder_ids]
        counts = {"folders": len(folder_ids), "flows": len(flows)}
        folder = await self._folder(project_id, folder_id)
        await self.session.delete(folder)
        await self.session.commit()
        return counts

    async def _flow(self, flow_id: int) -> PromptFlow:
        item = await self.session.get(PromptFlow, flow_id)
        if item is None:
            raise HTTPException(404, "流程不存在")
        await self._owned_project(item.project_id)
        return item

    async def create_flow(self, project_id: int, payload: FlowWrite) -> FlowOut:
        await self._owned_project(project_id)
        if payload.folder_id is not None:
            await self._folder(project_id, payload.folder_id)
        item = PromptFlow(
            project_id=project_id,
            folder_id=payload.folder_id,
            name=payload.name.strip(),
            description=payload.description,
            category=payload.category,
            tags=list(payload.tags),
            status=payload.status or "active",
            sort_order=await self._next_tree_sort(project_id, payload.folder_id),
        )
        self.session.add(item)
        await self.session.commit()
        await self.session.refresh(item)
        return self._flow_out(item)

    async def update_flow(self, flow_id: int, payload: FlowMove) -> FlowOut:
        item = await self._flow(flow_id)
        if payload.folder_set:
            if payload.folder_id is not None:
                await self._folder(item.project_id, payload.folder_id)
            item.folder_id = payload.folder_id
        if payload.name is not None:
            item.name = payload.name.strip()
        if payload.description is not None:
            item.description = payload.description
        if payload.category is not None:
            item.category = payload.category
        if payload.tags is not None:
            item.tags = list(payload.tags)
        if payload.status is not None:
            item.status = payload.status
        if payload.sort_order is not None:
            item.sort_order = payload.sort_order
        await self.session.commit()
        await self.session.refresh(item)
        return self._flow_out(item)

    async def delete_flow(self, flow_id: int) -> None:
        item = await self._flow(flow_id)
        await self.session.delete(item)
        await self.session.commit()

    async def _entries(self, flow_id: int) -> list[PromptFlowEntry]:
        result = await self.session.execute(
            select(PromptFlowEntry)
            .where(PromptFlowEntry.flow_id == flow_id)
            .order_by(PromptFlowEntry.sort_order.asc(), PromptFlowEntry.id.asc())
        )
        return list(result.scalars())

    async def _nodes(self, flow_id: int) -> list[PromptFlowNode]:
        result = await self.session.execute(
            select(PromptFlowNode)
            .where(PromptFlowNode.flow_id == flow_id)
            .order_by(PromptFlowNode.sort_order.asc(), PromptFlowNode.id.asc())
        )
        return list(result.scalars())

    async def _node(self, flow_id: int, node_id: int) -> PromptFlowNode:
        item = await self.session.get(PromptFlowNode, node_id)
        if item is None or item.flow_id != flow_id:
            raise HTTPException(404, "流程节点不存在")
        return item

    async def _next_node_sort(self, flow_id: int) -> int:
        nodes = await self._nodes(flow_id)
        if not nodes:
            return 0
        return max(item.sort_order for item in nodes) + 1

    async def _next_prompt_sort(self, node_id: int) -> int:
        result = await self.session.execute(
            select(PromptFlowEntry.sort_order).where(PromptFlowEntry.node_id == node_id)
        )
        orders = list(result.scalars())
        if not orders:
            return 0
        return max(orders) + 1

    async def _next_tree_sort(self, project_id: int, parent_id: int | None) -> int:
        folders = await self._folders(project_id)
        flows = await self._flows(project_id)
        orders = [item.sort_order for item in folders if item.parent_id == parent_id]
        orders.extend(item.sort_order for item in flows if item.folder_id == parent_id)
        if not orders:
            return 0
        return max(orders) + 1

    async def _bind_entry_node(self, flow_id: int, entry: PromptFlowEntry, node_id: int | None) -> None:
        if node_id is None:
            node = PromptFlowNode(
                flow_id=flow_id,
                name=(entry.title or "节点")[:200],
                sort_order=await self._next_node_sort(flow_id),
            )
            self.session.add(node)
            await self.session.flush()
            entry.node_id = node.id
            entry.sort_order = 0
            return
        node = await self._node(flow_id, node_id)
        entry.node_id = node.id
        entry.sort_order = await self._next_prompt_sort(node.id)

    async def create_node(self, flow_id: int, payload: NodeWrite) -> NodeOut:
        await self._flow(flow_id)
        node = PromptFlowNode(
            flow_id=flow_id,
            name=payload.name.strip(),
            sort_order=await self._next_node_sort(flow_id),
        )
        self.session.add(node)
        await self.session.commit()
        await self.session.refresh(node)
        return NodeOut(id=node.id, flow_id=node.flow_id, name=node.name, sort_order=node.sort_order, prompts=[])

    async def rename_node(self, node_id: int, payload: NodePatch) -> NodeOut:
        node = await self.session.get(PromptFlowNode, node_id)
        if node is None:
            raise HTTPException(404, "流程节点不存在")
        await self._flow(node.flow_id)
        node.name = payload.name.strip()
        await self.session.commit()
        await self.session.refresh(node)
        detail = await self.flow_detail(node.flow_id)
        found = next(item for item in detail.nodes if item.id == node.id)
        return found

    async def delete_node(self, node_id: int) -> None:
        node = await self.session.get(PromptFlowNode, node_id)
        if node is None:
            raise HTTPException(404, "流程节点不存在")
        await self._flow(node.flow_id)
        await self.session.delete(node)
        await self.session.commit()

    async def reorder_nodes(self, flow_id: int, ordered_ids: list[int]) -> list[NodeOut]:
        await self._flow(flow_id)
        nodes = await self._nodes(flow_id)
        by_id = {item.id: item for item in nodes}
        if set(ordered_ids) != set(by_id) or len(ordered_ids) != len(by_id):
            raise HTTPException(400, "排序必须包含流程中的全部节点，且不能重复")
        for index, node_id in enumerate(ordered_ids):
            by_id[node_id].sort_order = index
        await self.session.commit()
        detail = await self.flow_detail(flow_id)
        return detail.nodes

    async def move_tree_item(self, project_id: int, payload: TreeMove) -> None:
        await self._owned_project(project_id)
        if payload.parent_id is not None:
            await self._folder(project_id, payload.parent_id)
        if payload.kind == "folder":
            item = await self._folder(project_id, payload.id)
            folders = await self._folders(project_id)
            parents = {folder.id: folder.parent_id for folder in folders}
            if would_cycle(parents, item.id, payload.parent_id):
                raise HTTPException(400, "不能把目录移动到自己或它的子目录下面")
            item.parent_id = payload.parent_id
        else:
            flow = await self._flow(payload.id)
            if flow.project_id != project_id:
                raise HTTPException(404, "流程不存在")
            flow.folder_id = payload.parent_id
        await self.session.flush()
        folders = await self._folders(project_id)
        flows = await self._flows(project_id)
        siblings: list[tuple[str, int]] = [
            ("folder", folder.id) for folder in folders if folder.parent_id == payload.parent_id
        ]
        siblings.extend(("flow", flow.id) for flow in flows if flow.folder_id == payload.parent_id)
        order_of = {("folder", folder.id): (folder.sort_order, folder.id) for folder in folders}
        order_of.update({("flow", flow.id): (flow.sort_order, flow.id) for flow in flows})
        siblings.sort(key=lambda key: order_of[key])
        before = None
        if payload.before_kind is not None and payload.before_id is not None:
            before = (payload.before_kind, payload.before_id)
        placed = place_item(siblings, (payload.kind, payload.id), before)
        folder_by = {folder.id: folder for folder in folders}
        flow_by = {flow.id: flow for flow in flows}
        for index, (kind, item_id) in enumerate(placed):
            target = folder_by[item_id] if kind == "folder" else flow_by[item_id]
            target.sort_order = index
        await self.session.commit()

    async def flow_detail(self, flow_id: int) -> FlowDetail:
        flow = await self._flow(flow_id)
        entries = await self._entries(flow_id)
        viewed = [await self._entry_out(item) for item in entries]
        nodes = await self._nodes(flow_id)
        grouped: list[NodeOut] = []
        for node in nodes:
            prompts = [item for item in viewed if item.node_id == node.id]
            prompts.sort(key=lambda item: (item.sort_order, item.id))
            grouped.append(
                NodeOut(
                    id=node.id,
                    flow_id=node.flow_id,
                    name=node.name,
                    sort_order=node.sort_order,
                    prompts=prompts,
                )
            )
        return FlowDetail(
            flow=self._flow_out(flow),
            entries=viewed,
            nodes=grouped,
            copy_note=COPY_NOTE,
        )

    async def duplicate_flow(self, flow_id: int) -> FlowOut:
        source = await self._flow(flow_id)
        copy = PromptFlow(
            project_id=source.project_id,
            folder_id=source.folder_id,
            name=f"{source.name}（副本）"[:200],
            description=source.description,
            category=source.category,
            tags=list(_tags(source.tags)),
            status=source.status,
            sort_order=source.sort_order + 1,
        )
        self.session.add(copy)
        await self.session.flush()
        node_map: dict[int, int] = {}
        for node in await self._nodes(flow_id):
            copied_node = PromptFlowNode(flow_id=copy.id, name=node.name, sort_order=node.sort_order)
            self.session.add(copied_node)
            await self.session.flush()
            node_map[node.id] = copied_node.id
        for entry in await self._entries(flow_id):
            copied = PromptFlowEntry(
                flow_id=copy.id,
                node_id=node_map.get(entry.node_id) if entry.node_id is not None else None,
                title=entry.title,
                body=entry.body,
                category=entry.category,
                tags=list(_tags(entry.tags)),
                source="flow_copy",
                source_item_id=entry.source_item_id,
                source_flow_id=source.id,
                note=entry.note,
                sort_order=entry.sort_order,
            )
            self.session.add(copied)
            await self.session.flush()
            if copied.node_id is None:
                await self._bind_entry_node(copy.id, copied, None)
            await snapshot_entry(self.session, copied, library_version_no=1)
        await self.session.commit()
        await self.session.refresh(copy)
        return self._flow_out(copy)

    async def _next_sort(self, flow_id: int) -> int:
        entries = await self._entries(flow_id)
        if not entries:
            return 0
        return max(item.sort_order for item in entries) + 1

    async def add_entry(self, flow_id: int, payload: EntryWrite) -> EntryOut:
        flow = await self._flow(flow_id)
        if not payload.title.strip():
            raise HTTPException(400, "标题不能为空")
        library = PromptItem(
            user_id=self.user_id,
            title=payload.title.strip(),
            body=payload.body,
            category=payload.category,
            tags=list(payload.tags),
            enabled=True,
            pinned=False,
            sort_order=0,
            project_id=flow.project_id,
        )
        self.session.add(library)
        await self.session.flush()
        library_version = await snapshot_item(self.session, library)
        item = PromptFlowEntry(
            flow_id=flow_id,
            title=library.title,
            body=library.body,
            category=library.category,
            tags=list(payload.tags),
            source=payload.source,
            source_item_id=library.id,
            note=payload.note,
            sort_order=await self._next_sort(flow_id),
        )
        self.session.add(item)
        await self._bind_entry_node(flow_id, item, payload.node_id)
        await self.session.flush()
        await snapshot_entry(self.session, item, library_version_no=library_version)
        await self.session.commit()
        await self.session.refresh(item)
        return await self._entry_out(item)

    async def update_entry(self, entry_id: int, payload: EntryPatch) -> EntryOut:
        item = await self.session.get(PromptFlowEntry, entry_id)
        if item is None:
            raise HTTPException(404, "流程中的 Prompt 不存在")
        await self._flow(item.flow_id)
        data = payload.model_dump(exclude_unset=True)
        if "title" in data and data["title"] is not None:
            data["title"] = data["title"].strip()
        content_keys = {"title", "body", "category", "tags"}
        library_version = None
        if item.source_item_id is not None and content_keys & data.keys():
            library = await self.session.get(PromptItem, item.source_item_id)
            if library is None or library.user_id != self.user_id:
                raise HTTPException(404, "引用的库 Prompt 不存在")
            for key in content_keys & data.keys():
                setattr(library, key, data[key])
            library_version = await snapshot_item(self.session, library)
            item.title = library.title
            item.body = library.body
            item.category = library.category
            item.tags = list(_tags(library.tags))
        for key, value in data.items():
            if key not in content_keys or item.source_item_id is None:
                setattr(item, key, value)
        if content_keys & data.keys() or "note" in data:
            await snapshot_entry(self.session, item, library_version_no=library_version)
        await self.session.commit()
        await self.session.refresh(item)
        return await self._entry_out(item)

    async def delete_entry(self, entry_id: int) -> None:
        item = await self.session.get(PromptFlowEntry, entry_id)
        if item is None:
            raise HTTPException(404, "流程中的 Prompt 不存在")
        await self._flow(item.flow_id)
        await self.session.delete(item)
        await self.session.commit()

    async def reorder_entries(self, flow_id: int, ordered_ids: list[int]) -> list[EntryOut]:
        await self._flow(flow_id)
        entries = await self._entries(flow_id)
        by_id = {item.id: item for item in entries}
        if set(ordered_ids) != set(by_id) or len(ordered_ids) != len(by_id):
            raise HTTPException(400, "排序必须包含流程中的全部 Prompt，且不能重复")
        for index, entry_id in enumerate(ordered_ids):
            by_id[entry_id].sort_order = index
        await self.session.commit()
        refreshed = await self._entries(flow_id)
        return [await self._entry_out(item) for item in refreshed]

    async def attach_library(self, flow_id: int, item_ids: list[int], node_id: int | None = None) -> AttachResult:
        flow = await self._flow(flow_id)
        if node_id is not None:
            await self._node(flow_id, node_id)
        existing = await self._entries(flow_id)
        linked = {item.source_item_id for item in existing if item.source_item_id is not None}
        added: list[EntryOut] = []
        skipped: list[int] = []
        sort_order = await self._next_sort(flow_id)
        for item_id in dict.fromkeys(item_ids):
            if item_id in linked:
                skipped.append(item_id)
                continue
            library_item = await self.session.get(PromptItem, item_id)
            if library_item is None or library_item.user_id != self.user_id:
                raise HTTPException(404, f"库中的 Prompt {item_id} 不存在")
            if library_item.project_id is None:
                library_item.project_id = flow.project_id
            entry = PromptFlowEntry(
                flow_id=flow_id,
                title=(library_item.title or "未命名")[:200],
                body=library_item.body,
                category=(library_item.category or None)[:100] if library_item.category else None,
                tags=list(_tags(library_item.tags)),
                source="library",
                source_item_id=library_item.id,
                sort_order=sort_order,
            )
            sort_order += 1
            linked.add(item_id)
            self.session.add(entry)
            await self._bind_entry_node(flow_id, entry, node_id)
            await self.session.flush()
            await snapshot_entry(self.session, entry, library_version_no=1)
            await self.session.refresh(entry)
            added.append(await self._entry_out(entry))
        await self.session.commit()
        return AttachResult(added=added, skipped_ids=skipped, copy_note=COPY_NOTE)

    def _meta_from_text(self, text: str, body_fallback: str) -> MetaOut:
        parsed = parse_generation(text)
        body = str(parsed["body"] or body_fallback).strip() or body_fallback
        title = str(parsed["title"]).strip() or clip(body, 24) or "未命名 Prompt"
        category = str(parsed["category"]).strip() or None
        return MetaOut(
            title=title[:200],
            body=body,
            category=category,
            tags=list(parsed["tags"]),
            explanation=str(parsed["explanation"]),
        )

    async def suggest_meta(self, payload: SuggestMetaBody) -> MetaOut:
        text = await self.llm.run_completion(
            _META_SYSTEM,
            f"类型：{payload.kind}\n原文：{payload.source or '无'}\n正文：\n{payload.body}",
            provider_id=payload.provider_id,
        )
        meta = self._meta_from_text(text, payload.body)
        meta.body = payload.body
        if not meta.title.strip():
            raise HTTPException(502, "模型没有生成标题，请重试")
        return meta

    async def generate(self, payload: GenerateBody) -> MetaOut:
        user = (
            f"操作：{payload.kind}\n"
            f"期望分类：{payload.category or '不限'}\n"
            f"期望标签：{', '.join(payload.tags) or '不限'}\n"
            f"补充要求：{payload.instruction or '无'}\n"
            f"输入：\n{payload.source}"
        )
        text = await self.llm.run_completion(_GEN_SYSTEM, user, provider_id=payload.provider_id)
        meta = self._meta_from_text(text, payload.source)
        record = PromptGenerationRecord(
            user_id=self.user_id,
            project_id=payload.project_id,
            flow_id=payload.flow_id,
            kind=payload.kind,
            title=meta.title,
            body=meta.body,
            category=meta.category,
            tags=list(meta.tags),
            explanation=meta.explanation,
            prompt_input=payload.source,
            saved_to="none",
        )
        self.session.add(record)
        await self.session.commit()
        await self.session.refresh(record)
        meta.record_id = record.id
        return meta

    async def save_prompt(self, payload: SavePromptBody) -> SaveResult:
        title = payload.title.strip()
        if not title:
            raise HTTPException(400, "保存时必须带上标题")
        flow: PromptFlow | None = None
        if payload.destination in {"flow", "both", "draft"} and payload.destination != "draft":
            if payload.flow_id is None:
                raise HTTPException(400, "存入流程前要先选中一个流程")
            flow = await self._flow(payload.flow_id)
        library_id: int | None = None
        entry_id: int | None = None
        project_id = flow.project_id if flow else payload.project_id
        if project_id is not None and flow is None:
            await self._owned_project(project_id)
        if payload.destination in {"library", "flow", "both"}:
            library_item = PromptItem(
                user_id=self.user_id,
                title=title,
                body=payload.body,
                category=payload.category,
                tags=list(payload.tags),
                enabled=True,
                pinned=False,
                sort_order=0,
                project_id=project_id,
            )
            self.session.add(library_item)
            await self.session.flush()
            await snapshot_item(self.session, library_item)
            library_id = library_item.id
        if payload.destination in {"flow", "both"} and flow is not None:
            entry = PromptFlowEntry(
                flow_id=flow.id,
                title=title,
                body=payload.body,
                category=payload.category,
                tags=list(payload.tags),
                source="ai",
                source_item_id=library_id,
                note=payload.explanation,
                sort_order=await self._next_sort(flow.id),
            )
            self.session.add(entry)
            await self._bind_entry_node(flow.id, entry, payload.node_id)
            await self.session.flush()
            await snapshot_entry(self.session, entry, library_version_no=1)
            entry_id = entry.id
        record = PromptGenerationRecord(
            user_id=self.user_id,
            project_id=flow.project_id if flow else payload.project_id,
            flow_id=flow.id if flow else payload.flow_id,
            kind=payload.kind,
            title=title,
            body=payload.body,
            category=payload.category,
            tags=list(payload.tags),
            explanation=payload.explanation,
            prompt_input=payload.source_text,
            saved_to=payload.destination,
            library_item_id=library_id,
            entry_id=entry_id,
        )
        self.session.add(record)
        await self.session.commit()
        await self.session.refresh(record)
        return SaveResult(
            destination=payload.destination,
            library_item_id=library_id,
            entry_id=entry_id,
            record_id=record.id,
            title=title,
        )

    async def summarize(self, project_id: int, folder_id: int | None, payload: SummarizeBody) -> SummaryOut:
        await self._owned_project(project_id)
        folders = await self._folders(project_id)
        parents = {item.id: item.parent_id for item in folders}
        names = {item.id: item.name for item in folders}
        if folder_id is not None:
            await self._folder(project_id, folder_id)
        scope = subtree_ids(parents, folder_id)
        flows = [item for item in await self._flows(project_id) if item.folder_id in scope]
        blocks: list[str] = []
        for flow in flows:
            where = "项目根目录" if flow.folder_id is None else names.get(flow.folder_id, "目录")
            blocks.append(
                f"流程：{flow.name}\n位置：{where}\n分类：{flow.category or '无'}\n"
                f"标签：{', '.join(_tags(flow.tags)) or '无'}\n说明：{clip(flow.description or '', 300)}"
            )
            for entry in await self._entries(flow.id):
                viewed = await self._entry_out(entry)
                blocks.append(
                    f"Prompt：{viewed.title}\n来源：{viewed.source}\n分类：{viewed.category or '无'}\n"
                    f"标签：{', '.join(viewed.tags) or '无'}\n正文：{clip(viewed.body, 500)}"
                )
        if not blocks:
            raise HTTPException(400, "当前目录没有可总结的流程或 Prompt")
        digest, truncated = build_summary_digest(blocks)
        if truncated:
            digest += "\n\n（内容较多，以上是截断后的摘录，请基于摘录总结，并说明可能不完整。）"
        try:
            content = await self.llm.run_completion(
                _SUMMARY_SYSTEM,
                digest,
                provider_id=payload.provider_id,
            )
        except HTTPException:
            raise
        except Exception as exc:  # noqa: BLE001
            raise HTTPException(502, f"目录总结失败，请重试。{exc}") from exc
        if not content.strip():
            raise HTTPException(502, "模型没有返回总结，请重试")
        record = PromptDirectorySummary(
            user_id=self.user_id,
            project_id=project_id,
            folder_id=folder_id,
            content=content.strip(),
            truncated=truncated,
        )
        self.session.add(record)
        await self.session.flush()
        suggestions = [
            item for item in parse_suggestions(content) if item["title"] != "无"
        ]
        rows: list[PromptSummarySuggestion] = []
        for item in suggestions:
            row = PromptSummarySuggestion(
                summary_id=record.id,
                title=item["title"],
                action=item["action"],
                detail=item["detail"],
                status="pending",
            )
            self.session.add(row)
            rows.append(row)
        await self.session.commit()
        await self.session.refresh(record)
        for row in rows:
            await self.session.refresh(row)
        return SummaryOut(
            id=record.id,
            project_id=record.project_id,
            folder_id=record.folder_id,
            content=record.content,
            created_at=record.created_at,
            truncated=bool(record.truncated),
            suggestions=[
                SuggestionOut(
                    id=row.id,
                    summary_id=row.summary_id,
                    title=row.title,
                    action=row.action,
                    detail=row.detail,
                    status=row.status,
                )
                for row in rows
            ],
        )

    async def context_text(self, flow_id: int) -> str:
        await self._flow(flow_id)
        entries = await self._entries(flow_id)
        rows = []
        seen: set[int] = set()
        for node in await self._nodes(flow_id):
            prompts = [item for item in entries if item.node_id == node.id]
            prompts.sort(key=lambda item: (item.sort_order, item.id))
            for entry in prompts:
                viewed = await self._entry_out(entry)
                rows.append(
                    {"node": node.name, "title": viewed.title, "category": viewed.category, "body": viewed.body}
                )
                seen.add(entry.id)
        for entry in entries:
            if entry.id in seen:
                continue
            viewed = await self._entry_out(entry)
            rows.append({"title": viewed.title, "category": viewed.category, "body": viewed.body})
        return build_flow_context(rows)

    async def get_context(self) -> WorkContextOut:
        row = await self.session.get(PromptWorkContext, self.user_id)
        if row is None or row.flow_id is None:
            return WorkContextOut()
        try:
            flow = await self._flow(row.flow_id)
        except HTTPException:
            return WorkContextOut()
        project = await self._owned_project(flow.project_id)
        return WorkContextOut(
            project_id=project.id,
            flow_id=flow.id,
            project_name=project.name,
            flow_name=flow.name,
        )

    async def set_context(self, payload: WorkContextIn) -> WorkContextOut:
        if payload.flow_id is not None:
            flow = await self._flow(payload.flow_id)
            payload = WorkContextIn(project_id=flow.project_id, flow_id=flow.id)
        elif payload.project_id is not None:
            await self._owned_project(payload.project_id)
        row = await self.session.get(PromptWorkContext, self.user_id)
        if row is None:
            row = PromptWorkContext(user_id=self.user_id)
            self.session.add(row)
        row.project_id = payload.project_id
        row.flow_id = payload.flow_id
        await self.session.commit()
        return await self.get_context()

    async def recommend(self, flow_id: int) -> RecommendationOut:
        await self._flow(flow_id)
        flow_rows = []
        for entry in await self._entries(flow_id):
            viewed = await self._entry_out(entry)
            flow_rows.append(
                {
                    "item_id": viewed.source_item_id,
                    "title": viewed.title,
                    "body": viewed.body,
                    "category": viewed.category,
                    "tags": viewed.tags,
                }
            )
        library = await self.session.execute(
            select(PromptItem).where(PromptItem.user_id == self.user_id, PromptItem.enabled.is_(True))
        )
        library_rows = [
            {
                "id": item.id,
                "title": item.title,
                "body": item.body,
                "category": item.category,
                "tags": _tags(item.tags),
            }
            for item in library.scalars()
        ]
        found = recommend_library(flow_rows, library_rows)
        return RecommendationOut(
            missing=[RecommendationHit(**item) for item in found["missing"]],
            similar=[
                RecommendationHit(**{key: value for key, value in item.items() if key != "score"})
                for item in found["similar"]
            ],
        )

    async def entry_versions(self, entry_id: int) -> list[VersionOut]:
        entry = await self.session.get(PromptFlowEntry, entry_id)
        if entry is None:
            raise HTTPException(404, "流程中的 Prompt 不存在")
        await self._flow(entry.flow_id)
        result = await self.session.execute(
            select(PromptFlowEntryVersion)
            .where(PromptFlowEntryVersion.entry_id == entry_id)
            .order_by(PromptFlowEntryVersion.version_no.desc())
        )
        return [
            VersionOut(
                version_no=row.version_no,
                title=row.title,
                body=row.body,
                category=row.category,
                tags=_tags(row.tags),
                created_at=row.created_at,
            )
            for row in result.scalars()
        ]

    async def item_versions(self, item_id: int) -> list[VersionOut]:
        item = await self.session.get(PromptItem, item_id)
        if item is None or item.user_id != self.user_id:
            raise HTTPException(404, "Prompt 不存在")
        result = await self.session.execute(
            select(PromptItemVersion)
            .where(PromptItemVersion.item_id == item_id)
            .order_by(PromptItemVersion.version_no.desc())
        )
        return [
            VersionOut(
                version_no=row.version_no,
                title=row.title,
                body=row.body,
                category=row.category,
                tags=_tags(row.tags),
                created_at=row.created_at,
            )
            for row in result.scalars()
        ]

    async def accept_suggestion(self, suggestion_id: int, *, accept: bool) -> SuggestionOut:
        row = await self.session.get(PromptSummarySuggestion, suggestion_id)
        if row is None:
            raise HTTPException(404, "建议不存在")
        summary = await self.session.get(PromptDirectorySummary, row.summary_id)
        if summary is None or summary.user_id != self.user_id:
            raise HTTPException(404, "建议不存在")
        if not accept:
            row.status = "dismissed"
            await self.session.commit()
            await self.session.refresh(row)
            return SuggestionOut(
                id=row.id,
                summary_id=row.summary_id,
                title=row.title,
                action=row.action,
                detail=row.detail,
                status=row.status,
            )
        target = await self.session.execute(
            select(PromptFlowEntry)
            .join(PromptFlow, PromptFlow.id == PromptFlowEntry.flow_id)
            .where(PromptFlow.project_id == summary.project_id, PromptFlowEntry.title == row.title)
        )
        entry = target.scalars().first()
        library = None
        if entry is not None and entry.source_item_id is not None:
            library = await self.session.get(PromptItem, entry.source_item_id)
        if library is None:
            found = await self.session.execute(
                select(PromptItem).where(PromptItem.user_id == self.user_id, PromptItem.title == row.title)
            )
            library = found.scalars().first()
        if library is None and entry is None:
            raise HTTPException(404, "没有找到建议对应的 Prompt")
        if row.action == "补分类" and library is not None:
            library.category = row.detail
            await snapshot_item(self.session, library)
        elif row.action == "补标签" and library is not None:
            tags = _tags(library.tags)
            if row.detail not in tags:
                tags.append(row.detail)
            library.tags = tags
            await snapshot_item(self.session, library)
        elif row.action == "合并" and entry is not None:
            entry.note = f"建议合并：{row.detail}"
            await snapshot_entry(self.session, entry)
        elif library is None:
            raise HTTPException(400, "这条建议需要库中的原文，当前 Prompt 还没有引用")
        row.status = "accepted"
        await self.session.commit()
        await self.session.refresh(row)
        return SuggestionOut(
            id=row.id,
            summary_id=row.summary_id,
            title=row.title,
            action=row.action,
            detail=row.detail,
            status=row.status,
        )
