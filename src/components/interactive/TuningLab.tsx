import { useMemo, useState, type ReactNode } from "react";
import { controllers } from "../../data/builds";
import { TUNE_STOCK } from "../../data/tunes";
import { copy } from "../../data/copy";
import { TUNE_LIMITS } from "../../data/tunes";
import { planTune, tuneList, tuneOf, type TuneIssue } from "../../lib/tuneModel";
import { PULL_REF_MPH } from "../../lib/speedModel";
import { useLabField } from "../../lib/customer";
import { Slider } from "./LimitLab";
import { rich } from "../ui/Rich";
import { Prose } from "../ui/Prose";
import { Roll } from "../ui/Roll";

const VOLT = "var(--volt)";
const WARN = "var(--warn)";
const DANGER = "var(--danger)";
const BLUE = "var(--info)";
const CYAN = "var(--cyan)";

const p = copy.labs.tuning.panel;

/**
 * The tuning lab: a speed nobody promised you, and the parts that get near it.
 *
 * It is a queue, not a form. The reader taps changes in the order they would do them at the
 * bench, and each tap re-runs the whole model rather than adding up a table of expected gains -
 * which is the only way the page can honestly show that a chainring bought before the limiter is
 * switched off buys nothing at the speed you asked for. No chip carries a previewed number: a
 * tune's effect is a property of the bike in front of it, so the figure only exists once the
 * order is fixed. The badge on a chip is the *kind* of claim it makes, never the size of it.
 *
 * There is no price here. The parts are the build lab's, but this bike is hypothetical, and a
 * dollar figure on a hypothetical build is the one number a reader will actually repeat to
 * someone else. Cost is paid in wheel torque, range and the warnings underneath.
 */

/** The chip badge's color, so the four claims are distinguishable without reading them. */
const BUYS_TONE: Record<keyof typeof p.buys, string> = {
  ceiling: VOLT,
  pull: WARN,
  unlock: BLUE,
  feel: CYAN,
  both: "var(--violet)",
};

/** Cards that mean "this will hurt something", as opposed to "this will cost you something". */
const HARD: string[] = ["overvolt", "wound", "clearance", "rating"];

