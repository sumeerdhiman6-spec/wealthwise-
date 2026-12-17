/* WealthWise Main Application Entry (Vite + GSAP + Chart.js + Dexie + Gemini AI) */
import "notyf/notyf.min.css";
import "./style.css";

import gsap from "gsap";
import VanillaTilt from "vanilla-tilt";
import confetti from "canvas-confetti";
import Fuse from "fuse.js";
import hotkeys from "hotkeys-js";
import { Notyf } from "notyf";
import {
  createIcons,
  Command,
  Upload,
  Download,
  FileText,
  Sparkles,
  RefreshCw,
  Camera,
  Wand2,
  Bot,
  LayoutDashboard,
  PieChart,
  Plus,
  Target,
  Mic,
  Volume2,
  VolumeX,
  User,
  CalendarClock,
} from "lucide";

import {
  CATEGORIES,
  todayISO,
  monthOf,
  addMonths,
  monthLabel,
  formatShortDate,
  validateTransaction,
  totals,
  byCategory,
  monthlySeries,
  budgetStatus,
  normalizeBudgets,
  filterTransactions,
  sortTransactions,
  goalProgress,
  addGoalFunds,
  formatINR,
  computeForecast,
  computeHealthScore,
  detectAnomalies,
  computeInsight,
  missingRecurringForMonth,
  suggestCategoryLocal,
  buildMonthSnapshot,
} from "./logic.js";

import {
  DEFAULT_BUDGETS,
  defaultGoals,
  buildSampleTransactions,
  loadInitialState,
  saveTransactions,
  saveBudgets,
  saveGoals,
  saveTrips,
  getMeta,
  setMeta,
} from "./db.js";

import { CHART_COLORS, renderDonutChart, renderBarChart } from "./charts.js";
import { exportTransactionsCSV, parseTransactionsCSV } from "./csv.js";
import { downloadMonthlyPDF } from "./pdf.js";
import {
  getActiveUserId,
  setActiveUserId,
  generateGuestId,
  fetchAiHealth,
  fetchProfiles,
  createOrLoadProfile,
  verifyProfilePin,
  fetchServerState,
  syncServerRequest,
  parseNaturalEntry,
  scanReceiptImage,
  suggestCategoryAI,
  fetchMonthlyAiInsights,
  askWealthWiseChat,
} from "./ai.js";

const $ = (id) => document.getElementById(id);
const reducedMotion = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const notyf = new Notyf({
  duration: 3400,
  position: { x: "right", y: "top" },
  dismissible: true,
  types: [
    { type: "info", background: "#4f46e5" },
    { type: "success", background: "#059669" },
    { type: "error", background: "#e11d48" },
  ],
});

let userId = getActiveUserId();
let currentProfile = { id: userId, name: "Guest" };
let state = { tx: [], budgets: {}, goals: [], trips: [], selectedMonth: todayISO().slice(0, 7), theme: "dark" };
let clockTimer = null;

function nowTimeLabel(dateObj = new Date()) {
  return dateObj.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true });
}

function formatTxTimestamp(tx) {
  if (tx.time) return tx.time;
  if (tx.createdAt) {
    const d = new Date(tx.createdAt);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
    }
  }
  return "";
}
let month = todayISO().slice(0, 7);
let formType = "expense";
let editingTxId = null;
let editingBudgets = false;
let budgetDraft = null;
let selectedCategory = null;
let goalTab = "all";
let openFundGoalId = null;
let sortBy = "date";
let sortDir = "desc";
let hasRenderedCards = false;
let pendingNlEntry = null;
let aiHealth = { ok: false, aiConfigured: false };
let destroyCoin3D = null;
let robotController = { setMood() {}, react() {}, setPointerTarget() {}, destroy() {} };
let voiceReplyEnabled = true;

function baselineRobotMood() {
  return aiHealth.aiConfigured ? "idle" : "needs_key";
}

function setRobotState(mood, subLabel, drawerLine) {
  robotController.setMood(mood || baselineRobotMood());
  if (subLabel && $("robotStatusSub")) $("robotStatusSub").textContent = subLabel;
  if (drawerLine && $("robotMoodLine")) $("robotMoodLine").textContent = drawerLine;
}

function robotReact(type, durationMs = 750) {
  robotController.react(type, durationMs);
}
const prevMetrics = { balance: 0, income: 0, expense: 0, savingsRate: 0 };

function notify(msg, type = "info", onUndo = null) {
  if (!onUndo) {
    notyf.open({ type, message: esc(msg) });
    return;
  }
  const instance = notyf.open({
    type,
    duration: 5000,
    message: `${esc(msg)} <button type="button" class="notyf-undo-btn">Undo</button>`,
  });
  setTimeout(() => {
    const btn = instance?.target?.querySelector(".notyf-undo-btn");
    if (btn) {
      btn.addEventListener("click", () => {
        notyf.dismiss(instance);
        onUndo();
      });
    }
  }, 20);
}

function animateValue(el, oldVal, newVal, formatter = formatINR, pulseDir = null) {
  if (!el) return;
  if (pulseDir && !reducedMotion()) {
    el.classList.remove("pulse-up", "pulse-down");
    void el.offsetWidth;
    el.classList.add(pulseDir === "up" ? "pulse-up" : "pulse-down");
  }
  if (oldVal === newVal || reducedMotion()) {
    el.textContent = formatter(newVal);
    return;
  }
  const obj = { val: oldVal };
  gsap.to(obj, {
    val: newVal,
    duration: 0.55,
    ease: "power3.out",
    onUpdate: () => { el.textContent = formatter(obj.val); },
    onComplete: () => { el.textContent = formatter(newVal); },
  });
}

function monthsList() {
  const set = new Set(state.tx.map((t) => monthOf(t.date)));
  if (!set.size) set.add(todayISO().slice(0, 7));
  return Array.from(set).sort().reverse();
}

function renderMonthSelect() {
  const ms = monthsList();
  if (!month || !ms.includes(month)) month = ms[0];
  $("monthSelect").innerHTML = ms
    .map((m) => `<option value="${m}" ${m === month ? "selected" : ""}>${monthLabel(m)}</option>`)
    .join("");
}

function renderHeaderInsight() {
  const insight = computeInsight(state.tx, month, state.budgets);
  const pill = $("insightBanner");
  pill.className = `insight-pill ${insight.tone}`;
  $("insightText").textContent = insight.text;
}

function renderSparkline(el, values) {
  if (!el) return;
  const max = Math.max(1, ...values.map((v) => Math.abs(v)));
  const hasData = values.some((v) => v !== 0);
  el.innerHTML = values
    .map((v) => {
      const h = hasData ? Math.max(16, Math.round((Math.abs(v) / max) * 100)) : 14;
      return `<span class="spark-bar" style="height:${h}%"></span>`;
    })
    .join("");
}

function setDeltaBadge(el, curVal, prevVal, isPercentPoints = false, lowerIsBetter = false) {
  if (!el) return;
  if (curVal === 0 && prevVal === 0) {
    el.className = "delta-badge neutral";
    el.textContent = "0%";
    return;
  }
  if (prevVal === 0) {
    el.className = "delta-badge neutral";
    el.textContent = "New";
    return;
  }
  const diff = isPercentPoints ? curVal - prevVal : Math.round(((curVal - prevVal) / Math.abs(prevVal)) * 100);
  if (diff === 0) {
    el.className = "delta-badge neutral";
    el.textContent = "0%";
    return;
  }
  const good = lowerIsBetter ? diff < 0 : diff > 0;
  el.className = `delta-badge ${good ? "up" : "down"}`;
  el.textContent = `${diff > 0 ? "+" : ""}${diff}${isPercentPoints ? "pt" : "%"}`;
}

function renderCards() {
  const t = totals(state.tx.filter((x) => monthOf(x.date) === month));
  const prevT = totals(state.tx.filter((x) => monthOf(x.date) === addMonths(month, -1)));
  const dir = (key, higherIsGood = true) => {
    if (!hasRenderedCards || t[key] === prevMetrics[key]) return null;
    const up = t[key] > prevMetrics[key];
    return higherIsGood ? (up ? "up" : "down") : (up ? "down" : "up");
  };
  animateValue($("cBalance"), prevMetrics.balance, t.balance, formatINR, dir("balance", true));
  animateValue($("cIncome"), prevMetrics.income, t.income, formatINR, dir("income", true));
  animateValue($("cExpense"), prevMetrics.expense, t.expense, formatINR, dir("expense", false));
  animateValue($("cRate"), prevMetrics.savingsRate, t.savingsRate, (v) => `${Math.round(v)}%`, dir("savingsRate", true));

  setDeltaBadge($("deltaBalance"), t.balance, prevT.balance, false, false);
  setDeltaBadge($("deltaIncome"), t.income, prevT.income, false, false);
  setDeltaBadge($("deltaExpense"), t.expense, prevT.expense, false, true);
  setDeltaBadge($("deltaRate"), t.savingsRate, prevT.savingsRate, true, false);

  const series = monthlySeries(state.tx, month, 6);
  renderSparkline($("sparkBalance"), series.map((s) => s.income - s.expense));
  renderSparkline($("sparkIncome"), series.map((s) => s.income));
  renderSparkline($("sparkExpense"), series.map((s) => s.expense));
  renderSparkline($("sparkRate"), series.map((s) => (s.income > 0 ? Math.round(((s.income - s.expense) / s.income) * 100) : 0)));

  prevMetrics.balance = t.balance;
  prevMetrics.income = t.income;
  prevMetrics.expense = t.expense;
  prevMetrics.savingsRate = t.savingsRate;
  hasRenderedCards = true;
}

