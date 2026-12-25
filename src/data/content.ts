import { categories, site, symptoms } from "./index";
import { GLOSSARY } from "./glossary";
import { codeGroups, faultClasses } from "./codes";
import { packSizes } from "./packs";
import { TUNE_CONTROLS, TUNE_LIMITS, TUNE_OBJECTIVES, TUNE_POSTURES } from "./tunes";
import { batteryPacks, buildEstimates, controllers, frames, motorKits, sprocketChoices, suspensions, wheelChoices } from "./builds";
import { copy } from "./copy";

/**
 * The live content graph, as one addressable object.
 *
 * Everything the site renders comes from these references, and they are the *same
 * objects* the data modules export - so publishing a change means mutating a leaf
 * in place, and every component that imported `site` or `symptoms` sees it. That
 * is why the editable layer is a patch document rather than a copy of the corpus:
 * a copy would fork the content and drift from the repo the moment anyone edited
 * a file.
 *
 * The bundled values stay the source of truth for a fresh deploy. The published
 * overlay in KV only carries the leaves an edit actually touched.
 */
export interface ContentGraph {
  site: typeof site;
  categories: typeof categories;
  symptoms: typeof symptoms;
  glossary: typeof GLOSSARY;
  /** The `/codes` reference: mechanisms first, brand tables as an index into them. */
  codes: { faultClasses: typeof faultClasses; codeGroups: typeof codeGroups };
  /** The pack ladder the labs snap to, so a wrong S pairing is fixable here. */
  packSizes: typeof packSizes;
  /**
   * The tuning lab's chips, and the two ceilings a chip has to clear.
   *
   * The chip's `label`, `does`, `verdict` and `source` are bench sentences the shop may well
   * reword, and the multipliers are part numbers - a 52T ring rather than 50T. What the panel
   * will not do is move a chip onto an input the model never reads, or add a tenth chip: an
   * entry has to exist in the bundle for the overlay to have anything to attach to.
   *
   * `TUNE_STOCK` stays out of the graph. It is a parts selection rather than wording, and an
   * id edited from a phone would silently fall back to a different motor while every sentence
   * on the page kept describing the one it replaced.
   */
  tunes: {
    controls: typeof TUNE_CONTROLS;
    objectives: typeof TUNE_OBJECTIVES;
    postures: typeof TUNE_POSTURES;
    limits: typeof TUNE_LIMITS;
  };
  /**
   * The build lab's parts list: typical street prices and typical specs. These are
   * estimates by admission, which is exactly why they belong here - a wrong price is
   * corrected from the editing panel the same day, not at the next deploy.
   *
   * Eight lists, and the panel edits an entry rather than adding a ninth controller:
   * a new part needs a scene and a warning to go with it, which is a code change.
   *
   * `batteryPacks` carries `priceUsd: null` on purpose. Most makers quote instead of listing,
   * and an empty price is the true answer - the lab then estimates per watt-hour and says so
   * on the bill line rather than printing a number nobody published.
   */
  builds: {
    estimates: typeof buildEstimates;
    motors: typeof motorKits;
    controllers: typeof controllers;
    batteries: typeof batteryPacks;
    wheels: typeof wheelChoices;
    sprockets: typeof sprocketChoices;
    frames: typeof frames;
    suspensions: typeof suspensions;
  };
  /** Page wording - nav, titles, cards, buttons - which used to live in JSX. */
  copy: typeof copy;
}

export const content: ContentGraph = {
  site,
  categories,
  symptoms,
  glossary: GLOSSARY,
  codes: { faultClasses, codeGroups },
  packSizes,
  tunes: { controls: TUNE_CONTROLS, objectives: TUNE_OBJECTIVES, postures: TUNE_POSTURES, limits: TUNE_LIMITS },
  builds: {
    estimates: buildEstimates,
    motors: motorKits,
    controllers,
    batteries: batteryPacks,
    wheels: wheelChoices,
    sprockets: sprocketChoices,
    frames,
    suspensions,
  },
  copy,
};

