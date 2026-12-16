/* WealthWise – Reactive State Engine, Motion & UI layer by Sumeer Dhiman. Depends on logic.js. */
(function () {
  "use strict";
  const L = window.WealthWiseLogic || window.FinTrackLogic;
  const STORE = "wealthwise.sumeer.v1";
  const THEME_STORE = "wealthwise.theme";
  const AUTH_TOKEN_STORE = "wealthwise.token";
  const AUTH_USER_STORE = "wealthwise.user";
  const GUEST_KEY_STORE = "wealthwise.guestKey";
  const COLORS = ["#6366f1", "#10b981", "#22d3ee", "#f59e0b", "#f43f5e", "#a855f7", "#ec4899", "#64748b"];
  const $ = (id) => document.getElementById(id);
  const reducedMotion = () => !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  const DEFAULT_BUDGETS = { Food: 5000, Transport: 2000, Shopping: 3500, Entertainment: 1500, Education: 2500 };

  function defaultGoals() {
    return [
      { id: "g1", name: "Emergency Fund", icon: "🛡️", saved: 65000, target: 100000 },
      { id: "g2", name: "New Laptop", icon: "💻", saved: 42000, target: 85000 },
      { id: "g3", name: "Vacation", icon: "✈️", saved: 18500, target: 40000 },
    ];
  }

  function todayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function seed() {
    const curMonth = todayISO().slice(0, 7);
    const prevMonth = L.addMonths(curMonth, -1);
    const rows = [
      ["income", "Monthly salary", 45000, "Salary"],
      ["expense", "Groceries & dining", 4400, "Food"],
      ["expense", "Metro & fuel", 1650, "Transport"],
      ["expense", "Books & courses", 1500, "Education"],
      ["expense", "Movie & outings", 1100, "Entertainment"],
      ["expense", "Clothing & gear", 3100, "Shopping"],
    ];
    const out = [];
    let id = 1;
    for (let offset = 5; offset >= 1; offset--) {
      const m = L.addMonths(curMonth, -offset);
      rows.forEach((r, j) => {
        const extraExpense = m === prevMonth && r[0] === "expense" ? 1800 : 0;
        out.push({
          id: id++,
          type: r[0],
          title: r[1],
          amount: r[2] + extraExpense + (((5 - offset) * 173 + j * 47) % 500),
          category: r[3],
          date: m + "-" + String(2 + j * 4).padStart(2, "0"),
        });
      });
    }
    const latest = [
      ["income", "Monthly salary", 45000, "Salary", curMonth + "-01"],
      ["income", "Freelance web project", 9500, "Freelance", curMonth + "-08"],
      ["expense", "Monthly groceries", 3200, "Food", curMonth + "-03"],
      ["expense", "Coffee & team lunch", 780, "Food", curMonth + "-10"],
      ["expense", "Commute pass", 1100, "Transport", curMonth + "-04"],
      ["expense", "Cab ride", 420, "Transport", curMonth + "-12"],
      ["expense", "Desk accessories", 2850, "Shopping", curMonth + "-07"],
      ["expense", "Cloud & learning plan", 1600, "Education", curMonth + "-05"],
      ["expense", "Streaming & music", 649, "Entertainment", curMonth + "-09"],
      ["expense", "Pharmacy & wellness", 540, "Health", curMonth + "-11"],
    ];
    latest.forEach((r) => out.push({ id: id++, type: r[0], title: r[1], amount: r[2], category: r[3], date: r[4] }));
    return out;
  }

  let state = load();
  let formType = "expense";
  let month = state.selectedMonth || null;
  let editingBudgets = false;
  let budgetDraft = null;
  let selectedCategory = null;
  let hoveredCategory = null;
  let goalTab = "all";
  let openFundGoalId = null;
  let editingTxId = null;
  let lastAddedTxId = null;
  let sortBy = "date";
  let sortDir = "desc";
  let hasRenderedCards = false;
  let authToken = readStr(AUTH_TOKEN_STORE);
  let authUser = readJSON(AUTH_USER_STORE);
  let authMode = "login";
  const prevMetrics = { balance: 0, income: 0, expense: 0, savingsRate: 0 };
  const animFrames = new WeakMap();
  const gsapTweens = new WeakMap();

  function readStr(key) {
    try { return localStorage.getItem(key) || null; } catch (e) { return null; }
  }
  function readJSON(key) {
    try { const r = localStorage.getItem(key); return r ? JSON.parse(r) : null; } catch (e) { return null; }
  }
  function writeStr(key, val) {
    try {
      if (val === null || val === undefined) localStorage.removeItem(key);
      else localStorage.setItem(key, String(val));
    } catch (e) { /* ignore */ }
  }

  function setSyncUI(status, text) {
    const dot = $("syncDot");
    const label = $("syncLabel");
    if (dot) dot.className = `sync-dot ${status}`;
    if (label) label.textContent = text;
  }

  function updateAuthUI() {
    const signedIn = !!(authToken && authUser);
    if ($("authSignedInBox")) $("authSignedInBox").hidden = !signedIn;
    if ($("authSignedOutBox")) $("authSignedOutBox").hidden = signedIn;
    if (signedIn) {
      if ($("authUserName")) $("authUserName").textContent = authUser.name || "WealthWise User";
      if ($("authUserEmail")) $("authUserEmail").textContent = authUser.isGuest ? "Demo Guest Cloud Session" : authUser.email;
      setSyncUI("synced", authUser.isGuest ? "Demo Guest" : (authUser.name || "Synced"));
    } else {
      setSyncUI("local", "Local");
    }
  }

  function setSession(token, user, guestKey) {
    authToken = token;
    authUser = user;
    writeStr(AUTH_TOKEN_STORE, token);
    writeStr(AUTH_USER_STORE, user ? JSON.stringify(user) : null);
    if (guestKey) writeStr(GUEST_KEY_STORE, guestKey);
    updateAuthUI();
  }

  async function apiFetch(path, method = "GET", body = null) {
    if (typeof window.fetch !== "function" || String(window.location && window.location.protocol).startsWith("file")) {
      throw new Error("Offline");
    }
    const headers = { "Content-Type": "application/json" };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    const res = await window.fetch(path, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  async function pullDashboard(silent = true) {
    if (!authToken) return;
    setSyncUI("syncing", "Syncing…");
    try {
      const data = await apiFetch("/api/dashboard", "GET");
      state.tx = Array.isArray(data.tx) ? data.tx : [];
      state.budgets = data.budgets || Object.assign({}, DEFAULT_BUDGETS);
      state.goals = Array.isArray(data.goals) ? data.goals : defaultGoals();
      if (data.user) setSession(authToken, data.user);
      save();
      renderAll();
      if (!silent) showToast("Synced from WealthWise cloud database", "info");
    } catch (err) {
      if (err.status === 401) {
        setSession(null, null);
        if (!silent) showToast("Session expired — switched to Local Cache", "info");
      } else {
        setSyncUI("offline", "Offline cache");
        if (!silent) showToast("Offline — using localStorage cache", "info");
      }
    }
  }

  function bgSync(path, method, body, onSuccess) {
    if (!authToken) return;
    setSyncUI("syncing", "Syncing…");
    apiFetch(path, method, body)
      .then((res) => {
        setSyncUI("synced", authUser && authUser.isGuest ? "Demo Guest" : (authUser && authUser.name) || "Synced");
        if (onSuccess) onSuccess(res);
      })
      .catch((err) => {
        if (err.status === 401) setSession(null, null);
        else setSyncUI("offline", "Offline cache");
      });
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORE);
      if (raw) {
        const s = JSON.parse(raw);
        if (Array.isArray(s.tx)) {
          return {
            tx: s.tx,
            budgets: s.budgets && typeof s.budgets === "object" ? s.budgets : Object.assign({}, DEFAULT_BUDGETS),
            goals: Array.isArray(s.goals) ? s.goals : defaultGoals(),
            selectedMonth: typeof s.selectedMonth === "string" ? s.selectedMonth : null,
          };
        }
      }
    } catch (e) { /* storage blocked or corrupt: fall back to sample data */ }
    return {
      tx: seed(),
      budgets: Object.assign({}, DEFAULT_BUDGETS),
      goals: defaultGoals(),
      selectedMonth: todayISO().slice(0, 7),
    };
  }

  function save() {
    state.selectedMonth = month;
    try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  /* Theme Initialization & Toggle */
  function initTheme() {
    let theme = "dark";
    try {
      const saved = localStorage.getItem(THEME_STORE);
      if (saved === "light" || saved === "dark") theme = saved;
    } catch (e) { /* ignore */ }
    document.documentElement.setAttribute("data-theme", theme);
  }

  function toggleTheme() {
    const cur = document.documentElement.getAttribute("data-theme") || "dark";
    const next = cur === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem(THEME_STORE, next); } catch (e) { /* ignore */ }
    showToast(`Switched to ${next === "dark" ? "Dark" : "Light"} mode`, "info");
  }

  /* Toast Notifications (supports Undo action) */
  function showToast(message, variant = "info", onUndo = null) {
    const stack = $("toastContainer");
    if (!stack) return;
    const toast = document.createElement("div");
    toast.className = `toast ${variant}`;
    toast.innerHTML = `<span class="toast-dot" aria-hidden="true"></span><span>${esc(message)}</span>`;
    let undone = false;
    if (typeof onUndo === "function") {
      const undoBtn = document.createElement("button");
      undoBtn.type = "button";
      undoBtn.className = "toast-undo";
      undoBtn.textContent = "Undo";
      undoBtn.addEventListener("click", () => {
        if (undone) return;
        undone = true;
        toast.classList.add("out");
        setTimeout(() => toast.remove(), 220);
        onUndo();
      });
      toast.appendChild(undoBtn);
    }
    stack.appendChild(toast);
    setTimeout(() => {
      if (undone) return;
      toast.classList.add("out");
      setTimeout(() => toast.remove(), 260);
    }, onUndo ? 4800 : 3200);
  }

  /* Confetti Burst on Savings Goal Completion */
  function launchConfetti() {
    if (reducedMotion()) return;
    const layer = $("confettiLayer");
    if (!layer) return;
    const palette = ["#6366f1", "#22d3ee", "#10b981", "#ec4899", "#f59e0b"];
    const w = window.innerWidth || 1200;
    const h = window.innerHeight || 800;
    for (let i = 0; i < 42; i++) {
      const piece = document.createElement("span");
      piece.className = "confetti-piece";
      const startX = w * 0.25 + Math.random() * w * 0.5;
      const startY = h * 0.35 + Math.random() * h * 0.2;
      const dx = (Math.random() - 0.5) * 340;
      const dy = -120 - Math.random() * 220;
      piece.style.left = startX + "px";
      piece.style.top = startY + "px";
      piece.style.background = palette[i % palette.length];
      layer.appendChild(piece);
      if (window.gsap) {
        window.gsap.timeline({ onComplete: () => piece.remove() })
          .to(piece, { x: dx, y: dy, rotation: Math.random() * 540, duration: 0.45, ease: "power2.out" })
          .to(piece, { y: dy + 420, opacity: 0, rotation: "+=260", duration: 0.75, ease: "power1.in" });
      } else {
        setTimeout(() => piece.remove(), 900);
      }
    }
  }

  /* Floating Glass Tooltip Helpers */
  function showTooltip(html, clientX, clientY) {
    const tt = $("chartTooltip");
    if (!tt) return;
    tt.innerHTML = html;
    tt.hidden = false;
    const pad = 16;
    const clampedX = Math.max(100, Math.min(window.innerWidth - 100, clientX));
    const clampedY = Math.max(90, clientY - pad);
    tt.style.left = clampedX + "px";
    tt.style.top = clampedY + "px";
    requestAnimationFrame(() => tt.classList.add("visible"));
  }

  function hideTooltip() {
    const tt = $("chartTooltip");
    if (!tt) return;
    tt.classList.remove("visible");
    tt.hidden = true;
  }

  /* Reusable Rolling Counter & Glow Pulse Helper (GSAP 60fps + rAF fallback) */
  function animateValue(element, oldVal, newVal, duration = 520, formatter = L.formatINR, pulseDirection = null) {
    if (!element) return;
    if (animFrames.has(element)) cancelAnimationFrame(animFrames.get(element));
    if (gsapTweens.has(element)) gsapTweens.get(element).kill();
    if (pulseDirection && !reducedMotion()) {
      element.classList.remove("pulse-up", "pulse-down");
      void element.offsetWidth;
      element.classList.add(pulseDirection === "up" ? "pulse-up" : "pulse-down");
    }
    if (oldVal === newVal || reducedMotion()) {
      element.textContent = formatter(newVal);
      return;
    }
    if (window.gsap) {
      const obj = { val: oldVal };
      const tw = window.gsap.to(obj, {
        val: newVal,
        duration: duration / 1000,
        ease: "power3.out",
        onUpdate: () => { element.textContent = formatter(obj.val); },
        onComplete: () => {
          element.textContent = formatter(newVal);
          gsapTweens.delete(element);
        },
      });
      gsapTweens.set(element, tw);
      return;
    }
    const start = performance.now();
    function step(now) {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const val = oldVal + (newVal - oldVal) * eased;
      element.textContent = formatter(val);
      if (p < 1) {
        animFrames.set(element, requestAnimationFrame(step));
      } else {
        element.textContent = formatter(newVal);
        animFrames.delete(element);
      }
    }
    animFrames.set(element, requestAnimationFrame(step));
  }

  function months() {
    const set = new Set(state.tx.map((t) => L.monthOf(t.date)));
    if (!set.size) set.add(todayISO().slice(0, 7));
    return Array.from(set).sort().reverse();
  }

  const monthLabel = (ym) => new Date(ym + "-01T00:00:00Z").toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

  function renderMonthSelect() {
    const ms = months();
    if (!month || !ms.includes(month)) month = ms[0];
    $("monthSelect").innerHTML = ms.map((m) => `<option value="${m}" ${m === month ? "selected" : ""}>${monthLabel(m)}</option>`).join("");
  }

  function renderInsight() {
    const insight = L.computeInsight(state.tx, month, state.budgets);
    const pill = $("insightBanner");
    pill.className = `insight-pill ${insight.tone}`;
    $("insightText").textContent = insight.text;
    void pill.offsetWidth;
    pill.classList.add("bump");
  }

  function renderCards() {
    const t = L.totals(state.tx.filter((x) => L.monthOf(x.date) === month));
    const pulse = (key, higherIsBetter = true) => {
      if (!hasRenderedCards || t[key] === prevMetrics[key]) return null;
      const increased = t[key] > prevMetrics[key];
      return higherIsBetter ? (increased ? "up" : "down") : (increased ? "down" : "up");
    };

    animateValue($("cBalance"), prevMetrics.balance, t.balance, 520, L.formatINR, pulse("balance", true));
    animateValue($("cIncome"), prevMetrics.income, t.income, 520, L.formatINR, pulse("income", true));
    animateValue($("cExpense"), prevMetrics.expense, t.expense, 520, L.formatINR, pulse("expense", false));
    animateValue($("cRate"), prevMetrics.savingsRate, t.savingsRate, 520, (n) => Math.round(n) + "%", pulse("savingsRate", true));

    prevMetrics.balance = t.balance;
    prevMetrics.income = t.income;
    prevMetrics.expense = t.expense;
    prevMetrics.savingsRate = t.savingsRate;
    hasRenderedCards = true;
  }

  function applyBudgetHighlights(activeCat) {
    const wrap = $("budgetWrap");
    if (!wrap || editingBudgets) return;
    wrap.querySelectorAll(".bud[data-bcat-row]").forEach((row) => {
      const cat = row.dataset.bcatRow;
      row.classList.toggle("highlighted", !!activeCat && cat === activeCat);
      row.classList.toggle("dimmed", !!activeCat && cat !== activeCat);
    });
  }

  function applyDonutState(data, activeCat) {
    const wrap = $("donutWrap");
    if (!wrap) return;
    const total = data.reduce((s, d) => s + d.amount, 0);
    const activeItem = activeCat ? data.find((d) => d.category === activeCat) : null;
    wrap.querySelectorAll(".donut-slice-wrap").forEach((g) => {
      const match = g.dataset.cat === activeCat;
      g.classList.toggle("active", !!activeCat && match);
      g.classList.toggle("dimmed", !!activeCat && !match);
      const circle = g.querySelector(".donut-slice");
      if (circle) circle.setAttribute("stroke-width", match ? "29" : "24");
    });
    wrap.querySelectorAll(".legend li").forEach((li) => {
      const match = li.dataset.cat === activeCat;
      li.classList.toggle("active", !!activeCat && match);
      li.classList.toggle("dimmed", !!activeCat && !match);
    });
    const centerTop = wrap.querySelector(".donut-center-label");
    const centerVal = wrap.querySelector(".donut-center-val");
    if (centerTop && centerVal) {
      centerTop.textContent = activeItem ? `${activeItem.category} (${activeItem.pct}%)` : "Total Spent";
      centerVal.textContent = L.formatINR(activeItem ? activeItem.amount : total);
    }
    applyBudgetHighlights(activeCat);
  }

  function renderDonut() {
    const data = L.byCategory(state.tx.filter((x) => L.monthOf(x.date) === month));
    const wrap = $("donutWrap");
    if (selectedCategory && !data.some((d) => d.category === selectedCategory)) {
      selectedCategory = null;
    }
    $("clearSliceFilter").hidden = !selectedCategory;

    if (!data.length) {
      wrap.innerHTML = '<p class="empty">No expenses recorded for this month.</p>';
      return;
    }

    const total = data.reduce((s, d) => s + d.amount, 0);
    const R = 68;
    const C = 2 * Math.PI * R;
    let offset = 0;
    let arcs = "";
    const targets = [];
    const activeCat = hoveredCategory || selectedCategory;

    data.forEach((d, i) => {
      const len = (d.amount / total) * C;
      const isSelected = activeCat === d.category;
      const isDimmed = activeCat && !isSelected;
      const cls = `donut-slice-wrap${isSelected ? " active" : ""}${isDimmed ? " dimmed" : ""}`;
      targets.push(`${len} ${C}`);
      arcs += `<g class="${cls}" data-cat="${esc(d.category)}" data-amt="${d.amount}" data-pct="${d.pct}" data-cnt="${d.count}" data-color="${COLORS[i % COLORS.length]}">
        <g transform="rotate(-90 90 90)">
          <circle class="donut-slice" r="${R}" cx="90" cy="90" fill="none" stroke="${COLORS[i % COLORS.length]}" stroke-width="${isSelected ? 29 : 24}" stroke-dasharray="0 ${C}" stroke-dashoffset="${-offset}"/>
        </g>
      </g>`;
      offset += len;
    });

    const legend = data.map((d, i) => {
      const isSelected = activeCat === d.category;
      const isDimmed = activeCat && !isSelected;
      return `<li data-cat="${esc(d.category)}" data-amt="${d.amount}" data-pct="${d.pct}" data-cnt="${d.count}" data-color="${COLORS[i % COLORS.length]}" class="${isSelected ? "active" : ""}${isDimmed ? " dimmed" : ""}"><i style="background:${COLORS[i % COLORS.length]}"></i><span>${esc(d.category)}</span><b>${L.formatINR(d.amount)}</b></li>`;
    }).join("");

    const activeItem = activeCat ? data.find((d) => d.category === activeCat) : null;
    wrap.innerHTML = `<div class="donut-stage">
      <svg class="donut-svg" width="180" height="180" viewBox="0 0 180 180" role="img" aria-label="Spending by category">${arcs}</svg>
      <div class="donut-center">
        <span class="donut-center-label">${activeItem ? `${esc(activeItem.category)} (${activeItem.pct}%)` : "Total Spent"}</span>
        <strong class="donut-center-val">${L.formatINR(activeItem ? activeItem.amount : total)}</strong>
      </div>
    </div><ul class="legend">${legend}</ul>`;

    requestAnimationFrame(() => {
      wrap.querySelectorAll(".donut-slice").forEach((el, idx) => {
        el.style.transition = `stroke-dasharray 0.72s cubic-bezier(0.22, 1, 0.36, 1) ${idx * 45}ms, stroke-width 0.25s ease`;
        el.setAttribute("stroke-dasharray", targets[idx]);
      });
    });

    wrap._donutData = data;
  }

  function formatBarPill(info, isActive) {
    const net = info.income - info.expense;
    const netSign = net >= 0 ? "+" : "";
    const pill = $("barFloatPill");
    if (!pill) return;
    pill.classList.toggle("active", !!isActive);
    pill.innerHTML = `<span><strong>${esc(info.label)}</strong> breakdown</span><span>In: <b style="color:var(--inc)">${L.formatINR(info.income)}</b> · Out: <b style="color:var(--exp)">${L.formatINR(info.expense)}</b> · Net: <b>${netSign}${L.formatINR(net)}</b></span>`;
  }

  function renderBars() {
    const s = L.monthlySeries(state.tx, month, 6);
    const max = Math.max(1, ...s.flatMap((x) => [x.income, x.expense]));
    const W = 460, H = 200, base = 165, bw = 18, gap = W / s.length;
    let g = "";
    s.forEach((x, i) => {
      const cx = gap * i + gap / 2;
      const hi = (x.income / max) * 130;
      const he = (x.expense / max) * 130;
      const shortLabel = new Date(x.month + "-01T00:00:00Z").toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" });
      const fullLabel = monthLabel(x.month);
      g += `<g class="bar-group" data-month="${x.month}" data-income="${x.income}" data-expense="${x.expense}" data-label="${esc(fullLabel)}">
        <rect x="${gap * i + 4}" y="12" width="${gap - 8}" height="${base}" fill="transparent"/>
        <rect class="bar-rect" style="--bar-delay:${i * 55}ms" x="${cx - bw - 2}" y="${base - hi}" width="${bw}" height="${hi}" rx="4" fill="#10b981"/>
        <rect class="bar-rect" style="--bar-delay:${i * 55 + 40}ms" x="${cx + 2}" y="${base - he}" width="${bw}" height="${he}" rx="4" fill="#f43f5e"/>
        <text x="${cx}" y="${base + 18}" text-anchor="middle" font-size="12" fill="var(--muted)">${shortLabel}</text>
      </g>`;
    });

    const curSummary = s[s.length - 1] || { month, income: 0, expense: 0 };
    $("barWrap").innerHTML = `<div id="barFloatPill" class="bar-float-pill"></div><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Income versus expenses"><line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="var(--line-strong)"/>${g}</svg><div class="bar-legend"><span><i style="background:#10b981"></i> Income</span><span><i style="background:#f43f5e"></i> Expenses</span><span style="margin-left:auto">Hover or tap bars for details</span></div>`;
    formatBarPill({ label: monthLabel(curSummary.month), income: curSummary.income, expense: curSummary.expense }, false);
    $("barWrap")._defaultBarInfo = { label: monthLabel(curSummary.month), income: curSummary.income, expense: curSummary.expense };
  }

  function getSpentMapForMonth(ym) {
    const spent = {};
    for (const t of state.tx) {
      if (t.type === "expense" && L.monthOf(t.date) === ym) {
        spent[t.category] = (spent[t.category] || 0) + t.amount;
      }
    }
    return spent;
  }

  function budgetRowMeta(spent, limit) {
    const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
    const stateCls = limit > 0 ? (pct >= 100 ? "over" : pct >= 75 ? "warn" : "ok") : "ok";
    const tag = limit > 0 ? (stateCls === "over" ? "Over budget" : stateCls === "warn" ? "Near limit" : "On track") : "No limit";
    return { pct, stateCls, tag };
  }

  function renderBudgets() {
    const wrap = $("budgetWrap");
    $("editBudgetsBtn").textContent = editingBudgets ? "Done" : "Edit budgets";

    if (editingBudgets) {
      if (!budgetDraft) budgetDraft = Object.assign({}, state.budgets);
      const spentMap = getSpentMapForMonth(month);
      const rowsHtml = L.CATEGORIES.expense.map((cat) => {
        const limit = Number(budgetDraft[cat]) || 0;
        const spent = spentMap[cat] || 0;
        const meta = budgetRowMeta(spent, limit);
        return `<div class="budget-edit-row ${meta.stateCls}" data-edit-cat="${esc(cat)}">
          <div class="budget-edit-top">
            <span>${esc(cat)}</span>
            <input type="number" min="0" step="100" data-bcat="${esc(cat)}" value="${limit || ""}" placeholder="0" aria-label="${esc(cat)} monthly budget">
          </div>
          <div class="bud-top" style="margin-bottom:4px">
            <small class="edit-meta-spent">${L.formatINR(spent)} spent</small>
            <small><span class="tag">${meta.tag}</span> · <b class="edit-meta-pct">${limit > 0 ? meta.pct + "%" : "—"}</b></small>
          </div>
          <div class="bar"><div class="bar-fill" style="width:${limit > 0 ? Math.min(100, meta.pct) : 0}%"></div></div>
        </div>`;
      }).join("");

      wrap.innerHTML = `<form id="budgetForm" class="budget-form"><div class="budget-edit-list">${rowsHtml}</div><small class="err" id="eBudget"></small><div class="budget-actions"><button type="button" class="btn ghost btn-sm" id="cancelBudgetBtn">Cancel</button><button type="submit" class="btn primary btn-sm">Save budgets</button></div></form>`;

      wrap.querySelectorAll("[data-bcat]").forEach((inp) => {
        inp.addEventListener("input", () => {
          const cat = inp.dataset.bcat;
          const rawVal = inp.value;
          const num = rawVal === "" ? 0 : Number(rawVal);
          const row = inp.closest(".budget-edit-row");
          const spent = spentMap[cat] || 0;
          if (Number.isNaN(num) || num < 0) {
            $("eBudget").textContent = "Enter 0 or a positive budget.";
            return;
          }
          $("eBudget").textContent = "";
          if (num > 0) budgetDraft[cat] = Math.round(num * 100) / 100;
          else delete budgetDraft[cat];

          const meta = budgetRowMeta(spent, num);
          row.className = `budget-edit-row ${meta.stateCls}`;
          row.querySelector(".tag").textContent = meta.tag;
          row.querySelector(".edit-meta-pct").textContent = num > 0 ? meta.pct + "%" : "—";
          row.querySelector(".bar-fill").style.width = (num > 0 ? Math.min(100, meta.pct) : 0) + "%";

          // Live update state & insights immediately as user changes any limit
          state.budgets = Object.assign({}, budgetDraft);
          save();
          renderInsight();
        });
      });

      $("cancelBudgetBtn").addEventListener("click", () => {
        editingBudgets = false;
        budgetDraft = null;
        renderBudgets();
      });

      $("budgetForm").addEventListener("submit", (e) => {
        e.preventDefault();
        const raw = {};
        wrap.querySelectorAll("[data-bcat]").forEach((inp) => { raw[inp.dataset.bcat] = inp.value; });
        const res = L.normalizeBudgets(raw);
        if (!res.valid) {
          $("eBudget").textContent = Object.values(res.errors)[0];
          return;
        }
        state.budgets = res.budgets;
        save();
        editingBudgets = false;
        budgetDraft = null;
        renderBudgets();
        renderInsight();
        showToast("Monthly budgets updated", "info");
        bgSync("/api/budgets", "PUT", { budgets: state.budgets });
      });
      return;
    }

    const rows = L.budgetStatus(state.tx, state.budgets, month);
    if (!rows.length) {
      wrap.innerHTML = '<p class="empty">No monthly budgets configured. Click "Edit budgets" to set limits.</p>';
      return;
    }
    const activeCat = hoveredCategory || selectedCategory;
    wrap.innerHTML = rows.map((b) => {
      const tag = b.state === "over" ? "Over budget" : b.state === "warn" ? "Near limit" : "On track";
      const match = activeCat === b.category;
      const dimmed = activeCat && !match;
      const cls = `bud ${b.state}${match ? " highlighted" : ""}${dimmed ? " dimmed" : ""}`;
      return `<div class="${cls}" data-bcat-row="${esc(b.category)}"><div class="bud-top"><span>${esc(b.category)}</span><span><span class="tag">${tag}</span> · ${L.formatINR(b.spent)} / ${L.formatINR(b.limit)}</span></div><div class="bar"><div class="bar-fill" data-target="${Math.min(100, b.pct)}%" style="width:0%"></div></div><small>${b.pct}% used</small></div>`;
    }).join("");

    requestAnimationFrame(() => {
      wrap.querySelectorAll(".bar-fill").forEach((bar) => {
        bar.style.width = bar.dataset.target;
      });
    });
  }

  function renderGoals() {
    const grid = $("goalsGrid");
    const items = state.goals.map(L.goalProgress);
    const filtered = items.filter((g) => {
      if (goalTab === "active") return !g.completed;
      if (goalTab === "completed") return g.completed;
      return true;
    });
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
      return `<article class="goal-card${g.completed ? " completed" : ""}" data-goal="${esc(g.id)}">
        <div class="goal-top">
          <div class="ring-wrap">
            <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
              <circle class="ring-bg" cx="32" cy="32" r="${R}"/>
              <circle class="ring-fg" cx="32" cy="32" r="${R}" stroke-dasharray="${C}" stroke-dashoffset="${C}" data-offset="${targetOffset}"/>
            </svg>
            <span class="ring-pct">${g.pct}%</span>
          </div>
          <div class="goal-meta">
            <h3>${esc(g.icon)} ${esc(g.name)}</h3>
            <p>${L.formatINR(g.saved)} / ${L.formatINR(g.target)}</p>
          </div>
        </div>
        <div class="goal-actions">
          <small class="card-hint">${g.completed ? "Goal reached!" : `${L.formatINR(g.remaining)} to go`}</small>
          <button type="button" class="btn ghost btn-sm fund-toggle-btn" data-fund-id="${esc(g.id)}">${isFunding ? "Close" : "+ Add Funds"}</button>
        </div>
        ${isFunding ? `<form class="fund-row" data-fund-form="${esc(g.id)}">
          <input type="number" min="1" step="100" placeholder="Amount ₹" value="1000" aria-label="Fund amount">
          <button type="submit" class="btn primary btn-sm">Add</button>
        </form>` : ""}
      </article>`;
    }).join("");

    requestAnimationFrame(() => {
      grid.querySelectorAll(".ring-fg").forEach((ring) => {
        ring.style.strokeDashoffset = ring.dataset.offset;
      });
    });
  }

  function renderCategoryPills() {
    const allCats = Array.from(new Set([].concat(L.CATEGORIES.expense, L.CATEGORIES.income)));
    const pills = ['<button type="button" class="cat-pill' + (!selectedCategory ? " active" : "") + '" data-cat-pill="all">All</button>']
      .concat(allCats.map((c) => `<button type="button" class="cat-pill${selectedCategory === c ? " active" : ""}" data-cat-pill="${esc(c)}">${esc(c)}</button>`));
    $("qCatPills").innerHTML = pills.join("");
  }

  function currentFilters() {
    return {
      month,
      type: $("qType").value,
      category: selectedCategory || "all",
      search: $("qSearch").value,
    };
  }

  function renderForecastAndHealth() {
    const fc = L.computeForecast(state.tx, month, todayISO());
    const hs = L.computeHealthScore(state.tx, state.budgets, month);
    if ($("forecastVal")) {
      $("forecastVal").textContent = L.formatINR(fc.projectedExpense);
      $("forecastMeta").textContent = `${L.formatINR(fc.dailyAvg)}/day · ${fc.daysElapsed}/${fc.daysInMonth}d`;
    }
    if ($("healthVal")) {
      $("healthVal").textContent = `${hs.score}/100`;
      $("healthMeta").textContent = hs.label;
    }
  }

  function renderList() {
    renderCategoryPills();
    const missingRec = L.missingRecurringForMonth(state.tx, month);
    if ($("applyRecurringBtn")) {
      $("applyRecurringBtn").hidden = missingRec.length === 0;
      $("applyRecurringBtn").textContent = `↻ Sync ${missingRec.length} recurring`;
    }
    const filtered = L.filterTransactions(state.tx, currentFilters());
    const rows = L.sortTransactions(filtered, sortBy, sortDir);
    $("countBadge").textContent = rows.length + " in " + monthLabel(month);
    $("emptyMsg").hidden = rows.length > 0;
    document.querySelectorAll("#txTable .sort-btn").forEach((btn) => {
      const active = btn.dataset.sort === sortBy;
      btn.classList.toggle("active", active);
      const ind = btn.querySelector(".sort-ind");
      if (ind) ind.textContent = active ? (sortDir === "asc" ? "↑" : "↓") : "↕";
    });
    $("txTable").querySelector("tbody").innerHTML = rows.map((t) => {
      const enterCls = t.id === lastAddedTxId ? ' class="tx-row-enter"' : "";
      const dateTxt = new Date(t.date + "T00:00:00Z").toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "UTC" });
      const recTag = t.recurring ? '<span class="rec-badge" title="Recurring monthly">↻</span>' : "";
      return `<tr${enterCls} data-tx-id="${t.id}"><td>${dateTxt}</td><td>${esc(t.title)}${recTag}</td><td><span class="pill">${esc(t.category)}</span></td><td class="num amt-${t.type}">${t.type === "income" ? "+" : "−"}${L.formatINR(t.amount)}</td><td><span class="row-actions"><button class="edit-btn" data-edit-id="${t.id}" aria-label="Edit ${esc(t.title)}" title="Edit">✎</button><button class="del" data-id="${t.id}" aria-label="Delete ${esc(t.title)}" title="Delete">×</button></span></td></tr>`;
    }).join("");
    lastAddedTxId = null;
  }

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function setFormType(nextType) {
    formType = nextType;
    $("typeSeg").classList.toggle("income-mode", formType === "income");
    document.querySelectorAll(".seg-btn").forEach((x) => x.classList.toggle("active", x.dataset.type === formType));
    $("fCategory").innerHTML = L.CATEGORIES[formType].map((c) => `<option>${c}</option>`).join("");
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

  function startEditTransaction(id) {
    const tx = state.tx.find((t) => String(t.id) === String(id));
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
    if ($("fRecurring")) $("fRecurring").checked = !!tx.recurring;
    showErrors({});
    $("txForm").scrollIntoView({ behavior: "smooth", block: "nearest" });
    $("fTitle").focus();
  }

  function renderAll() {
    renderMonthSelect();
    renderInsight();
    renderCards();
    renderForecastAndHealth();
    renderDonut();
    renderBars();
    renderBudgets();
    renderGoals();
    renderList();
  }

  function showErrors(errors) {
    [["title", "fTitle"], ["amount", "fAmount"], ["date", "fDate"], ["category", "fCategory"]].forEach(([k, id]) => {
      $("e" + k[0].toUpperCase() + k.slice(1)).textContent = errors[k] || "";
      $(id).classList.toggle("bad", !!errors[k]);
    });
  }

  function toggleCategoryFilter(cat) {
    selectedCategory = selectedCategory === cat ? null : cat;
    hoveredCategory = selectedCategory;
    renderDonut();
    renderBudgets();
    renderList();
  }

  /* 3D Mouse-Tilt & Glare on All KPI Cards */
  function setupCardTilts() {
    if (reducedMotion()) return;
    document.querySelectorAll(".tilt-card").forEach((card) => {
      card.addEventListener("mousemove", (e) => {
        const rect = card.getBoundingClientRect();
        const px = (e.clientX - rect.left) / rect.width;
        const py = (e.clientY - rect.top) / rect.height;
        const rx = (0.5 - py) * 8;
        const ry = (px - 0.5) * 10;
        card.style.setProperty("--mx", `${Math.round(px * 100)}%`);
        card.style.setProperty("--my", `${Math.round(py * 100)}%`);
        card.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateY(-2px)`;
      });
      card.addEventListener("mouseleave", () => {
        card.style.transform = "";
      });
    });
  }

  /* Magnetic Ripple on Add Transaction Button */
  function setupRippleButton() {
    const btn = $("addTxBtn");
    if (!btn) return;
    btn.addEventListener("click", (e) => {
      const rect = btn.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height);
      const circle = document.createElement("span");
      circle.className = "ripple-circle";
      circle.style.width = circle.style.height = size + "px";
      circle.style.left = (e.clientX - rect.left - size / 2) + "px";
      circle.style.top = (e.clientY - rect.top - size / 2) + "px";
      btn.appendChild(circle);
      setTimeout(() => circle.remove(), 580);
    });
  }

  /* Interactive Hover & Touch Chart Detection */
  function setupChartInteractions() {
    const donut = $("donutWrap");
    function handleDonutHover(e) {
      const target = e.target.closest("[data-cat]");
      if (!target || !donut._donutData) return;
      const cat = target.dataset.cat;
      hoveredCategory = cat;
      applyDonutState(donut._donutData, cat);
      const amt = Number(target.dataset.amt);
      const pct = target.dataset.pct;
      const cnt = Number(target.dataset.cnt);
      const color = target.dataset.color || "var(--brand)";
      const rect = target.getBoundingClientRect();
      const cx = e.clientX || (rect.left + rect.width / 2);
      const cy = e.clientY || rect.top;
      showTooltip(
        `<div class="tt-title"><span class="tt-dot" style="background:${color}"></span>${esc(cat)}</div>` +
        `<div class="tt-row"><span>Spent</span><b>${L.formatINR(amt)} (${pct}%)</b></div>` +
        `<div class="tt-row"><span>Entries</span><b>${cnt} transaction${cnt === 1 ? "" : "s"}</b></div>`,
        cx,
        cy
      );
    }

    donut.addEventListener("pointermove", handleDonutHover);
    donut.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch") handleDonutHover(e);
    });
    donut.addEventListener("pointerleave", () => {
      hoveredCategory = null;
      hideTooltip();
      if (donut._donutData) applyDonutState(donut._donutData, selectedCategory);
    });
    donut.addEventListener("click", (e) => {
      const target = e.target.closest("[data-cat]");
      if (!target) return;
      toggleCategoryFilter(target.dataset.cat);
    });

    const barWrap = $("barWrap");
    function handleBarHover(e) {
      const grp = e.target.closest(".bar-group");
      if (!grp) return;
      const ym = grp.dataset.month;
      const income = Number(grp.dataset.income);
      const expense = Number(grp.dataset.expense);
      const label = grp.dataset.label;
      const net = income - expense;
      barWrap.querySelectorAll(".bar-group").forEach((g) => {
        g.classList.toggle("active", g === grp);
        g.classList.toggle("dimmed", g !== grp);
      });
      formatBarPill({ label, income, expense }, true);
      const rect = grp.getBoundingClientRect();
      const cx = e.clientX || (rect.left + rect.width / 2);
      const cy = e.clientY || (rect.top + 24);
      showTooltip(
        `<div class="tt-title">${esc(label)}</div>` +
        `<div class="tt-row"><span>Income</span><b style="color:var(--inc)">${L.formatINR(income)}</b></div>` +
        `<div class="tt-row"><span>Expenses</span><b style="color:var(--exp)">${L.formatINR(expense)}</b></div>` +
        `<div class="tt-row"><span>Net Savings</span><b>${net >= 0 ? "+" : ""}${L.formatINR(net)}</b></div>`,
        cx,
        cy
      );
      grp.dataset.activeMonth = ym;
    }

    barWrap.addEventListener("pointermove", handleBarHover);
    barWrap.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch") handleBarHover(e);
    });
    barWrap.addEventListener("pointerleave", () => {
      hideTooltip();
      barWrap.querySelectorAll(".bar-group").forEach((g) => g.classList.remove("active", "dimmed"));
      if (barWrap._defaultBarInfo) formatBarPill(barWrap._defaultBarInfo, false);
    });
    barWrap.addEventListener("click", (e) => {
      const grp = e.target.closest(".bar-group");
      if (!grp) return;
      const clickedMonth = grp.dataset.month;
      if (months().includes(clickedMonth) && clickedMonth !== month) {
        month = clickedMonth;
        selectedCategory = null;
        save();
        renderAll();
        showToast(`Viewing ${monthLabel(clickedMonth)}`, "info");
      }
    });
  }

  /* Event Bindings */
  $("themeToggle").addEventListener("click", toggleTheme);

  $("txForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const tx = { type: formType, title: $("fTitle").value, amount: $("fAmount").value, date: $("fDate").value, category: $("fCategory").value };
    const res = L.validateTransaction(tx);
    showErrors(res.errors);
    if (!res.valid) return;

    const cleanTx = {
      id: editingTxId || (Date.now() + Math.floor(Math.random() * 1000)),
      type: tx.type,
      title: tx.title.trim(),
      amount: Number(tx.amount),
      category: tx.category,
      date: tx.date,
      recurring: !!($("fRecurring") && $("fRecurring").checked),
    };

    if (editingTxId) {
      const targetId = editingTxId;
      state.tx = state.tx.map((t) => (String(t.id) === String(targetId) ? cleanTx : t));
      lastAddedTxId = cleanTx.id;
      month = L.monthOf(cleanTx.date);
      save();
      exitEditMode();
      renderAll();
      showToast(`Updated "${cleanTx.title}"`, cleanTx.type);
      bgSync(`/api/transactions/${encodeURIComponent(targetId)}`, "PUT", cleanTx);
      return;
    }

    state.tx.push(cleanTx);
    lastAddedTxId = cleanTx.id;
    month = L.monthOf(tx.date);
    selectedCategory = null;
    save();
    $("txForm").reset();
    $("fDate").value = tx.date;
    showErrors({});
    renderAll();
    const sign = cleanTx.type === "income" ? "+" : "−";
    showToast(`${sign}${L.formatINR(cleanTx.amount)} added to WealthWise`, cleanTx.type);
    const localTempId = cleanTx.id;
    bgSync("/api/transactions", "POST", cleanTx, (res) => {
      if (res && res.transaction && String(res.transaction.id) !== String(localTempId)) {
        state.tx = state.tx.map((t) => (String(t.id) === String(localTempId) ? res.transaction : t));
        save();
        renderList();
      }
    });
  });

  $("cancelEditBtn").addEventListener("click", exitEditMode);

  document.querySelectorAll(".seg-btn").forEach((b) => b.addEventListener("click", () => {
    setFormType(b.dataset.type);
  }));

  $("monthSelect").addEventListener("change", (e) => {
    month = e.target.value;
    selectedCategory = null;
    hoveredCategory = null;
    save();
    renderAll();
  });

  $("qSearch").addEventListener("input", renderList);
  $("qType").addEventListener("change", renderList);

  $("qCatPills").addEventListener("click", (e) => {
    const pill = e.target.closest("[data-cat-pill]");
    if (!pill) return;
    const val = pill.dataset.catPill;
    selectedCategory = val === "all" ? null : (selectedCategory === val ? null : val);
    hoveredCategory = null;
    renderDonut();
    renderBudgets();
    renderList();
  });

  $("clearSliceFilter").addEventListener("click", () => {
    selectedCategory = null;
    hoveredCategory = null;
    renderDonut();
    renderBudgets();
    renderList();
  });

  $("txTable").addEventListener("click", (e) => {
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
      startEditTransaction(editBtn.dataset.editId);
      return;
    }
    const delBtn = e.target.closest(".del");
    if (!delBtn) return;
    const id = delBtn.dataset.id;
    const row = delBtn.closest("tr");
    const removed = state.tx.find((t) => String(t.id) === id);
    if (String(editingTxId) === String(id)) exitEditMode();
    const commitDelete = () => {
      state.tx = state.tx.filter((t) => String(t.id) !== id);
      save();
      renderAll();
      bgSync(`/api/transactions/${encodeURIComponent(id)}`, "DELETE");
      if (removed) {
        showToast(`Removed "${removed.title}"`, "info", () => {
          state.tx.push(removed);
          lastAddedTxId = removed.id;
          save();
          renderAll();
          bgSync("/api/transactions", "POST", removed, (res) => {
            if (res && res.transaction && String(res.transaction.id) !== String(removed.id)) {
              state.tx = state.tx.map((t) => (String(t.id) === String(removed.id) ? res.transaction : t));
              save();
              renderList();
            }
          });
          showToast(`Restored "${removed.title}"`, removed.type);
        });
      }
    };
    if (row) {
      row.classList.add("tx-row-exit");
      setTimeout(commitDelete, 220);
    } else {
      commitDelete();
    }
  });

  $("applyRecurringBtn").addEventListener("click", () => {
    const items = L.missingRecurringForMonth(state.tx, month);
    if (!items.length) return;
    items.forEach((item, idx) => {
      const tx = Object.assign({ id: Date.now() + idx + Math.floor(Math.random() * 500) }, item);
      state.tx.push(tx);
      bgSync("/api/transactions", "POST", tx);
    });
    save();
    renderAll();
    showToast(`Synced ${items.length} recurring transaction${items.length === 1 ? "" : "s"}`, "info");
  });

  $("editBudgetsBtn").addEventListener("click", () => {
    editingBudgets = !editingBudgets;
    budgetDraft = editingBudgets ? Object.assign({}, state.budgets) : null;
    renderBudgets();
  });

  /* Savings Goals Interactions */
  $("goalTabs").addEventListener("click", (e) => {
    const tab = e.target.closest("[data-goaltab]");
    if (!tab) return;
    goalTab = tab.dataset.goaltab;
    document.querySelectorAll(".goal-tab").forEach((t) => t.classList.toggle("active", t === tab));
    renderGoals();
  });

  $("collapseGoalsBtn").addEventListener("click", () => {
    const body = $("goalsBody");
    const collapsed = !body.hidden;
    body.hidden = collapsed;
    $("collapseGoalsBtn").textContent = collapsed ? "Expand" : "Collapse";
    $("collapseGoalsBtn").setAttribute("aria-expanded", String(!collapsed));
  });

  $("addGoalToggleBtn").addEventListener("click", () => {
    const form = $("newGoalForm");
    form.hidden = !form.hidden;
    if (!form.hidden) $("gName").focus();
  });

  $("newGoalForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("gName").value.trim();
    const target = Number($("gTarget").value);
    const saved = Math.max(0, Number($("gSaved").value) || 0);
    if (!name || !Number.isFinite(target) || target <= 0) {
      showToast("Enter a goal name and positive target amount", "expense");
      return;
    }
    const newGoal = { id: "g" + Date.now(), name, icon: "🎯", saved, target };
    state.goals.push(newGoal);
    save();
    $("newGoalForm").reset();
    $("newGoalForm").hidden = true;
    renderGoals();
    showToast(`Created goal "${name}"`, "income");
    const tempGoalId = newGoal.id;
    bgSync("/api/goals", "POST", newGoal, (res) => {
      if (res && res.goal && String(res.goal.id) !== String(tempGoalId)) {
        state.goals = state.goals.map((g) => (String(g.id) === String(tempGoalId) ? res.goal : g));
        save();
        renderGoals();
      }
    });
  });

  $("goalsGrid").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-fund-id]");
    if (!btn) return;
    const id = btn.dataset.fundId;
    openFundGoalId = openFundGoalId === id ? null : id;
    renderGoals();
  });

  $("goalsGrid").addEventListener("submit", (e) => {
    const form = e.target.closest("[data-fund-form]");
    if (!form) return;
    e.preventDefault();
    const id = form.dataset.fundForm;
    const amt = form.querySelector("input").value;
    const beforeGoal = state.goals.find((g) => String(g.id) === String(id));
    const wasCompleted = beforeGoal ? L.goalProgress(beforeGoal).completed : false;
    const res = L.addGoalFunds(state.goals, id, amt);
    if (!res.valid) {
      showToast(res.error, "expense");
      return;
    }
    state.goals = res.goals;
    save();
    const goal = state.goals.find((g) => String(g.id) === String(id));
    const nowCompleted = goal ? L.goalProgress(goal).completed : false;
    openFundGoalId = null;
    renderGoals();
    if (!wasCompleted && nowCompleted) {
      launchConfetti();
      showToast(`Goal "${goal.name}" 100% funded!`, "income");
    } else {
      showToast(`+${L.formatINR(Number(amt))} added to ${goal ? goal.name : "goal"}`, "income");
    }
    bgSync(`/api/goals/${encodeURIComponent(id)}/funds`, "POST", { amount: Number(amt) });
  });

  $("resetBtn").addEventListener("click", () => {
    state = {
      tx: seed(),
      budgets: Object.assign({}, DEFAULT_BUDGETS),
      goals: defaultGoals(),
      selectedMonth: todayISO().slice(0, 7),
    };
    month = state.selectedMonth;
    selectedCategory = null;
    hoveredCategory = null;
    editingBudgets = false;
    budgetDraft = null;
    if (editingTxId) exitEditMode();
    save();
    renderAll();
    showToast("Sample data loaded into WealthWise", "info");
    bgSync("/api/sync/reset", "POST", null, (res) => {
      if (res && Array.isArray(res.tx)) {
        state.tx = res.tx;
        state.budgets = res.budgets || state.budgets;
        state.goals = res.goals || state.goals;
        save();
        renderAll();
      }
    });
  });

  /* Clear All Modal */
  $("clearBtn").addEventListener("click", () => {
    $("clearModal").hidden = false;
  });
  $("cancelClearBtn").addEventListener("click", () => {
    $("clearModal").hidden = true;
  });
  $("clearModal").addEventListener("click", (e) => {
    if (e.target === $("clearModal")) $("clearModal").hidden = true;
  });
  $("confirmClearBtn").addEventListener("click", () => {
    $("clearModal").hidden = true;
    state.tx = [];
    month = todayISO().slice(0, 7);
    selectedCategory = null;
    hoveredCategory = null;
    if (editingTxId) exitEditMode();
    save();
    renderAll();
    showToast("All transactions cleared", "info");
    bgSync("/api/transactions", "DELETE");
  });

  /* Cross-Device Cloud Sync & Auth Modal */
  $("syncPill").addEventListener("click", () => {
    if ($("authErr")) $("authErr").textContent = "";
    updateAuthUI();
    $("authModal").hidden = false;
  });
  $("closeAuthBtn").addEventListener("click", () => { $("authModal").hidden = true; });
  $("authModal").addEventListener("click", (e) => { if (e.target === $("authModal")) $("authModal").hidden = true; });

  $("authModeTabs").addEventListener("click", (e) => {
    const tab = e.target.closest("[data-authmode]");
    if (!tab) return;
    authMode = tab.dataset.authmode;
    document.querySelectorAll("[data-authmode]").forEach((t) => t.classList.toggle("active", t === tab));
    $("authNameWrap").hidden = authMode !== "register";
    $("authSubmitBtn").textContent = authMode === "register" ? "Create Account & Sync" : "Sign In & Sync";
    $("authErr").textContent = "";
  });

  $("guestSyncBtn").addEventListener("click", async () => {
    $("authErr").textContent = "";
    try {
      const guestKey = readStr(GUEST_KEY_STORE) || undefined;
      const data = await apiFetch("/api/auth/guest", "POST", { guestKey });
      setSession(data.token, data.user, data.guestKey);
      state.tx = data.tx || [];
      state.budgets = data.budgets || Object.assign({}, DEFAULT_BUDGETS);
      state.goals = data.goals || defaultGoals();
      save();
      renderAll();
      $("authModal").hidden = true;
      showToast("Demo Guest Cloud Sync active", "income");
    } catch (err) {
      $("authErr").textContent = err.message || "Could not reach WealthWise API.";
    }
  });

  $("authForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("authErr").textContent = "";
    const payload = {
      email: $("authEmail").value,
      password: $("authPassword").value,
    };
    if (authMode === "register") payload.name = $("authName").value;
    try {
      const endpoint = authMode === "register" ? "/api/auth/register" : "/api/auth/login";
      const data = await apiFetch(endpoint, "POST", payload);
      setSession(data.token, data.user);
      state.tx = data.tx || [];
      state.budgets = data.budgets || Object.assign({}, DEFAULT_BUDGETS);
      state.goals = data.goals || defaultGoals();
      save();
      renderAll();
      $("authForm").reset();
      $("authModal").hidden = true;
      showToast(`Signed in as ${data.user.name}`, "income");
    } catch (err) {
      $("authErr").textContent = err.message || "Authentication failed.";
    }
  });

  $("forceSyncBtn").addEventListener("click", () => {
    pullDashboard(false);
  });

  $("signOutBtn").addEventListener("click", () => {
    setSession(null, null);
    $("authModal").hidden = true;
    showToast("Signed out — using Local Cache", "info");
  });

  $("exportBtn").addEventListener("click", () => {
    const blob = new Blob([L.toCSV(L.filterTransactions(state.tx, { month }))], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "wealthwise-" + month + ".csv";
    a.click();
    URL.revokeObjectURL(a.href);
    showToast(`Exported wealthwise-${month}.csv`, "info");
  });

  /* Mobile Bottom Navigation Dock */
  function setupMobileDock() {
    const dock = $("mobileDock");
    if (!dock) return;
    dock.addEventListener("click", (e) => {
      const btn = e.target.closest(".dock-btn");
      if (!btn) return;
      dock.querySelectorAll(".dock-btn").forEach((b) => b.classList.toggle("active", b === btn));
      const targetEl = $(btn.dataset.target);
      if (targetEl && targetEl.scrollIntoView) {
        targetEl.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
      }
      if (btn.dataset.focus && $(btn.dataset.focus)) {
        setTimeout(() => $(btn.dataset.focus).focus(), 320);
      }
    });
  }

  /* Debounced Resize Observer for Zero-Stutter Chart Reflow */
  function setupResponsiveResize() {
    if (typeof window.addEventListener !== "function") return;
    let resizeTimer = null;
    const onResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        hideTooltip();
        renderBars();
      }, 140);
    };
    window.addEventListener("resize", onResize);
  }

  /* 60fps GSAP Intro & Splash Sequence (GPU transform + opacity only) */
  function runIntroMotion() {
    const splash = $("splashScreen");
    if (reducedMotion() || !window.gsap) {
      setTimeout(() => { if (splash) splash.classList.add("done"); }, reducedMotion() ? 50 : 900);
      return;
    }
    const g = window.gsap;
    const tl = g.timeline();
    tl.fromTo(".splash-logo", { scale: 0.72, opacity: 0 }, { scale: 1.05, opacity: 1, duration: 0.45, ease: "back.out(1.7)" })
      .to(splash, { opacity: 0, scale: 1.04, duration: 0.38, delay: 0.35, ease: "power2.out", onComplete: () => { if (splash) splash.classList.add("done"); } });

    g.from(".card", {
      y: 20,
      scale: 0.96,
      opacity: 0,
      duration: 0.55,
      stagger: 0.06,
      delay: 0.15,
      ease: "back.out(1.4)",
      clearProps: "transform,opacity",
    });
    g.from(".spring-in", {
      y: 22,
      opacity: 0,
      duration: 0.55,
      stagger: 0.06,
      delay: 0.25,
      ease: "power3.out",
      clearProps: "transform,opacity",
    });
  }

  /* CSV Import */
  $("importBtn").addEventListener("click", () => { $("importFile").click(); });
  $("importFile").addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const text = await file.text();
    const res = L.parseCSV(text);
    $("importFile").value = "";
    if (!res.imported.length) {
      showToast("No valid CSV transactions found", "expense");
      return;
    }
    res.imported.forEach((item, idx) => {
      const tx = Object.assign({ id: Date.now() + idx + Math.floor(Math.random() * 500) }, item);
      state.tx.push(tx);
      bgSync("/api/transactions", "POST", tx);
    });
    month = L.monthOf(res.imported[0].date);
    save();
    renderAll();
    showToast(`Imported ${res.imported.length} transaction${res.imported.length === 1 ? "" : "s"}${res.skipped ? ` (${res.skipped} skipped)` : ""}`, "income");
  });

  /* Ctrl+K Quick-Add Command Palette */
  function openQuickAdd() {
    $("quickAddModal").hidden = false;
    $("quickAddInput").value = "";
    $("quickAddPreview").textContent = "Ready to parse your entry…";
    $("quickAddInput").focus();
  }
  function closeQuickAdd() {
    $("quickAddModal").hidden = true;
  }
  $("quickAddBtn").addEventListener("click", openQuickAdd);
  $("closeQuickAddBtn").addEventListener("click", closeQuickAdd);
  $("cancelQuickAddBtn").addEventListener("click", closeQuickAdd);
  $("quickAddModal").addEventListener("click", (e) => { if (e.target === $("quickAddModal")) closeQuickAdd(); });
  $("quickAddInput").addEventListener("input", () => {
    const parsed = L.parseQuickCommand($("quickAddInput").value);
    if (!parsed) {
      $("quickAddPreview").textContent = "Format: Description Amount [Category] (prefix + for income)";
      return;
    }
    $("quickAddPreview").textContent = `${parsed.type.toUpperCase()} · ${parsed.title} · ${L.formatINR(parsed.amount)} · ${parsed.category}`;
  });
  $("quickAddForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const parsed = L.parseQuickCommand($("quickAddInput").value);
    if (!parsed) {
      $("quickAddPreview").textContent = "Enter e.g. Lunch 250 Food or +Salary 45000";
      return;
    }
    const check = L.validateTransaction(Object.assign({}, parsed, { date: todayISO() }));
    if (!check.valid) {
      $("quickAddPreview").textContent = Object.values(check.errors)[0];
      return;
    }
    const newTx = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      type: parsed.type,
      title: parsed.title,
      amount: parsed.amount,
      category: parsed.category,
      date: todayISO(),
    };
    state.tx.push(newTx);
    lastAddedTxId = newTx.id;
    month = L.monthOf(newTx.date);
    save();
    closeQuickAdd();
    renderAll();
    const sign = newTx.type === "income" ? "+" : "−";
    showToast(`${sign}${L.formatINR(newTx.amount)} added to WealthWise`, newTx.type);
    bgSync("/api/transactions", "POST", newTx);
  });

  if (typeof window.addEventListener === "function") {
    window.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === "k") {
        e.preventDefault();
        openQuickAdd();
      } else if (e.key === "Escape") {
        if (!$("quickAddModal").hidden) closeQuickAdd();
        if (!$("clearModal").hidden) $("clearModal").hidden = true;
        if (!$("authModal").hidden) $("authModal").hidden = true;
      }
    });
  }

  /* Startup */
  save();
  initTheme();
  updateAuthUI();
  setupCardTilts();
  setupRippleButton();
  setupChartInteractions();
  setupMobileDock();
  setupResponsiveResize();
  $("fDate").value = todayISO();
  setFormType("expense");
  renderAll();
  runIntroMotion();
  if (authToken) pullDashboard(true);
})();
