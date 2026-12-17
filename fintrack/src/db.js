/* WealthWise Per-User Isolated IndexedDB Storage powered by Dexie (Zero-Seed Empty Default) */
import Dexie from "dexie";
import { addMonths, todayISO } from "./logic.js";

export const db = new Dexie("WealthWiseDB_v2");

db.version(2).stores({
  transactions: "id, userId, date, type, category, recurring",
  budgets: "[userId+category], userId",
  goals: "id, userId",
  trips: "id, userId",
  meta: "key",
});

export const DEFAULT_BUDGETS = {
  Food: 5000,
  Transport: 2000,
  Shopping: 3500,
  Entertainment: 1500,
  Education: 2500,
};

export function defaultGoals() {
  return [
    { id: "g1", name: "Emergency Fund", icon: "🛡️", saved: 65000, target: 100000 },
    { id: "g2", name: "New Laptop", icon: "💻", saved: 42000, target: 85000 },
    { id: "g3", name: "Vacation", icon: "✈️", saved: 18500, target: 40000 },
  ];
}

export function buildSampleTransactions(prefix = "") {
  const curMonth = todayISO().slice(0, 7);
  const prevMonth = addMonths(curMonth, -1);
  const rows = [
    ["income", "Monthly salary", 45000, "Salary", true],
    ["expense", "Groceries & dining", 4400, "Food", false],
    ["expense", "Metro & fuel", 1650, "Transport", false],
    ["expense", "Books & courses", 1500, "Education", false],
    ["expense", "Movie & outings", 1100, "Entertainment", false],
    ["expense", "Clothing & gear", 3100, "Shopping", false],
  ];
  const out = [];
  let id = 1;
  for (let offset = 5; offset >= 1; offset--) {
    const m = addMonths(curMonth, -offset);
    rows.forEach((r, j) => {
      const extraExpense = m === prevMonth && r[0] === "expense" ? 1800 : 0;
      out.push({
        id: `${prefix}seed_${id++}`,
        type: r[0],
        title: r[1],
        amount: r[2] + extraExpense + (((5 - offset) * 173 + j * 47) % 500),
        category: r[3],
        date: `${m}-${String(2 + j * 4).padStart(2, "0")}`,
        recurring: r[4],
      });
    });
  }
  const latest = [
    ["income", "Monthly salary", 45000, "Salary", `${curMonth}-01`, true],
    ["income", "Freelance web project", 9500, "Freelance", `${curMonth}-08`, false],
    ["expense", "Monthly groceries", 3200, "Food", `${curMonth}-03`, false],
    ["expense", "Coffee & team lunch", 780, "Food", `${curMonth}-10`, false],
    ["expense", "Commute pass", 1100, "Transport", `${curMonth}-04`, true],
    ["expense", "Cab ride", 420, "Transport", `${curMonth}-12`, false],
    ["expense", "Desk accessories", 2850, "Shopping", `${curMonth}-07`, false],
    ["expense", "Cloud & learning plan", 1600, "Education", `${curMonth}-05`, false],
    ["expense", "Streaming & music", 649, "Entertainment", `${curMonth}-09`, true],
    ["expense", "Pharmacy & wellness", 540, "Health", `${curMonth}-11`, false],
  ];
  latest.forEach((r) =>
    out.push({
      id: `${prefix}seed_${id++}`,
      type: r[0],
      title: r[1],
      amount: r[2],
      category: r[3],
      date: r[4],
      recurring: r[5],
    })
  );
  return out;
}

function readLocalBackup(userId) {
  try {
    const raw = localStorage.getItem(`wealthwise.ls.${userId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeLocalBackup(userId, patch) {
  try {
    const cur = readLocalBackup(userId) || { tx: [], budgets: {}, goals: [], trips: [] };
    localStorage.setItem(`wealthwise.ls.${userId}`, JSON.stringify({ ...cur, ...patch }));
  } catch { /* ignore quota or private mode errors */ }
}

/* Always loads clean empty state for a brand-new userId (zero pre-filled demo data) */
export async function loadInitialState(userId) {
  const [txRows, budgetRows, goalRows, tripRows, selMonthRow, themeRow] = await Promise.all([
    db.transactions.where("userId").equals(userId).toArray(),
    db.budgets.where("userId").equals(userId).toArray(),
    db.goals.where("userId").equals(userId).toArray(),
    db.trips.where("userId").equals(userId).toArray(),
    db.meta.get(`${userId}_selectedMonth`),
    db.meta.get("theme"),
  ]);

  const budgets = {};
  for (const row of budgetRows) budgets[row.category] = row.limit;

  const backup = readLocalBackup(userId);
  const tx = txRows.length ? txRows.map(({ userId: _u, ...rest }) => rest) : (backup?.tx || []);
  const finalBudgets = Object.keys(budgets).length ? budgets : (backup?.budgets || {});
  const goals = goalRows.length ? goalRows.map(({ userId: _u, ...rest }) => rest) : (backup?.goals || []);
  const trips = tripRows.length ? tripRows.map(({ userId: _u, ...rest }) => rest) : (backup?.trips || []);

  return {
    tx,
    budgets: finalBudgets,
    goals,
    trips,
    selectedMonth: selMonthRow?.value || backup?.selectedMonth || todayISO().slice(0, 7),
    theme: themeRow?.value || "dark",
  };
}

export async function saveTransactions(userId, txList) {
  writeLocalBackup(userId, { tx: txList });
  await db.transaction("rw", db.transactions, async () => {
    await db.transactions.where("userId").equals(userId).delete();
    if (txList.length) {
      await db.transactions.bulkPut(txList.map((t) => ({ ...t, userId })));
    }
  });
}

export async function saveBudgets(userId, budgetsObj) {
  writeLocalBackup(userId, { budgets: budgetsObj || {} });
  const entries = Object.entries(budgetsObj || {}).map(([category, limit]) => ({ userId, category, limit }));
  await db.transaction("rw", db.budgets, async () => {
    await db.budgets.where("userId").equals(userId).delete();
    if (entries.length) await db.budgets.bulkPut(entries);
  });
}

export async function saveGoals(userId, goalsList) {
  writeLocalBackup(userId, { goals: goalsList || [] });
  await db.transaction("rw", db.goals, async () => {
    await db.goals.where("userId").equals(userId).delete();
    if (goalsList.length) {
      await db.goals.bulkPut(goalsList.map((g) => ({ ...g, userId })));
    }
  });
}

export async function saveTrips(userId, tripsList) {
  writeLocalBackup(userId, { trips: tripsList || [] });
  await db.transaction("rw", db.trips, async () => {
    await db.trips.where("userId").equals(userId).delete();
    if (tripsList.length) {
      await db.trips.bulkPut(tripsList.map((t) => ({ ...t, userId })));
    }
  });
}

export async function getMeta(key, fallback = null) {
  const row = await db.meta.get(key);
  return row ? row.value : fallback;
}

export async function setMeta(key, value) {
  await db.meta.put({ key, value });
}
