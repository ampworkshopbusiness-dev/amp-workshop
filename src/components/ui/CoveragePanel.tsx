import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { AreaMap } from "./AreaMap";
import { Roll } from "./Roll";
import { LeadForm } from "../money/LeadForm";
import { useEntitlement } from "../money/PremiumGate";
import { discountVisitFee } from "../../config/benefits";
import { site } from "../../data";
import { copy } from "../../data/copy";
import {
  BASE,
  HOTSPOTS,
  ROAD_FACTOR,
  TRAVEL_MILES_PER_USD,
  coverage,
  dropoffMode,
  dropoffPlace,
  milesBetween,
  nearestPlace,
  travelEstimate,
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
 * The drive, priced the way the shop actually charges it: the flat visit fee, or
 * the cost of the drive when the drive is more - the bigger number replaces the
 * smaller one, it never stacks on top of it.
 *
 * Fuel and wear is what the drive figure measures, counted round trip and stretched
 * to road distance, so a 4-mile job and a 45-mile job are the same fee until the
 * drive outgrows it. That crossover is the only reason the number is on the page.
 */
function TravelCard({ oneWayMiles, calloutUsd, memberPlan }: { oneWayMiles: number; calloutUsd: number; memberPlan?: string | null }) {
  const t = travelEstimate(oneWayMiles);
  // Two numbers, and the page has to say which one it is showing: `drive` is what the
  // trip costs to run, `fee` is what the visit is billed - the bigger of the drive and
  // the flat rate, from the same helper the worked examples use. The headline is the
  // fee, because that is the number being paid; the drive figure only belongs in the
  // sentence that explains it.
  const drive = Math.round(t.usd);
  const standardFee = visitFee(oneWayMiles, calloutUsd);
  const fee = discountVisitFee(standardFee, memberPlan);
  const memberPrice = fee < standardFee;
  const past = drive > calloutUsd;
  const c = copy.coverage;
  return (
    <div className="panel hmp-cv-box">
      <p className="hmp-cv-title">{memberPrice ? c.memberDriveTitle : c.driveTitle}</p>
      <div className="hmp-cv-figure-row">
        <span className="hmp-cv-figure">
          <Roll value={`$${fee}`} />
        </span>
        <span className="hmp-cv-unit">
          {c.driveMilesBefore} {t.roadRoundTrip.toFixed(0)} {c.driveMilesAfter}
        </span>
      </div>
      {memberPrice && <p className="hmp-cv-member">
          {c.memberStandardBefore}
          {standardFee}
          {c.memberSaves}
          {standardFee - fee}
        </p>}
      <p className="muted hmp-cv-body">
        {c.driveBodyBefore} {TRAVEL_MILES_PER_USD} {c.driveBodyMiddle} {ROAD_FACTOR}
        {c.driveBodyAfter}
      </p>
      <p className="hmp-cv-body hmp-cv-body--ink">
        {past ? (
          <>
            {c.drivePastBefore}
            {drive}
            {c.drivePastMiddle}
            {calloutUsd}
            {c.drivePastTail}
            {standardFee}
            {c.drivePastAfter}
          </>
        ) : (
          <>
            {c.driveFlatBefore}
            {drive}
            {c.driveFlatMiddle}
            {calloutUsd}
            {c.driveFlatAfter}
          </>
        )}
      </p>
    </div>
  );
}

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
  const [user, setUser] = useState<LatLng | null>(null);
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
  const nearest = probe ? nearestPlace(probe) : null;
  const mode: DropoffMode =
    miles === null || curbMiles === null
      ? "mention"
      : dropoffMode(miles, curbMiles, s.radiusMiles, s.dropoffMiles);

  function fromMap(p: LatLng) {
    const n = nearestPlace(p);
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
        setUser(p);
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

  return (
    <div className="wizard-grid coverage-grid">
      <div className="coverage-map hmp-cv-map">
        <AreaMap
          base={BASE}
          dropoff={curb}
          dropoffMiles={s.dropoffMiles}
          hotspots={HOTSPOTS}
          radiusMiles={s.radiusMiles}
          probe={probe}
          onProbe={fromMap}
          user={user}
        />
        <p className="muted hmp-cv-credit">
          {c.mapCreditBefore} {BASE.name}
          {c.mapCreditAfter}
        </p>

      </div>

      <aside className="coverage-side">
        <p className="t-sm hmp-cv-lead">
          {s.radiusMiles} {c.milesLead} {BASE.name}
          {c.sideNoteTail}
        </p>

        <form onSubmit={checkZip} className="panel hmp-cv-box">
          <label htmlFor="zip-check" className="hmp-cv-label">
            {c.zipLabel}
          </label>
          <div className="hmp-cv-ziprow">
            <input
              id="zip-check"
              className="hmp-cv-zip"
              value={zip}
              onChange={(e) => setZip(e.target.value.replace(/[^\d]/g, "").slice(0, 5))}
              inputMode="numeric"
              autoComplete="postal-code"
              placeholder="95032"
            />
            <button type="submit" className="btn btn-primary hmp-cv-submit" disabled={zipBusy}>
              {zipBusy ? c.checking : c.checkCta}
            </button>
          </div>
          {zipError ? <p className="hmp-cv-error">{zipError}</p> : null}
          <button type="button" className="btn btn-ghost hmp-cv-gps" onClick={useMyLocation}>
            {c.gpsCta}
          </button>
          {gpsError ? <p className="hmp-cv-error hmp-cv-error--warn">{gpsError}</p> : null}
          <p className="muted hmp-cv-hint">{c.gpsNote}</p>
        </form>

        {band && miles !== null ? (
          <div className={`panel hmp-cv-box hmp-cv-verdict hmp-band--${band}`} key={`${probe?.source}${miles.toFixed(0)}`}>
            <div className="hmp-cv-figure-row">
              <span className="hmp-cv-miles">{miles.toFixed(0)}</span>
              <span className="muted hmp-cv-unit">
                {c.milesLead} {BASE.name}
              </span>
            </div>
            <p className="hmp-cv-call">{c.verdict[band]}</p>
            <p className="muted hmp-cv-hint">
              {probe?.label} · {s.radiusMiles} {c.limitWord}
              {nearest && nearest.miles > 8
                ? ` · ${c.nearestLead} ${nearest.name}, ${nearest.miles.toFixed(0)} ${c.milesShort}`
                : ""}
            </p>
            <p className="hmp-cv-action">
              {band === "inside" ? (
                <>
                  {c.insideBefore} {s.replyPromise.toLowerCase()}.
                </>
              ) : band === "edge" ? (
                <>
                  {c.edgeBefore} {(miles - s.radiusMiles).toFixed(0)} {c.edgeAfter}
                </>
              ) : (
                <>
                  {c.outsideBefore}{" "}
                  <Link to="/library" className="hmp-link hmp-tone--volt">
                    {c.outsideLink}
                  </Link>{" "}
                  {c.outsideAfter}
                </>
              )}
            </p>
          </div>
        ) : (
          <div className="panel hmp-cv-box">
            <p className="hmp-cv-title">{c.pickTitle}</p>
            <p className="muted hmp-cv-hint">{c.pickBody}</p>
          </div>
        )}

        {band && band !== "outside" && miles !== null ? (
          <TravelCard oneWayMiles={miles} calloutUsd={s.calloutUsd} memberPlan={member.active ? member.plan : null} />
        ) : null}
      </aside>

      {/*
       * The drop-off note travels with the booking box rather than staying at the bottom of
       * the rail, because it is the reason the box is being offered: at desktop width the rail
       * spans two rows, so the sentence that says "drop it at the curb" was ending up under a
       * tall column while the form it argues for sat on the other side, under the map.
       */}
      {band ? (
        <div className="coverage-book">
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
