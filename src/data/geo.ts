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
 * Towns the service page quotes a visit fee for, at the position of the ZIP shown (Zippopotam, read
 * 2026-12-28). Not drawn on the map: it already names them.
 */
export const TOWNS = [
  { name: "Cupertino", zip: "95014", lat: 37.318, lon: -122.0449 },
  { name: "Sunnyvale", zip: "94086", lat: 37.3764, lon: -122.0238 },
  { name: "Saratoga", zip: "95070", lat: 37.2713, lon: -122.0227 },
  { name: "Santa Clara", zip: "95050", lat: 37.3492, lon: -121.953 },
  { name: "Campbell", zip: "95008", lat: 37.2803, lon: -121.9539 },
  { name: "Mountain View", zip: "94040", lat: 37.3855, lon: -122.088 },
  { name: "Los Gatos", zip: "95030", lat: 37.2296, lon: -121.9834 },
  { name: "San Jose", zip: "95112", lat: 37.3476, lon: -121.887 },
  { name: "Palo Alto", zip: "94301", lat: 37.4443, lon: -122.1497 },
  { name: "Milpitas", zip: "95035", lat: 37.4352, lon: -121.895 },
  { name: "Redwood City", zip: "94063", lat: 37.4815, lon: -122.2091 },
  { name: "Fremont", zip: "94538", lat: 37.5308, lon: -121.9712 },
  { name: "Santa Cruz", zip: "95060", lat: 37.0313, lon: -122.1198 },
  { name: "Morgan Hill", zip: "95037", lat: 37.1353, lon: -121.6501 },
];

/** Each town with what a visit there costs, nearest first. */
export const townFees = (calloutUsd: number) =>
  TOWNS.map((t) => ({ name: t.name, zip: t.zip, fee: visitFee(milesBetween(BASE, t), calloutUsd) })).sort((a, b) => a.fee - b.fee);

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
 * What the drive costs, at the shop's own rule of thumb: one dollar for every two
 * miles the motorcycle actually moves (the owner set it on 2026-12-22; it was three before).
 *
 * Two fudges are baked in and both are shown in the UI rather than hidden here.
 * `ROAD_FACTOR` exists because a straight line drawn on the map is not a route - the
 * bay has water, hills and one or two freeways between most pairs of towns. The round
 * trip is counted because the motorcycle comes back either way, whether or not the job does.
 */
export const TRAVEL_MILES_PER_USD = 2;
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
 * bigger number replaces the smaller one, it never stacks on top of it. Cents are always dropped.
 *
 * Named here because three surfaces quote it - the drive card, the drop-off note and
 * the worked examples - and two spellings of the same rule is how a page ends up
 * quoting itself a price it does not charge.
 */
export function visitFee(oneWayMiles: number, calloutUsd: number): number {
  return Math.max(calloutUsd, Math.floor(travelEstimate(oneWayMiles).usd));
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

/** The ground the 3D map covers: all of California. Must match the frame in scripts/geo/build_map.py. */
export const MAP = { west: -124.6, east: -114, south: 32.4, north: 42.1 };

/** Names on the map that are not towns. Positions are approximate centers. */
export const MAP_WATERS: { name: string; lat: number; lon: number; rank: number }[] = [
  { name: "Pacific Ocean", lat: 37.12, lon: -122.62, rank: 1 },
  { name: "San Francisco Bay", lat: 37.655, lon: -122.25, rank: 1 },
  { name: "Monterey Bay", lat: 36.8, lon: -121.95, rank: 1 },
  { name: "Lake Tahoe", lat: 39.09, lon: -120.05, rank: 1 },
  { name: "Shasta Lake", lat: 40.75, lon: -122.35, rank: 2 },
  { name: "Clear Lake", lat: 39.02, lon: -122.8, rank: 2 },
  { name: "Lake Berryessa", lat: 38.58, lon: -122.23, rank: 2 },
  { name: "Lake Almanor", lat: 40.24, lon: -121.15, rank: 3 },
  { name: "Mono Lake", lat: 38.01, lon: -119.01, rank: 2 },
  { name: "San Luis Reservoir", lat: 37.05, lon: -121.12, rank: 3 },
  { name: "Salton Sea", lat: 33.32, lon: -115.84, rank: 1 },
];
