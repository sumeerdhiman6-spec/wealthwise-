/* WealthWise Monthly PDF Report powered by jsPDF + jspdf-autotable */
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { formatINR, monthLabel } from "./logic.js";

export function downloadMonthlyPDF({ month, totals, forecast, health, budgets, transactions }) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const label = monthLabel(month);

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 82, "F");
  doc.setTextColor(248, 250, 252);
  doc.setFontSize(20);
  doc.text("WealthWise — Monthly Financial Report", 40, 36);
  doc.setFontSize(11);
  doc.setTextColor(148, 163, 184);
  doc.text(`${label} · Prepared for Sumeer Dhiman`, 40, 58);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(13);
  doc.text("Monthly Summary", 40, 110);

  autoTable(doc, {
    startY: 120,
    head: [["Metric", "Value"]],
    body: [
      ["Total Income", formatINR(totals.income)],
      ["Total Expenses", formatINR(totals.expense)],
      ["Net Balance", formatINR(totals.balance)],
      ["Savings Rate", `${totals.savingsRate}%`],
      ["End-of-Month Forecast", `${formatINR(forecast.projectedExpense)} (${formatINR(forecast.dailyAvg)}/day)`],
      ["Financial Health Score", `${health.score}/100 (${health.label})`],
    ],
    theme: "grid",
    headStyles: { fillColor: [99, 102, 241] },
  });

  if (budgets.length) {
    doc.text("Category Budgets", 40, doc.lastAutoTable.finalY + 26);
    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 34,
      head: [["Category", "Spent", "Budget Limit", "Usage", "Status"]],
      body: budgets.map((b) => [
        b.category,
        formatINR(b.spent),
        formatINR(b.limit),
        `${b.pct}%`,
        b.state === "over" ? "Over budget" : b.state === "warn" ? "Near limit" : "On track",
      ]),
      theme: "striped",
      headStyles: { fillColor: [15, 23, 42] },
    });
  }

  doc.text(`Transactions (${transactions.length})`, 40, doc.lastAutoTable.finalY + 26);
  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 34,
    head: [["Date", "Description", "Category", "Type", "Amount"]],
    body: transactions.map((t) => [
      t.date,
      t.title,
      t.category,
      t.type,
      `${t.type === "income" ? "+" : "-"}${formatINR(t.amount)}`,
    ]),
    theme: "striped",
    headStyles: { fillColor: [79, 70, 229] },
  });

  doc.save(`wealthwise-report-${month}.pdf`);
}
