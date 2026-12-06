import { candidatesFor, leafEntries, visible } from "./inlineEdit";
import { STORE_KEYS } from "./store";

/**
 * Page notes: mark something on the live site, say what is wrong with it, hand
 * the whole set to an assistant.
 *
 * The `/dev` panel edits content by leaf path, which is exact but abstract. This
 * is the other direction: read the page as a rider does, drag the cursor over the
 * words that are wrong (or pick a box, an image, a button), leave a comment on
 * them, and export every comment as a brief an AI can act on.
 *
 * Nothing here changes what a visitor sees. Notes live in `localStorage` on the
 * owner's device, the overlay is drawn in a layer above the page rather than by
 * editing it, and the whole tool only mounts once the panel session is unlocked.
 *
 * The hard part is coming back tomorrow. The DOM is built from the content graph,
 * so a published edit moves the words a note was attached to. Three things are
 * recorded rather than one: a CSS path to the element, character offsets inside it,
 * and the quote with context on both sides. Offsets are tried first, then the quote,
 * then the context - and if all three miss, the note is marked as moved instead of
 * being quietly dropped, because a lost comment is worse than an unmapped one.
 */

/** `amp.dev.notes` - a note is owner working data, not a reader preference. */
export const NOTES_KEY = STORE_KEYS.notes;

/** How a note finds its place again. */
export type Anchor =
  | { t: "text"; sel: string; start: number; end: number; before: string; after: string }
  | { t: "el"; sel: string };

export interface Note {
  id: string;
  at: number;
  /** Route the note was made on, so the brief can group by page. */
  route: string;
  /** The page's own title at capture time. */
  title: string;
  kind: "text" | "block" | "image";
  /** The marked words, or a description of the marked element. */
  quote: string;
  comment: string;
  done: boolean;
  anchor: Anchor;
  /**
   * The content leaf the words came from, when it could be matched. A path is worth
   * more than a quote to whoever applies the fix.
   */
  leaf: string | null;
}

/** The maximum stored comment length - a note is a remark, not an article. */
const COMMENT_MAX = 4000;
/** Characters of context kept on either side of a marked run. */
const CONTEXT = 60;

/* ------------------------------------------------------------------ store */

let cache: Note[] | null = null;
const listeners = new Set<() => void>();

function readNotes(): Note[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(NOTES_KEY);
    const parsed = raw ? (JSON.parse(raw) as Note[]) : [];
    return Array.isArray(parsed) ? parsed.filter((n) => n && n.id && n.anchor) : [];
  } catch {
    return [];
  }
}

function all(): Note[] {
  if (!cache) cache = readNotes();
  return cache;
}

function emit(next: Note[]) {
  cache = next;
  try {
    localStorage.setItem(NOTES_KEY, JSON.stringify(next));
  } catch {
    // Quota or private mode: the notes stay for this session, which is the
    // most a browser that refuses to store anything can offer.
  }
  for (const fn of listeners) fn();
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/**
 * Keep two open tabs in step.
 *
 * A note made in the phone-sized window should not be invisible in the other one.
 * The browser fires `storage` only in the *other* tabs, which is exactly the case
 * that needs it. Registered at import, and this module is only ever imported by the
 * owner-side layer, so a visitor never runs it.
 */
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== NOTES_KEY) return;
    cache = readNotes();
    for (const fn of listeners) fn();
  });
}

/** Stable identity between changes, which `useSyncExternalStore` requires. */
export function snapshot(): Note[] {
  return all();
}

