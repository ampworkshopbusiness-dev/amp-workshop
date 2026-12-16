import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { site } from "../../data/categories";
import { copy } from "../../data/copy";
import { fx, spark } from "../../lib/fx";
import { captchaConfigured, solve } from "../../lib/captcha";
import { trackLeadStart } from "../../lib/membership";

/**
 * Lead capture for the repair service.
 *
 * Posts to `/api/lead` by default, which stores the enquiry where the `/dev` Log tab can
 * read it, applies the bot check and the per-address throttle, and keeps the lead even
 * when the visitor has no mail client. `VITE_LEAD_ENDPOINT` still overrides the
 * destination for a shop that already has a CRM.
 */
const ENDPOINT = ((import.meta.env.VITE_LEAD_ENDPOINT as string | undefined) || "/api/lead").trim();

export interface Lead {
  symptomId?: string;
  suspectId?: string;
  bike: string;
  contact: string;
  /**
   * Not a formality: the service area is a radius, and the zip decides whether
   * the job exists, how the drive is priced, and roughly how long the visit is.
   * It's the third thing the Marketplace listing asks for.
   */
  zip: string;
  message: string;
  /** The page the form was on, so the owner can see where the enquiry started. */
  page: string;
  /**
   * What the page had already worked out, in words - the sentence the rider typed, the
   * symptom and leading suspect, the safety stop, the measured distance. Ids name that
   * state but nobody reads an id at a bench, so the mailto path has always carried this
   * text and the stored lead must carry it too.
   */
  context?: string;
}

