/* WealthWise Unified Launcher — verifies env, handles already-running ports safely, installs deps, and starts Vite + Express */
import fs from "fs";
import net from "net";
import path from "path";
import { spawn, spawnSync } from "child_process";
import { fileURLToPath } from "url";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.join(rootDir, "fintrack");
const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
const envFile = path.join(appDir, ".env");
const rootEnvFile = path.join(rootDir, ".env");
const envExample = path.join(appDir, ".env.example");
const isWin = process.platform === "win32";

function checkNodeVersion() {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 5)) {
    console.error(`[WealthWise] Node.js v22.5+ is required for node:sqlite (found v${process.versions.node}).`);
    process.exit(1);
  }
}

function readConfiguredPort() {
  const activeEnv = fs.existsSync(envFile) ? envFile : fs.existsSync(rootEnvFile) ? rootEnvFile : null;
  if (activeEnv) {
    const raw = fs.readFileSync(activeEnv, "utf8");
    const m = raw.match(/^\s*PORT\s*=\s*(\d+)\s*$/m);
    if (m) return Number(m[1]) || 8787;
  }
  return Number(process.env.PORT) || 8787;
}

function ensureEnvFile() {
  const activeEnv = fs.existsSync(envFile) ? envFile : fs.existsSync(rootEnvFile) ? rootEnvFile : null;
  if (!activeEnv && fs.existsSync(envExample)) {
    fs.copyFileSync(envExample, envFile);
    console.log("[WealthWise] Created fintrack/.env from fintrack/.env.example.");
    console.log("[WealthWise] Add your GEMINI_API_KEY in fintrack/.env to enable Gemini AI features.");
    return;
  }
  const target = activeEnv || envFile;
  if (fs.existsSync(target)) {
    const raw = fs.readFileSync(target, "utf8");
    const match = raw.match(/^\s*GEMINI_API_KEY\s*=\s*(.+)\s*$/m);
    const val = (match?.[1] || "").trim();
    if (!val || val.length < 12 || /^(your_|replace_|changeme|<)/i.test(val)) {
      console.log("[WealthWise] Note: GEMINI_API_KEY is not set in .env yet — AI endpoints will return 503 until configured.");
    } else {
      console.log("[WealthWise] Environment loaded (.env detected with GEMINI_API_KEY configured).");
    }
  }
}

function runNpmSync(args) {
  return isWin
    ? spawnSync("cmd.exe", ["/d", "/s", "/c", npmCmd, ...args], { stdio: "inherit" })
    : spawnSync(npmCmd, args, { stdio: "inherit" });
}

function spawnNpm(args) {
  return isWin
    ? spawn("cmd.exe", ["/d", "/s", "/c", npmCmd, ...args], { stdio: "inherit" })
    : spawn(npmCmd, args, { stdio: "inherit" });
}

function ensureDependencies() {
  if (!fs.existsSync(path.join(appDir, "node_modules"))) {
    console.log("[WealthWise] Installing dependencies in fintrack/...");
    const res = runNpmSync(["--prefix", appDir, "install"]);
    if (res.status !== 0) process.exit(res.status || 1);
  }
}

function isPortInUse(port, host = "127.0.0.1") {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host });
    socket.setTimeout(600);
    socket.on("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.on("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.on("error", () => resolve(false));
  });
}

async function isWealthWiseApiRunning(port) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 900);
    const res = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return false;
    const data = await res.json().catch(() => null);
    return Boolean(data?.ok && String(data?.app || "").includes("WealthWise"));
  } catch {
    return false;
  }
}

async function main() {
  checkNodeVersion();
  ensureEnvFile();
  ensureDependencies();

  const apiPort = readConfiguredPort();
  const webPort = 8080;
  const webBusy = (await isPortInUse(webPort, "127.0.0.1")) || (await isPortInUse(webPort, "::1"));
  const apiBusy = await isPortInUse(apiPort, "127.0.0.1");

  if (apiBusy && webBusy && (await isWealthWiseApiRunning(apiPort))) {
    console.log(`[WealthWise] Already running cleanly at http://localhost:${webPort}/ and http://127.0.0.1:${apiPort}/api/health.`);
    console.log("[WealthWise] Open http://localhost:8080/ in your browser — no duplicate server needed.");
    process.exit(0);
  }

  if (apiBusy || webBusy) {
    console.error(
      `[WealthWise] Port conflict detected (${webBusy ? `port ${webPort} is in use` : ""}${webBusy && apiBusy ? " and " : ""}${apiBusy ? `port ${apiPort} is in use` : ""}).`
    );
    console.error("[WealthWise] Close the process using that port (e.g. 'taskkill /F /IM node.exe' on Windows) and retry.");
    process.exit(1);
  }

  console.log(`[WealthWise] Starting Frontend (http://localhost:${webPort}) & Backend (http://127.0.0.1:${apiPort})...`);
  const child = spawnNpm(["--prefix", appDir, "run", "dev"]);
  for (const sig of ["SIGINT", "SIGTERM"]) {
    process.on(sig, () => child.kill(sig));
  }
  child.on("exit", (code) => process.exit(code ?? 0));
}

main();
