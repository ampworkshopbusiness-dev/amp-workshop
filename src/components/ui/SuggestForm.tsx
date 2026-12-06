import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLocation } from "react-router-dom";
import { site } from "../../data";
import { copy } from "../../data/copy";
import { fx, spark } from "../../lib/fx";
import { submitSuggestion } from "../../lib/suggestions";

/**
 * "Tell me what to change" - the box where a reader says what is wrong with the
 * site itself.
 *
 * The site makes claims: a price, a radius, what a controller does when it
 * browns out. Readers notice when one of those is wrong, and until now the only
 * way to say so was email. This collects those notes where the reader is, and
 * the owner reads them in the panel next to the edit buttons.
 *
 * Three things it deliberately does not do: it does not publish a comment
 * thread, it does not ask for an account, and it does not ask for contact
 * details - the email field is optional and exists only so a reader who wants
 * an answer can be answered.
 */
export function SuggestForm() {
  const { pathname } = useLocation();
  const [kind, setKind] = useState<string>(copy.suggest.kinds[0].id);
  const [text, setText] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement | null>(null);

  /* The one moment a form is allowed to make a noise: it answers a request that
     left the device. */
  useEffect(() => {
    if (status === "sent") {
      fx("good");
      spark(form.current);
    } else if (status === "error") {
      fx("bad");
    }
  }, [status]);

  /** Where they were when they noticed it - same origin only, path only. */
  function page(): string {
    const here = pathname || "/";
    const ref = typeof document !== "undefined" ? document.referrer : "";
    if (ref) {
      try {
        const url = new URL(ref);
        if (url.origin === window.location.origin && url.pathname !== here) {
          return `${here} ← ${url.pathname}`;
        }
      } catch {
        /* A malformed referrer is not worth reporting. */
      }
    }
    return here;
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (text.trim().length < 8) {
      setStatus("error");
      setError(copy.suggest.tooShort);
      return;
    }
    setStatus("sending");
    setError("");
    const res = await submitSuggestion({
      kind,
      page: page(),
      text: text.trim(),
      email: email.trim(),
      website,
    });
    if (res.ok) {
      setStatus("sent");
      setText("");
      setEmail("");
      setWebsite("");
      return;
    }
    setStatus("error");
    setError(res.error ?? copy.suggest.failed);
  }

  if (status === "sent") {
    return (
      <div className="panel" style={{ padding: 18 }}>
        <strong style={{ fontSize: 15.5 }}>{copy.suggest.sentTitle}</strong>
        <p className="muted" style={{ fontSize: 14.2, lineHeight: 1.68, margin: "7px 0 0", maxWidth: "56ch" }}>
          {copy.suggest.sentBody}
        </p>
        <button
          type="button"
          className="btn btn-ghost"
          style={{ marginTop: 12 }}
          onClick={() => setStatus("idle")}
        >
          {copy.suggest.againCta}
        </button>
      </div>
    );
  }

  return (
    <form ref={form} onSubmit={submit} className="panel" style={{ padding: 18, display: "grid", gap: 12 }}>
      <div>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 720 }}>{copy.suggest.title}</h3>
        <p className="muted" style={{ fontSize: 14.2, lineHeight: 1.66, margin: "6px 0 0", maxWidth: "56ch" }}>
          {copy.suggest.body}
        </p>
      </div>

      <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
        <legend style={{ fontSize: 12.5, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--muted)", padding: 0 }}>
          {copy.suggest.legend}
        </legend>
        <div className="suggest-kinds">
          {copy.suggest.kinds.map((k) => (
            <label key={k.id} className="suggest-kind">
              <input
                type="radio"
                name="suggest-kind"
                value={k.id}
                checked={kind === k.id}
                onChange={() => setKind(k.id)}
              />
              <span>{k.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <textarea
        className="field"
        rows={4}
        placeholder={copy.suggest.textPlaceholder}
        value={text}
        onChange={(e) => setText(e.target.value)}
        style={{ resize: "vertical", fontFamily: "inherit" }}
        aria-label={copy.suggest.textAria}
      />

      <input
        className="field"
        type="email"
        placeholder={copy.suggest.emailPlaceholder}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        autoComplete="email"
        aria-label={copy.suggest.emailAria}
      />

      {/* Honeypot: off-screen but present, so a form-filler fills it and a person never does. */}
      <input
        className="hp-field"
        type="text"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        name="website"
      />

      {status === "error" ? (
        <p style={{ color: "var(--danger)", fontSize: 13.6, margin: 0 }} role="status">
          {error} {copy.suggest.errorBefore} {site.contactEmail} {copy.suggest.errorAfter}
        </p>
      ) : null}

      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <button type="submit" className="btn btn-primary" disabled={status === "sending"}>
          {status === "sending" ? copy.suggest.sending : copy.suggest.submitCta}
        </button>
        <span className="muted" style={{ fontSize: 11.8 }}>
          {copy.suggest.privacyNote}
        </span>
      </div>
    </form>
  );
}
