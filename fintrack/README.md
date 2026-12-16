# WealthWise (`fintrack/`)

Developed by **Sumeer Dhiman** — AI-powered personal finance tracker built with **Vite**, **Three.js**, **GSAP**, **Chart.js**, **Dexie (IndexedDB)**, **Express**, **Node SQLite**, and **Google Gemini AI**.

---

## Setup & Running Locally

> **Recommended:** From the parent workspace (`FinTrack_project/`), simply run **`npm start`** or double-click **`start-wealthwise.bat`**.

Or run directly inside `fintrack/`:

1. **Install dependencies** (requires **Node.js v22.5+**):
   ```bash
   npm install
   ```
2. **Create `.env` from template** (never commit secrets):
   ```bash
   copy .env.example .env
   ```
   Set `GEMINI_API_KEY` inside `.env` with a valid Google AI Studio key if you want Gemini AI features enabled.
3. **Start Frontend + Backend together**:
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:8080`
   - Backend API: `http://127.0.0.1:8787`
4. **Verify tests & production build**:
   ```bash
   npm test
   npm run build
   ```

---

## Folder Organization

- `src/` — Active Vite frontend (`main.js`, `robot3d.js`, `coin3d.js`, `charts.js`, `logic.js`, `db.js`, `ai.js`, `csv.js`, `pdf.js`, `style.css`)
- `server/` — Express backend, SQLite store (`store.js`), Zod schemas (`schemas.js`), and Gemini service (`gemini.js`)
- `api/index.js` — Vercel serverless entry point (paired with `vercel.json`)
- `tests/*.mjs` — Active automated test suites (`logic.test.mjs`, `api.test.mjs`)
- `.env.example` — Safe template documenting all required/optional environment variables

---

## AI Key Behavior

- Without a valid `GEMINI_API_KEY`, core wealth tracking, budgets, goals, charts, CSV/PDF exports, local/SQLite persistence, cursor/button reactions, and the 3D robot work offline/locally, while `/api/health` reports `"aiConfigured": false` and AI endpoints return `503 NO_API_KEY`.
- With a valid `GEMINI_API_KEY`, Gemini powers AI Chat, Natural-Language Entry, Receipt Scanner, AI Auto-Categorize, and AI Monthly Insights.
