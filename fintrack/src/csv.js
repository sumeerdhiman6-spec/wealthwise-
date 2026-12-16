/* WealthWise CSV Import & Export powered by PapaParse */
import Papa from "papaparse";
import { validateTransaction } from "./logic.js";

export function exportTransactionsCSV(list, filename) {
  const rows = list.map((t) => ({
    Date: t.date,
    Type: t.type,
    Category: t.category,
    Description: t.title,
    Amount: t.amount,
    Recurring: t.recurring ? "yes" : "no",
  }));
  const csv = Papa.unparse(rows);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function parseTransactionsCSV(csvText) {
  const parsed = Papa.parse(String(csvText || ""), {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim().toLowerCase(),
  });
  const imported = [];
  let skipped = 0;

  for (const row of parsed.data || []) {
    const candidate = {
      date: String(row.date || "").trim(),
      type: String(row.type || "expense").trim().toLowerCase(),
      category: String(row.category || "Other").trim(),
      title: String(row.description || row.title || "").trim(),
      amount: Number(String(row.amount || "").replace(/[^0-9.-]/g, "")),
      recurring: /^(yes|true|1)$/i.test(String(row.recurring || "")),
    };
    const res = validateTransaction(candidate);
    if (res.valid) imported.push(candidate);
    else skipped++;
  }
  return { imported, skipped };
}
