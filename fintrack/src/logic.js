/* WealthWise Core Pure Logic (shared by Vite frontend and Node unit tests) */
import dayjs from "dayjs";

export const CATEGORIES = {
  expense: ["Food", "Transport", "Rent", "Shopping", "Education", "Health", "Entertainment", "Other"],
  income: ["Salary", "Freelance", "Stipend", "Scholarship", "Gift", "Other"],
};

export function todayISO() {
  return dayjs().format("YYYY-MM-DD");
}

export const monthOf = (date) => String(date || "").slice(0, 7);

export function addMonths(ym, delta) {
  return dayjs(ym + "-01").add(delta, "month").format("YYYY-MM");
}

export function monthLabel(ym) {
  return dayjs(ym + "-01").format("MMMM YYYY");
}

export function formatShortDate(date) {
  return dayjs(date).format("DD MMM");
}

export function validateTransaction(t) {
  const errors = {};
  if (!t.title || !String(t.title).trim()) errors.title = "Enter a short description.";
  else if (String(t.title).trim().length > 40) errors.title = "Keep the description under 40 characters.";
  const amt = Number(t.amount);
  if (t.amount === "" || t.amount === null || t.amount === undefined || Number.isNaN(amt)) errors.amount = "Enter an amount.";
  else if (amt <= 0) errors.amount = "Amount must be greater than zero.";
  else if (amt > 10000000) errors.amount = "Amount is too large.";
  if (!t.date || !/^\d{4}-\d{2}-\d{2}$/.test(t.date) || !dayjs(t.date).isValid()) errors.date = "Pick a valid date.";
  if (!["income", "expense"].includes(t.type)) errors.type = "Choose income or expense.";
  else if (!CATEGORIES[t.type].includes(t.category)) errors.category = "Choose a category.";
  return { valid: Object.keys(errors).length === 0, errors };
}

export function totals(list) {
  let income = 0;
  let expense = 0;
  for (const t of list) {
    if (t.type === "income") income += t.amount;
    else expense += t.amount;
  }
  const balance = income - expense;
  const savingsRate = income > 0 ? Math.round((balance / income) * 100) : 0;
  return { income, expense, balance, savingsRate };
}

