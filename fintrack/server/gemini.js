/* WealthWise Gemini AI Service with Function Calling Tools (all calls stay server-side) */
import { GoogleGenAI, Type, createPartFromFunctionResponse } from "@google/genai";
import { CATEGORIES } from "./schemas.js";

export class AiServiceError extends Error {
  constructor(message, code = "AI_ERROR", status = 502) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const TOOL_DECLARATIONS = [
  {
    name: "add_transaction",
    description:
      "Add a new expense or income transaction to the user's SQLite database (wealthwise.db) and update the dashboard. Use for requests like 'Add 500 rupees for Food', 'spent 250 on pizza', or '500 rupay khane ke liye'.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        type: { type: Type.STRING, description: "Either 'expense' or 'income'." },
        description: { type: Type.STRING, description: "Short <= 40 char title like 'Lunch' or 'Salary'." },
        amount: { type: Type.NUMBER, description: "Positive numeric amount in INR." },
        category: {
          type: Type.STRING,
          description: `Expense categories: ${CATEGORIES.expense.join(", ")}. Income categories: ${CATEGORIES.income.join(", ")}.`,
        },
        date: { type: Type.STRING, description: "Optional YYYY-MM-DD date; omit or leave empty for today." },
      },
      required: ["type", "description", "amount", "category"],
    },
  },
  {
    name: "delete_transaction",
    description:
      "Delete a matching or most recent transaction from wealthwise.db and recalculate balances. Use for 'Delete last transaction', 'Undo last entry', or 'Remove the last coffee expense'.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query_or_id: {
          type: Type.STRING,
          description: "Transaction ID, keyword like 'coffee' or 'Food', or 'last' to delete the most recent transaction.",
        },
      },
      required: ["query_or_id"],
    },
  },
  {
    name: "update_budget",
    description: "Update a category's monthly budget limit in INR and refresh budget progress bars.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: { type: Type.STRING, description: `Expense category: ${CATEGORIES.expense.join(", ")}.` },
        new_limit: { type: Type.NUMBER, description: "New monthly budget limit in INR (positive number)." },
      },
      required: ["category", "new_limit"],
    },
  },
  {
    name: "switch_month",
    description: "Switch the WealthWise dashboard view to another month (YYYY-MM format).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        month: { type: Type.STRING, description: "Target month in YYYY-MM format, e.g. '2026-11'." },
      },
      required: ["month"],
    },
  },
  {
    name: "export_or_print",
    description: "Export transactions to CSV ('csv') or open formatted print/PDF summary ('print').",
    parameters: {
      type: Type.OBJECT,
      properties: {
        format: { type: Type.STRING, description: "'csv' to download CSV or 'print' to print/save report." },
      },
      required: ["format"],
    },
  },
  {
    name: "set_trip_goal",
    description:
      "Create or schedule a Trip / Goal Countdown Planner entry with target budget, departure date (YYYY-MM-DD), and departure time (HH:MM). Use for prompts like 'Set a trip to Manali on 25 December at 6:00 AM with budget ₹15,000'.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: "Trip or goal title, e.g. 'Manali Trip' or 'Goa Vacation'." },
        target_budget: { type: Type.NUMBER, description: "Target budget in INR (positive number)." },
        departure_date: { type: Type.STRING, description: "Target/departure date in YYYY-MM-DD format." },
        departure_time: { type: Type.STRING, description: "24-hour departure time in HH:MM format, e.g. '06:00'." },
        saved_amount: { type: Type.NUMBER, description: "Optional initial saved amount in INR (defaults to 0)." },
      },
      required: ["name", "target_budget", "departure_date"],
    },
  },
  {
    name: "calculate_and_advise",
    description:
      "Fetch exact live transaction totals, savings rate, category spending, and budget numbers from wealthwise.db to answer financial or affordability questions accurately.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        question: { type: Type.STRING, description: "The user's calculation or affordability question." },
      },
      required: ["question"],
    },
  },
];

function normalizeCategory(type, rawCat) {
  const valid = CATEGORIES[type] || CATEGORIES.expense;
  const match = valid.find((c) => c.toLowerCase() === String(rawCat || "").trim().toLowerCase());
  return match || valid[valid.length - 1];
}

function normalizeMonth(raw, fallbackMonth) {
  const str = String(raw || "").trim();
  if (/^\d{4}-\d{2}$/.test(str)) return str;
  const d = new Date(str);
  if (!Number.isNaN(d.getTime())) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }
  return fallbackMonth;
}

