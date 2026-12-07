/**
 * Service-area geography for the coverage map.
 *
 * The outline is Natural Earth 10m admin-1 boundaries (public domain), projected
 * with an equirectangular transform whose longitude axis is scaled by cos(latitude)
 * at the state's mid-line. That makes one SVG unit the same ground distance in
 * every direction, so the radius ring is a true circle rather than an ellipse and a
 * tapped point converts back to coordinates exactly.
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

/** viewBox units per mile, identical on both axes by construction. */
export const UNITS_PER_MILE = 32 / 69.09;

export const MAP_VIEWBOX = "0 0 278 319";

/** The state outline as SVG path data in projected units. */
export const CALIFORNIA_PATH =
  "M254.6,305.2L193.5,311L192.9,307.3L190.9,305.7L191.4,305.2L192.4,305.6L193.8,308.8L194.1,308.1L193.3,305.9L192.2,304.7L190.6,305.4L190.7,306.6L190.2,305.9L190.1,302.9L189.5,301.2L190.2,299.7L188.5,292.5L183.7,285.3L175.7,278L171.8,275.6L168.2,272.2L165.9,271.5L166.3,272.6L165.6,271.3L164.7,271.5L164.2,271.8L164.3,273.1L163.8,273.5L160.7,272.3L160.3,271.2L161.3,269.2L159.9,265.6L158.1,263.3L157.4,262.7L154.2,262.7L152.2,263L150.7,264L149.5,262.9L142.5,260.8L140.2,259.3L138.6,255.4L131.4,250.7L128.5,250.7L127.7,251.3L125.7,250.6L123.4,251L120,249.2L116.9,248.9L108.7,249.8L107.3,247.3L104.1,246L103.8,245.2L104.9,241.4L104,239.7L104.6,236.5L103.2,234.9L104.1,230.9L103.9,227.5L102.3,226.4L101.2,226.3L100.8,226.9L98,224.8L97.5,223.2L98.3,220.4L98.5,221.7L99.1,221.2L98.2,220.1L97.7,218.1L94.7,217.2L90.5,211.6L87.5,210.7L86.2,206.8L83,203.6L81.9,199.9L80.4,199.3L77.6,194.8L73.8,192.3L73.1,191L71.9,190.2L71.8,187.7L70.5,183.4L71.2,183.2L71.1,182.2L69.8,181.3L70.9,179.5L72.2,180.7L72.7,180.6L73.8,179L74.3,176.4L75.4,176.9L74.4,176L74.7,174.2L74.3,173.2L71.8,169L71,168.7L70,169.4L68.2,169.6L65.9,169.1L63.7,167.2L61.8,164.4L60.7,164.2L59.9,162.4L59.1,161.8L58.7,159.9L59.2,156.5L57.9,152.7L57.1,151.9L56.6,152.2L56.1,151L56.1,149L56.5,148.7L56.8,146.7L56.2,143L57.2,142L58.9,142.1L60.3,144.6L59.4,145.3L59.6,147.8L60.3,148.4L59.8,148.7L63,149.8L64.3,150.9L64.1,151.4L65.9,152.1L66.8,153.4L67.9,153.7L68.5,153.2L67.8,151.9L66.6,151.4L64.5,145.6L62.9,144.9L62.7,144.2L63.9,144.2L63.8,143.7L60.9,142.9L61.1,142.3L60.7,142.2L61.8,141.4L61.4,139.6L61,138.9L59.4,138.9L58.4,137.1L59.2,137.4L60.2,136.4L60,135.6L61.7,135.6L63.6,134.1L65.6,135.2L69.3,134.2L77.2,135.7L76.5,135L77.5,134.4L77.7,133.3L79.4,132.8L80.1,133.6L79,134L78.7,134.6L79.2,135.3L79.9,135.1L80.3,133.9L83.5,135.9L82.4,134.6L79.4,132.6L77.5,133L77,134.4L75.9,135L75,134.8L75,134L76.6,133L77.4,131.3L74.4,134L73.3,133.7L71.9,134.3L71.2,134.1L71.7,133.5L70.1,133.6L69,132.8L69.7,132.4L69.3,131.6L67.9,131.7L66,134.6L62.7,133.8L61.7,132.5L59.3,131.1L58.3,132L56.6,132.4L57.1,133.5L56.5,135.4L58,136.5L56.8,137L57.1,137.8L56.5,137.9L56.5,138.4L58.2,139.8L57.7,140.4L56.6,139.4L57.4,141.4L55.9,141.9L52.9,139.2L50.8,139.1L48.4,136.1L45.9,134.9L45.6,134.4L45.9,133.9L45.2,134L45.5,135L44.4,135.5L44.8,136.2L43.2,136.2L45.2,131.4L44,128.2L47.2,132.5L48.3,133.7L48.2,132.9L44.7,128.4L43.8,126.5L43.1,126L42.3,126.5L42.1,124.5L40.6,121.6L35.3,117.8L32.8,114L25.4,106.6L25,105.4L26.3,103.1L22.9,92.9L23.1,89.8L24.3,85.9L23.8,82.3L22.7,80.7L22.1,77.3L20.8,76.3L17.6,71.6L16.5,71.1L16.2,69.5L15.5,68.6L13.7,67.8L9.2,63.6L9.6,61.8L8,57.8L12.3,47.7L11.8,49.6L12.7,50L12.8,48.4L13.8,46.4L15.3,46.1L16.3,45L14.5,44.4L13.3,46.9L12.7,47.8L12.5,47.5L13.9,44.9L15.6,39.5L15.6,38.7L14.7,38.1L14.2,35.8L15.3,34.2L16.8,26L16.3,23.3L16.7,22.7L15.8,21.9L14.4,16.4L13.3,16.3L11.7,15.1L12.8,12.8L13.3,9.3L13,8L120.3,8L120.3,104L168,145.9L205.4,181.1L257.1,231.9L257.4,235.8L258.6,237L259.3,239.4L260.5,239.9L262.4,243.7L262.4,244.9L263.7,247L263.7,248.9L269.9,253.5L270.1,254.6L267.4,257.6L263.4,260L262.2,263.1L259.9,265.1L259.9,266.2L260.6,267.5L259.9,268.2L260.7,272.8L259.9,274.1L259.5,277.8L257.2,282L254.6,282.8L255.3,284.2L254.7,285.7L255.7,287.6L255.9,289.4L255.3,293.1L256.1,294.3L260.3,295.4L261.1,296.9L261.4,300.6L259.8,302.2L259.4,304.4L255.7,304L254.7,304.8ZM162.1,301.5L160.3,302.3L158.5,300.8L155.7,295.5L156.1,294.9L156.8,295.2L158.4,297.9L161.5,300.9ZM133.3,287.4L134.7,288.6L134.1,289.1L131.3,288.1L131,287L132.2,286.8L133.1,287.5ZM158.1,282.4L156.6,282L155.9,280.9L157.6,280.7L158.5,281.8L161.8,282.9L163.4,285.2L163.5,286.1L162.9,286.4L159.4,285.6L158.8,284.5L159.1,283.7L158.8,282.7L158.2,282.4ZM119.2,262.8L119.1,263.9L120.1,264.7L120.8,264.5L121.1,265.9L117.5,267.4L115.8,266.5L114,263.9L117.8,263.4L118.8,262.8ZM111.5,262.5L112.4,263.4L111.1,263.5L108.8,262.8L110.9,261.5L111.2,262.5ZM132.3,263.2L131.5,264.2L129,264.4L127.4,265.3L124.9,265.3L123.5,264.6L123.4,262.9L122,262.1L122.4,261.5L126.8,262.3L128.8,263.4L130.1,263.4L130.2,262.7L131.4,262.2L132.5,262.9ZM165.2,271.6L165.5,271.8L165,272L165,273.1L164.6,272.8L164.9,272L164.3,272.3L165,271.7Z";

