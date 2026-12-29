/**
 * Amp Workshop content schema.
 *
 * Everything the site knows about e-bike faults lives in `src/data/symptoms/*`,
 * typed against these interfaces. Adding a new diagnostic path means adding a
 * `Symptom` object - no component changes required.
 *
 * Read `docs/CONTENT-GUIDE.md` before authoring.
 */

export type CategoryId =
  | "battery"
  | "motor"
  | "electrical"
  | "controller"
  | "display"
  | "brakes"
  | "drivetrain"
  | "wheels"
  | "suspension";

/**
 * The 3D pictures a fault can point at. `src/components/diorama/fault.ts` draws them on the real bike, or
 * on a cutaway part from `bench.ts`. Each one also needs its caption in `copy.scenes`, which is typed
 * against this list, so a key without words fails the build.
 */
export const ANIMATION_KEYS = [
  "battery-pack",
  "voltage-sag",
  "hub-motor",
  "sensor-ring",
  "circuit-flow",
  "connector-corrosion",
  "brake-hydraulic",
  "rotor-rub",
  "signal-trace",
  "display-mock",
  "thermal",
  "controller-board",
  "current-limits",
  "config-params",
  "bluetooth-link",
  "fork-damping",
  "rear-shock",
  "steering-load",
  "bearing-play",
  "error-code",
  "throttle-twist",
  "chain-drive",
  "tire-air",
  "wheel-true",
  "headlight",
  "frame-bolt",
] as const;

export type AnimationKey = (typeof ANIMATION_KEYS)[number];

/**
 * The silhouettes the build lab knows how to draw.
 *
 * The body only names the frame. The bike itself is always the real 3D model.
 */
export const FRAME_BODIES = ["fat-tire", "minibike", "moto"] as const;

export type FrameBody = (typeof FRAME_BODIES)[number];

export type Severity = "cosmetic" | "minor" | "moderate" | "serious" | "dangerous";

/** How much wrenching the fix realistically takes. */
export type DiyLevel = "zero-tools" | "basic" | "intermediate" | "pro-only";

export type CheckKind = "look" | "listen" | "feel" | "measure" | "swap" | "spec";

/**
 * A real picture, wired into the flow next to the animated diagram.
 *
 * `kind` is not decoration - it drives the label the reader sees. A bench photo,
 * a vendor product shot, and an AI-drawn stand-in carry very different weight,
 * and conflating them is how a repair site loses trust (or picks up a copyright
 * claim). Anything `illustrative` is marked as such on screen.
 */
export type ImageKind = "photo" | "screenshot" | "diagram" | "illustrative" | "logo";

export interface ImageRef {
  /** Repo-relative path under `public/`, e.g. "/img/fardriver/vooc-temps.png". */
  src: string;
  /** What a screen reader announces. Describe the fault, not the file. */
  alt: string;
  caption: string;
  kind: ImageKind;
  /**
   * Where it came from and what we're allowed to do with it.
   *
   * Required for anything not drawn by us - the validator fails the build
   * without it. "screenshot of the VOOC app" is not a license. Record the page
   * you found it on, the stated terms, and the date checked, or don't ship it.
   */
  credit?: string;
  license?: "own-photo" | "cc-by" | "cc0" | "vendor-permitted" | "fair-use-comment";
  /** Show the image at full column width instead of beside the text. */
  wide?: boolean;
}

export interface Category {
  id: CategoryId;
  name: string;
  tagline: string;
  animation: AnimationKey;
  /** Hex used for the category's accent throughout cards, bars and scenes. */
  accent: string;
}

/**
 * One selectable observation inside a question.
 *
 * `evidence` is how an answer shifts the ranking. Weights are deliberately
 * small integers - +3 is near-confirmatory, +1 is a hint, -2 argues against.
 * Use a negative weight on the *wrong* suspect rather than a positive on the
 * right one when the answer is really a discriminator.
 */