function renderIntelStrip() {
  const fc = computeForecast(state.tx, month, todayISO());
  const hs = computeHealthScore(state.tx, state.budgets, month);
  const anomalies = detectAnomalies(state.tx, month);

  $("forecastVal").textContent = formatINR(fc.projectedExpense);
  $("forecastMeta").textContent = `${formatINR(fc.dailyAvg)}/day · ${fc.daysElapsed}/${fc.daysInMonth}d`;

  $("healthVal").textContent = `${hs.score}/100`;
  $("healthMeta").textContent = hs.label;

  const pill = $("anomalyPill");
  pill.classList.toggle("has-anomalies", anomalies.length > 0);
  $("anomalyVal").textContent = `${anomalies.length} flagged`;
  $("anomalyMeta").textContent = anomalies.length
    ? `${anomalies[0].title} (${anomalies[0].ratio}x avg)`
    : "All expenses look normal";
}

function renderDonutSection() {
  const data = byCategory(state.tx.filter((x) => monthOf(x.date) === month));
  if (selectedCategory && !data.some((d) => d.category === selectedCategory)) selectedCategory = null;
  $("clearSliceFilter").hidden = !selectedCategory;
  $("donutWrap").hidden = false;
  $("donutEmpty").hidden = true;

  const total = data.reduce((s, d) => s + d.amount, 0);
  const activeItem = selectedCategory ? data.find((d) => d.category === selectedCategory) : null;
  $("donutCenterLabel").textContent = activeItem ? `${activeItem.category} (${activeItem.pct}%)` : "Total Spent";
  $("donutCenterVal").textContent = formatINR(activeItem ? activeItem.amount : total);

  if (!data.length) {
    $("donutLegend").innerHTML = '<li class="donut-empty-hint">Add your first expense to see category breakdown.</li>';
  } else {
    $("donutLegend").innerHTML = data
      .map((d, i) => {
        const active = selectedCategory === d.category;
        const dimmed = selectedCategory && !active;
        return `<li data-cat="${esc(d.category)}" class="${active ? "active" : ""}${dimmed ? " dimmed" : ""}">
          <i style="background:${CHART_COLORS[i % CHART_COLORS.length]}"></i>
          <span>${esc(d.category)}</span>
          <b>${formatINR(d.amount)}</b>
        </li>`;
      })
      .join("");
  }

  renderDonutChart({
    canvas: $("donutCanvas"),
    data,
    selectedCategory,
    reducedMotion: reducedMotion(),
    onSelectCategory(cat) {
      selectedCategory = selectedCategory === cat ? null : cat;
      renderDonutSection();
      renderBudgets();
      renderList();
    },
    onHoverCategory(cat) {
      const hoverItem = cat ? data.find((d) => d.category === cat) : activeItem;
      $("donutCenterLabel").textContent = hoverItem ? `${hoverItem.category} (${hoverItem.pct}%)` : "Total Spent";
      $("donutCenterVal").textContent = formatINR(hoverItem ? hoverItem.amount : total);
    },
  });
}

function updateBarFloatPill(info, active = false) {
  const pill = $("barFloatPill");
  if (!pill || !info) return;
  const net = info.income - info.expense;
  pill.classList.toggle("active", active);
  pill.innerHTML = `<span><strong>${esc(info.fullLabel)}</strong></span>
    <span>In: <b style="color:var(--inc)">${formatINR(info.income)}</b> · Out: <b style="color:var(--exp)">${formatINR(info.expense)}</b> · Net: <b>${net >= 0 ? "+" : ""}${formatINR(net)}</b></span>`;
}

function renderBarSection() {
  const series = monthlySeries(state.tx, month, 6);
  const defaultSummary = series[series.length - 1];
  updateBarFloatPill(defaultSummary, false);
  renderBarChart({
    canvas: $("barCanvas"),
    series,
    reducedMotion: reducedMotion(),
    onHoverMonth(item) {
      updateBarFloatPill(item || defaultSummary, Boolean(item));
    },
    async onSelectMonth(clickedMonth) {
      if (monthsList().includes(clickedMonth) && clickedMonth !== month) {
        month = clickedMonth;
        selectedCategory = null;
        await setMeta(`${userId}_selectedMonth`, month);
        syncServerRequest("/api/state/month", "POST", { month });
        renderAll();
        notify(`Viewing ${monthLabel(month)}`, "info");
      }
    },
  });
}

function renderBudgets() {
  const wrap = $("budgetWrap");
  $("editBudgetsBtn").textContent = editingBudgets ? "Done" : "Edit budgets";
  const spentMap = {};
  for (const t of state.tx) {
    if (t.type === "expense" && monthOf(t.date) === month) spentMap[t.category] = (spentMap[t.category] || 0) + t.amount;
  }

  if (editingBudgets) {
    if (!budgetDraft) budgetDraft = { ...state.budgets };
    wrap.innerHTML = `<form id="budgetForm" class="budget-form"><div class="budget-edit-list">${CATEGORIES.expense.map((cat) => {
      const limit = Number(budgetDraft[cat]) || 0;
      const spent = spentMap[cat] || 0;
      const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
      const st = limit > 0 ? (pct >= 100 ? "over" : pct >= 80 ? "warn" : "ok") : "ok";
      const tag = limit > 0 ? (st === "over" ? "Over budget" : st === "warn" ? "Near limit" : "On track") : "No limit";
      return `<div class="budget-edit-row ${st}" data-edit-cat="${esc(cat)}">
        <div class="budget-edit-top"><span>${esc(cat)}</span><input type="number" min="0" step="100" data-bcat="${esc(cat)}" value="${limit || ""}" placeholder="0"></div>
        <div class="bud-top" style="margin-bottom:4px"><small>${formatINR(spent)} spent</small><small><span class="tag">${tag}</span> · <b class="edit-meta-pct">${limit > 0 ? pct + "%" : "—"}</b></small></div>
        <div class="bar"><div class="bar-fill" style="width:${limit > 0 ? Math.min(100, pct) : 0}%"></div></div>
      </div>`;
    }).join("")}</div><small class="err" id="eBudget"></small><div class="budget-actions"><button type="button" class="btn ghost btn-sm" id="cancelBudgetBtn">Cancel</button><button type="submit" class="btn primary btn-sm">Save budgets</button></div></form>`;

    wrap.querySelectorAll("[data-bcat]").forEach((inp) => {
      inp.addEventListener("input", () => {
        const cat = inp.dataset.bcat;
        const num = inp.value === "" ? 0 : Number(inp.value);
        const row = inp.closest(".budget-edit-row");
        const spent = spentMap[cat] || 0;
        if (Number.isNaN(num) || num < 0) {
          $("eBudget").textContent = "Enter 0 or a positive budget.";
          return;
        }
        $("eBudget").textContent = "";
        if (num > 0) budgetDraft[cat] = Math.round(num * 100) / 100;
        else delete budgetDraft[cat];
        const pct = num > 0 ? Math.round((spent / num) * 100) : 0;
        const st = num > 0 ? (pct >= 100 ? "over" : pct >= 80 ? "warn" : "ok") : "ok";
        row.className = `budget-edit-row ${st}`;
        row.querySelector(".tag").textContent = num > 0 ? (st === "over" ? "Over budget" : st === "warn" ? "Near limit" : "On track") : "No limit";
        row.querySelector(".edit-meta-pct").textContent = num > 0 ? `${pct}%` : "—";
        row.querySelector(".bar-fill").style.width = `${num > 0 ? Math.min(100, pct) : 0}%`;
      });
    });

    $("cancelBudgetBtn").addEventListener("click", () => { editingBudgets = false; budgetDraft = null; renderBudgets(); });
    $("budgetForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const raw = {};
      wrap.querySelectorAll("[data-bcat]").forEach((inp) => { raw[inp.dataset.bcat] = inp.value; });
      const res = normalizeBudgets(raw);
      if (!res.valid) { $("eBudget").textContent = Object.values(res.errors)[0]; return; }
      state.budgets = res.budgets;
      await saveBudgets(userId, state.budgets);
      syncServerRequest("/api/budgets", "PUT", { budgets: state.budgets });
      editingBudgets = false;
      budgetDraft = null;
      renderBudgets();
      renderHeaderInsight();
      renderIntelStrip();
      notify("Monthly budgets saved to IndexedDB", "success");
    });
    return;
  }

  const rows = budgetStatus(state.tx, state.budgets, month);
  if (!rows.length) {
    const emptyCats = Object.keys(DEFAULT_BUDGETS);
    wrap.innerHTML = emptyCats.map((cat) => {
      const spent = spentMap[cat] || 0;
      return `<div class="bud ok">
        <div class="bud-top"><span>${esc(cat)}</span><span><span class="tag">No limit set</span> · ${formatINR(spent)} / ₹0</span></div>
        <div class="bar"><div class="bar-fill" data-target="0%" style="width:0%"></div></div>
        <small>0% used · click Edit budgets to set limits</small>
      </div>`;
    }).join("");
    return;
  }
  wrap.innerHTML = rows.map((b) => {
    const tag = b.state === "over" ? "Over budget" : b.state === "warn" ? "Near limit" : "On track";
    const match = selectedCategory === b.category;
    const dimmed = selectedCategory && !match;
    return `<div class="bud ${b.state}${match ? " highlighted" : ""}${dimmed ? " dimmed" : ""}">
      <div class="bud-top"><span>${esc(b.category)}</span><span><span class="tag">${tag}</span> · ${formatINR(b.spent)} / ${formatINR(b.limit)}</span></div>
      <div class="bar"><div class="bar-fill" data-target="${Math.min(100, b.pct)}%" style="width:0%"></div></div>
      <small>${b.pct}% used</small>
    </div>`;
  }).join("");

  requestAnimationFrame(() => {
    wrap.querySelectorAll(".bar-fill").forEach((bar) => { bar.style.width = bar.dataset.target; });
  });
}

