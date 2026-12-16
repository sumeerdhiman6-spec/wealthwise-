/* WealthWise shared sample seed generator for server-side stores */
"use strict";

const L = require("../logic.js");

const DEFAULT_BUDGETS = {
  Food: 5000,
  Transport: 2000,
  Shopping: 3500,
  Entertainment: 1500,
  Education: 2500,
};

function defaultGoals() {
  return [
    { id: "g1", name: "Emergency Fund", icon: "🛡️", saved: 65000, target: 100000 },
    { id: "g2", name: "New Laptop", icon: "💻", saved: 42000, target: 85000 },
    { id: "g3", name: "Vacation", icon: "✈️", saved: 18500, target: 40000 },
  ];
}

function currentMonthISO() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
}

function buildSampleTransactions(idPrefix = "") {
  const curMonth = currentMonthISO();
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
  let seq = 1;
  for (let offset = 5; offset >= 1; offset--) {
    const m = L.addMonths(curMonth, -offset);
    rows.forEach((r, j) => {
      const extraExpense = m === prevMonth && r[0] === "expense" ? 1800 : 0;
      out.push({
        id: `${idPrefix}${seq++}`,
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
  latest.forEach((r) =>
    out.push({
      id: `${idPrefix}${seq++}`,
      type: r[0],
      title: r[1],
      amount: r[2],
      category: r[3],
      date: r[4],
    })
  );
  return out;
}

module.exports = { DEFAULT_BUDGETS, defaultGoals, buildSampleTransactions };
