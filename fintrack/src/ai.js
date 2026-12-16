/* WealthWise Frontend API & AI Client (includes X-User-Id isolation header) */

const USER_ID_KEY = "wealthwise.activeUserId";

export function generateGuestId() {
  return `u_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function getActiveUserId() {
  try {
    let id = localStorage.getItem(USER_ID_KEY);
    if (!id) {
      id = generateGuestId();
      localStorage.setItem(USER_ID_KEY, id);
    }
    return id;
  } catch {
    return "guest_default";
  }
}

export function setActiveUserId(id) {
  try {
    localStorage.setItem(USER_ID_KEY, String(id));
  } catch { /* ignore */ }
}

async function apiJson(url, method = "GET", body = null) {
  const headers = { "X-User-Id": getActiveUserId() };
  if (body !== null) headers["Content-Type"] = "application/json";

  const res = await fetch(url, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.code = data.code || "HTTP_ERROR";
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function fetchAiHealth() {
  try {
    return await apiJson("/api/health", "GET");
  } catch {
    return { ok: false, aiConfigured: false };
  }
}

export function fetchProfiles() {
  return apiJson("/api/profiles", "GET");
}

export function createOrLoadProfile(payload) {
  return apiJson("/api/profiles", "POST", payload);
}

export function verifyProfilePin(id, pin) {
  return apiJson("/api/profiles/verify", "POST", { id, pin });
}

export function fetchServerState() {
  return apiJson("/api/state", "GET");
}

export function syncServerRequest(url, method, body = null) {
  return apiJson(url, method, body).catch(() => null);
}

export function parseNaturalEntry(text, today) {
  return apiJson("/api/ai/parse-entry", "POST", { text, today });
}

export function scanReceiptImage(imageBase64, mimeType) {
  return apiJson("/api/ai/scan-receipt", "POST", { imageBase64, mimeType });
}

export function suggestCategoryAI(title, type) {
  return apiJson("/api/ai/categorize", "POST", { title, type });
}

export function fetchMonthlyAiInsights(month, summary) {
  return apiJson("/api/ai/insights", "POST", { month, summary });
}

export function askWealthWiseChat(message, snapshot, month) {
  return apiJson("/api/ai/chat", "POST", { message, snapshot, month });
}