function renderGoals() {
  const grid = $("goalsGrid");
  const items = state.goals.map(goalProgress);
  const filtered = items.filter((g) => (goalTab === "active" ? !g.completed : goalTab === "completed" ? g.completed : true));
  $("goalsSummaryBadge").textContent = `${items.length} goal${items.length === 1 ? "" : "s"}`;
  if (!filtered.length) {
    grid.innerHTML = `<p class="empty" style="grid-column:1/-1">No ${goalTab === "all" ? "" : goalTab + " "}savings goals yet.</p>`;
    return;
  }

  const R = 26;
  const C = 2 * Math.PI * R;
  const gradDef = `<svg width="0" height="0" style="position:absolute"><defs><linearGradient id="goalGrad" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#6366f1"/><stop offset="100%" stop-color="#22d3ee"/></linearGradient></defs></svg>`;
  grid.innerHTML = gradDef + filtered.map((g) => {
    const targetOffset = C * (1 - g.pct / 100);
    const isFunding = openFundGoalId === String(g.id);
    return `<article class="goal-card${g.completed ? " completed" : ""}">
      <div class="goal-top">
        <div class="ring-wrap">
          <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
            <circle class="ring-bg" cx="32" cy="32" r="${R}"/>
            <circle class="ring-fg" cx="32" cy="32" r="${R}" stroke-dasharray="${C}" stroke-dashoffset="${C}" data-offset="${targetOffset}"/>
          </svg>
          <span class="ring-pct">${g.pct}%</span>
        </div>
        <div class="goal-meta"><h3>${esc(g.icon)} ${esc(g.name)}</h3><p>${formatINR(g.saved)} / ${formatINR(g.target)}</p></div>
      </div>
      <div class="goal-actions">
        <small class="card-hint">${g.completed ? "Goal reached!" : `${formatINR(g.remaining)} to go`}</small>
        <button type="button" class="btn ghost btn-sm" data-fund-id="${esc(g.id)}">${isFunding ? "Close" : "+ Add Funds"}</button>
      </div>
      ${isFunding ? `<form class="fund-row" data-fund-form="${esc(g.id)}"><input type="number" min="1" step="100" value="1000"><button type="submit" class="btn primary btn-sm">Add</button></form>` : ""}
    </article>`;
  }).join("");

  requestAnimationFrame(() => {
    grid.querySelectorAll(".ring-fg").forEach((r) => { r.style.strokeDashoffset = r.dataset.offset; });
  });
}

function renderList() {
  const allCats = Array.from(new Set([].concat(CATEGORIES.expense, CATEGORIES.income)));
  $("qCatPills").innerHTML = [`<button type="button" class="cat-pill${!selectedCategory ? " active" : ""}" data-cat-pill="all">All</button>`]
    .concat(allCats.map((c) => `<button type="button" class="cat-pill${selectedCategory === c ? " active" : ""}" data-cat-pill="${esc(c)}">${esc(c)}</button>`))
    .join("");

  const missingRec = missingRecurringForMonth(state.tx, month);
  $("applyRecurringBtn").hidden = missingRec.length === 0;
  $("applyRecurringBtn").textContent = `↻ Sync ${missingRec.length} recurring`;

  let rows = filterTransactions(state.tx, { month, type: $("qType").value, category: selectedCategory || "all" });
  const q = ($("qSearch").value || "").trim();
  if (q) {
    const fuse = new Fuse(rows, { keys: ["title", "category"], threshold: 0.38 });
    rows = fuse.search(q).map((r) => r.item);
  } else {
    rows = sortTransactions(rows, sortBy, sortDir);
  }

  const anomalyIds = new Set(detectAnomalies(state.tx, month).map((a) => String(a.id)));
  $("countBadge").textContent = `${rows.length} in ${monthLabel(month)}`;
  $("emptyMsg").hidden = rows.length > 0;
  document.querySelectorAll("#txTable .sort-btn").forEach((btn) => {
    const active = btn.dataset.sort === sortBy;
    btn.classList.toggle("active", active);
    const ind = btn.querySelector(".sort-ind");
    if (ind) ind.textContent = active ? (sortDir === "asc" ? "↑" : "↓") : "↕";
  });

  $("txTable").querySelector("tbody").innerHTML = rows.map((t) => {
    const recBadge = t.recurring ? '<span class="rec-badge" title="Recurring monthly">↻</span>' : "";
    const anomBadge = anomalyIds.has(String(t.id)) ? '<span class="anom-badge" title="Unusually high for this category">⚠ Unusual</span>' : "";
    const txTime = formatTxTimestamp(t);
    return `<tr data-tx-id="${esc(t.id)}">
      <td>${formatShortDate(t.date)}${txTime ? `<small class="tx-time">${esc(txTime)}</small>` : ""}</td>
      <td>${esc(t.title)}${recBadge}${anomBadge}</td>
      <td><span class="pill">${esc(t.category)}</span></td>
      <td class="num amt-${t.type}">${t.type === "income" ? "+" : "−"}${formatINR(t.amount)}</td>
      <td><span class="row-actions">
        <button class="edit-btn" data-edit-id="${esc(t.id)}" aria-label="Edit ${esc(t.title)}" title="Edit">✎</button>
        <button class="del" data-id="${esc(t.id)}" aria-label="Delete ${esc(t.title)}" title="Delete">×</button>
      </span></td>
    </tr>`;
  }).join("");
}

/* AI Monthly Insights Card (cached in IndexedDB per month + fingerprint) */
async function loadAiInsightsCard(forceRefresh = false) {
  const listEl = $("aiInsightsList");
  const skel = $("aiInsightsSkeleton");
  const badge = $("aiInsightsBadge");
  const { summary } = buildMonthSnapshot(state.tx, state.budgets, state.goals, month, todayISO());
  const cacheKey = `aiInsights_${userId}_${month}`;
  const fingerprint = JSON.stringify(summary);
  const cached = await getMeta(cacheKey, null);

  if (!forceRefresh && cached && cached.fingerprint === fingerprint && Array.isArray(cached.insights)) {
    badge.textContent = cached.source === "gemini" ? "Gemini Cached" : "Local Summary";
    listEl.innerHTML = cached.insights.map((line) => `<li>${esc(line)}</li>`).join("");
    return;
  }

  skel.hidden = false;
  listEl.innerHTML = "";
  badge.textContent = "Thinking…";

  try {
    const res = await fetchMonthlyAiInsights(month, summary);
    const insights = res.insights?.length ? res.insights : ["No unusual patterns detected this month."];
    await setMeta(cacheKey, { fingerprint, insights, source: "gemini" });
    badge.textContent = res.cached ? "Server Cached" : "Gemini Live";
    listEl.innerHTML = insights.map((line) => `<li>${esc(line)}</li>`).join("");
  } catch (err) {
    const localTips = buildFallbackInsights(summary);
    if (err.code === "NO_API_KEY") {
      badge.textContent = "Add GEMINI_API_KEY";
      localTips.push("Tip: Add GEMINI_API_KEY in .env to unlock Gemini-generated monthly insights.");
    } else {
      badge.textContent = "Offline Summary";
    }
    listEl.innerHTML = localTips.map((line) => `<li>${esc(line)}</li>`).join("");
  } finally {
    skel.hidden = true;
  }
}

function buildFallbackInsights(summary) {
  const tips = [`Savings rate is ${summary.savingsRate}% with ${formatINR(summary.balance)} net balance.`];
  if (summary.topCategories[0]) {
    const top = summary.topCategories[0];
    tips.push(`Highest expense category is ${top.category} at ${formatINR(top.amount)} (${top.pct}% of spending).`);
  }
  if (summary.budgetAlerts[0]) {
    const b = summary.budgetAlerts[0];
    tips.push(`${b.category} has used ${b.pct}% of its ${formatINR(b.limit)} monthly budget.`);
  }
  if (summary.anomalies[0]) {
    const a = summary.anomalies[0];
    tips.push(`Anomaly: "${a.title}" (${formatINR(a.amount)}) is well above your ${formatINR(a.avg)} ${a.category} average.`);
  }
  return tips.slice(0, 4);
}

function setFormType(nextType) {
  formType = nextType;
  $("typeSeg").classList.toggle("income-mode", formType === "income");
  document.querySelectorAll(".seg-btn").forEach((x) => x.classList.toggle("active", x.dataset.type === formType));
  $("fCategory").innerHTML = CATEGORIES[formType].map((c) => `<option>${c}</option>`).join("");
}

function showErrors(errors) {
  [["title", "fTitle"], ["amount", "fAmount"], ["date", "fDate"], ["category", "fCategory"]].forEach(([k, id]) => {
    $("e" + k[0].toUpperCase() + k.slice(1)).textContent = errors[k] || "";
    $(id).classList.toggle("bad", !!errors[k]);
  });
}

function exitEditMode() {
  editingTxId = null;
  $("txFormHeading").textContent = "Add transaction";
  $("addTxBtn").textContent = "Add Transaction";
  $("cancelEditBtn").hidden = true;
  $("txForm").reset();
  $("fDate").value = todayISO();
  setFormType("expense");
  showErrors({});
}

function computeTripBreakdown(trip) {
  const targetMs = new Date(`${trip.targetDate}T${trip.targetTime || "06:00"}:00`).getTime();
  const diffMs = Math.max(0, targetMs - Date.now());
  const totalSec = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pct = trip.budget > 0 ? Math.min(100, Math.round((trip.saved / trip.budget) * 100)) : 0;
  const remaining = Math.max(0, trip.budget - trip.saved);
  const daysCeil = Math.max(1, Math.ceil(diffMs / 86400000));
  const weeksCeil = Math.max(1, Math.ceil(daysCeil / 7));
  return {
    expired: diffMs <= 0,
    days,
    hours,
    mins,
    secs,
    pct,
    remaining,
    dailyNeed: remaining > 0 ? Math.ceil(remaining / daysCeil) : 0,
    weeklyNeed: remaining > 0 ? Math.ceil(remaining / weeksCeil) : 0,
  };
}

