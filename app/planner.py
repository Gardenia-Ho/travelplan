"""Itinerary generation: calls Claude, or returns a demo plan in mock mode."""

import os
from datetime import timedelta

import anthropic

from .models import Activity, DayPlan, Itinerary, TripRequest

MODEL = os.environ.get("TRAVELPLAN_MODEL", "claude-opus-5-5")

SYSTEM_PROMPT = """你是一位经验丰富的旅行规划师。根据用户给出的目的地、日期、人数和兴趣，规划一份按天安排的行程。

要求：
- 每天安排 3 到 6 个活动，时间按先后排列，留出用餐、交通和休息的时间。
- 同一天的地点尽量在同一片区域，避免来回折返。
- 结合人数调整安排，例如多人出行适合包车或预订大桌餐厅。
- 优先安排与用户兴趣相关的活动，但保持节奏合理，不要排得太满。
- 地点写具体名称。不确定营业时间或是否需要预约时，在说明里提醒用户出发前核实。
- 全部用简体中文回答。"""


class PlannerError(Exception):
    """Raised when an itinerary can't be generated."""


def is_mock_mode() -> bool:
    return os.environ.get("TRAVELPLAN_MOCK", "").strip().lower() in {"1", "true", "yes"}


def build_user_prompt(req: TripRequest) -> str:
    interests = "、".join(req.interests) if req.interests else "没有特别偏好"
    return (
        f"目的地：{req.destination}\n"
        f"日期：{req.start_date.isoformat()} 至 {req.end_date.isoformat()}，共 {req.num_days} 天\n"
        f"人数：{req.travelers} 人\n"
        f"兴趣：{interests}\n\n"
        f"请生成第 1 天到第 {req.num_days} 天的完整行程。"
    )


def generate_itinerary(req: TripRequest) -> Itinerary:
    if is_mock_mode():
        return mock_itinerary(req)

    client = anthropic.Anthropic()
    try:
        response = client.beta.messages.parse(
            model=MODEL,
            max_tokens=16000,
            system=SYSTEM_PROMPT,
            messages=[{"role": "user", "content": build_user_prompt(req)}],
            output_config={"effort": "medium"},
            output_format=Itinerary,
            # If a safety classifier declines, retry on Anthropic's recommended fallback model.
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
        )
    except anthropic.AuthenticationError as e:
        raise PlannerError("没有可用的 Anthropic 凭据，请设置 ANTHROPIC_API_KEY 或运行 ant auth login") from e
    except anthropic.RateLimitError as e:
        raise PlannerError("请求太频繁，请稍后再试") from e
    except anthropic.APIStatusError as e:
        raise PlannerError(f"模型服务返回错误（{e.status_code}）") from e
    except anthropic.APIConnectionError as e:
        raise PlannerError("连不上模型服务，请检查网络") from e
    except ValueError as e:  # includes pydantic.ValidationError and JSON decode errors
        raise PlannerError("模型返回的行程格式不完整，请重试") from e

    if response.stop_reason == "refusal":
        raise PlannerError("这个请求没有生成行程，请换个描述再试")
    if response.stop_reason == "max_tokens":
        raise PlannerError("行程太长没能生成完整，请缩短天数再试")

    itinerary = response.parsed_output
    if itinerary is None:
        raise PlannerError("模型返回的行程格式不完整，请重试")
    return itinerary


def mock_itinerary(req: TripRequest) -> Itinerary:
    """A fixed demo itinerary so the UI can be tried without an API key."""
    focus = req.interests[0] if req.interests else "城市漫步"
    days = []
    for i in range(req.num_days):
        d = req.start_date + timedelta(days=i)
        days.append(
            DayPlan(
                day=i + 1,
                date=d.isoformat(),
                theme=f"{req.destination}·{focus}（示例第 {i + 1} 天）",
                activities=[
                    Activity(
                        time="09:00-11:30",
                        title=f"{focus}相关的上午活动",
                        location=f"{req.destination}市中心",
                        description="这是示例数据，接入模型后会换成真实推荐。",
                        category="景点",
                    ),
                    Activity(
                        time="12:00-13:30",
                        title="当地特色午餐",
                        location=f"{req.destination}老城区",
                        description=f"适合 {req.travelers} 人用餐的本地餐厅。",
                        category="美食",
                    ),
                    Activity(
                        time="14:30-17:30",
                        title="下午自由探索",
                        location=f"{req.destination}周边",
                        description="留出弹性时间，按当天体力调整。",
                        category="休息",
                    ),
                ],
            )
        )
    return Itinerary(
        title=f"{req.destination} {req.num_days} 日游（示例）",
        summary="当前是示例模式（TRAVELPLAN_MOCK=1），行程内容是占位数据。",
        days=days,
        tips=["关闭示例模式并配置 Anthropic 凭据后，即可生成真实行程。"],
    )
