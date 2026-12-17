import { Fragment } from "react";
import type { ReactNode } from "react";
import { annotate } from "./Glossary";

/**
 * Inline markup for prose: `**bold**`, `*emphasis*`, measurements, part codes, plus
 * the glossary.
 *
 * Authors write emphasis naturally, and a literal asterisk in a safety warning
 * reads like a typo. Splitting on paired asterisks and returning elements keeps
 * this injection-free - no HTML string, no parser dependency.
 *
 * Single-level only, which is all the content asks for. A lone unpaired
 * asterisk is left as text rather than swallowing the rest of the sentence.
 *
 * Everything that renders authored prose goes through here, so the hoverable
 * definitions arrive site-wide from this one function rather than a pass over
 * every page. Emphasis splits first, which means a term deliberately broken
 * across an emphasis boundary simply isn't annotated - a fair trade for keeping
 * the two passes independent.
 */

/**
 * The same prose with no inline markup, for places that never render it.
 *
 * Structured data is read by a crawler, not a person, so `*emphasis*` there is
 * literal asterisks in a search result snippet rather than styling.
 */
export function plain(text: string): string {
  return text.replace(/\*\*([^*\n]+)\*\*/g, "$1").replace(/\*([^*\n]+)\*/g, "$1");
}

/**
 * Numbers that carry a unit, and money.
 *
 * A reader scanning a paragraph is looking for the figure - "48V", "0.5 mm",
 * "$40". Setting those in the mono face at a heavier weight lets the eye find
 * them without the author having to bold every one by hand, and it never fires
 * on a bare count ("3 pins", "two of three"), which would just be noise.
 */
const UNIT = "mA|Wh|Ah|kWh|mm|cm|km/h|mph|rpm|psi|Ω|ohms?|N·m|Nm|ft-?lb|°[CF]|V|A|W|ms|Hz|s";
const MEASURE = new RegExp(
  `(\\$\\d[\\d,]*(?:\\.\\d+)?|(?:\\d+(?:\\.\\d+)?\\s?[–-]\\s?)?\\d+(?:\\.\\d+)?\\s?(?:${UNIT})\\b|\\d+(?:\\.\\d+)?\\s?%)`,
  "g",
);

/**
 * Part and model codes: "XT60", "WD-40", "RJ45", "XUB-80", "TSDZ2".
 *
 * The corpus writes a connector by its part number, and a rider photographs the
 * number off their own plug to compare it. Those tokens get the same face as a
 * measurement (see `.rd-code` in `src/styles/read.css`) so they can be matched
 * character by character. Two letters plus two digits, or three letters plus one:
 * wide enough for every code in the data, narrow enough that "M6", "V3" and the
 * axis labels in the labs are left alone.
 */
const CODE = "\\b(?:[A-Z]{2,4}-?\\d{2,4}[A-Z]?|[A-Z]{3,6}-?\\d[A-Z]?)\\b";
/** One scan, figures first: a code that contains a number is a code, not a measurement. */
const TOKEN = new RegExp(`${MEASURE.source}|${CODE}`, "g");

function numberSpans(text: string, keyBase: string): ReactNode {
  if (!/\d/.test(text)) return text;
  const out: ReactNode[] = [];
  let cursor = 0;
  let n = 0;
  for (const m of text.matchAll(TOKEN)) {
    const at = m.index ?? 0;
    // "x5 mm" and "v1.5 mm" are part of a token, not a measurement.
    const before = at > 0 ? text[at - 1] : "";
    if (/[A-Za-z0-9.]/.test(before)) continue;
    if (at > cursor) out.push(text.slice(cursor, at));
    out.push(
      <span key={`${keyBase}-m${n++}`} className={m[1] ? "num" : "num rd-code"}>
        {m[0]}
      </span>,
    );
    cursor = at + m[0].length;
  }
  if (!out.length) return text;
  if (cursor < text.length) out.push(text.slice(cursor));
  return out;
}

/**
 * Meaningful words in prose: "battery"/"batteries" get the accent colour, and
 * symptom words share one solid underline. Only the -ing forms are underlined, so
 * an instruction like "click the button" is never marked as a symptom.
 */
const WORD = /\b(batter(?:y|ies)|clicking|grinding|whining|squealing|squeaking|rubbing|ticking|rattling|knocking|creaking|buzzing)\b/gi;

function wordSpans(text: string, keyBase: string): ReactNode {
  if (!/[a-z]/i.test(text)) return text;
  const out: ReactNode[] = [];
  let cursor = 0;
  let n = 0;
  for (const m of text.matchAll(WORD)) {
    const at = m.index ?? 0;
    if (at > cursor) out.push(text.slice(cursor, at));
    const word = m[0];
    out.push(
      <span key={`${keyBase}-w${n++}`} className={/^batter/i.test(word) ? "rd-key" : "rd-sym"}>
        {word}
      </span>,
    );
    cursor = at + word.length;
  }
  if (!out.length) return text;
  if (cursor < text.length) out.push(text.slice(cursor));
  return out;
}

/** Applies the word pass to the string leaves the number pass left behind. */
function withWords(node: ReactNode, keyBase: string): ReactNode {
  if (typeof node === "string") return wordSpans(node, keyBase);
  if (Array.isArray(node)) {
    return node.map((child, i) => (
      <Fragment key={`${keyBase}-y${i}`}>{withWords(child, `${keyBase}-y${i}`)}</Fragment>
    ));
  }
  return node;
}