function renderTrips() {
  const grid = $("tripsGrid");
  if (!grid) return;
  const trips = Array.isArray(state.trips) ? state.trips : [];
  if ($("tripsSummaryBadge")) $("tripsSummaryBadge").textContent = `${trips.length} active`;
  if (!trips.length) {
    grid.innerHTML = '<p class="empty" style="grid-column:1/-1">No trip or date-bound goals set yet. Add one above or ask the AI assistant!</p>';
    return;
  }
  grid.innerHTML = trips
    .map((tr) => {
      const info = computeTripBreakdown(tr);
      const pad = (n) => String(n).padStart(2, "0");
      return `<article class="trip-card" data-trip-id="${esc(tr.id)}">
        <div class="trip-card-head">
          <div>
            <h3>${esc(tr.name)}</h3>
            <span class="trip-schedule">${formatShortDate(tr.targetDate)} · ${esc(tr.targetTime || "06:00")}</span>
          </div>
          <div class="row-actions">
            <button type="button" class="btn ghost btn-sm" data-trip-fund="${esc(tr.id)}">+ ₹1k</button>
            <button type="button" class="del" data-trip-del="${esc(tr.id)}" aria-label="Delete ${esc(tr.name)}">×</button>
          </div>
        </div>
        <div class="trip-countdown" data-countdown-id="${esc(tr.id)}">
          <div class="cd-box"><span class="cd-val" data-part="days">${pad(info.days)}</span><span class="cd-lbl">Days</span></div>
          <div class="cd-box"><span class="cd-val" data-part="hours">${pad(info.hours)}</span><span class="cd-lbl">Hours</span></div>
          <div class="cd-box"><span class="cd-val" data-part="mins">${pad(info.mins)}</span><span class="cd-lbl">Mins</span></div>
          <div class="cd-box"><span class="cd-val" data-part="secs">${pad(info.secs)}</span><span class="cd-lbl">Secs</span></div>
        </div>
        <div class="trip-progress-row">
          <span>${formatINR(tr.saved)} / ${formatINR(tr.budget)}</span>
          <span>${info.pct}% saved</span>
        </div>
        <div class="bar ${info.pct >= 100 ? "ok" : info.pct >= 50 ? "ok" : "warn"}">
          <div class="bar-fill" style="width:${info.pct}%"></div>
        </div>
        <div class="trip-pace">
          <span>${info.remaining === 0 ? "Target fully funded!" : info.expired ? `${formatINR(info.remaining)} short (departure reached)` : `Save ${formatINR(info.dailyNeed)}/day · ${formatINR(info.weeklyNeed)}/wk`}</span>
        </div>
      </article>`;
    })
    .join("");
}

function tickClockAndTrips() {
  const now = new Date();
  if ($("liveDateText")) {
    $("liveDateText").textContent = now.toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short", year: "numeric" });
  }
  if ($("liveTimeText")) {
    const nextTime = nowTimeLabel(now);
    const el = $("liveTimeText");
    if (el.textContent !== nextTime) {
      el.textContent = nextTime;
      if (!reducedMotion()) {
        el.classList.add("tick");
        setTimeout(() => el.classList.remove("tick"), 160);
      }
    }
  }
  if ($("liveTzText")) {
    const tz = Intl.DateTimeFormat("en-IN", { timeZoneName: "short" }).formatToParts(now).find((p) => p.type === "timeZoneName")?.value || "IST";
    $("liveTzText").textContent = tz;
  }

  for (const tr of state.trips || []) {
    const box = document.querySelector(`[data-countdown-id="${CSS.escape(String(tr.id))}"]`);
    if (!box) continue;
    const info = computeTripBreakdown(tr);
    const pad = (n) => String(n).padStart(2, "0");
    for (const [part, val] of [["days", pad(info.days)], ["hours", pad(info.hours)], ["mins", pad(info.mins)], ["secs", pad(info.secs)]]) {
      const span = box.querySelector(`[data-part="${part}"]`);
      if (span && span.textContent !== val) {
        span.textContent = val;
        if (!reducedMotion()) {
          const tile = span.closest(".cd-box");
          tile?.classList.add("cd-flip");
          setTimeout(() => tile?.classList.remove("cd-flip"), 210);
        }
      }
    }
  }
}

function renderAll(refreshInsights = false) {
  renderMonthSelect();
  renderHeaderInsight();
  renderCards();
  renderIntelStrip();
  renderDonutSection();
  renderBarSection();
  renderBudgets();
  renderTrips();
  renderGoals();
  renderList();
  loadAiInsightsCard(refreshInsights);
}

function renderChatHistory(history = []) {
  const box = $("aiChatMessages");
  if (!box) return;
  box.innerHTML = '<div class="chat-msg bot">Hi! Speak or type commands like "Add 500 rupees for Food", "Delete last transaction", "Print my monthly report", or "Can I afford a ₹25,000 phone?".</div>';
  for (const m of history) {
    const el = document.createElement("div");
    el.className = `chat-msg ${m.role === "user" ? "user" : "bot"}`;
    if (m.role === "user") {
      el.textContent = m.text;
    } else {
      el.innerHTML = `<p style="margin:0">${esc(m.text)}</p>` +
        (m.highlights?.length ? `<ul>${m.highlights.map((h) => `<li>${esc(h)}</li>`).join("")}</ul>` : "");
    }
    box.appendChild(el);
  }
  box.scrollTop = box.scrollHeight;
}

async function reconcileServerState(srv) {
  if (!srv || !Array.isArray(srv.tx)) return;
  if (srv.profile) {
    currentProfile = srv.profile;
    if ($("profileNameLabel")) $("profileNameLabel").textContent = currentProfile.name || "Guest";
  }
  const serverHasData = srv.tx.length > 0 || Object.keys(srv.budgets || {}).length > 0 || (srv.goals || []).length > 0 || (srv.trips || []).length > 0;
  const localHasData = state.tx.length > 0 || Object.keys(state.budgets || {}).length > 0 || (state.goals || []).length > 0 || (state.trips || []).length > 0;

  /* On ephemeral serverless environments (like Vercel /tmp), re-hydrate backend from browser storage instead of wiping local data */
  if (!serverHasData && localHasData) {
    if (state.tx.length) syncServerRequest("/api/transactions/bulk", "POST", { transactions: state.tx });
    if (Object.keys(state.budgets || {}).length) syncServerRequest("/api/budgets", "PUT", { budgets: state.budgets });
    for (const g of state.goals || []) syncServerRequest("/api/goals", "POST", g);
    for (const tr of state.trips || []) syncServerRequest("/api/trips", "POST", tr);
    return;
  }

  state.tx = srv.tx;
  state.budgets = srv.budgets || {};
  state.goals = Array.isArray(srv.goals) ? srv.goals : [];
  state.trips = Array.isArray(srv.trips) ? srv.trips : [];
  month = srv.selectedMonth || month;
  await saveTransactions(userId, state.tx);
  await saveBudgets(userId, state.budgets);
  await saveGoals(userId, state.goals);
  await saveTrips(userId, state.trips);
  await setMeta(`${userId}_selectedMonth`, month);
  renderChatHistory(srv.chatHistory || []);
  renderAll(false);
}

async function switchActiveProfile(newUserId, profileObj = null) {
  userId = newUserId;
  setActiveUserId(userId);
  if (profileObj) currentProfile = profileObj;
  if ($("profileNameLabel")) $("profileNameLabel").textContent = currentProfile.name || "Guest";
  selectedCategory = null;
  editingTxId = null;
  editingBudgets = false;
  budgetDraft = null;
  hasRenderedCards = false;
  prevMetrics.balance = 0;
  prevMetrics.income = 0;
  prevMetrics.expense = 0;
  prevMetrics.savingsRate = 0;
  state = await loadInitialState(userId);
  month = state.selectedMonth || todayISO().slice(0, 7);
  renderChatHistory([]);
  renderAll(false);
  try {
    const srv = await fetchServerState();
    await reconcileServerState(srv);
  } catch { /* offline: keep local IndexedDB + localStorage profile state */ }
}

