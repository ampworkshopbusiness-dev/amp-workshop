import { site } from "./categories";
import type { ImageRef, Symptom } from "./types";
import { ANIMATION_KEYS } from "./types";

/**
 * Content validator. Typo an `evidence.cause` id and the ranking silently
 * stops scoring that answer, which is the nastiest failure mode in a data-driven
 * diagnostic. Run it in dev console and in CI.
 *
 *   validateContent(symptoms) // -> string[] of problems, empty when clean
 */
export function validateContent(all: Symptom[]): string[] {
  const problems: string[] = [];
  const seenSlug = new Set<string>();
  const seenId = new Set<string>();

  const VALID_ANIM = new Set<string>(ANIMATION_KEYS);

  /**
   * Provenance gate. A "photo" or "screenshot" on a site that sells trust is a
   * claim about reality, so it has to name where it came from and what we may do
   * with it. Illustrations and diagrams declare their own nature in the badge, so
   * they need no license field - but they must never be captioned as if real.
   *
   * A brand "logo" is neither: it is somebody else's trademark, used to name what
   * the bench works on. It carries provenance for the same reason a photo does -
   * so a claim can be traced back - and the reel only ever renders it as a vendor
   * mark once the file actually resolves.
   */
  const NEEDS_PROVENANCE = new Set(["photo", "screenshot", "logo"]);
  const checkImage = (img: ImageRef | undefined, where: string) => {
    if (!img) return;
    // `/img/` is what ships in the repo; `/media/` is what the owner uploads from the
    // editing panel, which lives in the KV store and only exists on the deployed site.
    if (!/^\/(img|media)\//.test(img.src)) {
      problems.push(`${where}: image src "${img.src}" must live under /img/ or /media/`);
    }
    if (img.alt.trim().length < 12) problems.push(`${where}: image alt is too short to be useful`);
    if (!img.caption.trim()) problems.push(`${where}: image has an empty caption`);
    if (NEEDS_PROVENANCE.has(img.kind)) {
      if (!img.credit?.trim()) problems.push(`${where}: kind "${img.kind}" needs a credit - where did it come from?`);
      if (!img.license) problems.push(`${where}: kind "${img.kind}" needs a license before it ships`);
    }
  };

  for (const s of all) {
    if (seenSlug.has(s.slug)) problems.push(`${s.id}: duplicate slug "${s.slug}"`);
    if (seenId.has(s.id)) problems.push(`${s.id}: duplicate symptom id`);
    seenSlug.add(s.slug);
    seenId.add(s.id);

    if (!VALID_ANIM.has(s.animation)) problems.push(`${s.id}: unknown animation "${s.animation}"`);
    if (s.questions.length < 3) problems.push(`${s.id}: only ${s.questions.length} questions`);
    if (s.causes.length < 3) problems.push(`${s.id}: only ${s.causes.length} causes`);

    const causeIds = new Set(s.causes.map((c) => c.id));
    const qIds = new Set(s.questions.map((q) => q.id));

    for (const qid of s.flow ?? []) {
      if (!qIds.has(qid)) problems.push(`${s.id}: flow references unknown question "${qid}"`);
    }

    for (const q of s.questions) {
      const aIds = new Set<string>();
      if (q.answers.length < 2) problems.push(`${s.id}/${q.id}: needs at least 2 answers`);
      for (const a of q.answers) {
        if (aIds.has(a.id)) problems.push(`${s.id}/${q.id}: duplicate answer id "${a.id}"`);
        aIds.add(a.id);
        if (a.stop && !a.stopMessage) problems.push(`${s.id}/${q.id}/${a.id}: stop without stopMessage`);
        for (const e of a.evidence ?? []) {
          if (!causeIds.has(e.cause)) {
            problems.push(
              `${s.id}/${q.id}/${a.id}: evidence targets unknown cause "${e.cause}" - valid ids: ${[...causeIds].join(", ")}`,
            );
          }
          if (Math.abs(e.weight) > 6) problems.push(`${s.id}/${q.id}/${a.id}: weight ${e.weight} is out of range`);
        }
      }
      // An answer whose evidence targets nothing can never narrow the ranking.
      const orphan = q.answers.filter((a) => (a.evidence ?? []).length === 0 && !a.stop);
      if (orphan.length === q.answers.length) {
        problems.push(`${s.id}/${q.id}: no answer contributes evidence`);
      }
      for (const [aid, targets] of Object.entries(q.branch ?? {})) {
        if (!aIds.has(aid)) problems.push(`${s.id}/${q.id}: branch key "${aid}" is not an answer id`);
        for (const t of targets) {
          if (!qIds.has(t)) problems.push(`${s.id}/${q.id}: branch targets unknown question "${t}"`);
        }
      }
      if (q.animation && !VALID_ANIM.has(q.animation)) {
        problems.push(`${s.id}/${q.id}: unknown animation "${q.animation}"`);
      }
      checkImage(q.image, `${s.id}/${q.id}`);
    }

    for (const c of s.causes) {
      // Causes nobody can ever reach are dead content - usually a typo'd evidence id.
      const reachable = s.questions.some((q) =>
        q.answers.some((a) => a.evidence?.some((e) => e.cause === c.id)),
      );
      if (!reachable) problems.push(`${s.id}: cause "${c.id}" has no evidence pointing at it`);
      if (c.animation && !VALID_ANIM.has(c.animation)) {
        problems.push(`${s.id}/${c.id}: unknown animation "${c.animation}"`);
      }
      if (c.costEstUsd && c.costEstUsd[0] > c.costEstUsd[1]) problems.push(`${s.id}/${c.id}: cost range inverted`);
      checkImage(c.image, `${s.id}/${c.id}`);
      for (const step of c.fix?.steps ?? []) checkImage(step.image, `${s.id}/${c.id}/${step.title.slice(0, 24)}`);
      for (const rel of c.relatedSymptoms ?? []) {
        if (!all.some((x) => x.id === rel)) problems.push(`${s.id}/${c.id}: unknown related symptom "${rel}"`);
      }
    }
  }

  // Brand marks: an empty slot is the normal state (the reel draws our own sign
  // plate), so a missing file is not a problem. A slot that points somewhere the
  // reel will never load is - a typo'd name or a stray path silently ships a
  // invented glyph while the credit claims a vendor logo.
  for (const b of site.brands) {
    if (!b.logo) continue;
    checkImage(b.logo, `brand/${b.id}`);
    if (b.logo.kind !== "logo") problems.push(`brand/${b.id}: a logo slot must stay kind "logo"`);
    const file = b.logo.src.split("/").pop() ?? "";
    if (b.logo.src.startsWith("/img/brands/") && file.replace(/\.[^.]+$/, "") !== b.id) {
      problems.push(`brand/${b.id}: logo file "${file}" has to be named after the brand id`);
    }
  }

  return problems;
}
