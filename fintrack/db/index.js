/* WealthWise unified database factory (SQLite default, MongoDB/MERN ready) */
"use strict";

const path = require("path");
const { createSqliteStore } = require("./sqliteStore");
const { createMongoStore } = require("./mongoStore");

async function initStore(options = {}) {
  const driver = (options.driver || process.env.DB_DRIVER || "sqlite").toLowerCase();
  if (driver === "mongodb") {
    const uri = options.mongoUri || process.env.MONGODB_URI;
    if (!uri) throw new Error("MONGODB_URI is required when DB_DRIVER=mongodb.");
    return createMongoStore(uri);
  }
  const dbPath = options.sqlitePath || process.env.SQLITE_PATH || path.join(__dirname, "..", "wealthwise.db");
  return createSqliteStore(dbPath);
}

module.exports = { initStore };
