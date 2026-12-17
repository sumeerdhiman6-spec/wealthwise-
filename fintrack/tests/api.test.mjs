import assert from "assert";
import fs from "fs";
import os from "os";
import path from "path";
import http from "http";
import { createServerApp } from "../server/index.js";
import { createSqliteStore } from "../server/store.js";
import { createGeminiClient, executeToolCall } from "../server/gemini.js";

async function run() {
  const tmpDb = path.join(os.tmpdir(), `wealthwise-api-test-${Date.now()}.db`);
  const store = createSqliteStore(tmpDb);

  const mockAi = {
    isConfigured: () => true,
    model: "gemini-3.5-flash-lite-mock",
    async parseNaturalEntry(text) {
      return { type: "expense", title: "Pizza", amount: 250, category: "Food", date: "2026-12-16", raw: text };
    },
    async scanReceipt() {
      return { type: "expense", title: "Fresh Mart", amount: 640, category: "Food", date: "2026-12-16" };
    },
    async suggestCategory() {
      return { category: "Food", reason: "Meal expense" };
    },
    async generateMonthlyInsights() {
      return { insights: ["Food spend is ₹500.", "Savings rate is 75%."] };
    },
    async chatAssistant() {
      return { answer: "You spent ₹500 on Food.", highlights: ["Balance: ₹1,500"], actions: [], uiActions: [], stateChanged: false };
    },
  };

  const app = createServerApp({ aiClient: mockAi, store, serveStatic: false });
  const server = await new Promise((resolve) => {
    const s = http.createServer(app);
    s.listen(0, "127.0.0.1", () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  let passed = 0;

  async function test(name, fn) {
    await fn();
    passed++;
    console.log("PASS  " + name);
  }

  try {
    await test("A1 New user starts completely empty (zero demo numbers)", async () => {
      const s = await fetch(`${base}/api/state`, { headers: { "X-User-Id": "person_a" } }).then((r) => r.json());
      assert.strictEqual(s.tx.length, 0);
      assert.deepStrictEqual(s.budgets, {});
      assert.strictEqual(s.goals.length, 0);
    });

    await test("A2 Per-user SQLite isolation between Person A and Person B", async () => {
      const hA = { "Content-Type": "application/json", "X-User-Id": "person_a" };
      const hB = { "Content-Type": "application/json", "X-User-Id": "person_b" };

      await fetch(`${base}/api/transactions`, {
        method: "POST",
        headers: hA,
        body: JSON.stringify({ type: "income", title: "Salary", amount: 2000, category: "Salary", date: "2026-12-17" }),
      });
      await fetch(`${base}/api/transactions`, {
        method: "POST",
        headers: hA,
        body: JSON.stringify({ type: "expense", title: "Lunch", amount: 500, category: "Food", date: "2026-12-17" }),
      });

      const stateA = await fetch(`${base}/api/state`, { headers: hA }).then((r) => r.json());
      assert.strictEqual(stateA.tx.length, 2);

      const stateB = await fetch(`${base}/api/state`, { headers: hB }).then((r) => r.json());
      assert.strictEqual(stateB.tx.length, 0);
      assert.deepStrictEqual(stateB.budgets, {});
    });

    await test("A3 Zod validation rejects invalid payloads", async () => {
      const res = await fetch(`${base}/api/ai/parse-entry`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-User-Id": "person_a" },
        body: JSON.stringify({ text: "" }),
      });
      assert.strictEqual(res.status, 400);
    });

    await test("A4 /api/state/reset optionally loads sample data only for requesting user", async () => {
      const resetB = await fetch(`${base}/api/state/reset`, {
        method: "POST",
        headers: { "X-User-Id": "person_b" },
      }).then((r) => r.json());
      assert.ok(resetB.tx.length >= 10);

      const stateA = await fetch(`${base}/api/state`, { headers: { "X-User-Id": "person_a" } }).then((r) => r.json());
      assert.strictEqual(stateA.tx.length, 2);
    });

    await test("A5 executeToolCall respects userId isolation and proactive budget warnings", () => {
      const curMonth = new Date().toISOString().slice(0, 7);
      executeToolCall("update_budget", { category: "Food", new_limit: 1000 }, { store, activeMonth: curMonth, userId: "person_tool" });
      const addRes = executeToolCall(
        "add_transaction",
        { type: "expense", description: "Dinner", amount: 900, category: "Food", date: `${curMonth}-15` },
        { store, activeMonth: curMonth, userId: "person_tool" }
      );
      assert.strictEqual(addRes.ok, true);
      assert.ok(addRes.result.proactiveHint && addRes.result.proactiveHint.includes("90%"));
      const delRes = executeToolCall("delete_transaction", { query_or_id: "last" }, { store, activeMonth: curMonth, userId: "person_tool" });
      assert.strictEqual(delRes.result.deleted.title, "Dinner");
      assert.strictEqual(store.getState("person_a").tx.length, 2);
    });

    await test("A6 Vercel serverless entry (VERCEL=1) handles /api/health and /api/chat without app.listen()", async () => {
      const prevVercel = process.env.VERCEL;
      process.env.VERCEL = "1";
      let vercelServer = null;
      try {
        const { default: vercelApp } = await import("../api/index.js");
        assert.strictEqual(typeof vercelApp, "function");
        vercelServer = http.createServer(vercelApp);
        await new Promise((resolve) => vercelServer.listen(0, "127.0.0.1", resolve));
        const { port: vPort } = vercelServer.address();
        const vBase = `http://127.0.0.1:${vPort}`;

        const health = await fetch(`${vBase}/api/health`).then((r) => r.json());
        assert.strictEqual(health.ok, true);

        const chatRes = await fetch(`${vBase}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-User-Id": "vercel_test_user" },
          body: JSON.stringify({ question: "" }),
        });
        assert.strictEqual(chatRes.status, 400);
        const chatBody = await chatRes.json();
        assert.ok(chatBody.error);
      } finally {
        if (vercelServer) vercelServer.close();
        if (prevVercel === undefined) delete process.env.VERCEL;
        else process.env.VERCEL = prevVercel;
      }
    });

    await test("A7 createGeminiClient never claims AI works when GEMINI_API_KEY is missing or placeholder", async () => {
      const noKeyClient = createGeminiClient({ GEMINI_API_KEY: "your_gemini_api_key_here" });
      assert.strictEqual(noKeyClient.isConfigured(), false);
      const unconfApp = createServerApp({ aiClient: noKeyClient, store, serveStatic: false });
      const unconfSrv = http.createServer(unconfApp);
      await new Promise((resolve) => unconfSrv.listen(0, "127.0.0.1", resolve));
      try {
        const uBase = `http://127.0.0.1:${unconfSrv.address().port}`;
        const h = await fetch(`${uBase}/api/health`).then((r) => r.json());
        assert.strictEqual(h.aiConfigured, false);
        const chatRes = await fetch(`${uBase}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-User-Id": "nokey_user" },
          body: JSON.stringify({ message: "hi" }),
        });
        assert.strictEqual(chatRes.status, 503);
        const errBody = await chatRes.json();
        assert.strictEqual(errBody.code, "NO_API_KEY");
      } finally {
        unconfSrv.close();
      }
    });

    await test("A8 Trip / Goal Countdown Planner CRUD & AI set_trip_goal tool work per-user", async () => {
      const postTrip = await fetch(`${base}/api/trips`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-User-Id": "trip_user_1" },
        body: JSON.stringify({ name: "Shimla Trip", budget: 12000, saved: 2000, targetDate: "2026-12-25", targetTime: "06:00" }),
      });
      assert.strictEqual(postTrip.status, 201);
      const { trip } = await postTrip.json();
      assert.strictEqual(trip.name, "Shimla Trip");

      const funded = await fetch(`${base}/api/trips/${trip.id}/funds`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-User-Id": "trip_user_1" },
        body: JSON.stringify({ amount: 1500 }),
      }).then((r) => r.json());
      assert.strictEqual(funded.trip.saved, 3500);

      const otherState = await fetch(`${base}/api/state`, { headers: { "X-User-Id": "trip_user_2" } }).then((r) => r.json());
      assert.strictEqual(otherState.trips.length, 0);

      const aiTrip = executeToolCall(
        "set_trip_goal",
        { name: "Manali Trip", target_budget: 15000, departure_date: "2026-12-25", departure_time: "06:00" },
        { store, userId: "trip_user_2" }
      );
      assert.strictEqual(aiTrip.ok, true);
      assert.strictEqual(aiTrip.uiAction.type, "set_trip_goal");
      assert.strictEqual(store.getState("trip_user_2").trips[0].budget, 15000);
    });

    console.log(`\n${passed} per-user isolation & API integration tests passed`);
  } finally {
    server.close();
    store.close();
    try { fs.unlinkSync(tmpDb); } catch {}
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
