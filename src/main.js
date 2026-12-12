import "./style.css";
import { DESTINATIONS, INTERESTS } from "./data.js";
import { normalizeInterests, planTrip, validateTrip } from "./planner.js";

const $ = (id) => document.getElementById(id);
const form = $("trip-form");
const result = $("result");
const submitBtn = $("submit-btn");
const FIELDS = ["destination", "startDate", "endDate", "travelers"];

let lastTrip = null;
let variant = 0;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = String(text);
  return node;
}

// ---------- form setup ----------

const names = DESTINATIONS.map((d) => d.name);
for (const name of names) {
  $("destination-list").append(new Option(name));
  const btn = el("button", "quick-btn", name);
  btn.type = "button";
  btn.addEventListener("click", () => {
    form.destination.value = name;
    clearError("destination");
  });
  $("quick-destinations").append(btn);
}
$("coverage").textContent = `目前收录了${names.join("、")}的景点资料，其他城市会给出通用的行程框架。`;

for (const name of INTERESTS) {
  const label = el("label", "chip");
  const box = document.createElement("input");
  box.type = "checkbox";
  box.value = name;
  label.append(box, el("span", "", name));
  $("interest-chips").append(label);
}

const localIso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const today = new Date();
const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7);
form.startDate.min = localIso(today);
form.startDate.value = localIso(start);
form.endDate.value = localIso(new Date(start.getFullYear(), start.getMonth(), start.getDate() + 2));
form.endDate.min = form.startDate.value;

form.startDate.addEventListener("change", () => {
  form.endDate.min = form.startDate.value;
  if (form.endDate.value && form.endDate.value < form.startDate.value) form.endDate.value = form.startDate.value;
});

for (const btn of form.querySelectorAll(".stepper-btn")) {
  btn.addEventListener("click", () => {
    const next = (Number(form.travelers.value) || 1) + Number(btn.dataset.step);
    form.travelers.value = Math.min(20, Math.max(1, next));
    clearError("travelers");
  });
}

for (const name of FIELDS) form[name].addEventListener("input", () => clearError(name));

// ---------- errors ----------

function showError(field, message) {
  const msg = $(`${field}-error`);
  msg.textContent = message;
  msg.hidden = false;
  form[field].setAttribute("aria-invalid", "true");
  form[field].focus();
}

function clearError(field) {
  $(`${field}-error`).hidden = true;
  form[field].removeAttribute("aria-invalid");
}

// ---------- rendering ----------

const shortDate = (iso) => `${Number(iso.slice(5, 7))}月${Number(iso.slice(8, 10))}日`;

function renderPlan(trip, plan) {
  const head = el("div", "panel plan-head");
  head.append(el("p", "eyebrow", `${shortDate(trip.startDate)} – ${shortDate(trip.endDate)} · ${plan.days.length} 天 · ${trip.travelers} 人`));
  const title = el("h2", "plan-title", plan.title);
  title.tabIndex = -1;
  head.append(title, el("p", "plan-summary", plan.summary));
  if (trip.interests.length) {
    const tags = el("ul", "tag-list");
    tags.setAttribute("aria-label", "兴趣");
    for (const t of trip.interests) tags.append(el("li", "tag", t));
    head.append(tags);
  }
  const again = el("button", "btn btn-secondary", "换一版");
  again.type = "button";
  again.addEventListener("click", () => generate(lastTrip, variant + 1));
  head.append(again);

  const days = plan.days.map((day) => {
    const card = el("article", "panel day");
    const header = el("header", "day-head");
    const heading = el("h3", "day-title");
    heading.append(el("span", "day-num", `第 ${day.day} 天`), el("span", "day-date", `${shortDate(day.date)} ${day.weekday}`));
    header.append(heading, el("p", "day-theme", day.theme));
    const list = el("ol", "timeline");
    for (const a of day.activities) {
      const item = el("li", "stop");
      item.dataset.cat = a.category;
      const body = el("div", "stop-body");
      const top = el("div", "stop-top");
      top.append(el("strong", "stop-title", a.title), el("span", "badge", a.category));
      body.append(top, el("p", "stop-place", a.location), el("p", "stop-desc", a.description));
      item.append(el("time", "stop-time", a.time), body);
      list.append(item);
    }
    card.append(header, list);
    return card;
  });

  const tips = el("aside", "panel tips");
  tips.append(el("h3", "", "出行提示"));
  const ul = el("ul");
  for (const t of plan.tips) ul.append(el("li", "", t));
  tips.append(ul);

  result.replaceChildren(head, ...days, tips);
  title.focus({ preventScroll: true });
  head.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
}

function renderLoading() {
  const skeleton = el("div", "panel skeleton");
  skeleton.append(el("span", "sr-only", "正在规划行程"));
  for (let i = 0; i < 4; i++) skeleton.append(el("div", "skeleton-line"));
  result.replaceChildren(skeleton);
}

function renderFailure() {
  const box = el("div", "panel notice-error");
  box.setAttribute("role", "alert");
  box.append(el("h2", "", "行程没有生成出来"), el("p", "", "请刷新页面后再试一次。"));
  result.replaceChildren(box);
}

// Planning is instant; the short pause lets the loading state register so the update doesn't look like a flicker.
function generate(trip, nextVariant) {
  lastTrip = trip;
  variant = nextVariant;
  submitBtn.disabled = true;
  result.setAttribute("aria-busy", "true");
  // Keep the current plan on screen (dimmed) while a new version is made, so the page doesn't jump.
  if (!result.querySelector(".plan-head")) renderLoading();
  setTimeout(() => {
    try {
      renderPlan(trip, planTrip(trip, variant));
    } catch (err) {
      console.error(err);
      renderFailure();
    } finally {
      submitBtn.disabled = false;
      result.setAttribute("aria-busy", "false");
    }
  }, 300);
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  FIELDS.forEach(clearError);
  const picked = [...form.querySelectorAll(".chip input:checked")].map((b) => b.value);
  const trip = {
    destination: form.destination.value.trim(),
    startDate: form.startDate.value,
    endDate: form.endDate.value,
    travelers: Number(form.travelers.value),
    interests: normalizeInterests(picked, form.customInterests.value),
  };
  const problem = validateTrip(trip);
  if (problem) return showError(problem.field, problem.message);
  generate(trip, 0);
});