export function addNote(input: Omit<Note, "id" | "at" | "done">): Note {
  const note: Note = {
    ...input,
    comment: input.comment.slice(0, COMMENT_MAX),
    id: `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    at: Date.now(),
    done: false,
  };
  emit([note, ...all()]);
  return note;
}

export function updateNote(id: string, patch: Partial<Pick<Note, "comment" | "done">>) {
  emit(all().map((n) => (n.id === id ? { ...n, ...patch } : n)));
}

export function removeNote(id: string) {
  emit(all().filter((n) => n.id !== id));
}

export function clearDone() {
  emit(all().filter((n) => !n.done));
}

/* ----------------------------------------------------------------- anchor */

/**
 * A short, stable-ish address for an element.
 *
 * Anchored at `main` where there is one, because the header and footer are the same
 * on every page and add nothing.
 */
export function cssPath(el: Element): string {
  const parts: string[] = [];
  let cur: Element | null = el;
  while (cur && parts.length < 9) {
    if (cur === document.querySelector("main") || cur.tagName === "MAIN") {
      parts.unshift("main");
      break;
    }
    const parent: Element | null = cur.parentElement;
    if (!parent) break;
    const tag = cur.tagName.toLowerCase();
    const self: Element = cur;
    const siblings = Array.from(parent.children).filter((c) => c.tagName === self.tagName);
    const idx = siblings.indexOf(self) + 1;
    parts.unshift(siblings.length > 1 ? `${tag}:nth-of-type(${idx})` : tag);
    if (tag === "body") break;
    cur = parent;
  }
  return parts.join(" > ") || "body";
}

/** Character offsets of a range inside an element's own text. */
function offsetsIn(root: Element, range: Range): { start: number; end: number } | null {
  let start = -1;
  let end = -1;
  let pos = 0;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const len = (node.textContent ?? "").length;
    if (node === range.startContainer) start = pos + range.startOffset;
    if (node === range.endContainer) end = pos + range.endOffset;
    pos += len;
    node = walker.nextNode();
  }
  // An edge that landed on the element itself rather than a text node still means
  // something, so collapse those to the nearest boundary instead of losing the note.
  if (start < 0 && range.startContainer === root) start = 0;
  if (end < 0 && range.endContainer === root) end = pos;
  if (start < 0 || end < 0 || end <= start) return null;
  return { start, end };
}

/** Build a range for `[start, start+len)` of an element's text, crossing children. */
function rangeFromOffsets(root: Element, start: number, len: number): Range | null {
  const end = start + len;
  const range = document.createRange();
  let pos = 0;
  let begun = false;
  let ended = false;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const text = node.textContent ?? "";
    const nodeStart = pos;
    const nodeEnd = pos + text.length;
    if (!begun && start < nodeEnd) {
      range.setStart(node, Math.max(0, start - nodeStart));
      begun = true;
    }
    if (begun && !ended && end <= nodeEnd) {
      range.setEnd(node, Math.max(0, end - nodeStart));
      ended = true;
      break;
    }
    pos = nodeEnd;
    node = walker.nextNode();
  }
  return begun && ended ? range : null;
}

/** The nearest element that is worth marking - a word inside a sentence is not. */
export function blockOf(el: Element): Element {
  let cur = el;
  for (let i = 0; i < 5; i++) {
    const parent = cur.parentElement;
    if (!parent || parent === document.body) break;
    if (parent.tagName === "MAIN") break;
    if (parent.children.length > 4) break;
    cur = parent;
  }
  return cur;
}

/** The common element a range sits in, so offsets are measured against one root. */
export function rangeRoot(range: Range): Element | null {
  const c = range.commonAncestorContainer;
  const el = c.nodeType === Node.ELEMENT_NODE ? (c as Element) : c.parentElement;
  if (!el) return null;
  return el.closest("main") ? blockOf(el) : el;
}

/**
 * What a marked element is, in words.
 *
 * Used for the box/image kind of note, where there are no selected characters to
 * quote. An image with no alt text still needs to be identifiable in a brief.
 */
export function describe(el: Element): { kind: Note["kind"]; quote: string } {
  const tag = el.tagName.toLowerCase();
  if (tag === "img" || tag === "svg" || tag === "figure" || tag === "canvas" || tag === "video" || el.querySelector("img,svg,canvas,video")) {
    const img = el.querySelector("img") ?? (tag === "img" ? el : null);
    const alt = img?.getAttribute("alt") ?? "";
    const aria = el.getAttribute("aria-label") ?? el.closest("figure")?.getAttribute("aria-label") ?? "";
    const cap = el.querySelector("figcaption")?.textContent ?? "";
    const src = img?.getAttribute("src") ?? "";
    const file = src.split("/").pop() ?? src;
    // The graphic's own name wins. Failing that, a class and the heading above it are
    // still enough for someone reading a brief to know which picture is meant.
    const named = clip(alt || aria || cap || file);
    if (named) return { kind: "image", quote: `Image: "${named}"` };
    const cls = Array.from(el.classList).slice(0, 2).join(".");
    const near = clip(el.closest("section, main")?.querySelector("h1,h2,h3,h4")?.textContent ?? "");
    return {
      kind: "image",
      quote: `Image: <${tag}${cls ? `.${cls}` : ""}>${near ? ` under "${near}"` : ""} - no alt text, no label, no file name`,
    };
  }
  const label = el.getAttribute("aria-label") ?? "";
  const text = visible(el.textContent ?? "");
  const head = text.length > 120 ? `${text.slice(0, 120)}…` : text;
  if (tag === "button" || el.classList.contains("btn")) {
    return { kind: "block", quote: `Button: "${label || head}"` };
  }
  if (/^h[1-6]$/.test(tag)) return { kind: "block", quote: `Heading (${tag}): "${head}"` };
  if (tag === "input" || tag === "textarea" || tag === "select") {
    return { kind: "block", quote: `Field (${tag}): "${label || head}"` };
  }
  return { kind: "block", quote: head ? `${tag}: "${clip(head)}"` : `<${tag}> element` };
}

function clip(text: string): string {
  const t = visible(text);
  return t.length > 140 ? `${t.slice(0, 140)}…` : t;
}

/**
 * The content leaf behind marked words, if the corpus has exactly one match.
 *
 * `wholeOnly` is for element notes, where the quote is a container's whole text. A
 * card holding four fields matches one of them by containment, and naming that one
 * would send whoever reads the brief to edit a field the comment was not about.
 */
export function leafFor(quote: string, wholeOnly = false): string | null {
  const hits = candidatesFor(quote, leafEntries());
  const picked = wholeOnly ? hits.filter((h) => h.whole) : hits;
  return picked.length ? picked[0].path : null;
}

export function makeTextNote(args: {
  range: Range;
  quote: string;
  route: string;
  title: string;
}): Omit<Note, "id" | "at" | "done"> {
  const root = rangeRoot(args.range) ?? args.range.commonAncestorContainer.parentElement ?? document.body;
  const text = root.textContent ?? "";
  const off = offsetsIn(root, args.range);
  const start = off?.start ?? Math.max(0, text.indexOf(args.quote));
  const end = off?.end ?? start + args.quote.length;
  return {
    route: args.route,
    title: args.title,
    kind: "text",
    quote: args.quote,
    comment: "",
    anchor: {
      t: "text",
      sel: cssPath(root),
      start,
      end,
      before: text.slice(Math.max(0, start - CONTEXT), start),
      after: text.slice(end, end + CONTEXT),
    },
    leaf: leafFor(args.quote),
  };
}

export function makeElementNote(args: {
  el: Element;
  route: string;
  title: string;
}): Omit<Note, "id" | "at" | "done"> {
  const d = describe(args.el);
  return {
    route: args.route,
    title: args.title,
    kind: d.kind,
    quote: d.quote,
    comment: "",
    anchor: { t: "el", sel: cssPath(args.el) },
    leaf: d.kind === "image" ? null : leafFor(visible(args.el.textContent ?? ""), true),
  };
}

/* ---------------------------------------------------------------- resolve */

export interface Located {
  el: Element;
  range: Range | null;
  /** True when the words could not be found again anywhere on the page. */
  moved: boolean;
}

/**
 * Find a note again on the page in front of us.
 *
 * Ordered from most exact to most forgiving: the recorded offsets, the quote inside
 * the same element, the quote anywhere under `main`, then the saved context. A note
 * that resolves to an element but not a range still gets a box around it, because
 * pointing at the right paragraph is better than nothing.
 */
export function locate(note: Note): Located | null {
  if (note.anchor.t === "el") {
    const el = document.querySelector(note.anchor.sel);
    if (el) return { el, range: null, moved: false };
    const byWords = note.quote.replace(/^[^:]*:\s*"?|"$/g, "");
    const guess = byWords.length > 12 ? findByText(byWords) : null;
    return guess ? { el: guess, range: null, moved: true } : null;
  }

  const a = note.anchor;
  let el = document.querySelector(a.sel) ?? null;
  if (el) {
    const text = el.textContent ?? "";
    let start = text.slice(a.start, a.end) === note.quote ? a.start : text.indexOf(note.quote);
    if (start < 0 && a.before) {
      const ctx = a.before.slice(-24);
      const near = text.indexOf(ctx);
      if (near >= 0) {
        const after = text.indexOf(note.quote, near);
        if (after >= 0) start = after;
      }
    }
    if (start >= 0) {
      const range = rangeFromOffsets(el, start, note.quote.length);
      return { el, range, moved: false };
    }
    return { el, range: null, moved: true };
  }

  const moved = findByText(note.quote);
  return moved ? { el: moved, range: null, moved: true } : null;
}

function findByText(quote: string): Element | null {
  const main = document.querySelector("main");
  if (!main || quote.length < 6) return null;
  let best: Element | null = null;
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_ELEMENT);
  let node = walker.nextNode() as Element | null;
  while (node) {
    const t = node.textContent ?? "";
    if (t.includes(quote)) {
      if (!best || (node.textContent ?? "").length <= (best.textContent ?? "").length) best = node;
    }
    node = walker.nextNode() as Element | null;
  }
  return best;
}

/** The boxes an underline overlay should be drawn in. */
export function rectsFor(where: Located): DOMRect[] {
  if (where.range) {
    return Array.from(where.range.getClientRects()).filter((r) => r.width > 1 && r.height > 1);
  }
  const r = where.el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return [];
  return [r];
}

/* ------------------------------------------------------------------ brief */

/** A markdown code span that survives backticks inside the quoted text. */
function code(text: string): string {
  const longest = (text.match(/`+/g) ?? []).reduce((m, s) => Math.max(m, s.length), 0);
  const tick = "`".repeat(Math.max(1, longest + 1));
  const pad = /^`|`$/.test(text) ? " " : "";
  return `${tick}${pad}${text}${pad}${tick}`;
}

