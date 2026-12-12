"""Request and response models for the travel planner."""

from datetime import date
from typing import List

from pydantic import BaseModel, Field, field_validator, model_validator

MAX_TRIP_DAYS = 14


class TripRequest(BaseModel):
    destination: str = Field(..., min_length=1, max_length=100, description="旅行目的地")
    start_date: date = Field(..., description="出发日期")
    end_date: date = Field(..., description="返回日期")
    travelers: int = Field(..., ge=1, le=20, description="人数")
    interests: List[str] = Field(default_factory=list, max_length=20, description="感兴趣的方向")

    @field_validator("destination")
    @classmethod
    def _strip_destination(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("目的地不能为空")
        return v

    @field_validator("interests")
    @classmethod
    def _clean_interests(cls, v: List[str]) -> List[str]:
        cleaned = []
        for item in v:
            item = item.strip()[:40]
            if item and item not in cleaned:
                cleaned.append(item)
        return cleaned

    @model_validator(mode="after")
    def _check_dates(self) -> "TripRequest":
        if self.end_date < self.start_date:
            raise ValueError("返回日期不能早于出发日期")
        if self.num_days > MAX_TRIP_DAYS:
            raise ValueError(f"行程最多 {MAX_TRIP_DAYS} 天")
        return self

    @property
    def num_days(self) -> int:
        return (self.end_date - self.start_date).days + 1


class Activity(BaseModel):
    time: str = Field(description="时间段，例如 09:00-11:00")
    title: str = Field(description="活动名称")
    location: str = Field(description="地点")
    description: str = Field(description="一两句话说明做什么、为什么值得去")
    category: str = Field(description="类别，例如 景点、美食、交通、购物、休息")


class DayPlan(BaseModel):
    day: int = Field(description="第几天，从 1 开始")
    date: str = Field(description="日期，YYYY-MM-DD")
    theme: str = Field(description="当天主题")
    activities: List[Activity]


class Itinerary(BaseModel):
    title: str = Field(description="行程标题")
    summary: str = Field(description="两三句话概括整个行程")
    days: List[DayPlan]
    tips: List[str] = Field(description="实用提示，例如交通、天气、预订")
