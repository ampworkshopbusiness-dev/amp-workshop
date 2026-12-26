import { EVENT_PREFIX, mailConfigured, throttle, type Env } from "./lib";
import { sendMail } from "./mail";

/** Alerts in a day. Gmail lets the relay send about a hundred emails, and customers' own come first. */
const DAY_LIMIT = 40;
/** Rows written to the list in a day, so a flood cannot use up the store. */
const EVENT_LIMIT = 200;
const EVENT_TTL_S = 180 * 86_400;

const flat = (v: string, max: number) => v.replace(/\s+/g, " ").trim().slice(0, max);
const safe = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** What an alert says: a subject, then label and value lines. Empty values are left out. */
export function alertMail(origin: string, title: string, lines: [string, string][]): { subject: string; text: string; html: string } {
  const kept = lines.map(([k, v]) => [k, flat(v, 500)] as const).filter(([, v]) => v);
  const log = `${origin}/dev`;
  const rows = kept.map(([k, v]) => `<p style="margin:0 0 8px;font:15px/1.5 sans-serif"><b>${safe(k)}:</b> ${safe(v)}</p>`).join("");
  return {
    subject: `Amp Workshop: ${flat(title, 90)}`,
    text: [flat(title, 200), "", ...kept.map(([k, v]) => `${k}: ${v}`), "", `Open the panel: ${log}`].join("\n"),
    html: `<h2 style="margin:0 0 12px;font:700 20px sans-serif">${safe(flat(title, 200))}</h2>${rows}<p style="margin:16px 0 0;font:15px sans-serif"><a href="${safe(log)}">Open the panel</a></p>`,
  };
}

interface Visit {
  env: Env;
  request: Request;
  waitUntil: (job: Promise<unknown>) => void;
}

/** What kind of thing happened. `""` already has a record of its own (a checkout, a request, a membership). */
export type EventKind = "signup" | "message" | "bike" | "suggestion" | "review" | "paid" | "trouble" | "";

export interface OwnerEvent {
  at: number;
  kind: EventKind;
  title: string;
  lines: [string, string][];
}

/** Writes one row for the panel. Keys count down, so the newest comes first when they are listed. */
async function record(env: Env, kind: EventKind, title: string, lines: [string, string][]): Promise<void> {
  if (!(await throttle(env, "events", EVENT_LIMIT, 86_400)).allowed) return;
  const event: OwnerEvent = {
    at: Date.now(),
    kind,
    title: flat(title, 120),
    lines: lines.map(([k, v]) => [k, flat(v, 300)] as [string, string]).filter(([, v]) => v),
  };
  const key = `${EVENT_PREFIX}${String(9_999_999_999_999 - event.at)}:${crypto.randomUUID().slice(0, 8)}`;
  await env.AMP_DEV.put(key, JSON.stringify(event), { expirationTtl: EVENT_TTL_S });
}

/**
 * Tells the owner that a real person did something: a row in the panel, and an email. The email goes to the first address in OWNER_EMAILS,
 * after the visitor has their answer, and a failed alert never fails what they were doing.
 */
export function tellOwner(visit: Visit, kind: EventKind, title: string, lines: [string, string][] = []): void {
  const { env } = visit;
  /* Kept even when email is off, so the panel never misses anyone. */
  if (kind) visit.waitUntil(record(env, kind, title, lines).catch(() => undefined));
  const to = (env.OWNER_EMAILS ?? "").split(/[\s,]+/).find(Boolean);
  if (!to || !mailConfigured(env)) return;
  const mail = { to, ...alertMail(new URL(visit.request.url).origin, title, lines) };
  const send = async () => {
    if (!(await throttle(env, "alerts", DAY_LIMIT, 86_400)).allowed) return;
    if (!(await sendMail(env, mail))) await sendMail(env, mail);
  };
  visit.waitUntil(send().catch(() => undefined));
}
