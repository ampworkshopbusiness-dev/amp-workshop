import { applyPatches, readPath, writePath, type Leaf, type Patches } from "../data/content";

/**
 * Client half of the dev pipeline.
 *
 * Two stores, deliberately separate. `live` is what visitors see (KV, served by
 * the Pages Function); `draft` is the working set in this browser only. Editing
 * applies to the in-memory content graph immediately so the change is visible
 * while you walk the site, and nothing reaches the network until Publish.
 */

const K = {
  draft: "amp.dev.draft",
  undo: "amp.dev.undo",
  unlocked: "amp.dev.unlocked",
  live: "amp.dev.live",
  /** Bundled values, captured before the published overlay was applied. */
  bundled: "amp.dev.bundled",
  /** Page comments made from the live site. Owner working data, never served. */
  notes: "amp.dev.notes",
};

/**
 * Keys this build no longer uses, cleared on boot.
 *
 * `amp.dev.token` held the deploy token in plain `localStorage`, which is readable by any
 * script on the page and never expired. Signing in now returns a short-lived httpOnly
 * cookie the page cannot read, so nothing replaces it - and a browser that still holds the
 * old copy has to lose it, or the whole point is undone one visit at a time.
 */
const LEGACY_KEYS = ["amp.dev.token"];

/** Named in a handoff document, so it has to come from here rather than be retyped. */
export const STORE_KEYS = K;

export interface LiveDoc {
  v: 1;
  patches: Patches;
  rev: number;
  updatedAt: number | null;
}

export interface Revision {
  rev: number;
  at: number;
  note: string;
  count: number;
}

export interface Task {
  id: string;
  at: number;
  title: string;
  detail: string;
  page: string;
  status: "open" | "done";
}

const hasStorage = typeof localStorage !== "undefined";

function read<T>(key: string, fallback: T): T {
  if (!hasStorage) return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  if (!hasStorage) return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Quota or private mode: the working set stays in memory for this session.
  }
}

/* ---------------------------------------------------------------- draft */

export function getDraft(): Patches {
  return read<Patches>(K.draft, {});
}

export function setDraft(patches: Patches) {
  write(K.draft, patches);
}

/**
 * Re-applies staged-but-unpublished edits while the panel is unlocked.
 *
 * Without this, a draft only shows on the page it was typed on: a reload, or a tap
 * to another route from the phone's address bar, and the site snaps back to the
 * published text while the draft list still says otherwise. Going the other way -
 * letting a draft leak to visitors - is not possible, since the overlay a visitor
 * reads comes from the store and this only ever touches this browser's copy.
 */
export function applyDraft(): number {
  if (!isUnlocked()) return 0;
  const draft = getDraft();
  const paths = Object.keys(draft);
  if (!paths.length) return 0;
  applyPatches(draft);
  return paths.length;
}

/**
 * One edit, applied to the running graph and staged.
 *
 * The previous value is pushed onto the undo stack first, which is why this is the
 * only way to change content from the panel - a bare `writePath` would preview a
 * change that no undo could take back.
 */
export function stageEdit(path: string, value: Leaf): { ok: boolean; previous?: Leaf } {
  const previous = readPath(path);
  if (previous === undefined) return { ok: false };
  if (!writePath(path, value)) return { ok: false };
  const stack = read<{ path: string; from: Leaf; to: Leaf }[]>(K.undo, []);
  stack.push({ path, from: previous, to: value });
  write(K.undo, stack.slice(-100));
  const draft = { ...getDraft(), [path]: value };
  // Editing back to the bundled value removes the entry rather than shipping a no-op.
  if (previous === value) delete draft[path];
  setDraft(draft);
  bump();
  return { ok: true, previous };
}

export function undoEdit(): string | null {
  const stack = read<{ path: string; from: Leaf; to: Leaf }[]>(K.undo, []);
  const last = stack.pop();
  if (!last) return null;
  write(K.undo, stack);
  writePath(last.path, last.from);
  const draft = getDraft();
  delete draft[last.path];
  setDraft(draft);
  bump();
  return last.path;
}

