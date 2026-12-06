import { listLeaves } from "../data/content";

/**
 * Finding the leaf behind a tap on the page.
 *
 * The panel's Content tab edits leaves by path, which is exact but means leaving
 * the page you are reading to find the field. This resolves a tap on the rendered
 * page back to the leaf it came from, so the text can be edited where it sits.
 *
 * Two things make it more than a lookup:
 *
 * 1. What the page shows is not what the leaf stores. `rich()` strips `*markers*`,
 *    wraps measurements in spans and splits long prose into paragraphs, so the text
 *    under the finger is usually a fragment of a bigger leaf. Matching runs on a
 *    normalised form, and a fragment resolves to the leaf that contains it.
 * 2. The same words appear in more than one leaf. Where the choice is genuinely
 *    ambiguous the caller gets the list and asks, rather than editing a field the
 *    owner did not mean.
 */

/** A leaf that can be edited from the page. */
export interface LeafEntry {
  path: string;
  /** The leaf as stored, markers and all. */
  raw: string;
  /** The leaf as the reader sees it. */
  norm: string;
}

/** A resolved tap: the leaf, and whether the page shows all of it. */
export interface Candidate extends LeafEntry {
  /**
   * True when the tapped element holds the whole leaf, so the text can be edited
   * in place. False when the element is a fragment of a longer leaf, which has to be
   * edited as a whole so the rest of the paragraph survives.
   */
  whole: boolean;
}

/** What the reader sees: markers stripped, whitespace collapsed. */
export function visible(text: string): string {
  return text.replace(/\*/g, "").replace(/\s+/g, " ").trim();
}

/** Every string leaf, with the form of it that appears on screen. */
export function leafEntries(): LeafEntry[] {
  const out: LeafEntry[] = [];
  for (const leaf of listLeaves()) {
    if (typeof leaf.value !== "string") continue;
    const norm = visible(leaf.value);
    // Short strings match by accident: "Yes" is on half the pages.
    if (norm.length < 4) continue;
    out.push({ path: leaf.path, raw: leaf.value, norm });
  }
  return out;
}

/**
 * Leaves that could own the tapped text, most specific first.
 *
 * "Most specific" means the shortest leaf that still accounts for the tap, and a
 * leaf the tap covers exactly always wins over one that merely contains it.
 */
export function candidatesFor(text: string, entries: LeafEntry[]): Candidate[] {
  const t = visible(text);
  if (t.length < 4) return [];

  const hits: Candidate[] = [];
  for (const e of entries) {
    if (e.norm === t) hits.push({ ...e, whole: true });
    else if (e.norm.includes(t)) hits.push({ ...e, whole: false });
    // The element holds the leaf plus something else, so the leaf is a piece of it.
    else if (t.includes(e.norm) && e.norm.length >= 8) hits.push({ ...e, whole: false });
  }
  if (!hits.length) return [];

  hits.sort((a, b) => {
    if (a.whole !== b.whole) return a.whole ? -1 : 1;
    return a.norm.length - b.norm.length;
  });
  return hits;
}

/**
 * The block of text a tap landed in.
 *
 * The element under the finger is usually too small to identify: a measurement
 * inside a sentence, a word inside a heading. The block is the nearest ancestor
 * that reads like a piece of writing - long enough to be worth matching, short
 * enough to still be one thought.
 */
export function blockFor(target: Element): Element {
  let el = target;
  for (let i = 0; i < 6; i++) {
    const parent = el.parentElement;
    if (!parent) break;
    const text = visible(parent.textContent ?? "");
    // A parent that holds a page of text adds no context worth matching, and one
    // that holds several blocks is a container rather than the block itself.
    if (text.length <= visible(el.textContent ?? "").length) break;
    if (text.length > 1500) break;
    if (parent.children.length > 3) break;
    el = parent;
  }
  return el;
}

/**
 * True when the element is nothing but text.
 *
 * Editing in place replaces the element's text, so an element holding markup -
 * a bold run, a measurement span, a link - cannot be edited that way without
 * throwing the markup away.
 */
export function isTextOnly(el: Element): boolean {
  let text = false;
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === Node.ELEMENT_NODE) return false;
    if (node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== "") text = true;
  }
  return text;
}
