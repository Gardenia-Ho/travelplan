# TravelPlan

输入目的地、日期、人数和兴趣，自动生成按天安排的旅行行程。

这是第一版（MVP）：一个网页表单 + 一个后端接口，行程由 Claude 生成。

## 技术栈

- 后端：Python 3.10+、FastAPI
- 前端：纯 HTML / CSS / JavaScript，不需要构建步骤
- 行程生成：Anthropic Python SDK，默认模型 `claude-opus-5-5`，用结构化输出直接拿到行程 JSON

## 本地运行

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

配置模型凭据，二选一：

```bash
ant auth login                      # 用 Claude Console 账号在浏览器里登录，SDK 会自动读取
# 或者
export ANTHROPIC_API_KEY=你的key     # 在 Claude Console 创建
```

启动：

```bash
uvicorn app.main:app --reload
```

打开 http://127.0.0.1:8000 即可使用。

### 不配置凭据先看界面

```bash
TRAVELPLAN_MOCK=1 uvicorn app.main:app --reload
```

示例模式下不调用模型，返回占位行程。

## 环境变量

| 变量 | 说明 | 默认 |
|---|---|---|
| `ANTHROPIC_API_KEY` | Anthropic API key（用 `ant auth login` 时可不填） | 无 |
| `TRAVELPLAN_MOCK` | 设为 `1` 时返回示例行程，不调用模型 | `0` |
| `TRAVELPLAN_MODEL` | 生成行程用的模型 | `claude-opus-5-5` |

## 接口

`POST /api/plan`

```json
{
  "destination": "京都",
  "start_date": "2027-03-01",
  "end_date": "2027-03-03",
  "travelers": 2,
  "interests": ["美食", "寺庙"]
}
```

返回 `title`、`summary`、`days`（每天的主题和活动列表）、`tips`。限制：1 到 20 人，最多 14 天。

`GET /api/health` 返回服务状态和是否处于示例模式。

## 测试

```bash
pip install -r requirements-dev.txt
pytest
```

测试不调用真实模型。

## 目录结构

```
app/
  main.py      FastAPI 入口和路由
  models.py    请求和行程的数据结构
  planner.py   调用模型生成行程，以及示例模式
static/        前端页面
tests/         接口测试
```

## 后续可以做的

- 行程保存和分享链接
- 生成时逐步显示（流式输出）
- 接入地图、天气、实时营业信息
- 预算、节奏（轻松 / 紧凑）等更多偏好
