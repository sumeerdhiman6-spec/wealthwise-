/* WealthWise Unified Entry Point (exports createServerApp for serverless; calls startServer locally) */
import path from "path";
import { fileURLToPath } from "url";
import { createServerApp, startServer } from "./server/index.js";

export { createServerApp, startServer };

if (process.env.VERCEL !== "1" && process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startServer();
}
