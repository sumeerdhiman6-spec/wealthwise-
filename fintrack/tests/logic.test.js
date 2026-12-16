const assert = require("assert");
const L = require("../logic.js");
let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("PASS  " + name); }
  catch (e) { failed++; console.log("FAIL  " + name + "\n      " + e.message); }
}
const sample = [
  { id: 1, type: "income", title: "Stipend", amount: 10000, category: "Stipend", date: "2026-06-01" },
  { id: 2, type: "expense", title: "Lunch", amount: 250, category: "Food", date: "2026-06-02" },
  { id: 3, type: "expense", title: "Bus pass", amount: 750, category: "Transport", date: "2026-06-03" },
  { id: 4, type: "expense", title: "Dinner", amount: 500, category: "Food", date: "2026-05-30" },
];
test("T1 rejects empty description", () => assert.ok(L.validateTransaction({ title: " ", amount: 10, date: "2026-06-01", type: "expense", category: "Food" }).errors.title));
test("T2 rejects zero and negative amounts", () => {
  assert.ok(L.validateTransaction({ title: "x", amount: 0, date: "2026-06-01", type: "expense", category: "Food" }).errors.amount);
  assert.ok(L.validateTransaction({ title: "x", amount: -5, date: "2026-06-01", type: "expense", category: "Food" }).errors.amount);
});
test("T3 rejects non-numeric / missing amount", () => assert.ok(L.validateTransaction({ title: "x", amount: "abc", date: "2026-06-01", type: "expense", category: "Food" }).errors.amount));
test("T4 rejects invalid date format", () => assert.ok(L.validateTransaction({ title: "x", amount: 5, date: "01-06-2026", type: "expense", category: "Food" }).errors.date));
test("T5 rejects category that does not belong to the type", () => assert.ok(L.validateTransaction({ title: "x", amount: 5, date: "2026-06-01", type: "income", category: "Rent" }).errors.category));
test("T6 accepts a valid transaction", () => assert.strictEqual(L.validateTransaction({ title: "Tea", amount: 20, date: "2026-06-01", type: "expense", category: "Food" }).valid, true));
test("T7 totals: income, expense, balance, savings rate", () => {
  const t = L.totals(sample.filter((x) => L.monthOf(x.date) === "2026-06"));
  assert.deepStrictEqual(t, { income: 10000, expense: 1000, balance: 9000, savingsRate: 90 });
});
test("T8 savings rate is 0 when there is no income", () => assert.strictEqual(L.totals([sample[1]]).savingsRate, 0));
test("T9 byCategory totals expenses per category and excludes income", () => {
  const r = L.byCategory(sample);
  assert.strictEqual(r.find((x) => x.category === "Food").amount, 750);
  assert.ok(!r.find((x) => x.category === "Stipend"));
});
test("T10 addMonths crosses year boundaries", () => {
  assert.strictEqual(L.addMonths("2026-01", -1), "2025-12");
  assert.strictEqual(L.addMonths("2026-12", 1), "2027-01");
});
test("T11 monthlySeries returns the requested number of months in order", () => {
  const s = L.monthlySeries(sample, "2026-06", 3);
  assert.deepStrictEqual(s.map((x) => x.month), ["2026-04", "2026-05", "2026-06"]);
  assert.strictEqual(s[1].expense, 500);
});
test("T12 budgetStatus flags ok / warn / over", () => {
  const b = L.budgetStatus(sample, { Food: 1000, Transport: 800, Rent: 5000 }, "2026-06");
  assert.strictEqual(b.find((x) => x.category === "Food").state, "ok");
  assert.strictEqual(b.find((x) => x.category === "Transport").state, "warn");
  const over = L.budgetStatus(sample, { Transport: 500 }, "2026-06");
  assert.strictEqual(over[0].state, "over");
});
test("T13 filter by month, type and search", () => {
  assert.strictEqual(L.filterTransactions(sample, { month: "2026-06" }).length, 3);
  assert.strictEqual(L.filterTransactions(sample, { type: "income" }).length, 1);
  assert.strictEqual(L.filterTransactions(sample, { search: "dinn" }).length, 1);
});
test("T14 filter sorts newest first", () => assert.strictEqual(L.filterTransactions(sample, {})[0].id, 3));
test("T15 CSV has header, one row per item and escapes quotes", () => {
  const csv = L.toCSV([{ id: 9, type: "expense", title: 'Book "JS"', amount: 300, category: "Education", date: "2026-06-05" }]);
  const lines = csv.split("\n");
  assert.strictEqual(lines[0], "Date,Type,Category,Description,Amount");
  assert.strictEqual(lines[1], '2026-06-05,expense,Education,"Book ""JS""",300');
});
test("T16 formatINR uses Indian digit grouping", () => assert.strictEqual(L.formatINR(125000), "\u20B91,25,000"));
test("T17 normalizeBudgets keeps positive limits and rejects negative values", () => {
  const ok = L.normalizeBudgets({ Food: "4000", Transport: 0, Rent: "" });
  assert.strictEqual(ok.valid, true);
  assert.deepStrictEqual(ok.budgets, { Food: 4000 });
  const bad = L.normalizeBudgets({ Food: -100 });
  assert.strictEqual(bad.valid, false);
  assert.ok(bad.errors.Food);
});
test("T18 goalProgress and addGoalFunds track savings progress", () => {
  const goals = [{ id: "g1", name: "Emergency Fund", saved: 25000, target: 50000 }];
  assert.strictEqual(L.goalProgress(goals[0]).pct, 50);
  const res = L.addGoalFunds(goals, "g1", 25000);
  assert.strictEqual(res.valid, true);
  assert.strictEqual(L.goalProgress(res.goals[0]).completed, true);
  assert.strictEqual(L.addGoalFunds(goals, "g1", -10).valid, false);
});
test("T19 computeInsight compares selected month against previous month and warns on budget >= 80%", () => {
  const list = [
    { id: 1, type: "income", title: "Salary", amount: 20000, category: "Salary", date: "2026-05-01" },
    { id: 2, type: "expense", title: "Rent", amount: 12000, category: "Rent", date: "2026-05-05" },
    { id: 3, type: "income", title: "Salary", amount: 25000, category: "Salary", date: "2026-06-01" },
    { id: 4, type: "expense", title: "Rent", amount: 5000, category: "Rent", date: "2026-06-05" },
  ];
  const insight = L.computeInsight(list, "2026-06");
  assert.strictEqual(insight.tone, "positive");
  assert.ok(insight.text.includes("80%"));
  assert.ok(insight.text.includes("higher than last month"));
  const warnInsight = L.computeInsight(list, "2026-06", { Rent: 5000 });
  assert.strictEqual(warnInsight.tone, "warn");
  assert.ok(warnInsight.text.includes("100%"));
});
test("T20 byCategory includes count and pct, and budgetStatus uses 75/100 thresholds", () => {
  const cats = L.byCategory(sample);
  const food = cats.find((x) => x.category === "Food");
  assert.strictEqual(food.count, 2);
  assert.strictEqual(food.pct, 50);
  const exactOver = L.budgetStatus(sample, { Food: 250 }, "2026-06");
  assert.strictEqual(exactOver[0].state, "over");
  const exactWarn = L.budgetStatus(sample, { Transport: 1000 }, "2026-06");
  assert.strictEqual(exactWarn[0].state, "warn");
});
test("T21 parseCSV imports valid rows, unescapes quotes, and skips malformed rows", () => {
  const csv = 'Date,Type,Category,Description,Amount\n2026-06-05,expense,Education,"Book ""JS""",300\nbad-row';
  const res = L.parseCSV(csv);
  assert.strictEqual(res.imported.length, 1);
  assert.strictEqual(res.imported[0].title, 'Book "JS"');
  assert.strictEqual(res.skipped, 1);
});
test("T22 computeForecast, computeHealthScore, missingRecurringForMonth, and parseQuickCommand", () => {
  const fc = L.computeForecast(sample, "2026-06", "2026-06-15");
  assert.strictEqual(fc.daysInMonth, 30);
  assert.strictEqual(fc.daysElapsed, 15);
  assert.strictEqual(fc.projectedExpense, Math.round(1000 / 15) * 30);

  const hs = L.computeHealthScore(sample, { Food: 1000 }, "2026-06");
  assert.ok(hs.score > 50 && hs.score <= 100);

  const recList = [{ id: 10, type: "expense", title: "Rent", amount: 9000, category: "Rent", date: "2026-01-31", recurring: true }];
  const missing = L.missingRecurringForMonth(recList, "2026-02");
  assert.strictEqual(missing.length, 1);
  assert.strictEqual(missing[0].date, "2026-02-28");

  const q = L.parseQuickCommand("Lunch 250 Food");
  assert.deepStrictEqual(q, { title: "Lunch", amount: 250, type: "expense", category: "Food" });
  const qi = L.parseQuickCommand("+Freelance 8000 Freelance");
  assert.strictEqual(qi.type, "income");
});
console.log("\n" + passed + " passed, " + failed + " failed, " + (passed + failed) + " total");
process.exit(failed ? 1 : 0);