function when(at: number): string {
  return new Date(at).toISOString().slice(0, 16).replace("T", " ");
}

/**
 * The document an assistant is meant to read.
 *
 * Page first, then note, because the fix is usually several edits inside one file.
 * Each note carries the words, where they sit in the DOM, which content leaf they
 * came from when that could be worked out, and the owner's own words about it. The
 * standing rules are named rather than pasted so the brief can't drift away from the
 * handoff document, which is where they are maintained.
 */
export function buildBrief(notes: Note[], origin: string): string {
  const L: string[] = [];
  const byRoute = new Map<string, Note[]>();
  for (const n of notes) byRoute.set(n.route, [...(byRoute.get(n.route) ?? []), n]);

  L.push(
    `# Amp Workshop - notes from the live site`,
    "",
    `Marked by the owner in the page editor at ${origin}, ${new Date().toISOString()}.`,
    "",
    "Each note is something the owner pointed at on the running site and left a comment on.",
    "Apply them in the repository, in `src/data` for copy, in the components for layout.",
    "The full standing rules live in the project handoff document; the ones that bite here are:",
    "",
    "- Do not invent a business fact to fill a gap. Prices, hours, radius, contact details and",
    "  figures come from the owner. If a note needs a number that is not there, ask.",
    "- Mobile first. Every control needs a tap path, not a hover.",
    "- Report honestly what was actually verified.",
    "",
    `Notes below: ${notes.length} (${notes.filter((n) => n.done).length} marked done).`,
    "",
  );

  for (const [route, list] of byRoute) {
    L.push(`## ${route} - ${list[0]?.title || "page"}`, "");
    L.push(`URL: ${origin}${route}`, "");
    for (const n of list.sort((x, y) => x.at - y.at)) {
      L.push(
        `### ${n.done ? "[done] " : ""}${n.kind === "text" ? "Words" : n.kind === "image" ? "Image" : "Element"} - ${when(n.at)}`,
        "",
        `Marked: ${code(n.quote)}`,
        "",
      );
      if (n.anchor.t === "text" && (n.anchor.before || n.anchor.after)) {
        L.push(`Around it: …${n.anchor.before}${n.quote}${n.anchor.after}…`, "");
      }
      L.push(
        `In the page: ${code(n.anchor.sel)}${n.leaf ? ` · content leaf ${code(n.leaf)}` : ""}`,
        "",
      );
      L.push(`**Owner's comment:** ${n.comment || "(none yet)"}`, "");
    }
  }

  L.push(
    "---",
    "",
    "Notes are stored in the owner's browser under `amp.dev.notes`; the page editor writes",
    "them, nothing on the site reads them. Generated by the Amp Workshop panel.",
  );

  return L.join("\n");
}

/** A short title for the change queue, which shows only the first line. */
export function briefTitle(notes: Note[]): string {
  const routes = [...new Set(notes.map((n) => n.route))];
  const first = routes[0] ?? "/";
  return `${notes.length} page ${notes.length === 1 ? "note" : "notes"} (${first}${routes.length > 1 ? ` +${routes.length - 1} more` : ""})`;
}
