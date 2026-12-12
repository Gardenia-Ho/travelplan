const INTERESTS = ["美食", "历史文化", "自然风光", "博物馆", "购物", "亲子", "户外运动", "夜生活", "摄影", "小众景点"];
const MAX_DAYS = 14;

const form = document.getElementById("trip-form");
const chipsEl = document.getElementById("interest-chips");
const customInterest = document.getElementById("custom-interest");
const submitBtn = document.getElementById("submit-btn");
const formError = document.getElementById("form-error");
const result = document.getElementById("result");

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

// Default dates: one week from today, 3 days long
const pad = (n) => String(n).padStart(2, "0");
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const start = new Date();
start.setDate(start.getDate() + 7);
const end = new Date(start);
end.setDate(end.getDate() + 2);
form.start_date.value = isoDate(start);
form.end_date.value = isoDate(end);

function collectInterests() {
  const picked = [...chipsEl.querySelectorAll("input:checked")].map((b) => b.value);
  const custom = customInterest.value.split(/[,，、]/).map((s) => s.trim()).filter(Boolean);
  return [...new Set([...picked, ...custom])];
}

function validate(data) {
  if (!data.destination) return "请填写目的地";
  if (!data.start_date || !data.end_date) return "请选择出发和返回日期";
  if (data.end_date < data.start_date) return "返回日期不能早于出发日期";
  const days = (new Date(data.end_date) - new Date(data.start_date)) / 86400000 + 1;
  if (days > MAX_DAYS) return `行程最多 ${MAX_DAYS} 天`;
  if (!Number.isInteger(data.travelers) || data.travelers < 1 || data.travelers > 20) return "人数需在 1 到 20 之间";
  return null;
}

function showError(msg) {
  formError.textContent = msg;
  formError.hidden = !msg;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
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
    for (const a of day.activities) {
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
  const data = {
    destination: form.destination.value.trim(),
    start_date: form.start_date.value,
    end_date: form.end_date.value,
    travelers: Number(form.travelers.value),
    interests: collectInterests(),
  };
  const problem = validate(data);
  showError(problem);
  if (problem) return;

  submitBtn.disabled = true;
  submitBtn.textContent = "正在规划…";
  result.replaceChildren(el("p", "loading card", "正在为你规划行程，通常需要几十秒。"));

  try {
    const res = await fetch("/api/plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const detail = Array.isArray(body.detail)
        ? body.detail.map((d) => d.msg).join("；")
        : body.detail || `请求失败（${res.status}）`;
      throw new Error(detail);
    }
    renderItinerary(body);
  } catch (err) {
    result.replaceChildren();
    showError(err.message || "生成失败，请重试");
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = "生成行程";
  }
});
