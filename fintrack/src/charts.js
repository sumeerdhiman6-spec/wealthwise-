/* WealthWise Interactive Charts powered by Chart.js (supports clean ₹0 empty state) */
import {
  Chart,
  DoughnutController,
  BarController,
  ArcElement,
  BarElement,
  CategoryScale,
  LinearScale,
  Tooltip,
} from "chart.js";
import { formatINR } from "./logic.js";

Chart.register(DoughnutController, BarController, ArcElement, BarElement, CategoryScale, LinearScale, Tooltip);

export const CHART_COLORS = ["#6366f1", "#10b981", "#22d3ee", "#f59e0b", "#f43f5e", "#a855f7", "#ec4899", "#64748b"];

let donutChart = null;
let barChart = null;

export function destroyCharts() {
  if (donutChart) { donutChart.destroy(); donutChart = null; }
  if (barChart) { barChart.destroy(); barChart = null; }
}

export function renderDonutChart({
  canvas,
  data,
  selectedCategory,
  onSelectCategory,
  onHoverCategory,
  reducedMotion,
}) {
  if (!canvas) return;
  if (donutChart) {
    donutChart.destroy();
    donutChart = null;
  }

  const isEmpty = !data || !data.length;
  const labels = isEmpty ? ["Empty"] : data.map((d) => d.category);
  const values = isEmpty ? [1] : data.map((d) => d.amount);
  const bgColors = isEmpty
    ? ["rgba(148, 163, 184, 0.22)"]
    : data.map((d, i) => {
        const base = CHART_COLORS[i % CHART_COLORS.length];
        if (!selectedCategory || selectedCategory === d.category) return base;
        return base + "44";
      });
  const offsets = isEmpty ? [0] : data.map((d) => (selectedCategory === d.category ? 10 : 0));

  donutChart = new Chart(canvas, {
    type: "doughnut",
    data: {
      labels,
      datasets: [
        {
          data: values,
          backgroundColor: bgColors,
          borderWidth: 0,
          hoverOffset: isEmpty ? 0 : 10,
          offset: offsets,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "66%",
      animation: reducedMotion ? false : { duration: 600, easing: "easeOutQuart" },
      plugins: {
        legend: { display: false },
        tooltip: {
          enabled: !isEmpty,
          backgroundColor: "rgba(15, 23, 42, 0.92)",
          borderColor: "rgba(148, 163, 184, 0.35)",
          borderWidth: 1,
          padding: 10,
          callbacks: {
            label(ctx) {
              const item = data[ctx.dataIndex];
              if (!item) return "";
              return ` ${item.category}: ${formatINR(item.amount)} (${item.pct}% · ${item.count} ${item.count === 1 ? "entry" : "entries"})`;
            },
          },
        },
      },
      onClick(_evt, elements) {
        if (isEmpty || !elements.length) return;
        const cat = labels[elements[0].index];
        onSelectCategory(cat);
      },
      onHover(evt, elements) {
        if (evt?.native?.target) {
          evt.native.target.style.cursor = !isEmpty && elements.length ? "pointer" : "default";
        }
        const cat = !isEmpty && elements.length ? labels[elements[0].index] : null;
        if (onHoverCategory) onHoverCategory(cat);
      },
    },
  });
}

export function renderBarChart({
  canvas,
  series,
  onSelectMonth,
  onHoverMonth,
  reducedMotion,
}) {
  if (!canvas) return;
  if (barChart) {
    barChart.destroy();
    barChart = null;
  }

  const mutedColor = getComputedStyle(document.documentElement).getPropertyValue("--muted").trim() || "#94a3b8";
  const gridColor = "rgba(148, 163, 184, 0.14)";
  const hasAnyValues = series.some((s) => s.income > 0 || s.expense > 0);

  barChart = new Chart(canvas, {
    type: "bar",
    data: {
      labels: series.map((s) => s.label),
      datasets: [
        {
          label: "Income",
          data: series.map((s) => s.income),
          backgroundColor: "#10b981",
          borderRadius: 6,
          barPercentage: 0.72,
          categoryPercentage: 0.68,
        },
        {
          label: "Expenses",
          data: series.map((s) => s.expense),
          backgroundColor: "#f43f5e",
          borderRadius: 6,
          barPercentage: 0.72,
          categoryPercentage: 0.68,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: reducedMotion ? false : { duration: 600, easing: "easeOutQuart" },
      interaction: { mode: "index", intersect: false },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: mutedColor, font: { size: 11 } },
        },
        y: {
          beginAtZero: true,
          suggestedMax: hasAnyValues ? undefined : 1000,
          grid: { color: gridColor },
          ticks: {
            color: mutedColor,
            font: { size: 11 },
            callback: (v) => (v >= 1000 ? "₹" + Math.round(v / 1000) + "k" : "₹" + v),
          },
        },
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "rgba(15, 23, 42, 0.92)",
          borderColor: "rgba(148, 163, 184, 0.35)",
          borderWidth: 1,
          padding: 10,
          callbacks: {
            title(items) {
              const idx = items[0]?.dataIndex ?? 0;
              return series[idx]?.fullLabel || "";
            },
            label(ctx) {
              return ` ${ctx.dataset.label}: ${formatINR(ctx.parsed.y)}`;
            },
            afterBody(items) {
              const idx = items[0]?.dataIndex ?? 0;
              const s = series[idx];
              if (!s) return "";
              const net = s.income - s.expense;
              return `Net Savings: ${net >= 0 ? "+" : ""}${formatINR(net)}`;
            },
          },
        },
      },
      onClick(_evt, elements) {
        if (!elements.length) return;
        const item = series[elements[0].index];
        if (item && onSelectMonth) onSelectMonth(item.month);
      },
      onHover(evt, elements) {
        if (evt?.native?.target) {
          evt.native.target.style.cursor = elements.length ? "pointer" : "default";
        }
        const item = elements.length ? series[elements[0].index] : null;
        if (onHoverMonth) onHoverMonth(item);
      },
    },
  });
}
