import { useEffect, useState } from "react";
import type { SceneProps } from "./types";
import { Caption, Controls, Knob, Picks, Readout, clamp, useReplay } from "./kit";

const FRAME = "var(--line-strong)";
const STRUCT = "var(--art-2)";
const VOLT = "var(--volt)";
/* Scene callouts stay in the one cyan family; weight rises by brightness, not hue. */
const WARN = "var(--volt-hi)";
const DANGER = "var(--volt-soft)";
const STEEL = "var(--muted-2)";
const COPPER = "var(--info)";

const HUB_MODES = [
  { id: "none", label: "nothing" },
  { id: "hall", label: "dead sensor" },
  { id: "gear-wear", label: "worn gears" },
  { id: "freewheel", label: "slipping freewheel" },
  { id: "phase-short", label: "shorted wire" },
  { id: "loose-axle", label: "loose axle" },
] as const;

const HUB_FAULT: Record<string, string> = {
  hall: "hall",
  "gear-wear": "gear-wear",
  freewheel: "freewheel",
  "phase-short": "phase-short",
  "loose-axle": "loose-axle",
};

/**
 * Geared hub motor cutaway. Turn the wheel speed and the phase current up and
 * down, and pick which part is failing - the can, the planets and the windings
 * all respond to the numbers rather than to a canned picture.
 *
 * What turns is only what the reader says is turning: the shell and the planetary
 * stage are gated on the speed knob and stop when it reads zero, which is also what
 * the scene is diagnosing. Everything else is a mark on the drawing, not a throb - a
 * dead hall sensor that pulses is contradicting itself, and "loose axle" is now drawn
 * as the thing a loose axle does: the whole wheel walks along the shaft and stays there,
 * with the rim's nominal position ghosted behind it so you can see how far.
 */