/** Applies the measurement pass to the string leaves annotate() left behind. */
function withNumbers(node: ReactNode, keyBase: string): ReactNode {
  if (typeof node === "string") return withWords(numberSpans(node, keyBase), keyBase);
  if (Array.isArray(node)) {
    return node.map((child, i) => <Fragment key={`${keyBase}-w${i}`}>{withNumbers(child, `${keyBase}-w${i}`)}</Fragment>);
  }
  return node;
}

/**
 * Bolds the opening sentence of a step when it is short enough to work as a
 * label: "**Turn the bike on.** Hold the power button until…". Steps are read
 * as a list of actions, and the first few words are the action.
 */
function leadSplit(text: string): [string, string] | null {
  const m = /^([^.!?]{2,90}?[.!?])\s+(\S.*)$/s.exec(text);
  if (!m) return null;
  const lead = m[1];
  if (lead.split(/\s+/).length > 9) return null;
  // "Set it to 0.5 mm. Then…" would otherwise bold "Set it to 0."
  if (/\d\.$/.test(lead) || ABBREV.test(lead)) return null;
  return [lead, m[2]];
}

export interface RichOptions {
  /** Bold a short opening sentence - for step lists, not for paragraphs. */
  lead?: boolean;
}

export function rich(text: string, opts: RichOptions = {}): ReactNode {
  if (!text) return text;
  const seen = new Set<string>();
  const parts = text.includes("*") ? text.split(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g) : [text];

  return parts.map((part, i) => {
    const isBold = part.length > 4 && part.startsWith("**") && part.endsWith("**");
    if (isBold) {
      return <strong key={i}>{withNumbers(annotate(part.slice(2, -2), `b${i}`, seen), `b${i}`)}</strong>;
    }
    const isEmphasis = part.length > 2 && part.startsWith("*") && part.endsWith("*");
    if (isEmphasis) {
      /* Class, not inline: this used to lighten the ink by mixing towards white,
         which is invisible on paper and under the contrast floor in the light
         theme. Emphasis is carried by the face, and `.rd-em` says so once. */
      return (
        <em key={i} className="rd-em">
          {withNumbers(annotate(part.slice(1, -1), `e${i}`, seen), `e${i}`)}
        </em>
      );
    }
    if (opts.lead && i === 0) {
      const split = leadSplit(part);
      if (split) {
        return (
          <Fragment key={`p${i}`}>
            <strong>{withNumbers(annotate(split[0], `l${i}`, seen), `l${i}`)}</strong>{" "}
            {withNumbers(annotate(split[1], `r${i}`, seen), `r${i}`)}
          </Fragment>
        );
      }
    }
    // Keyed Fragment because annotate returns a node array, not a single node.
    return <Fragment key={`p${i}`}>{withNumbers(annotate(part, `p${i}`, seen), `p${i}`)}</Fragment>;
  });
}

const ABBREV = /\b(?:e\.g|i\.e|vs|etc|approx|no|fig|dr|mr|mrs|inc|ltd)\.$/i;

/**
 * Breaks a wall of prose into paragraphs at sentence boundaries.
 *
 * The authored explanations run long because the reasoning is continuous, but a
 * 130-word block on a phone is where readers give up. This splits on real
 * sentence ends only - decimals, abbreviations and initials stay put - and
 * groups the sentences to a word budget, so short text is returned untouched.
 */
export function splitParagraphs(text: string, maxWords = 56): string[] {
  const clean = text.trim().replace(/\s+/g, " ");
  if (!clean) return [text];

  const words = (s: string) => s.split(" ").filter(Boolean).length;
  const sentences: string[] = [];
  let start = 0;
  for (const m of clean.matchAll(/([.!?]+["')\]]*)(\s+)(?=[A-Z0-9"'(\[])/g)) {
    const end = (m.index ?? 0) + m[1].length;
    const piece = clean.slice(start, end);
    // An abbreviation, an initial, or a fragment too short to stand alone.
    if (ABBREV.test(piece) || /^[A-Z]\.$/.test(piece) || words(piece) < 4) continue;
    sentences.push(piece);
    start = (m.index ?? 0) + m[0].length;
  }
  const tail = clean.slice(start);
  if (tail) sentences.push(tail);
  if (sentences.length < 2) return [clean];

  const out: string[] = [];
  let cur = "";
  for (const s of sentences) {
    if (!cur) cur = s;
    else if (words(cur) + words(s) <= maxWords) cur = `${cur} ${s}`;
    else {
      out.push(cur);
      cur = s;
    }
  }
  if (cur) out.push(cur);

  // A two-word orphan reads worse than the long paragraph it came from.
  if (out.length > 1 && words(out[out.length - 1]) < 12) {
    const last = out.pop() as string;
    out[out.length - 1] = `${out[out.length - 1]} ${last}`;
  }
  // Emphasis markers must stay paired inside a chunk.
  for (let i = 0; i < out.length - 1; i++) {
    if ((out[i].match(/\*/g) ?? []).length % 2 === 1) {
      out[i] = `${out[i]} ${out[i + 1]}`;
      out.splice(i + 1, 1);
      i--;
    }
  }
  return out;
}