function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "grid", gap: 5 }}>
        <span
          style={{
            fontSize: 11.5,
            fontWeight: 700,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: "var(--muted)",
            borderBottom: "1px solid var(--line-soft)",
            paddingBottom: 5,
          }}
        >
          {title}
        </span>
        {note && (
          <span className="muted" style={{ fontSize: 12.8, lineHeight: 1.5 }}>
            {rich(note)}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

/** A signed change, in the mono face the other labs use for figures. */
function Delta({ label, value, unit, digits = 1 }: { label: string; value: number; unit: string; digits?: number }) {
  /* Anything that rounds to nothing prints as nothing: "-0.0" is a rounding artefact, not a loss. */
  const dead = Number(value.toFixed(digits)) === 0;
  const tone = dead ? "var(--muted)" : value > 0 ? VOLT : DANGER;
  const text = dead ? (0).toFixed(digits) : `${value > 0 ? "+" : ""}${value.toFixed(digits)}`;
  return (
    <span style={{ fontSize: 12.2, color: "var(--muted-2)", whiteSpace: "nowrap" }}>
      {label} <span style={{ fontFamily: "var(--font-mono)", color: tone }}>{text}</span> {unit}
    </span>
  );
}

/** The four answers, on screen while the chips move. */
function Headline({ mph, free, launch, range }: { mph: number; free: number; launch: number; range: number }) {
  const tiles = [
    { l: p.tiles.top, v: mph.toFixed(1), unit: p.mphUnit, note: p.tiles.topNote, tone: VOLT },
    { l: p.tiles.ceiling, v: free.toFixed(1), unit: p.mphUnit, note: p.tiles.ceilingNote, tone: "var(--text)" },
    { l: p.tiles.launch, v: launch.toFixed(1), unit: p.nmUnit, note: p.tiles.launchNote, tone: WARN },
    { l: p.tiles.range, v: Math.round(range).toString(), unit: p.miUnit, note: p.tiles.rangeNote, tone: BLUE },
  ];
  return (
    <div
      style={{
        position: "sticky",
        top: 66,
        zIndex: 30,
        display: "grid",
        gap: 8,
        gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
        background: "var(--well-deep)",
        border: "1px solid var(--line)",
        borderRadius: 12,
        padding: 8,
        boxShadow: "0 10px 26px var(--shade)",
      }}
    >
      {tiles.map((t) => (
        <div key={t.l} className="panel-flat" style={{ padding: "9px 11px" }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase", color: "var(--muted)" }}>
            {t.l}
          </div>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 21, marginTop: 3, color: t.tone }}>
            <Roll value={t.v} />
            <span style={{ fontSize: 12.5, color: "var(--muted)" }}> {t.unit}</span>
          </div>
          <div className="muted" style={{ fontSize: 12, marginTop: 3 }}>
            {t.note}
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * One card, one consequence.
 *
 * Same contract as the build lab: the maths reports a kind and its numbers, every word here comes
 * from content, and the figures print outside the sentence so a reworded warning cannot drop the
 * measurement that justifies it.
 */
function issueText(issue: TuneIssue): { lead: string; body: string; figures: string } {
  const s = p.issues;
  const n = issue.numbers;
  switch (issue.kind) {
    case "overvolt":
      return { lead: s.overvoltLead, body: s.overvoltBody, figures: `${s.overvoltFig} ${n[0]}V · ${s.overvoltFig2} ${n[1]}V` };
    case "wound":
      return { lead: s.woundLead, body: s.woundBody, figures: `${s.woundFig} ${n[0]}S · ${s.woundFig2} ${n[1]}–${n[2]}S` };
    case "clearance":
      return { lead: s.clearanceLead, body: s.clearanceBody, figures: `${s.clearanceFig} ${n[0].toFixed(1)}" · ${s.clearanceFig2} ${n[1].toFixed(1)}"` };
    case "harsh":
      return { lead: s.harshLead, body: s.harshBody, figures: `${s.harshFig} ${n[0]} · ${s.harshFig2} ${n[1]}` };
    case "rating":
      return { lead: s.ratingLead, body: s.ratingBody, figures: `${s.ratingFig} ${Math.round(n[0])} mph · ${s.ratingFig2} ${Math.round(n[1])} mph` };
    case "class":
      return { lead: s.classLead, body: s.classBody, figures: `${s.classFig} ${Math.round(n[0])} mph · ${s.classFig2} ${Math.round(n[1])} mph` };
    case "speedo":
      return {
        lead: s.speedoLead,
        body: s.speedoBody,
        figures: `${s.speedoFig} ${n[0]}% · ${s.speedoFig2} ${n[1]} ${p.mphUnit} / ${n[2]} ${p.mphUnit}`,
      };
    case "nochange":
      return {
        lead: s.nochangeLead,
        body: s.nochangeBody,
        figures: `${s.nochangeFig} ${n[0]} ${p.mphUnit} · ${s.nochangeFig2} ${n[1]} ${p.mphUnit}`,
      };
  }
}

export function TuningLab() {
  const limiterMph = controllers.find((c) => c.id === TUNE_STOCK.controllerId)?.limiterMph ?? TUNE_LIMITS.classTopMph;
  const [target, setTarget] = useLabField("tuning", "target", limiterMph);
  /*
   * The queue is component state, not a stored field: the customer endpoint keeps primitives and
   * truncates strings at 60 characters, and nine ids joined with commas is 74. A tune list is a
   * thing you build while you look at it, so losing it on a reload costs a few taps and no maths.
   */
  const [ids, setIds] = useState<string[]>([]);

  const plan = useMemo(() => planTune(ids, target), [ids, target]);

  const toggle = (id: string) => setIds((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  const presets = [
    { id: "limiter", mph: limiterMph },
    { id: "class", mph: TUNE_LIMITS.classTopMph },
    { id: "rating", mph: TUNE_LIMITS.tireRatingMph },
    { id: "far", mph: 45 },
  ];

  const verdict = (
    <>
      <b>{p.verdictLead}</b>
      {p.cols.mph} {p.verdictF1}
      <b>{plan.now.mph.toFixed(1)}</b>
      {p.verdictF2}
      <b>{target}</b> {p.verdictF3}
      <b>{plan.now.launchNm.toFixed(1)}</b> {p.verdictF4}
      <b>{Math.round(plan.now.rangeMiles)}</b> {p.verdictF5}
      {rich(plan.reached ? p.reachedTail : p.shortTail)}
    </>
  );

  return (
    <div className="panel" style={{ padding: 20, display: "grid", gap: 18 }}>
      <header style={{ display: "grid", gap: 6 }}>
        <div style={{ display: "flex", gap: 9, alignItems: "center", flexWrap: "wrap" }}>
          <h2 className="t-h3">{p.h2}</h2>
          <span className="chip" style={{ color: WARN, borderColor: `color-mix(in oklab, ${WARN} 45%, transparent)` }}>
            {p.chip}
          </span>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 14.6, lineHeight: 1.7, maxWidth: 700 }}>
          {rich(p.body)}
        </p>
      </header>

      <Headline mph={plan.now.mph} free={plan.now.freeMph} launch={plan.now.launchNm} range={plan.now.rangeMiles} />

      <div style={{ display: "grid", gap: 18, gridTemplateColumns: "repeat(auto-fit, minmax(288px, 1fr))", alignItems: "start" }}>
        <div style={{ display: "grid", gap: 18, minWidth: 0 }}>
          <Group title={p.targetTitle} note={p.targetHint}>
            <Slider
              label={p.targetLabel}
              value={target}
              min={5}
              max={60}
              unit={p.mphUnit}
              accent={VOLT}
              onChange={setTarget}
            />
            <div style={{ display: "grid", gap: 6 }}>
              <span className="t-kicker" style={{ margin: 0, color: "var(--muted)" }}>
                {p.presetTitle}
              </span>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {presets.map((pr) => {
                  const on = target === pr.mph;
                  return (
                    <button
                      key={pr.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setTarget(pr.mph)}
                      className="btn"
                      style={{
                        padding: "9px 12px",
                        minHeight: 44,
                        fontSize: 13,
                        textAlign: "left",
                        lineHeight: 1.35,
                        background: on ? "var(--raise)" : "var(--panel)",
                        borderColor: on ? `color-mix(in oklab, ${VOLT} 55%, transparent)` : "var(--line)",
                        color: "var(--text)",
                      }}
                    >
                      {p.presets[pr.id as keyof typeof p.presets]}
                      <span className="muted" style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>
                        {" "}
                        {pr.mph}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </Group>

          <Group title={p.chipTitle} note={p.chipNote}>
            <div style={{ display: "grid", gap: 6, gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
              {tuneList.map((tune) => {
                const at = ids.indexOf(tune.id);
                const on = at >= 0;
                const tone = BUYS_TONE[tune.buys];
                return (
                  <button
                    key={tune.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(tune.id)}
                    className="btn"
                    style={{
                      display: "grid",
                      gap: 3,
                      padding: "10px 12px",
                      minHeight: 56,
                      textAlign: "left",
                      lineHeight: 1.3,
                      background: on ? "var(--raise)" : "var(--panel)",
                      borderColor: on ? `color-mix(in oklab, ${tone} 60%, transparent)` : "var(--line)",
                      color: "var(--text)",
                    }}
                  >
                    <span style={{ fontSize: 13.4, fontWeight: 650 }}>
                      {on && (
                        <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: tone, marginRight: 6 }}>
                          {at + 1}
                        </span>
                      )}
                      {tune.label}
                    </span>
                    <span style={{ fontSize: 11.5, color: tone }}>{p.buys[tune.buys]}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setIds([])}
              disabled={!ids.length}
              style={{ padding: "10px 15px", fontSize: 13.5, justifySelf: "start", opacity: ids.length ? 1 : 0.5 }}
            >
              {p.resetCta}
            </button>
          </Group>
        </div>

        <div style={{ display: "grid", gap: 14, minWidth: 0 }}>
          <div
            style={{
              border: `1px solid color-mix(in oklab, ${VOLT} 38%, transparent)`,
              background: `color-mix(in oklab, ${VOLT} 8%, transparent)`,
              borderRadius: 12,
              padding: "12px 14px",
              fontSize: 13.6,
              lineHeight: 1.6,
              color: "var(--volt-soft)",
            }}
          >
            {verdict}
          </div>

          {plan.issues.map((issue) => {
            const t = issueText(issue);
            const bad = HARD.includes(issue.kind);
            const tone = bad ? DANGER : WARN;
            return (
              <div
                key={issue.kind}
                style={{
                  border: `1px solid color-mix(in oklab, ${tone} 38%, transparent)`,
                  background: `color-mix(in oklab, ${tone} 8%, transparent)`,
                  borderRadius: 12,
                  padding: "11px 13px",
                  display: "grid",
                  gap: 6,
                  fontSize: 13.4,
                  lineHeight: 1.6,
                  color: bad ? "var(--danger-soft)" : "var(--warn-soft)",
                }}
              >
                <span>
                  <b>{t.lead}</b>
                  {rich(t.body)}
                </span>
                <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, opacity: 0.85 }}>{t.figures}</span>
              </div>
            );
          })}

          <div className="panel-flat" style={{ padding: "12px 14px", display: "grid", gap: 9 }}>
            <div style={{ display: "grid", gap: 3 }}>
              <span style={{ fontSize: 12.5, fontWeight: 650, color: "var(--muted)" }}>{p.ledgerTitle}</span>
              <span className="muted" style={{ fontSize: 12.8, lineHeight: 1.5 }}>
                {rich(p.ledgerNote)}
              </span>
            </div>

            <div style={{ display: "grid", gap: 8 }}>
              <div style={{ borderTop: "1px solid var(--line)", paddingTop: 8 }}>
                <div style={{ display: "flex", gap: 10, justifyContent: "space-between", alignItems: "baseline" }}>
                  <span style={{ fontSize: 13, fontWeight: 650 }}>{p.stockRow}</span>
                  <span style={{ fontFamily: "var(--font-mono)", fontSize: 13, color: VOLT }}>
                    {plan.base.mph.toFixed(1)} {p.mphUnit}
                  </span>
                </div>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 4 }}>
                  <span style={{ fontSize: 12.2, color: "var(--muted-2)" }}>
                    {p.cols.free}{" "}
                    <span style={{ fontFamily: "var(--font-mono)" }}>
                      {plan.base.freeMph.toFixed(1)} {p.mphUnit}
                    </span>
                  </span>
                  <span style={{ fontSize: 12.2, color: "var(--muted-2)" }}>
                    {p.cols.launch}{" "}
                    <span style={{ fontFamily: "var(--font-mono)" }}>
                      {plan.base.launchNm.toFixed(1)} {p.nmUnit}
                    </span>
                  </span>
                  <span style={{ fontSize: 12.2, color: "var(--muted-2)" }}>
                    {p.cols.pull}{" "}
                    <span style={{ fontFamily: "var(--font-mono)" }}>
                      {plan.base.pullN.toFixed(0)} {p.nUnit}
                    </span>
                  </span>
                  <span style={{ fontSize: 12.2, color: "var(--muted-2)" }}>
                    {p.cols.range}{" "}
                    <span style={{ fontFamily: "var(--font-mono)" }}>
                      {Math.round(plan.base.rangeMiles)} {p.miUnit}
                    </span>
                  </span>
                </div>
              </div>

              {!plan.steps.length && (
                <p className="muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.55 }}>
                  {p.emptyRows}
                </p>
              )}

              {plan.steps.map((step, i) => {
                const tune = tuneOf(step.id);
                if (!tune) return null;
                return (
                  <div key={`${step.id}-${i}`} style={{ borderTop: "1px solid var(--line-soft)", paddingTop: 8 }}>
                    <div style={{ display: "flex", gap: 10, justifyContent: "space-between", alignItems: "baseline" }}>
                      <span style={{ fontSize: 13, fontWeight: 650 }}>
                        <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: BUYS_TONE[tune.buys], marginRight: 6 }}>
                          {i + 1}
                        </span>
                        {tune.label}
                      </span>
                      <span style={{ fontFamily: "var(--font-mono)", fontSize: 13, color: VOLT }}>
                        {step.mph.toFixed(1)} {p.mphUnit}
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 4 }}>
                      <Delta label={p.cols.mph} value={step.dMph} unit={p.mphUnit} />
                      <Delta label={p.cols.free} value={step.dFree} unit={p.mphUnit} />
                      <Delta label={p.cols.launch} value={step.dLaunch} unit={p.nmUnit} />
                      <Delta label={p.cols.pull} value={step.dPull} unit={p.nUnit} digits={0} />
                      <Delta label={p.cols.range} value={step.dRange} unit={p.miUnit} />
                    </div>
                  </div>
                );
              })}
            </div>

            <p className="muted" style={{ margin: 0, fontSize: 12.2, lineHeight: 1.5 }}>
              {p.pullNoteBefore}
              {PULL_REF_MPH}
              {p.pullNoteTail}
            </p>
          </div>

          <div className="panel-flat" style={{ padding: "12px 14px", display: "grid", gap: 10 }}>
            <div style={{ display: "grid", gap: 3 }}>
              <span style={{ fontSize: 12.5, fontWeight: 650, color: "var(--muted)" }}>{p.recipeTitle}</span>
              <span className="muted" style={{ fontSize: 12.8, lineHeight: 1.5 }}>
                {rich(p.recipeNote)}
              </span>
            </div>
            {!plan.steps.length && (
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                {p.recipeEmpty}
              </p>
            )}
            {plan.steps.map((step, i) => {
              const tune = tuneOf(step.id);
              if (!tune) return null;
              return (
                <div key={`recipe-${step.id}-${i}`} style={{ borderTop: "1px solid var(--line-soft)", paddingTop: 9, display: "grid", gap: 4 }}>
                  <div style={{ display: "flex", gap: 10, justifyContent: "space-between", alignItems: "baseline" }}>
                    <span style={{ fontSize: 13.4, fontWeight: 700 }}>
                      {i + 1}. {tune.label}
                    </span>
                    <span style={{ fontFamily: "var(--font-mono)", fontSize: 12.4, color: "var(--muted)" }}>
                      {p.recipeResult}
                      {step.mph.toFixed(1)}
                      {p.recipeResultTail}
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: 13.2, lineHeight: 1.6 }}>{rich(tune.does)}</p>
                  <p className="muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.6 }}>
                    {rich(tune.verdict)}
                  </p>
                  <p className="muted" style={{ margin: 0, fontSize: 12.2, lineHeight: 1.5 }}>
                    <b>{p.recipeSource}</b> {rich(tune.source)}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="muted" style={{ margin: 0 }}>
        <Prose text={p.footnote} style={{ fontSize: 13, lineHeight: 1.65 }} />
      </div>
    </div>
  );
}