export interface Answer {
  id: string;
  label: string;
  /** Optional plain-language gloss shown under the answer after it's picked. */
  meaning?: string;
  /**
   * Hazard specific to *this* observation - usually a follow-up test that's more
   * dangerous than the question around it. Question-level `safety` covers the
   * test itself; this covers what the rider is about to do next.
   */
  safety?: string;
  evidence?: { cause: string; weight: number }[];
  /**
   * A safety-critical answer. Sets the session into a hard stop: the wizard
   * shows `stopMessage` and refuses to continue ranking.
   */
  stop?: boolean;
  stopMessage?: string;
  /** Offer the service lead form immediately after this answer. */
  recommendService?: boolean;
}

/** A test the rider performs. Questions are the teaching surface - `why` matters as much as `prompt`. */
export interface Question {
  id: string;
  prompt: string;
  /** The "why we ask this" explainer. This is the knowledge-sharing layer. */
  why: string;
  kind: CheckKind;
  /** Concrete steps, in order. Assume no lift and no shop manual. */
  steps?: string[];
  tools?: string[];
  /** Shown as an amber alert before the steps. Use for anything with stored energy or pinch risk. */
  safety?: string;
  animation?: AnimationKey;
  /** Real photo or app screenshot that proves what the words describe. */
  image?: ImageRef;
  answers: Answer[];
  /**
   * Optional branch: answer id -> question ids to enqueue next.
   * Falls back to the symptom's `questions` order when omitted.
   */
  branch?: Record<string, string[]>;
}

export interface PartRef {
  name: string;
  why: string;
  /** What to verify before ordering - the thing that causes $40 returns. */
  beforeBuying?: string;
  /** Query for the affiliate search link. Keep it part-number-ish, not brand-loyal. */
  search: string;
  /** Left out when there is no sourced figure: the row then shows no price at all. */
  estCostUsd?: [number, number];
}

export interface FixStep {
  title: string;
  body: string;
  torque?: string;
  caution?: string;
  /** The shot that makes the step unambiguous - wiring color, connector orientation, where the clip is. */
  image?: ImageRef;
}

export interface Cause {
  id: string;
  name: string;
  /** One sentence, shown at the top of the result card. */
  summary: string;
  /** Starting rank before any answers. 3 = common, 2 = plausible, 1 = long shot. */
  prior: number;
  severity: Severity;
  diyLevel: DiyLevel;
  timeEst: string;
  /** Left out until there is a source for it. The page then shows no figure at all. */
  costEstUsd?: [number, number];
  /** Other words riders use for exactly this. Search reads them, nobody sees them. */
  say?: string[];
  /** The deep explainer - what fails, why it fails, and the physics around it. */
  explanation: string;
  animation?: AnimationKey;
  image?: ImageRef;
  fix?: { steps: FixStep[]; parts: PartRef[] };
  /** When to stop and pay someone, phrased honestly. */
  escalate?: string;
  /** Cross-links to other symptoms the rider may actually have. */
  relatedSymptoms?: string[];
  /** Marked true when the full procedure is a paid asset, not free content. */
  premium?: boolean;
}

export interface Symptom {
  id: string;
  categoryId: CategoryId;
  /** Rider's words, not mechanic's words. "Bike dies over bumps" beats "intermittent open circuit". */
  title: string;
  blurb: string;
  /** What riders type for this, in their own words. Search reads them, nobody sees them. */
  say?: string[];
  /** Show first on the picker. */
  common?: boolean;
  /** Bigger prior on "this is urgent" framing. */
  urgent?: boolean;
  animation: AnimationKey;
  questions: Question[];
  causes: Cause[];
  /** Question ids, in the order they best discriminate. */
  flow?: string[];
  slug: string;
  /** SEO headline for the standalone guide page. */
  guideTitle: string;
  guideIntro: string;
}

