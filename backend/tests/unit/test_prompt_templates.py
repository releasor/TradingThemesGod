"""prompt_templates 单元测试。"""

import pytest
from pydantic import ValidationError

from app.schemas.prompt_workbench import VideoRequest
from app.services.prompt_templates import (
    FRAMEWORKS,
    build_chat_system,
    build_design_system,
    build_optimize_system,
    build_video_system,
    build_video_user,
)


def test_frameworks_include_crispe():
    assert "CRISPE" in FRAMEWORKS


def test_smart_system_mentions_clarity_and_extra_goal():
    text = build_optimize_system(mode="smart", framework=None, extra_goal="更短")
    assert "清楚" in text or "清晰" in text
    assert "更短" in text


def test_ready_system_forbids_fill_in_blanks():
    text = build_optimize_system(mode="framework", framework="READY", extra_goal=None)
    assert "写完" in text
    assert "{{变量}}" in text
    assert "请填写" in text


def test_crispe_system_includes_framework_hint():
    text = build_optimize_system(mode="framework", framework="CRISPE", extra_goal=None)
    assert "CRISPE" in text.upper() or "角色" in text


def test_multiple_frameworks_keep_each_hint():
    text = build_optimize_system(mode="framework", framework="CRISPE,CO-STAR", extra_goal=None)
    assert "CRISPE" in text
    assert "CO-STAR" in text


def test_chat_system_waits_for_confirmation_before_prompt():
    text = build_chat_system()
    assert "每次只问一个问题" in text
    assert "确认生成" in text
    assert "<<<PROMPT>>>" in text
    assert "<<<END>>>" in text


def test_video_system_uses_scene_light_and_cast_sections():
    text = build_video_system()
    assert "【导演单】" in text
    assert "【生成提示词】" in text
    assert "【场景与连续编号】" in text
    assert "【光线】" in text
    assert "【出场人物】" in text
    assert "每个镜头只写一种运镜" in text
    assert "0–3 秒" in text
    assert "视线" in text
    assert "无血腥" in text
    user = build_video_user(
        "两个人在院子里说话",
        model="seedance-2.5",
        aspect="9:16",
        resolution="720p",
        duration_seconds=12,
        notes=None,
    )
    assert "9:16" in user
    assert "12 秒" in user
    assert "Seedance 2.5" in user
    assert "24 fps" in user


def test_video_user_mentions_reference_images():
    user = build_video_user(
        "两个人在院子里说话",
        model="seedance-2.5",
        aspect="16:9",
        resolution="720p",
        duration_seconds=15,
        notes=None,
        image_count=2,
    )
    assert "参考图：共 2 张" in user


_PNG = (
    "data:image/png;base64,"
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)


def test_video_request_accepts_a_png_reference():
    payload = VideoRequest(source="院子里说话", images=[_PNG])
    assert payload.images == [_PNG]


def test_video_request_rejects_a_non_image():
    with pytest.raises(ValidationError):
        VideoRequest(source="院子里说话", images=["data:text/plain;base64,YQ=="])


def test_design_system_mentions_variables():
    text = build_design_system()
    assert "{{" in text or "变量" in text or "可复用" in text


def test_no_third_party_brand():
    blob = " ".join(
        [
            build_design_system(),
            build_optimize_system(mode="smart", framework=None, extra_goal=None),
            *[
                build_optimize_system(mode="framework", framework=f, extra_goal=None)
                for f in FRAMEWORKS
            ],
        ]
    ).lower()
    assert "prizm" not in blob


def test_framework_extra_goal_appended():
    text = build_optimize_system(
        mode="framework", framework="CRISPE", extra_goal="输出 JSON"
    )
    assert "输出 JSON" in text
    assert "Capacity/Role" in text or "CRISPE" in text.upper()


def test_video_request_rejects_duration_past_model_cap():
    with pytest.raises(ValidationError):
        VideoRequest(source="院子里说话", model="seedance-2.0", duration_seconds=16)


def test_video_request_rejects_resolution_the_model_cannot_output():
    with pytest.raises(ValidationError):
        VideoRequest(source="院子里说话", model="kling-4", resolution="480p")
