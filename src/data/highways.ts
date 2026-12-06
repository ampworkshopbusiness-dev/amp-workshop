/**
 * The main roads, traced by hand.
 *
 * The coverage map draws these so a reader can place their own street against the
 * service ring instead of guessing from a coastline. They are diagram geometry -
 * a straight run between two interchanges, not survey data - which is enough for
 * "which freeway do I take to get there" and honest at the size they are drawn.
 * The legend on the map says so.
 *
 * Waypoints are interchange and town coordinates, so each line runs through the
 * towns it is meant to serve.
 */

export type RoadKind = "freeway" | "arterial";

export interface Road {
  id: string;
  /** The number as it is signed on the shield. */
  shield: string;
  /** The full designation, used in tooltips and the legend. */
  name: string;
  kind: RoadKind;
  /** [lat, lon] waypoints, in travel order. */
  points: [number, number][];
}

const SF: [number, number] = [37.7749, -122.4194];
const DALY_CITY: [number, number] = [37.6879, -122.4702];
const SAN_BRUNO: [number, number] = [37.6306, -122.4163];
const SAN_MATEO: [number, number] = [37.563, -122.3255];
const MENLO_PARK: [number, number] = [37.453, -122.1817];
const PALO_ALTO: [number, number] = [37.4419, -122.143];
const MOUNTAIN_VIEW: [number, number] = [37.3861, -122.0839];
const LOS_ALTOS: [number, number] = [37.3852, -122.1141];
const CUPERTINO: [number, number] = [37.323, -122.0322];
const SAN_JOSE: [number, number] = [37.3382, -121.8863];
const SANTA_CLARA: [number, number] = [37.3541, -121.9552];
const CAMPBELL: [number, number] = [37.2872, -121.95];
const LOS_GATOS: [number, number] = [37.2358, -121.9624];
const SARATOGA: [number, number] = [37.2638, -122.023];
const MONTE_SERENO: [number, number] = [37.2358, -121.8565];
const SOQUEL: [number, number] = [36.9883, -121.9563];
const SANTA_CRUZ: [number, number] = [37.0017, -122.03];
const REDWOOD_CITY: [number, number] = [37.4862, -122.2364];
const SUNNYVALE: [number, number] = [37.3688, -122.0363];
const MORGAN_HILL: [number, number] = [37.13, -121.6544];
const GILROY: [number, number] = [37.0053, -121.6463];
const WATSONVILLE: [number, number] = [36.9102, -121.7569];
const PRUNEDALE: [number, number] = [36.7787, -121.669];
const OAKLAND: [number, number] = [37.8044, -122.2712];
const SAN_LEANDRO: [number, number] = [37.7249, -122.1561];
const HAYWARD: [number, number] = [37.6688, -122.0808];
const UNION_CITY: [number, number] = [37.5934, -122.0438];
const FREMONT: [number, number] = [37.5485, -121.9886];
const MILPITAS: [number, number] = [37.4323, -121.8996];
const PLEASANTON: [number, number] = [37.6624, -121.8747];
const LIVERMORE: [number, number] = [37.6819, -121.768];
const TRACY: [number, number] = [37.7397, -121.4252];
const SACRAMENTO: [number, number] = [38.5816, -121.4944];
const STOCKTON: [number, number] = [37.9577, -121.2908];
const DAVIS: [number, number] = [38.5449, -121.7405];
const FAIRFIELD: [number, number] = [38.2494, -122.04];
const VALLEJO: [number, number] = [38.1041, -122.2566];
const BENICIA: [number, number] = [38.0194, -122.1584];
const SAUSALITO: [number, number] = [37.8591, -122.4853];
const MILL_VALLEY: [number, number] = [37.906, -122.545];
const NOVATO: [number, number] = [38.108, -122.5696];
const SAN_RAFAEL: [number, number] = [37.9735, -122.5311];
const PACIFICA: [number, number] = [37.6139, -122.4869];
const MONTARA: [number, number] = [37.3855, -122.575];

/**
 * The rest of the state's through-routes.
 *
 * A reader who taps "Whole state" should still see the trunk roads running the
 * length of California rather than stopping at the Bay Area, so the interchanges
 * that carry them out of the region are pinned here too.
 */
