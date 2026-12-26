import {
  CHECKOUT_PREFIX,
  EVENT_PREFIX,
  LEAD_PREFIX,
  STATS_PREFIX,
  SUB_PREFIX,
  allowed,
  checkoutConfigured,
  denied,
  json,
  noToken,
  type Env,
} from "../lib";
import type { OwnerEvent } from "../alert";

/**
 * The owner's read of everything the public side wrote down.
 *
 * One authenticated GET rather than six endpoints, because the panel asks once when the
 * Log tab opens and a solo shop does not need a query language. The lists are small:
 * page-view days (one key per day), checkout attempts and subscriptions (Stripe sets the
 * pace), and repair enquiries (capped at 180 days). All of them are read with a prefix
 * scan, which is the same trade the inbox makes.
 *
 * The monetary figures are deliberately derived from what Stripe actually charged, not
 * from the page copy. If a price is changed in the repo and the Stripe Price does not
 * follow, the Log shows the real charge and the mismatch becomes visible.
 */
interface Day {
  v?: Record<string, number>;
  p?: Record<string, number>;
  s?: Record<string, number>;
  u?: Record<string, number>;
}

interface Checkout {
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

interface Subscription {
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

interface Lead {
  id: string;
  at: number;
  contact: string;
  bike: string;
  zip: string;
  message: string;
  page: string;
  /** Written by `/api/lead`; a lead stored before it existed simply has none. */
  context?: string;
}

async function scan<T>(env: Env, prefix: string): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.AMP_DEV.list({ prefix, limit: 1000, cursor });
    for (const key of page.keys) {
      const raw = await env.AMP_DEV.get(key.name, "text");
      if (!raw) continue;
      try {
        out.push(JSON.parse(raw) as T);
      } catch {
        /* One corrupt row must not blank the tab. */
      }
    }
    cursor = page.cursor;
  } while (cursor);
  return out;
}

const sum = (values: number[]) => values.reduce((n, v) => n + v, 0);

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DEV_TOKEN) return noToken();
  if (!(await allowed(request, env))) return denied();

  const listed = await env.AMP_DEV.list({ prefix: STATS_PREFIX, limit: 1000 });
  /* The key carries the date; the record does not repeat it. */
  const dayRows = await Promise.all(
    listed.keys.map(async (key) => {
      const raw = await env.AMP_DEV.get(key.name, "text");
      let record: Day = {};
      if (raw) {
        try {
          record = JSON.parse(raw) as Day;
        } catch {
          /* One corrupt day must not blank the tab. */
        }
      }
      return { day: key.name.slice(STATS_PREFIX.length), ...record };
    }),
  );

  const checkouts = (await scan<Checkout>(env, CHECKOUT_PREFIX)).sort((a, b) => b.at - a.at);
  const subscriptions = (await scan<Subscription>(env, SUB_PREFIX)).sort(
    (a, b) => b.updatedAt - a.updatedAt,
  );
  const leads = (await scan<Lead>(env, LEAD_PREFIX)).sort((a, b) => b.at - a.at);

  /* Keys count down, so the first page is the newest. */
  const newest = await env.AMP_DEV.list({ prefix: EVENT_PREFIX, limit: 150 });
  const events = (
    await Promise.all(
      newest.keys.map(async (key) => {
        try {
          return JSON.parse((await env.AMP_DEV.get(key.name, "text")) ?? "null") as OwnerEvent | null;
        } catch {
          return null;
        }
      }),
    )
  ).filter((e): e is OwnerEvent => e !== null);

  const draw = (record: Record<string, number> | undefined) =>
    Object.entries(record ?? {})
      .filter(([, n]) => typeof n === "number" && n > 0)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);

  const pages: Record<string, number> = {};
  const parts: Record<string, number> = {};
  const starts: Record<string, number> = {};
  const sources: Record<string, number> = {};
  for (const row of dayRows) {
    for (const [path, n] of Object.entries(row.v ?? {})) pages[path] = (pages[path] ?? 0) + n;
    for (const [name, n] of Object.entries(row.p ?? {})) parts[name] = (parts[name] ?? 0) + n;
    for (const [path, n] of Object.entries(row.s ?? {})) starts[path] = (starts[path] ?? 0) + n;
    for (const [name, n] of Object.entries(row.u ?? {})) sources[name] = (sources[name] ?? 0) + n;
  }

  /* Newest 30 days, with the quiet ones kept as zeroes so the chart has a shape. */
  const byDay = new Map<string, Day>();
  for (const row of dayRows) byDay.set(row.day, row);
  const today = new Date();
  const last30 = Array.from({ length: 30 }, (_, i) => {
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() - (29 - i));
    const key = date.toISOString().slice(0, 10);
    const record = byDay.get(key);
    return {
      day: key,
      views: sum(Object.values(record?.v ?? {})),
      parts: sum(Object.values(record?.p ?? {})),
      starts: sum(Object.values(record?.s ?? {})),
    };
  });

  const active = subscriptions.filter((s) => s.status === "active" || s.status === "trialing");
  const mrr = sum(
    active.map((s) => {
      const amount = typeof s.amount === "number" ? s.amount : 0;
      return s.plan === "yearly" ? Math.round(amount / 12) : amount;
    }),
  );

  return json(
    {
      configured: checkoutConfigured(env),
      now: Date.now(),
      stats: {
        days: last30,
        pages: draw(pages).slice(0, 40),
        parts: draw(parts).slice(0, 40),
        starts: draw(starts).slice(0, 40),
        sources: draw(sources).slice(0, 20),
        totals: {
          views: sum(last30.map((d) => d.views)),
          parts: sum(last30.map((d) => d.parts)),
          starts: sum(last30.map((d) => d.starts)),
        },
      },
      checkouts: checkouts.slice(0, 200),
      subs: subscriptions.slice(0, 200),
      leads: leads.slice(0, 200),
      events,
      mrr,
    },
    200,
    { "cache-control": "no-store" },
  );
};