/**
 * Fields that hold meaning beyond display text.
 *
 * `id` and `slug` are how the router, the engine and the evidence weights find a
 * record; `kind` selects a renderer; `animation` names a component; `to` is a route;
 * `buys` picks the claim a tune chip prints; `tone` is a CSS custom property;
 * `severity` picks both a color and a word. Editing
 * one from a browser would orphan references that no validation pass can see, so the
 * editor refuses them and says why.
 */
export const STRUCTURAL_KEYS = new Set([
  "id",
  "slug",
  "categoryId",
  "kind",
  "buys",
  "animation",
  "body",
  "requires",
  "weight",
  "evidence",
  "to",
  "tone",
  "severity",
  "fault",
  "tier",
  "figure",
  "relatedSymptoms",
  "test",
]);

/**
 * `kind` is the one blocklisted key an owner legitimately changes: on an image it
 * is the honesty label (a bench photo must not read as an illustration), while on
 * a check it selects an icon the code has to know about. The parent tells them
 * apart - only an object with a `src` is an image.
 */
function isProtectedLeaf(parent: unknown, key: string): boolean {
  if (typeof parent !== "object" || parent === null) return false;
  if (!STRUCTURAL_KEYS.has(key)) return false;
  if (key !== "kind") return true;
  return typeof (parent as Record<string, unknown>).src !== "string";
}

export type Leaf = string | number | boolean;

