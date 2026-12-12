// Builds a day-by-day itinerary from the curated data in data.js. Pure functions, no network.

import { DESTINATIONS } from "./data.js";

export const MAX_DAYS = 14;
export const MAX_TRAVELERS = 20;

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
const CATEGORY = { sight: "景点", food: "美食", night: "夜间", trip: "一日游", move: "交通" };

// ---------- dates ----------

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseDate(s) {
  if (!DATE_RE.test(s || "")) return null;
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

export function weekday(isoDate) {
  return WEEKDAYS[parseDate(isoDate).getUTCDay()];
}

const isWeekend = (isoDate) => [0, 6].includes(parseDate(isoDate).getUTCDay());

// ---------- input ----------

/** Split free-text interests on Chinese or English separators and merge with picked ones, de-duplicated. */
export function normalizeInterests(picked, freeText = "") {
  const out = [];
  for (const raw of [...picked, ...freeText.split(/[,，、;；\n]/)]) {
    const item = raw.trim().slice(0, 40);
    if (item && !out.includes(item)) out.push(item);
  }
  return out.slice(0, 20);
}

/** Returns { field, message } for the first problem, or null if the trip is valid. Messages are in Chinese. */
export function validateTrip(trip) {
  const fail = (field, message) => ({ field, message });
  const place = (trip.destination || "").trim();
  if (!place) return fail("destination", "请填写目的地");
  if (place.length > 50) return fail("destination", "目的地太长了");
  const start = parseDate(trip.startDate);
  const end = parseDate(trip.endDate);
  if (!start) return fail("startDate", "请选择出发日期");
  if (!end) return fail("endDate", "请选择返回日期");
  if (end < start) return fail("endDate", "返回日期不能早于出发日期");
  if (tripDays(trip) > MAX_DAYS) return fail("endDate", `行程最多 ${MAX_DAYS} 天`);
  if (!Number.isInteger(trip.travelers) || trip.travelers < 1 || trip.travelers > MAX_TRAVELERS) {
    return fail("travelers", `人数需在 1 到 ${MAX_TRAVELERS} 之间`);
  }
  return null;
}

const keyOf = (s) => s.trim().toLowerCase().replace(/\s+/g, "");

export function findDestination(input) {
  const key = keyOf(input);
  return DESTINATIONS.find((d) => [d.name, ...d.aliases].some((a) => keyOf(a) === key)) || null;
}

// ---------- fallback for places we have no data on ----------

function genericDestination(name) {
  const g = (title, kind, tags, desc, kid = false) => ({ name: title, area: name, kind, tags, desc, kid });
  return {
    name,
    tips: [],
    dayTrips: [g(`${name}周边一日游`, "sight", ["自然风光", "户外运动"], "选一个附近的小镇或自然景区，坐车一两个小时内能到最合适。")],
    places: [
      g("老城区漫步", "sight", ["历史文化", "摄影", "小众景点"], "从老城区的中心广场出发，沿着老街随意走走。"),
      g("代表性古迹", "sight", ["历史文化"], "挑一处当地最有代表性的古建筑或宗教场所参观。"),
      g("城市博物馆", "sight", ["博物馆", "历史文化", "亲子"], "了解当地历史的最快方式，下雨天也合适。", true),
      g("美术馆或艺术街区", "sight", ["博物馆", "小众景点"], "看看当地的艺术展览或创意街区。"),
      g("城市公园", "sight", ["自然风光", "户外运动", "亲子"], "在当地人常去的公园散步、野餐。", true),
      g("城市观景点", "sight", ["摄影"], "找一个能俯瞰城市的高处，看全景。", true),
      g("主要购物街", "sight", ["购物"], "逛逛当地最热闹的商业街，买些伴手礼。"),
      g("郊野徒步", "sight", ["户外运动", "自然风光"], "选一条半天能走完的郊野步道。"),
      g("本地人生活的街区", "sight", ["小众景点", "摄影"], "去游客较少的居民街区，看看日常生活。"),
      g("亲子乐园或动物园", "sight", ["亲子"], "适合孩子放电的地方。", true),
      g("传统市场", "food", ["美食", "购物"], "在市场里尝尝当地小吃和时令水果。", true),
      g("当地特色菜", "food", ["美食"], "找一家评价好的本地菜馆，点几道招牌菜。", true),
      g("小吃街", "food", ["美食", "小众景点"], "边走边吃，适合多尝几样。", true),
      g("夜景或夜市", "night", ["夜生活", "摄影"], "晚上去看看城市夜景或夜市。", true),
      g("当地酒吧或演出", "night", ["夜生活"], "找一家有现场音乐的小酒馆，或看一场当地演出。"),
    ],
  };
}

// ---------- planning ----------

/** Small deterministic PRNG so the same request gives the same plan, and "换一版" gives a different one. */
function seededRandom(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

function groupTip(n) {
  if (n === 1) return "一个人出行，晚上尽量在人多、交通方便的区域活动。";
  if (n >= 7) return `${n} 人的团队建议包车或分组行动，餐厅提前订好大桌。`;
  if (n >= 4) return `${n} 人同行，热门餐厅建议提前订位，打车可能需要两辆车或叫大车。`;
  return null;
}

/**
 * Plans the trip. `variant` changes the random tie-breaks so the visitor can ask for another version.
 * Returns { title, summary, curated, days: [{ day, date, weekday, theme, activities }], tips }.
 */
export function planTrip(trip, variant = 0) {
  const n = tripDays(trip);
  const place = trip.destination.trim();
  const known = findDestination(place);
  const dest = known || genericDestination(place);
  const interests = trip.interests;
  const kids = interests.includes("亲子");
  const rand = seededRandom([dest.name, trip.startDate, n, trip.travelers, interests.join(","), variant].join("|"));
  const used = new Set();

  const score = (pool, item, area) => {
    const text = item.name + item.desc;
    let s = 1 + rand() * 1.5;
    for (const i of interests) if (item.tags.includes(i) || text.includes(i)) s += 3;
    if (area && item.area === area) s += 4;
    // When choosing a day's first stop, prefer areas that still have more to see, so the day stays in one area.
    if (!area) s += Math.min(3, pool.filter((o) => o !== item && o.kind === "sight" && o.area === item.area && !used.has(o)).length);
    if (kids && item.kid) s += 2;
    return s;
  };

  // Best unused item of a kind. With `strict`, only items in `area` count.
  const pick = (pool, kind, { area, strict = false, date } = {}) => {
    let best = null;
    let bestScore = -1;
    for (const item of pool) {
      if (item.kind !== kind || used.has(item) || (strict && item.area !== area)) continue;
      if (item.weekendOnly && !isWeekend(date)) continue;
      const s = score(pool, item, area);
      if (s > bestScore) [best, bestScore] = [item, s];
    }
    if (best) used.add(best);
    return best;
  };

  const location = (area) => (known && area !== dest.name ? `${dest.name}·${area}` : area);
  const act = (time, item, category = CATEGORY[item.kind]) => ({
    time,
    title: item.name,
    location: location(item.area),
    description: item.desc,
    category,
  });
  // Used when the data runs out on a long trip.
  const free = (time, area, kind) => ({
    time,
    title: kind === "food" ? "就近用餐" : "自由活动",
    location: location(area),
    description: kind === "food" ? "在附近找一家评价好的本地餐馆。" : "留一段空白，回到喜欢的地方再逛逛，或者休息一下。",
    category: kind === "food" ? CATEGORY.food : "自由活动",
  });
  const fixed = (time, title, description) => ({ time, title, location: dest.name, description, category: CATEGORY.move });

  const tripDayIndex = n >= 4 && dest.dayTrips.length ? Math.floor(n / 2) : -1;
  const days = [];

  for (let i = 0; i < n; i++) {
    const date = addDays(trip.startDate, i);
    const first = i === 0 && n > 1;
    const last = i === n - 1 && n > 1;
    const activities = [];
    let theme;

    if (i === tripDayIndex) {
      const t = pick(dest.dayTrips, "sight", { date });
      activities.push({ ...act("08:30-17:30", t, CATEGORY.trip), location: t.area }); // outside the city
      const dinner = pick(dest.places, "food", { date });
      if (dinner) activities.push(act("18:30-20:00", dinner));
      theme = t.name;
    } else {
      const anchor = pick(dest.places, "sight", { date });
      const area = anchor ? anchor.area : dest.name;
      const add = (time, item, kind) => activities.push(item ? act(time, item) : free(time, area, kind));

      if (first) activities.push(fixed("10:00-12:00", `抵达${dest.name}，办理入住`, "放下行李，熟悉一下住处周边和交通。"));
      else add("09:00-11:30", anchor, "sight");
      // Lunch near the morning stop; dinner can be anywhere in town.
      add("12:00-13:30", pick(dest.places, "food", { area, strict: true, date }), "food");
      if (last) {
        activities.push(fixed("14:00-16:00", "购买伴手礼，准备返程", "留足去机场或车站的时间。"));
      } else {
        add("14:00-16:30", first ? anchor : pick(dest.places, "sight", { area, date }), "sight");
        const extra = !kids && !first && pick(dest.places, "sight", { area, strict: true, date });
        if (extra) add("17:00-18:00", extra);
        add("18:30-20:00", pick(dest.places, "food", { area, date }), "food");
        const night = !kids && (interests.includes("夜生活") || i % 2 === 1) && pick(dest.places, "night", { area, date });
        if (night) add("20:30-22:00", night);
      }
      theme = last ? `${area} · 返程` : area;
    }

    days.push({ day: i + 1, date, weekday: weekday(date), theme, activities });
  }

  const focus = interests.length ? interests.slice(0, 3).join("、") : "经典景点";
  return {
    title: `${dest.name} ${n} 日行程`,
    summary: known
      ? `${trip.travelers} 人同行，围绕${focus}安排。每天集中在一两个区域，少走回头路。`
      : `暂时还没有${dest.name}的景点资料，下面是按你的兴趣排好的行程框架，具体地点需要你自己挑选。`,
    curated: Boolean(known),
    days,
    tips: [
      ...dest.tips,
      groupTip(trip.travelers),
      kids ? "带孩子出行，每天下午留出午休时间，晚上不安排夜间活动。" : null,
      "开放时间、门票和预约规则会变，出发前请以官方信息为准。",
    ].filter(Boolean),
  };
}
