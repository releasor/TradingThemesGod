"""项目目录树的纯函数：防环、后代收集、总结摘录、生成结果解析。"""

from __future__ import annotations


TreeKey = tuple[str, int]


def place_item(items: list[TreeKey], moving: TreeKey, before: TreeKey | None) -> list[TreeKey]:
    """把 moving 插到 before 前面。before 为空或不在列表中时放到末尾。"""
    rest = [item for item in items if item != moving]
    if before is None or before not in rest:
        return [*rest, moving]
    index = rest.index(before)
    return [*rest[:index], moving, *rest[index:]]


def would_cycle(parents: dict[int, int | None], node_id: int, new_parent_id: int | None) -> bool:
    """把 node 挂到 new_parent 下是否会形成环。"""
    if new_parent_id is None:
        return False
    if new_parent_id == node_id:
        return True
    seen: set[int] = set()
    cursor: int | None = new_parent_id
    while cursor is not None:
        if cursor == node_id or cursor in seen:
            return True
        seen.add(cursor)
        cursor = parents.get(cursor)
    return False


def descendant_ids(parents: dict[int, int | None], root_id: int) -> set[int]:
    children: dict[int | None, list[int]] = {}
    for folder_id, parent_id in parents.items():
        children.setdefault(parent_id, []).append(folder_id)
    found: set[int] = set()
    stack = list(children.get(root_id, []))
    while stack:
        current = stack.pop()
        if current in found:
            continue
        found.add(current)
        stack.extend(children.get(current, []))
    return found


def subtree_ids(parents: dict[int, int | None], root_id: int | None) -> set[int | None]:
    """root_id 为 None 时表示整个项目（所有目录）。"""
    if root_id is None:
        return {None, *parents.keys()}
    return {root_id, *descendant_ids(parents, root_id)}


def clip(text: str, limit: int) -> str:
    value = (text or "").strip()
    if len(value) <= limit:
        return value
    return value[:limit] + "…"


def build_summary_digest(blocks: list[str], *, limit: int = 12000) -> tuple[str, bool]:
    parts: list[str] = []
    used = 0
    truncated = False
    for block in blocks:
        piece = block.strip()
        if not piece:
            continue
        if used + len(piece) + 2 > limit:
            room = limit - used
            if room > 80:
                parts.append(clip(piece, room))
            truncated = True
            break
        parts.append(piece)
        used += len(piece) + 2
    return "\n\n".join(parts), truncated


def parse_generation(text: str) -> dict[str, str | list[str]]:
    """解析「标题/分类/标签/说明/正文」结构。缺标题时用正文首行兜底，不允许空标题。"""
    raw = (text or "").strip()
    fields = {"标题": "", "分类": "", "标签": "", "说明": "", "正文": ""}
    current: str | None = None
    bucket: list[str] = []

    def flush() -> None:
        if current is None:
            return
        fields[current] = "\n".join(bucket).strip()

    for line in raw.splitlines():
        matched = None
        for key in fields:
            prefix = f"{key}："
            prefix_ascii = f"{key}:"
            if line.startswith(prefix):
                matched = (key, line[len(prefix) :])
                break
            if line.startswith(prefix_ascii):
                matched = (key, line[len(prefix_ascii) :])
                break
        if matched:
            flush()
            current = matched[0]
            bucket = [matched[1]]
            continue
        if current is None:
            current = "正文"
            bucket = [line]
        else:
            bucket.append(line)
    flush()

    body = fields["正文"].strip() or raw
    title = fields["标题"].strip()
    if not title:
        first = next((line.strip() for line in body.splitlines() if line.strip()), "")
        title = clip(first, 24) or "未命名 Prompt"
    tags = [part.strip() for part in fields["标签"].replace("，", ",").split(",") if part.strip()]
    return {
        "title": title[:200],
        "category": fields["分类"].strip()[:100],
        "tags": tags[:8],
        "explanation": fields["说明"].strip(),
        "body": body.strip(),
    }


def content_tuple(title: str, body: str, category: str | None, tags: list[str]) -> tuple:
    return (
        (title or "").strip(),
        (body or "").strip(),
        (category or "").strip(),
        tuple(sorted(tag.strip() for tag in tags if tag and tag.strip())),
    )


def build_flow_context(rows: list[dict], *, body_limit: int = 400, total_limit: int = 4000) -> str:
    """把流程里已有 Prompt 的标题和截断正文收成一段上下文。"""
    blocks: list[str] = []
    used = 0
    for row in rows:
        body = clip(str(row.get("body") or ""), body_limit)
        node = str(row.get("node") or "").strip()
        head = f"节点：{node}\n" if node else ""
        block = f"{head}标题：{row.get('title') or '未命名'}\n分类：{row.get('category') or '无'}\n正文：{body}"
        if used + len(block) > total_limit:
            break
        blocks.append(block)
        used += len(block) + 2
    return "\n\n".join(blocks)


def parse_suggestions(text: str) -> list[dict[str, str]]:
    found: list[dict[str, str]] = []
    for line in (text or "").splitlines():
        raw = line.strip()
        if raw.startswith("-"):
            raw = raw[1:].strip()
        if "｜" not in raw and "|" not in raw:
            continue
        parts = [part.strip() for part in raw.replace("|", "｜").split("｜")]
        if len(parts) < 3 or parts[1] not in {"补分类", "补标签", "合并"}:
            continue
        found.append({"title": parts[0][:200], "action": parts[1], "detail": parts[2][:500]})
    return found[:20]


def _tokens(text: str) -> set[str]:
    import re

    parts = {part for part in re.split(r"[\s,，。；;、/|]+", (text or "").lower()) if len(part) >= 2}
    compact = re.sub(r"\s+", "", text or "")
    for index in range(max(0, len(compact) - 1)):
        piece = compact[index : index + 2]
        if re.search(r"[\u4e00-\u9fff]", piece):
            parts.add(piece)
    return parts


def recommend_library(flow_rows: list[dict], library_rows: list[dict]) -> dict[str, list[dict]]:
    """相似：标题或正文用词重合。缺失：分类或标签与流程相同但还没引用。"""
    linked = {row.get("item_id") for row in flow_rows if row.get("item_id")}
    flow_tokens: set[str] = set()
    flow_categories = {row.get("category") for row in flow_rows if row.get("category")}
    flow_tags: set[str] = set()
    for row in flow_rows:
        flow_tokens |= _tokens(f"{row.get('title') or ''} {(row.get('body') or '')[:200]}")
        flow_tags.update(tag for tag in (row.get("tags") or []) if tag)
    missing: list[dict] = []
    similar: list[dict] = []
    for item in library_rows:
        if item.get("id") in linked:
            continue
        tags = {tag for tag in (item.get("tags") or []) if tag}
        same_category = bool(item.get("category") and item.get("category") in flow_categories)
        same_tag = bool(tags & flow_tags)
        overlap = _tokens(f"{item.get('title') or ''} {(item.get('body') or '')[:200]}") & flow_tokens
        base = {
            "id": item.get("id"),
            "title": item.get("title") or "",
            "category": item.get("category"),
            "tags": list(tags),
        }
        if same_category or same_tag:
            reason = "分类与流程相同" if same_category else "标签与流程相同"
            missing.append({**base, "reason": reason})
        elif len(overlap) >= 2 or any(len(token) >= 4 for token in overlap):
            similar.append({**base, "reason": "用词与流程中的 Prompt 相近", "score": len(overlap)})
    similar.sort(key=lambda row: row.get("score") or 0, reverse=True)
    return {"missing": missing[:12], "similar": similar[:12]}