export function LeadForm({
  symptomId,
  suspectId,
  context,
  compact = false,
  initialZip = "",
}: {
  symptomId?: string;
  suspectId?: string;
  context?: string;
  compact?: boolean;
  /** The coverage page has already looked the ZIP up; the intake form shouldn't ask again. */
  initialZip?: string;
}) {
  const [bike, setBike] = useState("");
  const [contact, setContact] = useState("");
  const [zip, setZip] = useState(initialZip);
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const form = useRef<HTMLFormElement | null>(null);
  const contactField = useRef<HTMLInputElement | null>(null);
  const started = useRef(false);

  /* One form can appear twice on a page (hero strip plus a compact follow-up),
     so every label/id pair is namespaced with `useId` - the label points at its
     own field, not at another copy's. */
  const uid = useId();
  const bikeId = `${uid}-bike`;
  const contactId = `${uid}-contact`;
  const zipId = `${uid}-zip`;
  const messageId = `${uid}-message`;
  const errorId = `${uid}-error`;

  /** Small, bold, persistent: the same voice as the form's other micro-headings. */
  const labelStyle = { display: "block", fontSize: 12.5, fontWeight: 700, letterSpacing: "0.01em", marginBottom: 5 };

  /* "Started a form" is the low-intent signal: it shows up in the Log before a send. */
  function markStarted() {
    if (started.current) return;
    started.current = true;
    try {
      trackLeadStart(window.location.pathname);
    } catch {
      /* Counting is best-effort. */
    }
  }

  /* The outcome is the one moment a form is allowed to make a noise: it answers a
     request that left the device, so a green box alone can be missed. */
  useEffect(() => {
    if (status === "sent") {
      fx("good");
      spark(form.current);
    } else if (status === "error") {
      fx("bad");
    }
  }, [status]);

  const summary = context
    ? `${context}\n\nDiagnosis session:\n- symptom: ${symptomId ?? "n/a"}\n- leading suspect: ${suspectId ?? "n/a"}\n\nNotes:\n`
    : "";

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!contact.trim()) {
      setStatus("error");
      /* The failed field is announced and focused, so a keyboard user lands
         exactly where the fix is instead of hunting for what went wrong. */
      contactField.current?.focus();
      return;
    }
    const payload: Lead = {
      symptomId,
      suspectId,
      bike,
      contact,
      zip,
      message,
      page: typeof window !== "undefined" ? window.location.pathname : "",
      context,
    };

    if (!ENDPOINT) {
      const body = encodeURIComponent(
        `${summary}Bike: ${bike || "(not given)"}\nZip: ${zip || "(not given)"}\nReach me at: ${contact}\n\n${message}`,
      );
      window.location.href = `mailto:${site.contactEmail}?subject=${encodeURIComponent(
        `Repair inquiry - ${suspectId ?? symptomId ?? "general"}`,
      )}&body=${body}`;
      setStatus("sent");
      return;
    }

    setStatus("sending");
    try {
      /* The bot check only applies to our own endpoint; a configured CRM owns its own. */
      const token =
        ENDPOINT === "/api/lead" && captchaConfigured() ? await solve("lead") : "";
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, turnstile: token || undefined }),
      });
      setStatus(res.ok ? "sent" : "error");
    } catch {
      setStatus("error");
    }
  }

  if (status === "sent") {
    return (
      <div className="panel" style={{ padding: 18 }}>
        <strong style={{ fontSize: 15 }}>{copy.lead.sentTitle}</strong>
        <p className="muted" style={{ fontSize: 14.2, lineHeight: 1.68, margin: "6px 0 0" }}>
          {site.service.replyPromise}
          {copy.lead.sentBody}
        </p>
      </div>
    );
  }

  return (
    <form ref={form} onSubmit={submit} onFocus={markStarted} className="panel" style={{ padding: compact ? 15 : 20, display: "grid", gap: 11 }}>
      {!compact && (
        <div>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{copy.lead.title}</h3>
          <p className="muted" style={{ fontSize: 14.2, margin: "6px 0 0", lineHeight: 1.68 }}>
            {site.serviceArea}
            {copy.lead.bodyBefore}
            {site.service.hourlyRateUsd}
            {copy.lead.bodyMiddle}
            {site.service.calloutUsd} {copy.lead.bodyAfter} {site.service.dropoffTown}{" "}
            {copy.lead.bodyDrop} {site.service.payment}.
          </p>
        </div>
      )}
      <div>
        <label htmlFor={bikeId} className="muted" style={labelStyle}>
          {copy.lead.bikeLabel}
        </label>
        <input
          id={bikeId}
          className="field"
          placeholder={copy.lead.bikePlaceholder}
          value={bike}
          onChange={(e) => setBike(e.target.value)}
          autoComplete="off"
        />
      </div>
      <div style={{ display: "grid", gap: 11, gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))" }}>
        <div>
          <label htmlFor={contactId} className="muted" style={labelStyle}>
            {copy.lead.contactLabel}
          </label>
          <input
            id={contactId}
            ref={contactField}
            className="field"
            placeholder={copy.lead.contactPlaceholder}
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            required
            autoComplete="email"
            aria-invalid={status === "error" || undefined}
            aria-describedby={status === "error" ? errorId : undefined}
          />
        </div>
        <div>
          <label htmlFor={zipId} className="muted" style={labelStyle}>
            {copy.lead.zipLabel}
          </label>
          <input
            id={zipId}
            className="field"
            placeholder={copy.lead.zipPlaceholder}
            value={zip}
            onChange={(e) => setZip(e.target.value.replace(/[^0-9-]/g, "").slice(0, 10))}
            inputMode="numeric"
            autoComplete="postal-code"
            aria-label={copy.lead.zipAria}
          />
        </div>
      </div>
      <div>
        <label htmlFor={messageId} className="muted" style={labelStyle}>
          {copy.lead.messageLabel}
        </label>
        <textarea
          id={messageId}
          className="field"
          placeholder={copy.lead.messagePlaceholder}
          rows={compact ? 2 : 4}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          style={{ resize: "vertical", fontFamily: "inherit" }}
        />
      </div>
      {status === "error" && (
        <p id={errorId} role="status" style={{ color: "var(--danger)", fontSize: 13.6, margin: 0 }}>
          {copy.lead.errorBefore} {site.contactEmail} {copy.lead.errorAfter}
        </p>
      )}
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <button type="submit" className="btn btn-primary" disabled={status === "sending"}>
          {status === "sending" ? copy.lead.sending : compact ? copy.lead.submitCtaCompact : copy.lead.submitCta}
        </button>
        <span className="muted" style={{ fontSize: 11.5 }}>
          {copy.lead.privacyNote}
        </span>
      </div>
    </form>
  );
}
