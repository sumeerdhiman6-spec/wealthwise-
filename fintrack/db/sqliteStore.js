/* WealthWise zero-config SQL database powered by Node's native node:sqlite */
"use strict";

const { DatabaseSync } = require("node:sqlite");
const crypto = require("crypto");
const { DEFAULT_BUDGETS, defaultGoals, buildSampleTransactions } = require("./seedData");

function createSqliteStore(dbPath) {
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      is_guest INTEGER NOT NULL DEFAULT 0,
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
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_tx_user_date ON transactions(user_id, date);

    CREATE TABLE IF NOT EXISTS budgets (
      user_id TEXT NOT NULL,
      category TEXT NOT NULL,
      limit_amount REAL NOT NULL,
      PRIMARY KEY (user_id, category),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS savings_goals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT '🎯',
      saved REAL NOT NULL DEFAULT 0,
      target REAL NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  const qUserByEmail = db.prepare("SELECT id, name, email, password_hash AS passwordHash, is_guest AS isGuest FROM users WHERE email = ?");
  const qUserById = db.prepare("SELECT id, name, email, is_guest AS isGuest FROM users WHERE id = ?");
  const qInsertUser = db.prepare("INSERT INTO users (id, name, email, password_hash, is_guest, created_at) VALUES (?, ?, ?, ?, ?, ?)");
  const qListTx = db.prepare("SELECT id, type, title, amount, category, date FROM transactions WHERE user_id = ? ORDER BY date DESC, rowid DESC");
  const qInsertTx = db.prepare("INSERT OR REPLACE INTO transactions (id, user_id, type, title, amount, category, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
  const qUpdateTx = db.prepare("UPDATE transactions SET type = ?, title = ?, amount = ?, category = ?, date = ? WHERE id = ? AND user_id = ?");
  const qDeleteTx = db.prepare("DELETE FROM transactions WHERE id = ? AND user_id = ?");
  const qClearTx = db.prepare("DELETE FROM transactions WHERE user_id = ?");
  const qListBudgets = db.prepare("SELECT category, limit_amount AS limitAmount FROM budgets WHERE user_id = ?");
  const qClearBudgets = db.prepare("DELETE FROM budgets WHERE user_id = ?");
  const qInsertBudget = db.prepare("INSERT INTO budgets (user_id, category, limit_amount) VALUES (?, ?, ?)");
  const qListGoals = db.prepare("SELECT id, name, icon, saved, target FROM savings_goals WHERE user_id = ? ORDER BY rowid ASC");
  const qClearGoals = db.prepare("DELETE FROM savings_goals WHERE user_id = ?");
  const qInsertGoal = db.prepare("INSERT OR REPLACE INTO savings_goals (id, user_id, name, icon, saved, target, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)");
  const qGetGoal = db.prepare("SELECT id, name, icon, saved, target FROM savings_goals WHERE id = ? AND user_id = ?");
  const qUpdateGoalSaved = db.prepare("UPDATE savings_goals SET saved = ? WHERE id = ? AND user_id = ?");

  function seedUserDefaults(userId) {
    const now = new Date().toISOString();
    const txs = buildSampleTransactions(userId.slice(0, 6) + "_");
    db.exec("BEGIN");
    try {
      qClearTx.run(userId);
      for (const t of txs) {
        qInsertTx.run(String(t.id), userId, t.type, t.title, t.amount, t.category, t.date, now);
      }
      qClearBudgets.run(userId);
      for (const [cat, limit] of Object.entries(DEFAULT_BUDGETS)) {
        qInsertBudget.run(userId, cat, limit);
      }
      qClearGoals.run(userId);
      for (const g of defaultGoals()) {
        qInsertGoal.run(`${userId.slice(0, 6)}_${g.id}`, userId, g.name, g.icon, g.saved, g.target, now);
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }

  return {
    driver: "sqlite",
    async findUserByEmail(email) {
      return qUserByEmail.get(String(email).toLowerCase().trim()) || null;
    },
    async findUserById(id) {
      return qUserById.get(String(id)) || null;
    },
    async createUser({ name, email, passwordHash, isGuest = false, seedDefaults = true }) {
      const id = "u_" + crypto.randomUUID();
      const cleanEmail = String(email).toLowerCase().trim();
      qInsertUser.run(id, name.trim(), cleanEmail, passwordHash, isGuest ? 1 : 0, new Date().toISOString());
      if (seedDefaults) seedUserDefaults(id);
      return { id, name: name.trim(), email: cleanEmail, isGuest: !!isGuest };
    },
    async getDashboard(userId) {
      const tx = qListTx.all(userId);
      const budgetRows = qListBudgets.all(userId);
      const budgets = {};
      for (const b of budgetRows) budgets[b.category] = b.limitAmount;
      const goals = qListGoals.all(userId);
      return { tx, budgets, goals };
    },
    async addTransaction(userId, tx) {
      const id = tx.id ? String(tx.id) : "tx_" + crypto.randomUUID();
      qInsertTx.run(id, userId, tx.type, tx.title.trim(), Number(tx.amount), tx.category, tx.date, new Date().toISOString());
      return { id, type: tx.type, title: tx.title.trim(), amount: Number(tx.amount), category: tx.category, date: tx.date };
    },
    async updateTransaction(userId, txId, tx) {
      const info = qUpdateTx.run(tx.type, tx.title.trim(), Number(tx.amount), tx.category, tx.date, String(txId), userId);
      if (info.changes === 0) return null;
      return { id: String(txId), type: tx.type, title: tx.title.trim(), amount: Number(tx.amount), category: tx.category, date: tx.date };
    },
    async deleteTransaction(userId, txId) {
      const info = qDeleteTx.run(String(txId), userId);
      return info.changes > 0;
    },
    async clearTransactions(userId) {
      qClearTx.run(userId);
      return true;
    },
    async saveBudgets(userId, budgets) {
      db.exec("BEGIN");
      try {
        qClearBudgets.run(userId);
        for (const [cat, limit] of Object.entries(budgets)) {
          qInsertBudget.run(userId, cat, Number(limit));
        }
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
      return budgets;
    },
    async createGoal(userId, goal) {
      const id = goal.id ? String(goal.id) : "g_" + crypto.randomUUID();
      qInsertGoal.run(id, userId, goal.name.trim(), goal.icon || "🎯", Number(goal.saved) || 0, Number(goal.target), new Date().toISOString());
      return { id, name: goal.name.trim(), icon: goal.icon || "🎯", saved: Number(goal.saved) || 0, target: Number(goal.target) };
    },
    async addGoalFunds(userId, goalId, amount) {
      const goal = qGetGoal.get(String(goalId), userId);
      if (!goal) return null;
      const nextSaved = Math.round(((Number(goal.saved) || 0) + Number(amount)) * 100) / 100;
      qUpdateGoalSaved.run(nextSaved, String(goalId), userId);
      return Object.assign({}, goal, { saved: nextSaved });
    },
    async resetSampleData(userId) {
      seedUserDefaults(userId);
      return this.getDashboard(userId);
    },
    close() {
      db.close();
    },
  };
}

module.exports = { createSqliteStore };
