"""库条目和流程条目的版本写入。"""

from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.prompt_workbench import PromptFlowEntry, PromptFlowEntryVersion, PromptItem, PromptItemVersion
from app.services.prompt_flow_tree import content_tuple


def _tags(value: object) -> list[str]:
    if not isinstance(value, list):
        return []
    return [str(item) for item in value if str(item).strip()]


async def snapshot_item(session: AsyncSession, item: PromptItem) -> int:
    current = await session.scalar(
        select(func.max(PromptItemVersion.version_no)).where(PromptItemVersion.item_id == item.id)
    )
    version_no = int(current or 0) + 1
    session.add(
        PromptItemVersion(
            item_id=item.id,
            version_no=version_no,
            title=item.title,
            body=item.body,
            category=item.category,
            tags=list(_tags(item.tags)),
        )
    )
    return version_no


async def snapshot_entry(
    session: AsyncSession,
    entry: PromptFlowEntry,
    *,
    library_version_no: int | None = None,
) -> int:
    current = await session.scalar(
        select(func.max(PromptFlowEntryVersion.version_no)).where(
            PromptFlowEntryVersion.entry_id == entry.id
        )
    )
    version_no = int(current or 0) + 1
    session.add(
        PromptFlowEntryVersion(
            entry_id=entry.id,
            version_no=version_no,
            title=entry.title,
            body=entry.body,
            category=entry.category,
            tags=list(_tags(entry.tags)),
            source_item_id=entry.source_item_id,
            library_version_no=library_version_no,
        )
    )
    return version_no


def item_changed(before: tuple, item: PromptItem) -> bool:
    return before != content_tuple(item.title, item.body, item.category, _tags(item.tags))