export function isLeaf(value: unknown): value is Leaf {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

/** Walks the graph and returns every editable leaf, in document order. */
export function listLeaves(root: unknown = content, prefix = ""): { path: string; value: Leaf }[] {
  const out: { path: string; value: Leaf }[] = [];
  const seen = new Set<unknown>();

  const walk = (node: unknown, path: string) => {
    if (isLeaf(node)) {
      out.push({ path, value: node });
      return;
    }
    if (typeof node !== "object" || node === null) return;
    if (seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      node.forEach((item, i) => walk(item, path ? `${path}.${i}` : `${i}`));
      return;
    }
    for (const [key, value] of Object.entries(node)) {
      if (isProtectedLeaf(node as Record<string, unknown>, key)) continue;
      walk(value, path ? `${path}.${key}` : key);
    }
  };

  walk(root, prefix);
  return out;
}

/**
 * Every image slot in the corpus, by its `src` path.
 *
 * This is what the photo uploader attaches to. Slots that already exist are the
 * only targets on purpose: creating an image object where the type says there is
 * none means the page that renders it has nowhere to put it.
 */
export function imageSlots(): { path: string; owner: string }[] {
  const slots: { path: string; owner: string }[] = [];
  const seen = new Set<unknown>();

  const walk = (node: unknown, path: string, owner: string) => {
    if (typeof node !== "object" || node === null || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      node.forEach((item, i) => walk(item, path ? `${path}.${i}` : `${i}`, owner));
      return;
    }
    const record = node as Record<string, unknown>;
    const label = typeof record.id === "string" ? `${owner} › ${record.id}` : owner;
    if (typeof record.src === "string") {
      slots.push({ path: `${path}.src`, owner: label });
      return;
    }
    for (const [key, value] of Object.entries(record)) walk(value, path ? `${path}.${key}` : key, label);
  };

  for (const [root, node] of Object.entries(content)) walk(node, root, root);
  return slots;
}

/** Reads a dotted path like `symptoms.3.causes.0.label`. */
export function readPath(path: string): Leaf | undefined {
  let node: unknown = content;
  for (const part of path.split(".")) {
    if (typeof node !== "object" || node === null) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return isLeaf(node) ? node : undefined;
}

/**
 * Writes a dotted path in place.
 *
 * Returns false rather than creating anything: a path that doesn't already exist
 * in the bundle means the overlay is inventing structure the code never expected
 * to find, and a typo would publish silently.
 */
export function writePath(path: string, value: Leaf): boolean {
  const parts = path.split(".");
  let node: unknown = content;
  for (let i = 0; i < parts.length - 1; i++) {
    if (isProtectedLeaf(node as Record<string, unknown>, parts[i])) return false;
    if (typeof node !== "object" || node === null) return false;
    node = (node as Record<string, unknown>)[parts[i]];
  }
  const last = parts[parts.length - 1];
  if (typeof node !== "object" || node === null) return false;
  const parent = node as Record<string, unknown>;
  if (isProtectedLeaf(parent, last)) return false;
  if (!(last in parent)) return false;
  parent[last] = value;
  return true;
}

export type Patches = Record<string, Leaf>;

/**
 * Splits a patch document into what the graph would accept and what it would refuse,
 * using the same rules `applyPatches` enforces on a visitor's machine.
 *
 * Publishing happens before the corpus is re-walked, so a path can be stale: the
 * draft was built when a symptom sat at index 4, a redeploy reordered the file, and
 * now `symptoms.4.causes.0.remedy` belongs to something else. Writing that leaf in a
 * browser would be a no-op the owner never sees, and storing it would mean serving
 * every visitor a value for the wrong question. Refuse at publish time instead.
 */
export function partitionPatches(patches: Patches): { ok: Patches; refused: string[] } {
  const ok: Patches = {};
  const refused: string[] = [];
  for (const [path, value] of Object.entries(patches)) {
    const current = readPath(path);
    // `undefined` means the leaf no longer exists; a rejected no-op write means the
    // path resolves through a structural key, which is never editable from here.
    if (current === undefined || !writePath(path, current)) refused.push(path);
    else ok[path] = value;
  }
  return { ok, refused };
}

/** Applies a published overlay, returning the paths the bundle no longer has. */
export function applyPatches(patches: Patches): string[] {
  const rejected: string[] = [];
  for (const [path, value] of Object.entries(patches)) {
    if (!writePath(path, value)) rejected.push(path);
  }
  return rejected;
}

/** A readable name for a leaf, so the panel never shows a bare path as the label. */
export function leafLabel(path: string): string {
  const key = path.split(".").slice(-1)[0] ?? path;
  return key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
}

/** Where a leaf surfaces, derived from the record it hangs off. */
export function leafPages(path: string): string[] {
  const pages = new Set<string>();
  const sym = /^symptoms\.(\d+)\./.exec(path);
  if (sym) {
    const s = content.symptoms[Number(sym[1])];
    pages.add("/diagnose");
    pages.add("/library");
    if (s?.slug) pages.add(`/guide/${s.slug}`);
    return [...pages];
  }
  if (path.startsWith("categories.")) pages.add("/library");
  if (path.startsWith("glossary.")) pages.add("every page");
  if (path.startsWith("site.")) pages.add("service, passes, footer");
  if (path.startsWith("codes.faultClasses.")) pages.add("/codes");
  if (path.startsWith("codes.codeGroups.")) pages.add("/codes");
  if (path.startsWith("packSizes.")) pages.add("/labs - the pack size ladder");
  if (path.startsWith("tunes.")) pages.add("/labs - the tuning bench");
  const section = /^copy\.(\w+)/.exec(path)?.[1];
  if (section) pages.add(COPY_PAGES[section] ?? "every page");
  return [...pages];
}

/** Which page a `copy` section shows on, so the panel can name it. */
const COPY_PAGES: Record<string, string> = {
  nav: "every page",
  footer: "every page",
  notFound: "/library (404)",
  home: "/",
  library: "/library",
  codes: "/codes",
  labs: "/labs",
  passes: "/passes",
  account: "/account",
  stamps: "/stamps, /dev, /passes",
  ranking: "/ranking, /rider, /achievements, /labs",
  service: "/service",
  requests: "/requests",
  coverage: "the service-area map",
  guide: "/guide/:slug",
  diagnose: "/diagnose",
  labels: "chips on every page",
  photo: "every image block",
  parts: "parts lists",
  gate: "locked guide sections",
  lead: "the booking form",
  suggest: "the suggestion box",
  legal: "/terms, /privacy, /refund",
  consent: "next to the buy buttons",
};
