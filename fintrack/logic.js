/* WealthWise – core logic (no DOM access, so it can be unit-tested in Node) */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else {
    const api = factory();
    root.WealthWiseLogic = api;
    root.FinTrackLogic = api;
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const CATEGORIES = {
    expense: ["Food", "Transport", "Rent", "Shopping", "Education", "Health", "Entertainment", "Other"],
    income: ["Salary", "Freelance", "Stipend", "Scholarship", "Gift", "Other"],
  };

  function validateTransaction(t) {
    const errors = {};
    if (!t.title || !String(t.title).trim()) errors.title = "Enter a short description.";
    else if (String(t.title).trim().length > 40) errors.title = "Keep the description under 40 characters.";
    const amt = Number(t.amount);
    if (t.amount === "" || t.amount === null || t.amount === undefined || Number.isNaN(amt)) errors.amount = "Enter an amount.";
    else if (amt <= 0) errors.amount = "Amount must be greater than zero.";
    else if (amt > 10000000) errors.amount = "Amount is too large.";
    if (!t.date || !/^\d{4}-\d{2}-\d{2}$/.test(t.date)) errors.date = "Pick a valid date.";
    if (!["income", "expense"].includes(t.type)) errors.type = "Choose income or expense.";
    else if (!CATEGORIES[t.type].includes(t.category)) errors.category = "Choose a category.";
    return { valid: Object.keys(errors).length === 0, errors };
  }

  const monthOf = (date) => date.slice(0, 7);

  function totals(list) {
    let income = 0, expense = 0;
    for (const t of list) (t.type === "income" ? (income += t.amount) : (expense += t.amount));
    const balance = income - expense;
    const savingsRate = income > 0 ? Math.round((balance / income) * 100) : 0;
    return { income, expense, balance, savingsRate };
  }

  function byCategory(list) {
    const map = {};
    let total = 0;
    for (const t of list) {
      if (t.type !== "expense") continue;
      total += t.amount;
      if (!map[t.category]) map[t.category] = { amount: 0, count: 0 };
      map[t.category].amount += t.amount;
      map[t.category].count += 1;
    }
    return Object.entries(map)
      .map(([category, info]) => ({
        category,
        amount: info.amount,
        count: info.count,
        pct: total > 0 ? Math.round((info.amount / total) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);
  }

  function addMonths(ym, delta) {
    const [y, m] = ym.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 + delta, 1));
    return d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0");
  }

  function monthlySeries(list, endMonth, count) {
    const out = [];
    for (let i = count - 1; i >= 0; i--) {
      const month = addMonths(endMonth, -i);
      const { income, expense } = totals(list.filter((t) => monthOf(t.date) === month));
      out.push({ month, income, expense });
    }
    return out;
  }

  function budgetStatus(list, budgets, month) {
    const spent = {};
    for (const t of list) if (t.type === "expense" && monthOf(t.date) === month) spent[t.category] = (spent[t.category] || 0) + t.amount;
    return Object.entries(budgets).map(([category, limit]) => {
      const s = spent[category] || 0;
      const pct = limit > 0 ? Math.round((s / limit) * 100) : 0;
      return { category, limit, spent: s, pct, state: pct >= 100 ? "over" : pct >= 75 ? "warn" : "ok" };
    }).sort((a, b) => b.pct - a.pct);
  }

  function filterTransactions(list, f) {
    const q = (f.search || "").trim().toLowerCase();
    return list
      .filter((t) => !f.month || f.month === "all" || monthOf(t.date) === f.month)
      .filter((t) => !f.type || f.type === "all" || t.type === f.type)
      .filter((t) => !f.category || f.category === "all" || t.category === f.category)
      .filter((t) => !q || t.title.toLowerCase().includes(q) || t.category.toLowerCase().includes(q))
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));
  }

  function toCSV(list) {
    const esc = (v) => '"' + String(v).replace(/"/g, '""') + '"';
    const rows = [["Date", "Type", "Category", "Description", "Amount"].join(",")];
    for (const t of list) rows.push([t.date, t.type, t.category, esc(t.title), t.amount].join(","));
    return rows.join("\n");
  }

  function normalizeBudgets(input) {
    const errors = {};
    const budgets = {};
    for (const cat of CATEGORIES.expense) {
      if (!input || input[cat] === "" || input[cat] === null || input[cat] === undefined) continue;
      const val = Number(input[cat]);
      if (Number.isNaN(val) || val < 0) errors[cat] = "Enter 0 or a positive budget.";
      else if (val > 100000000) errors[cat] = "Budget is too large.";
      else if (val > 0) budgets[cat] = Math.round(val * 100) / 100;
    }
    return { valid: Object.keys(errors).length === 0, errors, budgets };
  }

  function goalProgress(goal) {
    const saved = Math.max(0, Number(goal.saved) || 0);
    const target = Math.max(0, Number(goal.target) || 0);
    const pct = target > 0 ? Math.min(100, Math.round((saved / target) * 100)) : 0;
    const remaining = Math.max(0, target - saved);
    return {
      id: goal.id,
      name: goal.name,
      icon: goal.icon || "🎯",
      saved,
      target,
      pct,
      remaining,
      completed: target > 0 && saved >= target,
    };
  }

  function addGoalFunds(goals, goalId, amount) {
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      return { valid: false, error: "Enter an amount greater than zero.", goals };
    }
    if (amt > 10000000) {
      return { valid: false, error: "Amount is too large.", goals };
    }
    let found = false;
    const next = goals.map((g) => {
      if (String(g.id) !== String(goalId)) return g;
      found = true;
      return Object.assign({}, g, { saved: Math.round(((Number(g.saved) || 0) + amt) * 100) / 100 });
    });
    if (!found) return { valid: false, error: "Savings goal not found.", goals };
    return { valid: true, error: null, goals: next };
  }

  const formatINR = (n) => {
    const rounded = Math.round(n);
    const sign = rounded < 0 ? "-" : "";
    return sign + "\u20B9" + Math.abs(rounded).toLocaleString("en-IN");
  };

  function computeInsight(list, month, budgets) {
    const curRows = list.filter((t) => monthOf(t.date) === month);
    const cur = totals(curRows);
    if (cur.income === 0 && cur.expense === 0) {
      return { text: "Add transactions for this month to unlock live WealthWise insights.", tone: "neutral" };
    }
    if (budgets && Object.keys(budgets).length) {
      const statuses = budgetStatus(list, budgets, month);
      const over = statuses.find((b) => b.pct >= 100);
      if (over) {
        return {
          text: `Budget alert: ${over.category} is at ${over.pct}% (${formatINR(over.spent)} / ${formatINR(over.limit)})`,
          tone: "warn",
        };
      }
      const near = statuses.find((b) => b.pct >= 80);
      if (near) {
        return {
          text: `Heads up: ${near.category} has reached ${near.pct}% of its ${formatINR(near.limit)} budget`,
          tone: "warn",
        };
      }
    }
    const prevMonth = addMonths(month, -1);
    const prevRows = list.filter((t) => monthOf(t.date) === prevMonth);
    const prev = totals(prevRows);
    if (prev.income > 0 || prev.expense > 0) {
      const diff = cur.balance - prev.balance;
      if (diff > 0) {
        return {
          text: `Your savings rate is ${cur.savingsRate}% — ${formatINR(diff)} higher than last month`,
          tone: "positive",
        };
      }
      if (diff < 0) {
        return {
          text: `Savings rate is ${cur.savingsRate}% — ${formatINR(Math.abs(diff))} lower than last month`,
          tone: "warn",
        };
      }
      return { text: `Savings rate holds steady at ${cur.savingsRate}% compared to last month`, tone: "neutral" };
    }
    const cats = byCategory(curRows);
    if (cats.length) {
      const top = cats[0];
      return {
        text: `Savings rate is ${cur.savingsRate}% · Highest spend: ${top.category} (${formatINR(top.amount)}, ${top.pct}%)`,
        tone: cur.savingsRate >= 20 ? "positive" : "neutral",
      };
    }
    return { text: `Net balance is ${formatINR(cur.balance)} this month (${cur.savingsRate}% saved)`, tone: "positive" };
  }

  function sortTransactions(list, sortBy = "date", sortDir = "desc") {
    const dir = sortDir === "asc" ? 1 : -1;
    return list.slice().sort((a, b) => {
      if (sortBy === "amount") return (a.amount - b.amount) * dir;
      if (sortBy === "title") return a.title.localeCompare(b.title) * dir;
      if (sortBy === "category") return a.category.localeCompare(b.category) * dir;
      if (a.date !== b.date) return (a.date < b.date ? -1 : 1) * dir;
      return (String(a.id) < String(b.id) ? -1 : 1) * dir;
    });
  }

  function parseCSVLine(line) {
    const out = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        out.push(cur);
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out;
  }

  function parseCSV(csvText) {
    const lines = String(csvText || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const imported = [];
    let skipped = 0;
    for (let i = 0; i < lines.length; i++) {
      const cols = parseCSVLine(lines[i]);
      if (i === 0 && /^date$/i.test((cols[0] || "").trim())) continue;
      if (cols.length < 5) { skipped++; continue; }
      const candidate = {
        date: cols[0].trim(),
        type: cols[1].trim().toLowerCase(),
        category: cols[2].trim(),
        title: cols[3].trim(),
        amount: Number(cols[4].trim()),
      };
      const check = validateTransaction(candidate);
      if (check.valid) imported.push(candidate);
      else skipped++;
    }
    return { imported, skipped };
  }

  function computeForecast(list, month, refDateISO) {
    const [y, m] = month.split("-").map(Number);
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const curRows = list.filter((t) => monthOf(t.date) === month && t.type === "expense");
    const spent = curRows.reduce((s, t) => s + t.amount, 0);
    let daysElapsed = daysInMonth;
    if (refDateISO && monthOf(refDateISO) === month) {
      daysElapsed = Math.max(1, Math.min(daysInMonth, Number(refDateISO.slice(8, 10)) || 1));
    }
    const dailyAvg = Math.round(spent / daysElapsed);
    const projectedExpense = Math.round(dailyAvg * daysInMonth);
    return { spent, dailyAvg, daysElapsed, daysInMonth, projectedExpense };
  }

  function computeHealthScore(list, budgets, month) {
    const cur = totals(list.filter((t) => monthOf(t.date) === month));
    if (cur.income === 0 && cur.expense === 0) return { score: 0, label: "No data" };
    let score = 50;
    score += Math.max(-25, Math.min(35, Math.round(cur.savingsRate * 0.6)));
    const statuses = budgetStatus(list, budgets || {}, month);
    for (const b of statuses) {
      if (b.state === "over") score -= 12;
      else if (b.state === "warn") score -= 4;
      else score += 3;
    }
    score = Math.max(5, Math.min(100, score));
    const label = score >= 80 ? "Excellent" : score >= 60 ? "Good" : score >= 40 ? "Fair" : "Needs focus";
    return { score, label };
  }

  function missingRecurringForMonth(list, targetMonth) {
    const [y, m] = targetMonth.split("-").map(Number);
    const maxDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const existingKeys = new Set(
      list.filter((t) => monthOf(t.date) === targetMonth).map((t) => `${t.type}|${t.title.toLowerCase()}|${t.category}`)
    );
    const seenTemplates = new Set();
    const missing = [];
    for (const t of list) {
      if (!t.recurring || monthOf(t.date) === targetMonth) continue;
      const key = `${t.type}|${t.title.toLowerCase()}|${t.category}`;
      if (existingKeys.has(key) || seenTemplates.has(key)) continue;
      seenTemplates.add(key);
      const day = Math.min(maxDay, Math.max(1, Number(t.date.slice(8, 10)) || 1));
      missing.push({
        type: t.type,
        title: t.title,
        amount: t.amount,
        category: t.category,
        date: `${targetMonth}-${String(day).padStart(2, "0")}`,
        recurring: true,
      });
    }
    return missing;
  }

  function parseQuickCommand(raw) {
    const s = String(raw || "").trim();
    if (!s) return null;
    const isIncome = s.startsWith("+");
    const clean = isIncome ? s.slice(1).trim() : s;
    const match = clean.match(/^(.*?)\s+(\d+(?:\.\d+)?)(?:\s+([a-zA-Z]+))?$/);
    if (!match) return null;
    const title = match[1].trim();
    const amount = Number(match[2]);
    const type = isIncome ? "income" : "expense";
    const rawCat = match[3] ? match[3].trim().toLowerCase() : "";
    const matchedCat = CATEGORIES[type].find((c) => c.toLowerCase() === rawCat) || (type === "income" ? "Salary" : "Other");
    return { title, amount, type, category: matchedCat };
  }

  return {
    CATEGORIES,
    validateTransaction,
    normalizeBudgets,
    goalProgress,
    addGoalFunds,
    computeInsight,
    computeForecast,
    computeHealthScore,
    missingRecurringForMonth,
    parseQuickCommand,
    sortTransactions,
    parseCSV,
    totals,
    byCategory,
    monthlySeries,
    budgetStatus,
    filterTransactions,
    toCSV,
    formatINR,
    monthOf,
    addMonths,
  };
});
