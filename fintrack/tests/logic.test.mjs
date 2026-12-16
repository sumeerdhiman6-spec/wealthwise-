import assert from "assert";
import * as L from "../src/logic.js";

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log("PASS  " + name);
  } catch (e) {
    failed++;
    console.log("FAIL  " + name + "\n      " + e.message);
  }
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
test("T3 rejects invalid date format", () => assert.ok(L.validateTransaction({ title: "x", amount: 5, date: "01-06-2026", type: "expense", category: "Food" }).errors.date));
test("T4 rejects category that does not belong to the type", () => assert.ok(L.validateTransaction({ title: "x", amount: 5, date: "2026-06-01", type: "income", category: "Rent" }).errors.category));
test("T5 accepts a valid transaction", () => assert.strictEqual(L.validateTransaction({ title: "Tea", amount: 20, date: "2026-06-01", type: "expense", category: "Food" }).valid, true));
test("T6 totals: income, expense, balance, savings rate", () => {
  const t = L.totals(sample.filter((x) => L.monthOf(x.date) === "2026-06"));
  assert.deepStrictEqual(t, { income: 10000, expense: 1000, balance: 9000, savingsRate: 90 });
});
test("T7 byCategory calculates amount, count, and pct", () => {
  const r = L.byCategory(sample);
  const food = r.find((x) => x.category === "Food");
  assert.strictEqual(food.amount, 750);
  assert.strictEqual(food.count, 2);
  assert.strictEqual(food.pct, 50);
});
test("T8 addMonths crosses year boundaries", () => {
  assert.strictEqual(L.addMonths("2026-01", -1), "2025-12");
  assert.strictEqual(L.addMonths("2026-12", 1), "2027-01");
});
test("T9 budgetStatus flags ok / warn (80%) / over (100%)", () => {
  const b = L.budgetStatus(sample, { Food: 1000, Transport: 900 }, "2026-06");
  assert.strictEqual(b.find((x) => x.category === "Food").state, "ok");
  assert.strictEqual(b.find((x) => x.category === "Transport").state, "warn");
  const over = L.budgetStatus(sample, { Transport: 500 }, "2026-06");
  assert.strictEqual(over[0].state, "over");
});
test("T10 detectAnomalies flags expenses much larger than category average", () => {
  const list = [
    { id: 1, type: "expense", title: "Tea", amount: 100, category: "Food", date: "2026-06-01" },
    { id: 2, type: "expense", title: "Lunch", amount: 200, category: "Food", date: "2026-06-02" },
    { id: 3, type: "expense", title: "Party Dinner", amount: 2500, category: "Food", date: "2026-06-05" },
  ];
  const flags = L.detectAnomalies(list, "2026-06");
  assert.strictEqual(flags.length, 1);
  assert.strictEqual(flags[0].title, "Party Dinner");
});
test("T11 computeForecast, computeHealthScore, missingRecurringForMonth, suggestCategoryLocal", () => {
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

  assert.strictEqual(L.suggestCategoryLocal("Pizza dinner"), "Food");
  assert.strictEqual(L.suggestCategoryLocal("Uber ride"), "Transport");
});

console.log(`\n${passed} passed, ${failed} failed, ${passed + failed} total`);
process.exit(failed ? 1 : 0);
