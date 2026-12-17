/* WealthWise Express + Per-User SQLite + Gemini Function-Calling Server (Developer: Sumeer Dhiman) */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import {
  CATEGORIES,
  profileCreateSchema,
  profileVerifySchema,
  transactionBodySchema,
  budgetsBodySchema,
  goalCreateSchema,
  goalFundsSchema,
  tripCreateSchema,
  tripFundsSchema,
  parseEntrySchema,
  receiptScanSchema,
  categorizeSchema,
  insightsSchema,
  chatSchema,
} from "./schemas.js";
import { createGeminiClient, AiServiceError } from "./gemini.js";
import { createSqliteStore, sanitizeUserId } from "./store.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fintrackRoot = path.resolve(__dirname, "..");
const envPath = path.resolve(fintrackRoot, ".env");
const rootEnvPath = path.resolve(fintrackRoot, "../.env");
if (fs.existsSync(envPath)) dotenv.config({ path: envPath, override: true });
else if (fs.existsSync(rootEnvPath)) dotenv.config({ path: rootEnvPath, override: true });

const DEFAULT_DIST_DIR = path.resolve(fintrackRoot, "dist");

function resolveDbPath(rawPath) {
  const target = rawPath || (process.env.VERCEL === "1" ? "/tmp/wealthwise.db" : "./wealthwise.db");
  if (target === ":memory:" || path.isAbsolute(target)) return target;
  return path.resolve(fintrackRoot, target);
}