const ROSEVILLE: [number, number] = [38.7521, -121.288];
const DONNER: [number, number] = [39.3169, -120.3299];
const RENO: [number, number] = [39.5296, -119.8138];
const REDDING: [number, number] = [40.5868, -122.3917];
const RED_BLUFF: [number, number] = [40.1738, -122.3086];
const WILLIAMS: [number, number] = [39.1514, -122.1963];
const COLUSA: [number, number] = [38.9776, -122.0591];
const VERNALIS: [number, number] = [37.623, -121.473];
const AROMAS: [number, number] = [36.8553, -121.7747];
const SEASIDE: [number, number] = [36.6111, -121.8519];
const MONTEREY: [number, number] = [36.6002, -121.8947];
const SALINAS: [number, number] = [36.6777, -121.6555];
const KING_CITY: [number, number] = [36.2127, -121.126];
const SAN_ARDO: [number, number] = [35.6016, -121.0795];
const PASO_ROBLES: [number, number] = [35.6268, -120.6919];
const SAN_LUIS_OBISPO: [number, number] = [35.2828, -120.6596];
const SANTA_MARIA: [number, number] = [34.953, -120.4357];
const LOMPOC: [number, number] = [34.6391, -120.4579];
const SANTA_BARBARA: [number, number] = [34.4208, -119.6982];
const VENTURA: [number, number] = [34.2746, -119.229];
const OXNARD: [number, number] = [34.1975, -119.1771];
const MALIBU: [number, number] = [34.0259, -118.7798];
const SANTA_MONICA: [number, number] = [34.0195, -118.4912];
const LOS_ANGELES: [number, number] = [34.0522, -118.2437];
const SAN_PEDRO: [number, number] = [33.7361, -118.2922];
const PETALUMA: [number, number] = [38.2324, -122.6367];
const SANTA_ROSA: [number, number] = [38.4405, -122.7141];
const HEALDSBURG: [number, number] = [38.6262, -122.8692];
const UKIAH: [number, number] = [39.1502, -123.2078];
const WILLITS: [number, number] = [39.3916, -123.6217];
const LAYTONVILLE: [number, number] = [40.1018, -123.4342];
const YREKA: [number, number] = [41.7354, -122.6345];

/**
 * The trunk roads of the area the shop travels.
 *
 * Interstates are drawn heavier than the state routes, the way a road map does it.
 * I-80 and I-580 run out past the ring because a reader may well be in Oakland or
 * on the way to Tracy, and a map that stopped at the service circle would look
 * like it had nothing to say about the roads beyond it.
 */