export function executeToolCall(name, args, { store, activeMonth, userId = "guest_default" }) {
  const today = new Date().toISOString().slice(0, 10);
  const currentMonth = activeMonth || today.slice(0, 7);

  if (name === "add_transaction") {
    const type = args?.type === "income" ? "income" : "expense";
    const category = normalizeCategory(type, args?.category);
    const amount = Math.max(1, Number(args?.amount) || 0);
    const title = String(args?.description || category).trim().slice(0, 40);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(args?.date || "")) ? args.date : today;
    const created = store.addTransaction(userId, { type, title, amount, category, date, recurring: false, createdAt: new Date().toISOString() });
    const txMonth = created.date.slice(0, 7);
    const budget = type === "expense" ? store.budgetReportForCategory(userId, category, txMonth) : null;
    const totals = store.calculateTotals(userId, txMonth);
    return {
      ok: true,
      stateChanged: true,
      result: {
        added: created,
        updatedTotals: totals,
        budgetStatus: budget,
        proactiveHint:
          budget && budget.pct >= 100
            ? `${category} budget is now OVER limit at ${budget.pct}% (₹${budget.spent} / ₹${budget.limit}).`
            : budget && budget.pct >= 80
            ? `${category} budget has reached ${budget.pct}% (₹${budget.spent} / ₹${budget.limit}) — consider pausing non-essential ${category} spends.`
            : null,
      },
    };
  }

  if (name === "delete_transaction") {
    const deleted = store.deleteTransactionByQueryOrId(userId, args?.query_or_id || "last");
    if (!deleted) {
      return { ok: false, stateChanged: false, result: { error: "No matching transaction found to delete." } };
    }
    const txMonth = deleted.date.slice(0, 7);
    const budget = deleted.type === "expense" ? store.budgetReportForCategory(userId, deleted.category, txMonth) : null;
    const totals = store.calculateTotals(userId, txMonth);
    return {
      ok: true,
      stateChanged: true,
      result: { deleted, updatedTotals: totals, budgetStatus: budget },
    };
  }

  if (name === "update_budget") {
    const category = normalizeCategory("expense", args?.category);
    const limit = Math.max(0, Number(args?.new_limit) || 0);
    store.updateBudget(userId, category, limit);
    const budget = store.budgetReportForCategory(userId, category, currentMonth);
    return {
      ok: true,
      stateChanged: true,
      result: { category, new_limit: limit, budgetStatus: budget },
    };
  }

  if (name === "switch_month") {
    const ym = normalizeMonth(args?.month, currentMonth);
    store.setSelectedMonth(userId, ym);
    return {
      ok: true,
      stateChanged: true,
      uiAction: { type: "switch_month", month: ym },
      result: { switchedTo: ym },
    };
  }

  if (name === "export_or_print") {
    const format = String(args?.format || "print").toLowerCase() === "csv" ? "csv" : "print";
    return {
      ok: true,
      stateChanged: false,
      uiAction: { type: "export_or_print", format },
      result: { triggered: format },
    };
  }

  if (name === "set_trip_goal") {
    const tripName = String(args?.name || "Planned Trip").trim().slice(0, 50);
    const budget = Math.max(100, Number(args?.target_budget) || 0);
    const saved = Math.max(0, Number(args?.saved_amount) || 0);
    const rawDate = String(args?.departure_date || "").trim();
    const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : today;
    const rawTime = String(args?.departure_time || "06:00").trim();
    const targetTime = /^\d{2}:\d{2}$/.test(rawTime) ? rawTime : "06:00";
    const trip = store.upsertTrip(userId, { name: tripName, budget, saved, targetDate, targetTime });
    const targetDt = new Date(`${trip.targetDate}T${trip.targetTime}:00`);
    const daysLeft = Math.max(1, Math.ceil((targetDt.getTime() - Date.now()) / 86400000));
    const remaining = Math.max(0, trip.budget - trip.saved);
    const dailyNeeded = Math.ceil(remaining / daysLeft);
    return {
      ok: true,
      stateChanged: true,
      uiAction: { type: "set_trip_goal", trip },
      result: { trip, daysLeft, dailyNeeded },
    };
  }

  if (name === "calculate_and_advise") {
    const snapshot = store.getAnalyticsSnapshot(userId, currentMonth);
    return {
      ok: true,
      stateChanged: false,
      result: { question: args?.question || "", liveSnapshot: snapshot },
    };
  }

  return { ok: false, stateChanged: false, result: { error: `Unknown tool: ${name}` } };
}

