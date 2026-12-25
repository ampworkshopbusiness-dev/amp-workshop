import { noteDeed } from "../../lib/deeds";
import { useState, type CSSProperties, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { StateMap } from "../map/StateMap";
import { Roll } from "./Roll";
import { LeadForm } from "../money/LeadForm";
import { useEntitlement } from "../money/PremiumGate";
import { discountVisitFee } from "../../config/benefits";
import { site } from "../../data";
import { copy } from "../../data/copy";
import {
  BASE,
  coverage,
  dropoffMode,
  dropoffPlace,
  milesBetween,
  nearestPlace,
  visitFee,
  type DropoffMode,
  type LatLng,
} from "../../data/geo";

type Source = "zip" | "gps" | "map";

interface Probe extends LatLng {
  label: string;
  source: Source;
  zip?: string;
}

/** Free tier of a ZIP lookup: a public endpoint, no key, no account of ours to run. */
async function lookupZip(zip: string): Promise<{ label: string; lat: number; lon: number }> {
  const res = await fetch(`https://api.zippopotam.us/US/${zip}`);
  if (res.status === 404) throw new Error(copy.coverage.zipMissing);
  if (!res.ok) throw new Error(copy.coverage.zipOffline);
  const data = await res.json();
  const place = data?.places?.[0];
  if (!place) throw new Error(copy.coverage.zipNoCoords);
  return {
    label: `${place["place name"]}${data.state_abbr ? `, ${data.state_abbr}` : ""}`,
    lat: Number(place.latitude),
    lon: Number(place.longitude),
  };
}

/*
 * The band no longer picks a colour here. `hmp-band--inside|edge|outside` on the verdict box
 * sets one `--verdict`, and the figure, the verdict word and the box's leading edge all read
 * it, so the three of them cannot disagree the way three separate inline values could. The
 * verdict words themselves stay in `copy.coverage.verdict`.
 */

/**
 * The way to book that makes the drive maths irrelevant - and the reason this reader
 * should or should not be walked toward it.
 *
 * One rule from `geo.ts` picks between three states: `near` when the curb is a short
 * trip for them, `past` when there is no house call to book in the first place, and
 * `mention` for everyone else - close to the base and far from the curb, where a visit
 * is simply the easier option and pushing the curb would lose the job. Only the first
 * two get the volt treatment; the third stays a flat sentence so the panel is not
 * shouting at someone the rule does not apply to.
 *
 * The fact every state keeps straight: the callout pays for the drive the motorcycle makes, so
 * a visit to the curb town is not free - only the handoff at the curb is. The address
 * stays off the page; it goes in the reply once the job is booked.
 */
function DropoffNote({
  town,
  mode,
  curbMiles,
  curbRadiusMiles,
  pastMiles,
  fee,
}: {
  town: string;
  mode: DropoffMode;
  curbMiles: number;
  /** The ring the map draws, which is what the `near` sentence quotes. */
  curbRadiusMiles: number;
  pastMiles: number;
  fee: number;
}) {
  const c = copy.coverage;
  const pushed = mode !== "mention";
  return (
    <div className={`panel hmp-cv-drop${pushed ? " hmp-cv-drop--push" : ""}`}>
      {/* Amber, matching the curb on the map above it: one place, one color, even
          though the site's own accent is green. */}
      <p className="hmp-cv-title">{c.dropoffTitle} {town}</p>
      <p className={pushed ? "hmp-cv-body hmp-cv-body--ink" : "muted hmp-cv-body"}>
        {mode === "near" ? (
          <>
            {c.dropoffWhyNearBefore}
            {curbRadiusMiles}
            {c.dropoffWhyNearMiddle}
            {fee}
            {c.dropoffWhyNearAfter}
          </>
        ) : mode === "past" ? (
          <>
            {c.dropoffWhyPastBefore}
            {pastMiles.toFixed(0)}
            {c.dropoffWhyPastMiddle}
            {curbMiles.toFixed(0)}
            {c.dropoffWhyPastAfter}
          </>
        ) : (
          c.dropoffBody
        )}
        {pushed ? ` ${c.dropoffPushBody}` : null}
      </p>
    </div>
  );
}

/**
 * The service area, folded into the home page.
 *
 * The map, the ZIP check and the drive cost are one thing to a reader, so they live
 * in one block rather than behind a tab of their own. Everything is measured from
 * `site.service.radiusMiles` and computed from coordinates, so changing the radius in
 * the editing panel redraws the ring, the town labels and the drive cost together
 * instead of leaving a stale number behind. A place is chosen by tapping the map, by
 * ZIP or by location - not by a list of towns, which was removed at the owner's
 * request once the map itself named them.
 */
export function CoveragePanel() {
  const s = site.service;
  const c = copy.coverage;
  const { member } = useEntitlement();
  const [probe, setProbe] = useState<Probe | null>(null);
  const [zip, setZip] = useState("");
  const [zipBusy, setZipBusy] = useState(false);
  const [zipError, setZipError] = useState("");
  const [gpsError, setGpsError] = useState("");

  /** The curb the panel measures against, resolved from the town the settings name. */
  const curb = dropoffPlace(s.dropoffTown);
  /** The curb is the base address, so the lead note says the distance once, not twice. */
  const curbIsBase = curb.name === BASE.name;
  const miles = probe ? milesBetween(BASE, probe) : null;
  const curbMiles = probe ? milesBetween(curb, probe) : null;
  const band = miles === null ? null : coverage(miles, s.radiusMiles);
  const mode: DropoffMode =
    miles === null || curbMiles === null
      ? "mention"
      : dropoffMode(miles, curbMiles, s.radiusMiles, s.dropoffMiles);

  function fromMap(p: LatLng) {
    const n = nearestPlace(p);
    noteDeed("map");
    setProbe({
      ...p,
      label: n.miles <= 12 ? `${copy.coverage.mapNear} ${n.name}` : copy.coverage.mapPoint,
      source: "map",
    });
    setZipError("");
    setGpsError("");
  }

  async function checkZip(e: FormEvent) {
    e.preventDefault();
    const clean = zip.trim();
    if (!/^\d{5}$/.test(clean)) {
      setZipError(copy.coverage.zipInvalid);
      return;
    }
    setZipBusy(true);
    setZipError("");
    try {
      const found = await lookupZip(clean);
      setProbe({ lat: found.lat, lon: found.lon, label: found.label, source: "zip", zip: clean });
      setGpsError("");
    } catch (err) {
      setZipError(err instanceof Error ? err.message : copy.coverage.zipNotFound);
      setProbe(null);
    } finally {
      setZipBusy(false);
    }
  }

  function useMyLocation() {
    setGpsError("");
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsError(copy.coverage.gpsUnavailable);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        const n = nearestPlace(p);
        setProbe({
          ...p,
          label: `${copy.coverage.youLead} (${
            n.miles <= 12 ? `${copy.coverage.mapNear} ${n.name}` : copy.coverage.onTheMap
          })`,
          source: "gps",
        });
        setZipError("");
      },
      () => setGpsError(copy.coverage.gpsBlocked),
      { timeout: 12000, maximumAge: 300000 },
    );
  }

  const plan = member.active ? member.plan : null;
  const standard = miles === null ? s.calloutUsd : visitFee(miles, s.calloutUsd);
  const fee = discountVisitFee(standard, plan);
  /** The drive is what sets the fee once it costs more than the flat rate. */
  const byDrive = standard > s.calloutUsd;
  const tone = band === "inside" ? "var(--n-green)" : band === "edge" ? "var(--n-amber)" : "var(--n-pink)";
  const toBook = () => document.getElementById("map-book")?.scrollIntoView({ behavior: "smooth", block: "start" });
  const priced = band !== null && band !== "outside";

  return (
    <div className="qm">
      <div className="qm-board neon">
        <div className="qm-map">
          <StateMap
            base={BASE}
            curb={curb}
            curbMiles={s.dropoffMiles}
            radiusMiles={s.radiusMiles}
            probe={probe}
            onProbe={fromMap}
            tone={band === "edge" ? "#ffb43d" : band === "outside" ? "#ff4fa3" : "#2ee6a0"}
            tag={priced ? `$${fee}` : undefined}
          />
        </div>

        <aside className="qm-side">
          <form onSubmit={checkZip} className="qm-form">
            <label htmlFor="zip-check">{c.zipLabel}</label>
            <div className="qm-zip">
              <input
                id="zip-check"
                value={zip}
                onChange={(e) => setZip(e.target.value.replace(/[^\d]/g, "").slice(0, 5))}
                inputMode="numeric"
                autoComplete="postal-code"
                placeholder="95032"
              />
              <button type="submit" className="btn btn-primary" disabled={zipBusy}>
                {zipBusy ? c.checking : c.quoteCta}
              </button>
            </div>
            {zipError ? <p className="hmp-cv-error" role="alert">{zipError}</p> : null}
            <button type="button" className="qm-gps" onClick={useMyLocation}>
              {c.gpsCta}
            </button>
            {gpsError ? <p className="hmp-cv-error hmp-cv-error--warn" role="alert">{gpsError}</p> : null}
          </form>

          <div className="qm-quote" aria-live="polite" style={{ "--tone": tone } as CSSProperties}>
            {band && miles !== null ? (
              <div key={`${miles.toFixed(1)}`} className="qm-quote-in">
                <p className="qm-call">{c.verdict[band]}</p>
                {priced ? (
                  <>
                    <p className="qm-fee">
                      <Roll value={`$${fee}`} />
                      <span>{fee < standard ? c.quoteMemberFee : c.quoteFee}</span>
                    </p>
                    <p>
                      {byDrive ? c.quoteDrive : c.quoteFlat} {c.quoteLabor.replace("{rate}", String(s.hourlyRateUsd))}
                    </p>
                    {fee < standard ? (
                      <p>
                        {c.memberStandardBefore}
                        {standard}
                        {c.memberSaves}
                        {standard - fee}
                      </p>
                    ) : null}
                  </>
                ) : (
                  <p>
                    {c.outsideBefore}{" "}
                    <Link to="/library" className="hmp-link hmp-tone--volt">
                      {c.outsideLink}
                    </Link>{" "}
                    {c.outsideAfter}
                  </p>
                )}
                <p className="qm-where">
                  {probe?.label}, {miles.toFixed(0)} {c.milesLead} {BASE.name}
                </p>
                {band === "edge" ? (
                  <p>
                    {c.edgeBefore} {(miles - s.radiusMiles).toFixed(0)} {c.edgeAfter}
                  </p>
                ) : null}
                {mode !== "mention" && curbMiles !== null ? (
                  <div className="qm-drop">
                    <p className="qm-drop-title">{mode === "near" ? c.drop.near : c.drop.past}</p>
                    <p className="qm-drop-fee">
                      <b>{c.drop.free}</b> {c.drop.freeLabel.replace("{town}", curb.name)}
                    </p>
                    <p>{mode === "near" ? c.drop.nearBody.replace("{fee}", String(fee)) : c.drop.pastBody.replace("{miles}", curbMiles.toFixed(0))}</p>
                    <button type="button" className="btn qm-drop-btn" onClick={toBook}>
                      {c.dropoffBookTitle}
                    </button>
                  </div>
                ) : null}
                {band === "outside" ? null : (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={toBook}
                >
                  {band === "inside" ? c.bookTitle : c.askTitle}
                </button>
                )}
              </div>
            ) : (
              <>
                <p className="qm-fee qm-fee--from">
                  ${s.calloutUsd}
                  <span>{c.quoteFrom}</span>
                </p>
                <p>{c.quoteHow}</p>
              </>
            )}
          </div>
        </aside>
      </div>
      <p className="qm-credit">
        {c.mapCurbNote} {c.mapCreditBefore} {BASE.name}
        {c.mapCreditAfter}
      </p>

      {/*
       * The drop-off note travels with the booking box rather than staying at the bottom of
       * the rail, because it is the reason the box is being offered: at desktop width the rail
       * spans two rows, so the sentence that says "drop it at the curb" was ending up under a
       * tall column while the form it argues for sat on the other side, under the map.
       */}
      {band ? (
        <div className="coverage-book" id="map-book">
          {miles !== null && curbMiles !== null ? (
            <DropoffNote
              town={curb.name}
              mode={mode}
              curbMiles={curbMiles}
              curbRadiusMiles={s.dropoffMiles}
              pastMiles={Math.max(0, miles - s.radiusMiles)}
              fee={discountVisitFee(visitFee(miles, s.calloutUsd), member.active ? member.plan : null)}
            />
          ) : null}
          <div className="panel hmp-cv-book">
            <h3
              className={`t-h3 hmp-cv-book-title${
                band === "outside"
                  ? " hmp-cv-book-title--outside"
                  : band === "inside"
                    ? " hmp-cv-book-title--inside"
                    : ""
              }`}
            >
              {/* Amber only where the heading is naming the curb, so the color means the
                  same thing here as it does on the map above it. Past the line the only
                  thing on offer is the curb, so the heading says so. */}
              {band === "inside" ? c.bookTitle : band === "outside" ? c.dropoffBookTitle : c.askTitle}
            </h3>
            <LeadForm
              compact
              initialZip={probe?.zip ?? zip}
              context={`Service-area check: ${probe?.label ?? ""}, ${miles?.toFixed(0) ?? "?"} miles from ${BASE.name}${
                curbIsBase ? "" : ` and ${curbMiles?.toFixed(0) ?? "?"} from the ${curb.name} curb`
              } (straight-line, ${s.radiusMiles} mile radius).`}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
