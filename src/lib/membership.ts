import type { PlanId, RenewalConsent } from "../config/membership";

/**
 * Browser half of membership and the anonymous counters.
 *
 * The member endpoints are plain same-origin JSON. The cookie is httpOnly, so nothing
 * here ever holds a credential it could leak - it can only ask the server what the cookie
 * currently entitles this browser to.
 */
export interface MemberStatus {
  active: boolean;
  email?: string;
  plan?: string;
  status?: string;
  expiresAt?: number;
}

export interface MembershipStatus extends MemberStatus {
  configured: boolean;
  /** Whether Google sign-in is wired on this deployment. */
  google?: boolean;
  /** The Google-verified identity on this browser, member or not. Display only. */
  signedInAs?: string;
  signedInName?: string;
  periodEnd: number;
  cancelAtPeriodEnd: boolean;
  canChange: boolean;
  expiresInDays: number;
  cookieDays?: number;
  /** The code that opens the looks and skins in the garage. */
  looksCode?: string;
}

async function jsonCall<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    credentials: "same-origin",
    headers: {
      accept: "application/json",
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!res.ok) {
    const message = (body as { error?: string } | null)?.error ?? `Request failed (${res.status})`;
    throw new Error(message);
  }
  return body as T;
}

/* ------------------------------------------------------------------ checkout */

/** Whether the server has the Stripe secrets, so the page can say so before a tap. */
export async function probeCheckout(): Promise<boolean> {
  try {
    const out = await jsonCall<{ configured?: boolean }>("/api/checkout");
    return out.configured === true;
  } catch {
    return false;
  }
}

export async function startCheckout(
  plan: PlanId,
  turnstile = "",
  consent?: RenewalConsent,
): Promise<string> {
  const out = await jsonCall<{ url?: string }>("/api/checkout", {
    method: "POST",
    body: JSON.stringify({ plan, turnstile: turnstile || undefined, consent }),
  });
  if (!out.url) throw new Error("Stripe did not return a checkout page.");
  return out.url;
}

/* --------------------------------------------------------------- entitlement */

/**
 * A non-secret hint that this browser had a membership, used only to avoid flashing
 * the paywall on a guide while the real cookie check is in flight. It proves nothing:
 * the server never reads it, and clearing it changes nothing a visitor could not
 * change already.
 */
const HINT_KEY = "amp.member";

export function memberHint(): boolean {
  try {
    return typeof window !== "undefined" && localStorage.getItem(HINT_KEY) === "1";
  } catch {
    return false;
  }
}

function setMemberHint(on: boolean) {
  try {
    if (on) localStorage.setItem(HINT_KEY, "1");
    else localStorage.removeItem(HINT_KEY);
  } catch {
    /* Private mode can refuse storage; the cookie still decides access. */
  }
}

let memberCache: { at: number; value: MemberStatus } | null = null;

/** Cached for a minute: a guide can mount several gates and each asks the same question. */
export async function fetchMember(force = false): Promise<MemberStatus> {
  if (!force && memberCache && Date.now() - memberCache.at < 60_000) return memberCache.value;
  let value: MemberStatus = { active: false };
  try {
    const next = await jsonCall<MemberStatus | null>("/api/entitlement");
    /* A 200 that is not the JSON we expect (a host that answers unknown paths with the
       HTML shell, a proxy error page) must read as signed out, not as a null member:
       every caller reads `member.active` and a null there takes the page down. */
    if (next && typeof next.active === "boolean") {
      value = next;
      setMemberHint(value.active);
    }
  } catch {
    /* Signed out is the safe answer when the endpoint cannot be reached. */
  }
  memberCache = { at: Date.now(), value };
  return value;
}

export function invalidateMember() {
  memberCache = null;
}

/** Confirms a return trip from Stripe and mints the member cookie server-side. */
export async function confirmCheckout(sessionId: string): Promise<MemberStatus> {
  const next = await jsonCall<MemberStatus | null>(
    `/api/entitlement?session_id=${encodeURIComponent(sessionId)}`,
  );
  const value: MemberStatus = next && typeof next.active === "boolean" ? next : { active: false };
  memberCache = { at: Date.now(), value };
  setMemberHint(value.active);
  return value;
}

export async function forgetMember(): Promise<void> {
  try {
    await jsonCall<{ ok: boolean }>("/api/entitlement", { method: "DELETE" });
  } catch {
    /* A failed clear still dies when the cookie expires. */
  }
  setMemberHint(false);
  invalidateMember();
}

/* ------------------------------------------------------------------- account */

export async function fetchMembership(): Promise<MembershipStatus> {
  const value = await jsonCall<MembershipStatus>("/api/membership");
  setMemberHint(value.active);
  return value;
}

export async function memberAction(
  action: "cancel" | "resume" | "change",
  plan?: PlanId,
): Promise<MembershipStatus> {
  const value = await jsonCall<MembershipStatus>("/api/membership", {
    method: "POST",
    body: JSON.stringify({ action, plan }),
  });
  setMemberHint(value.active);
  invalidateMember();
  return value;
}

/* ------------------------------------------------------------------ counters */

const day = () => new Date().toISOString().slice(0, 10);

/** One beacon per browser per day is enough for "how many people", and spares KV writes. */
function firstToday(scope: string): boolean {
  try {
    const key = `amp.count.${scope}.${day()}`;
    if (localStorage.getItem(key)) return false;
    localStorage.setItem(key, "1");
    return true;
  } catch {
    return true;
  }
}

function beacon(body: Record<string, string>) {
  const payload = JSON.stringify(body);
  try {
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const blob = new Blob([payload], { type: "application/json" });
      if (navigator.sendBeacon("/api/track", blob)) return;
    }
  } catch {
    /* Fall through to fetch. */
  }
  try {
    void fetch("/api/track", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* Counting is best-effort; never let it block a click. */
  }
}

export function trackView(path: string) {
  if (!firstToday(`view:${path}`)) return;
  /* ?utm_source=facebook & friends: one source name per visitor per day, counted only. */
  let source = "";
  try {
    source = new URLSearchParams(window.location.search).get("utm_source") ?? "";
  } catch {
    /* A malformed address bar is not a reason to lose the view. */
  }
  beacon({ kind: "view", path, ...(source ? { source } : {}) });
}

export function trackPartsClick(name: string) {
  if (!firstToday(`parts:${name}`)) return;
  beacon({ kind: "parts", name });
}

export function trackLeadStart(path: string) {
  if (!firstToday(`lead:${path}`)) return;
  beacon({ kind: "lead_start", path });
}