const SX = 25.466788;
const SY = 32;
const X0 = 3176.302758;
const Y0 = 1351.98528;

export function project({ lat, lon }: LatLng): [number, number] {
  return [lon * SX + X0, -lat * SY + Y0];
}

/** Inverse of `project`, for turning a tap on the map into a real place. */
export function unproject(x: number, y: number): LatLng {
  return { lat: (Y0 - y) / SY, lon: (x - X0) / SX };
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
export const HOTSPOTS = PLACES.slice(1);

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

/**
 * Surrounding cities, same source. These are map furniture rather than promises:
 * they let someone place their own town against the ring. Distances are computed,
 * never stored, so a radius change cannot leave a stale number behind.
 */
export const CONTEXT = [
  { name: "San Jose", lat: 37.3476, lon: -121.887 },
  { name: "San Francisco", lat: 37.7725, lon: -122.4147 },
  { name: "Oakland", lat: 37.8071, lon: -122.2851 },
  { name: "Santa Rosa", lat: 38.4822, lon: -122.7473 },
  { name: "Stockton", lat: 37.9532, lon: -121.3116 },
  { name: "Sacramento", lat: 38.5804, lon: -121.4922 },
  { name: "Morgan Hill", lat: 37.1353, lon: -121.6501 },
  { name: "Gilroy", lat: 37.0139, lon: -121.5773 },
  { name: "Hollister", lat: 36.8337, lon: -121.3439 },
  { name: "Salinas", lat: 36.6677, lon: -121.6596 },
  { name: "Monterey", lat: 36.5802, lon: -121.8443 },
  { name: "Fresno", lat: 36.7377, lon: -119.7843 },
  { name: "Los Angeles", lat: 34.0522, lon: -118.2437 },
];

/**
 * The towns named on the whole-state frame.
 *
 * At state zoom the Bay towns collapse into one clump, so the state frame names
 * a spread of cities instead. Coordinates are the same kind of centroids as the
 * rest of the file.
 */
export const STATE_CITIES = [
  { name: "Eureka", lat: 40.8021, lon: -124.1637 },
  { name: "Redding", lat: 40.5868, lon: -122.3917 },
  { name: "San Francisco", lat: 37.7725, lon: -122.4147 },
  { name: "Sacramento", lat: 38.5804, lon: -121.4922 },
  { name: "Stockton", lat: 37.9532, lon: -121.3116 },
  { name: "Fresno", lat: 36.7377, lon: -119.7843 },
  { name: "Bakersfield", lat: 35.3733, lon: -119.0187 },
  { name: "Los Angeles", lat: 34.0522, lon: -118.2437 },
  { name: "Santa Barbara", lat: 34.4208, lon: -119.6982 },
  { name: "San Diego", lat: 32.7157, lon: -117.1611 },
];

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
