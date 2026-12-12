from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app import planner
from app.main import app
from app.models import Activity, DayPlan, Itinerary

client = TestClient(app)

VALID = {
    "destination": "京都",
    "start_date": "2027-03-01",
    "end_date": "2027-03-03",
    "travelers": 2,
    "interests": ["美食", "寺庙"],
}


@pytest.fixture
def mock_mode(monkeypatch):
    monkeypatch.setenv("TRAVELPLAN_MOCK", "1")


def test_index_serves_page():
    res = client.get("/")
    assert res.status_code == 200
    assert "TravelPlan" in res.text


def test_plan_mock_returns_one_entry_per_day(mock_mode):
    res = client.post("/api/plan", json=VALID)
    assert res.status_code == 200
    body = res.json()
    assert [d["date"] for d in body["days"]] == ["2027-03-01", "2027-03-02", "2027-03-03"]
    assert all(d["activities"] for d in body["days"])


@pytest.mark.parametrize(
    "patch",
    [
        {"destination": "   "},
        {"end_date": "2027-02-27"},
        {"end_date": "2027-03-20"},
        {"travelers": 0},
        {"travelers": 21},
    ],
)
def test_plan_rejects_bad_input(mock_mode, patch):
    res = client.post("/api/plan", json={**VALID, **patch})
    assert res.status_code == 422


def test_user_prompt_contains_trip_details():
    from app.models import TripRequest

    prompt = planner.build_user_prompt(TripRequest(**VALID))
    assert "京都" in prompt and "共 3 天" in prompt and "2 人" in prompt and "美食、寺庙" in prompt


class _FakeMessages:
    def __init__(self, response):
        self.response = response
        self.kwargs = None

    def parse(self, **kwargs):
        self.kwargs = kwargs
        return self.response


def _install_fake_client(monkeypatch, response):
    fake = _FakeMessages(response)
    monkeypatch.setattr(
        planner.anthropic, "Anthropic", lambda: SimpleNamespace(beta=SimpleNamespace(messages=fake))
    )
    return fake


def test_plan_uses_model_output(monkeypatch):
    monkeypatch.delenv("TRAVELPLAN_MOCK", raising=False)
    itinerary = Itinerary(
        title="京都三日",
        summary="s",
        days=[
            DayPlan(
                day=1,
                date="2027-03-01",
                theme="东山",
                activities=[Activity(time="09:00", title="清水寺", location="东山", description="d", category="景点")],
            )
        ],
        tips=[],
    )
    fake = _install_fake_client(
        monkeypatch, SimpleNamespace(stop_reason="end_turn", parsed_output=itinerary)
    )
    res = client.post("/api/plan", json=VALID)
    assert res.status_code == 200
    assert res.json()["title"] == "京都三日"
    assert fake.kwargs["model"] == planner.MODEL
    assert fake.kwargs["output_format"] is Itinerary


def test_plan_refusal_returns_502(monkeypatch):
    monkeypatch.delenv("TRAVELPLAN_MOCK", raising=False)
    _install_fake_client(monkeypatch, SimpleNamespace(stop_reason="refusal", parsed_output=None))
    res = client.post("/api/plan", json=VALID)
    assert res.status_code == 502
    assert "没有生成行程" in res.json()["detail"]
