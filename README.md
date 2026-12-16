# WealthWise — AI-Powered Personal Finance & Wealth Tracker

**Developer:** Sumeer Dhiman

WealthWise is a full-stack personal finance and wealth tracker built with **Vite + Vanilla ES Modules**, **Three.js**, **GSAP**, **Chart.js**, **Dexie (IndexedDB)**, **Express**, **Node SQLite (`node:sqlite`)**, and **Google Gemini AI** (`@google/genai`).

---

## Quick Start (One Command or Double-Click Launcher)

### Prerequisites
- **Node.js v22.5+** (required for built-in `node:sqlite`)
- *(Optional, for AI features)* A valid **Google Gemini API key** from Google AI Studio

### Option 1 — One Terminal Command (Recommended)
From the project root (`FinTrack_project/`):
```bash
npm start
```
*(Or `npm run dev`)*

What `start.mjs` automatically handles:
1. Verifies Node.js version compatibility.
2. Creates `fintrack/.env` from `fintrack/.env.example` if missing (without inventing keys).
3. Installs missing packages in `fintrack/` automatically if `node_modules/` is absent.
4. Launches both **Vite Frontend** (`http://localhost:8080`) and **Express + SQLite API** (`http://127.0.0.1:8787`) together.

### Option 2 — Windows Double-Click Launcher
Double-click [`start-wealthwise.bat`](start-wealthwise.bat) in `FinTrack_project/`. It runs `node start.mjs` and opens `http://localhost:8080` in your browser as soon as the frontend is ready.

---

## Environment Configuration (`.env.example`)

Never commit `.env` or hardcode API keys. Copy [`fintrack/.env.example`](fintrack/.env.example) (or [`.env.example`](.env.example)) to `fintrack/.env`:

```env
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
PORT=8787
DB_PATH=./wealthwise.db
CORS_ORIGIN=http://localhost:8080
NODE_ENV=development
```

- **Without a valid `GEMINI_API_KEY`**: The dashboard, SQLite + IndexedDB persistence, charts, budgets, goals, 3D Balance Coin, 3D AI Robot cursor/button reactions, CSV/PDF exports, and multi-profile isolation all work normally. `/api/health` reports `"aiConfigured": false`, the header pill shows `"SQLite Synced · Key Needed"`, and AI endpoints honestly return HTTP `503 NO_API_KEY`.
- **With a valid `GEMINI_API_KEY`**: Enables Natural-Language AI Fill (`Ctrl+K` / AI bar), Receipt Vision Scan, AI Auto-Categorize, AI Monthly Insights, and the AI Chat Controller with voice input/output and tool calling.

---

## Key Features & Connected Architecture

| Feature | How It Works |
| :--- | :--- |
| **3D AI Robot (`fintrack/src/robot3d.js`)** | Lazy-loaded Three.js companion in the bottom-right AI dock. Its head & eyes track your cursor across the screen, reacts to button hovers/clicks (ripple + nod/celebrate/alert), and changes mood during AI chat thinking, speaking, voice listening, or missing API key. |
| **Cursor & Button Reactions (`fintrack/src/main.js`)** | 3D VanillaTilt cards, radial cursor spotlight glow across panels/cards, magnetic cursor-pull CTAs, and spring click ripples connected directly to the 3D robot. |
| **3D Balance Coin (`fintrack/src/coin3d.js`)** | Interactive Three.js coin on the Balance KPI card reacting to pointer movement. |
| **Backend & SQLite (`fintrack/server/`)** | Express server (`port 8787`) with Zod validation, Helmet, CORS, rate limiting, per-user `X-User-Id` SQLite isolation, and `/api/ai/*` + `/api/chat` Gemini endpoints. |
| **Serverless Vercel Entry (`fintrack/api/index.js`)** | Exports `createServerApp({ serveStatic: false })` without `app.listen()` and falls back to `/tmp/wealthwise.db` / `:memory:` on `VERCEL=1`. |

---

## Useful Commands

Run from `FinTrack_project/`:
- `npm start` / `npm run dev` — Start complete app (Frontend + Backend)
- `npm test` — Run all logic and API integration tests
- `npm run build` — Build production bundle in `fintrack/dist/`
- `npm run server` — Run Express backend only (serves `fintrack/dist/` if built)