export function createServerApp({
  aiClient = createGeminiClient(),
  store = createSqliteStore(resolveDbPath(process.env.DB_PATH)),
  distDir = DEFAULT_DIST_DIR,
  serveStatic = process.env.VERCEL !== "1" && (process.env.NODE_ENV === "production" || fs.existsSync(distDir)),
} = {}) {
  const app = express();
  app.set("trust proxy", 1);
  app.use(helmet({ crossOriginResourcePolicy: false, contentSecurityPolicy: false }));
  app.use(cors({ origin: process.env.CORS_ORIGIN || true }));
  app.use(express.json({ limit: "6mb" }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many API requests. Please wait a minute and retry." },
  });
  const aiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "AI rate limit reached (30 requests/min). Offline features remain active." },
  });

  app.use("/api", apiLimiter);
  app.use("/api/ai", aiLimiter);
  app.use("/api/chat", aiLimiter);

  /* Extract isolated user_id from X-User-Id header on every request */
  app.use("/api", (req, _res, next) => {
    req.userId = sanitizeUserId(req.headers["x-user-id"]);
    next();
  });

  const insightsCache = new Map();

  function validate(schema, req, res) {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || "Invalid request payload.";
      res.status(400).json({ error: msg, issues: parsed.error.issues });
      return null;
    }
    return parsed.data;
  }

  function handleAiError(err, res) {
    console.error("[WealthWise AI Route Error]", err?.status || "", err?.message || err);
    if (err instanceof AiServiceError) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    return res.status(502).json({
      error: "AI service is temporarily unavailable. All core WealthWise features still work offline.",
      code: "AI_UPSTREAM_ERROR",
    });
  }

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      app: "WealthWise AI Backend",
      developer: "Sumeer Dhiman",
      aiConfigured: aiClient.isConfigured(),
      model: aiClient.model,
      dbPath: store.dbPath,
      servingDist: Boolean(serveStatic && fs.existsSync(distDir)),
    });
  });

  /* Profile Management Routes (Per-User Isolation) */
  app.get("/api/profiles", (_req, res) => {
    res.json({ profiles: store.listProfiles() });
  });

  app.post("/api/profiles", (req, res) => {
    const body = validate(profileCreateSchema, req, res);
    if (!body) return;
    const out = store.createOrLoadProfile({
      id: body.id,
      name: body.name,
      email: body.email || null,
      pin: body.pin || null,
    });
    if (out.error) return res.status(out.status || 400).json({ error: out.error });
    res.status(201).json({ profile: out.profile, state: store.getState(out.profile.id) });
  });

  app.post("/api/profiles/verify", (req, res) => {
    const body = validate(profileVerifySchema, req, res);
    if (!body) return;
    const ok = store.verifyProfilePin(body.id, body.pin);
    if (!ok) return res.status(401).json({ error: "Incorrect PIN for this profile." });
    res.json({ ok: true, state: store.getState(body.id) });
  });

  /* Per-User Scoped SQLite State & CRUD Routes */
  app.get("/api/state", (req, res) => {
    res.json(store.getState(req.userId));
  });

  app.post("/api/transactions", (req, res) => {
    const body = validate(transactionBodySchema, req, res);
    if (!body) return;
    if (!CATEGORIES[body.type].includes(body.category)) {
      return res.status(400).json({ error: `Invalid category for ${body.type}.` });
    }
    const transaction = store.addTransaction(req.userId, body);
    res.status(201).json({ transaction });
  });

  app.put("/api/transactions/:id", (req, res) => {
    const body = validate(transactionBodySchema, req, res);
    if (!body) return;
    if (!CATEGORIES[body.type].includes(body.category)) {
      return res.status(400).json({ error: `Invalid category for ${body.type}.` });
    }
    const transaction = store.updateTransaction(req.userId, req.params.id, body);
    if (!transaction) return res.status(404).json({ error: "Transaction not found." });
    res.json({ transaction });
  });

  app.delete("/api/transactions/:id", (req, res) => {
    const deleted = store.deleteTransaction(req.userId, req.params.id);
    if (!deleted) return res.status(404).json({ error: "Transaction not found." });
    res.json({ ok: true, deleted });
  });

  app.delete("/api/transactions", (req, res) => {
    store.clearTransactions(req.userId);
    res.json({ ok: true });
  });

  app.post("/api/transactions/bulk", (req, res) => {
    const items = Array.isArray(req.body?.transactions) ? req.body.transactions : null;
    if (!items) return res.status(400).json({ error: "Expected transactions array." });
    const created = [];
    for (const item of items) {
      const check = transactionBodySchema.safeParse(item);
      if (check.success && CATEGORIES[check.data.type].includes(check.data.category)) {
        created.push(store.addTransaction(req.userId, check.data));
      }
    }
    res.status(201).json({ transactions: created });
  });

  app.put("/api/budgets", (req, res) => {
    const body = validate(budgetsBodySchema, req, res);
    if (!body) return;
    const budgets = store.saveBudgets(req.userId, body.budgets);
    res.json({ budgets });
  });

  app.post("/api/goals", (req, res) => {
    const body = validate(goalCreateSchema, req, res);
    if (!body) return;
    const goal = store.createGoal(req.userId, body);
    res.status(201).json({ goal });
  });

  app.post("/api/goals/:id/funds", (req, res) => {
    const body = validate(goalFundsSchema, req, res);
    if (!body) return;
    const goal = store.addGoalFunds(req.userId, req.params.id, body.amount);
    if (!goal) return res.status(404).json({ error: "Savings goal not found." });
    res.json({ goal });
  });

  app.post("/api/trips", (req, res) => {
    const body = validate(tripCreateSchema, req, res);
    if (!body) return;
    const trip = store.upsertTrip(req.userId, body);
    res.status(201).json({ trip });
  });

  app.post("/api/trips/:id/funds", (req, res) => {
    const body = validate(tripFundsSchema, req, res);
    if (!body) return;
    const trip = store.addTripFunds(req.userId, req.params.id, body.amount);
    if (!trip) return res.status(404).json({ error: "Trip / goal not found." });
    res.json({ trip });
  });

  app.delete("/api/trips/:id", (req, res) => {
    const deleted = store.deleteTrip(req.userId, req.params.id);
    if (!deleted) return res.status(404).json({ error: "Trip / goal not found." });
    res.json({ ok: true, deleted });
  });

  app.post("/api/state/reset", (req, res) => {
    res.json(store.resetSampleData(req.userId));
  });

  app.post("/api/state/month", (req, res) => {
    const ym = String(req.body?.month || "").trim();
    if (!/^\d{4}-\d{2}$/.test(ym)) return res.status(400).json({ error: "Invalid month format (YYYY-MM)." });
    store.setSelectedMonth(req.userId, ym);
    res.json({ ok: true, selectedMonth: ym });
  });

  app.delete("/api/chat", (req, res) => {
    store.clearChatHistory(req.userId);
    res.json({ ok: true });
  });

  /* Gemini AI Endpoints */
  app.post("/api/ai/parse-entry", async (req, res) => {
    const body = validate(parseEntrySchema, req, res);
    if (!body) return;
    try {
      const parsed = await aiClient.parseNaturalEntry(body.text, body.today);
      res.json({ entry: parsed });
    } catch (err) {
      handleAiError(err, res);
    }
  });

  app.post("/api/ai/scan-receipt", async (req, res) => {
    const body = validate(receiptScanSchema, req, res);
    if (!body) return;
    try {
      const receipt = await aiClient.scanReceipt(body.imageBase64, body.mimeType);
      res.json({ receipt });
    } catch (err) {
      handleAiError(err, res);
    }
  });

  app.post("/api/ai/categorize", async (req, res) => {
    const body = validate(categorizeSchema, req, res);
    if (!body) return;
    try {
      const suggestion = await aiClient.suggestCategory(body.title, body.type);
      res.json(suggestion);
    } catch (err) {
      handleAiError(err, res);
    }
  });

  app.post("/api/ai/insights", async (req, res) => {
    const body = validate(insightsSchema, req, res);
    if (!body) return;
    const cacheKey = `${req.userId}:${body.month}:${JSON.stringify(body.summary)}`;
    if (insightsCache.has(cacheKey)) {
      return res.json({ insights: insightsCache.get(cacheKey), cached: true });
    }
    try {
      const result = await aiClient.generateMonthlyInsights(body.month, body.summary);
      insightsCache.set(cacheKey, result.insights);
      res.json({ insights: result.insights, cached: false });
    } catch (err) {
      handleAiError(err, res);
    }
  });

  const chatHandler = async (req, res) => {
    const body = validate(chatSchema, req, res);
    if (!body) return;
    try {
      const reply = await aiClient.chatAssistant(body.message, body.snapshot, {
        store,
        userId: req.userId,
        activeMonth: body.month || body.snapshot?.month,
      });
      res.json(reply);
    } catch (err) {
      handleAiError(err, res);
    }
  };

  app.post("/api/ai/chat", chatHandler);
  app.post("/api/chat", chatHandler);

  /* Serve built Vite frontend (dist/) in production or whenever dist/ exists */
  if (serveStatic && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api")) return next();
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  return app;
}

export function startServer() {
  const port = Number(process.env.PORT) || 8787;
  const store = createSqliteStore(resolveDbPath(process.env.DB_PATH));
  const app = createServerApp({ store });
  const server = app.listen(port, "0.0.0.0", () => {
    console.log(`WealthWise server running on port ${port} (DB: ${store.dbPath})`);
  });
  server.on("error", (err) => {
    if (err?.code === "EADDRINUSE") {
      console.error(
        `[WealthWise API] Port ${port} is already in use (another WealthWise API instance may already be running). Close the existing server or change PORT in fintrack/.env.`
      );
      process.exitCode = 1;
      return;
    }
    console.error("[WealthWise API Error]", err?.message || err);
    process.exitCode = 1;
  });
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startServer();
}
