import {
  kestrelBriefingSchema, kestrelDraftReviewSchema, kestrelSessionViewSchema,
  type KestrelOrders, type KestrelSessionView, type V2StandingIntent,
} from "@brass-ledger/shared";

const url = "/api/kestrel";
const path = (id: string) => "/sessions/" + encodeURIComponent(id);
export class CampaignRequestError extends Error {
  constructor(readonly code: string, message: string) { super(message); }
}

async function request<T>(endpoint: string, parser: { parse: (body: unknown) => T }, body?: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url + endpoint, {
      signal, cache: "no-store",
      ...(body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new CampaignRequestError("offline", "The campaign server is out of reach. Reconnect and try again.");
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok && typeof payload?.error === "string" && typeof payload?.code === "string") {
    throw new CampaignRequestError(payload.code, payload.error);
  }
  if (response.ok) {
    try { return parser.parse(payload); } catch { /* A mismatched server must not leave an actionable draft. */ }
  }
  throw new CampaignRequestError("unavailable", "The server could not return a valid briefing. Reload and try again.");
}

export const api = {
  briefing: () => request("/briefing", kestrelBriefingSchema),
  start: (intent: V2StandingIntent) => request("/sessions", kestrelSessionViewSchema, { intent }),
  resume: (id: string) => request(path(id), kestrelSessionViewSchema),
  review: (id: string, draft: KestrelOrders, signal: AbortSignal) =>
    request(path(id) + "/review", kestrelDraftReviewSchema, draft, signal),
  issue: (id: string, draft: KestrelOrders) => request(path(id) + "/orders", kestrelSessionViewSchema, draft),
  export: (id: string) => url + path(id) + "/export",
  async replay(file: File) {
    if (file.size > 512 * 1024) throw new Error("Choose a Kestrel replay under 512 KB.");
    let archive: unknown;
    try { archive = JSON.parse(await file.text()); }
    catch { throw new Error("This file could not be read as a Kestrel replay."); }
    return request("/replays", kestrelSessionViewSchema, archive);
  },
};

export type Screen = "cover" | "direction" | "orders" | "reveal" | "outcome" | "debrief";
export type Bookmark = { id: string; revision: number; title: string; turn: number; finished: boolean; time: number };
const bookmarksKey = "brass-ledger:kestrel:bookmarks";
const currentKey = "brass-ledger:kestrel:tab";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// Only local resume pointers and labels live in the browser. Never save a game state or orders here.
export function bookmarks(): Bookmark[] {
  try {
    const records: unknown = JSON.parse(localStorage.getItem(bookmarksKey) ?? "[]");
    if (Array.isArray(records)) return records.filter((item) => item && typeof item.id === "string" && uuid.test(item.id)
      && typeof item.title === "string" && Number.isSafeInteger(item.revision) && typeof item.finished === "boolean"
      && Number.isInteger(item.turn) && Number.isFinite(item.time) && !Number.isNaN(new Date(item.time).getTime()));
  } catch { /* The game remains playable without storage access. */ }
  return [];
}

export function remember(view: KestrelSessionView, title: string) {
  const turn = view.play.windows.at(-1)!.cycle;
  const bookmark: Bookmark = { id: view.id, revision: view.play.revision, turn, title, finished: !!view.play.debrief, time: Date.now() };
  const next = [bookmark, ...bookmarks().filter((row) => row.id !== view.id)];
  try {
    localStorage.setItem(bookmarksKey, JSON.stringify(next));
    return true;
  } catch { return false; }
}

export function rememberTab(view: KestrelSessionView | null, screen: Screen) {
  try {
    if (!view) sessionStorage.removeItem(currentKey);
    else sessionStorage.setItem(currentKey, JSON.stringify({ id: view.id, revision: view.play.revision, screen }));
  } catch { /* Browsers may disable session storage. */ }
}

export function currentTab(): { id: string; revision: number; screen: Screen } | null {
  try {
    const row = JSON.parse(sessionStorage.getItem(currentKey) ?? "null");
    if (typeof row?.id === "string" && uuid.test(row.id) && Number.isSafeInteger(row.revision)
      && ["orders", "reveal", "outcome", "debrief"].includes(row.screen)) return row;
  } catch { /* Ignore damaged local pointers. */ }
  return null;
}
