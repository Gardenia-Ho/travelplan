import { test } from "node:test";
import assert from "node:assert/strict";

import { DESTINATIONS, INTERESTS } from "../src/data.js";
import { addDays, findDestination, normalizeInterests, planTrip, tripDays, validateTrip, weekday } from "../src/planner.js";

const trip = (over = {}) => ({
  destination: "京都",
  startDate: "2027-03-01",
  endDate: "2027-03-03",
  travelers: 2,
  interests: [],
  ...over,
});

const allActivities = (plan) => plan.days.flatMap((d) => d.activities);

test("date helpers count both ends and cross month and year boundaries", () => {
  assert.equal(tripDays(trip()), 3);
  assert.equal(tripDays({ startDate: "2027-02-27", endDate: "2027-03-02" }), 4);
  assert.equal(addDays("2027-12-31", 1), "2028-01-01");
  assert.equal(weekday("2027-03-01"), "周一");
});

test("normalizeInterests merges picked and typed interests without duplicates", () => {
  assert.deepEqual(normalizeInterests(["美食"], "寺庙，美食, 咖啡、 "), ["美食", "寺庙", "咖啡"]);
});

test("validateTrip names the field that is wrong", () => {
  assert.equal(validateTrip(trip()), null);
  assert.equal(validateTrip(trip({ destination: "  " })).field, "destination");
  assert.equal(validateTrip(trip({ startDate: "" })).field, "startDate");
  assert.equal(validateTrip(trip({ startDate: "2027-02-30" })).field, "startDate");
  assert.equal(validateTrip(trip({ endDate: "2027-02-28" })).field, "endDate");
  assert.equal(validateTrip(trip({ endDate: "2027-03-20" })).field, "endDate");
  assert.equal(validateTrip(trip({ travelers: 0 })).field, "travelers");
  assert.equal(validateTrip(trip({ travelers: 2.5 })).field, "travelers");
});

test("findDestination matches names and aliases, ignoring case and spaces", () => {
  assert.equal(findDestination("京都").name, "京都");
  assert.equal(findDestination(" Kyoto ").name, "京都");
  assert.equal(findDestination("Hong Kong").name, "香港");
  assert.equal(findDestination("里斯本"), null);
});

test("every destination's data is well formed", () => {
  for (const d of DESTINATIONS) {
    assert.ok(d.tips.length, `${d.name} has tips`);
    assert.ok(d.places.filter((p) => p.kind === "food").length >= 3, `${d.name} has enough food`);
    assert.ok(d.places.filter((p) => p.kind === "sight").length >= 8, `${d.name} has enough sights`);
    for (const p of [...d.places, ...d.dayTrips]) {
      assert.ok(["sight", "food", "night"].includes(p.kind), `${p.name} kind`);
      assert.ok(p.name && p.area && p.desc, `${p.name} fields`);
      for (const t of p.tags) assert.ok(INTERESTS.includes(t), `${p.name} tag ${t}`);
    }
  }
});

test("planTrip returns one dated day per trip day with arrival and departure", () => {
  const plan = planTrip(trip());
  assert.equal(plan.curated, true);
  assert.deepEqual(plan.days.map((d) => d.date), ["2027-03-01", "2027-03-02", "2027-03-03"]);
  assert.match(plan.days[0].activities[0].title, /抵达/);
  assert.match(plan.days.at(-1).activities.at(-1).title, /返程/);
  for (const a of allActivities(plan)) {
    assert.ok(a.time && a.title && a.location && a.description && a.category);
  }
});

test("planTrip never repeats a place and works for every destination and length", () => {
  for (const d of DESTINATIONS) {
    for (const end of ["2027-03-01", "2027-03-07", "2027-03-14"]) {
      const plan = planTrip(trip({ destination: d.name, endDate: end }));
      const named = allActivities(plan).filter((a) => !["自由活动", "就近用餐"].includes(a.title) && a.category !== "交通");
      const titles = named.map((a) => a.title);
      assert.equal(new Set(titles).size, titles.length, `${d.name} until ${end}`);
    }
  }
});

test("planTrip is repeatable, and a new variant changes the plan", () => {
  const a = planTrip(trip({ endDate: "2027-03-04" }));
  assert.deepEqual(planTrip(trip({ endDate: "2027-03-04" })), a);
  assert.notDeepEqual(planTrip(trip({ endDate: "2027-03-04" }), 1), a);
});

test("interests steer the picks, while staying in one area beats a weak match", () => {
  const tokyo = findDestination("东京");
  const share = (interest) => {
    const sights = allActivities(planTrip(trip({ destination: "东京", endDate: "2027-03-02", interests: [interest] })))
      .map((a) => tokyo.places.find((p) => p.name === a.title && p.kind === "sight"))
      .filter(Boolean);
    return sights.filter((p) => p.tags.includes(interest)).length / sights.length;
  };
  assert.ok(share("博物馆") > 0.5);
  assert.ok(share("购物") > 0.5);
});

test("trips with children skip evening activities and pick kid-friendly places", () => {
  const plan = planTrip(trip({ destination: "新加坡", endDate: "2027-03-05", interests: ["亲子"] }));
  const acts = allActivities(plan);
  assert.ok(!acts.some((a) => a.category === "夜间"));
  assert.ok(plan.tips.some((t) => t.includes("孩子")));
});

test("weekend-only places land on a weekend", () => {
  for (let v = 0; v < 20; v++) {
    const plan = planTrip(trip({ destination: "曼谷", startDate: "2027-03-05", endDate: "2027-03-09", interests: ["购物"] }), v);
    for (const d of plan.days) {
      if (d.activities.some((a) => a.title === "乍都乍周末市场")) assert.ok(["周六", "周日"].includes(d.weekday));
    }
  }
});

test("long trips include one day trip outside the city", () => {
  const plan = planTrip(trip({ endDate: "2027-03-05" }));
  assert.equal(allActivities(plan).filter((a) => a.category === "一日游").length, 1);
});

test("group size adds a matching tip", () => {
  assert.ok(planTrip(trip({ travelers: 1 })).tips.some((t) => t.includes("一个人")));
  assert.ok(planTrip(trip({ travelers: 5 })).tips.some((t) => t.includes("5 人")));
  assert.ok(planTrip(trip({ travelers: 10 })).tips.some((t) => t.includes("包车")));
});

test("unknown destinations get a generic plan that says so", () => {
  const plan = planTrip(trip({ destination: "里斯本", endDate: "2027-03-05", interests: ["美食"] }));
  assert.equal(plan.curated, false);
  assert.match(plan.summary, /还没有里斯本的景点资料/);
  assert.equal(plan.days.length, 5);
  assert.ok(allActivities(plan).every((a) => a.location.startsWith("里斯本")));
});
