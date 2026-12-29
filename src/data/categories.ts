import type { Category, ImageRef, SiteMeta } from "./types";

/**
 * An open brand-logo slot.
 *
 * `src` is where the official file goes - `public/img/brands/<id>.png` in the repo,
 * or a `/media/…` upload from the dev panel's Photos tab, which lists each brand as
 * its own slot. Until one actually loads, `BrandSign` draws our own wordmark plate,
 * so nothing on screen claims to be a vendor's artwork that isn't, and an empty slot
 * can never render a broken image.
 *
 * Nothing is filled in here because the artwork belongs to each manufacturer. Get a
 * mark from their own press or dealer kit, or ask in writing; a scraped copy is what
 * the `credit` field exists to make impossible to land quietly.
 */
function brand(id: string, name: string): ImageRef {
  return {
    src: `/img/brands/${id}.png`,
    alt: `The ${name} logo`,
    caption: `${name} - shown to say what the bench works on.`,
    kind: "logo",
    credit: "Slot open: no logo file supplied yet. Get it from the brand's own dealer or press kit.",
    license: "fair-use-comment",
  };
}

export const site: SiteMeta = {
  brand: "Amp Workshop",
  tagline: "Fix your e-bike without guessing",
  contactEmail: "ampworkshop.business@gmail.com",
  contactPhone: "(669) 237-3734",
  instagram: "amp.workshops",
  serviceArea: "",
  /**
   * When the business started, as the owner states it. Shown in the home page's
   * "what this is" strip, and the only date the site claims.
   */
  founded: "October 2025",
  /**
   * Qualifications the owner actually holds - semicolon or newline separated, and
   * nothing renders while it is empty. Deliberately blank in the repo: a certificate
   * is a business fact, and the site's own rule is that those come from the owner
   * rather than from a plausible-sounding guess. Fill it from the /dev panel
   * (`site.certifications`) or in this file.
   */
  certifications: "",
  affiliateTag: "ampworkshop-20",
  currency: "$",
  brands: [
    { id: "surron", name: "Sur-Ron", kind: "Electric dirt bikes", logo: brand("surron", "Sur-Ron") },
    { id: "talaria", name: "Talaria", kind: "Electric dirt bikes", logo: brand("talaria", "Talaria") },
    { id: "eride-pro", name: "Eride Pro", kind: "Electric dirt bikes", logo: brand("eride-pro", "Eride Pro") },
    { id: "bonnell", name: "Bonnell", kind: "Electric dirt bikes", logo: brand("bonnell", "Bonnell") },
    { id: "mototec", name: "MotoTec", kind: "Dirt bikes and pit bikes", logo: brand("mototec", "MotoTec") },
    { id: "tuttio", name: "Tuttio", kind: "Electric dirt bikes", logo: brand("tuttio", "Tuttio") },
    { id: "macfox", name: "Macfox", kind: "Fat-tire commuters", logo: brand("macfox", "Macfox") },
    { id: "ridstar", name: "Ridstar", kind: "Fat-tire e-bikes", logo: brand("ridstar", "Ridstar") },
    { id: "ebox", name: "EBOX", kind: "Mini-bike-style e-bikes", logo: brand("ebox", "EBOX") },
    { id: "other-moto", name: "Other brands", kind: "Ask me about yours" },
  ],
  /**
   * The owner's own list, given 2026-12-06: they specialize in e-bikes and electric
   * dirt bikes, and take on what is below as well. Nothing here claims a diagnosis
   * path exists for these - the troubleshooter stays e-bike-only - so every surface
   * that renders them pairs it with the way to ask instead.
   */
  otherVehicles: ["Dirt bikes", "Mountain bikes", "Motorcycles", "One-wheels", "E-scooters"],
  service: {
    from: "Cupertino",
    radiusMiles: 30,
    hotspots: ["Los Gatos", "Redwood City", "Santa Cruz"],
    hourlyRateUsd: 60,
    /** Labor rate when the bike is dropped off at the curb (no travel). */
    dropoffRateUsd: 40,
    calloutUsd: 15,
    // Not a typo: the curb is the same address the motorcycle leaves from, so the map draws
    // one marker inside two rings and the fee rule still separates a visit from a drop-off.
    dropoffTown: "Cupertino",
    dropoffMiles: 10,
    payment: "Zelle, cash or Apple Pay in person",
    availability: "7 days a week, around a class schedule",
    replyPromise: "Reply within a few hours during the day",
    marketplaceUrl: "https://www.facebook.com/marketplace/item/2758751707890862",
    clientsServed: 50,
    modelsWorkedOn: 15,
  },
};

/**
 * The service-area sentence, written after the site object so the radius and the town
 * it quotes are the ones in `site.service` - none of them can drift apart. The covered
 * towns come from `hotspots`, which is why the base is not in that list: naming
 * Cupertino twice in one sentence, once as the center and once as coverage, reads like
 * two different shops describing the same motorcycle.
 *
 * It must not end with a full stop - `copy.lead.bodyBefore` opens with one and the lead
 * form prints the two back to back.
 */
site.serviceArea = `Mobile e-bike repair within ${site.service.radiusMiles} miles of ${site.service.from}, covering ${site.service.hotspots.join(", ")} and the towns in between`;

export const categories: Category[] = [
  {
    id: "battery",
    name: "Battery & Range",
    tagline: "Dies under load, range drops, charger says full but isn't",
    animation: "battery-pack",
    accent: "var(--green)",
  },
  {
    id: "motor",
    name: "Motor & Drive",
    tagline: "Grinding, clicking, little/no power from a stop",
    animation: "hub-motor",
    accent: "var(--info)",
  },
  {
    id: "electrical",
    name: "Electrical & Power",
    tagline: "Cuts out randomly, corroded plugs, bad wiring",
    animation: "circuit-flow",
    accent: "var(--volt-hi)",
  },
  {
    id: "controller",
    name: "Controllers & Tuning",
    tagline: "Limits set too low, cutoffs, overheating, app won't connect",
    animation: "controller-board",
    accent: "var(--rose)",
  },
  {
    id: "display",
    name: "Display & Sensors",
    tagline: "Error codes, blank screen, damaged cables",
    animation: "display-mock",
    accent: "var(--violet)",
  },
  {
    id: "suspension",
    name: "Suspension & steering",
    tagline: "Diverging in ruts, a fork that packs down, clicking over bumps",
    animation: "fork-damping",
    accent: "var(--info)",
  },
  {
    id: "brakes",
    name: "Brakes",
    tagline: "Soft lever, squealing, a disc that rubs",
    animation: "brake-hydraulic",
    accent: "var(--volt-soft)",
  },
  {
    id: "drivetrain",
    name: "Pedal assist & drivetrain",
    tagline: "Assist comes and goes, chain skips, worn gears",
    animation: "sensor-ring",
    accent: "var(--cyan)",
  },
  {
    id: "wheels",
    name: "Tires & wheels",
    tagline: "Flats, slow leaks, broken spokes, a wheel that wobbles",
    animation: "tire-air",
    accent: "var(--warn)",
  },
];

export const categoryById = new Map(categories.map((c) => [c.id, c]));