export function undoDepth(): number {
  return read<{ path: string }[]>(K.undo, []).length;
}

export function dropDraft() {
  setDraft({});
}

/* ---------------------------------------------------------------- live */

/** Bumped so open pages re-read the mutated graph without a full reload. */
export function bump() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("amp:content"));
}

export async function fetchLive(timeoutMs = 1500): Promise<LiveDoc> {
  if (typeof fetch === "undefined") return { v: 1, patches: {}, rev: 0, updatedAt: null };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch("/api/content", { signal: ctrl.signal, headers: { accept: "application/json" } });
    if (!res.ok) return { v: 1, patches: {}, rev: 0, updatedAt: null };
    const doc = (await res.json()) as LiveDoc;
    if (!doc || typeof doc.patches !== "object" || doc.patches === null) {
      return { v: 1, patches: {}, rev: 0, updatedAt: null };
    }
    return { v: 1, patches: doc.patches, rev: doc.rev ?? 0, updatedAt: doc.updatedAt ?? null };
  } catch {
    return { v: 1, patches: {}, rev: 0, updatedAt: null };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Puts the previous page's published values on screen synchronously, before React
 * mounts, so a visitor moving between pages never sees edited text flip back to the
 * bundled wording and then forward again once the network answers.
 */
export function applyCached(): void {
  if (typeof window === "undefined") return;
  try {
    const raw = sessionStorage.getItem(K.live);
    if (!raw) return;
    const doc = JSON.parse(raw) as LiveDoc;
    if (!doc || typeof doc.patches !== "object" || doc.patches === null) return;
    applyPatches(doc.patches);
    bump();
  } catch {
    // A truncated cache from a quota collision just means the bundle's own text
    // shows for a few hundred milliseconds, which is what an empty store does.
  }
}

/**
 * Fetches the published overlay and swaps it in. Runs after mount, never before:
 * a KV round trip must not sit between a tap on a search result and first paint.
 *
 * It also records the value each patched leaf had *before* the overlay went on.
 * That is the only way the panel can offer "revert this to what the code says"
 * after the fact, which matters because the overlay and the repo drift by design:
 * edits publish here first and get folded into the source files later.
 */
export async function loadLiveContent(): Promise<{ applied: number; rejected: string[] }> {
  if (typeof window === "undefined") return { applied: 0, rejected: [] };
  const doc = await fetchLive();
  const paths = Object.keys(doc.patches);
  const bundled = read<Record<string, Leaf>>(K.bundled, {});
  for (const path of paths) {
    if (path in bundled) continue;
    const value = readPath(path);
    if (value !== undefined) bundled[path] = value;
  }
  write(K.bundled, bundled);
  const rejected = applyPatches(doc.patches);
  // Last word goes to the draft: a fetch landing while the owner is mid-edit must not
  // republish an old value over the one they are typing right now.
  applyDraft();
  // Cached whole, empty included: an edit deleted from the live document has to
  // disappear on the next page too, not linger from the last visit's copy.
  // Session storage, not local - a tab reopened days later should re-read the store
  // rather than paint a snapshot of what the site said then.
  try {
    sessionStorage.setItem(K.live, JSON.stringify(doc));
  } catch {
    // Over quota or unavailable: the overlay still applies for this page.
  }
  return { applied: paths.length - rejected.length, rejected };
}

/** The value the deployed code holds, or undefined if this session never patched it. */
export function bundledValue(path: string): Leaf | undefined {
  return read<Record<string, Leaf>>(K.bundled, {})[path];
}

/** Puts one leaf back to the code's value and drops it from the draft. */
export function revertToBundled(path: string): boolean {
  const value = bundledValue(path);
  if (value === undefined) return false;
  if (!writePath(path, value)) return false;
  const draft = getDraft();
  delete draft[path];
  setDraft(draft);
  bump();
  return true;
}

/** Shown in the nav so an owner knows the page they are looking at is not the bundle. */
export function liveBadge(): string {
  if (!hasStorage) return "";
  try {
    const raw = sessionStorage.getItem(K.live);
    if (!raw) return "";
    const doc = JSON.parse(raw) as LiveDoc;
    const count = Object.keys(doc.patches ?? {}).length;
    return count > 0 ? `live r${doc.rev} · ${count} published ${count === 1 ? "edit" : "edits"}` : "live r0 · bundle";
  } catch {
    return "";
  }
}

/* ---------------------------------------------------------------- session */

export function isUnlocked(): boolean {
  if (typeof sessionStorage === "undefined") return false;
  return sessionStorage.getItem(K.unlocked) === "1";
}

export function unlock(ok: boolean) {
  if (typeof sessionStorage === "undefined") return;
  if (ok) sessionStorage.setItem(K.unlocked, "1");
  else sessionStorage.removeItem(K.unlocked);
  // The header reads the flag rather than importing this module (see Layout), so it
  // needs to be told the answer changed instead of finding out on the next page load.
  window.dispatchEvent(new Event("amp:dev"));
}

export interface SessionStatus {
  signedIn: boolean;
  /** "required" once the server has a Turnstile secret, so the gate can say so honestly. */
  captcha: "required" | "not-configured";
  expiresAt: number | null;
}

export interface SignInResult {
  ok: boolean;
  captcha: "required" | "not-configured";
  expiresAt: number | null;
}

/** Wipes the credential this build no longer keeps in reach of page scripts. */
export function clearLegacyKeys() {
  if (!hasStorage) return;
  for (const key of LEGACY_KEYS) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* Private mode: there is nothing there to steal either. */
    }
  }
}

