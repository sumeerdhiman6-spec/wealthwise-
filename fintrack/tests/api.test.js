const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const { createSqliteStore } = require("../db/sqliteStore");
const { createApp } = require("../server");

async function run() {
  const tmpDb = path.join(os.tmpdir(), `wealthwise-test-${Date.now()}.db`);
  const store = createSqliteStore(tmpDb);
  const app = createApp(store, "test-jwt-secret");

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
    await test("A1 health & GSAP vendor bundle", async () => {
      const h = await fetch(`${base}/api/health`).then((r) => r.json());
      assert.strictEqual(h.ok, true);
      assert.strictEqual(h.driver, "sqlite");
      const gsapRes = await fetch(`${base}/vendor/gsap.min.js`);
      assert.strictEqual(gsapRes.status, 200);
    });

    let guestToken;
    await test("A2 Demo Guest Sync creates user, seeds DB, and returns JWT", async () => {
      const res = await fetch(`${base}/api/auth/guest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guestKey: "demo_test_1" }),
      });
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.ok(data.token);
      assert.ok(Array.isArray(data.tx) && data.tx.length >= 10);
      assert.ok(data.budgets && data.budgets.Food);
      assert.ok(Array.isArray(data.goals) && data.goals.length === 3);
      guestToken = data.token;
    });

    let createdTxId;
    await test("A3 POST, PUT, DELETE /api/transactions persist to SQLite", async () => {
      const postRes = await fetch(`${base}/api/transactions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${guestToken}` },
        body: JSON.stringify({ type: "expense", title: "Cloud DB Lunch", amount: 5000, category: "Food", date: "2026-12-17" }),
      });
      assert.strictEqual(postRes.status, 201);
      const created = (await postRes.json()).transaction;
      createdTxId = created.id;

      const putRes = await fetch(`${base}/api/transactions/${createdTxId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${guestToken}` },
        body: JSON.stringify({ type: "expense", title: "Updated Lunch", amount: 3500, category: "Food", date: "2026-12-17" }),
      });
      assert.strictEqual(putRes.status, 200);
      assert.strictEqual((await putRes.json()).transaction.amount, 3500);

      const dash = await fetch(`${base}/api/dashboard`, { headers: { Authorization: `Bearer ${guestToken}` } }).then((r) => r.json());
      assert.ok(dash.tx.some((t) => t.id === createdTxId && t.title === "Updated Lunch"));

      const delRes = await fetch(`${base}/api/transactions/${createdTxId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${guestToken}` },
      });
      assert.strictEqual(delRes.status, 200);
    });

    await test("A4 PUT /api/budgets & POST /api/goals + funds persist", async () => {
      const bRes = await fetch(`${base}/api/budgets`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${guestToken}` },
        body: JSON.stringify({ budgets: { Food: 9000, Transport: 3000 } }),
      });
      assert.strictEqual(bRes.status, 200);
      assert.strictEqual((await bRes.json()).budgets.Food, 9000);

      const gRes = await fetch(`${base}/api/goals`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${guestToken}` },
        body: JSON.stringify({ name: "Bike Fund", target: 60000, saved: 10000 }),
      });
      assert.strictEqual(gRes.status, 201);
      const goal = (await gRes.json()).goal;

      const fRes = await fetch(`${base}/api/goals/${goal.id}/funds`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${guestToken}` },
        body: JSON.stringify({ amount: 5000 }),
      });
      assert.strictEqual(fRes.status, 200);
      assert.strictEqual((await fRes.json()).goal.saved, 15000);
    });

    await test("A5 register and login with JWT", async () => {
      const reg = await fetch(`${base}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Sumeer Dhiman", email: "sumeer@example.com", password: "password123" }),
      });
      assert.strictEqual(reg.status, 201);
      const login = await fetch(`${base}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "sumeer@example.com", password: "password123" }),
      });
      assert.strictEqual(login.status, 200);
      const loginData = await login.json();
      assert.strictEqual(loginData.user.name, "Sumeer Dhiman");
      assert.ok(loginData.token);
    });

    console.log(`\n${passed} API integration tests passed`);
  } finally {
    server.close();
    store.close();
    try { fs.unlinkSync(tmpDb); } catch (e) { /* ignore */ }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
