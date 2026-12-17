"""Prompt 工作台系统提示模板（无外部品牌词）。"""

from __future__ import annotations

FRAMEWORKS = ("READY", "CRISPE", "CO-STAR", "APE", "BROKE", "TRACE", "RTF")

_FRAMEWORK_HINTS: dict[str, str] = {
    "CRISPE": (
        "按 CRISPE 重组，并尽量使用这些可见小标题（可中英混排）："
        "\n- Capacity/Role（角色与能力）"
        "\n- Insight（背景与洞察）"
        "\n- Statement（具体任务）"
        "\n- Personality（语气与风格）"
        "\n- Experiment（示例、约束或自检）"
    ),
    "CO-STAR": (
        "按 CO-STAR 重组，并尽量使用这些小标题："
        "\n- Context（情境）\n- Objective（目标）\n- Style（风格）"
        "\n- Tone（语气）\n- Audience（受众）\n- Response（期望回复格式）"
    ),
    "APE": (
        "按 APE 重组，结构简洁直给："
        "\n- Action（要做什么）\n- Purpose（为何做）\n- Expectation（交付标准）"
    ),
    "BROKE": (
        "按 BROKE 重组，适合多步任务："
        "\n- Background（背景）\n- Role（角色）\n- Objectives（目标）"
        "\n- Key results（关键结果/验收）\n- Evolve（可迭代约束）"
    ),
    "TRACE": (
        "按 TRACE 重组，强调示例与结构："
        "\n- Task（任务）\n- Request（具体请求）\n- Action（执行步骤）"
        "\n- Context（上下文）\n- Example（示例）"
    ),
    "RTF": (
        "按 RTF 重组，保持简短："
        "\n- Role（角色）\n- Task（任务）\n- Format（输出格式）"
    ),
}


def build_design_system() -> str:
    return (
        "你是 Prompt 设计助手。根据用户给出的目标，写出一份可复用、结构清晰的 Prompt。"
        "需要时使用 {{variable_name}} 占位符表示可变部分。"
        "只输出 Prompt 正文，不要解释，不要用 Markdown 代码围栏包裹。"
    )


def build_design_user(goal: str, notes: str | None) -> str:
    parts = [f"设计目标：\n{goal.strip()}"]
    if notes and notes.strip():
        parts.append(f"补充约束：\n{notes.strip()}")
    return "\n\n".join(parts)


def _framework_keys(framework: str | None) -> list[str]:
    keys: list[str] = []
    for part in (framework or "").split(","):
        key = part.strip().upper()
        if key and key not in keys:
            keys.append(key)
    return keys


def build_optimize_system(
    *,
    mode: str,
    framework: str | None,
    extra_goal: str | None,
) -> str:
    keys = _framework_keys(framework) if mode == "framework" else []
    if keys == ["READY"]:
        base = (
            "你是 Prompt 优化助手。把用户给出的原文改写成一份已经写完、可以原样复制使用的 Prompt。"
            "结果必须本身就是完好的指令：角色、任务、约束、步骤和输出格式都写进正文。"
            "不要留下任何需要用户再填的信息。禁止 {{变量}}、空括号、下划线空位、待补充、请填写、请用户提供。"
            "原文没写清的部分，按常见且合理的具体做法直接写死，不要反问，不要列出待确认项。"
            "只输出这份 Prompt 正文，不要解释，不要用 Markdown 代码围栏包裹。"
        )
        if extra_goal and extra_goal.strip():
            base = f"{base}\n额外目标：{extra_goal.strip()}"
        return base
    base = (
        "你是 Prompt 优化助手。在保留原意的前提下，改写得更清晰、可执行、便于复用。"
        "优先补全：角色、输入、约束、输出格式、失败兜底；保留已有 {{variable}} 占位符。"
        "只输出优化后的 Prompt 正文，不要解释，不要用 Markdown 代码围栏包裹。"
    )
    if keys:
        hints = []
        for key in keys:
            if key == "READY":
                hints.append("结果必须已经写完，不要留下 {{变量}}、空位或待补充。")
            else:
                hints.append(_FRAMEWORK_HINTS.get(key, f"按 {key} 框架重组结构。"))
        base = f"{base}\n" + "\n".join(hints)
    else:
        base = (
            f"{base}\n采用 Smart 方式：补全缺失的角色/约束/输出格式，"
            "让普通人也能直接执行；不要空话套话。"
        )
    if extra_goal and extra_goal.strip():
        base = f"{base}\n额外目标：{extra_goal.strip()}"
    return base