/**
 * Asks the server whether the session cookie it issued is still valid.
 *
 * The local `unlocked` flag decides which screen to paint; this decides whether writes
 * will actually work, and it is the only answer that means anything, since the cookie is
 * httpOnly and expiring.
 *
 * `status: null` means the question could not be asked - the functions are not deployed, or
 * the dev server answered with the app shell for `/api/*`. That is deliberately not the same
 * as "signed out": under `npm run dev` the panel still edits, previews and undoes locally,
 * and `error` carries the reason so the screen can say so instead of locking anyone out.
 */
export async function sessionStatus(): Promise<{ status: SessionStatus | null; error: string }> {
  try {
    return { status: await call<SessionStatus>("/api/session"), error: "" };
  } catch (e) {
    return { status: null, error: e instanceof Error ? e.message : "Could not reach the server." };
  }
}

export async function panelSignIn(passcode: string, turnstile: string): Promise<SignInResult> {
  return call<SignInResult>("/api/session", {
    method: "POST",
    body: JSON.stringify({ passcode, turnstile: turnstile || undefined }),
  });
}

export async function panelSignOut(): Promise<void> {
  try {
    await call<{ ok: boolean }>("/api/session", { method: "POST", body: JSON.stringify({ action: "logout" }) });
  } catch {
    /* The cookie is 12 hours and scoped to /api; a failed clear still dies on its own. */
  }
  unlock(false);
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    credentials: "same-origin",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  let body: unknown = null;
  let parsed = !text;
  try {
    body = text ? JSON.parse(text) : null;
    parsed = true;
  } catch {
    body = { error: text.slice(0, 200) };
  }
  if (!res.ok) {
    const msg = (body as { error?: string } | null)?.error ?? `Request failed (${res.status})`;
    throw new Error(msg);
  }
  /*
   * A 200 that isn't JSON means something is answering instead of the function - the
   * `npm run dev` server falls back to index.html for `/api/*`. Treating that as a
   * success handed callers a `{ error: "<!doctype html…" }` object where an array was
   * expected, which reads as a crash further away than the actual problem.
   */
  if (!parsed || body === null) {
    throw new Error(`${path} answered with no JSON. The functions only run under \`npm run serve\` or on the deployed site.`);
  }
  return body as T;
}

