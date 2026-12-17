/* WealthWise Backend Zod Request Schemas */
import { z } from "zod";

export const CATEGORIES = {
  expense: ["Food", "Transport", "Rent", "Shopping", "Education", "Health", "Entertainment", "Other"],
  income: ["Salary", "Freelance", "Stipend", "Scholarship", "Gift", "Other"],
};

export const profileCreateSchema = z.object({
  id: z.string().trim().max(64).optional(),
  name: z.string().trim().min(1, "Enter a profile name").max(60),
  email: z.string().trim().email("Enter a valid email").optional().or(z.literal("")),
  pin: z.string().trim().regex(/^\d{4,6}$/, "PIN must be 4–6 digits").optional().or(z.literal("")),
});

export const profileVerifySchema = z.object({
  id: z.string().trim().min(1).max(64),
  pin: z.string().trim().max(12).optional().default(""),
});

export const transactionBodySchema = z.object({
  id: z.union([z.string(), z.number()]).optional(),
  type: z.enum(["income", "expense"]),
  title: z.string().trim().min(1, "Enter a short description.").max(40, "Keep the description under 40 characters."),
  amount: z.coerce.number().positive("Amount must be greater than zero.").max(10000000, "Amount is too large."),
  category: z.string().trim().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a valid date (YYYY-MM-DD)."),
  time: z.string().trim().max(24).optional(),
  createdAt: z.string().trim().max(48).optional(),
  recurring: z.boolean().optional().default(false),
});

export const budgetsBodySchema = z.object({
  budgets: z.record(z.coerce.number().min(0).max(100000000)),
});

export const goalCreateSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1).max(40),
  target: z.coerce.number().positive().max(100000000),
  saved: z.coerce.number().min(0).max(100000000).optional().default(0),
  icon: z.string().optional().default("🎯"),
});

export const goalFundsSchema = z.object({
  amount: z.coerce.number().positive().max(10000000),
});

export const tripCreateSchema = z.object({
  id: z.string().trim().max(64).optional(),
  name: z.string().trim().min(1, "Enter a trip or goal name.").max(50),
  budget: z.coerce.number().positive("Target budget must be positive.").max(100000000),
  saved: z.coerce.number().min(0).max(100000000).optional().default(0),
  targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a valid departure date (YYYY-MM-DD)."),
  targetTime: z.string().regex(/^\d{2}:\d{2}$/, "Pick a valid time (HH:MM).").optional().default("06:00"),
});

export const tripFundsSchema = z.object({
  amount: z.coerce.number().positive().max(10000000),
});

export const parseEntrySchema = z.object({
  text: z.string().trim().min(2, "Enter a description like 'spent 250 on pizza yesterday'").max(240),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const receiptScanSchema = z.object({
  imageBase64: z.string().min(20, "Receipt image is empty").max(8_000_000, "Image exceeds 6MB limit"),
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp", "image/heic"]),
});

export const categorizeSchema = z.object({
  title: z.string().trim().min(2).max(80),
  type: z.enum(["income", "expense"]).default("expense"),
});

export const insightsSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  summary: z.object({
    income: z.number(),
    expense: z.number(),
    balance: z.number(),
    savingsRate: z.number(),
    prevBalance: z.number().optional(),
    topCategories: z
      .array(
        z.object({
          category: z.string(),
          amount: z.number(),
          pct: z.number(),
          count: z.number(),
        })
      )
      .max(10),
    budgetAlerts: z
      .array(
        z.object({
          category: z.string(),
          pct: z.number(),
          spent: z.number(),
          limit: z.number(),
        })
      )
      .max(10),
    anomalies: z
      .array(
        z.object({
          title: z.string(),
          category: z.string(),
          amount: z.number(),
          avg: z.number(),
        })
      )
      .max(10),
  }),
});

export const chatSchema = z.object({
  message: z.string().trim().min(1, "Ask a finance question or give a command").max(500),
  month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  snapshot: z
    .object({
      month: z.string(),
      balance: z.number(),
      income: z.number(),
      expense: z.number(),
      savingsRate: z.number(),
      recent7DaysExpense: z.number().optional(),
      topCategories: z.array(z.object({ category: z.string(), amount: z.number() })).max(10),
      budgets: z.record(z.number()).optional(),
      goals: z.array(z.object({ name: z.string(), saved: z.number(), target: z.number() })).max(10).optional(),
    })
    .optional(),
});
