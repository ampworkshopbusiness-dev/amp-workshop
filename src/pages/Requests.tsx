import { useId, useState, type FormEvent } from "react";
import { pageMeta } from "../config/pages";
import { site } from "../data";
import { copy } from "../data/copy";
import { captchaConfigured, solve } from "../lib/captcha";
import { useSeo } from "../lib/useSeo";

type Kind = "video" | "custom" | "sponsor";
const KINDS: Kind[] = ["video", "custom", "sponsor"];

/**
 * Three ways to hire the shop that are not a normal repair visit: a video call, a custom job
 * and a sponsorship. Each one lands in the Log next to the repair leads, with its kind first.
 *
 * No money changes hands here. The owner answers with a price and a time before anyone pays.
 */
export function Requests() {
  useSeo(pageMeta("/requests"));
  const c = copy.requests;
  const [kind, setKind] = useState<Kind>("video");
  const [fields, setFields] = useState({ contact: "", subject: "", when: "", message: "" });
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  const uid = useId();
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
    <div className="page rd-prose rq-page">
      <header className="rd-hero">
        <h1 className="t-h1">{c.h1}</h1>
        <p className="rd-p">{c.lede}</p>
      </header>
      <div className="rq-kinds" role="group" aria-label={c.pickLabel}>
        {KINDS.map((id) => (
          <button
            key={id}
            type="button"
            className="rq-kind"
            aria-pressed={id === kind}
            onClick={() => {
              setKind(id);
              setStatus("idle");
              setError("");
            }}
          >
            <strong>{c.kinds[id].title}</strong>
            <span>{c.kinds[id].body}</span>
          </button>
        ))}
      </div>
      {status === "sent" ? (
        <div className="panel rq-form" role="status">
          <h2>{c.sentTitle}</h2>
          <p>
            {site.service.replyPromise} {k.next}
          </p>
        </div>
      ) : (
        <form className="panel rq-form" onSubmit={submit} noValidate>
          <h2>{k.title}</h2>
          <p className="muted">{k.next}</p>
          {field("contact", c.contactLabel, c.contactPlaceholder, 160)}
          {field("subject", k.subjectLabel, k.subjectPlaceholder, 120)}
          {field("when", k.whenLabel, k.whenPlaceholder, 200)}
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
    </div>
  );
}
