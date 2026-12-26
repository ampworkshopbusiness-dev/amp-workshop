import { useCallback, useEffect, useState } from "react";
import { fetchLog, listInbox, listReviews, listSuggestions, type DevLog } from "./store";

type Group = "account" | "money" | "request" | "message" | "review";
interface Row {
  at: number;
  group: Group;
  tag: string;
  title: string;
  lines: string[];
  /** Email or phone, turned into a link that opens a reply. */
  reach?: string;
  tone?: "good" | "bad";
}
type Place = "messages" | "people" | "reviews" | "suggestions";

const FILTERS: { id: Group | "all"; label: string }[] = [
  { id: "all", label: "Everything" },
  { id: "account", label: "New accounts" },
  { id: "money", label: "Checkouts and payments" },
  { id: "request", label: "Requests" },
  { id: "message", label: "Messages" },
  { id: "review", label: "Reviews and ideas" },
];
const KINDS: Record<string, { group: Group; tag: string; tone?: Row["tone"] }> = {
  signup: { group: "account", tag: "New account" },
  bike: { group: "account", tag: "Saved a bike" },
  message: { group: "message", tag: "Message" },
  review: { group: "review", tag: "Review" },
  suggestion: { group: "review", tag: "Idea" },
  paid: { group: "money", tag: "Paid", tone: "good" },
  trouble: { group: "money", tag: "Membership", tone: "bad" },
};
const SEEN_KEY = "amp:dev:seen";
const DAY = 86_400_000;

const money = (cents = 0) => `$${(cents / 100).toFixed(2)}`;
const reachable = (v?: string) => (v && v.includes("@") ? `mailto:${v}` : v && /^[\d\s()+.-]{7,}$/.test(v) ? `tel:${v.replace(/[^\d+]/g, "")}` : "");

/** Everything riders did, as one list of plain sentences, newest first. */
export function rowsFrom(log: DevLog): Row[] {
  const rows: Row[] = [];
  for (const e of log.events ?? []) {
    const kind = KINDS[e.kind] ?? KINDS.message;
    const said = Object.fromEntries(e.lines) as Record<string, string>;
    const who = said.Name || said.Email;
    rows.push({
      at: e.at,
      ...kind,
      title: e.kind === "signup" ? `${who || "Someone"} made an account` : e.title,
      lines: e.lines.filter(([k]) => k !== "Email" && k !== "Name" && k !== "Member").map(([k, v]) => (k === "Message" || k === "Review" || k === "Suggestion" || k === "Note" ? v : `${k}: ${v}`)),
      reach: said.Email,
    });
  }
  for (const c of log.checkouts) {
    const plan = c.plan ? `${c.plan} membership` : "membership";
    const left = c.status === "opened" && (c.expiresAt ?? 0) > 0 && (c.expiresAt ?? 0) < log.now;
    if (c.status === "paid") rows.push({ at: c.paidAt ?? c.at, group: "money", tag: "Paid", tone: "good", title: `${c.email || "Someone"} paid ${money(c.amount)} for a ${plan}`, lines: [], reach: c.email });
    else rows.push({ at: c.at, group: "money", tag: left ? "Left checkout" : "Checkout started", tone: left ? "bad" : undefined, title: `${c.email || "Someone"} opened the payment page for a ${plan}`, lines: [left ? "They left without paying." : "Not paid yet."], reach: c.email });
  }
  for (const l of log.leads) {
    rows.push({ at: l.at, group: "request", tag: "Request", title: `${l.contact || "Someone"} asked about ${l.bike || "their bike"}`, lines: [l.message, l.zip ? `ZIP: ${l.zip}` : ""].filter(Boolean), reach: l.contact });
  }
  return rows.sort((a, b) => b.at - a.at);
}

