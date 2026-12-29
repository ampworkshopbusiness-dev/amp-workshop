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
 * form, so a fleet enquiry lands in the Log with the rest.
 */
export const FLEET_PER_BIKE_USD = 25;
export const FLEET_MIN_BIKES = 3;
const FLEET_MAX_SLIDER = 20;

const CHECKS = ["Brakes", "Tires", "Chain", "Wiring", "Bolts"] as const;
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

const COVERS = [
  { t: "Brakes", d: "Pads, rotors, lever feel and cable or hydraulic bite." },
  { t: "Tires", d: "Pressure, wear, cuts and sidewall damage." },
  { t: "Chain and drivetrain", d: "Stretch, lube, shifting and pedal-assist sensors." },
  { t: "Wiring and connectors", d: "Loose plugs, chafed cables, water in the display." },
  { t: "Bolts and torque", d: "Stem, bars, axles, racks and kickstands." },
  { t: "Test ride", d: "Every bike gets ridden before it goes back on the floor." },
];

const STEPS = [
  { t: "Tell me about your fleet", d: "How many e-bikes, which models, and where they live." },
  { t: "First visit is free", d: "I check every bike on site and tell you what each one needs." },
  { t: "Then once a month", d: "Same day each month, billed by Zelle. Broken bikes jump my queue." },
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
          <p className="fl-kicker">Fleet care for rental shops and businesses</p>
          <h1 className="fl-title">
            Keep every rental <span>e‑bike</span> earning.
          </h1>
          <p className="fl-lede">
            Once a month I come to you and check every e-bike in your fleet. When one breaks between visits, it goes to the front of my queue.
          </p>
          <div className="fl-acts">
            <a className="btn btn-primary" href="#fleet-quote">
              Book a free first visit
            </a>
            <a className="btn btn-ghost" href="#fleet-price">
              ${FLEET_PER_BIKE_USD} a bike, monthly
            </a>
          </div>
          <dl className="fl-proof">
            <div>
              <dt>Rating</dt>
              <dd>
                {copy.home.ratingValue}★ <small>{copy.home.reviewCount}</small>
              </dd>
            </div>
            <div>
              <dt>Clients</dt>
              <dd>{s.clientsServed}+</dd>
            </div>
            <div>
              <dt>Models</dt>
              <dd>{s.modelsWorkedOn}+</dd>
            </div>
            <div>
              <dt>Range</dt>
              <dd>
                {s.radiusMiles} mi <small>from {s.from}</small>
              </dd>
            </div>
          </dl>
        </div>

        <figure className="fl-sheet" aria-label="Example inspection sheet: eight bikes checked, one flagged for brake pads">
          <header className="fl-sheet-head">
            <span>Monthly check</span>
            <span className="fl-sheet-date">Fleet of 8</span>
          </header>
          <div className="fl-grid" role="table">
            <div className="fl-row fl-row-head" role="row">
              <span role="columnheader">Bike</span>
              {CHECKS.map((c) => (
                <span key={c} role="columnheader">
                  {c}
                </span>
              ))}
            </div>
            {BOARD.map((b, r) => (
              <div className="fl-row" role="row" key={b.id} style={{ "--r": r } as CSSProperties}>
                <span className="fl-bike" role="cell">
                  #{b.id}
                </span>
                {CHECKS.map((c, i) => (
                  <span
                    key={c}
                    role="cell"
                    className={i === b.flag ? "fl-cell fl-flag" : "fl-cell"}
                    style={{ "--i": r * CHECKS.length + i } as CSSProperties}
                    aria-label={i === b.flag ? `${c}: needs attention` : `${c}: passed`}
                  >
                    {i === b.flag ? "!" : "✓"}
                  </span>
                ))}
              </div>
            ))}
            <span className="fl-scan" aria-hidden="true" />
          </div>
          <figcaption className="fl-sheet-foot">
            <span>8 of 8 checked</span>
            <span className="fl-sheet-flag">#04 brake pads worn, flagged for you</span>
          </figcaption>
        </figure>
      </section>

      <section className="fl-covers">
        <header className="fl-head">
          <h2>What every visit covers</h2>
          <p>The same checks on every bike, every month, so small problems never become a bike sitting in the back.</p>
        </header>
        <ul>
          {COVERS.map((c) => (
            <li key={c.t}>
              <span className="fl-tick" aria-hidden="true">
                ✓
              </span>
              <strong>{c.t}</strong>
              <span>{c.d}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="fl-price" id="fleet-price">
        <div className="fl-price-calc">
          <h2>One price per bike</h2>
          <label htmlFor="fleet-bikes" className="fl-slider-label">
            Bikes in your fleet <output htmlFor="fleet-bikes">{bikes}</output>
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
            <span>a month</span>
          </p>
          <p className="fl-muted">
            {bikes} × ${FLEET_PER_BIKE_USD}. Less than a dollar a day per bike. More than {FLEET_MAX_SLIDER} bikes? Ask me for a quote.
          </p>
        </div>
        <dl className="fl-terms">
          <div>
            <dt>Included</dt>
            <dd>A monthly check of every bike, on site, plus priority booking for breakdowns.</dd>
          </div>
          <div>
            <dt>Repairs</dt>
            <dd>
              Billed at ${s.hourlyRateUsd}/hr with an estimate first. You buy the parts, so you always see what they cost.
            </dd>
          </div>
          <div>
            <dt>Payment</dt>
            <dd>Zelle, monthly. Month to month.</dd>
          </div>
          <div>
            <dt>Minimum</dt>
            <dd>{FLEET_MIN_BIKES} bikes. All your bikes are checked in one visit, so you're never waiting on a second trip.</dd>
          </div>
        </dl>
        <p className="fl-why">
          Local shops rent e-bikes for about $70 to $120 a day. One day off the floor costs roughly what three months of checks
          cost for that bike.
        </p>
      </section>

      <section className="fl-steps">
        <h2>How it starts</h2>
        <ol>
          {STEPS.map((x) => (
            <li key={x.t}>
              <strong>{x.t}</strong>
              <span>{x.d}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="fl-quote" id="fleet-quote">
        <div className="fl-quote-side">
          <h2>Book your free first visit</h2>
          <p>
            I'm a student mechanic based in {s.from}, covering {s.radiusMiles} miles around it, including San Jose and Santa Cruz.{" "}
            {s.replyPromise}.
          </p>
          <p className="fl-muted">
            Rather talk? <a href={`tel:${site.contactPhone.replace(/\D/g, "")}`}>{site.contactPhone}</a> or{" "}
            <a href={`mailto:${site.contactEmail}?subject=Fleet%20care`}>{site.contactEmail}</a>
          </p>
          <p className="fl-muted">
            Just one bike? <Link to="/service">See regular repairs</Link>.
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
    if (!business.trim()) return (setFail("Add your business name."), setStatus("error"));
    if (!/@/.test(contact) && digits < 7) return (setFail("Add an email address or a phone number I can reply to."), setStatus("error"));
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
      setFail(data.error || "That didn't go through. Try again, or email me instead.");
      setStatus("error");
    } catch {
      setFail("You look offline. Try again, or email me instead.");
      setStatus("error");
    }
  }

  if (status === "sent") {
    return (
      <div className="fl-form fl-sent" role="status">
        <span className="fl-tick fl-tick-big" aria-hidden="true">
          ✓
        </span>
        <h3>Got it</h3>
        <p>I'll reply with a time for your free first visit. {site.service.replyPromise}.</p>
      </div>
    );
  }

  return (
    <form className="fl-form" onSubmit={send} noValidate>
      <label>
        <span>Business name</span>
        <input className="field" value={business} onChange={(e) => setBusiness(e.target.value)} autoComplete="organization" required />
      </label>
      <label>
        <span>Your name</span>
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
      </label>
      <label>
        <span>Email or phone</span>
        <input className="field" value={contact} onChange={(e) => setContact(e.target.value)} autoComplete="email" required />
      </label>
      <div className="fl-form-pair">
        <label>
          <span>Number of e-bikes</span>
          <input className="field" value={count} onChange={(e) => setCount(e.target.value)} inputMode="numeric" />
        </label>
        <label>
          <span>Town or ZIP</span>
          <input className="field" value={zip} onChange={(e) => setZip(e.target.value)} autoComplete="postal-code" />
        </label>
      </div>
      <label>
        <span>Models, or anything I should know</span>
        <textarea className="field" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      {status === "error" && fail ? (
        <p className="fl-fail" role="alert">
          {fail} <a href={`mailto:${site.contactEmail}?subject=Fleet%20care`}>{site.contactEmail}</a>
        </p>
      ) : null}
      <button className="btn btn-primary" type="submit" disabled={status === "sending"}>
        {status === "sending" ? "Sending…" : "Request my free visit"}
      </button>
    </form>
  );
}