export const ROADS: Road[] = [
  {
    id: "i-280",
    shield: "280",
    name: "I-280",
    kind: "freeway",
    points: [
      SF,
      DALY_CITY,
      SAN_BRUNO,
      SAN_MATEO,
      MENLO_PARK,
      PALO_ALTO,
      MOUNTAIN_VIEW,
      LOS_ALTOS,
      CUPERTINO,
      [37.35, -121.93],
      [37.32, -121.885],
      SAN_JOSE,
    ],
  },
  {
    id: "us-101",
    shield: "101",
    name: "US-101",
    kind: "freeway",
    points: [
      [37.7955, -122.3937],
      DALY_CITY,
      SAN_BRUNO,
      SAN_MATEO,
      REDWOOD_CITY,
      PALO_ALTO,
      MOUNTAIN_VIEW,
      SUNNYVALE,
      SAN_JOSE,
      MORGAN_HILL,
      GILROY,
      [36.85, -121.7],
      PRUNEDALE,
      WATSONVILLE,
      SANTA_CRUZ,
      MONTEREY,
      SALINAS,
      KING_CITY,
      SAN_ARDO,
      PASO_ROBLES,
      SAN_LUIS_OBISPO,
      SANTA_MARIA,
      SANTA_BARBARA,
      VENTURA,
      OXNARD,
      MALIBU,
      SANTA_MONICA,
      LOS_ANGELES,
      SAN_PEDRO,
    ],
  },
  {
    id: "us-101-north",
    shield: "101",
    name: "US-101",
    kind: "freeway",
    points: [
      [37.7955, -122.3937],
      SAUSALITO,
      MILL_VALLEY,
      NOVATO,
      SAN_RAFAEL,
      PETALUMA,
      SANTA_ROSA,
      HEALDSBURG,
      UKIAH,
      WILLITS,
      LAYTONVILLE,
      REDDING,
      [41.3, -122.15],
      YREKA,
    ],
  },
  {
    id: "i-880",
    shield: "880",
    name: "I-880",
    kind: "freeway",
    points: [
      [37.78, -122.25],
      SAN_LEANDRO,
      HAYWARD,
      UNION_CITY,
      FREMONT,
      MILPITAS,
      SAN_JOSE,
    ],
  },
  {
    id: "i-5",
    shield: "5",
    name: "I-5",
    kind: "freeway",
    points: [
      REDDING,
      RED_BLUFF,
      WILLIAMS,
      COLUSA,
      SACRAMENTO,
      STOCKTON,
      VERNALIS,
      [37.25, -121.35],
      [37.0, -121.42],
      AROMAS,
      SALINAS,
      SEASIDE,
    ],
  },
  {
    id: "i-680",
    shield: "680",
    name: "I-680",
    kind: "freeway",
    points: [SAN_JOSE, MILPITAS, FREMONT, PLEASANTON, BENICIA, FAIRFIELD],
  },
  {
    id: "i-80",
    shield: "80",
    name: "I-80",
    kind: "freeway",
    points: [
      [37.7955, -122.3937],
      [37.932, -122.49],
      VALLEJO,
      FAIRFIELD,
      DAVIS,
      SACRAMENTO,
      ROSEVILLE,
      DONNER,
      RENO,
    ],
  },
  {
    id: "i-580",
    shield: "580",
    name: "I-580",
    kind: "freeway",
    points: [
      OAKLAND,
      SAN_LEANDRO,
      HAYWARD,
      UNION_CITY,
      [37.62, -122.02],
      PLEASANTON,
      LIVERMORE,
      TRACY,
      STOCKTON,
    ],
  },
  {
    id: "ca-85",
    shield: "85",
    name: "CA-85",
    kind: "freeway",
    points: [[37.32, -121.93], CAMPBELL, LOS_GATOS, SARATOGA, CUPERTINO],
  },
  {
    id: "ca-17",
    shield: "17",
    name: "CA-17",
    kind: "arterial",
    points: [SARATOGA, LOS_GATOS, SOQUEL, SANTA_CRUZ],
  },
  {
    id: "ca-82",
    shield: "82",
    name: "CA-82",
    kind: "arterial",
    points: [SAN_JOSE, SANTA_CLARA, MOUNTAIN_VIEW, LOS_ALTOS, CUPERTINO],
  },
  {
    id: "ca-1",
    shield: "1",
    name: "CA-1",
    kind: "arterial",
    points: [
      [37.7955, -122.3937],
      PACIFICA,
      MONTARA,
      [37.14, -122.09],
      SANTA_CRUZ,
      [36.95, -121.95],
      [36.91, -121.85],
      [36.8, -121.78],
      [36.55, -121.92],
      [36.25, -121.81],
      [35.63, -121.19],
      [35.28, -120.66],
      SANTA_MARIA,
      LOMPOC,
      SANTA_BARBARA,
      VENTURA,
      MALIBU,
    ],
  },
  {
    id: "ca-152",
    shield: "152",
    name: "CA-152",
    kind: "arterial",
    points: [LOS_GATOS, MONTE_SERENO, [37.04, -121.99], SANTA_CRUZ],
  },
];

/**
 * SVG path data for a road, in whatever units the projecter returns.
 *
 * The projecter is passed in because the full map and the small diagram use
 * different scales for the same coordinates.
 */
export function roadPath(
  road: Road,
  project: (lat: number, lon: number) => [number, number],
): string {
  return road.points
    .map(([lat, lon], i) => {
      const [x, y] = project(lat, lon);
      return `${i ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");
}
