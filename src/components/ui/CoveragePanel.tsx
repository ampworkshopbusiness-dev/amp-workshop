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

/** Tints only; the verdict words live in `copy.coverage.verdict`. */
const VERDICT = {
  inside: "var(--volt)",
  edge: "var(--warn)",
  outside: "var(--muted)",
} as const;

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
    <div className="panel" style={{ padding: 16 }}>
      <p style={{ fontSize: 14.5, fontWeight: 700, margin: 0 }}>{memberPrice ? c.memberDriveTitle : c.driveTitle}</p>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 8 }}>
        <span
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: 25,
            fontWeight: 760,
            letterSpacing: "-0.025em",
            color: "var(--text)",
          }}
        >
          <Roll value={`$${fee}`} />
        </span>
        <span className="muted" style={{ fontSize: 14 }}>
          {c.driveMilesBefore} {t.roadRoundTrip.toFixed(0)} {c.driveMilesAfter}
        </span>
      </div>
      {memberPrice && (
        <p style={{ color: "var(--volt)", fontSize: 13.5, margin: "8px 0 0" }}>
          {c.memberStandardBefore}
          {standardFee}
          {c.memberSaves}
          {standardFee - fee}
        </p>
      )}
      <p className="muted" style={{ fontSize: 14.2, lineHeight: 1.68, margin: "8px 0 0" }}>
        {c.driveBodyBefore} {TRAVEL_MILES_PER_USD} {c.driveBodyMiddle} {ROAD_FACTOR}
        {c.driveBodyAfter}
      </p>
      <p style={{ fontSize: 14.2, lineHeight: 1.68, margin: "9px 0 0" }}>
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
    <div
      className="panel"
      style={{
        padding: 16,
        // Amber, matching the curb on the map above it: one place, one color, even
        // though the site's own accent is green.
        borderColor: pushed ? "var(--warn)" : undefined,
        background: pushed ? "color-mix(in oklab, var(--warn) 7%, transparent)" : undefined,
      }}
    >
      <p style={{ fontSize: 14.5, fontWeight: 700, margin: 0 }}>
        {c.dropoffTitle} {town}
      </p>
      <p className={pushed ? undefined : "muted"} style={{ fontSize: 14.2, lineHeight: 1.68, margin: "8px 0 0" }}>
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
      <div className="coverage-map" style={{ minWidth: 0 }}>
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
        <p className="muted" style={{ fontSize: 12.5, lineHeight: 1.6, margin: "10px 0 0" }}>
          {c.mapCreditBefore} {BASE.name}
          {c.mapCreditAfter}
        </p>

      </div>

      <aside className="coverage-side">
        <p className="t-sm" style={{ margin: 0, maxWidth: "none" }}>
          {s.radiusMiles} {c.milesLead} {BASE.name}
          {c.sideNoteTail}
        </p>

        <form onSubmit={checkZip} className="panel" style={{ padding: 16 }}>
          <label htmlFor="zip-check" style={{ fontSize: 14, fontWeight: 700, display: "block" }}>
            {c.zipLabel}
          </label>
          <div style={{ display: "flex", gap: 8, marginTop: 9 }}>
            <input
              id="zip-check"
              value={zip}
              onChange={(e) => setZip(e.target.value.replace(/[^\d]/g, "").slice(0, 5))}
              inputMode="numeric"
              autoComplete="postal-code"
              placeholder="95032"
              style={{
                flex: 1,
                minWidth: 0,
                background: "var(--well)",
                border: "1px solid var(--line)",
                borderRadius: 10,
                color: "var(--text)",
                fontFamily: "var(--font-mono)",
                fontSize: 15,
                padding: "10px 12px",
              }}
            />
            <button type="submit" className="btn btn-primary" disabled={zipBusy} style={{ padding: "10px 14px" }}>
              {zipBusy ? c.checking : c.checkCta}
            </button>
          </div>
          {zipError ? (
            <p style={{ color: "var(--danger)", fontSize: 13.5, margin: "9px 0 0" }}>{zipError}</p>
          ) : null}
          <button
            type="button"
            className="btn btn-ghost"
            onClick={useMyLocation}
            style={{ marginTop: 10, width: "100%", fontSize: 14 }}
          >
            {c.gpsCta}
          </button>
          {gpsError ? (
            <p style={{ color: "var(--warn)", fontSize: 13.5, margin: "9px 0 0" }}>{gpsError}</p>
          ) : null}
          <p className="muted" style={{ fontSize: 12.6, lineHeight: 1.6, margin: "9px 0 0" }}>
            {c.gpsNote}
          </p>
        </form>

        {band && miles !== null ? (
          <div className="panel" key={`${probe?.source}${miles.toFixed(0)}`}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
              <span style={{ fontSize: 30, fontWeight: 780, color: VERDICT[band], letterSpacing: "-0.03em" }}>
                {miles.toFixed(0)}
              </span>
              <span className="muted" style={{ fontSize: 14 }}>
                {c.milesLead} {BASE.name}
              </span>
            </div>
            <p style={{ fontSize: 15, fontWeight: 700, margin: "6px 0 0", color: VERDICT[band] }}>
              {c.verdict[band]}
            </p>
            <p className="muted" style={{ fontSize: 14.2, lineHeight: 1.68, margin: "7px 0 0" }}>
              {probe?.label} · {s.radiusMiles} {c.limitWord}
              {nearest && nearest.miles > 8
                ? ` · ${c.nearestLead} ${nearest.name}, ${nearest.miles.toFixed(0)} ${c.milesShort}`
                : ""}
            </p>
            <p style={{ fontSize: 14.6, lineHeight: 1.7, margin: "10px 0 0" }}>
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
                  <Link to="/library" style={{ color: "var(--volt)" }}>
                    {c.outsideLink}
                  </Link>{" "}
                  {c.outsideAfter}
                </>
              )}
            </p>
          </div>
        ) : (
          <div className="panel">
            <p style={{ fontSize: 14.6, fontWeight: 700, margin: 0 }}>{c.pickTitle}</p>
            <p className="muted" style={{ fontSize: 14.2, lineHeight: 1.68, margin: "7px 0 0" }}>
              {c.pickBody}
            </p>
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
          <div className="panel" style={{ padding: 18 }}>
            <h3
              className="t-h3"
              style={{
                marginBottom: 10,
                // Amber only where the heading is naming the curb, so the color means the
                // same thing here as it does on the map above it.
                color:
                  band === "outside"
                    ? "var(--warn)"
                    : band === "inside"
                      ? "var(--volt)"
                      : "var(--text)",
              }}
            >
              {/* Past the line the only thing on offer is the curb, so the heading says so. */}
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