export function byCategory(list) {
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

export function monthlySeries(list, endMonth, count = 6) {
  const out = [];
  for (let i = count - 1; i >= 0; i--) {
    const month = addMonths(endMonth, -i);
    const { income, expense } = totals(list.filter((t) => monthOf(t.date) === month));
    out.push({ month, label: dayjs(month + "-01").format("MMM"), fullLabel: monthLabel(month), income, expense });
  }
  return out;
}

export function budgetStatus(list, budgets, month) {
  const spent = {};
  for (const t of list) {
    if (t.type === "expense" && monthOf(t.date) === month) {
      spent[t.category] = (spent[t.category] || 0) + t.amount;
    }
  }
  return Object.entries(budgets || {})
    .map(([category, limit]) => {
      const s = spent[category] || 0;
      const pct = limit > 0 ? Math.round((s / limit) * 100) : 0;
      return {
        category,
        limit,
        spent: s,
        pct,
        state: pct >= 100 ? "over" : pct >= 80 ? "warn" : "ok",
      };
    })
    .sort((a, b) => b.pct - a.pct);
}

export function normalizeBudgets(input) {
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

export function filterTransactions(list, f = {}) {
  return list
    .filter((t) => !f.month || f.month === "all" || monthOf(t.date) === f.month)
    .filter((t) => !f.type || f.type === "all" || t.type === f.type)
    .filter((t) => !f.category || f.category === "all" || t.category === f.category);
}

export function sortTransactions(list, sortBy = "date", sortDir = "desc") {
  const dir = sortDir === "asc" ? 1 : -1;
  return list.slice().sort((a, b) => {
    if (sortBy === "amount") return (a.amount - b.amount) * dir;
    if (sortBy === "title") return a.title.localeCompare(b.title) * dir;
    if (sortBy === "category") return a.category.localeCompare(b.category) * dir;
    if (a.date !== b.date) return (a.date < b.date ? -1 : 1) * dir;
    return (String(a.id) < String(b.id) ? -1 : 1) * dir;
  });
}

export function goalProgress(goal) {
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

export function addGoalFunds(goals, goalId, amount) {
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) return { valid: false, error: "Enter an amount greater than zero.", goals };
  if (amt > 10000000) return { valid: false, error: "Amount is too large.", goals };
  let found = false;
  const next = goals.map((g) => {
    if (String(g.id) !== String(goalId)) return g;
    found = true;
    return { ...g, saved: Math.round(((Number(g.saved) || 0) + amt) * 100) / 100 };
  });
  if (!found) return { valid: false, error: "Savings goal not found.", goals };
  return { valid: true, error: null, goals: next };
}

export const formatINR = (n) => {
  const rounded = Math.round(Number(n) || 0);
  const sign = rounded < 0 ? "-" : "";
  return sign + "\u20B9" + Math.abs(rounded).toLocaleString("en-IN");
};

export function computeForecast(list, month, refDateISO = todayISO()) {
  const d = dayjs(month + "-01");
  const daysInMonth = d.daysInMonth();
  const spent = list
    .filter((t) => monthOf(t.date) === month && t.type === "expense")
    .reduce((s, t) => s + t.amount, 0);
  const daysElapsed = monthOf(refDateISO) === month ? Math.max(1, Math.min(daysInMonth, dayjs(refDateISO).date())) : daysInMonth;
  const dailyAvg = Math.round(spent / daysElapsed);
  return { spent, dailyAvg, daysElapsed, daysInMonth, projectedExpense: Math.round(dailyAvg * daysInMonth) };
}

export function computeHealthScore(list, budgets, month) {
  const cur = totals(list.filter((t) => monthOf(t.date) === month));
  if (cur.income === 0 && cur.expense === 0) return { score: 0, label: "No data" };
  let score = 50 + Math.max(-25, Math.min(35, Math.round(cur.savingsRate * 0.6)));
  for (const b of budgetStatus(list, budgets, month)) {
    if (b.state === "over") score -= 12;
    else if (b.state === "warn") score -= 4;
    else score += 3;
  }
  score = Math.max(5, Math.min(100, score));
  const label = score >= 80 ? "Excellent" : score >= 60 ? "Good" : score >= 40 ? "Fair" : "Needs focus";
  return { score, label };
}

/* Anomaly detection: flag expenses in selected month >= 1.75x normal category average */
export function detectAnomalies(list, month) {
  const catStats = {};
  for (const t of list) {
    if (t.type !== "expense") continue;
    if (!catStats[t.category]) catStats[t.category] = { sum: 0, count: 0 };
    catStats[t.category].sum += t.amount;
    catStats[t.category].count += 1;
  }
  const flagged = [];
  for (const t of list) {
    if (t.type !== "expense" || monthOf(t.date) !== month) continue;
    const st = catStats[t.category];
    if (!st || st.count < 2) continue;
    const otherAvg = (st.sum - t.amount) / (st.count - 1);
    if (otherAvg > 0 && t.amount >= otherAvg * 1.75 && t.amount - otherAvg >= 500) {
      flagged.push({
        id: t.id,
        title: t.title,
        category: t.category,
        amount: t.amount,
        avg: Math.round(otherAvg),
        ratio: Number((t.amount / otherAvg).toFixed(1)),
      });
    }
  }
  return flagged;
}

export function computeInsight(list, month, budgets) {
  const curRows = list.filter((t) => monthOf(t.date) === month);
  const cur = totals(curRows);
  if (cur.income === 0 && cur.expense === 0) {
    return { text: "Add transactions for this month to unlock live WealthWise insights.", tone: "neutral" };
  }
  if (budgets && Object.keys(budgets).length) {
    const statuses = budgetStatus(list, budgets, month);
    const over = statuses.find((b) => b.pct >= 100);
    if (over) {
      return { text: `Budget alert: ${over.category} is at ${over.pct}% (${formatINR(over.spent)} / ${formatINR(over.limit)})`, tone: "warn" };
    }
    const near = statuses.find((b) => b.pct >= 80);
    if (near) {
      return { text: `Heads up: ${near.category} has reached ${near.pct}% of its ${formatINR(near.limit)} budget`, tone: "warn" };
    }
  }
  const prev = totals(list.filter((t) => monthOf(t.date) === addMonths(month, -1)));
  if (prev.income > 0 || prev.expense > 0) {
    const diff = cur.balance - prev.balance;
    if (diff > 0) return { text: `Your savings rate is ${cur.savingsRate}% — ${formatINR(diff)} higher than last month`, tone: "positive" };
    if (diff < 0) return { text: `Savings rate is ${cur.savingsRate}% — ${formatINR(Math.abs(diff))} lower than last month`, tone: "warn" };
    return { text: `Savings rate holds steady at ${cur.savingsRate}% compared to last month`, tone: "neutral" };
  }
  const cats = byCategory(curRows);
  if (cats.length) {
    return { text: `Savings rate is ${cur.savingsRate}% · Top spend: ${cats[0].category} (${formatINR(cats[0].amount)}, ${cats[0].pct}%)`, tone: "positive" };
  }
  return { text: `Net balance is ${formatINR(cur.balance)} this month (${cur.savingsRate}% saved)`, tone: "positive" };
}

export function missingRecurringForMonth(list, targetMonth) {
  const maxDay = dayjs(targetMonth + "-01").daysInMonth();
  const existing = new Set(
    list.filter((t) => monthOf(t.date) === targetMonth).map((t) => `${t.type}|${t.title.toLowerCase()}|${t.category}`)
  );
  const seen = new Set();
  const missing = [];
  for (const t of list) {
    if (!t.recurring || monthOf(t.date) === targetMonth) continue;
    const key = `${t.type}|${t.title.toLowerCase()}|${t.category}`;
    if (existing.has(key) || seen.has(key)) continue;
    seen.add(key);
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

export function suggestCategoryLocal(title, type = "expense") {
  const q = String(title || "").toLowerCase();
  if (!q) return null;
  if (type === "income") {
    if (/salary|payroll|paycheck/.test(q)) return "Salary";
    if (/freelance|client|project|gig/.test(q)) return "Freelance";
    if (/stipend|intern/.test(q)) return "Stipend";
    if (/scholar|grant/.test(q)) return "Scholarship";
    if (/gift|bonus/.test(q)) return "Gift";
    return null;
  }
  if (/pizza|lunch|dinner|breakfast|cafe|coffee|zomato|swiggy|grocer|mess|food|tea|burger/.test(q)) return "Food";
  if (/uber|ola|cab|metro|bus|fuel|petrol|train|flight|auto/.test(q)) return "Transport";
  if (/rent|hostel|pg|flat|electricity|wifi|water/.test(q)) return "Rent";
  if (/amazon|flipkart|shoe|shirt|headphone|laptop|desk|shop|clothes/.test(q)) return "Shopping";
  if (/book|course|udemy|tuition|exam|notebook|college/.test(q)) return "Education";
  if (/pharmacy|doctor|med|clinic|gym|health|hospital/.test(q)) return "Health";
  if (/movie|netflix|spotify|stream|game|concert|outing/.test(q)) return "Entertainment";
  return null;
}

export function buildMonthSnapshot(list, budgets, goals, month, refDateISO = todayISO()) {
  const curRows = list.filter((t) => monthOf(t.date) === month);
  const cur = totals(curRows);
  const prev = totals(list.filter((t) => monthOf(t.date) === addMonths(month, -1)));
  const topCategories = byCategory(curRows);
  const budgetAlerts = budgetStatus(list, budgets, month).filter((b) => b.pct >= 75);
  const anomalies = detectAnomalies(list, month);
  const weekAgo = dayjs(refDateISO).subtract(7, "day").format("YYYY-MM-DD");
  const recent7DaysExpense = list
    .filter((t) => t.type === "expense" && t.date >= weekAgo && t.date <= refDateISO)
    .reduce((s, t) => s + t.amount, 0);

  return {
    summary: {
      income: cur.income,
      expense: cur.expense,
      balance: cur.balance,
      savingsRate: cur.savingsRate,
      prevBalance: prev.balance,
      topCategories,
      budgetAlerts: budgetAlerts.map(({ category, pct, spent, limit }) => ({ category, pct, spent, limit })),
      anomalies: anomalies.map(({ title, category, amount, avg }) => ({ title, category, amount, avg })),
    },
    chatSnapshot: {
      month,
      balance: cur.balance,
      income: cur.income,
      expense: cur.expense,
      savingsRate: cur.savingsRate,
      recent7DaysExpense,
      topCategories: topCategories.map(({ category, amount }) => ({ category, amount })),
      budgets,
      goals: (goals || []).map(({ name, saved, target }) => ({ name, saved, target })),
    },
  };
}
