/* WealthWise Per-User Isolated SQLite Store (wealthwise.db) */
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { DatabaseSync } from "node:sqlite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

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

function addMonthsYM(ym, delta) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function buildSampleTransactions(prefix = "") {
  const now = new Date();
  const curMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const prevMonth = addMonthsYM(curMonth, -1);
  const rows = [
    ["income", "Monthly salary", 45000, "Salary", 1],
    ["expense", "Groceries & dining", 4400, "Food", 0],
    ["expense", "Metro & fuel", 1650, "Transport", 0],
    ["expense", "Books & courses", 1500, "Education", 0],
    ["expense", "Movie & outings", 1100, "Entertainment", 0],
    ["expense", "Clothing & gear", 3100, "Shopping", 0],
  ];
  const out = [];
  let seq = 1;
  for (let offset = 5; offset >= 1; offset--) {
    const m = addMonthsYM(curMonth, -offset);
    rows.forEach((r, j) => {
      const extraExpense = m === prevMonth && r[0] === "expense" ? 1800 : 0;
      out.push({
        id: `${prefix}seed_${seq++}`,
        type: r[0],
        title: r[1],
        amount: r[2] + extraExpense + (((5 - offset) * 173 + j * 47) % 500),
        category: r[3],
        date: `${m}-${String(2 + j * 4).padStart(2, "0")}`,
        recurring: Boolean(r[4]),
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
      id: `${prefix}seed_${seq++}`,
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

export function sanitizeUserId(raw) {
  const clean = String(raw || "").trim().replace(/[^a-zA-Z0-9_-]/g, "");
  return clean.slice(0, 64) || "guest_default";
}

export function createSqliteStore(dbPath) {
  const defaultPath = process.env.VERCEL === "1" ? "/tmp/wealthwise.db" : "./wealthwise.db";
  const target = dbPath || defaultPath;
  let resolved = target === ":memory:" ? ":memory:" : (path.isAbsolute(target) ? target : path.resolve(__dirname, "..", target));
  let db;
  let isMemory = resolved === ":memory:";

  if (!isMemory) {
    try {
      fs.mkdirSync(path.dirname(resolved), { recursive: true });
      db = new DatabaseSync(resolved);
      db.exec("PRAGMA journal_mode = WAL;");
    } catch (err) {
      /* Read-only filesystem fallback (e.g. serverless environment): try /tmp, then :memory: */
      try {
        const tmpFallback = "/tmp/wealthwise.db";
        fs.mkdirSync(path.dirname(tmpFallback), { recursive: true });
        db = new DatabaseSync(tmpFallback);
        db.exec("PRAGMA journal_mode = WAL;");
        resolved = tmpFallback;
      } catch {
        db = new DatabaseSync(":memory:");
        resolved = ":memory:";
        isMemory = true;
      }
    }
  } else {
    db = new DatabaseSync(":memory:");
  }

  db.exec(`

    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT,
      pin_hash TEXT,
      selected_month TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
      title TEXT NOT NULL,
      amount REAL NOT NULL,
      category TEXT NOT NULL,
      date TEXT NOT NULL,
      recurring INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS budgets (
      user_id TEXT NOT NULL,
      category TEXT NOT NULL,
      limit_amount REAL NOT NULL,
      PRIMARY KEY (user_id, category)
    );

    CREATE TABLE IF NOT EXISTS savings_goals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT '🎯',
      saved REAL NOT NULL DEFAULT 0,
      target REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chat_history (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('user', 'bot')),
      text TEXT NOT NULL,
      highlights TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS trips (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      budget REAL NOT NULL,
      saved REAL NOT NULL DEFAULT 0,
      target_date TEXT NOT NULL,
      target_time TEXT NOT NULL DEFAULT '06:00',
      created_at TEXT NOT NULL
    );
  `);

  /* Migrate older single-user v4 tables (missing user_id) cleanly without leaking into new users */
  const txCols = db.prepare("PRAGMA table_info(transactions)").all().map((c) => c.name);
  if (!txCols.includes("user_id")) {
    db.exec(`
      ALTER TABLE transactions RENAME TO transactions_v4_old;
      CREATE TABLE transactions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
        title TEXT NOT NULL,
        amount REAL NOT NULL,
        category TEXT NOT NULL,
        date TEXT NOT NULL,
        recurring INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      DROP TABLE transactions_v4_old;
    `);
  }

  const budCols = db.prepare("PRAGMA table_info(budgets)").all().map((c) => c.name);
  if (!budCols.includes("user_id")) {
    db.exec(`
      ALTER TABLE budgets RENAME TO budgets_v4_old;
      CREATE TABLE budgets (
        user_id TEXT NOT NULL,
        category TEXT NOT NULL,
        limit_amount REAL NOT NULL,
        PRIMARY KEY (user_id, category)
      );
      DROP TABLE budgets_v4_old;
    `);
  }

  const goalCols = db.prepare("PRAGMA table_info(savings_goals)").all().map((c) => c.name);
  if (!goalCols.includes("user_id")) {
    db.exec(`
      ALTER TABLE savings_goals RENAME TO goals_v4_old;
      CREATE TABLE savings_goals (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        icon TEXT NOT NULL DEFAULT '🎯',
        saved REAL NOT NULL DEFAULT 0,
        target REAL NOT NULL
      );
      DROP TABLE goals_v4_old;
    `);
  }

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_tx_user_date ON transactions(user_id, date);
    CREATE INDEX IF NOT EXISTS idx_chat_user ON chat_history(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_trips_user ON trips(user_id, target_date);
  `);

  const hashPin = (pin) => (pin ? crypto.createHash("sha256").update(String(pin)).digest("hex") : null);

  const qProfileGet = db.prepare("SELECT id, name, email, pin_hash AS pinHash, selected_month AS selectedMonth, created_at AS createdAt FROM profiles WHERE id = ?");
  const qProfileByEmail = db.prepare("SELECT id, name, email, pin_hash AS pinHash, selected_month AS selectedMonth, created_at AS createdAt FROM profiles WHERE lower(email) = lower(?)");
  const qProfileList = db.prepare("SELECT id, name, email, CASE WHEN pin_hash IS NOT NULL THEN 1 ELSE 0 END AS hasPin, created_at AS createdAt FROM profiles ORDER BY rowid DESC");
  const qProfileInsert = db.prepare("INSERT OR IGNORE INTO profiles (id, name, email, pin_hash, selected_month, created_at) VALUES (?, ?, ?, ?, ?, ?)");
  const qProfileUpdateMonth = db.prepare("UPDATE profiles SET selected_month = ? WHERE id = ?");

  const qTxAll = db.prepare("SELECT id, type, title, amount, category, date, recurring, created_at AS createdAt FROM transactions WHERE user_id = ? ORDER BY date DESC, rowid DESC");
  const qTxGet = db.prepare("SELECT id, type, title, amount, category, date, recurring, created_at AS createdAt FROM transactions WHERE id = ? AND user_id = ?");
  const qTxLast = db.prepare("SELECT id, type, title, amount, category, date, recurring, created_at AS createdAt FROM transactions WHERE user_id = ? ORDER BY rowid DESC LIMIT 1");
  const qTxInsert = db.prepare("INSERT OR REPLACE INTO transactions (id, user_id, type, title, amount, category, date, recurring, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
  const qTxUpdate = db.prepare("UPDATE transactions SET type = ?, title = ?, amount = ?, category = ?, date = ?, recurring = ? WHERE id = ? AND user_id = ?");
  const qTxDelete = db.prepare("DELETE FROM transactions WHERE id = ? AND user_id = ?");
  const qTxClear = db.prepare("DELETE FROM transactions WHERE user_id = ?");

  const qBudAll = db.prepare("SELECT category, limit_amount AS limitAmount FROM budgets WHERE user_id = ?");
  const qBudClear = db.prepare("DELETE FROM budgets WHERE user_id = ?");
  const qBudUpsert = db.prepare("INSERT OR REPLACE INTO budgets (user_id, category, limit_amount) VALUES (?, ?, ?)");
  const qBudDelete = db.prepare("DELETE FROM budgets WHERE user_id = ? AND category = ?");

  const qGoalAll = db.prepare("SELECT id, name, icon, saved, target FROM savings_goals WHERE user_id = ? ORDER BY rowid ASC");
  const qGoalClear = db.prepare("DELETE FROM savings_goals WHERE user_id = ?");
  const qGoalInsert = db.prepare("INSERT OR REPLACE INTO savings_goals (id, user_id, name, icon, saved, target) VALUES (?, ?, ?, ?, ?, ?)");
  const qGoalGet = db.prepare("SELECT id, name, icon, saved, target FROM savings_goals WHERE id = ? AND user_id = ?");
  const qGoalUpdate = db.prepare("UPDATE savings_goals SET saved = ? WHERE id = ? AND user_id = ?");

  const qChatList = db.prepare("SELECT id, role, text, highlights, created_at AS createdAt FROM chat_history WHERE user_id = ? ORDER BY rowid ASC LIMIT 80");
  const qChatInsert = db.prepare("INSERT INTO chat_history (id, user_id, role, text, highlights, created_at) VALUES (?, ?, ?, ?, ?, ?)");
  const qChatClear = db.prepare("DELETE FROM chat_history WHERE user_id = ?");

  const qTripAll = db.prepare("SELECT id, name, budget, saved, target_date AS targetDate, target_time AS targetTime, created_at AS createdAt FROM trips WHERE user_id = ? ORDER BY target_date ASC, rowid ASC");
  const qTripGet = db.prepare("SELECT id, name, budget, saved, target_date AS targetDate, target_time AS targetTime, created_at AS createdAt FROM trips WHERE id = ? AND user_id = ?");
  const qTripUpsert = db.prepare("INSERT OR REPLACE INTO trips (id, user_id, name, budget, saved, target_date, target_time, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
  const qTripUpdateSaved = db.prepare("UPDATE trips SET saved = ? WHERE id = ? AND user_id = ?");
  const qTripDelete = db.prepare("DELETE FROM trips WHERE id = ? AND user_id = ?");

  function currentYM() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  }

  /* Zero-seed profile initialization: every new user opens a completely clean ₹0 workspace */
  function ensureProfile(rawUserId, name = "Guest Profile", email = null, pin = null) {
    const uid = sanitizeUserId(rawUserId);
    let profile = qProfileGet.get(uid);
    if (!profile) {
      qProfileInsert.run(uid, String(name || "Guest Profile").trim().slice(0, 60), email ? String(email).trim() : null, hashPin(pin), currentYM(), new Date().toISOString());
      profile = qProfileGet.get(uid);
    }
    return {
      id: profile.id,
      name: profile.name,
      email: profile.email || null,
      hasPin: Boolean(profile.pinHash),
      selectedMonth: profile.selectedMonth || currentYM(),
    };
  }

  function mapTx(row) {
    return row ? { ...row, recurring: Boolean(row.recurring) } : null;
  }

  function budgetReportForCategory(userId, category, month) {
    const uid = sanitizeUserId(userId);
    const budRow = db.prepare("SELECT limit_amount AS limitAmount FROM budgets WHERE user_id = ? AND category = ?").get(uid, category);
    if (!budRow || budRow.limitAmount <= 0) return null;
    const spentRow = db
      .prepare("SELECT COALESCE(SUM(amount), 0) AS spent FROM transactions WHERE user_id = ? AND type = 'expense' AND category = ? AND substr(date, 1, 7) = ?")
      .get(uid, category, month);
    const spent = Number(spentRow?.spent || 0);
    const limit = Number(budRow.limitAmount);
    const pct = Math.round((spent / limit) * 100);
    return {
      category,
      spent,
      limit,
      pct,
      state: pct >= 100 ? "over" : pct >= 80 ? "warn" : "ok",
    };
  }

  function calculateTotals(userId, month) {
    const uid = sanitizeUserId(userId);
    const rows = month
      ? db.prepare("SELECT type, amount FROM transactions WHERE user_id = ? AND substr(date, 1, 7) = ?").all(uid, month)
      : db.prepare("SELECT type, amount FROM transactions WHERE user_id = ?").all(uid);
    let income = 0;
    let expense = 0;
    for (const r of rows) {
      if (r.type === "income") income += r.amount;
      else expense += r.amount;
    }
    const balance = income - expense;
    const savingsRate = income > 0 ? Math.round((balance / income) * 100) : 0;
    return { income, expense, balance, savingsRate };
  }

  return {
    dbPath: resolved,
    ensureProfile,
    listProfiles() {
      return qProfileList.all().map((p) => ({ ...p, hasPin: Boolean(p.hasPin) }));
    },
    createOrLoadProfile({ id, name, email, pin }) {
      if (email) {
        const existing = qProfileByEmail.get(String(email).trim());
        if (existing) {
          if (existing.pinHash && existing.pinHash !== hashPin(pin)) {
            return { error: "Incorrect PIN for this email profile.", status: 401 };
          }
          return {
            profile: {
              id: existing.id,
              name: existing.name,
              email: existing.email,
              hasPin: Boolean(existing.pinHash),
              selectedMonth: existing.selectedMonth || currentYM(),
            },
          };
        }
      }
      const uid = id ? sanitizeUserId(id) : `u_${crypto.randomBytes(5).toString("hex")}`;
      const profile = ensureProfile(uid, name || "New Profile", email || null, pin || null);
      return { profile };
    },
    verifyProfilePin(userId, pin) {
      const p = qProfileGet.get(sanitizeUserId(userId));
      if (!p) return false;
      if (!p.pinHash) return true;
      return p.pinHash === hashPin(pin);
    },
    getState(userId) {
      const uid = sanitizeUserId(userId);
      const profile = ensureProfile(uid);
      const tx = qTxAll.all(uid).map(mapTx);
      const budgets = {};
      for (const b of qBudAll.all(uid)) budgets[b.category] = b.limitAmount;
      const goals = qGoalAll.all(uid);
      const trips = qTripAll.all(uid);
      const chatHistory = qChatList.all(uid).map((m) => ({
        ...m,
        highlights: m.highlights ? JSON.parse(m.highlights) : [],
      }));
      return { profile, tx, budgets, goals, trips, selectedMonth: profile.selectedMonth, chatHistory };
    },
    addTransaction(userId, tx) {
      const uid = sanitizeUserId(userId);
      ensureProfile(uid);
      const id = tx.id ? String(tx.id) : `tx_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
      const createdAt = tx.createdAt || new Date().toISOString();
      const clean = {
        id,
        type: tx.type,
        title: String(tx.title).trim().slice(0, 40),
        amount: Number(tx.amount),
        category: tx.category,
        date: tx.date,
        time: tx.time || undefined,
        createdAt,
        recurring: Boolean(tx.recurring),
      };
      qTxInsert.run(clean.id, uid, clean.type, clean.title, clean.amount, clean.category, clean.date, clean.recurring ? 1 : 0, createdAt);
      return clean;
    },
    updateTransaction(userId, id, tx) {
      const uid = sanitizeUserId(userId);
      const info = qTxUpdate.run(tx.type, String(tx.title).trim().slice(0, 40), Number(tx.amount), tx.category, tx.date, tx.recurring ? 1 : 0, String(id), uid);
      if (info.changes === 0) return null;
      return mapTx(qTxGet.get(String(id), uid));
    },
    deleteTransaction(userId, id) {
      const uid = sanitizeUserId(userId);
      const existing = mapTx(qTxGet.get(String(id), uid));
      if (!existing) return null;
      qTxDelete.run(String(id), uid);
      return existing;
    },
    deleteTransactionByQueryOrId(userId, queryOrId) {
      const uid = sanitizeUserId(userId);
      const raw = String(queryOrId || "").trim();
      if (!raw || /^(last|latest|recent)$/i.test(raw)) {
        const last = mapTx(qTxLast.get(uid));
        if (!last) return null;
        qTxDelete.run(last.id, uid);
        return last;
      }
      const byId = mapTx(qTxGet.get(raw, uid));
      if (byId) {
        qTxDelete.run(byId.id, uid);
        return byId;
      }
      const lower = raw.toLowerCase();
      const all = qTxAll.all(uid).map(mapTx);
      const match = all.find(
        (t) =>
          t.title.toLowerCase().includes(lower) ||
          t.category.toLowerCase().includes(lower) ||
          lower.includes(t.title.toLowerCase()) ||
          lower.includes(t.category.toLowerCase())
      );
      if (!match) return null;
      qTxDelete.run(match.id, uid);
      return match;
    },
    clearTransactions(userId) {
      const uid = sanitizeUserId(userId);
      qTxClear.run(uid);
      return true;
    },
    updateBudget(userId, category, newLimit) {
      const uid = sanitizeUserId(userId);
      ensureProfile(uid);
      const amt = Number(newLimit);
      if (amt <= 0) qBudDelete.run(uid, category);
      else qBudUpsert.run(uid, category, Math.round(amt * 100) / 100);
      const budgets = {};
      for (const b of qBudAll.all(uid)) budgets[b.category] = b.limitAmount;
      return budgets;
    },
    saveBudgets(userId, budgetsObj) {
      const uid = sanitizeUserId(userId);
      ensureProfile(uid);
      db.exec("BEGIN");
      try {
        qBudClear.run(uid);
        for (const [cat, limit] of Object.entries(budgetsObj || {})) {
          if (Number(limit) > 0) qBudUpsert.run(uid, cat, Number(limit));
        }
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
      return budgetsObj;
    },
    createGoal(userId, goal) {
      const uid = sanitizeUserId(userId);
      ensureProfile(uid);
      const id = goal.id ? String(goal.id) : `g_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
      qGoalInsert.run(id, uid, String(goal.name).trim(), goal.icon || "🎯", Number(goal.saved) || 0, Number(goal.target));
      return qGoalGet.get(id, uid);
    },
    addGoalFunds(userId, goalId, amount) {
      const uid = sanitizeUserId(userId);
      const g = qGoalGet.get(String(goalId), uid);
      if (!g) return null;
      const next = Math.round(((Number(g.saved) || 0) + Number(amount)) * 100) / 100;
      qGoalUpdate.run(next, String(goalId), uid);
      return qGoalGet.get(String(goalId), uid);
    },
    upsertTrip(userId, trip) {
      const uid = sanitizeUserId(userId);
      ensureProfile(uid);
      const id = trip.id ? String(trip.id) : `trip_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
      const createdAt = new Date().toISOString();
      qTripUpsert.run(
        id,
        uid,
        String(trip.name).trim().slice(0, 50),
        Number(trip.budget),
        Math.max(0, Number(trip.saved) || 0),
        String(trip.targetDate),
        String(trip.targetTime || "06:00"),
        createdAt
      );
      return qTripGet.get(id, uid);
    },
    addTripFunds(userId, tripId, amount) {
      const uid = sanitizeUserId(userId);
      const t = qTripGet.get(String(tripId), uid);
      if (!t) return null;
      const next = Math.round(((Number(t.saved) || 0) + Number(amount)) * 100) / 100;
      qTripUpdateSaved.run(next, String(tripId), uid);
      return qTripGet.get(String(tripId), uid);
    },
    deleteTrip(userId, tripId) {
      const uid = sanitizeUserId(userId);
      const existing = qTripGet.get(String(tripId), uid);
      if (!existing) return null;
      qTripDelete.run(String(tripId), uid);
      return existing;
    },
    resetSampleData(userId) {
      const uid = sanitizeUserId(userId);
      ensureProfile(uid);
      const now = new Date().toISOString();
      const ym = currentYM();
      db.exec("BEGIN");
      try {
        qTxClear.run(uid);
        for (const t of buildSampleTransactions(`${uid.slice(0, 6)}_`)) {
          qTxInsert.run(t.id, uid, t.type, t.title, t.amount, t.category, t.date, t.recurring ? 1 : 0, now);
        }
        qBudClear.run(uid);
        for (const [cat, limit] of Object.entries(DEFAULT_BUDGETS)) {
          qBudUpsert.run(uid, cat, limit);
        }
        qGoalClear.run(uid);
        for (const g of defaultGoals()) {
          qGoalInsert.run(`${uid.slice(0, 6)}_${g.id}`, uid, g.name, g.icon, g.saved, g.target);
        }
        qProfileUpdateMonth.run(ym, uid);
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
      return this.getState(uid);
    },
    setSelectedMonth(userId, ym) {
      const uid = sanitizeUserId(userId);
      ensureProfile(uid);
      qProfileUpdateMonth.run(ym, uid);
    },
    addChatMessage(userId, { role, text, highlights = [] }) {
      const uid = sanitizeUserId(userId);
      ensureProfile(uid);
      const id = `msg_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
      qChatInsert.run(id, uid, role === "user" ? "user" : "bot", String(text || ""), JSON.stringify(highlights || []), new Date().toISOString());
    },
    clearChatHistory(userId) {
      qChatClear.run(sanitizeUserId(userId));
    },
    budgetReportForCategory,
    calculateTotals,
    getAnalyticsSnapshot(userId, month) {
      const uid = sanitizeUserId(userId);
      const txs = db
        .prepare("SELECT id, type, title, amount, category, date FROM transactions WHERE user_id = ? AND substr(date, 1, 7) = ? ORDER BY date DESC")
        .all(uid, month);
      const totals = calculateTotals(uid, month);
      const catBreakdown = {};
      for (const t of txs) {
        if (t.type === "expense") catBreakdown[t.category] = (catBreakdown[t.category] || 0) + t.amount;
      }
      const budgets = {};
      for (const b of qBudAll.all(uid)) {
        const spent = catBreakdown[b.category] || 0;
        budgets[b.category] = { limit: b.limitAmount, spent, pct: Math.round((spent / b.limitAmount) * 100) };
      }
      const goals = qGoalAll.all(uid);
      const trips = qTripAll.all(uid);
      return { month, totals, categorySpending: catBreakdown, budgets, goals, trips, transactionCount: txs.length };
    },
    close() {
      db.close();
    },
  };
}