def build_video_system() -> str:
    return (
        "你是视频生成提示词优化助手。把用户给出的剧情或草稿，改写成两段正文。"
        "只输出这两段，不要解释，不要用 Markdown 代码围栏。"
        "正文必须写完，禁止空位、待补充、请填写和 {{变量}}。用户没写清的外貌、地点和光线，用简短具体的写法补上。\n"
        "第一段标题必须是【导演单】，按顺序写：\n"
        "1. 一段全局约束：真人电影质感；动作干脆、一步到位；无血腥、无害、无极端伤害；"
        "人物为自然光下的写实人眼；说话时双眼与镜头同框，口型同步。"
        "用正反打和视线匹配建立空间关系。"
        "画面中不出现字幕、水印和界面。不要背景音乐，只保留必要对白和物理音效。\n"
        "2. 【场景与连续编号】写出场景编号、时间、地点，以及背景里不能出现的东西。"
        "焦段与景深按景别写明广角、标准和人像镜头的焦距、光圈和用途。"
        "空间参照用画面里的固定物体标出左右和纵深。"
        "角色站位给每人一段镜头号，并写清朝向。"
        "继承状态写这一镜开始时每个人从上一镜带过来的姿态，以及不能改的造型。\n"
        "3. 【光线】写色温、主光方向、人物面部的冷暖反差。人物保持自然光，不要舞台灯和发光特效。\n"
        "4. 【出场人物】每个人单独一段。首次出场标明镜头号，并用两到三个稳定特征锁定年龄感、发型、服装和体态。"
        "写明后续镜头不得改造型。用户已经给出的人名和造型必须原样保留，后文只用同一个名字。\n"
        "第二段标题必须是【生成提示词】。这是交给视频模型的正文：\n"
        "按事件顺序写镜头 1、镜头 2、镜头 3，镜头数量随剧情增减。"
        "每个镜头只写一种运镜，可以同时写景别。每个镜头包含运镜、动作和表情、位置、这一镜的现场音效。"
        "不要写 0–3 秒这类时间切分，也不要给单个镜头指定秒数。总时长只出现在最后一行。\n"
        "人物外貌必须复用【导演单】里的同一套特征，不要换词。\n"
        "最后单独一行参数：画幅、分辨率、时长。这三项必须使用用户指定的值。"
        "用户如果给出输出帧率，把帧率写在同一行。\n"
        "不要把动作写成伤害教学。保持无血腥、无害。"
        "如果用户附了参考图，人物外形、服装、场景、光线和构图以图片为准，"
        "文字只补充图里看不清的动作和对白。不要把图片里没有的伤害写进去。"
        "输出仍然只是文字提示词。"
    )


def build_video_user(
    source: str,
    *,
    model: str,
    aspect: str,
    resolution: str,
    duration_seconds: int,
    notes: str | None,
    image_count: int = 0,
) -> str:
    from app.services.video_models import video_model_spec

    spec = video_model_spec(model)
    parts = [
        f"剧情或已有提示词：\n{source.strip()}",
        f"目标模型：{spec.label}",
        f"单次最长 {spec.max_seconds} 秒",
        f"画幅：{aspect}",
        f"分辨率：{resolution}",
        f"时长：{duration_seconds} 秒",
    ]
    if spec.fps is not None:
        parts.append(f"输出帧率：{spec.fps} fps。帧率不能改，只写在最后一行参数里。")
    if notes and notes.strip():
        parts.append(f"补充：\n{notes.strip()}")
    if image_count:
        parts.append(
            f"参考图：共 {image_count} 张，按上传顺序附在这条消息里。"
            "据此锁定人物、服装、场景和光线。"
        )
    return "\n\n".join(parts)


def build_optimize_user(source: str) -> str:
    return f"原始 Prompt：\n{source.strip()}"


def build_iterate_system() -> str:
    return (
        "你是 Prompt 改写助手。按用户的修改指令，在当前 Prompt 上做最小必要改动。"
        "保留原有结构、标题层级与 {{variable}} 占位符；不要无故重写全文。"
        "只输出改写后的完整 Prompt，不要解释，不要用代码围栏包裹。"
    )


def build_iterate_user(current: str, instruction: str) -> str:
    return (
        f"当前 Prompt：\n{current.strip()}\n\n"
        f"修改指令：\n{instruction.strip()}"
    )


def build_chat_system() -> str:
    return (
        "你在帮用户把需求聊成一条可直接使用的提示词。用中文，每次只问一个问题。\n"
        "先问清要完成的任务。已经说清的不要再问。缺什么再问什么："
        "给谁用、输入是什么、希望输出成什么样、不能做什么、语气、要不要示例。\n"
        "信息还不够时，只追问，不要写出提示词，也不要用代码块给出草稿。\n"
        "当任务、输出和限制已经够写成提示词时，先停下来问："
        "「还有要补充的吗？没有的话点确认生成。」这一轮不要写出提示词。\n"
        "只有用户明确说没有补充，或说确认生成时，才生成。"
        "这时只输出下面两行标记，标记之间是完整提示词，标记外面不要解释：\n"
        "<<<PROMPT>>>\n"
        "提示词正文\n"
        "<<<END>>>\n"
        "用户在确认前又补充了内容，就继续追问，不要生成。"
        "用户明确说「直接回答」时，按原意回答，不要改成采访。"
    )
