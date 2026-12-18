/**
 * Site translation through the browser's own translator (Chrome's built-in Translator API).
 *
 * The language picker in Settings has always stored a language; this module is what
 * makes the page change. No server, no third-party script, no cost: the browser
 * downloads its translation model and translates the text nodes and the few spoken
 * attributes (placeholder, title, aria-label, alt) in place.
 *
 * How it works:
 *  - `setLanguage(lang)` tears down any earlier run, restores the English DOM, then asks
 *    `window.Translator` for a translator into the target language. It tries a short
 *    list of BCP-47 tags (`zh-CN` may be `zh` or `zh-Hans`, `tl` may be `tl` or `fil`).
 *  - The DOM is walked once for text nodes, attributes, and added subtrees. Text that is
 *    only digits or punctuation, and anything inside scripts, inputs, code, SVG, the
 *    ride game or the settings dock itself, is left alone.
 *  - Unique strings are translated once and cached for the run. Every write is recorded
 *    so the module can (a) ignore its own mutation records, (b) restore the exact English
 *    text and attributes when the reader picks English again, and (c) re-translate when
 *    React replaces a node. A MutationObserver catches route changes, lazy pages and
 *    live values such as the countdown.
 *  - When the browser has no translator or no model for the language, the state is
 *    `unsupported` and Settings shows the manual browser-menu steps instead.
 *
 * Nothing here runs during prerender: there is no DOM and no `Translator` in Node, and
 * every entry point returns early.
 */

export type TranslationState =
  | { state: "idle" }
  | { state: "preparing"; lang: string; progress: number | null }
  | { state: "translating"; lang: string; done: number; total: number }
  | { state: "active"; lang: string }
  | { state: "unsupported"; lang: string; reason: string };

interface TranslatorInstance {
  translate(text: string): Promise<string>;
  destroy?: () => void;
}

interface TranslatorApi {
  availability(options: { sourceLanguage: string; targetLanguage: string }): Promise<string>;
  create(options: {
    sourceLanguage: string;
    targetLanguage: string;
    monitor?: (monitor: EventTarget) => void;
  }): Promise<TranslatorInstance>;
}

/** BCP-47 tags to try for each picker id, best guess first. */
const TARGET_TAGS: Record<string, string[]> = {
  es: ["es"],
  "zh-CN": ["zh", "zh-Hans"],
  vi: ["vi"],
  ru: ["ru"],
  tl: ["tl", "fil"],
};

const SOURCE = "en";
const IDLE: TranslationState = { state: "idle" };

/** Elements whose text is code, graphics, or live game output; never translated. */
const SKIP_SELECTOR = [
  "script",
  "style",
  "noscript",
  "textarea",
  "code",
  "pre",
  "kbd",
  "samp",
  "svg",
  "math",
  "canvas",
  "iframe",
  '[translate="no"]',
  "[data-no-translate]",
  "[contenteditable='true']",
  ".notranslate",
  ".ride-root",
  ".awsh-dock",
].join(",");

/** Spoken attributes that are worth translating. Input values are left alone. */
const ATTRS = ["placeholder", "title", "aria-label", "alt"] as const;

type AttrName = (typeof ATTRS)[number];

interface TextJob {
  node: Text;
  raw: string;
  core: string;
  lead: string;
  trail: string;
}

interface AttrJob {
  el: Element;
  name: AttrName;
  raw: string;
  core: string;
  lead: string;
  trail: string;
}

/* ------------------------------------------------------------------ state store */

let state: TranslationState = IDLE;
const listeners = new Set<() => void>();

export function getTranslationState(): TranslationState {
  return state;
}

