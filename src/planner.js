// Itinerary planning logic. Pure functions plus one function that takes an Anthropic client,
// so it can run in the browser and be tested in Node with a stub client.

export const MODEL = "claude-opus-5-5";
export const MAX_DAYS = 14;
export const MAX_TRAVELERS = 20;

export const SYSTEM_PROMPT = `你是一位经验丰富的旅行规划师。根据用户给出的目的地、日期、人数和兴趣，规划一份按天安排的行程。

要求：
- 每天安排 3 到 6 个活动，时间按先后排列，留出用餐、交通和休息的时间。
- 同一天的地点尽量在同一片区域，避免来回折返。
- 结合人数调整安排，例如多人出行适合包车或预订大桌餐厅。
- 优先安排与用户兴趣相关的活动，但保持节奏合理，不要排得太满。
- 地点写具体名称。不确定营业时间或是否需要预约时，在说明里提醒用户出发前核实。
- 全部用简体中文回答。`;

// JSON schema for structured outputs. Every object lists all properties as required and
// sets additionalProperties: false, as structured outputs require.
export const ITINERARY_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", description: "行程标题" },
    summary: { type: "string", description: "两三句话概括整个行程" },
    days: {
      type: "array",
      items: {
        type: "object",
        properties: {
          day: { type: "integer", description: "第几天，从 1 开始" },
          date: { type: "string", description: "日期，YYYY-MM-DD" },
          theme: { type: "string", description: "当天主题" },
          activities: {
            type: "array",
            items: {
              type: "object",
              properties: {
                time: { type: "string", description: "时间段，例如 09:00-11:00" },
                title: { type: "string", description: "活动名称" },
                location: { type: "string", description: "地点" },
                description: { type: "string", description: "一两句话说明做什么、为什么值得去" },
                category: { type: "string", description: "类别，例如 景点、美食、交通、购物、休息" },
              },
              required: ["time", "title", "location", "description", "category"],
              additionalProperties: false,
            },
          },
        },
        required: ["day", "date", "theme", "activities"],
        additionalProperties: false,
      },
    },
    tips: { type: "array", items: { type: "string" }, description: "实用提示，例如交通、天气、预订" },
  },
  required: ["title", "summary", "days", "tips"],
  additionalProperties: false,
};

export class PlannerError extends Error {}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseDate(s) {
  if (!DATE_RE.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : d;
}

export function tripDays(trip) {
  return Math.round((parseDate(trip.endDate) - parseDate(trip.startDate)) / 86400000) + 1;
}

export function addDays(isoDate, n) {
  const d = parseDate(isoDate);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Split free-text interests on Chinese or English separators and merge with picked ones, de-duplicated. */
export function normalizeInterests(picked, freeText = "") {
  const typed = freeText.split(/[,，、;；\n]/);
  const out = [];
  for (const raw of [...picked, ...typed]) {
    const item = raw.trim().slice(0, 40);
    if (item && !out.includes(item)) out.push(item);
  }
  return out.slice(0, 20);
}

/** Returns an error message in Chinese, or null if the trip is valid. */
export function validateTrip(trip) {
  if (!trip.destination || !trip.destination.trim()) return "请填写目的地";
  if (trip.destination.trim().length > 100) return "目的地太长了";
  const start = parseDate(trip.startDate);
  const end = parseDate(trip.endDate);
  if (!start || !end) return "请选择出发和返回日期";
  if (end < start) return "返回日期不能早于出发日期";
  if (tripDays(trip) > MAX_DAYS) return `行程最多 ${MAX_DAYS} 天`;
  if (!Number.isInteger(trip.travelers) || trip.travelers < 1 || trip.travelers > MAX_TRAVELERS) {
    return `人数需在 1 到 ${MAX_TRAVELERS} 之间`;
  }
  return null;
}

export function buildUserPrompt(trip) {
  const n = tripDays(trip);
  const interests = trip.interests.length ? trip.interests.join("、") : "没有特别偏好";
  return (
    `目的地：${trip.destination.trim()}\n` +
    `日期：${trip.startDate} 至 ${trip.endDate}，共 ${n} 天\n` +
    `人数：${trip.travelers} 人\n` +
    `兴趣：${interests}\n\n` +
    `请生成第 1 天到第 ${n} 天的完整行程。`
  );
}

/**
 * Generates an itinerary with Claude.
 * @param {object} client - an Anthropic SDK client (or a stub with the same beta.messages.create shape)
 * @param {object} trip - validated trip request
 * @param {object} [errors] - the SDK's error classes, used to give friendly messages
 */
export async function generateItinerary(client, trip, errors = {}) {
  let response;
  try {
    response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: buildUserPrompt(trip) }],
      output_config: { effort: "medium", format: { type: "json_schema", schema: ITINERARY_SCHEMA } },
      // If a safety classifier declines, the API retries on Anthropic's recommended fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
  } catch (err) {
    throw new PlannerError(friendlyApiError(err, errors), { cause: err });
  }

  if (response.stop_reason === "refusal") throw new PlannerError("这个请求没有生成行程，请换个描述再试");
  if (response.stop_reason === "max_tokens") throw new PlannerError("行程太长没能生成完整，请缩短天数再试");

  // With fallbacks, a declined model's partial text can precede the final answer, so use the last text block.
  const textBlocks = response.content.filter((b) => b.type === "text");
  const text = textBlocks.length ? textBlocks[textBlocks.length - 1].text : "";
  let plan;
  try {
    plan = JSON.parse(text);
  } catch {
    throw new PlannerError("模型返回的行程格式不完整，请重试");
  }
  if (!plan || !Array.isArray(plan.days)) throw new PlannerError("模型返回的行程格式不完整，请重试");
  return plan;
}

function friendlyApiError(err, { AuthenticationError, PermissionDeniedError, RateLimitError, APIConnectionError, APIError } = {}) {
  const is = (cls) => cls && err instanceof cls;
  if (is(AuthenticationError)) return "API Key 无效，请检查后重试";
  if (is(PermissionDeniedError)) return "这个 API Key 没有调用该模型的权限";
  if (is(RateLimitError)) return "请求太频繁或额度不足，请稍后再试";
  if (is(APIConnectionError)) return "连不上 Anthropic 服务，请检查网络";
  if (is(APIError) && err.status) return `模型服务返回错误（${err.status}）`;
  return "生成失败，请重试";
}

/** A fixed demo itinerary so the page works without an API key. */
export function demoItinerary(trip) {
  const n = tripDays(trip);
  const focus = trip.interests[0] || "城市漫步";
  const place = trip.destination.trim();
  const days = [];
  for (let i = 0; i < n; i++) {
    days.push({
      day: i + 1,
      date: addDays(trip.startDate, i),
      theme: `${place}·${focus}（示例第 ${i + 1} 天）`,
      activities: [
        { time: "09:00-11:30", title: `${focus}相关的上午活动`, location: `${place}市中心`, description: "这是示例数据，填写 API Key 后会换成真实推荐。", category: "景点" },
        { time: "12:00-13:30", title: "当地特色午餐", location: `${place}老城区`, description: `适合 ${trip.travelers} 人用餐的本地餐厅。`, category: "美食" },
        { time: "14:30-17:30", title: "下午自由探索", location: `${place}周边`, description: "留出弹性时间，按当天体力调整。", category: "休息" },
      ],
    });
  }
  return {
    title: `${place} ${n} 日游（示例）`,
    summary: "这是示例行程。填写你自己的 Anthropic API Key 后，即可生成真实行程。",
    days,
    tips: ["API Key 只保存在你的浏览器里，直接发给 Anthropic，不经过其他服务器。"],
  };
}
