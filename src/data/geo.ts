/**
 * Service-area geography for the coverage map.
 *
 * Place coordinates are ZIP centroids (GeoNames, via zippopotam.us, read 2026-12-04)
 * rather than city halls - the page compares an address to a radius, and a centroid
 * sits where the addresses are.
 */

export interface LatLng {
  lat: number;
  lon: number;
}

export interface Place extends LatLng {
  id: string;
  name: string;
  zip: string;
  kind: "base" | "hotspot";
}

const R_EARTH_MI = 3958.8;

/** Great-circle distance, so the map and the ZIP lookup agree with each other. */
export function milesBetween(a: LatLng, b: LatLng): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dla = rad(b.lat - a.lat);
  const dlo = rad(b.lon - a.lon);
  const h =
    Math.sin(dla / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dlo / 2) ** 2;
  return 2 * R_EARTH_MI * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Radius centre and the towns the map marks. Kept here rather than in `site.service`
 * because that object is prose the site quotes; these are numbers the map and the
 * distance maths consume.
 *
 * The base is Cupertino, the owner's own town, as of 2026-12-06. Los Gatos was the
 * address the first Marketplace listing named, so it is the base no longer - and it
 * gets no marker either. It stays in `site.service.hotspots`, which is what puts it in
 * the service-area sentence and the JSON-LD, so the town is still named on the page;
 * it is just not drawn. The two lists are deliberately different sizes, so do not
 * "harmonise" them - this one is the set of things painted on a map.
 */
export const PLACES = [
  { id: "cupertino", name: "Cupertino", zip: "95014", kind: "base" as const, lat: 37.318, lon: -122.0449 },
  { id: "redwood-city", name: "Redwood City", zip: "94063", kind: "hotspot" as const, lat: 37.4815, lon: -122.2091 },
  { id: "santa-cruz", name: "Santa Cruz", zip: "95060", kind: "hotspot" as const, lat: 37.0313, lon: -122.1198 },
];

export const BASE = PLACES[0];

/**
 * The town the site names as its curb drop-off point, resolved from the same string
 * the prose quotes.
 *
 * The name lives in `site.service.dropoffTown` so it can be reworded from a phone, and
 * the coordinates have to follow it: a highlighted marker on the map pointing at one
 * town while every sentence names another is the exact drift this file exists to
 * prevent. Falls back to the base if the name stops matching anything here - which,
 * since the base is Cupertino and the curb is a Cupertino address, means the curb stays
 * where the motorcycle starts from rather than drifting to a different town.
 *
 * Only the drawn towns are resolvable. `PLACES` is the map's set, not the prose's, so a
 * town named in `hotspots` but not drawn - Los Gatos as of 2026-12-06 - cannot be set as
 * the curb from `/dev`; it would read as Cupertino on the map while the copy said
 * otherwise. Add the place here first if that is ever wanted.
 */
export function dropoffPlace(town: string): Place {
  const wanted = town.trim().toLowerCase();
  return PLACES.find((p) => p.name.toLowerCase() === wanted) ?? BASE;
}

/** `near` and `past` both mean push it; `mention` means leave it in the panel. */
export type DropoffMode = "near" | "past" | "mention";

/**
 * Whether the page should push a curb drop-off or simply mention it.
 *
 * Two independent reasons, and the order matters: a point can be both close to the
 * curb and past the line, and the useful sentence there is the distance they can see,
 * not the radius they are outside.
 *
 * With the curb at the base address those two distances are the same number, so the
 * overlap cannot happen today. It stays two inputs because the curb is a setting, not
 * a coordinate: name a different town in `/dev` and the two reasons part again.
 *
 * The callout itself is deliberately absent from this decision. It pays for the drive
 * the motorcycle makes, so it applies in every town including the one with the curb, and the
 * page says so rather than letting a place name read as a discount.
 */
export function dropoffMode(
  baseMiles: number,
  curbMiles: number,
  radiusMiles: number,
  curbRadiusMiles: number,
): DropoffMode {
  if (curbMiles <= curbRadiusMiles) return "near";
  if (baseMiles > radiusMiles) return "past";
  return "mention";
}

