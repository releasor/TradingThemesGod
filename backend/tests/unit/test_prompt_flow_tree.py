"""项目目录树与生成结果解析。"""

from app.services.prompt_flow_tree import (
    build_summary_digest,
    descendant_ids,
    parse_generation,
    subtree_ids,
    would_cycle,
)


def test_move_under_self_or_descendant_is_a_cycle():
    parents = {1: None, 2: 1, 3: 2}
    assert would_cycle(parents, 1, 1) is True
    assert would_cycle(parents, 1, 3) is True
    assert would_cycle(parents, 2, 1) is False
    assert would_cycle(parents, 3, None) is False


def test_descendants_cover_every_nested_level():
    parents = {1: None, 2: 1, 3: 2, 4: 1, 9: None}
    assert descendant_ids(parents, 1) == {2, 3, 4}
    assert subtree_ids(parents, 1) == {1, 2, 3, 4}
    assert None in subtree_ids(parents, None)
    assert 9 in subtree_ids(parents, None)


def test_digest_stops_at_the_limit_and_marks_truncation():
    text, truncated = build_summary_digest(["甲" * 50, "乙" * 50], limit=80)
    assert truncated is True
    assert "甲" in text
    assert len(text) <= 80


def test_parse_generation_keeps_title_with_body():
    parsed = parse_generation(
        "标题：发布邮件\n分类：写作\n标签：邮件, 发布\n说明：更短\n正文：\n请写一封发布邮件。"
    )
    assert parsed["title"] == "发布邮件"
    assert parsed["category"] == "写作"
    assert parsed["tags"] == ["邮件", "发布"]
    assert parsed["body"] == "请写一封发布邮件。"
    assert parsed["explanation"] == "更短"


def test_parse_generation_never_returns_an_empty_title():
    parsed = parse_generation("请把这段需求写成可复用的 Prompt。")
    assert parsed["title"]
    assert parsed["body"]


def test_flow_context_includes_title_and_clipped_body():
    from app.services.prompt_flow_tree import build_flow_context

    text = build_flow_context(
        [{"title": "发布邮件", "category": "写作", "body": "甲" * 500}],
        body_limit=40,
        total_limit=200,
    )
    assert "发布邮件" in text
    assert "甲" * 40 in text
    assert "甲" * 41 not in text
    with_node = build_flow_context([{"node": "写邮件", "title": "发布邮件", "category": "写作", "body": "正文"}])
    assert "节点：写邮件" in with_node


def test_suggestions_only_keep_known_actions():
    from app.services.prompt_flow_tree import parse_suggestions

    found = parse_suggestions("说明\n- 发布邮件｜补分类｜写作\n- 随便｜删除｜不行\n- 周报｜补标签｜汇报")
    assert [item["action"] for item in found] == ["补分类", "补标签"]


def test_place_item_moves_before_or_appends():
    from app.services.prompt_flow_tree import place_item

    items = [("folder", 1), ("flow", 2), ("folder", 3)]
    assert place_item(items, ("flow", 2), ("folder", 1)) == [("flow", 2), ("folder", 1), ("folder", 3)]
    assert place_item(items, ("folder", 1), None) == [("flow", 2), ("folder", 3), ("folder", 1)]
    assert place_item(items, ("flow", 9), ("folder", 3)) == [
        ("folder", 1),
        ("flow", 2),
        ("flow", 9),
        ("folder", 3),
    ]


def test_recommend_splits_missing_and_similar():
    from app.services.prompt_flow_tree import recommend_library

    result = recommend_library(
        [{"item_id": 1, "title": "发布邮件", "body": "写一封发布说明", "category": "写作", "tags": ["邮件"]}],
        [
            {"id": 1, "title": "已加入", "body": "写一封发布说明", "category": "写作", "tags": ["邮件"]},
            {"id": 2, "title": "另一封邮件", "body": "通知客户", "category": "写作", "tags": []},
            {"id": 3, "title": "发布说明草稿", "body": "写一封发布说明给客户", "category": "其他", "tags": []},
        ],
    )
    assert [item["id"] for item in result["missing"]] == [2]
    assert result["similar"][0]["id"] == 3
