import { useSyncExternalStore } from "react";
import { solve } from "./captcha";

/**
 * The reader's own bike: what they set in the labs, plus their message thread.
 *
 * One immutable `state` object, mirrored into `localStorage` as it changes, because the
 * two things that matter here are that a slider keeps working when the network does not,
 * and that nothing is sent to a server until the reader chooses "Save my bike". Before
 * that choice this is a device-local draft and no request is made at all.
 *
 * The six-character code is the only credential - there are no passwords on this site -
 * so the panel is straight with people about what that means.
 */
export type LabValue = string | number | boolean;
export type LabValues = Record<string, LabValue>;
export type Labs = Record<string, LabValues>;

export interface Message {
  id: string;
  at: number;
  from: "them" | "shop";
  text: string;
}

interface State {
  code: string;
  labs: Labs;
  thread: Message[];
  contact: { email: string; place: string };
  syncing: boolean;
  error: string;
  /** Replies the reader has not seen yet - drives the badge on the message button. */
  unseen: number;
}

/** What the endpoints answer with. Named apart from `State` so the two cannot be confused. */
interface CustomerRec {
  code: string;
  updatedAt: number;
  bike: Labs;
  contact: { email: string; place: string };
  thread: Message[];
  shopRepliedAt: number;
}

const K = {
  code: "amp.bike.code",
  labs: "amp.bike.labs",
  contact: "amp.bike.contact",
  thread: "amp.bike.thread",
  seen: "amp.bike.seen",
};

const hasStore = () => typeof localStorage !== "undefined";

function read<T>(key: string, fallback: T): T {
  if (!hasStore()) return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  if (hasStore()) localStorage.setItem(key, JSON.stringify(value));
}

function drop(key: string) {
  if (hasStore()) localStorage.removeItem(key);
}

const seenAt = () => read<number>(K.seen, 0);

let state: State = {
  code: hasStore() ? (localStorage.getItem(K.code) ?? "") : "",
  labs: read<Labs>(K.labs, {}),
  thread: read<Message[]>(K.thread, []),
  contact: read(K.contact, { email: "", place: "" }),
  syncing: false,
  error: "",
  unseen: 0,
};

const listeners = new Set<() => void>();

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  if (patch.labs) write(K.labs, state.labs);
  if (patch.thread) write(K.thread, state.thread);
  if (patch.contact) write(K.contact, state.contact);
  if (patch.code !== undefined) {
    if (state.code) write(K.code, state.code);
    else drop(K.code);
  }
  listeners.forEach((l) => l());
}

/* ------------------------------------------------------------------ *
 * Requests
 * ------------------------------------------------------------------ */
