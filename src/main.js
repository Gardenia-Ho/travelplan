import Anthropic from "@anthropic-ai/sdk";
import "./style.css";
import {
  PlannerError,
  demoItinerary,
  generateItinerary,
  normalizeInterests,
  validateTrip,
} from "./planner.js";

const INTERESTS = ["美食", "历史文化", "自然风光", "博物馆", "购物", "亲子", "户外运动", "夜生活", "摄影", "小众景点"];
const KEY_STORAGE = "travelplan.anthropicApiKey";

const form = document.getElementById("trip-form");
const chipsEl = document.getElementById("interest-chips");
const submitBtn = document.getElementById("submit-btn");
const formError = document.getElementById("form-error");
const result = document.getElementById("result");
const keyPanel = document.getElementById("key-panel");

// Interest chips
for (const name of INTERESTS) {
  const label = document.createElement("label");
  label.className = "chip";
  const box = document.createElement("input");
  box.type = "checkbox";
  box.value = name;
  label.append(box, document.createTextNode(name));
  chipsEl.append(label);
}

// Default dates: a week from today, 3 days long (local time)
const pad = (n) => String(n).padStart(2, "0");
const localIso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const start = new Date();
start.setDate(start.getDate() + 7);
const end = new Date(start);
end.setDate(end.getDate() + 2);
form.startDate.value = localIso(start);
form.endDate.value = localIso(end);

// Saved API key (only if the visitor chose to remember it)
const savedKey = safeStorage(() => localStorage.getItem(KEY_STORAGE));
if (savedKey) {
  form.apiKey.value = savedKey;
  form.rememberKey.checked = true;
  keyPanel.open = true;
}
document.getElementById("forget-key").addEventListener("click", () => {
  safeStorage(() => localStorage.removeItem(KEY_STORAGE));
  form.apiKey.value = "";
  form.rememberKey.checked = false;
});

function safeStorage(fn) {
  try {
    return fn();
  } catch {
    return null; // storage can be unavailable, e.g. in private browsing
  }
}

function showError(msg) {
  formError.textContent = msg || "";
  formError.hidden = !msg;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function renderItinerary(plan) {
  result.replaceChildren();
  const wrap = el("div", "card itinerary");
  wrap.append(el("h2", "", plan.title), el("p", "summary", plan.summary));

  for (const day of plan.days) {
    const dayEl = el("article", "day");
    const head = el("div", "day-head");
    head.append(el("span", "day-num", `第 ${day.day} 天`), el("span", "day-date", day.date), el("span", "day-theme", day.theme));
    dayEl.append(head);

    const list = el("ol", "activities");
    for (const a of day.activities || []) {
      const li = el("li", "activity");
      li.append(el("span", "time", a.time));
      const body = el("div", "body");
      const titleRow = el("div", "title-row");
      titleRow.append(el("strong", "", a.title), el("span", "tag", a.category));
      body.append(titleRow, el("div", "location", a.location), el("p", "desc", a.description));
      li.append(body);
      list.append(li);
    }
    dayEl.append(list);
    wrap.append(dayEl);
  }

  if (plan.tips && plan.tips.length) {
    const tips = el("div", "tips");
    tips.append(el("h3", "", "出行提示"));
    const ul = el("ul");
    for (const t of plan.tips) ul.append(el("li", "", t));
    tips.append(ul);
    wrap.append(tips);
  }
  result.append(wrap);
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const picked = [...chipsEl.querySelectorAll("input:checked")].map((b) => b.value);
  const trip = {
    destination: form.destination.value,
    startDate: form.startDate.value,
    endDate: form.endDate.value,
    travelers: Number(form.travelers.value),
    interests: normalizeInterests(picked, form.customInterests.value),
  };
  const problem = validateTrip(trip);
  showError(problem);
  if (problem) return;

  const apiKey = form.apiKey.value.trim();
  if (form.rememberKey.checked && apiKey) {
    safeStorage(() => localStorage.setItem(KEY_STORAGE, apiKey));
  } else {
    safeStorage(() => localStorage.removeItem(KEY_STORAGE));
  }

  if (!apiKey) {
    renderItinerary(demoItinerary(trip));
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = "正在规划…";
  result.replaceChildren(el("p", "loading card", "正在为你规划行程，通常需要几十秒。"));

  try {
    // The key belongs to the visitor and stays in their browser; requests go straight to api.anthropic.com.
    const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
    renderItinerary(await generateItinerary(client, trip, Anthropic));
  } catch (err) {
    result.replaceChildren();
    showError(err instanceof PlannerError ? err.message : "生成失败，请重试");
    if (!(err instanceof PlannerError)) console.error(err);
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = "生成行程";
  }
});

form.startDate.addEventListener("change", () => {
  // Keep the end date from falling before the start date when the start date moves.
  if (form.endDate.value < form.startDate.value) form.endDate.value = form.startDate.value;
});
