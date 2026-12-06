import { useEffect, useRef, useState } from "react";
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
  const started = useRef(false);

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
      <input
        className="field"
        placeholder={copy.lead.bikePlaceholder}
        value={bike}
        onChange={(e) => setBike(e.target.value)}
        autoComplete="off"
      />
      <div style={{ display: "grid", gap: 11, gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)" }}>
        <input
          className="field"
          placeholder={copy.lead.contactPlaceholder}
          value={contact}
          onChange={(e) => setContact(e.target.value)}
          required
          autoComplete="email"
        />
        <input
          className="field"
          placeholder={copy.lead.zipPlaceholder}
          value={zip}
          onChange={(e) => setZip(e.target.value.replace(/[^0-9-]/g, "").slice(0, 10))}
          inputMode="numeric"
          autoComplete="postal-code"
          aria-label={copy.lead.zipAria}
        />
      </div>
      <textarea
        className="field"
        placeholder={copy.lead.messagePlaceholder}
        rows={compact ? 2 : 4}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        style={{ resize: "vertical", fontFamily: "inherit" }}
      />
      {status === "error" && (
        <p style={{ color: "var(--danger)", fontSize: 13.6, margin: 0 }}>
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