export interface SiteMeta {
  brand: string;
  tagline: string;
  /** Repair-service lead-gen target. Wire to a real inbox/CRM before launch. */
  contactEmail: string;
  /**
   * A forwarding number (Google Voice or similar) for tap-to-call. Empty means no
   * phone link renders - the site stays email-only by choice, not by omission.
   * This is never a personal number; it is a business line the owner controls.
   */
  contactPhone: string;
  /** Instagram handle without the @ - the profile link is built from it. */
  instagram: string;
  serviceArea: string;
  /** When the business started, in the owner's own words ("October 2025"). */
  founded: string;
  /**
   * Qualifications the owner holds, semicolon or newline separated. Empty means the
   * about strip shows no certificate line - a credential is a business fact, so it
   * is never filled in by whoever is editing the copy.
   */
  certifications: string;
  affiliateTag: string;
  currency: string;
  /**
   * Brands the bench works on, listed in prose on the service and code pages. `id`
   * is the stable key - it names the logo file and the validator's slot - while
   * `name` and `kind` are ordinary editable text.
   *
   * `logo` is an open slot, not a claim: nothing renders one until the owner sources
   * it from that brand's own press or dealer kit. Whatever fills it is a third
   * party's trademark, which is why `credit` and `license` are required on
   * `kind: "logo"` the same way they are on a photograph.
   */
  brands: { id: string; name: string; kind: string; logo?: ImageRef }[];
  /**
   * Kinds of vehicle the owner says they will take on alongside e-bikes, in their own
   * words. Separate from `brands` on purpose: a brand is something the advice pages
   * carry settings for, while this is the bench's wider scope - a petrol dirt bike has
   * no controller to talk about, so it belongs here and not in a brand table.
   *
   * The specialty stays e-bikes and electric dirt bikes, so this list is always
   * rendered as "also", never as a second headline.
   */
  otherVehicles: string[];
  /**
   * Radius center and size, kept separate from the prose `serviceArea` so the
   * lead form can state the boundary the same way the service page does.
   */
  service: {
    from: string;
    radiusMiles: number;
    /** Named places that actually convert - what people search by. */
    hotspots: string[];
    hourlyRateUsd: number;
    /** Hourly labor for a curbside drop-off, where there is no travel. */
    dropoffRateUsd: number;
    /**
     * The visit fee, and the floor the drive is measured against: a short trip pays
     * this, a long one pays its own drive cost instead, and the two never add up.
     */
    calloutUsd: number;
    /**
     * The town with a drop-off door. The fee is for the drive the motorcycle makes, so a visit
     * to this town still pays `calloutUsd` like any other - what the curb cancels is the
     * drive, and with it the fee. Labor still bills at `hourlyRateUsd`, and the bike can
     * stay as many nights as the job needs because nights are never billed.
     *
     * A town and nothing more. The door itself goes in the booking reply - this is a
     * curbside handoff at a home, and publishing the street would put a home address on
     * a page that search engines crawl.
     *
     * As of 2026-12-06 this is the same town as `from`, because the curb is the address
     * the motorcycle already leaves from. Nothing here assumes it: set a different town and the
     * map draws the curb somewhere else, with its own ring.
     */
    dropoffTown: string;
    /**
     * How far from that curb the site stops offering a drop-off as an alternative worth
     * pushing, in straight-line miles like every other distance here. Kept beside the
     * town rather than buried in the map so one edit moves the ring, the marker and the
     * sentence together.
     */
    dropoffMiles: number;
    payment: string;
    availability: string;
    replyPromise: string;
    /**
     * The owner's own Marketplace listing. It is where the full review set lives - the site
     * quotes only the ones with words - and where the bench photo came from, so the two
     * surfaces that point at it read it from here rather than each keeping a copy.
     */
    marketplaceUrl: string;
    /** Proof, not adjectives. Only what's true today. */
    clientsServed: number;
    modelsWorkedOn: number;
  };
}
