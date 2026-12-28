import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { discountVisitFee, visitFeeDiscount } from "../../config/benefits";
import { site } from "../../data/categories";
import { copy } from "../../data/copy";
import {
  BASE,
  TRAVEL_MILES_PER_USD,
  coverage,
  dropoffMode,
  dropoffPlace,
  milesBetween,
  visitFee,
  type LatLng,
} from "../../data/geo";
import { captchaConfigured, solve } from "../../lib/captcha";
import { fx, spark } from "../../lib/fx";
import { liveDoing } from "../../lib/live";
import { trackLeadStart } from "../../lib/membership";
import { Chip } from "../ui/Badge";
import { useEntitlement } from "./PremiumGate";
import { ContactHelp } from "./ContactHelp";

/**
 * Lead capture for the repair service.
 *
 * Posts to `/api/lead` by default, which stores the enquiry where the `/dev` Log tab can
 * read it, applies the bot check and the per-address throttle, and keeps the lead even
 * when the visitor has no mail client. `VITE_LEAD_ENDPOINT` still overrides the
 * destination for a shop that already has a CRM.
 *
 * What a rider is asked for: the bike, the ZIP, an email or a number, and a line of their
 * own. The fault is *not* re-asked - every call site hands this component the check the
 * rider just did (`context`) and it is written into the message body, which is what turns
 * an enquiry into something the bench can price without a second round of questions. The
 * ZIP is asked for twice at worst: the coverage panel pre-fills the box, and the form reads
 * the same free source the panel does.
 *
 * Everything said about money comes from the shop's own rule: `hourlyRateUsd` and
 * `calloutUsd` from `site.service`, `visitFee()` and `coverage()` from `geo.ts`, and the
 * member's cut from `config/benefits.ts` - the same helpers `/service` and the coverage
 * panel read, so a rider cannot be quoted one fee on the map and another here. No total is
 * ever stated, because the hours are not knowable until the bike is on the stand.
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

/**
 * The server accepts an email, or a number with seven digits in it. That test lives in
 * `functions/api/lead.ts`, which this form may not change, so it is repeated here as a
 * warning before the send instead of a 400 after it. If the endpoint's rule moves and
 * this one does not, a rider gets told their address is fine and then gets refused.
 */
const emailish = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

/** The Log's message column, clipped by the endpoint. The carried check has to survive it. */
const MESSAGE_MAX = 2000;
/** A description longer than this is a case report; the diagnosis flow is where that belongs. */
const NOTES_MAX = 1400;

/**
 * The same free lookup the coverage map resolves a ZIP with, cached for the life of the
 * page so a rider correcting one digit does not fire twice.
 *
 * `CoveragePanel.tsx` holds its own copy of this call and cannot be shared by import:
 * that panel renders this form, so importing it back would be a cycle. Both sites read
 * the same endpoint, and both treat a failed lookup as "say nothing" rather than as a
 * reason to refuse the booking.
 */
const zipPoints = new Map<string, LatLng>();