/** How far a point sits from the service boundary. */
export function coverage(miles: number, radius: number): "inside" | "edge" | "outside" {
  if (miles <= radius) return "inside";
  // The radius is the owner's number (30 miles as of 2026-12-05); the service page
  // already invites a near miss, so the map has to name the same band rather than
  // contradict it. `edge` means "past the line but worth asking about".
  return miles <= radius + 15 ? "edge" : "outside";
}

/**
 * What the drive costs, at the shop's own rule of thumb: one dollar for every three
 * miles the motorcycle actually moves.
 *
 * Two fudges are baked in and both are shown in the UI rather than hidden here.
 * `ROAD_FACTOR` exists because a straight line drawn on the map is not a route - the
 * bay has water, hills and one or two freeways between most pairs of towns. The round
 * trip is counted because the motorcycle comes back either way, whether or not the job does.
 */
export const TRAVEL_MILES_PER_USD = 3;
export const ROAD_FACTOR = 1.2;

export interface TravelEstimate {
  /** Straight-line miles converted to a plausible route, one way. */
  roadOneWay: number;
  roadRoundTrip: number;
  usd: number;
}

export function travelEstimate(oneWayMiles: number): TravelEstimate {
  const roadOneWay = oneWayMiles * ROAD_FACTOR;
  return { roadOneWay, roadRoundTrip: roadOneWay * 2, usd: (roadOneWay * 2) / TRAVEL_MILES_PER_USD };
}

/**
 * What a visit is billed: the flat callout, or the drive when the drive is more. The
 * bigger number replaces the smaller one, it never stacks on top of it.
 *
 * Named here because three surfaces quote it - the drive card, the drop-off note and
 * the worked examples - and two spellings of the same rule is how a page ends up
 * quoting itself a price it does not charge.
 */
export function visitFee(oneWayMiles: number, calloutUsd: number): number {
  return Math.max(calloutUsd, Math.round(travelEstimate(oneWayMiles).usd));
}

/** The named place a point is closest to - used to orient someone tapping blindly. */
export function nearestPlace(point: LatLng): { name: string; miles: number } {
  let best = PLACES[0];
  let bestMiles = Infinity;
  for (const p of PLACES) {
    const m = milesBetween(point, p);
    if (m < bestMiles) {
      bestMiles = m;
      best = p;
    }
  }
  return { name: best.name, miles: bestMiles };
}

/** The ground the 3D map covers. Must match the frame in scripts/geo/build_bay_map.py. */
export const BAY = { west: -123.12, east: -121.14, south: 36.52, north: 38.36 };

/** Names on the map that are not towns. Positions are approximate centers. */
export const BAY_FEATURES: { name: string; kind: "water" | "peak"; lat: number; lon: number; rank: number }[] = [
  { name: "Pacific Ocean", kind: "water", lat: 37.2, lon: -122.72, rank: 1 },
  { name: "San Francisco Bay", kind: "water", lat: 37.655, lon: -122.25, rank: 1 },
  { name: "Monterey Bay", kind: "water", lat: 36.8, lon: -121.95, rank: 1 },
  { name: "San Pablo Bay", kind: "water", lat: 38.06, lon: -122.39, rank: 2 },
  { name: "Calaveras Reservoir", kind: "water", lat: 37.47, lon: -121.815, rank: 4 },
  { name: "Anderson Lake", kind: "water", lat: 37.18, lon: -121.61, rank: 4 },
  { name: "Crystal Springs", kind: "water", lat: 37.525, lon: -122.36, rank: 4 },
  { name: "Lexington Reservoir", kind: "water", lat: 37.195, lon: -121.985, rank: 4 },
  { name: "Mt. Hamilton", kind: "peak", lat: 37.3414, lon: -121.6426, rank: 2 },
  { name: "Mt. Diablo", kind: "peak", lat: 37.8816, lon: -121.9142, rank: 2 },
  { name: "Mt. Tamalpais", kind: "peak", lat: 37.9235, lon: -122.5965, rank: 3 },
  { name: "Loma Prieta", kind: "peak", lat: 37.1108, lon: -121.8436, rank: 2 },
];