/* Wire Events & Libraries */
async function boot() {
  state = await loadInitialState(userId);
  month = state.selectedMonth || todayISO().slice(0, 7);
  document.documentElement.setAttribute("data-theme", state.theme || "dark");

  createIcons({
    icons: { Command, Upload, Download, FileText, Sparkles, RefreshCw, Camera, Wand2, Bot, LayoutDashboard, PieChart, Plus, Target, Mic, Volume2, VolumeX, User, CalendarClock },
  });

  if (clockTimer) clearInterval(clockTimer);
  tickClockAndTrips();
  clockTimer = setInterval(tickClockAndTrips, 1000);
  if ($("tripDate") && !$("tripDate").value) {
    const plus2Weeks = new Date(Date.now() + 14 * 86400000);
    $("tripDate").value = `${plus2Weeks.getFullYear()}-${String(plus2Weeks.getMonth() + 1).padStart(2, "0")}-${String(plus2Weeks.getDate()).padStart(2, "0")}`;
  }

  const savedVoice = await getMeta("voiceReplyEnabled", true);
  voiceReplyEnabled = savedVoice !== false;
  if ($("aiVoiceToggle")) $("aiVoiceToggle").setAttribute("aria-pressed", String(voiceReplyEnabled));

  /* Sync initial state from SQLite (wealthwise.db) scoped by X-User-Id */
  fetchServerState().then(reconcileServerState).catch(() => {});

  if (!reducedMotion()) {
    VanillaTilt.init(document.querySelectorAll(".tilt-card"), {
      max: 2.5,
      speed: 400,
      glare: false,
      scale: 1.008,
    });
    document.querySelectorAll(".spotlight-card, .panel, .intel-pill").forEach((card) => {
      card.addEventListener("pointermove", (e) => {
        const rect = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${Math.round(((e.clientX - rect.left) / rect.width) * 100)}%`);
        card.style.setProperty("--my", `${Math.round(((e.clientY - rect.top) / rect.height) * 100)}%`);
      });
    });
    document.querySelectorAll(".magnetic-btn").forEach((btn) => {
      btn.addEventListener("pointermove", (e) => {
        const rect = btn.getBoundingClientRect();
        const dx = ((e.clientX - rect.left) / rect.width - 0.5) * 6;
        const dy = ((e.clientY - rect.top) / rect.height - 0.5) * 5;
        btn.style.transform = `translate(${dx.toFixed(1)}px, ${(dy - 2).toFixed(1)}px) scale(1.015)`;
      });
      btn.addEventListener("pointerleave", () => {
        btn.style.transform = "";
      });
    });
    import("./coin3d.js").then(({ mountBalanceCoin }) => {
      destroyCoin3D = mountBalanceCoin($("coin3dMount"));
    }).catch(() => {});
  }

  /* Mount Interactive 3D AI Robot (supports reduced-motion SVG fallback cleanly) */
  import("./robot3d.js")
    .then(({ mountAiRobot }) => {
      robotController = mountAiRobot($("robot3dMount"), { reducedMotion: reducedMotion() });
      setRobotState(
        baselineRobotMood(),
        aiHealth.aiConfigured ? "3D Co-Pilot" : aiHealth.ok ? "API key needed" : "Offline mode"
      );
    })
    .catch(() => {});

  /* Button Click Ripple + Global Hover/Click Reactions for 3D Robot */
  document.addEventListener("pointerenter", (e) => {
    const target = e.target.closest?.(".btn, .chip-btn, #aiChatFab, .seg-btn");
    if (!target) return;
    if (target.classList.contains("danger")) robotReact("alert", 420);
    else if (target.id === "aiChatFab") robotReact("wave", 580);
    else robotReact("perk", 450);
  }, true);

  document.addEventListener("click", (e) => {
    const btn = e.target.closest?.(".btn, .chip-btn, .ai-chat-fab");
    if (!btn) return;
    if (!reducedMotion() && btn.classList.contains("btn")) {
      const rect = btn.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height);
      const ripple = document.createElement("span");
      ripple.className = "btn-ripple";
      ripple.style.width = ripple.style.height = `${size}px`;
      ripple.style.left = `${e.clientX - rect.left - size / 2}px`;
      ripple.style.top = `${e.clientY - rect.top - size / 2}px`;
      btn.appendChild(ripple);
      ripple.addEventListener("animationend", () => ripple.remove(), { once: true });
    }
    if (!btn.classList.contains("danger")) robotReact("perk", 420);
  });

  $("fDate").value = todayISO();
  setFormType("expense");
  renderAll(false);

  /* Check Backend AI + SQLite Health (honest status without assuming AI works unconfigured) */
  aiHealth = await fetchAiHealth();
  $("aiStatusDot").className = `sync-dot ${aiHealth.aiConfigured ? "synced" : aiHealth.ok ? "offline" : "local"}`;
  $("aiStatusLabel").textContent = aiHealth.aiConfigured
    ? "AI & SQLite Synced"
    : aiHealth.ok
    ? "SQLite Synced · Key Needed"
    : "Local IndexedDB";
  setRobotState(
    baselineRobotMood(),
    aiHealth.aiConfigured ? "AI Ready" : aiHealth.ok ? "Key Needed" : "Offline",
    aiHealth.aiConfigured
      ? `Voice, 3D robot & Gemini (${aiHealth.model || "configured"})`
      : aiHealth.ok
      ? "Set GEMINI_API_KEY in fintrack/.env to enable AI"
      : "Backend offline — core tracker active locally"
  );

  /* Cinematic 1.6s SVG Logo Pre-Loader & Bento Reveal (skippable) */
  const splash = $("splashScreen");
  let splashTl = null;
  let entrancePlayed = false;

  function playBentoEntrance() {
    if (entrancePlayed || reducedMotion()) return;
    entrancePlayed = true;
    gsap.from(".card", { y: 20, opacity: 0, duration: 0.55, stagger: 0.06, ease: "power3.out", clearProps: "transform,opacity" });
    gsap.from("main .panel, .intel-pill", { y: 18, opacity: 0, duration: 0.5, stagger: 0.04, delay: 0.08, ease: "power3.out", clearProps: "transform,opacity" });
  }

  function dismissSplash() {
    if (splashTl) splashTl.kill();
    if (splash && !splash.classList.contains("done")) {
      splash.classList.add("done");
    }
    playBentoEntrance();
  }

  if ($("skipSplashBtn")) $("skipSplashBtn").addEventListener("click", dismissSplash);
  if (splash) splash.addEventListener("click", (e) => { if (e.target === splash) dismissSplash(); });

  if (reducedMotion()) {
    dismissSplash();
  } else {
    splashTl = gsap.timeline({ onComplete: dismissSplash });
    splashTl
      .to(".splash-w", { strokeDashoffset: 0, duration: 0.7, ease: "power2.inOut" })
      .from(".splash-title", { y: 12, opacity: 0, duration: 0.35, ease: "power3.out" }, "-=0.2")
      .from(".splash-sub", { y: 10, opacity: 0, duration: 0.3, ease: "power3.out" }, "-=0.18")
      .to(splash, { opacity: 0, y: -28, duration: 0.42, delay: 0.25, ease: "power3.inOut" });
  }

  /* Theme Toggle */
  $("themeToggle").addEventListener("click", async () => {
    const cur = document.documentElement.getAttribute("data-theme") || "dark";
    const next = cur === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    await setMeta("theme", next);
    renderBarSection();
    notify(`Switched to ${next === "dark" ? "Dark" : "Light"} mode`, "info");
  });

  /* Segmented Type Toggle */
  document.querySelectorAll(".seg-btn").forEach((b) => b.addEventListener("click", () => setFormType(b.dataset.type)));

  /* Auto-Categorize while typing description */
  let catTimer = null;
  $("fTitle").addEventListener("input", () => {
    clearTimeout(catTimer);
    const val = $("fTitle").value.trim();
    const hintEl = $("catSuggestHint");
    if (val.length < 3) { hintEl.hidden = true; return; }
    const localCat = suggestCategoryLocal(val, formType);
    if (localCat) {
      hintEl.textContent = `Suggested: ${localCat}`;
      hintEl.dataset.cat = localCat;
      hintEl.hidden = false;
    }
    if (!aiHealth.aiConfigured) return;
    catTimer = setTimeout(async () => {
      try {
        const res = await suggestCategoryAI(val, formType);
        if (res.category && $("fTitle").value.trim() === val) {
          hintEl.textContent = `AI: ${res.category}`;
          hintEl.dataset.cat = res.category;
          hintEl.hidden = false;
        }
      } catch { /* silent fallback to local suggestion */ }
    }, 450);
  });
  $("catSuggestHint").addEventListener("click", () => {
    const cat = $("catSuggestHint").dataset.cat;
    if (cat && CATEGORIES[formType].includes(cat)) {
      $("fCategory").value = cat;
      $("catSuggestHint").hidden = true;
    }
  });

  /* Add / Edit Transaction Submit */
  $("txForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const tx = {
      type: formType,
      title: $("fTitle").value,
      amount: $("fAmount").value,
      date: $("fDate").value,
      category: $("fCategory").value,
      recurring: $("fRecurring").checked,
    };
    const res = validateTransaction(tx);
    showErrors(res.errors);
    if (!res.valid) return;

    const cleanTx = {
      id: editingTxId || `tx_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      type: tx.type,
      title: tx.title.trim(),
      amount: Number(tx.amount),
      category: tx.category,
      date: tx.date,
      time: nowTimeLabel(),
      createdAt: new Date().toISOString(),
      recurring: tx.recurring,
    };

    if (editingTxId) {
      const targetId = editingTxId;
      state.tx = state.tx.map((t) => (String(t.id) === String(targetId) ? cleanTx : t));
      await saveTransactions(userId, state.tx);
      syncServerRequest(`/api/transactions/${encodeURIComponent(targetId)}`, "PUT", cleanTx);
      month = monthOf(cleanTx.date);
      await setMeta(`${userId}_selectedMonth`, month);
      syncServerRequest("/api/state/month", "POST", { month });
      exitEditMode();
      renderAll(false);
      notify(`Updated "${cleanTx.title}"`, "success");
      return;
    }

    state.tx.push(cleanTx);
    await saveTransactions(userId, state.tx);
    syncServerRequest("/api/transactions", "POST", cleanTx);
    month = monthOf(cleanTx.date);
    selectedCategory = null;
    await setMeta(`${userId}_selectedMonth`, month);
    syncServerRequest("/api/state/month", "POST", { month });
    $("txForm").reset();
    $("fDate").value = cleanTx.date;
    $("catSuggestHint").hidden = true;
    showErrors({});
    renderAll(false);
    robotReact(cleanTx.type === "income" ? "celebrate" : "expense", 850);
    notify(`${cleanTx.type === "income" ? "+" : "−"}${formatINR(cleanTx.amount)} saved to WealthWise`, "success");
  });

  $("cancelEditBtn").addEventListener("click", exitEditMode);

  /* AI Natural-Language Entry + Preview + Confirm */
  $("nlParseBtn").addEventListener("click", async () => {
    const text = $("nlInput").value.trim();
    if (text.length < 2) { robotReact("alert"); notify("Enter e.g. 'spent 250 on pizza yesterday'", "error"); return; }
    $("nlThinking").hidden = false;
    $("nlPreview").hidden = true;
    setRobotState("thinking", "Parsing…");
    try {
      const res = await parseNaturalEntry(text, todayISO());
      pendingNlEntry = res.entry;
      $("nlPreviewText").innerHTML = `<strong>${esc(pendingNlEntry.type.toUpperCase())}</strong> · ${esc(pendingNlEntry.title)} · <b>${formatINR(pendingNlEntry.amount)}</b> · ${esc(pendingNlEntry.category)} · ${pendingNlEntry.date}`;
      $("nlPreview").hidden = false;
      robotReact("celebrate");
    } catch (err) {
      robotReact("alert");
      notify(err.message || "AI parse unavailable", "error");
    } finally {
      $("nlThinking").hidden = true;
      setRobotState(baselineRobotMood(), aiHealth.aiConfigured ? "AI Ready" : "Key Needed");
    }
  });

  $("nlConfirmBtn").addEventListener("click", async () => {
    if (!pendingNlEntry) return;
    const entry = { ...pendingNlEntry, id: `tx_${Date.now()}`, time: nowTimeLabel(), createdAt: new Date().toISOString(), recurring: false };
    state.tx.push(entry);
    await saveTransactions(userId, state.tx);
    syncServerRequest("/api/transactions", "POST", entry);
    month = monthOf(entry.date);
    await setMeta(`${userId}_selectedMonth`, month);
    syncServerRequest("/api/state/month", "POST", { month });
    pendingNlEntry = null;
    $("nlInput").value = "";
    $("nlPreview").hidden = true;
    renderAll(false);
    notify(`${formatINR(entry.amount)} "${entry.title}" added via AI`, "success");
  });
  $("nlDiscardBtn").addEventListener("click", () => { pendingNlEntry = null; $("nlPreview").hidden = true; });

  /* AI Receipt Scanner */
  $("scanReceiptBtn").addEventListener("click", () => $("receiptInput").click());
  $("receiptInput").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    $("receiptInput").value = "";
    if (!file) return;
    $("nlThinking").hidden = false;
    try {
      const base64 = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = reject;
        r.readAsDataURL(file);
      });
      const res = await scanReceiptImage(base64, file.type || "image/jpeg");
      const rec = res.receipt;
      setFormType("expense");
      $("fTitle").value = rec.title;
      $("fAmount").value = rec.amount;
      $("fDate").value = rec.date;
      $("fCategory").value = rec.category;
      notify(`Receipt scanned: ${rec.title} (${formatINR(rec.amount)}) — review & submit`, "info");
    } catch (err) {
      notify(err.message || "Receipt scan failed", "error");
    } finally {
      $("nlThinking").hidden = true;
    }
  });

  /* Donut Legend & Clear Filter */
  $("donutLegend").addEventListener("click", (e) => {
    const li = e.target.closest("[data-cat]");
    if (!li) return;
    selectedCategory = selectedCategory === li.dataset.cat ? null : li.dataset.cat;
    renderDonutSection();
    renderBudgets();
    renderList();
  });
  $("clearSliceFilter").addEventListener("click", () => {
    selectedCategory = null;
    renderDonutSection();
    renderBudgets();
    renderList();
  });

  /* Month Selector, Search, Filters, Sorting & Transactions CRUD with Undo */
  $("monthSelect").addEventListener("change", async (e) => {
    month = e.target.value;
    selectedCategory = null;
    await setMeta(`${userId}_selectedMonth`, month);
    syncServerRequest("/api/state/month", "POST", { month });
    renderAll(false);
  });
  $("qSearch").addEventListener("input", renderList);
  $("qType").addEventListener("change", renderList);
  $("qCatPills").addEventListener("click", (e) => {
    const pill = e.target.closest("[data-cat-pill]");
    if (!pill) return;
    const val = pill.dataset.catPill;
    selectedCategory = val === "all" ? null : (selectedCategory === val ? null : val);
    renderDonutSection();
    renderBudgets();
    renderList();
  });

  $("txTable").addEventListener("click", async (e) => {
    const sortBtn = e.target.closest(".sort-btn");
    if (sortBtn) {
      const col = sortBtn.dataset.sort;
      if (sortBy === col) sortDir = sortDir === "asc" ? "desc" : "asc";
      else { sortBy = col; sortDir = col === "title" || col === "category" ? "asc" : "desc"; }
      renderList();
      return;
    }
    const editBtn = e.target.closest(".edit-btn");
    if (editBtn) {
      const tx = state.tx.find((t) => String(t.id) === String(editBtn.dataset.editId));
      if (!tx) return;
      editingTxId = tx.id;
      $("txFormHeading").textContent = "Edit transaction";
      $("addTxBtn").textContent = "Save Changes";
      $("cancelEditBtn").hidden = false;
      setFormType(tx.type);
      $("fTitle").value = tx.title;
      $("fAmount").value = tx.amount;
      $("fDate").value = tx.date;
      $("fCategory").value = tx.category;
      $("fRecurring").checked = Boolean(tx.recurring);
      $("txForm").scrollIntoView({ behavior: "smooth", block: "nearest" });
      $("fTitle").focus();
      return;
    }
    const delBtn = e.target.closest(".del");
    if (!delBtn) return;
    const id = delBtn.dataset.id;
    const removed = state.tx.find((t) => String(t.id) === String(id));
    if (!removed) return;
    if (String(editingTxId) === String(id)) exitEditMode();
    const row = delBtn.closest("tr");
    if (row) row.classList.add("tx-row-exit");
    setTimeout(async () => {
      state.tx = state.tx.filter((t) => String(t.id) !== String(id));
      await saveTransactions(userId, state.tx);
      syncServerRequest(`/api/transactions/${encodeURIComponent(id)}`, "DELETE");
      renderAll(false);
      notify(`Removed "${removed.title}"`, "info", async () => {
        state.tx.push(removed);
        await saveTransactions(userId, state.tx);
        syncServerRequest("/api/transactions", "POST", removed);
        renderAll(false);
        robotReact("celebrate");
        notify(`Restored "${removed.title}"`, "success");
      });
      robotReact("alert");
    }, row ? 220 : 0);
  });

  $("applyRecurringBtn").addEventListener("click", async () => {
    const items = missingRecurringForMonth(state.tx, month);
    if (!items.length) return;
    const added = items.map((item, i) => ({ ...item, id: `rec_${Date.now()}_${i}` }));
    state.tx.push(...added);
    await saveTransactions(userId, state.tx);
    syncServerRequest("/api/transactions/bulk", "POST", { transactions: added });
    renderAll(false);
    notify(`Synced ${items.length} recurring item${items.length === 1 ? "" : "s"}`, "success");
  });

  /* Budgets & Goals */
  $("editBudgetsBtn").addEventListener("click", () => {
    editingBudgets = !editingBudgets;
    budgetDraft = editingBudgets ? { ...state.budgets } : null;
    renderBudgets();
  });
  $("goalTabs").addEventListener("click", (e) => {
    const tab = e.target.closest("[data-goaltab]");
    if (!tab) return;
    goalTab = tab.dataset.goaltab;
    document.querySelectorAll(".goal-tab").forEach((t) => t.classList.toggle("active", t === tab));
    renderGoals();
  });
  $("collapseGoalsBtn").addEventListener("click", () => {
    const collapsed = !$("goalsBody").hidden;
    $("goalsBody").hidden = collapsed;
    $("collapseGoalsBtn").textContent = collapsed ? "Expand" : "Collapse";
  });
  $("addGoalToggleBtn").addEventListener("click", () => {
    $("newGoalForm").hidden = !$("newGoalForm").hidden;
    if (!$("newGoalForm").hidden) $("gName").focus();
  });
  $("newGoalForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = $("gName").value.trim();
    const target = Number($("gTarget").value);
    const saved = Math.max(0, Number($("gSaved").value) || 0);
    if (!name || !Number.isFinite(target) || target <= 0) { notify("Enter a goal name and positive target", "error"); return; }
    const newGoal = { id: `g_${Date.now()}`, name, icon: "🎯", saved, target };
    state.goals.push(newGoal);
    await saveGoals(userId, state.goals);
    syncServerRequest("/api/goals", "POST", newGoal);
    $("newGoalForm").reset();
    $("newGoalForm").hidden = true;
    renderGoals();
    notify(`Created goal "${name}"`, "success");
  });
  $("goalsGrid").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-fund-id]");
    if (!btn) return;
    openFundGoalId = openFundGoalId === btn.dataset.fundId ? null : btn.dataset.fundId;
    renderGoals();
  });
  $("goalsGrid").addEventListener("submit", async (e) => {
    const form = e.target.closest("[data-fund-form]");
    if (!form) return;
    e.preventDefault();
    const id = form.dataset.fundForm;
    const amt = form.querySelector("input").value;
    const prevGoal = state.goals.find((g) => String(g.id) === String(id));
    const wasCompleted = prevGoal ? goalProgress(prevGoal).completed : false;
    const res = addGoalFunds(state.goals, id, amt);
    if (!res.valid) { notify(res.error, "error"); return; }
    state.goals = res.goals;
    await saveGoals(userId, state.goals);
    syncServerRequest(`/api/goals/${encodeURIComponent(id)}/funds`, "POST", { amount: Number(amt) });
    const goal = state.goals.find((g) => String(g.id) === String(id));
    const nowCompleted = goal ? goalProgress(goal).completed : false;
    openFundGoalId = null;
    renderGoals();
    if (!wasCompleted && nowCompleted) {
      if (!reducedMotion()) confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 } });
      notify(`Goal "${goal.name}" 100% funded!`, "success");
    } else {
      notify(`+${formatINR(Number(amt))} added to ${goal?.name || "goal"}`, "success");
    }
  });

  /* CSV Import/Export, PDF Report, Sample Data, Clear All */
  $("importBtn").addEventListener("click", () => $("importFile").click());
  $("importFile").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    $("importFile").value = "";
    if (!file) return;
    const text = await file.text();
    const res = parseTransactionsCSV(text);
    if (!res.imported.length) { notify("No valid transactions found in CSV", "error"); return; }
    const importedItems = res.imported.map((item, i) => ({ ...item, id: `csv_${Date.now()}_${i}` }));
    state.tx.push(...importedItems);
    await saveTransactions(userId, state.tx);
    syncServerRequest("/api/transactions/bulk", "POST", { transactions: importedItems });
    month = monthOf(res.imported[0].date);
    await setMeta(`${userId}_selectedMonth`, month);
    syncServerRequest("/api/state/month", "POST", { month });
    renderAll(false);
    notify(`Imported ${res.imported.length} transaction${res.imported.length === 1 ? "" : "s"}`, "success");
  });

  $("exportBtn").addEventListener("click", () => {
    const rows = sortTransactions(filterTransactions(state.tx, { month }), "date", "desc");
    exportTransactionsCSV(rows, `wealthwise-${month}.csv`);
    robotReact("scan");
    notify(`Exported wealthwise-${month}.csv`, "info");
  });

  $("pdfBtn").addEventListener("click", () => {
    const monthRows = sortTransactions(filterTransactions(state.tx, { month }), "date", "desc");
    downloadMonthlyPDF({
      month,
      totals: totals(monthRows),
      forecast: computeForecast(state.tx, month, todayISO()),
      health: computeHealthScore(state.tx, state.budgets, month),
      budgets: budgetStatus(state.tx, state.budgets, month),
      transactions: monthRows,
    });
    robotReact("scan");
    notify(`Downloaded wealthwise-report-${month}.pdf`, "success");
  });

  $("resetBtn").addEventListener("click", async () => {
    const srvReset = await syncServerRequest("/api/state/reset", "POST");
    if (srvReset && Array.isArray(srvReset.tx)) {
      state.tx = srvReset.tx;
      state.budgets = srvReset.budgets || { ...DEFAULT_BUDGETS };
      state.goals = srvReset.goals || defaultGoals();
    } else {
      state.tx = buildSampleTransactions();
      state.budgets = { ...DEFAULT_BUDGETS };
      state.goals = defaultGoals();
    }
    month = todayISO().slice(0, 7);
    selectedCategory = null;
    await saveTransactions(userId, state.tx);
    await saveBudgets(userId, state.budgets);
    await saveGoals(userId, state.goals);
    await setMeta(`${userId}_selectedMonth`, month);
    renderAll(true);
    notify("Sample data restored", "info");
  });

  $("clearBtn").addEventListener("click", () => { $("clearModal").hidden = false; });
  $("cancelClearBtn").addEventListener("click", () => { $("clearModal").hidden = true; });
  $("clearModal").addEventListener("click", (e) => { if (e.target === $("clearModal")) $("clearModal").hidden = true; });
  $("confirmClearBtn").addEventListener("click", async () => {
    $("clearModal").hidden = true;
    state.tx = [];
    await saveTransactions(userId, []);
    syncServerRequest("/api/transactions", "DELETE");
    renderAll(false);
    notify("All transactions cleared", "info");
  });

  /* AI Insights Refresh */
  $("refreshAiInsightsBtn").addEventListener("click", () => loadAiInsightsCard(true));

  /* Floating 3D Robot & AI Autonomous Controller (Voice + Function Calling + Real UI Sync) */
  const toggleChat = (open) => {
    $("aiChatDrawer").hidden = !open;
    if (open) {
      robotReact("wave", 850);
      setRobotState(
        aiHealth.aiConfigured ? "curious" : "needs_key",
        aiHealth.aiConfigured ? "Listening" : "Key Needed"
      );
      $("aiChatInput").focus();
    } else {
      setRobotState(baselineRobotMood(), aiHealth.aiConfigured ? "AI Ready" : aiHealth.ok ? "Key Needed" : "Offline");
    }
  };
  $("aiChatFab").addEventListener("click", () => toggleChat($("aiChatDrawer").hidden));
  $("closeChatBtn").addEventListener("click", () => toggleChat(false));

  function speakText(text) {
    if (!voiceReplyEnabled || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const spoken = String(text || "").replace(/₹\s*/g, "rupees ");
      const utter = new SpeechSynthesisUtterance(spoken);
      const voices = window.speechSynthesis.getVoices();
      const inVoice = voices.find((v) => /en[-_]IN/i.test(v.lang));
      if (inVoice) utter.voice = inVoice;
      utter.rate = 1.02;
      utter.onstart = () => setRobotState("speaking", "Speaking…");
      utter.onend = () => setRobotState(baselineRobotMood(), aiHealth.aiConfigured ? "AI Ready" : "Key Needed");
      window.speechSynthesis.speak(utter);
    } catch { /* ignore speech synthesis errors */ }
  }

  if ($("aiVoiceToggle")) {
    $("aiVoiceToggle").addEventListener("click", async () => {
      voiceReplyEnabled = !voiceReplyEnabled;
      $("aiVoiceToggle").setAttribute("aria-pressed", String(voiceReplyEnabled));
      await setMeta("voiceReplyEnabled", voiceReplyEnabled);
      if (!voiceReplyEnabled && "speechSynthesis" in window) window.speechSynthesis.cancel();
      notify(voiceReplyEnabled ? "Voice replies enabled" : "Voice replies muted", "info");
    });
  }

  async function applyAiControllerEffects(reply) {
    if (reply.stateChanged && reply.state) {
      state.tx = Array.isArray(reply.state.tx) ? reply.state.tx : state.tx;
      state.budgets = reply.state.budgets || state.budgets;
      state.goals = Array.isArray(reply.state.goals) ? reply.state.goals : state.goals;
      state.trips = Array.isArray(reply.state.trips) ? reply.state.trips : state.trips;
      await saveTransactions(userId, state.tx);
      await saveBudgets(userId, state.budgets);
      await saveGoals(userId, state.goals);
      await saveTrips(userId, state.trips);
    }
    let switchedMonth = false;
    for (const act of reply.uiActions || []) {
      if (act.type === "switch_month" && act.month) {
        month = act.month;
        selectedCategory = null;
        await setMeta(`${userId}_selectedMonth`, month);
        switchedMonth = true;
      } else if (act.type === "set_trip_goal" && act.trip) {
        const panel = $("tripPlannerPanel");
        if (panel) panel.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "nearest" });
        notify(`Trip countdown active: ${act.trip.name}`, "success");
      } else if (act.type === "export_or_print") {
        if (act.format === "csv") {
          const rows = sortTransactions(filterTransactions(state.tx, { month }), "date", "desc");
          exportTransactionsCSV(rows, `wealthwise-${month}.csv`);
          notify(`Exported wealthwise-${month}.csv`, "success");
        } else {
          setTimeout(() => window.print(), 250);
          notify("Opening monthly report print view", "info");
        }
      }
    }
    if (reply.stateChanged || switchedMonth) {
      if (reply.actions?.some((a) => a.name === "add_transaction" && a.result?.added?.date)) {
        const addedDate = reply.actions.find((a) => a.name === "add_transaction").result.added.date;
        month = monthOf(addedDate);
        await setMeta(`${userId}_selectedMonth`, month);
      }
      renderAll(false);
    }
  }

  async function sendChatQuestion(question) {
    const msgBox = $("aiChatMessages");
    const qEl = document.createElement("div");
    qEl.className = "chat-msg user";
    qEl.textContent = question;
    msgBox.appendChild(qEl);
    msgBox.scrollTop = msgBox.scrollHeight;

    $("aiChatThinking").hidden = false;
    setRobotState("thinking", "Thinking…", "Gemini is thinking…");
    try {
      const { chatSnapshot } = buildMonthSnapshot(state.tx, state.budgets, state.goals, month, todayISO());
      const reply = await askWealthWiseChat(question, chatSnapshot, month);
      await applyAiControllerEffects(reply);
      const botEl = document.createElement("div");
      botEl.className = "chat-msg bot";
      botEl.innerHTML = `<p style="margin:0">${esc(reply.answer)}</p>` +
        (reply.highlights?.length ? `<ul>${reply.highlights.map((h) => `<li>${esc(h)}</li>`).join("")}</ul>` : "");
      msgBox.appendChild(botEl);
      robotReact(reply.stateChanged ? "celebrate" : "wave", 900);
      setRobotState("happy", "Done", "Voice, 3D robot & SQLite live sync");
      speakText(reply.answer);
    } catch (err) {
      const botEl = document.createElement("div");
      botEl.className = "chat-msg bot";
      botEl.textContent = err.message || "AI assistant is offline right now.";
      msgBox.appendChild(botEl);
      robotReact("alert", 850);
      setRobotState(err.code === "NO_API_KEY" ? "needs_key" : "alert", err.code === "NO_API_KEY" ? "Key Needed" : "AI Error", err.message);
    } finally {
      $("aiChatThinking").hidden = true;
      msgBox.scrollTop = msgBox.scrollHeight;
    }
  }

  /* Web Speech API Voice Recognition (English & Hinglish) */
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition = null;
  let isListening = false;

  if ($("aiMicBtn")) {
    $("aiMicBtn").addEventListener("click", () => {
      if (!SpeechRec) {
        notify("Voice input requires Chrome or Edge (Web Speech API).", "error");
        return;
      }
      if (isListening && recognition) {
        recognition.stop();
        return;
      }
      recognition = new SpeechRec();
      recognition.lang = "en-IN";
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        isListening = true;
        $("aiMicBtn").classList.add("listening");
        $("aiChatInput").placeholder = "Listening… speak now";
        setRobotState("listening", "Listening…", "Listening for voice command…");
      };
      recognition.onresult = (event) => {
        let interim = "";
        let finalTxt = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) finalTxt += transcript;
          else interim += transcript;
        }
        $("aiChatInput").value = (finalTxt || interim).trim();
        if (finalTxt.trim()) {
          const cmd = finalTxt.trim();
          $("aiChatInput").value = "";
          sendChatQuestion(cmd);
        }
      };
      recognition.onerror = (event) => {
        if (event.error !== "aborted") notify(`Voice error: ${event.error}`, "error");
      };
      recognition.onend = () => {
        isListening = false;
        $("aiMicBtn").classList.remove("listening");
        $("aiChatInput").placeholder = "Type or speak a command…";
        setRobotState(baselineRobotMood(), aiHealth.aiConfigured ? "AI Ready" : "Key Needed");
      };
      recognition.start();
    });
  }

  $("aiChatChips").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-q]");
    if (chip) sendChatQuestion(chip.dataset.q);
  });
  $("aiChatForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = $("aiChatInput").value.trim();
    if (!q) return;
    $("aiChatInput").value = "";
    sendChatQuestion(q);
  });

  /* Ctrl+K Quick Add Modal & Hotkeys */
  const openQuickAdd = () => {
    $("quickAddModal").hidden = false;
    $("quickAddInput").value = "";
    $("quickAddPreview").textContent = "Type an expense or income to preview…";
    $("quickAddInput").focus();
  };
  const closeQuickAdd = () => { $("quickAddModal").hidden = true; };
  $("quickAddBtn").addEventListener("click", openQuickAdd);
  $("closeQuickAddBtn").addEventListener("click", closeQuickAdd);
  $("cancelQuickAddBtn").addEventListener("click", closeQuickAdd);
  $("quickAddModal").addEventListener("click", (e) => { if (e.target === $("quickAddModal")) closeQuickAdd(); });
  $("quickAddForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = $("quickAddInput").value.trim();
    if (!text) return;
    $("quickAddPreview").textContent = "AI is parsing…";
    try {
      const res = await parseNaturalEntry(text, todayISO());
      const entry = { ...res.entry, id: `tx_${Date.now()}`, time: nowTimeLabel(), createdAt: new Date().toISOString(), recurring: false };
      state.tx.push(entry);
      await saveTransactions(userId, state.tx);
      syncServerRequest("/api/transactions", "POST", entry);
      month = monthOf(entry.date);
      await setMeta(`${userId}_selectedMonth`, month);
      syncServerRequest("/api/state/month", "POST", { month });
      closeQuickAdd();
      renderAll(false);
      notify(`${formatINR(entry.amount)} "${entry.title}" added`, "success");
    } catch (err) {
      $("quickAddPreview").textContent = err.message || "Add GEMINI_API_KEY in .env or use the main form.";
    }
  });

  /* Profile Switcher & Isolated Workspace Modal */
  async function refreshProfileList() {
    const listEl = $("profileList");
    if (!listEl) return;
    try {
      const data = await fetchProfiles();
      const profiles = data.profiles || [];
      if (!profiles.length) {
        listEl.innerHTML = '<small class="muted">No saved profiles yet. Create one below.</small>';
        return;
      }
      listEl.innerHTML = profiles
        .map((p) => `<button type="button" class="profile-item${p.id === userId ? " active" : ""}" data-pid="${esc(p.id)}" data-pname="${esc(p.name)}" data-pin="${p.hasPin ? "1" : "0"}">
          <div><strong>${esc(p.name)}</strong><br><small>${p.email ? esc(p.email) : `ID: ${esc(p.id)}`}</small></div>
          <small>${p.id === userId ? "Active" : p.hasPin ? "PIN 🔒" : "Switch"}</small>
        </button>`)
        .join("");
    } catch {
      listEl.innerHTML = '<small class="muted">Offline — using local profile cache.</small>';
    }
  }

  $("profilePill").addEventListener("click", () => {
    $("profileErr").textContent = "";
    $("profileModal").hidden = false;
    refreshProfileList();
  });
  $("closeProfileBtn").addEventListener("click", () => { $("profileModal").hidden = true; });
  $("profileModal").addEventListener("click", (e) => { if (e.target === $("profileModal")) $("profileModal").hidden = true; });

  $("profileList").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-pid]");
    if (!btn) return;
    const pid = btn.dataset.pid;
    const pname = btn.dataset.pname;
    if (btn.dataset.pin === "1" && pid !== userId) {
      const pin = window.prompt(`Enter PIN for ${pname}:`);
      if (pin === null) return;
      try {
        await verifyProfilePin(pid, pin);
      } catch (err) {
        $("profileErr").textContent = err.message || "Incorrect PIN";
        return;
      }
    }
    $("profileModal").hidden = true;
    await switchActiveProfile(pid, { id: pid, name: pname });
    notify(`Switched to profile "${pname}"`, "info");
  });

  $("newGuestProfileBtn").addEventListener("click", async () => {
    const freshId = generateGuestId();
    $("profileModal").hidden = true;
    try {
      const out = await createOrLoadProfile({ id: freshId, name: "Guest Profile" });
      await switchActiveProfile(out.profile.id, out.profile);
    } catch {
      await switchActiveProfile(freshId, { id: freshId, name: "Guest Profile" });
    }
    notify("Started fresh ₹0 workspace", "success");
  });

  $("profileForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("profileErr").textContent = "";
    const name = $("pName").value.trim();
    const email = $("pEmail").value.trim();
    const pin = $("pPin").value.trim();
    if (!name) { $("profileErr").textContent = "Enter your profile name."; return; }
    try {
      const out = await createOrLoadProfile({ name, email: email || undefined, pin: pin || undefined });
      $("profileForm").reset();
      $("profileModal").hidden = true;
      await switchActiveProfile(out.profile.id, out.profile);
      notify(`Workspace "${out.profile.name}" ready`, "success");
    } catch (err) {
      $("profileErr").textContent = err.message || "Could not open profile.";
    }
  });

  hotkeys("ctrl+k, command+k", (e) => { e.preventDefault(); openQuickAdd(); });
  hotkeys("escape", () => {
    closeQuickAdd();
    $("clearModal").hidden = true;
    $("profileModal").hidden = true;
    toggleChat(false);
  });

  /* Mobile Bottom Navigation Dock */
  $("mobileDock").addEventListener("click", (e) => {
    const btn = e.target.closest(".dock-btn");
    if (!btn) return;
    $("mobileDock").querySelectorAll(".dock-btn").forEach((b) => b.classList.toggle("active", b === btn));
    const target = $(btn.dataset.target);
    if (target) target.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
    if (btn.dataset.focus && $(btn.dataset.focus)) setTimeout(() => $(btn.dataset.focus).focus(), 320);
  });

  /* Set Trip / Goal Date & Time Countdown Planner */
  if ($("tripForm")) {
    $("tripForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = $("tripName").value.trim();
      const budget = Number($("tripBudget").value);
      const saved = Math.max(0, Number($("tripSaved").value) || 0);
      const targetDate = $("tripDate").value;
      const targetTime = $("tripTime").value || "06:00";
      if (!name || !Number.isFinite(budget) || budget <= 0 || !targetDate) {
        robotReact("alert");
        notify("Enter trip name, positive budget ₹, and departure date.", "error");
        return;
      }
      const trip = { id: `trip_${Date.now()}`, name, budget, saved, targetDate, targetTime };
      state.trips = [...(state.trips || []), trip];
      await saveTrips(userId, state.trips);
      syncServerRequest("/api/trips", "POST", trip);
      $("tripName").value = "";
      $("tripBudget").value = "";
      $("tripSaved").value = "";
      renderTrips();
      tickClockAndTrips();
      robotReact("celebrate", 900);
      notify(`Trip "${name}" scheduled for ${formatShortDate(targetDate)} at ${targetTime}`, "success");
    });
  }

  if ($("tripsGrid")) {
    $("tripsGrid").addEventListener("click", async (e) => {
      const fundBtn = e.target.closest("[data-trip-fund]");
      if (fundBtn) {
        const id = fundBtn.dataset.tripFund;
        state.trips = (state.trips || []).map((t) => (String(t.id) === String(id) ? { ...t, saved: Number(t.saved) + 1000 } : t));
        await saveTrips(userId, state.trips);
        syncServerRequest(`/api/trips/${encodeURIComponent(id)}/funds`, "POST", { amount: 1000 });
        renderTrips();
        const updated = state.trips.find((t) => String(t.id) === String(id));
        if (updated && updated.saved >= updated.budget && !reducedMotion()) confetti({ particleCount: 70, spread: 65, origin: { y: 0.65 } });
        robotReact("celebrate");
        notify(`+₹1,000 added toward ${updated?.name || "trip"}`, "success");
        return;
      }
      const delBtn = e.target.closest("[data-trip-del]");
      if (delBtn) {
        const id = delBtn.dataset.tripDel;
        state.trips = (state.trips || []).filter((t) => String(t.id) !== String(id));
        await saveTrips(userId, state.trips);
        syncServerRequest(`/api/trips/${encodeURIComponent(id)}`, "DELETE");
        renderTrips();
        robotReact("alert");
        notify("Removed trip goal", "info");
      }
    });
  }

  /* Cleanup WebGL & timers on unload */
  window.addEventListener("beforeunload", () => {
    if (clockTimer) clearInterval(clockTimer);
    if (destroyCoin3D) destroyCoin3D();
    if (robotController?.destroy) robotController.destroy();
  });
}

boot();