async function call(path: string, init?: RequestInit): Promise<CustomerRec> {
  const res = await fetch(path, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const data = (await res.json().catch(() => ({}))) as CustomerRec & { error?: string };
  if (!res.ok) throw new Error(data.error || `The server answered ${res.status}.`);
  return data;
}

const body = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({ code: state.code || undefined, bike: state.labs, contact: state.contact, ...extra });

/**
 * Sends the current settings.
 *
 * Debounced because a slider fires on every pixel of movement, and a KV write costs
 * against a daily free allowance - an unsynced draft is still a complete draft.
 */
let timer: ReturnType<typeof setTimeout> | null = null;
function queueSync() {
  if (!state.code) return;
  if (timer) clearTimeout(timer);
  set({ syncing: true });
  timer = setTimeout(() => {
    timer = null;
    void sync();
  }, 1500);
}

async function sync(): Promise<string> {
  if (!state.code) return "";
  set({ syncing: true });
  try {
    const data = await call("/api/customer", { method: "POST", body: body() });
    set({ thread: data.thread, error: "" });
    await countReplies(data.thread);
    return "";
  } catch (e) {
    const error = e instanceof Error ? e.message : "Could not reach the server.";
    set({ error });
    return error;
  } finally {
    set({ syncing: false });
  }
}

/**
 * Counts replies the reader has not seen. The receipt is not sent here - opening a
 * panel should not cost a write, only reading the reply should.
 */
async function countReplies(thread: Message[]) {
  set({ unseen: thread.filter((m) => m.from === "shop" && m.at > seenAt()).length });
}

export async function markRead() {
  const newest = state.thread.length ? Math.max(...state.thread.map((m) => m.at)) : 0;
  if (newest <= seenAt()) {
    set({ unseen: 0 });
    return;
  }
  write(K.seen, newest);
  set({ unseen: 0 });
  if (state.code) {
    try {
      await call("/api/customer", { method: "POST", body: body({ seenAt: newest }) });
    } catch {
      /* A receipt that never lands only means the badge could reappear. */
    }
  }
}

/** First save. The server returns the code; a self-chosen one would be guessable. */
export async function saveBike(message?: string): Promise<{ code: string; error?: string }> {
  set({ syncing: true });
  try {
    /*
     * Only the first save needs the bot check: creating a record is the one thing anyone
     * can do here without already holding something. After that the code is the credential.
     */
    const token = state.code ? undefined : (await solve("save-bike")) || undefined;
    const data = await call("/api/customer", {
      method: "POST",
      body: body({ message: message?.trim() || undefined, turnstile: token }),
    });
    set({ code: data.code, thread: data.thread, error: "" });
    return { code: data.code };
  } catch (e) {
    const error = e instanceof Error ? e.message : "Could not reach the server.";
    set({ error });
    return { code: state.code, error };
  } finally {
    set({ syncing: false });
  }
}

export async function signIn(input: string): Promise<string> {
  const wanted = input.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  if (wanted.length !== 6) return "That code is six characters long.";
  try {
    const data = await call(`/api/customer?code=${wanted}`);
    set({
      code: wanted,
      labs: data.bike ?? {},
      thread: data.thread ?? [],
      contact: data.contact ?? state.contact,
      error: "",
    });
    await countReplies(data.thread ?? []);
    return "";
  } catch (e) {
    return e instanceof Error ? e.message : "Could not reach the server.";
  }
}

/** Drops the credential, keeps the draft on this device in case they come back. */
export function signOut() {
  set({ code: "", unseen: 0 });
}

/**
 * Restores the saved bike and thread that belong to a member's email - the
 * new-computer case. The member cookie carries the address Stripe charged, so the
 * lookup needs nothing from this device.
 */
export async function restoreByEmail(): Promise<{ code: string | null; error?: string }> {
  try {
    const res = await fetch("/api/customer/lookup", {
      credentials: "same-origin",
      headers: { accept: "application/json" },
    });
    const data = (await res.json().catch(() => ({}))) as { code?: string | null; error?: string };
    if (!res.ok) return { code: null, error: data.error || "The lookup did not answer." };
    if (!data.code) return { code: null };
    const err = await signIn(data.code);
    return err ? { code: null, error: err } : { code: data.code };
  } catch {
    return { code: null, error: "Could not reach the server." };
  }
}

/** Links this device's record to the member email so other devices can find it. */
export async function linkEmail(email: string): Promise<string> {
  if (!state.code) return "Nothing is saved on this device yet.";
  const prev = state.contact.email;
  set({ contact: { ...state.contact, email } });
  const err = await sync();
  if (err) {
    set({ contact: { ...state.contact, email: prev } });
    return err;
  }
  return "";
}

export async function sendMessage(text: string): Promise<string> {
  const clean = text.trim();
  if (!clean) return "";
  if (!state.code) {
    const { error } = await saveBike(clean);
    return error ?? "";
  }
  set({ syncing: true });
  try {
    const data = await call("/api/customer", { method: "POST", body: body({ message: clean }) });
    set({ thread: data.thread, error: "" });
    await countReplies(data.thread);
    return "";
  } catch (e) {
    const error = e instanceof Error ? e.message : "Could not reach the server.";
    set({ error });
    return error;
  } finally {
    set({ syncing: false });
  }
}

/** Pulls the record. Runs while the panel is open, not on a timer nobody is watching. */
export async function refresh(): Promise<void> {
  if (!state.code) return;
  try {
    const data = await call(`/api/customer?code=${state.code}`);
    set({ labs: data.bike ?? state.labs, thread: data.thread ?? state.thread, error: "" });
    await countReplies(data.thread ?? []);
  } catch (e) {
    set({ error: e instanceof Error ? e.message : "Could not reach the server." });
  }
}

export async function deleteEverything(): Promise<void> {
  const { code } = state;
  if (code) {
    try {
      /* The code is the only credential here, so the server asks for the bot check. */
      const token = await solve("delete-bike");
      await call(`/api/customer?code=${code}`, {
        method: "DELETE",
        body: JSON.stringify({ turnstile: token || undefined }),
      });
    } catch {
      /* Even if the delete call fails, their copy goes, and the record expires on its own. */
    }
  }
  [K.code, K.labs, K.contact, K.thread, K.seen].forEach(drop);
  set({ code: "", labs: {}, thread: [], contact: { email: "", place: "" }, unseen: 0, error: "" });
}

/* ------------------------------------------------------------------ *
 * React bindings
 * ------------------------------------------------------------------ */
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export function useBike() {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
}

/**
 * A `useState` whose value travels with the reader instead of the page.
 *
 * Same tuple shape on purpose: a lab switches to it by renaming one call, and the
 * settings that get saved are the ones the reader actually moved.
 */
export function useLabField<T>(
  lab: string,
  key: string,
  fallback: T,
): [T, (v: T | ((prev: T) => T)) => void] {
  const labs = useSyncExternalStore(
    subscribe,
    () => state.labs,
    () => state.labs,
  );
  const raw = labs[lab]?.[key];
  const value = (raw === undefined || typeof raw !== typeof fallback ? fallback : raw) as T;

  const setValue = (next: T | ((prev: T) => T)) => {
    const resolved = typeof next === "function" ? (next as (p: T) => T)(value) : next;
    if (Object.is(resolved, value)) return;
    // Anything that is not a primitive is dropped rather than stored: the record crosses
    // a network boundary, and a lab that accidentally sets an object would smuggle
    // structure into it.
    if (!["string", "number", "boolean"].includes(typeof resolved)) return;
    set({ labs: { ...state.labs, [lab]: { ...state.labs[lab], [key]: resolved as LabValue } } });
    queueSync();
  };

  return [value, setValue];
}

/** Saves several of a lab's fields as one change. */
export function useLabFields(lab: string): (fields: Record<string, LabValue>) => void {
  return (fields) => {
    set({ labs: { ...state.labs, [lab]: { ...state.labs[lab], ...fields } } });
    queueSync();
  };
}

export function setContact(next: Partial<State["contact"]>) {
  set({ contact: { ...state.contact, ...next } });
  queueSync();
}