export function publish(patches: Patches, note: string): Promise<LiveDoc> {
  return call<LiveDoc>("/api/content", { method: "PUT", body: JSON.stringify({ patches, note }) });
}

export function rollback(rev: number): Promise<LiveDoc> {
  return call<LiveDoc>("/api/history", { method: "POST", body: JSON.stringify({ rev }) });
}

export function listHistory(): Promise<Revision[]> {
  return call<Revision[]>("/api/history");
}

export function listTasks(): Promise<Task[]> {
  return call<Task[]>("/api/tasks");
}

export function saveTask(task: Omit<Task, "id" | "at">): Promise<Task[]> {
  return call<Task[]>("/api/tasks", { method: "POST", body: JSON.stringify(task) });
}

export function updateTask(id: string, patch: Partial<Task>): Promise<Task[]> {
  return call<Task[]>("/api/tasks", { method: "PATCH", body: JSON.stringify({ id, ...patch }) });
}

export function deleteTask(id: string): Promise<Task[]> {
  return call<Task[]>(`/api/tasks?id=${encodeURIComponent(id)}`, { method: "DELETE" });
}

/* ------------------------------------------------------------------ *
 * Reader suggestions about the site (functions/api/suggestions.ts)
 * ------------------------------------------------------------------ */
export interface Suggestion {
  id: string;
  at: number;
  kind: string;
  /** Filled in by the server so the panel can print the readable label. */
  kindLabel?: string;
  page: string;
  text: string;
  email: string;
  status: "new" | "kept" | "done";
}

export function listSuggestions(): Promise<Suggestion[]> {
  return call<Suggestion[]>("/api/suggestions");
}

export function updateSuggestion(id: string, status: Suggestion["status"]): Promise<Suggestion[]> {
  return call<Suggestion[]>("/api/suggestions", {
    method: "PATCH",
    body: JSON.stringify({ id, status }),
  });
}

export function deleteSuggestion(id: string): Promise<Suggestion[]> {
  return call<Suggestion[]>(`/api/suggestions?id=${encodeURIComponent(id)}`, { method: "DELETE" });
}

/* ------------------------------------------------------------------ *
 * Reviews left by customers (functions/api/reviews.ts)
 *
 * Held for approval. Nothing submitted here is on the site until the owner
 * decides to publish it, so this panel is the only place these words can be
 * read - there is no public list to fall back on.
 * ------------------------------------------------------------------ */
export interface Review {
  id: string;
  at: number;
  name: string;
  /** 1 to 5, validated server-side. */
  rating: number;
  text: string;
  /** The bike or job, when the reviewer volunteered it. */
  subject: string;
  email: string;
  status: "new" | "kept" | "done";
}

export function listReviews(): Promise<Review[]> {
  return call<Review[]>("/api/reviews");
}

export function updateReview(id: string, status: Review["status"]): Promise<Review[]> {
  return call<Review[]>("/api/reviews", {
    method: "PATCH",
    body: JSON.stringify({ id, status }),
  });
}

export function deleteReview(id: string): Promise<Review[]> {
  return call<Review[]>(`/api/reviews?id=${encodeURIComponent(id)}`, { method: "DELETE" });
}

/* ------------------------------------------------------------------ *
 * Customer inbox - the shop side of the reader's saved bike (functions/api/inbox.ts)
 * ------------------------------------------------------------------ */
export interface InboxMessage {
  id: string;
  at: number;
  from: "them" | "shop";
  text: string;
}

export interface InboxSummary {
  code: string;
  updatedAt: number;
  email: string;
  place: string;
  labs: string[];
  messages: number;
  awaiting: number;
  lastFrom: string;
  preview: string;
}