export function createGeminiClient(env = process.env) {
  const apiKey = (env.GEMINI_API_KEY || "").trim();
  const model = (env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim();
  const isPlaceholder = !apiKey || apiKey.length < 12 || /^(your_|replace_|changeme|<)/i.test(apiKey);

  function ensureClient() {
    if (isPlaceholder) {
      throw new AiServiceError(
        "Gemini API key is missing or placeholder. Set a valid GEMINI_API_KEY in fintrack/.env and restart.",
        "NO_API_KEY",
        503
      );
    }
    return new GoogleGenAI({ apiKey });
  }

  async function callModel(contents, config) {
    const ai = ensureClient();
    try {
      return await ai.models.generateContent({ model, contents, config });
    } catch (err) {
      const msg = String(err?.message || "Gemini API request failed.");
      const status = Number(err?.status) || 502;
      console.error("[WealthWise Gemini Error]", status, msg);
      if (status === 401 || status === 403 || /api key not valid|invalid.*key|permission_denied/i.test(msg)) {
        throw new AiServiceError(
          "Gemini API key was rejected. Check GEMINI_API_KEY in fintrack/.env and restart the server.",
          "INVALID_API_KEY",
          401
        );
      }
      throw new AiServiceError(msg, "AI_UPSTREAM_ERROR", status);
    }
  }

  async function generateJson(contents, systemInstruction) {
    const response = await callModel(contents, {
      systemInstruction,
      responseMimeType: "application/json",
    });
    const raw = (response.text || "").trim();
    try {
      return JSON.parse(raw);
    } catch {
      const cleaned = raw.replace(/^```json\s*/i, "").replace(/```$/, "").trim();
      return JSON.parse(cleaned);
    }
  }

  return {
    isConfigured() {
      return !isPlaceholder;
    },
    model,
    async parseNaturalEntry(text, today) {
      const refDate = today || new Date().toISOString().slice(0, 10);
      const data = await generateJson(
        `Today's date is ${refDate}. Parse this personal finance entry into JSON: "${text}"`,
        `You extract INR personal finance transactions. Return ONLY JSON with keys:
        {"type":"expense"|"income","title":"short <=40 char description","amount":positive_number,"category":"one of ${CATEGORIES.expense.join(",")} for expense or ${CATEGORIES.income.join(",")} for income","date":"YYYY-MM-DD"}.`
      );
      const type = data.type === "income" ? "income" : "expense";
      const category = normalizeCategory(type, data.category);
      return {
        type,
        title: String(data.title || text).trim().slice(0, 40),
        amount: Math.max(1, Number(data.amount) || 0),
        category,
        date: /^\d{4}-\d{2}-\d{2}$/.test(String(data.date || "")) ? data.date : refDate,
      };
    },
    async scanReceipt(imageBase64, mimeType) {
      const base64Data = imageBase64.replace(/^data:[^;]+;base64,/, "");
      const today = new Date().toISOString().slice(0, 10);
      const data = await generateJson(
        [
          { inlineData: { data: base64Data, mimeType } },
          { text: `Extract receipt details. Today's date fallback is ${today}.` },
        ],
        `Extract receipt fields in INR. Return ONLY JSON:
        {"merchant":"short <=40 char store/merchant","amount":positive_number,"date":"YYYY-MM-DD","category":"one of ${CATEGORIES.expense.join(",")}","type":"expense"}.`
      );
      return {
        type: "expense",
        title: String(data.merchant || "Receipt expense").trim().slice(0, 40),
        amount: Math.max(1, Number(data.amount) || 0),
        date: /^\d{4}-\d{2}-\d{2}$/.test(String(data.date || "")) ? data.date : today,
        category: normalizeCategory("expense", data.category),
      };
    },
    async suggestCategory(title, type) {
      const validCats = CATEGORIES[type] || CATEGORIES.expense;
      const data = await generateJson(
        `Transaction description: "${title}", type: "${type}".`,
        `Choose the single best category from [${validCats.join(", ")}]. Return ONLY JSON: {"category":"...","reason":"short 6-word reason"}.`
      );
      return {
        category: normalizeCategory(type, data.category),
        reason: String(data.reason || "Matched by AI"),
      };
    },
    async generateMonthlyInsights(month, summary) {
      const data = await generateJson(
        `Month: ${month}. Summary JSON: ${JSON.stringify(summary)}`,
        `You are a concise Indian personal finance advisor using INR (₹). Return ONLY JSON: {"insights":["3 to 5 crisp, actionable one-sentence insights referencing exact ₹ numbers from the summary"]}.`
      );
      return { insights: Array.isArray(data.insights) ? data.insights.map(String).slice(0, 5) : [] };
    },
    async chatAssistant(message, snapshot, context = {}) {
      const store = context.store;
      const userId = context.userId || "guest_default";
      const activeMonth = context.activeMonth || snapshot?.month || new Date().toISOString().slice(0, 7);
      const today = new Date().toISOString().slice(0, 10);

      /* If no DB store is attached (e.g. unit mock), fallback to single JSON response */
      if (!store) {
        const data = await generateJson(
          `User question: "${message}"\nSummarized financial snapshot: ${JSON.stringify(snapshot || {})}`,
          `You are WealthWise AI, an INR (₹) finance assistant. Return ONLY JSON: {"answer":"concise reply","highlights":["bullet"],"affordability":"ok"|"caution"|"no"|null}.`
        );
        return {
          answer: String(data.answer || "I couldn't generate an answer right now."),
          highlights: Array.isArray(data.highlights) ? data.highlights.map(String).slice(0, 4) : [],
          affordability: data.affordability || null,
          actions: [],
          uiActions: [],
          stateChanged: false,
        };
      }

      const systemInstruction = `You are WealthWise AI, an autonomous controller for a personal finance dashboard (INR ₹).
Today is ${today}. Active dashboard month is ${activeMonth}.
Understand English, Hindi, and Hinglish commands (e.g., "Add 500 rupees for Food", "500 rupay food me add karo", "Remove last coffee", "Print my monthly report").
When the user asks to add, delete, update budgets, set a trip/goal countdown (e.g. "Set a trip to Manali on 25 December at 6:00 AM with budget ₹15,000"), switch months, export/print, or compute affordability/totals, ALWAYS call the matching tool function.
Whenever add_transaction or delete_transaction returns a proactiveHint or budgetStatus >= 80%, proactively warn the user with a practical tip in your response.
Keep your final response concise (1-3 crisp sentences) with exact ₹ figures.`;

      const contents = [
        {
          role: "user",
          parts: [
            {
              text: `User message: "${message}"\nCurrent summary snapshot: ${JSON.stringify(snapshot || store.getAnalyticsSnapshot(userId, activeMonth))}`,
            },
          ],
        },
      ];

      const executedActions = [];
      const uiActions = [];
      let stateChanged = false;
      let currentActiveMonth = activeMonth;

      let response = await callModel(contents, {
        systemInstruction,
        tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
      });

      for (let step = 0; step < 4; step++) {
        const calls = response.functionCalls;
        if (!calls || !calls.length) break;

        if (response.candidates?.[0]?.content) {
          contents.push(response.candidates[0].content);
        }

        const responseParts = [];
        for (const call of calls) {
          const exec = executeToolCall(call.name, call.args || {}, { store, activeMonth: currentActiveMonth, userId });
          if (exec.stateChanged) stateChanged = true;
          if (exec.uiAction) {
            uiActions.push(exec.uiAction);
            if (exec.uiAction.type === "switch_month") currentActiveMonth = exec.uiAction.month;
          }
          executedActions.push({ name: call.name, args: call.args || {}, ok: exec.ok, result: exec.result });
          responseParts.push(createPartFromFunctionResponse(call.id || call.name, call.name, exec.result));
        }

        contents.push({ role: "user", parts: responseParts });
        response = await callModel(contents, {
          systemInstruction,
          tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
        });
      }

      const answerText = (response.text || "").trim() || "Action completed.";
      const highlights = [];
      for (const act of executedActions) {
        if (act.name === "add_transaction" && act.ok) {
          const a = act.result.added;
          highlights.push(`Saved: ${a.type === "income" ? "+" : "-"}₹${a.amount.toLocaleString("en-IN")} (${a.category})`);
          if (act.result.proactiveHint) highlights.push(act.result.proactiveHint);
        } else if (act.name === "delete_transaction" && act.ok) {
          const d = act.result.deleted;
          highlights.push(`Deleted: ${d.title} (₹${d.amount.toLocaleString("en-IN")})`);
        } else if (act.name === "update_budget" && act.ok) {
          highlights.push(`Budget: ${act.result.category} → ₹${act.result.new_limit.toLocaleString("en-IN")}`);
        } else if (act.name === "set_trip_goal" && act.ok) {
          const tr = act.result.trip;
          highlights.push(`Trip set: ${tr.name} · ₹${tr.budget.toLocaleString("en-IN")} (${tr.targetDate} ${tr.targetTime})`);
          highlights.push(`Save ~₹${act.result.dailyNeeded.toLocaleString("en-IN")}/day over ${act.result.daysLeft}d`);
        }
      }

      store.addChatMessage(userId, { role: "user", text: message, highlights: [] });
      store.addChatMessage(userId, { role: "bot", text: answerText, highlights });

      return {
        answer: answerText,
        highlights,
        actions: executedActions,
        uiActions,
        stateChanged,
        state: stateChanged ? store.getState(userId) : null,
      };
    },
  };
}
