/* WealthWise MongoDB / Mongoose Store Adapter (MERN Stack) */
"use strict";

const { createMongooseModels } = require("../models/mongooseModels");
const { DEFAULT_BUDGETS, defaultGoals, buildSampleTransactions } = require("./seedData");

async function createMongoStore(mongoUri) {
  let mongoose;
  try {
    mongoose = require("mongoose");
  } catch (err) {
    throw new Error("Mongoose is not installed. Run `npm install mongoose` to use DB_DRIVER=mongodb.");
  }

  await mongoose.connect(mongoUri);
  const { User, Transaction, Budget, SavingsGoal } = createMongooseModels(mongoose);

  async function seedUserDefaults(userId) {
    await Transaction.deleteMany({ userId });
    await Transaction.insertMany(
      buildSampleTransactions().map((t) => ({
        userId,
        type: t.type,
        title: t.title,
        amount: t.amount,
        category: t.category,
        date: t.date,
      }))
    );
    await Budget.deleteMany({ userId });
    await Budget.insertMany(
      Object.entries(DEFAULT_BUDGETS).map(([category, limitAmount]) => ({ userId, category, limitAmount }))
    );
    await SavingsGoal.deleteMany({ userId });
    await SavingsGoal.insertMany(
      defaultGoals().map((g) => ({ userId, name: g.name, icon: g.icon, saved: g.saved, target: g.target }))
    );
  }

  return {
    driver: "mongodb",
    async findUserByEmail(email) {
      const u = await User.findOne({ email: String(email).toLowerCase().trim() }).lean();
      if (!u) return null;
      return { id: String(u._id), name: u.name, email: u.email, passwordHash: u.passwordHash, isGuest: !!u.isGuest };
    },
    async findUserById(id) {
      const u = await User.findById(id).lean();
      if (!u) return null;
      return { id: String(u._id), name: u.name, email: u.email, isGuest: !!u.isGuest };
    },
    async createUser({ name, email, passwordHash, isGuest = false, seedDefaults = true }) {
      const user = await User.create({ name: name.trim(), email: String(email).toLowerCase().trim(), passwordHash, isGuest });
      const userId = String(user._id);
      if (seedDefaults) await seedUserDefaults(user._id);
      return { id: userId, name: user.name, email: user.email, isGuest: !!user.isGuest };
    },
    async getDashboard(userId) {
      const [txDocs, budgetDocs, goalDocs] = await Promise.all([
        Transaction.find({ userId }).sort({ date: -1, createdAt: -1 }).lean(),
        Budget.find({ userId }).lean(),
        SavingsGoal.find({ userId }).sort({ createdAt: 1 }).lean(),
      ]);
      const budgets = {};
      for (const b of budgetDocs) budgets[b.category] = b.limitAmount;
      return {
        tx: txDocs.map((t) => ({ id: String(t._id), type: t.type, title: t.title, amount: t.amount, category: t.category, date: t.date })),
        budgets,
        goals: goalDocs.map((g) => ({ id: String(g._id), name: g.name, icon: g.icon, saved: g.saved, target: g.target })),
      };
    },
    async addTransaction(userId, tx) {
      const doc = await Transaction.create({ userId, type: tx.type, title: tx.title.trim(), amount: Number(tx.amount), category: tx.category, date: tx.date });
      return { id: String(doc._id), type: doc.type, title: doc.title, amount: doc.amount, category: doc.category, date: doc.date };
    },
    async updateTransaction(userId, txId, tx) {
      const doc = await Transaction.findOneAndUpdate(
        { _id: txId, userId },
        { type: tx.type, title: tx.title.trim(), amount: Number(tx.amount), category: tx.category, date: tx.date },
        { new: true }
      ).lean();
      if (!doc) return null;
      return { id: String(doc._id), type: doc.type, title: doc.title, amount: doc.amount, category: doc.category, date: doc.date };
    },
    async deleteTransaction(userId, txId) {
      const res = await Transaction.deleteOne({ _id: txId, userId });
      return res.deletedCount > 0;
    },
    async clearTransactions(userId) {
      await Transaction.deleteMany({ userId });
      return true;
    },
    async saveBudgets(userId, budgets) {
      await Budget.deleteMany({ userId });
      const docs = Object.entries(budgets).map(([category, limitAmount]) => ({ userId, category, limitAmount: Number(limitAmount) }));
      if (docs.length) await Budget.insertMany(docs);
      return budgets;
    },
    async createGoal(userId, goal) {
      const doc = await SavingsGoal.create({ userId, name: goal.name.trim(), icon: goal.icon || "🎯", saved: Number(goal.saved) || 0, target: Number(goal.target) });
      return { id: String(doc._id), name: doc.name, icon: doc.icon, saved: doc.saved, target: doc.target };
    },
    async addGoalFunds(userId, goalId, amount) {
      const doc = await SavingsGoal.findOneAndUpdate(
        { _id: goalId, userId },
        { $inc: { saved: Number(amount) } },
        { new: true }
      ).lean();
      if (!doc) return null;
      return { id: String(doc._id), name: doc.name, icon: doc.icon, saved: doc.saved, target: doc.target };
    },
    async resetSampleData(userId) {
      await seedUserDefaults(userId);
      return this.getDashboard(userId);
    },
    async close() {
      await mongoose.disconnect();
    },
  };
}

module.exports = { createMongoStore };