async function lookupZip(zip: string, signal: AbortSignal): Promise<LatLng> {
  const res = await fetch(`https://api.zippopotam.us/US/${zip}`, { signal });
  if (!res.ok) throw new Error("the zip service refused");
  const data = (await res.json()) as { places?: { latitude?: string; longitude?: string }[] };
  const first = data.places?.[0];
  const lat = Number(first?.latitude);
  const lon = Number(first?.longitude);
  if (!first || !Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error("no coordinates");
  return { lat, lon };
}

type FieldKey = "reply" | "email" | "phone" | "zip" | "notes";
type Band = ReturnType<typeof coverage>;

/** The coverage panel's own tints, so one address cannot read two ways on two pages. */
const VERDICT_TONE: Record<Band, string> = {
  inside: "var(--volt)",
  edge: "var(--warn)",
  outside: "var(--muted)",
};

/** Read at render rather than copied into a constant: `/dev` mutates these strings in place. */
function verdictWord(band: Band): string {
  return band === "inside"
    ? copy.lead.verdictInside
    : band === "edge"
      ? copy.lead.verdictEdge
      : copy.lead.verdictOutside;
}

/** One quiet line under a field: what went wrong and what to type instead. */
const hintStyle = { fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.55, margin: "5px 0 0" } as const;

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
  const s = site.service;
  const { member } = useEntitlement();
  const plan = member.active ? member.plan ?? null : null;
  const discount = visitFeeDiscount(plan);

  const [bike, setBike] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [zip, setZip] = useState(initialZip);
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  /** Send failures in the rider's words; field complaints in `bad`. Both name the fix. */
  const [fail, setFail] = useState("");
  const [photo, setPhoto] = useState("");
  const [photoBad, setPhotoBad] = useState(false);
  const [bad, setBad] = useState<Partial<Record<FieldKey, string>>>({});
  const [zipState, setZipState] = useState<"empty" | "checking" | "unknown" | "ready">("empty");
  const [point, setPoint] = useState<LatLng | null>(null);
  const form = useRef<HTMLFormElement | null>(null);
  const emailField = useRef<HTMLInputElement | null>(null);
  const phoneField = useRef<HTMLInputElement | null>(null);
  const zipField = useRef<HTMLInputElement | null>(null);
  const notesField = useRef<HTMLTextAreaElement | null>(null);
  const started = useRef(false);

  /* One form can appear twice on a page (hero strip plus a compact follow-up),
     so every label/id pair is namespaced with `useId` - the label points at its
     own field, not at another copy's. */
  const uid = useId();
  const bikeId = `${uid}-bike`;
  const emailId = `${uid}-email`;
  const phoneId = `${uid}-phone`;
  const zipId = `${uid}-zip`;
  const messageId = `${uid}-message`;
  const priceId = `${uid}-price`;

  /** Small, bold, persistent: the same voice as the form's other micro-headings. */
  const labelStyle = { display: "block", fontSize: "calc(13px * var(--text-scale))", fontWeight: 700, letterSpacing: "0.01em", marginBottom: 5 };
  /* 16px, not the field class's 14: under that iOS zooms the page when a field takes
     focus, and the rider is left looking at half a label with the submit button gone. */
  const inputStyle = { fontSize: "calc(16px * var(--text-scale))", minHeight: 46 };

  /** The check the rider already did, whenever a symptom or a suspect names one.
   *  A page marker ("Service page inquiry.") travels with the message but is not
   *  something the rider chose, so it neither shows above the form nor makes the
   *  description box optional - a lead with no fault in it is a round trip of emails. */
  const check = (context ?? "").trim();
  const carried = Boolean(symptomId || suspectId);

  /* "Started a form" is the low-intent signal: it shows up in the Log before a send.
     Focus catches a tap, change catches an autofill that never focused anything, and the
     ref keeps it to one beacon per form. Dropping it leaves the Log counting sends only,
     which is the number that makes an abandoned form invisible. */
  function markStarted() {
    if (started.current) return;
    started.current = true;
    liveDoing("form");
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

  /* The coverage panel can run a second ZIP check after this form has mounted. Following
     `initialZip` keeps the box, the quote and the payload on the same ZIP the map shows. */
  useEffect(() => {
    if (initialZip) setZip(initialZip);
  }, [initialZip]);

  /* The ZIP is worth a network call: it is the difference between "come on over" and a
     drive nobody priced. Debounced so a rider fixing a digit does not pay for two
     lookups, and abandoned rather than failed when they stop typing mid-flight. */
  useEffect(() => {
    const clean = zip.trim();
    if (!/^\d{5}$/.test(clean)) {
      setZipState("empty");
      setPoint(null);
      return;
    }
    const cached = zipPoints.get(clean);
    if (cached) {
      setPoint(cached);
      setZipState("ready");
      return;
    }
    let live = true;
    const ac = new AbortController();
    setZipState("checking");
    const timer = setTimeout(() => {
      lookupZip(clean, ac.signal)
        .then((p) => {
          if (!live) return;
          zipPoints.set(clean, p);
          setPoint(p);
          setZipState("ready");
        })
        .catch(() => {
          if (live) setZipState("unknown");
        });
    }, 400);
    return () => {
      live = false;
      ac.abort();
      clearTimeout(timer);
    };
  }, [zip]);

  /* One set of measurements, from the same helpers the coverage panel reads. Re-deriving
     the radius or the drive in prose is how a form ends up quoting a fee the shop does
     not charge. */
  const curb = dropoffPlace(s.dropoffTown);
  const miles = point ? milesBetween(BASE, point) : null;
  const curbMiles = point ? milesBetween(curb, point) : null;
  const band = miles === null ? null : coverage(miles, s.radiusMiles);
  const standard = miles === null ? null : visitFee(miles, s.calloutUsd);
  const quoted = standard === null ? null : discountVisitFee(standard, plan);
  /* The curb is only worth offering when it genuinely beats the ride: the same rule the
     map draws, so the form and the panel cannot disagree about the same address. */
  const pushCurb =
    miles !== null && curbMiles !== null && dropoffMode(miles, curbMiles, s.radiusMiles, s.dropoffMiles) === "near";

  /**
   * The shop's pricing rule, in its own figures, shown before there is a ZIP to price
   * against. Written so a change to `hourlyRateUsd` or `calloutUsd` moves the sentence: a
   * rate typed into the copy is a rate the /service page can contradict.
   */
  function rateLine(ask: boolean): string {
    return `${copy.lead.rateBefore}${s.hourlyRateUsd}${copy.lead.rateMiddle}${s.calloutUsd}${
      copy.lead.rateDrive
    }${TRAVEL_MILES_PER_USD}${copy.lead.rateTail}${ask ? copy.lead.rateAsk : ""}`;
  }

  /** What this ZIP does to that rule: the fee for the actual drive, or the honest no. */
  function priceLine(): string {
    if (miles === null || quoted === null || standard === null) return "";
    if (band === "outside") {
      return `${copy.lead.farBefore}${Math.round(miles)}${copy.lead.farMiddle}${BASE.name}${copy.lead.farAfter}${s.dropoffTown}${copy.lead.farDrop}`;
    }
    const memberBit =
      discount > 0 && quoted < standard
        ? ` ${copy.lead.feeMemberBefore}${Math.round(discount * 100)}${copy.lead.feeMemberAfter}`
        : "";
    const over = band === "edge" ? Math.max(1, Math.round(miles - s.radiusMiles)) : 0;
    return `${copy.lead.feeNearBefore}${Math.round(miles)}${copy.lead.feeFrom}${BASE.name}${
      copy.lead.feeVisitBefore
    }${quoted}${copy.lead.feeVisitAfter}${
      over ? `${copy.lead.edgeBefore}${over}${copy.lead.edgeMiddle}${s.radiusMiles}${copy.lead.edgeTail}` : ""
    }${memberBit}${pushCurb ? `${copy.lead.curbBefore}${s.dropoffTown}${copy.lead.curbAfter}` : ""}`;
  }

  /**
   * What arrives in the Log, in the owner's reading order: the rider's own line first
   * because it is the thing no diagnosis produced, then the check they completed, then
   * whatever the form measured. The raw `symptomId`/`suspectId` go as their own payload
   * fields and stay out of this text - the owner reads titles, not table keys.
   */
  function messageBody(hasEmail: boolean, hasPhone: boolean): string {
    const notes = message.trim() || copy.lead.noNotes;
    const tail: string[] = [];
    if (check) tail.push(`${copy.lead.checkLabel}\n${check}`);
    if (hasEmail && hasPhone) tail.push(`${copy.lead.textBefore}${phone.trim()}`);
    /*
     * The measurement, not the sentence about it: `priceLine()` is written to the rider,
     * and pasted into an inbox it would read as the shop addressing itself. Distance and
     * fee only - and no fee past the line, because there is no visit to price.
     */
    if (miles !== null) {
      const feeBit =
        band === "outside" || quoted === null
          ? ""
          : `${copy.lead.msgFeeBefore}${quoted}${copy.lead.msgFeeAfter}`;
      tail.push(
        `${copy.lead.measuredBefore}${Math.round(miles)}${copy.lead.feeFrom}${BASE.name}${feeBit}`,
      );
    }
    const tailText = tail.join("\n\n");
    /* The check is the part the rider cannot retype, so it is the part that gets room
       when the two together would pass the endpoint's clip. */
    const room = MESSAGE_MAX - tailText.length - 2;
    const kept = notes.slice(0, Math.max(0, room));
    const head = kept.length < notes.length ? (kept ? `${kept}…` : copy.lead.notesCut) : notes;
    return [head, tailText].filter(Boolean).join("\n\n");
  }

  /* The endpoint's statuses are its contract (see `functions/lib.ts`): 429 is the
     per-address budget with `retry-after` in seconds, 401 the bot check, 400 a field it
     would not take. Its own sentences are written for whoever reads the code, so each one
     is replaced here - and if the function starts failing differently, this is where a
     rider would be told the wrong thing. */
  async function describeFailure(res: Response): Promise<string> {
    if (res.status === 429) {
      const mins = Math.max(1, Math.ceil((Number(res.headers.get("retry-after")) || 0) / 60));
      return `${copy.lead.failThrottleBefore}${mins}${copy.lead.failThrottleAfter}`;
    }
    if (res.status === 401) return copy.lead.failBot;
    if (res.status === 400) return copy.lead.failFields;
    return copy.lead.failServer;
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    markStarted();
    setFail("");

    const emailTrim = email.trim();
    const phoneTrim = phone.trim();
    const hasEmail = emailish.test(emailTrim);
    const hasPhone = phoneTrim.replace(/\D/g, "").length >= 7;
    const next: Partial<Record<FieldKey, string>> = {};
    let focus: HTMLElement | null = null;

    const contact = hasEmail ? emailTrim : hasPhone ? phoneTrim : "";
    if (!contact) {
      if (emailTrim && !hasEmail) {
        next.email = copy.lead.emailError;
        focus = emailField.current;
      } else if (phoneTrim && !hasPhone) {
        next.phone = copy.lead.phoneError;
        focus = phoneField.current;
      } else {
        next.reply = copy.lead.replyError;
        focus = emailField.current;
      }
    } else if (hasEmail && phoneTrim && !hasPhone) {
      /* A number is optional, so a bad one is only flagged: it drops out of the message
         instead of holding up a reply address that already works. */
      next.phone = copy.lead.phoneError;
    }
    if (!/^\d{5}$/.test(zip.trim())) {
      next.zip = copy.lead.zipError;
      focus ??= zipField.current;
    }
    if (!carried && message.trim().length < 8) {
      next.notes = copy.lead.notesError;
      focus ??= notesField.current;
    }

    /* Only a missing *needed* answer stops the send; `next.phone` alone never does. */
    if (!contact || next.reply || next.email || next.zip || next.notes) {
      setBad(next);
      setStatus("error");
      /* The failed field is announced and focused, so a keyboard user lands
         exactly where the fix is instead of hunting for what went wrong. */
      focus?.focus();
      return;
    }
    setBad({});

    const payload: Lead = {
      symptomId,
      suspectId,
      bike: bike.trim(),
      contact,
      zip: zip.trim(),
      message: messageBody(hasEmail, hasPhone),
      page: typeof window !== "undefined" ? window.location.pathname : "",
      context,
    };

    if (!ENDPOINT) {
      const subject = check ? check.split("\n")[0].slice(0, 70) : suspectId ?? symptomId ?? "general";
      const body = encodeURIComponent(
        `${payload.message}\n\n${copy.lead.bikeLabel}: ${payload.bike || copy.lead.notGiven}\n${copy.lead.zipLabel}: ${payload.zip}\n${copy.lead.contactLabel}: ${payload.contact}\n`,
      );
      window.location.href = `mailto:${site.contactEmail}?subject=${encodeURIComponent(
        `Repair inquiry - ${subject}`,
      )}&body=${body}`;
      setStatus("sent");
      return;
    }

    setStatus("sending");
    try {
      /* The bot check only applies to our own endpoint; a configured CRM owns its own. */
      const token = ENDPOINT === "/api/lead" && captchaConfigured() ? await solve("lead") : "";
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, photo: ENDPOINT === "/api/lead" && photo ? photo : undefined, turnstile: token || undefined }),
      });
      if (res.ok) {
        setStatus("sent");
        liveDoing("sent");
        return;
      }
      setFail(await describeFailure(res));
      setStatus("error");
    } catch {
      setFail(copy.lead.failOff);
      setStatus("error");
    }
  }

  if (status === "sent") {
    return (
      <div className="panel" style={{ padding: 18 }}>
        <strong style={{ fontSize: "calc(15px * var(--text-scale))" }}>{copy.lead.sentTitle}</strong>
        <p className="muted" style={{ fontSize: "calc(14.2px * var(--text-scale))", lineHeight: 1.68, margin: "6px 0 0" }}>
          {s.replyPromise}
          {copy.lead.sentBody}
        </p>
        <p className="muted" style={{ fontSize: "calc(13.4px * var(--text-scale))", lineHeight: 1.6, margin: "9px 0 0" }}>
          {copy.lead.sentBike} {payloadSummary(bike, zip)}
        </p>
      </div>
    );
  }

  const line = priceLine();

  return (
    <form
      ref={form}
      onSubmit={submit}
      onFocus={markStarted}
      onChange={markStarted}
      /* The browser's own validation is switched off because a phone number is a valid
         answer for the reply field and `type="email"` would refuse it before this
         component ever sees the tap. The keyboard hints stay; the decision is ours. */
      noValidate
      className="panel"
      style={{ padding: compact ? 15 : 20, display: "grid", gap: 11 }}
    >
      {!compact && (
        <div>
          <h3 style={{ margin: 0, fontSize: "calc(16px * var(--text-scale))", fontWeight: 700 }}>{copy.lead.title}</h3>
          <p className="muted" style={{ fontSize: "calc(14.2px * var(--text-scale))", margin: "6px 0 0", lineHeight: 1.68 }}>
            {site.serviceArea}
            {copy.lead.bodyBefore}
            {s.availability}
            {copy.lead.bodyAfter}
          </p>
        </div>
      )}

      {/*
       * The check the rider just did, shown rather than silently appended: a message that
       * vanishes into a payload is a message they will type out again, in a field they
       * then feel obliged to fill. Only for a check they actually took - the same context
       * still travels for a page marker, it just has nothing to show them.
       */}
      {carried && check ? (
        <div className="panel-flat" style={{ padding: "10px 12px" }}>
          <p className="t-kicker">{copy.lead.checkTitle}</p>
          <p style={{ whiteSpace: "pre-line", fontSize: "calc(13.6px * var(--text-scale))", lineHeight: 1.6, margin: "5px 0 0" }}>{check}</p>
          <p className="muted" style={hintStyle}>{copy.lead.checkNote}</p>
        </div>
      ) : null}

      <div>
        <label htmlFor={bikeId} style={labelStyle}>
          {copy.lead.bikeLabel}
        </label>
        <input
          id={bikeId}
          className="field"
          style={inputStyle}
          placeholder={copy.lead.bikePlaceholder}
          value={bike}
          onChange={(e) => setBike(e.target.value)}
          maxLength={120}
          autoComplete="off"
        />
        <p className="muted" style={hintStyle}>
          {copy.lead.bikeHint}
        </p>
      </div>

      <div>
        <label htmlFor={zipId} style={labelStyle}>
          {copy.lead.zipLabel}
        </label>
        {/*
         * Five digits, the same cut the coverage panel's own box makes: the ZIP is what the
         * drive maths and the radius verdict read, so a longer form (ZIP+4) would be the one
         * thing on the page the lookup cannot place.
         */}
        <input
          id={zipId}
          ref={zipField}
          className="field"
          placeholder={copy.lead.zipPlaceholder}
          value={zip}
          onChange={(e) => {
            setZip(e.target.value.replace(/[^0-9]/g, "").slice(0, 5));
            if (bad.zip) setBad((b) => ({ ...b, zip: undefined }));
          }}
          inputMode="numeric"
          autoComplete="postal-code"
          aria-label={copy.lead.zipAria}
          aria-invalid={bad.zip ? true : undefined}
          aria-describedby={bad.zip || line || zipState !== "empty" ? priceId : undefined}
          style={{ ...inputStyle, fontFamily: "var(--font-mono)", letterSpacing: "0.06em" }}
        />
        <div id={priceId} aria-live="polite">
          {/* The rule before the number: a rider who has not typed a ZIP yet still learns
              what the trip costs, and the figure that follows is the same rule measured. */}
          <p className="muted" style={{ ...hintStyle, lineHeight: 1.6 }}>
            {rateLine(miles === null)}
          </p>
          {zipState === "checking" && (
            <p className="muted" style={hintStyle}>
              {copy.lead.zipChecking}
            </p>
          )}
          {zipState === "unknown" && (
            <p style={{ ...hintStyle, color: "var(--warn)" }}>{copy.lead.zipUnknown}</p>
          )}
          {bad.zip && <p style={{ ...hintStyle, color: "var(--danger)" }}>{bad.zip}</p>}
          {/*
           * The verdict word and the fee are the same measurement the coverage panel
           * prints, from `coverage()` and `visitFee()`, and the tints are its tints. A
           * rider who checked the map and then lands here must get one answer, which is
           * why neither string carries a radius of its own.
           */}
          {band && (
            <p style={{ margin: "7px 0 0" }}>
              <Chip color={VERDICT_TONE[band]}>{verdictWord(band)}</Chip>
            </p>
          )}
          {band === "outside" ? (
            <p style={{ ...hintStyle, color: "var(--warn)", lineHeight: 1.6 }}>{line}</p>
          ) : (
            line && <p className="muted" style={{ ...hintStyle, lineHeight: 1.6 }}>{line}</p>
          )}
        </div>
      </div>

      {/* One column on a phone, paired only when there is genuinely room for two 46px rows. */}
      <div
        style={{
          display: "grid",
          gap: 11,
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 210px), 1fr))",
        }}
      >
        <div>
          <label htmlFor={emailId} style={labelStyle}>
            {copy.lead.emailLabel}
          </label>
          <input
            id={emailId}
            ref={emailField}
            className="field"
            style={inputStyle}
            placeholder={copy.lead.emailPlaceholder}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            type="email"
            inputMode="email"
            autoComplete="email"
            aria-invalid={bad.email || bad.reply ? true : undefined}
          />
          {(bad.email || bad.reply) && (
            <p style={{ ...hintStyle, color: "var(--danger)" }}>{bad.email ?? bad.reply}</p>
          )}
        </div>
        <div>
          <label htmlFor={phoneId} style={labelStyle}>
            {copy.lead.phoneLabel}
          </label>
          <input
            id={phoneId}
            ref={phoneField}
            className="field"
            style={inputStyle}
            placeholder={copy.lead.phonePlaceholder}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            aria-invalid={bad.phone ? true : undefined}
          />
          {bad.phone ? (
            <p style={{ ...hintStyle, color: "var(--danger)" }}>{bad.phone}</p>
          ) : (
            <p className="muted" style={hintStyle}>
              {copy.lead.phoneHint}
            </p>
          )}
        </div>
      </div>

      <div>
        <label htmlFor={messageId} style={labelStyle}>
          {carried ? copy.lead.messageLabelCheck : copy.lead.messageLabel}
        </label>
        <textarea
          id={messageId}
          ref={notesField}
          className="field"
          placeholder={carried ? copy.lead.messagePlaceholderCheck : copy.lead.messagePlaceholder}
          rows={compact ? 2 : 4}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={NOTES_MAX}
          aria-invalid={bad.notes ? true : undefined}
          style={{ resize: "vertical", fontFamily: "inherit", fontSize: "calc(16px * var(--text-scale))", minHeight: compact ? 58 : 92 }}
        />
        {bad.notes && <p style={{ ...hintStyle, color: "var(--danger)" }}>{bad.notes}</p>}
      </div>

      {ENDPOINT === "/api/lead" ? (
        <div>
          <span style={labelStyle}>{copy.lead.photoLabel}</span>
          {photo ? (
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <img src={photo} alt={copy.lead.photoAlt} style={{ width: 96, height: 96, objectFit: "cover", borderRadius: 10 }} />
              <button type="button" className="btn btn-ghost" onClick={() => setPhoto("")}>
                {copy.lead.photoRemove}
              </button>
            </div>
          ) : (
            <label className="btn btn-ghost lead-photo">
              {copy.lead.photoAdd}
              <input
                type="file"
                accept="image/*"
                className="hmp-sr"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  setPhotoBad(false);
                  shrinkPhoto(file).then(setPhoto, () => setPhotoBad(true));
                }}
              />
            </label>
          )}
          {photoBad ? (
            <p role="alert" style={{ ...hintStyle, color: "var(--danger)" }}>
              {copy.lead.photoBad}
            </p>
          ) : null}
        </div>
      ) : null}

      {fail && (
        <div role="alert" style={{ ...hintStyle, color: "var(--danger)", lineHeight: 1.6, fontSize: "calc(13.6px * var(--text-scale))" }}>
          {fail} <ContactHelp />
        </div>
      )}

      {/* The submit button is the last thing in the column, full width, 48px tall: on a
          phone at a workbench it should be reachable without hunting for it. */}
      <button
        type="submit"
        className="btn btn-primary"
        disabled={status === "sending"}
        aria-busy={status === "sending" || undefined}
        style={{ width: "100%", minHeight: 48 }}
      >
        {status === "sending"
          ? copy.lead.sending
          : band === "outside"
            ? copy.lead.submitCtaFar
            : compact
              ? copy.lead.submitCtaCompact
              : copy.lead.submitCta}
      </button>
      <p className="muted" style={{ ...hintStyle, fontSize: "calc(13px * var(--text-scale))" }}>
        {copy.lead.privacyNote} {copy.lead.payBefore}
        {s.payment}
        {copy.lead.payAfter}
      </p>
    </form>
  );
}

/** Redrawn at 1280px as a new JPEG, which also drops the place and phone details a camera hides in the file. */
async function shrinkPhoto(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const k = Math.min(1, 1280 / Math.max(img.width, img.height));
  const box = document.createElement("canvas");
  box.width = Math.round(img.width * k);
  box.height = Math.round(img.height * k);
  box.getContext("2d")!.drawImage(img, 0, 0, box.width, box.height);
  img.close();
  return box.toDataURL("image/jpeg", 0.78);
}

/**
 * The sent panel repeats back what was actually filed, because the fields are gone with
 * the form and a rider who is not sure it took would rather see their own bike and ZIP
 * than wonder.
 */
function payloadSummary(bike: string, zip: string): string {
  return [bike.trim() || copy.lead.notGiven, zip.trim() || copy.lead.notGiven].join(" · ");
}
