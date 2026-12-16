/* WealthWise Mongoose Models (MERN Stack) - Developer: Sumeer Dhiman */
"use strict";

function createMongooseModels(mongoose) {
  const { Schema } = mongoose;

  const userSchema = new Schema(
    {
      name: { type: String, required: true, trim: true },
      email: { type: String, required: true, unique: true, lowercase: true, trim: true },
      passwordHash: { type: String, required: true },
      isGuest: { type: Boolean, default: false },
    },
    { timestamps: true }
  );

  const transactionSchema = new Schema(
    {
      userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
      type: { type: String, enum: ["income", "expense"], required: true },
      title: { type: String, required: true, maxlength: 40, trim: true },
      amount: { type: Number, required: true, min: 0.01 },
      category: { type: String, required: true, trim: true },
      date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, index: true },
    },
    { timestamps: true }
  );
  transactionSchema.index({ userId: 1, date: -1 });

  const budgetSchema = new Schema({
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    category: { type: String, required: true },
    limitAmount: { type: Number, required: true, min: 0 },
  });
  budgetSchema.index({ userId: 1, category: 1 }, { unique: true });

  const savingsGoalSchema = new Schema(
    {
      userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
      name: { type: String, required: true, trim: true, maxlength: 60 },
      icon: { type: String, default: "🎯" },
      saved: { type: Number, default: 0, min: 0 },
      target: { type: Number, required: true, min: 1 },
    },
    { timestamps: true }
  );

  return {
    User: mongoose.models.User || mongoose.model("User", userSchema),
    Transaction: mongoose.models.Transaction || mongoose.model("Transaction", transactionSchema),
    Budget: mongoose.models.Budget || mongoose.model("Budget", budgetSchema),
    SavingsGoal: mongoose.models.SavingsGoal || mongoose.model("SavingsGoal", savingsGoalSchema),
  };
}

module.exports = { createMongooseModels };