export interface InboxThread {
  code: string;
  createdAt: number;
  updatedAt: number;
  bike: Record<string, Record<string, string | number | boolean>>;
  contact: { email: string; place: string };
  thread: InboxMessage[];
  seenAt: number;
}

export function listInbox(): Promise<InboxSummary[]> {
  return call<InboxSummary[]>("/api/inbox");
}

export function readInbox(code: string): Promise<InboxThread> {
  return call<InboxThread>(`/api/inbox?code=${encodeURIComponent(code)}`);
}

export function replyInbox(code: string, reply: string): Promise<{ ok: boolean; at: number }> {
  return call<{ ok: boolean; at: number }>("/api/inbox", {
    method: "POST",
    body: JSON.stringify({ code, reply }),
  });
}

export function markInboxRead(code: string): Promise<InboxSummary> {
  return call<InboxSummary>("/api/inbox", { method: "PATCH", body: JSON.stringify({ code }) });
}

/* ------------------------------------------------------------------ *
 * The Log tab - views, checkout attempts, paid members and leads
 * (functions/api/log.ts)
 * ------------------------------------------------------------------ */

export interface LogCount {
  name: string;
  count: number;
}

export interface LogDay {
  day: string;
  views: number;
  parts: number;
  starts: number;
}

export interface LogCheckout {
  id: string;
  at: number;
  plan: string;
  status: "opened" | "paid";
  email?: string;
  amount?: number;
  currency?: string;
  sub?: string;
  paidAt?: number;
  expiresAt?: number;
}

export interface LogSubscription {
  id: string;
  email: string;
  plan: string;
  status: string;
  amount: number;
  currency: string;
  startedAt: number;
  periodEnd: number;
  cancelAtPeriodEnd: boolean;
  updatedAt: number;
}

export interface LogLead {
  id: string;
  at: number;
  contact: string;
  bike: string;
  zip: string;
  message: string;
  page: string;
  /**
   * The rider's own words and whatever the page had already worked out - optional
   * because enquiries stored before this field shipped have none, and the Log must
   * still read them.
   */
  context?: string;
  photo?: boolean;
}

/** Something a rider did that has no list of its own: a new account, a message, a review. */
export interface LogEvent {
  at: number;
  kind: string;
  title: string;
  lines: [string, string][];
}

export interface DevLog {
  configured: boolean;
  now: number;
  stats: {
    days: LogDay[];
    pages: LogCount[];
    parts: LogCount[];
    starts: LogCount[];
    sources: LogCount[];
    totals: { views: number; parts: number; starts: number };
  };
  checkouts: LogCheckout[];
  subs: LogSubscription[];
  leads: LogLead[];
  events?: LogEvent[];
  /** Monthly recurring revenue in the currency's smallest unit, from Stripe's amounts. */
  mrr: number;
}

export function fetchLog(): Promise<DevLog> {
  return call<DevLog>("/api/log");
}

/**
 * Photos go to KV as base64, not to R2.
 *
 * R2 has to be switched on in the dashboard before it can hold anything, and the
 * whole point of this panel is to work from a phone without a trip to the
 * console. A KV value fits 25 MB, and the canvas pass below keeps a shot well
 * under it. Moving to R2 later is a binding change, not a rewrite.
 */
export function uploadDataUrl(data: string, name: string): Promise<{ key: string; url: string; bytes: number }> {
  return call<{ key: string; url: string; bytes: number }>("/api/media", {
    method: "POST",
    body: JSON.stringify({ data, name }),
  });
}

export async function uploadPhoto(file: File): Promise<{ key: string; url: string; bytes: number }> {
  return uploadDataUrl(await shrink(file), file.name);
}

/** Re-encodes to max 1600px / JPEG 0.82 before the upload. */
export function shrink(file: File, max = 1600): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) return reject(new Error("That file isn't an image."));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("This browser can't re-encode the photo."));
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That image could not be read."));
    };
    img.src = url;
  });
}
