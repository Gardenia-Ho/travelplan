import { test } from "node:test";
import assert from "node:assert/strict";

import {
  ITINERARY_SCHEMA,
  MODEL,
  PlannerError,
  addDays,
  buildUserPrompt,
  demoItinerary,
  generateItinerary,
  normalizeInterests,
  tripDays,
  validateTrip,
} from "../src/planner.js";

const trip = {
  destination: "京都",
  startDate: "2027-03-01",
  endDate: "2027-03-03",
  travelers: 2,
  interests: ["美食", "寺庙"],
};

test("tripDays counts both ends and crosses month boundaries", () => {
  assert.equal(tripDays(trip), 3);
  assert.equal(tripDays({ startDate: "2027-02-27", endDate: "2027-03-02" }), 4);
  assert.equal(addDays("2027-12-31", 1), "2028-01-01");
});

test("validateTrip accepts a valid trip", () => {
  assert.equal(validateTrip(trip), null);
});

for (const [name, patch] of [
  ["blank destination", { destination: "   " }],
  ["end before start", { endDate: "2027-02-27" }],
  ["more than 14 days", { endDate: "2027-03-20" }],
  ["invalid date", { startDate: "2027-02-30" }],
  ["zero travelers", { travelers: 0 }],
  ["too many travelers", { travelers: 21 }],
  ["non-integer travelers", { travelers: 2.5 }],
]) {
  test(`validateTrip rejects ${name}`, () => {
    assert.ok(validateTrip({ ...trip, ...patch }));
  });
}

test("normalizeInterests merges chips and typed text, de-duplicated", () => {
  assert.deepEqual(normalizeInterests(["美食"], "寺庙，咖啡馆, 美食、 "), ["美食", "寺庙", "咖啡馆"]);
});

test("buildUserPrompt includes the trip details", () => {
  const p = buildUserPrompt(trip);
  for (const part of ["京都", "共 3 天", "2 人", "美食、寺庙"]) assert.ok(p.includes(part), part);
});

test("demoItinerary has one entry per day with dates", () => {
  const plan = demoItinerary(trip);
  assert.deepEqual(plan.days.map((d) => d.date), ["2027-03-01", "2027-03-02", "2027-03-03"]);
  assert.ok(plan.days.every((d) => d.activities.length > 0));
});

test("schema objects are closed and list every property as required", () => {
  const check = (node) => {
    if (node.type === "object") {
      assert.equal(node.additionalProperties, false);
      assert.deepEqual([...node.required].sort(), Object.keys(node.properties).sort());
      Object.values(node.properties).forEach(check);
    } else if (node.type === "array") {
      check(node.items);
    }
  };
  check(ITINERARY_SCHEMA);
});

function stubClient(response) {
  const calls = [];
  return {
    calls,
    beta: {
      messages: {
        create: async (params) => {
          calls.push(params);
          if (response instanceof Error) throw response;
          return response;
        },
      },
    },
  };
}

const samplePlan = { title: "京都三日", summary: "s", days: [{ day: 1, date: "2027-03-01", theme: "东山", activities: [] }], tips: [] };

test("generateItinerary sends the trip and returns the parsed plan", async () => {
  const client = stubClient({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(samplePlan) }] });
  const plan = await generateItinerary(client, trip);
  assert.equal(plan.title, "京都三日");
  const params = client.calls[0];
  assert.equal(params.model, MODEL);
  assert.equal(params.output_config.format.type, "json_schema");
  assert.equal(params.fallbacks, "default");
  assert.ok(params.messages[0].content.includes("京都"));
});

test("generateItinerary uses the last text block after a fallback", async () => {
  const client = stubClient({
    stop_reason: "end_turn",
    content: [
      { type: "text", text: "{\"partial" },
      { type: "fallback" },
      { type: "text", text: JSON.stringify(samplePlan) },
    ],
  });
  assert.equal((await generateItinerary(client, trip)).title, "京都三日");
});

test("generateItinerary reports a refusal", async () => {
  const client = stubClient({ stop_reason: "refusal", content: [] });
  await assert.rejects(generateItinerary(client, trip), PlannerError);
});

test("generateItinerary reports invalid JSON", async () => {
  const client = stubClient({ stop_reason: "end_turn", content: [{ type: "text", text: "not json" }] });
  await assert.rejects(generateItinerary(client, trip), /格式不完整/);
});

test("generateItinerary maps an auth error to a friendly message", async () => {
  class AuthenticationError extends Error {}
  const client = stubClient(new AuthenticationError("401"));
  await assert.rejects(generateItinerary(client, trip, { AuthenticationError }), /API Key 无效/);
});