export function HubMotor({ fault, label, compact }: SceneProps) {
  const initial = {
    mode: HUB_FAULT[fault ?? ""] ?? "none",
    speed: fault === "seized" ? 0 : 18,
    amps: fault === "phase-short" ? 95 : 45,
  };
  const [mode, setMode] = useState(initial.mode);
  const [speed, setSpeed] = useState(initial.speed);
  const [amps, setAmps] = useState(initial.amps);
  const { host, replay } = useReplay();

  const spin = speed >= 0.5;
  const canDur = clamp(22 / (speed + 4), 0.45, 12);
  const gearDur = clamp(canDur / 2.8, 0.2, 6);
  const worn = mode === "gear-wear" || mode === "freewheel";
  const heat = clamp((amps - 40) / 80, 0, 1);
  const loose = mode === "loose-axle";
  /** how far a loose wheel walks down the shaft before it jams - a drawing amount, not a spec */
  const WALK = 7;

  useEffect(() => {
    replay();
  }, [mode, replay]);

  return (
    <>
      <svg ref={host} viewBox="0 0 320 200" role="img" aria-label={label} data-scene="1" focusable="false">
        {/* where the rim used to sit, so the walk has something to be measured against */}
        {loose && <circle cx="160" cy="96" r="74" fill="none" stroke={FRAME} strokeWidth="1" strokeDasharray="3 4" opacity="0.7" />}
        <g transform={loose ? `translate(${WALK} 0)` : undefined}>
          {loose && (
            <animateTransform
              attributeName="transform"
              type="translate"
              values={`0 0;${WALK + 2} 0;${WALK} 0`}
              keyTimes="0;0.65;1"
              calcMode="spline"
              keySplines="0.3 0 0.5 1;0.4 0 0.6 1"
              dur="1.1s"
              begin="indefinite"
              fill="freeze"
            />
          )}
          {/* tire / rim */}
          <circle cx="160" cy="96" r="74" fill="none" stroke={FRAME} strokeWidth="10" />
          <circle cx="160" cy="96" r="60" fill="var(--well-deep)" stroke={STRUCT} strokeWidth="1.5" />

          {/* rotating outer can with bonded magnets */}
          <g className={spin ? "vw-spin" : undefined} style={spin ? { animationDuration: `${canDur.toFixed(2)}s` } : undefined}>
            <circle cx="160" cy="96" r="46" fill="none" stroke="var(--art-1)" strokeWidth="8" />
            {Array.from({ length: 8 }).map((_, i) => {
              const a = (i / 8) * Math.PI * 2;
              return (
                <rect
                  key={i}
                  x={160 + Math.cos(a) * 46 - 5}
                  y={96 + Math.sin(a) * 46 - 4}
                  width="10"
                  height="8"
                  rx="1.5"
                  fill={i % 2 ? "var(--art-2)" : "var(--art-3)"}
                  transform={`rotate(${(a * 180) / Math.PI + 90} ${160 + Math.cos(a) * 46} ${96 + Math.sin(a) * 46})`}
                />
              );
            })}
          </g>

          {/* stator teeth + windings */}
          <g>
            {Array.from({ length: 6 }).map((_, i) => {
              const a = (i / 6) * Math.PI * 2;
              const x = 160 + Math.cos(a) * 26;
              const y = 96 + Math.sin(a) * 26;
              const isHall = mode === "hall" && i === 1;
              const isPhase = mode === "phase-short" && i === 3;
              return (
                <g key={i}>
                  <rect x={x - 6} y={y - 6} width="12" height="12" rx="2" fill="var(--raise)" stroke={STRUCT} />
                  <rect x={x - 4} y={y - 4} width="8" height="8" rx="1.5" fill={COPPER} opacity="0.9" />
                  <rect x={x - 4} y={y - 4} width="8" height="8" rx="1.5" fill={DANGER} opacity={isPhase ? 0.95 : heat} />
                  {isHall && (
                    <g transform={`translate(${x} ${y - 11})`}>
                      <circle r="3.6" fill="var(--well-deep)" stroke={DANGER} strokeWidth="1.4" />
                      <path d="M-2.4 -2.4 L2.4 2.4 M2.4 -2.4 L-2.4 2.4" stroke={DANGER} strokeWidth="1.2" />
                    </g>
                  )}
                  {isPhase && (
                    <g>
                      <circle cx={x} cy={y} r="12" fill="none" stroke={DANGER} strokeWidth="1.2" strokeDasharray="2 2" />
                      <path d={`M${x + 12} ${y} H${x + 24}`} stroke={DANGER} strokeWidth="1" />
                      <text x={x + 27} y={y + 3} fill={DANGER} fontSize="8" fontFamily="var(--font-mono)">
                        shorted turn
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
            <circle cx="160" cy="96" r="17" fill="var(--well)" stroke={STRUCT} />
          </g>
        </g>

        {/* planetary stage */}
        <g transform="translate(216 40)">
          <rect x="-4" y="-4" width="86" height="56" rx="4" fill="var(--well)" stroke={FRAME} />
          <text x="39" y="10" textAnchor="middle" fill="var(--muted-2)" fontSize="8.5" fontFamily="var(--font-mono)">
            planetary stage
          </text>
          <g className={spin ? "vw-spin" : undefined} style={spin ? { animationDuration: `${gearDur.toFixed(2)}s` } : undefined}>
            {Array.from({ length: 6 }).map((_, i) => {
              const a = (i / 6) * Math.PI * 2;
              return (
                <rect
                  key={i}
                  x={39 + Math.cos(a) * 11 - 3}
                  y={32 + Math.sin(a) * 11 - 3}
                  width="6"
                  height="6"
                  rx="1"
                  fill={worn ? DANGER : STEEL}
                />
              );
            })}
          </g>
          {worn && (
            <text x="39" y="52" textAnchor="middle" fill={DANGER} fontSize="8" fontFamily="var(--font-mono)">
              teeth sheared
            </text>
          )}
        </g>

        {/* axle + torque washers */}
        <path d="M60 96 H260" stroke={STRUCT} strokeWidth="3" opacity="0.5" />
        {loose && (
          <g>
            <path
              d={`M86 112 H${86 + WALK} M${86 + WALK} 112 l-4 -2.5 M${86 + WALK} 112 l-4 2.5`}
              stroke={DANGER}
              strokeWidth="1.4"
              fill="none"
            />
            <text x={96 + WALK} y="115" fill={DANGER} fontSize="8" fontFamily="var(--font-mono)">
              wheel walks, magnets rub
            </text>
          </g>
        )}

        <Caption
          text={
            !spin
              ? "nothing is turning: seized, or no drive at all"
              : mode === "gear-wear"
                ? "gears strip: whine becomes grinding under load"
                : mode === "freewheel"
                  ? "freewheel slips: motor spins, wheel doesn't"
                  : mode === "hall"
                    ? "one dead sensor → jerky, rough starts"
                    : mode === "phase-short"
                      ? "a worn motor wire → short, heat, cut-out"
                      : mode === "loose-axle"
                        ? "loose axle nuts: the fixed part rubs magnets"
                        : "magnets turn the shell, gears multiply torque"
          }
        />
      </svg>
      <Controls
        compact={compact}
        onReset={() => {
          setMode(initial.mode);
          setSpeed(initial.speed);
          setAmps(initial.amps);
        }}
      >
        <details className="ds-disclosure drive-fail">
          <summary>
            What's failing: {HUB_MODES.find((m) => m.id === mode)?.label ?? "nothing"}
          </summary>
          <div className="ds-disclosure-body">
            <Picks label="what's failing" items={HUB_MODES} value={mode} onPick={setMode} accent={DANGER} />
          </div>
        </details>
        <Knob label="wheel speed" value={speed} min={0} max={35} unit="mph" onChange={setSpeed} />
        <Knob
          label="phase current"
          value={amps}
          min={0}
          max={120}
          unit="A"
          accent={heat > 0.6 ? DANGER : WARN}
          onChange={setAmps}
        />
        <Readout
          items={[
            { label: "motor heat", value: heat > 0.66 ? "cooking" : heat > 0.3 ? "warm" : "cool", tone: heat > 0.66 ? "bad" : heat > 0.3 ? "warn" : "ok" },
            { label: "shell speed", value: spin ? `${(60 / canDur).toFixed(0)} rpm` : "stopped", tone: spin ? "ok" : "bad" },
          ]}
        />
      </Controls>
    </>
  );
}

const RING_MODES = [
  { id: "none", label: "nothing" },
  { id: "missing-magnet", label: "missing magnet" },
  { id: "gap", label: "sensor too far" },
  { id: "wire", label: "cut wire" },
] as const;

const RING_FAULT: Record<string, string> = {
  "missing-magnet": "missing-magnet",
  gap: "gap",
  wire: "wire",
};

/**
 * Cadence (PAS) ring and its sensor, drawn the way the part is built: a plastic
 * ring of twelve magnets bolted to the crank spider, turning in the crank's plane,
 * with a sensor clamped to the frame a few millimeters off its face.
 *
 * Crank speed and air gap are live, and the trace at the bottom is the signal the
 * controller actually receives - one edge pair per magnet that passes, so a wide
 * gap shrinks every pulse and a lost magnet removes exactly one per revolution.
 *
 * The ring turning is the only loop here, because that is the input the reader is
 * setting; the pulse it produces is sent down the lead once and parked at the
 * controller, and the missing slot gets a caret. A bead circling forever would have
 * been the one thing in this drawing that a working sensor does not do.
 */
const MAGNETS = 12;
const MISSING = 5;
const CX = 72;
const CY = 84;
/** Magnet centres, and the ring's outer face - the surface the gap is measured to. */
const MAG_R = 32;
const FACE_R = 38;
const CHAIN_R = 44;
const PUCK_W = 26;
const PUCK_H = 26;
const SLOT = 16;
const TRACE_X = 44;
const TRACE_Y = 172;

export function SensorRing({ fault, label, compact }: SceneProps) {
  const initial = {
    mode: RING_FAULT[fault ?? ""] ?? "none",
    rpm: 70,
    gap: fault === "gap" ? 6 : 1.5,
  };
  const [mode, setMode] = useState(initial.mode);
  const [rpm, setRpm] = useState(initial.rpm);
  const [gap, setGap] = useState(initial.gap);

  const spin = rpm >= 1;
  const spinDur = clamp(40 / rpm, 0.35, 20);
  const wide = gap > 3;
  const dead = mode === "wire";
  /** Falls to nothing at the top of the knob's range, which is what a real sensor does. */
  const strength = dead ? 0 : clamp(1 - (gap - 1) / 6, 0, 1);
  const amp = 12 * strength;

  // Only half the chainring is drawn, on the far side, so it can't be mistaken
  // for the sensor sitting in the same plane.
  const teeth = Array.from({ length: 36 }, (_, i) => {
    const a = ((104 + (i / 35) * 152) * Math.PI) / 180;
    return `${(CX + Math.cos(a) * CHAIN_R).toFixed(1)},${(CY + Math.sin(a) * CHAIN_R).toFixed(1)}`;
  }).join(" ");

  const gapPx = clamp(6 + (gap - 0.5) * 2.4, 6, 26);
  const faceX = CX + FACE_R;
  const puckL = faceX + gapPx;
  const puckR = puckL + PUCK_W;
  const wire = `M${puckR.toFixed(1)} ${CY} H176 V30 H192`;
  /*
   * The same lead, measured from the controller's terminal instead of from the page, so
   * the pulse bead's *resting* position - no clock, paused clock, animation over - is
   * where the pulse ends up: at the controller. animateMotion adds a translation, so a
   * path that ends at 0,0 leaves the bead on its own coordinates.
   */
  const wireRel = `M${(puckR - 192).toFixed(1)} ${CY - 30} H-16 V0 H0`;

  const pulses = Array.from({ length: MAGNETS }, (_, i) => i).reduce((d, i) => {
    if (dead || amp < 1 || (mode === "missing-magnet" && i === MISSING)) return `${d} h${SLOT}`;
    return `${d} h4 v${(-amp).toFixed(1)} h8 v${amp.toFixed(1)} h4`;
  }, `M${TRACE_X} ${TRACE_Y}`);

  const signal = dead ? DANGER : wide || mode === "missing-magnet" ? WARN : VOLT;
  const counted =
    dead || amp < 1 ? "none" : mode === "missing-magnet" ? `${MAGNETS - 1} of ${MAGNETS}` : wide ? "dropping out" : `${MAGNETS} per turn`;

  return (
    <>
      <svg viewBox="0 0 320 200" role="img" aria-label={label} data-scene="1" focusable="false">
        {/* everything bolted to the spindle turns together, about the bottom bracket */}
        <g
          className={spin ? "vw-spin" : undefined}
          style={
            spin
              ? {
                  transformBox: "view-box",
                  transformOrigin: `${CX}px ${CY}px`,
                  animationDuration: `${spinDur.toFixed(2)}s`,
                }
              : undefined
          }
        >
          <polyline
            points={teeth}
            fill="none"
            stroke={STEEL}
            strokeWidth="4"
            strokeDasharray="3 4"
            opacity="0.6"
          />
          {/* the ring itself: a plastic annulus with the magnets moulded into it */}
          <circle cx={CX} cy={CY} r={MAG_R} fill="none" stroke="var(--raise)" strokeWidth="12" />
          {[0, 90, 180, 270].map((deg) => (
            <line
              key={deg}
              x1={CX}
              y1={CY}
              x2={CX}
              y2={CY - MAG_R + 2}
              transform={`rotate(${deg} ${CX} ${CY})`}
              stroke={STRUCT}
              strokeWidth="4"
              opacity="0.55"
            />
          ))}
          {Array.from({ length: MAGNETS }).map((_, i) => {
            const gone = mode === "missing-magnet" && i === MISSING;
            return (
              <g key={i} transform={`rotate(${(i * 360) / MAGNETS} ${CX} ${CY})`}>
                <rect
                  x={CX - 3}
                  y={CY - MAG_R - 4}
                  width="6"
                  height="8"
                  rx="1.5"
                  fill={gone ? "var(--well)" : i % 2 ? "var(--muted)" : STEEL}
                  stroke={gone ? FRAME : "none"}
                  strokeDasharray={gone ? "2 2" : undefined}
                />
              </g>
            );
          })}
          <circle cx={CX} cy={CY} r="9.5" fill="var(--raise)" stroke={STRUCT} />
          <circle cx={CX} cy={CY} r="2.4" fill={STRUCT} />
        </g>
        <path d="M57 126 H14" stroke={FRAME} strokeWidth="3.4" strokeDasharray="2 2" />
        <text x="14" y="20" fill="var(--muted-2)" fontSize="8.5" fontFamily="var(--font-mono)">
                    {`crank · ${rpm} rpm`}
        </text>
        <text x={CX} y="141" textAnchor="middle" fill="var(--muted-2)" fontSize="8.5" fontFamily="var(--font-mono)">
          magnet ring ({MAGNETS})
        </text>

        {/* sensor: clamped to the frame, never turning, one face toward the magnets */}
        <rect x={puckL.toFixed(1)} y={CY - PUCK_H / 2} width={PUCK_W} height={PUCK_H} rx="4" fill="var(--well)" stroke={wide ? WARN : STRUCT} strokeWidth={wide ? 1.6 : 1} />
        <rect x={puckL.toFixed(1)} y={CY - 3} width="3" height="6" fill={signal} opacity={dead || amp < 1 ? 0.12 : 0.35 + strength * 0.65} />
        <circle cx={(puckL + PUCK_W - 7).toFixed(1)} cy={CY} r="2.4" fill="none" stroke={STRUCT} />
        <text x={(puckL + PUCK_W / 2).toFixed(1)} y={CY + PUCK_H / 2 + 11} textAnchor="middle" fill="var(--text-2)" fontSize="8.5" fontFamily="var(--font-mono)">
          sensor
        </text>

        {/* the air gap, measured off the ring face it actually matters against */}
        <path
          d={`M${faceX} 46 V58 M${puckL.toFixed(1)} 46 V58 M${faceX} 52 H${puckL.toFixed(1)}`}
          stroke={wide ? WARN : FRAME}
          strokeWidth="1"
        />
        <text
          x={((faceX + puckL) / 2).toFixed(1)}
          y="42"
          textAnchor="middle"
          fill={wide ? WARN : "var(--muted-3)"}
          fontSize="8"
          fontFamily="var(--font-mono)"
        >
                    {`${gap.toFixed(1)} mm gap`}
        </text>

        {/* lead to the controller */}
        <path d={wire} stroke={signal} strokeWidth="2" fill="none" />
        {dead && (
          <g>
            <path d="M166 76 l6 8 l-6 8" stroke={DANGER} strokeWidth="1.6" fill="none" />
            <text x="150" y="60" textAnchor="end" fill={DANGER} fontSize="8" fontFamily="var(--font-mono)">
              broken here
            </text>
          </g>
        )}
        {/*
         * One edge, sent once. The bead used to run the lead on a 1.1s loop forever,
         * which is the thing that makes a schematic look busy without saying anything -
         * a sensor sends one pulse per magnet, so this sends one and parks it at the
         * controller, where the controller reads it.
         */}
        {!dead && amp >= 1 && (
          <g transform="translate(192 30)">
            <circle r="2.8" fill={signal} opacity={0.3 + strength * 0.7}>
              <animateMotion
                dur="1.1s"
                begin="indefinite"
                calcMode="spline"
                keyTimes="0;1"
                keySplines="0.4 0 0.5 1"
                fill="freeze"
                path={wireRel}
              />
            </circle>
          </g>
        )}
        <rect x="192" y="16" width="104" height="30" rx="4" fill="var(--well)" stroke={FRAME} />
        <text x="244" y="29" textAnchor="middle" fill="var(--text-2)" fontSize="8.5" fontFamily="var(--font-mono)">
          controller
        </text>
        <text x="244" y="40" textAnchor="middle" fill={signal} fontSize="7.8" fontFamily="var(--font-mono)">
                    {`sees ${counted}`}
        </text>

        {/* the pulse train, one slot per magnet */}
        <path d={`M${TRACE_X - 8} ${TRACE_Y} H${TRACE_X + MAGNETS * SLOT + 8}`} stroke={FRAME} strokeWidth="1" opacity="0.7" />
        <path d={pulses} stroke={signal} strokeWidth="1.6" fill="none" opacity="0.9" />
        {mode === "missing-magnet" && (
          <g transform={`translate(${TRACE_X + (MISSING + 0.5) * SLOT} ${TRACE_Y - amp - 7})`}>
            <path d="M0 0 l-4 -7 h8 z" fill={WARN} />
            <text x="7" y="-3" fill={WARN} fontSize="8" fontFamily="var(--font-mono)">
              no edge here
            </text>
          </g>
        )}
        <text x={TRACE_X} y="155" fill="var(--muted-3)" fontSize="7.8" fontFamily="var(--font-mono)">
          signal out
        </text>
        <Caption
          text={
            mode === "missing-magnet"
              ? "one magnet gone: assist cuts once per turn"
              : dead
                ? "cut wire: the controller never sees pedaling"
                : wide
                  ? "too far away: the pulses shrink, then stop"
                  : "the ring turns, the sensor counts magnets"
          }
        />
      </svg>
      <Controls
        compact={compact}
        onReset={() => {
          setMode(initial.mode);
          setRpm(initial.rpm);
          setGap(initial.gap);
        }}
      >
        <Picks label="what's wrong" items={RING_MODES} value={mode} onPick={setMode} accent={DANGER} />
        <Knob label="crank speed" value={rpm} min={0} max={120} unit="rpm" onChange={setRpm} />
        <Knob
          label="air gap"
          value={gap}
          min={0.5}
          max={8}
          step={0.5}
          digits={1}
          unit="mm"
          accent={wide ? WARN : VOLT}
          onChange={setGap}
        />
        <Readout
          items={[
            {
              label: "signal strength",
              value: dead ? "none" : `${Math.round(strength * 100)}%`,
              tone: strength < 0.35 ? "bad" : strength < 0.7 ? "warn" : "ok",
            },
            {
              label: "pulses per crank turn",
              value: counted,
              tone: dead || amp < 1 ? "bad" : mode === "missing-magnet" || wide ? "warn" : "ok",
            },
          ]}
        />
      </Controls>
    </>
  );
}

const TRACES: Record<string, string> = {
  clean: "M24 128 L296 128 L296 58",
  dropout: "M24 128 L120 128 L120 74 L150 74 L152 126 L176 126 L178 74 L214 74 L216 126 L250 126 L252 66 L296 66",
  noise: "M24 128 L96 128 L104 96 L112 132 L124 84 L136 130 L148 90 L162 128 L176 82 L188 132 L204 88 L216 128 L232 86 L248 130 L262 92 L296 70",
  stuck: "M24 128 L92 128 L92 92 L296 92",
  brownout: "M24 66 L92 66 L104 132 L118 60 L150 60 L162 134 L176 62 L226 62 L238 132 L252 64 L296 64",
};

const TRACE_MODES = [
  { id: "clean", label: "clean" },
  { id: "dropout", label: "cuts out" },
  { id: "noise", label: "noisy" },
  { id: "stuck", label: "stuck" },
  { id: "brownout", label: "power dip" },
] as const;

/**
 * Signal waveform for throttle and display lines. Pick the failure, then drag
 * the supply rail down and watch the same fault get worse - a brownout is a
 * supply problem no matter which trace you started with.
 *
 * This is a scope, and a scope sweeps once. `vw-draw` looped the trace so it redrew
 * itself every few seconds and faded to nothing in between, which meant the shape you
 * were meant to be reading was absent for part of every cycle. Now it traces in when the
 * mode changes - that is the moment worth animating - and stays on the screen. The replay
 * speed knob still has a job: it sets how long the one sweep takes.
 */
export function SignalTrace({ fault, label, compact }: SceneProps) {
  const initial = {
    mode: fault && fault in TRACES ? fault : "clean",
    supply: 5,
    sweep: 1,
  };
  const [mode, setMode] = useState(initial.mode);
  const [supply, setSupply] = useState(initial.supply);
  const [sweep, setSweep] = useState(initial.sweep);
  const { host, replay } = useReplay();

  const color = mode === "clean" ? VOLT : mode === "stuck" ? WARN : DANGER;
  const scale = supply / 5;
  /** where the trace touches the floor, per waveform - a reading, not a decoration */
  const mark = mode === "dropout" ? 152 : mode === "brownout" ? 104 : mode === "noise" ? 112 : null;

  useEffect(() => {
    replay();
  }, [mode, sweep, replay]);

  return (
    <>
      <svg ref={host} viewBox="0 0 320 200" role="img" aria-label={label} data-scene="1" focusable="false">
        <rect x="24" y="34" width="272" height="110" rx="4" fill="var(--well)" stroke={FRAME} />
        {[58, 84, 110].map((y) => (
          <path key={y} d={`M24 ${y} H296`} stroke={FRAME} strokeWidth="1" opacity="0.6" />
        ))}
        <text x="30" y="52" fill="var(--muted-3)" fontSize="8" fontFamily="var(--font-mono)">
          {supply.toFixed(1)}V
        </text>
        <text x="30" y="134" fill="var(--muted-3)" fontSize="8" fontFamily="var(--font-mono)">
          0V
        </text>
        <g transform={`translate(0 128) scale(1 ${scale.toFixed(3)}) translate(0 -128)`}>
          <path
            d={TRACES[mode]}
            fill="none"
            stroke={color}
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray="100"
            strokeDashoffset="0"
          >
            <animate
              attributeName="stroke-dashoffset"
              values="100;0"
              keyTimes="0;1"
              calcMode="linear"
              dur={`${(4.6 / sweep).toFixed(2)}s`}
              begin="indefinite"
              fill="freeze"
            />
          </path>
        </g>
        {mark !== null && (
          <g transform={`translate(${mark} 128)`}>
            <path d="M0 -3 V12" stroke={color} strokeWidth="0.9" strokeDasharray="2 2" />
            <circle r="3" fill="var(--well-deep)" stroke={color} strokeWidth="1.6" />
            <text x="7" y="17" fill={color} fontSize="8" fontFamily="var(--font-mono)">
              reaches 0 V
            </text>
          </g>
        )}
        <text x="26" y="28" fill="var(--muted-2)" fontSize="9" fontFamily="var(--font-mono)">
          signal vs time
        </text>
        <Caption
          text={
            mode === "dropout"
              ? "comes and goes: a wire breaking inside its own insulation"
              : mode === "noise"
                ? "noisy signal: a bad earth, corrosion, or a dying sensor"
                : mode === "stuck"
                  ? "stuck half-way: the controller sees part throttle and won't start"
                  : mode === "brownout"
                    ? "keeps dropping to zero: the power is dipping, not the display"
                    : "clean rise - sensor and wiring are fine"
          }
        />
      </svg>
      <Controls
        compact={compact}
        onReset={() => {
          setMode(initial.mode);
          setSupply(initial.supply);
          setSweep(initial.sweep);
        }}
      >
        <Picks label="what the line does" items={TRACE_MODES} value={mode} onPick={setMode} accent={color} />
        <Knob
          label="supply rail"
          value={supply}
          min={3}
          max={5}
          step={0.1}
          digits={1}
          unit="V"
          accent={supply < 4 ? WARN : VOLT}
          onChange={setSupply}
        />
        <Knob
          label="replay speed"
          value={sweep}
          min={0.5}
          max={2}
          step={0.25}
          digits={2}
          unit="×"
          onChange={setSweep}
        />
        <Readout
          items={[
            {
              label: "signal high",
              value: `${supply.toFixed(1)} V`,
              tone: supply < 4 ? "warn" : "ok",
            },
            {
              label: "controller sees",
              value: mode === "stuck" ? "part throttle" : mode === "clean" ? "valid signal" : "fault",
              tone: mode === "clean" ? "ok" : mode === "stuck" ? "warn" : "bad",
            },
          ]}
        />
      </Controls>
    </>
  );
}