export function subscribeTranslation(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function publish(next: TranslationState): void {
  state = next;
  listeners.forEach((fn) => fn());
}

/* ------------------------------------------------------------------ module state */

let currentLang = "en";
let generation = 0;
let translator: TranslatorInstance | null = null;
let observer: MutationObserver | null = null;
let retryOff: (() => void) | null = null;

/** Source string → translated string for the current language. */
const cache = new Map<string, string>();

/** Nodes and attributes we changed, with their exact English originals. */
const originals = new WeakMap<Text, string>();
const lastWritten = new WeakMap<Text, string>();
const trackedText = new Set<Text>();
const origAttrs = new WeakMap<Element, Map<string, string>>();
const lastAttr = new WeakMap<Element, Map<string, string>>();
const trackedEls = new Set<Element>();

/** Extra context when the popover-like panel needs to explain what happened. */
export const TRANSLATION_SOURCE = SOURCE;

function translatorApi(): TranslatorApi | null {
  if (typeof window === "undefined") return null;
  const api = (window as unknown as { Translator?: TranslatorApi }).Translator;
  return api && typeof api.availability === "function" && typeof api.create === "function" ? api : null;
}

function cacheKey(lang: string, core: string): string {
  return `${lang}\u0000${core}`;
}

function translatable(raw: string): boolean {
  const t = raw.trim();
  if (t.length < 2) return false;
  // The shop's own name is a proper noun, not a phrase: a translator turns it into
  // "amplifier workshop". Keep it as written wherever it appears.
  if (/^amp workshop$/i.test(t)) return false;
  if (!/[A-Za-z]{2}/.test(t)) return false;
  // Prices, ranges, model numbers and symbols: nothing for a translator to do.
  if (/^[\d\s.,:;!?$€£%+\-–—/|()[\]#&*'"°]+$/.test(t)) return false;
  return true;
}

function split(raw: string): { core: string; lead: string; trail: string } {
  const lead = raw.match(/^\s*/)?.[0] ?? "";
  const trail = raw.match(/\s*$/)?.[0] ?? "";
  const core = raw.slice(lead.length, raw.length - trail.length);
  return { core, lead, trail };
}

function isSkipped(el: Element): boolean {
  return el.closest(SKIP_SELECTOR) !== null;
}

/* ------------------------------------------------------------------ DOM writes */

function writeText(job: TextJob, out: string): void {
  const { node, raw, lead, trail } = job;
  if (!node.isConnected) return;
  if (node.nodeValue !== raw) return;
  if (!originals.has(node)) originals.set(node, raw);
  trackedText.add(node);
  const next = lead + out + trail;
  lastWritten.set(node, next);
  node.nodeValue = next;
}

function writeAttr(job: AttrJob, out: string): void {
  const { el, name, raw, lead, trail } = job;
  if (!el.isConnected) return;
  if (el.getAttribute(name) !== raw) return;
  let origin = origAttrs.get(el);
  if (!origin) {
    origin = new Map();
    origAttrs.set(el, origin);
  }
  if (!origin.has(name)) origin.set(name, raw);
  trackedEls.add(el);
  let written = lastAttr.get(el);
  if (!written) {
    written = new Map();
    lastAttr.set(el, written);
  }
  const next = lead + out + trail;
  written.set(name, next);
  el.setAttribute(name, next);
}

function restoreDom(): void {
  observer?.disconnect();
  observer = null;
  retryOff?.();
  retryOff = null;
  for (const node of trackedText) {
    const orig = originals.get(node);
    if (orig !== undefined && node.isConnected) {
      node.nodeValue = orig;
      lastWritten.delete(node);
    }
  }
  trackedText.clear();
  for (const el of trackedEls) {
    const origin = origAttrs.get(el);
    const written = lastAttr.get(el);
    if (origin) {
      for (const [name, value] of origin) {
        if (el.getAttribute(name) !== value) el.setAttribute(name, value);
      }
    }
    origAttrs.delete(el);
    lastAttr.delete(el);
    void written;
  }
  trackedEls.clear();
  cache.clear();
}

function destroyTranslator(): void {
  if (translator) {
    try {
      translator.destroy?.();
    } catch {
      /* A translator that is already gone is fine. */
    }
    translator = null;
  }
}

/* ------------------------------------------------------------------ scanning */

function collect(roots: Node[], lang: string): { texts: TextJob[]; attrs: AttrJob[] } {
  const texts: TextJob[] = [];
  const attrs: AttrJob[] = [];

  const pushText = (node: Node) => {
    if (node.nodeType !== 3) return;
    const t = node as Text;
    const parent = t.parentElement;
    if (!parent || isSkipped(parent)) return;
    const raw = t.nodeValue ?? "";
    if (raw === lastWritten.get(t)) return;
    if (!translatable(raw)) return;
    const { core, lead, trail } = split(raw);
    texts.push({ node: t, raw, core, lead, trail });
  };

  const pushAttrs = (el: Element) => {
    if (isSkipped(el)) return;
    for (const name of ATTRS) {
      const raw = el.getAttribute(name);
      if (!raw || !translatable(raw)) continue;
      if (lastAttr.get(el)?.get(name) === raw) continue;
      const { core, lead, trail } = split(raw);
      attrs.push({ el, name, raw, core, lead, trail });
    }
  };

  for (const root of roots) {
    if (root.nodeType === 3) {
      pushText(root);
      continue;
    }
    if (root.nodeType !== 1) continue;
    const el = root as Element;
    pushAttrs(el);
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n: Node | null;
    while ((n = walker.nextNode())) {
      pushText(n);
      const parent = n.parentElement;
      if (parent) pushAttrs(parent);
    }
    // Elements with no text children (icon buttons, inputs) still carry spoken labels.
    const all = el.querySelectorAll("*");
    for (let i = 0; i < all.length; i++) {
      const child = all[i];
      if (child.firstChild && child.firstChild.nodeType === 3) continue;
      pushAttrs(child);
    }
  }
  void lang;
  return { texts, attrs };
}

function applyCached(texts: TextJob[], attrs: AttrJob[], lang: string): void {
  for (const job of texts) {
    const out = cache.get(cacheKey(lang, job.core));
    if (out !== undefined) writeText(job, out);
  }
  for (const job of attrs) {
    const out = cache.get(cacheKey(lang, job.core));
    if (out !== undefined) writeAttr(job, out);
  }
}

/** One pass over the given roots: apply cache hits, translate the rest in small groups. */
async function translateTree(roots: Node[], gen: number): Promise<void> {
  const tr = translator;
  const lang = currentLang;
  if (!tr || gen !== generation || lang === "en" || typeof document === "undefined") return;

  const { texts, attrs } = collect(roots, lang);
  applyCached(texts, attrs, lang);

  /** core → jobs waiting for it */
  const waiters = new Map<string, { texts: TextJob[]; attrs: AttrJob[] }>();
  for (const job of texts) {
    if (cache.has(cacheKey(lang, job.core))) continue;
    if (job.node.nodeValue !== job.raw) continue;
    let group = waiters.get(job.core);
    if (!group) {
      group = { texts: [], attrs: [] };
      waiters.set(job.core, group);
    }
    group.texts.push(job);
  }
  for (const job of attrs) {
    if (cache.has(cacheKey(lang, job.core))) continue;
    if (job.el.getAttribute(job.name) !== job.raw) continue;
    let group = waiters.get(job.core);
    if (!group) {
      group = { texts: [], attrs: [] };
      waiters.set(job.core, group);
    }
    group.attrs.push(job);
  }

  const todo = [...waiters.keys()];
  if (!todo.length) return;

  const quiet = state.state === "active" && todo.length < 24;
  if (!quiet) publish({ state: "translating", lang, done: 0, total: todo.length });

  let done = 0;
  let failed = 0;
  let idx = 0;
  const CONCURRENCY = 4;
  const worker = async () => {
    for (;;) {
      if (gen !== generation) return;
      const i = idx++;
      if (i >= todo.length) return;
      const core = todo[i];
      let out: string | null = null;
      try {
        const raw = await tr.translate(core);
        out = typeof raw === "string" && raw.trim() ? raw.trim() : null;
      } catch {
        out = null;
      }
      if (gen !== generation) return;
      done += 1;
      if (out) {
        cache.set(cacheKey(lang, core), out);
        const group = waiters.get(core);
        if (group) {
          for (const job of group.texts) writeText(job, out);
          for (const job of group.attrs) writeAttr(job, out);
        }
      } else {
        failed += 1;
      }
      if (!quiet && (done % 8 === 0 || done === todo.length)) {
        publish({ state: "translating", lang, done, total: todo.length });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, todo.length) }, worker));
  if (gen !== generation) return;
  if (done === failed && done > 0) {
    publish({ state: "unsupported", lang, reason: "The browser's translator refused every line." });
    return;
  }
  if (state.state !== "unsupported") publish({ state: "active", lang });
}

/* ------------------------------------------------------------------ mutation tracking */

let pendingRoots: Node[] = [];
let scanTimer: number | null = null;
let chain: Promise<void> = Promise.resolve();

function enqueue(roots: Node[], gen: number): Promise<void> {
  chain = chain
    .then(() => {
      if (gen !== generation) return;
      const merged = pendingRoots.length ? [...roots, ...pendingRoots] : roots;
      pendingRoots = [];
      return translateTree(merged, gen);
    })
    .catch(() => {
      /* A failed pass leaves English text in place; the next change retries. */
    });
  return chain;
}

function scheduleScan(roots: Node[]): void {
  for (const n of roots) pendingRoots.push(n);
  if (scanTimer !== null || typeof window === "undefined") return;
  scanTimer = window.setTimeout(() => {
    scanTimer = null;
    if (!translator || currentLang === "en") {
      pendingRoots = [];
      return;
    }
    void enqueue([document.body], generation);
  }, 90);
}

function onMutations(records: MutationRecord[]): void {
  if (!translator || currentLang === "en") return;
  const roots: Node[] = [];
  for (const m of records) {
    if (m.type === "characterData") {
      const node = m.target as Text;
      if (node.nodeValue === lastWritten.get(node)) continue;
      // React wrote new source text over our translation: treat it as a fresh string.
      originals.delete(node);
      lastWritten.delete(node);
      roots.push(node);
    } else if (m.type === "childList") {
      m.addedNodes.forEach((n) => {
        if (n.nodeType === 1 || n.nodeType === 3) roots.push(n);
      });
    }
  }
  if (roots.length) scheduleScan(roots);
}

function observe(): void {
  if (observer || typeof MutationObserver === "undefined" || !document.body) return;
  observer = new MutationObserver(onMutations);
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
}

/* ------------------------------------------------------------------ public entry points */

/** Re-scan the visible page (route change, reopened page). Cheap: cache hits only. */
export function rescan(): void {
  if (typeof document === "undefined" || !document.body) return;
  if (!translator || currentLang === "en") return;
  scheduleScan([document.body]);
}

/**
 * Switch the page to `lang` ("en" restores the original text). Safe to call on every
 * change of the preference: calling it with the current language just rescans.
 */
export async function setLanguage(lang: string): Promise<void> {
  if (typeof document === "undefined" || typeof window === "undefined") return;
  if (lang === currentLang) {
    if (translator && state.state !== "unsupported") rescan();
    return;
  }
  const gen = ++generation;
  restoreDom();
  destroyTranslator();
  pendingRoots = [];
  if (scanTimer !== null) {
    window.clearTimeout(scanTimer);
    scanTimer = null;
  }
  chain = Promise.resolve();
  currentLang = lang;
  document.documentElement.lang = lang;

  if (lang === "en") {
    publish(IDLE);
    return;
  }

  const api = translatorApi();
  if (!api) {
    publish({ state: "unsupported", lang, reason: "This browser has no built-in translator." });
    return;
  }

  publish({ state: "preparing", lang, progress: null });

  let chosen: string | null = null;
  let downloadable = false;
  for (const tag of TARGET_TAGS[lang] ?? [lang]) {
    try {
      const a = await api.availability({ sourceLanguage: SOURCE, targetLanguage: tag });
      if (gen !== generation) return;
      if (a !== "unavailable") {
        chosen = tag;
        downloadable = a !== "available";
        break;
      }
    } catch {
      /* Try the next tag. */
    }
  }
  if (!chosen) {
    publish({ state: "unsupported", lang, reason: "This browser has no translation model for that language." });
    return;
  }

  let inst: TranslatorInstance;
  try {
    inst = await api.create({
      sourceLanguage: SOURCE,
      targetLanguage: chosen,
      monitor(m) {
        m.addEventListener("downloadprogress", (e) => {
          if (gen !== generation) return;
          const loaded = (e as Event & { loaded?: number }).loaded;
          publish({
            state: "preparing",
            lang,
            progress: typeof loaded === "number" ? Math.round(loaded * 100) : null,
          });
        });
      },
    });
  } catch {
    if (gen !== generation) return;
    publish({ state: "unsupported", lang, reason: "The browser could not start its translator." });
    // A model download can need a tap on some builds; retry once on the next gesture.
    if (downloadable) {
      const retry = () => {
        retryOff?.();
        if (gen !== generation) return;
        void setLanguage(lang);
      };
      window.addEventListener("pointerdown", retry, { once: true, capture: true });
      window.addEventListener("keydown", retry, { once: true, capture: true });
      retryOff = () => {
        window.removeEventListener("pointerdown", retry, { capture: true });
        window.removeEventListener("keydown", retry, { capture: true });
      };
    }
    return;
  }
  if (gen !== generation) {
    try {
      inst.destroy?.();
    } catch {
      /* ignore */
    }
    return;
  }

  translator = inst;
  observe();
  if (!document.body) {
    publish({ state: "active", lang });
    return;
  }
  publish({ state: "translating", lang, done: 0, total: 0 });
  await enqueue([document.body], gen);
}
