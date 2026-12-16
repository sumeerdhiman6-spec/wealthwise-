/* WealthWise Unified Launcher — verifies environment, installs missing deps, and starts Vite + Express */
import fs from "fs";
import path from "path";
import { spawn, spawnSync } from "child_process";
import { fileURLToPath } from "url";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.join(rootDir, "fintrack");
const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
const envFile = path.join(appDir, ".env");
const rootEnvFile = path.join(rootDir, ".env");
const envExample = path.join(appDir, ".env.example");

function checkNodeVersion() {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 5)) {
    console.error(`[WealthWise] Node.js v22.5+ is required for node:sqlite (found v${process.versions.node}).`);
    process.exit(1);
  }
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

const isWin = process.platform === "win32";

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

checkNodeVersion();
ensureEnvFile();
ensureDependencies();

console.log("[WealthWise] Starting Frontend (http://localhost:8080) & Backend (http://127.0.0.1:8787)...");
const child = spawnNpm(["--prefix", appDir, "run", "dev"]);

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => child.kill(sig));
}
child.on("exit", (code) => process.exit(code ?? 0));