const when = (at: number, now: number) => {
  const mins = Math.max(0, Math.round((now - at) / 60_000));
  if (mins < 60) return mins < 2 ? "just now" : `${mins} minutes ago`;
  if (mins < 24 * 60) return `${Math.round(mins / 60)} ${Math.round(mins / 60) === 1 ? "hour" : "hours"} ago`;
  return new Date(at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
};

export function NewsTab({ onGo }: { onGo: (to: Place) => void }) {
  const [log, setLog] = useState<DevLog | null>(null);
  const [todo, setTodo] = useState<{ n: number; one: string; many: string; to: Place }[]>([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(true);
  const [filter, setFilter] = useState<Group | "all">("all");
  const [days, setDays] = useState(7);
  const [shown, setShown] = useState(25);
  /** The last visit, read once so the "new" marks stay up while you look at them. */
  const [seen] = useState(() => {
    try {
      return Number(localStorage.getItem(SEEN_KEY)) || 0;
    } catch {
      return 0;
    }
  });

  const load = useCallback(async () => {
    setBusy(true);
    setErr("");
    const [l, inbox, reviews, ideas] = await Promise.allSettled([fetchLog(), listInbox(), listReviews(), listSuggestions()]);
    if (l.status === "fulfilled") {
      setLog(l.value);
      try {
        localStorage.setItem(SEEN_KEY, String(l.value.now));
      } catch {
        /* Private browsing: nothing gets marked as new next time. */
      }
    } else setErr("Could not load the list. Check your connection, or sign out and back in.");
    setTodo(
      [
        { n: inbox.status === "fulfilled" ? inbox.value.filter((t) => t.awaiting > 0).length : 0, one: "rider is waiting for your reply", many: "riders are waiting for your reply", to: "messages" as const },
        { n: reviews.status === "fulfilled" ? reviews.value.filter((r) => r.status === "new").length : 0, one: "new review to read", many: "new reviews to read", to: "reviews" as const },
        { n: ideas.status === "fulfilled" ? ideas.value.filter((r) => r.status === "new").length : 0, one: "new idea from a visitor", many: "new ideas from visitors", to: "suggestions" as const },
      ].filter((t) => t.n > 0),
    );
    setBusy(false);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (!log) {
    return (
      <div className="dv-card">
        <p>{busy ? "Loading…" : err}</p>
        {busy ? null : (
          <button type="button" className="btn btn-primary" onClick={() => void load()}>
            Try again
          </button>
        )}
      </div>
    );
  }

  const rows = rowsFrom(log);
  const recent = rows.filter((r) => log.now - r.at < days * DAY);
  const count = (test: (r: Row) => boolean) => recent.filter(test).length;
  const tiles = [
    { n: count((r) => r.tag === "New account"), label: "New accounts", to: "account" as const },
    { n: count((r) => r.tag === "Checkout started" || r.tag === "Left checkout"), label: "Opened checkout, not paid", to: "money" as const },
    { n: count((r) => r.tag === "Paid"), label: "Paid", to: "money" as const },
    { n: count((r) => r.group === "request"), label: "Repair and other requests", to: "request" as const },
    { n: count((r) => r.group === "message"), label: "Messages", to: "message" as const },
  ];
  const list = filter === "all" ? rows : rows.filter((r) => r.group === filter);
  const fresh = seen ? rows.filter((r) => r.at > seen).length : 0;

  return (
    <div className="dv-news">
      <section className="dv-card">
        <div className="dv-row">
          <h2>{days === 1 ? "Last 24 hours" : `Last ${days} days`}</h2>
          <div className="dv-pick" role="group" aria-label="How far back">
            {[1, 7, 30].map((d) => (
              <button key={d} type="button" aria-pressed={d === days} onClick={() => setDays(d)}>
                {d === 1 ? "Day" : d === 7 ? "Week" : "Month"}
              </button>
            ))}
          </div>
        </div>
        <div className="dv-tiles">
          {tiles.map((t) => (
            <button key={t.label} type="button" onClick={() => setFilter(t.to)} data-some={t.n ? "true" : undefined}>
              <b>{t.n}</b>
              <span>{t.label}</span>
            </button>
          ))}
        </div>
        {log.configured ? null : <p className="dv-warn">Payments are not set up on this site yet, so no checkouts can show here.</p>}
      </section>

      <section className="dv-card">
        <h2>Needs you</h2>
        {todo.length ? (
          <ul className="dv-todo">
            {todo.map((t) => (
              <li key={t.to}>
                <button type="button" onClick={() => onGo(t.to)}>
                  <b>{t.n}</b> {t.n === 1 ? t.one : t.many}
                  <span>Open</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p>Nothing is waiting on you.</p>
        )}
      </section>

      <section className="dv-card">
        <div className="dv-row">
          <h2>What happened</h2>
          <button type="button" className="btn btn-ghost" onClick={() => void load()} disabled={busy}>
            {busy ? "Loading…" : "Refresh"}
          </button>
        </div>
        {fresh ? <p className="dv-fresh">{`${fresh} new since you last looked.`}</p> : null}
        {err ? <p className="dv-warn">{err}</p> : null}
        <div className="dv-chips" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" aria-pressed={f.id === filter} onClick={() => (setFilter(f.id), setShown(25))}>
              {f.label}
            </button>
          ))}
        </div>
        {list.length ? (
          <ol className="dv-feed">
            {list.slice(0, shown).map((r, i) => (
              <li key={`${r.at}-${i}`} data-new={seen && r.at > seen ? "true" : undefined}>
                <p className="dv-meta">
                  <span data-tone={r.tone}>{r.tag}</span>
                  <time dateTime={new Date(r.at).toISOString()}>{when(r.at, log.now)}</time>
                </p>
                <p className="dv-title">{r.title}</p>
                {r.lines.map((l, n) => (
                  <p key={n} className="dv-line">
                    {l}
                  </p>
                ))}
                {reachable(r.reach) ? <a href={reachable(r.reach)}>{r.reach?.includes("@") ? `Email ${r.reach}` : `Call ${r.reach}`}</a> : null}
              </li>
            ))}
          </ol>
        ) : (
          <p>{filter === "all" ? "Nothing yet. New accounts, checkouts, requests and messages will show here." : "None of these yet."}</p>
        )}
        {list.length > shown ? (
          <button type="button" className="btn btn-ghost" onClick={() => setShown((n) => n + 25)}>
            Show more
          </button>
        ) : null}
      </section>
    </div>
  );
}
