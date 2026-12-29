import { useState, type CSSProperties, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { site } from "../data";
import { copy } from "../data/copy";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";
import { captchaConfigured, solve } from "../lib/captcha";
import "../styles/fleet.css";

/**
 * `/fleet` - the page sent to rental shops and businesses by email.
 *
 * One offer, one price: a monthly visit that checks every e-bike on site, plus priority
 * booking when one breaks. Repairs bill at the normal hourly rate; parts are bought by
 * the business. The quote form posts to the same `/api/lead` endpoint as the repair
 * form, so a fleet inquiry lands in the Log with the rest.
 */
const c = copy.fleet;
const FLEET_PER_BIKE_USD = c.perBikeUsd;
const FLEET_MIN_BIKES = c.minBikes;
const FLEET_MAX_SLIDER = 20;

const CHECKS = c.sheet.checks;
/** The demo sheet: one bike gets flagged, the rest pass. Index into CHECKS. */
const BOARD = [
  { id: "01", flag: -1 },
  { id: "02", flag: -1 },
  { id: "03", flag: -1 },
  { id: "04", flag: 0 },
  { id: "05", flag: -1 },
  { id: "06", flag: -1 },
  { id: "07", flag: -1 },
  { id: "08", flag: -1 },
];

type Status = "idle" | "sending" | "sent" | "error";

export function Fleet() {
  useSeo(pageMeta("/fleet"));
  const s = site.service;
  const [bikes, setBikes] = useState(8);
  const monthly = Math.max(bikes, FLEET_MIN_BIKES) * FLEET_PER_BIKE_USD;

  return (
    <div className="fl">
      <section className="fl-hero">
        <div className="fl-hero-words">
          <p className="fl-kicker">{c.kicker}</p>
          <h1 className="fl-title">
            {c.titleBefore} <span>{c.titleMark}</span> {c.titleAfter}
          </h1>
          <p className="fl-lede">
            {c.lede}
          </p>
          <div className="fl-acts">
            <a className="btn btn-primary" href="#fleet-quote">
              {c.bookCta}
            </a>
            <a className="btn btn-ghost" href="#fleet-price">
              ${FLEET_PER_BIKE_USD} {c.priceCta}
            </a>
          </div>
          <dl className="fl-proof">
            <div>
              <dt>{c.proof.rating}</dt>
              <dd>
                {copy.home.ratingValue}★ <small>{copy.home.reviewCount}</small>
              </dd>
            </div>
            <div>
              <dt>{c.proof.clients}</dt>
              <dd>{s.clientsServed}+</dd>
            </div>
            <div>
              <dt>{c.proof.models}</dt>
              <dd>{s.modelsWorkedOn}+</dd>
            </div>
            <div>
              <dt>{c.proof.range}</dt>
              <dd>
                {s.radiusMiles} mi <small>{c.proof.from} {s.from}</small>
              </dd>
            </div>
          </dl>
        </div>

        <figure className="fl-sheet" aria-label={c.sheet.label}>
          <header className="fl-sheet-head">
            <span>{c.sheet.title}</span>
            <span className="fl-sheet-date">{c.sheet.size}</span>
          </header>
          <div className="fl-grid" role="table">
            <div className="fl-row fl-row-head" role="row">
              <span role="columnheader">{c.sheet.bike}</span>
              {CHECKS.map((k) => (
                <span key={k} role="columnheader">
                  {k}
                </span>
              ))}
            </div>
            {BOARD.map((b, r) => (
              <div className="fl-row" role="row" key={b.id} style={{ "--r": r } as CSSProperties}>
                <span className="fl-bike" role="cell">
                  #{b.id}
                </span>
                {CHECKS.map((k, i) => (
                  <span
                    key={k}
                    role="cell"
                    className={i === b.flag ? "fl-cell fl-flag" : "fl-cell"}
                    style={{ "--i": r * CHECKS.length + i } as CSSProperties}
                    aria-label={i === b.flag ? `${k}: ${c.sheet.flagged}` : `${k}: ${c.sheet.passed}`}
                  >
                    {i === b.flag ? "!" : "✓"}
                  </span>
                ))}
              </div>
            ))}
          </div>
          <figcaption className="fl-sheet-foot">
            <span>{c.sheet.done}</span>
            <span className="fl-sheet-flag">{c.sheet.note}</span>
          </figcaption>
        </figure>
      </section>

      <section className="fl-covers">
        <header className="fl-head">
          <h2>{c.coversTitle}</h2>
          <p>{c.coversNote}</p>
        </header>
        <ul>
          {c.covers.map((x) => (
            <li key={x.t}>
              <span className="fl-tick" aria-hidden="true">
                ✓
              </span>
              <strong>{x.t}</strong>
              <span>{x.d}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="fl-price" id="fleet-price">
        <div className="fl-price-calc">
          <h2>{c.priceTitle}</h2>
          <label htmlFor="fleet-bikes" className="fl-slider-label">
            {c.sliderLabel} <output htmlFor="fleet-bikes">{bikes}</output>
          </label>
          <input
            id="fleet-bikes"
            type="range"
            min={FLEET_MIN_BIKES}
            max={FLEET_MAX_SLIDER}
            value={bikes}
            onChange={(e) => setBikes(Number(e.target.value))}
            style={{ "--fill": `${((bikes - FLEET_MIN_BIKES) / (FLEET_MAX_SLIDER - FLEET_MIN_BIKES)) * 100}%` } as CSSProperties}
          />
          <p className="fl-total">
            <strong>${monthly}</strong>
            <span>{c.perMonth}</span>
          </p>
          <p className="fl-muted">
            {bikes} × ${FLEET_PER_BIKE_USD}. {c.dayNote} {c.moreBefore} {FLEET_MAX_SLIDER} {c.moreAfter}
          </p>
        </div>
        <dl className="fl-terms">
          <div>
            <dt>{c.includedLabel}</dt>
            <dd>{c.included}</dd>
          </div>
          <div>
            <dt>{c.repairsLabel}</dt>
            <dd>
              {c.repairsBefore} ${s.hourlyRateUsd}/hr {c.repairsAfter}
            </dd>
          </div>
          <div>
            <dt>{c.paymentLabel}</dt>
            <dd>{c.payment}</dd>
          </div>
          <div>
            <dt>{c.minimumLabel}</dt>
            <dd>{FLEET_MIN_BIKES} {c.minimum}</dd>
          </div>
        </dl>
        <p className="fl-why">
          {c.why}
        </p>
      </section>

      <section className="fl-steps">
        <h2>{c.stepsTitle}</h2>
        <ol>
          {c.steps.map((x) => (
            <li key={x.t}>
              <strong>{x.t}</strong>
              <span>{x.d}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="fl-quote" id="fleet-quote">
        <div className="fl-quote-side">
          <h2>{c.quoteTitle}</h2>
          <p>
            {c.aboutBefore} {s.from}, {c.aboutMiddle} {s.radiusMiles} {c.aboutAfter}{" "}
            {s.replyPromise}.
          </p>
          <p className="fl-muted">
            {c.talk} <a href={`tel:${site.contactPhone.replace(/\D/g, "")}`}>{site.contactPhone}</a> {c.or}{" "}
            <a href={`mailto:${site.contactEmail}?subject=Fleet%20care`}>{site.contactEmail}</a>
          </p>
          <p className="fl-muted">
            {c.oneBike} <Link to="/service">{c.oneBikeLink}</Link>.
          </p>
        </div>
        <FleetForm />
      </section>
    </div>
  );
}

function FleetForm() {
  const [business, setBusiness] = useState("");
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [count, setCount] = useState("");
  const [zip, setZip] = useState("");
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [fail, setFail] = useState("");

  async function send(e: FormEvent) {
    e.preventDefault();
    const digits = contact.replace(/\D/g, "").length;
    if (!business.trim()) return (setFail(c.form.needBusiness), setStatus("error"));
    if (!/@/.test(contact) && digits < 7) return (setFail(c.form.needContact), setStatus("error"));
    setStatus("sending");
    setFail("");
    try {
      const token = captchaConfigured() ? await solve("lead") : "";
      const res = await fetch("/api/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contact: contact.trim(),
          bike: `Fleet: ${count.trim() || "?"} e-bikes`,
          zip: zip.trim(),
          message: [`Business: ${business.trim()}`, name.trim() && `Name: ${name.trim()}`, `Fleet size: ${count.trim() || "not given"}`, notes.trim() && `Notes: ${notes.trim()}`]
            .filter(Boolean)
            .join("\n"),
          page: "/fleet",
          context: `Fleet care request ($${FLEET_PER_BIKE_USD}/bike/month, free first visit)`,
          turnstile: token || undefined,
        }),
      });
      if (res.ok) return setStatus("sent");
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setFail(data.error || c.form.failed);
      setStatus("error");
    } catch {
      setFail(c.form.offline);
      setStatus("error");
    }
  }

  if (status === "sent") {
    return (
      <div className="fl-form fl-sent" role="status">
        <span className="fl-tick fl-tick-big" aria-hidden="true">
          ✓
        </span>
        <h3>{c.form.sentTitle}</h3>
        <p>{c.form.sent} {site.service.replyPromise}.</p>
      </div>
    );
  }

  return (
    <form className="fl-form" onSubmit={send} noValidate>
      <label>
        <span>{c.form.business}</span>
        <input className="field" value={business} onChange={(e) => setBusiness(e.target.value)} autoComplete="organization" required />
      </label>
      <label>
        <span>{c.form.name}</span>
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
      </label>
      <label>
        <span>{c.form.contact}</span>
        <input className="field" value={contact} onChange={(e) => setContact(e.target.value)} autoComplete="email" required />
      </label>
      <div className="fl-form-pair">
        <label>
          <span>{c.form.count}</span>
          <input className="field" value={count} onChange={(e) => setCount(e.target.value)} inputMode="numeric" />
        </label>
        <label>
          <span>{c.form.zip}</span>
          <input className="field" value={zip} onChange={(e) => setZip(e.target.value)} autoComplete="postal-code" />
        </label>
      </div>
      <label>
        <span>{c.form.notes}</span>
        <textarea className="field" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      {status === "error" && fail ? (
        <p className="fl-fail" role="alert">
          {fail} <a href={`mailto:${site.contactEmail}?subject=Fleet%20care`}>{site.contactEmail}</a>
        </p>
      ) : null}
      <button className="btn btn-primary" type="submit" disabled={status === "sending"}>
        {status === "sending" ? c.form.sending : c.form.send}
      </button>
    </form>
  );
}
