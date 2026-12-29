import { useEffect, useId, useState, type CSSProperties, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { RequestScene } from "../components/service/RequestScene";
import { pageMeta } from "../config/pages";
import { VIDEO_CALL_CENTS } from "../config/videoCall";
import { site } from "../data";
import { copy } from "../data/copy";
import { captchaConfigured, solve } from "../lib/captcha";
import { useSeo } from "../lib/useSeo";

type Kind = "video" | "custom" | "sponsor";
const PRICE = `$${VIDEO_CALL_CENTS / 100}`;
const KINDS: Kind[] = ["video", "custom", "sponsor"];
const HUE: Record<Kind, string> = { video: "var(--n-blue)", custom: "var(--n-pink)", sponsor: "var(--n-violet)" };

/**
 * Three ways to hire the shop that are not a normal repair visit: a video call, a custom job
 * and a sponsorship. Each one lands in the Log next to the repair leads, with its kind first.
 *
 * Nobody pays to ask. Once a call has a time, the owner sends the rider `/requests/?pay=video`.
 */
export function Requests() {
  useSeo(pageMeta("/requests"));
  const c = copy.requests;
  const [kind, setKind] = useState<Kind>("video");
  const [fields, setFields] = useState({ contact: "", subject: "", when: "", message: "" });
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  const [call, setCall] = useState<"" | "pay" | "paid">("");
  const uid = useId();
  /* Read after mount: the page is pre-rendered without a query string. */
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setCall(q.get("paid") === "video" ? "paid" : q.get("pay") === "video" ? "pay" : "");
  }, []);
  const k = c.kinds[kind];

  async function submit(e: FormEvent) {
    e.preventDefault();
    const contact = fields.contact.trim();
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(contact) && contact.replace(/\D/g, "").length < 7) return setError(c.contactError);
    if (fields.message.trim().length < 10) return setError(c.messageError);
    setError("");
    setStatus("sending");
    try {
      const token = captchaConfigured() ? await solve("lead") : "";
      const when = fields.when.trim();
      const res = await fetch("/api/lead", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          contact,
          bike: fields.subject.trim(),
          message: `${fields.message.trim()}${when ? `\n\n${k.whenLabel}: ${when}` : ""}`,
          context: `${c.logBefore}${k.title}`,
          page: "/requests",
          turnstile: token || undefined,
        }),
      });
      if (!res.ok) throw new Error(res.status === 429 ? c.tooMany : c.failed);
      setStatus("sent");
    } catch (err) {
      setError(err instanceof TypeError ? c.failed : (err as Error).message);
      setStatus("idle");
    }
  }

  const field = (name: keyof typeof fields, label: string, placeholder: string, max: number) => (
    <label className="rq-field" htmlFor={`${uid}-${name}`}>
      <span>{label}</span>
      <input
        id={`${uid}-${name}`}
        className="field"
        value={fields[name]}
        placeholder={placeholder}
        maxLength={max}
        onChange={(e) => setFields((v) => ({ ...v, [name]: e.target.value }))}
      />
    </label>
  );

  return (
    <div className="page rq-page">
      <header className="pg-head">
        <h1 className="t-page">{c.h1}</h1>
        <p className="t-lead">{c.lede}</p>
      </header>
      {call ? <PayForCall paid={call === "paid"} /> : null}
      <section className="neon box rq-desk" style={{ "--hue": HUE[kind] } as CSSProperties}>
        <div className="rq-pick">
          <RequestScene kind={kind} brand={c.sceneBrand} />
          <div className="rq-kinds" role="group" aria-label={c.pickLabel}>
            {KINDS.map((id) => (
              <button
                key={id}
                type="button"
                className="rq-kind"
                style={{ "--hue": HUE[id] } as CSSProperties}
                aria-pressed={id === kind}
                onClick={() => {
                  setKind(id);
                  setStatus("idle");
                  setError("");
                }}
              >
                <strong>{c.kinds[id].title}</strong>
                <b>{id === "video" ? `${PRICE}${c.perHour}` : c.quoted}</b>
                <span>{c.kinds[id].body}</span>
              </button>
            ))}
            <Link to="/fleet" className="rq-kind rq-link">
              <strong>{copy.fleet.shortTitle}</strong>
              <b>
                ${copy.fleet.perBikeUsd} {copy.fleet.shortPrice}
              </b>
              <span>{copy.fleet.shortBody}</span>
            </Link>
          </div>
        </div>
      {status === "sent" ? (
        <div className="rq-form" role="status">
          <h2>{c.sentTitle}</h2>
          <p>
            {site.service.replyPromise} {k.next}
          </p>
        </div>
      ) : (
        <form className="rq-form" onSubmit={submit} noValidate>
          <h2>{k.title}</h2>
          <p className="muted">{k.next}</p>
          {field("contact", c.contactLabel, c.contactPlaceholder, 160)}
          <div className="rq-pair">
            {field("subject", k.subjectLabel, k.subjectPlaceholder, 120)}
            {field("when", k.whenLabel, k.whenPlaceholder, 200)}
          </div>
          <label className="rq-field" htmlFor={`${uid}-message`}>
            <span>{k.messageLabel}</span>
            <textarea
              id={`${uid}-message`}
              className="field"
              rows={5}
              maxLength={1700}
              value={fields.message}
              placeholder={k.messagePlaceholder}
              onChange={(e) => setFields((v) => ({ ...v, message: e.target.value }))}
            />
          </label>
          {error ? (
            <p className="rq-error" role="alert">
              {error}
            </p>
          ) : null}
          <button type="submit" className="btn btn-primary" disabled={status === "sending"}>
            {status === "sending" ? c.sending : k.cta}
          </button>
        </form>
      )}
      </section>
      <section className="rq-next">
        <h2>{c.nextTitle}</h2>
        <ol className="steps">
          {c.steps.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ol>
        <p className="muted">
          {site.service.replyPromise}. {c.repairTitle} <Link to="/service#service-book">{c.repairCta}</Link>
        </p>
      </section>
    </div>
  );
}

/** Shown only from the link the owner sends, and on the way back from Stripe. */
function PayForCall({ paid }: { paid: boolean }) {
  const c = copy.requests.pay;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function pay() {
    setBusy(true);
    setError("");
    try {
      const token = captchaConfigured() ? await solve("lead") : "";
      const res = await fetch("/api/video-call", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ turnstile: token || undefined }),
      });
      const body = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
      if (!res.ok || !body?.url) throw new Error(body?.error || copy.requests.failed);
      window.location.assign(body.url);
    } catch (err) {
      setError(err instanceof TypeError ? copy.requests.failed : (err as Error).message);
      setBusy(false);
    }
  }
  if (paid) {
    return (
      <div className="neon box rq-form" role="status">
        <h2>{c.doneTitle}</h2>
        <p>{c.doneBody}</p>
      </div>
    );
  }
  return (
    <div className="neon box rq-form">
      <h2>{c.title}</h2>
      <p className="rq-price">
        {PRICE}
        {copy.requests.perHour}
      </p>
      <p className="muted">{c.body}</p>
      {error ? (
        <p className="rq-error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="button" className="btn btn-primary" disabled={busy} onClick={pay}>
        {busy ? c.sending : c.cta}
      </button>
    </div>
  );
}
