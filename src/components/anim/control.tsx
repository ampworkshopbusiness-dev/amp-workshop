import { useEffect, useState } from "react";
import type { SceneProps } from "./types";
import { Caption, Controls, Knob, Picks, Readout, clamp, useReplay } from "./kit";
import { Hatch } from "./lighting";

const FRAME = "var(--line-strong)";
const STRUCT = "var(--art-2)";
const VOLT = "var(--volt)";
const WARN = "var(--warn)";
const DANGER = "var(--danger)";
const BLUE = "var(--info)";
const PINK = "var(--rose)";

function Mono(x: number, y: number, text: string, fill: string, anchor: "start" | "middle" | "end" = "start") {
  return (
    <text x={x} y={y} textAnchor={anchor} fill={fill} fontSize="8" fontFamily="var(--font-mono)">
      {text}
    </text>
  );
}

const SWITCHES = [
  { id: "none", label: "all healthy" },
  { id: "low", label: "low switch dead" },
  { id: "high", label: "high switch dead" },
] as const;

/**
 * Three-phase output stage. Push the phase current until the heatsink glows,
 * then kill one switch: a dead low-side device is why a shorted controller
 * feels like a seized motor even with the bike switched off.
 *
 * The gate lamps are the only thing here that repeats, and they repeat because
 * commutation is literally a repeating event - it is the mechanism, not decoration.
 * They are gated on the current slider so a controller being asked for nothing sits
 * dark, which is also the state the fault being described is found in. The dead leg
 * has no lamp and a flat cross, because a flashing X says "look at me" where a drawn
 * one says "this device is gone".
 */
export function ControllerBoard({ fault, label, compact }: SceneProps) {
  const initial = {
    dead: fault === "mosfet" || fault === "locked" ? "low" : "none",
    amps: 45,
  };
  const [dead, setDead] = useState(initial.dead);
  const [amps, setAmps] = useState(initial.amps);

  const burnt = dead !== "none";
  const phases = [0, 1, 2];
  /** Nothing switches while nothing is asked for - the state a shorted board is found in. */
  const live = amps > 0;
  /** Ramped across the full slider range: a relative glow, never a temperature claim. */
  const heat = clamp((amps - 55) / 245, 0, 1);
  const hotTone = heat > 0.66 ? "bad" : heat > 0.3 ? "warn" : "ok";

  return (
    <>
      <svg viewBox="0 0 320 200" role="img" aria-label={label} data-scene="1" focusable="false">
        <defs>
          <Hatch id="board-scar" color={DANGER} gap={4} width={1} />
        </defs>
        <rect x="24" y="34" width="180" height="120" rx="4" fill="var(--well)" stroke={FRAME} strokeWidth="1.5" />
        {Mono(34, 30, "controller", "var(--muted-2)")}
        {Mono(230, 30, "motor", "var(--muted-2)")}

        {/* heatsink block */}
        <rect x="38" y="48" width="152" height="34" rx="5" fill="var(--raise)" stroke={STRUCT} />
        <rect x="38" y="48" width="152" height="34" rx="5" fill={DANGER} opacity={heat * 0.55} />
        {heat > 0.3 && (
          <rect x="38" y="48" width="152" height="34" rx="5" fill="url(#board-scar)" opacity={(heat - 0.3) / 0.7} />
        )}
        {Array.from({ length: 9 }).map((_, i) => (
          <line key={i} x1={46 + i * 17} y1="50" x2={46 + i * 17} y2="80" stroke={FRAME} strokeWidth="2" />
        ))}
        <text x="114" y="68" textAnchor="middle" fill="var(--muted-2)" fontSize="8" fontFamily="var(--font-mono)">
          heatsink
        </text>

        {/* six switches, three high / three low */}
        {phases.map((p) => {
          const x = 46 + p * 50;
          const highDead = burnt && p === 1 && dead === "high";
          const lowDead = burnt && p === 1 && dead === "low";
          return (
            <g key={p}>
              <rect
                x={x}
                y={92}
                width={22}
                height={16}
                rx={3}
                fill={highDead ? "var(--danger-dim)" : "var(--panel-2)"}
                stroke={highDead ? DANGER : STRUCT}
                strokeWidth={highDead ? 1.8 : 1}
              />
              <rect
                x={x}
                y={116}
                width={22}
                height={16}
                rx={3}
                fill={lowDead ? "var(--danger-dim)" : "var(--panel-2)"}
                stroke={lowDead ? DANGER : STRUCT}
                strokeWidth={lowDead ? 1.8 : 1}
              />
              {/* gate drive: each phase switches in turn, and only while current is asked for */}
              {live && !highDead && (
                <circle cx={x + 11} cy={100} r="2.6" fill={VOLT}>
                  <animate
                    attributeName="opacity"
                    values="0.15;1;0.15"
                    dur="0.6s"
                    begin={`${(p * 0.2).toFixed(1)}s`}
                    repeatCount="indefinite"
                  />
                </circle>
              )}
              {live && !lowDead && (
                <circle cx={x + 11} cy={124} r="2.6" fill={WARN}>
                  <animate
                    attributeName="opacity"
                    values="1;0.15;1"
                    dur="0.6s"
                    begin={`${(p * 0.2).toFixed(1)}s`}
                    repeatCount="indefinite"
                  />
                </circle>
              )}
              {(highDead || lowDead) && (
                <path
                  d={`M${x + 5} ${highDead ? 95 : 119} l12 10 M${x + 17} ${highDead ? 95 : 119} l-12 10`}
                  stroke={DANGER}
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  fill="none"
                />
              )}
              <rect x={x + 30} y={92} width={12} height={40} rx={2} fill="none" stroke={FRAME} />
            </g>
          );
        })}
        {!live && Mono(104, 143, "no current commanded", "var(--muted-3)")}
        {Mono(38, 148, "3 high switches", "var(--art-3)")}
        {Mono(38, 158, "3 low switches", "var(--art-3)")}

        {/* battery rail in */}
        <path d="M14 100 H24" stroke={VOLT} strokeWidth="3" />
        {Mono(6, 94, "V+", VOLT)}
        <path d="M14 114 H24" stroke={STRUCT} strokeWidth="3" />

        {/*
          Phase wires out. These used to march a dash pattern, which is the one trick
          every diagram on the internet shares and which says nothing about three-phase
          output; each wire now carries one parked bead, and the dead phase carries a
          cross instead. The bead marks conductivity, the way a schematic tick does.
        */}
        <circle cx="256" cy="112" r="30" fill="var(--well)" stroke={STRUCT} strokeWidth="1.5" />
        <circle cx="256" cy="112" r="12" fill="var(--panel-2)" stroke={FRAME} />
        {phases.map((p) => {
          const isDead = burnt && p === 1;
          const y = 96 + p * 16;
          return (
            <g key={p}>
              <path
                d={`M204 ${y} H226`}
                stroke={isDead ? DANGER : [VOLT, WARN, BLUE][p]}
                strokeWidth="2.5"
                opacity={isDead ? 0.55 : 1}
              />
              {isDead ? (
                <path d={`M211 ${y - 5} l10 10 M221 ${y - 5} l-10 10`} stroke={DANGER} strokeWidth="1.8" />
              ) : (
                <>
                  <circle cx="215" cy={y} r="3" fill={[VOLT, WARN, BLUE][p]} />
                  <path d={`M219 ${y - 3} l4 3 l-4 3`} fill="none" stroke={[VOLT, WARN, BLUE][p]} strokeWidth="1.5" />
                </>
              )}
            </g>
          );
        })}
        {burnt && (
          <>
            <text x="256" y="116" textAnchor="middle" fill={DANGER} fontSize="8" fontFamily="var(--font-mono)">
              drags
            </text>
            <path d="M240 122 h32" stroke={DANGER} strokeWidth="1" />
          </>
        )}

        <Caption
          text={burnt ? "one phase can't switch - the motor fights itself" : "six switches, three phases, one heatsink to share"}
        />
      </svg>
      <Controls
        compact={compact}
        onReset={() => {
          setDead(initial.dead);
          setAmps(initial.amps);
        }}
      >
        <Picks label="which switch" items={SWITCHES} value={dead} onPick={setDead} accent={DANGER} />
        <Knob
          label="phase current"
          value={amps}
          min={0}
          max={150}
          step={5}
          unit="A"
          accent={heat > 0.6 ? DANGER : WARN}
          onChange={setAmps}
        />
        <Readout
          items={[
            { label: "heatsink", value: heat > 0.66 ? "hot" : heat > 0.3 ? "warm" : "cool", tone: hotTone },
            { label: "phases switching", value: burnt ? "2 of 3" : "3 of 3", tone: burnt ? "bad" : "ok" },
          ]}
        />
      </Controls>
    </>
  );
}

/**
 * Battery current vs phase current on one screen. Set both ceilings and the
 * demand: only one of them can be the thing limiting your hill, and the bars
 * show which.
 */
export function CurrentLimits({ fault, label, compact }: SceneProps) {
  const initial = {
    battery: fault === "battery-capped" || fault === "both" ? 20 : 50,
    phase: fault === "phase-capped" || fault === "both" ? 25 : 60,
    demand: 45,
  };
  const [batteryLimit, setBatteryLimit] = useState(initial.battery);
  const [phaseLimit, setPhaseLimit] = useState(initial.phase);
  const [demand, setDemand] = useState(initial.demand);

  /** One bar scale for both ceilings, sized to whichever setup is on screen. */
  const aMax = Math.max(120, batteryLimit, phaseLimit, demand);
  const hOf = (a: number) => clamp((a / aMax) * 100, 0, 100);
  const bars = [
    {
      x: 40,
      label: "battery",
      cap: batteryLimit,
      now: Math.min(demand, batteryLimit),
      color: VOLT,
      note: "battery · heat · range",
    },
    {
      x: 180,
      label: "phase",
      cap: phaseLimit,
      now: Math.min(demand, phaseLimit),
      color: PINK,
      note: "motor windings · push · heat",
    },
  ];
  const batteryCapped = demand > batteryLimit;
  const phaseCapped = demand > phaseLimit;
  /** Height of the demand line, so the shortfall between ask and ceiling has a size. */
  const askH = hOf(demand) * 0.9;

  return (
    <>
      <svg viewBox="0 0 320 200" role="img" aria-label={label} data-scene="1" focusable="false">
        <defs>
          <Hatch id="limits-shortfall" color={DANGER} gap={5} width={1.2} />
        </defs>
        {/* Battery pack with cells */}
        <g>
          <rect x="20" y="40" width="100" height="110" rx="4" fill="var(--well)" stroke={FRAME} />
          <text x="70" y="30" textAnchor="middle" fill={VOLT} fontSize="9.5" fontFamily="var(--font-mono)" style={{ textTransform: "uppercase" }}>
            battery
          </text>
          {/*
            Cells hold still. They used to fill and drain on a 3.4s loop, which read as a
            battery breathing and hid the only comparison worth seeing: the hatched band is
            what the knobs asked for and the ceiling refuses to give.
          */}
          {Array.from({ length: 6 }).map((_, i) => {
            const cellX = 28 + i * 15;
            const cellH = hOf(bars[0].now) * 0.9;
            const gapH = Math.max(0, askH - cellH);
            return (
              <g key={i}>
                <rect x={cellX} y="50" width="12" height="90" rx="2" fill="var(--panel-2)" stroke={FRAME} strokeWidth="0.8" />
                {gapH > 0.5 && (
                  <rect x={cellX + 1} y={140 - askH} width="10" height={gapH} rx="1.5" fill="url(#limits-shortfall)" />
                )}
                <rect x={cellX + 1} y={140 - cellH} width="10" height={cellH} rx="1.5" fill={VOLT} opacity={0.7} />
              </g>
            );
          })}
          {batteryCapped && (
            <path d={`M24 ${140 - askH} H116`} stroke={WARN} strokeWidth="1.5" strokeDasharray="5 3" />
          )}
          {/* Battery cap line */}
          <line
            x1="24"
            y1={140 - hOf(bars[0].cap)}
            x2="116"
            y2={140 - hOf(bars[0].cap)}
            stroke={batteryCapped ? DANGER : STRUCT}
            strokeWidth={batteryCapped ? 2.5 : 1.5}
            strokeDasharray={batteryCapped ? undefined : "4 4"}
          />
          {batteryCapped && (
            <text
              x="70"
              y={140 - hOf(bars[0].cap) - 6}
              textAnchor="middle"
              fill={DANGER}
              fontSize="8.5"
              fontFamily="var(--font-mono)"
            >
              {`ceiling ${bars[0].cap} A`}
            </text>
          )}
          <text x="70" y="166" textAnchor="middle" fill="var(--art-3)" fontSize="7.5" fontFamily="var(--font-mono)">
            {bars[0].note}
          </text>
        </g>

        {/* Phase output with 3 wires and motor wheel */}
        <g>
          <text x="230" y="30" textAnchor="middle" fill={PINK} fontSize="9.5" fontFamily="var(--font-mono)" style={{ textTransform: "uppercase" }}>
            phase
          </text>
          {/* Motor wheel */}
          <circle cx="230" cy="95" r="35" fill="var(--well)" stroke={STRUCT} strokeWidth="2" />
          <circle cx="230" cy="95" r="15" fill="var(--panel-2)" stroke={FRAME} strokeWidth="1.5" />
          {/* 3 phase wires, each with one parked bead: conduction, not a marching dash */}
          {[0, 1, 2].map((p) => {
            const wireY = 75 + p * 20;
            const wireColor = [VOLT, WARN, BLUE][p];
            return (
              <g key={p}>
                <path d={`M140 ${wireY} H195`} stroke={wireColor} strokeWidth="2.5" />
                <circle cx="160" cy={wireY} r="3" fill={wireColor} />
                <path d={`M186 ${wireY - 3} l4 3 l-4 3`} fill="none" stroke={wireColor} strokeWidth="1.5" />
              </g>
            );
          })}
          {phaseCapped && (
            <>
              <rect
                x="195"
                y={140 - askH * 0.7}
                width="70"
                height={Math.max(0, askH * 0.7 - hOf(bars[1].cap) * 0.7)}
                fill="url(#limits-shortfall)"
              />
              <path d={`M195 ${140 - askH * 0.7} H265`} stroke={WARN} strokeWidth="1.5" strokeDasharray="5 3" />
            </>
          )}
          {/* Phase cap indicator */}
          <line
            x1="195"
            y1={140 - hOf(bars[1].cap) * 0.7}
            x2="265"
            y2={140 - hOf(bars[1].cap) * 0.7}
            stroke={phaseCapped ? DANGER : STRUCT}
            strokeWidth={phaseCapped ? 2.5 : 1.5}
            strokeDasharray={phaseCapped ? undefined : "4 4"}
          />
          {phaseCapped && (
            <text
              x="230"
              y={140 - hOf(bars[1].cap) * 0.7 - 6}
              textAnchor="middle"
              fill={DANGER}
              fontSize="8.5"
              fontFamily="var(--font-mono)"
            >
              {`ceiling ${bars[1].cap} A`}
            </text>
          )}
          {/* Motor heat glow based on phase current */}
          <circle cx="230" cy="95" r="35" fill={PINK} opacity={clamp((bars[1].now / 100) * 0.3, 0, 0.3)} />
          <text x="230" y="166" textAnchor="middle" fill="var(--art-3)" fontSize="7.5" fontFamily="var(--font-mono)">
            {bars[1].note}
          </text>
        </g>

        <path d="M125 95 H155" stroke={FRAME} strokeWidth="1.5" strokeDasharray="3 4" />
        <text x="140" y="88" textAnchor="middle" fill="var(--art-3)" fontSize="8" fontFamily="var(--font-mono)">
          ≠
        </text>

        <Caption
          text={
            batteryCapped && !phaseCapped
              ? "hatched band = asked for, not given. The battery is the limit, the motor isn't"
              : phaseCapped && !batteryCapped
                ? "hatched band = asked for, not given. The motor is the limit and it heats up"
                : batteryCapped && phaseCapped
                  ? "both ceilings are under the ask - the bike feels flat, twice over"
                  : "two different limits - only one of them affects your range"
          }
        />
      </svg>
      <Controls
        compact={compact}
        onReset={() => {
          setBatteryLimit(initial.battery);
          setPhaseLimit(initial.phase);
          setDemand(initial.demand);
        }}
      >
        <Knob
          label="battery limit"
          value={batteryLimit}
          min={5}
          max={200}
          unit="A"
          accent={batteryCapped ? DANGER : VOLT}
          onChange={setBatteryLimit}
        />
        <Knob
          label="phase limit"
          value={phaseLimit}
          min={10}
          max={300}
          step={5}
          unit="A"
          accent={phaseCapped ? DANGER : PINK}
          onChange={setPhaseLimit}
        />
        <Knob label="what you ask for" value={demand} min={5} max={300} step={5} unit="A" accent={WARN} onChange={setDemand} />
        <Readout
          items={[
            { label: "battery gives", value: `${Math.min(demand, batteryLimit)} A`, tone: batteryCapped ? "warn" : "ok" },
            { label: "motor gets", value: `${Math.min(demand, phaseLimit)} A`, tone: phaseCapped ? "warn" : "ok" },
          ]}
        />
      </Controls>
    </>
  );
}

/**
 * Undervoltage cutoff drawn against a pack discharge curve. Raise the cutoff
 * and watch how much of the ride the controller throws away.
 *
 * The ride dot replays whenever the setting changes, which is the only way to show
 * "throwing away" as something that happens over time rather than as a shaded box.
 * The restart-per-drag behaviour is deliberate: `keyPoints` is read when the animation
 * begins, so a dot that never restarts would be caught parked at an obsolete cutoff.
 */
export function ConfigParams({ fault, label, compact }: SceneProps) {
  const initial = {
    cutoff: fault === "cutoff-high" ? 41 : 35,
    sag: fault === "cutoff-high" ? 3 : 2,
  };
  const [cutoff, setCutoff] = useState(initial.cutoff);
  const [sag, setSag] = useState(initial.sag);
  const { host, replay } = useReplay();

  const yOf = (v: number) => 152 - (v - 30) * 5;
  const vStart = 50;
  const vEnd = 50 - 9 - sag * 0.5;
  const p0 = [44, yOf(vStart)] as const;
  const p1 = [110, yOf(vStart - 1 - sag * 0.3)] as const;
  const p2 = [170, yOf((vStart + vEnd) / 2)] as const;
  const p3 = [276, yOf(vEnd)] as const;
  const curve = `M${p0[0]} ${p0[1].toFixed(1)} C${p1[0]} ${p1[1].toFixed(1)} ${p2[0]} ${p2[1].toFixed(1)} ${p3[0]} ${p3[1].toFixed(1)}`;

  const bez = (t: number, a: number, b: number, c: number, d: number) => {
    const u = 1 - t;
    return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
  };
  const cutoffY = yOf(cutoff);
  let crossT = -1;
  for (let i = 0; i <= 50; i++) {
    const t = i / 50;
    if (bez(t, p0[1], p1[1], p2[1], p3[1]) > cutoffY) {
      crossT = t;
      break;
    }
  }
  const crosses = crossT >= 0;
  const crossX = bez(Math.max(crossT, 0), p0[0], p1[0], p2[0], p3[0]);
  const dip = sag * 5;

  /* Where the ride ends: at the cutoff if the setting throws charge away, at the pack if not. */
  const travel = crosses ? Math.min(1, crossT) : 1;
  const endX = bez(travel, p0[0], p1[0], p2[0], p3[0]);
  const endY = bez(travel, p0[1], p1[1], p2[1], p3[1]);

  /* A new cutoff is a different ride, so run it again rather than leave the old one frozen. */
  useEffect(() => {
    replay();
  }, [cutoff, sag, replay]);

  return (
    <>
      <svg ref={host} viewBox="0 0 320 200" role="img" aria-label={label} data-scene="1" focusable="false">
        <defs>
          <Hatch id="cutoff-dead" color={DANGER} gap={5} width={1} />
        </defs>
        <rect x="34" y="30" width="252" height="122" rx="4" fill="var(--well)" stroke={FRAME} />
        {Mono(38, 26, "battery voltage", "var(--art-3)")}
        {Mono(250, 160, "distance →", "var(--art-3)")}

        {/*
          The discharge curve is drawn, not animated. It is a chart of a measurement, and a
          chart that draws itself - or marches a dash forever - says "graphic" where the reader
          needs "data". All the motion belongs to the ride, below.
        */}
        <path d={curve} fill="none" stroke={VOLT} strokeWidth="2.5" />
        {/* load spikes: the hills, and the dip each one costs */}
        {[110, 176, 232].map((x, i) => (
          <path
            key={x}
            d={`M${x} ${(yOf(vStart) + 12 + i * 16).toFixed(1)} l6 ${dip.toFixed(1)} l6 ${(-dip).toFixed(1)}`}
            fill="none"
            stroke={WARN}
            strokeWidth="1.8"
            opacity="0.85"
          />
        ))}

        {/* cutoff line */}
        <line x1="38" y1={cutoffY} x2="282" y2={cutoffY} stroke={DANGER} strokeWidth="2" />
        <text x="286" y={cutoffY + 3} fill={DANGER} fontSize="8" fontFamily="var(--font-mono)">
          {cutoff.toFixed(1)}V
        </text>

        {crosses && (
          <>
            <path d={`M${crossX.toFixed(1)} ${cutoffY} V152`} stroke={DANGER} strokeWidth="1" strokeDasharray="2 3" />
            <rect
              x={crossX}
              y={cutoffY}
              width={Math.max(0, 276 - crossX)}
              height={Math.max(0, 152 - cutoffY)}
              fill="url(#cutoff-dead)"
            />
            <text x="213" y="146" textAnchor="middle" fill={DANGER} fontSize="8.5" fontFamily="var(--font-mono)">
              charge still here
            </text>
            <text x="213" y="157" textAnchor="middle" fill={DANGER} fontSize="7.5" fontFamily="var(--font-mono)">
              controller won't use it
            </text>
          </>
        )}

        {/*
          One ride, start to stop. The dot used to orbit this curve forever, which made the
          cutoff look like a suggestion rather than a hard edge. It now travels to wherever the
          setting actually quits - the crossing, or the end of the pack - freezes there, and its
          resting coordinates in the markup are that same stop, so a stilled drawing still shows
          the answer.
        */}
        <circle cx={endX.toFixed(1)} cy={endY.toFixed(1)} r="4" fill="var(--text)" stroke="var(--bg)" strokeWidth="1">
          <animateMotion
            dur={`${(1.4 + 2.4 * travel).toFixed(2)}s`}
            path={curve}
            calcMode="linear"
            keyPoints={`0;${travel.toFixed(3)}`}
            keyTimes="0;1"
            begin="indefinite"
            fill="freeze"
          />
        </circle>

        <Caption
          text={
            crosses
              ? "the dot stops short of the hatched zone - a limit, not an empty battery"
              : "the dot reaches the end - the cutoff is under the dip, the battery is empty"
          }
        />
      </svg>
      <Controls
        compact={compact}
        onReset={() => {
          setCutoff(initial.cutoff);
          setSag(initial.sag);
        }}
      >
        <Knob
          label="cutoff voltage"
          value={cutoff}
          min={30}
          max={46}
          step={0.5}
          digits={1}
          unit="V"
          accent={DANGER}
          onChange={setCutoff}
        />
        <Knob label="voltage dip on the hills" value={sag} min={0} max={10} step={0.5} digits={1} unit="V" accent={WARN} onChange={setSag} />
        <Readout
          items={[
            { label: "battery at the end", value: `${vEnd.toFixed(1)} V`, tone: "ok" },
            {
              label: "ride you get before it cuts",
              value: crosses ? `${Math.round(crossT * 100)}%` : "100%",
              tone: crosses ? "bad" : "ok",
            },
          ]}
        />
      </Controls>
    </>
  );
}

const LINKS = [
  { id: "none", label: "all healthy" },
  { id: "phone", label: "phone side" },
  { id: "adapter", label: "adapter busy" },
  { id: "port", label: "controller port" },
] as const;

const LINK_FAULT: Record<string, string> = {
  "no-advertise": "phone",
  "held-by-other": "adapter",
  "app-mismatch": "adapter",
  "port-dead": "port",
};

/**
 * The phone → adapter → controller chain. Walk away with the distance slider:
 * the radio link degrades before the wire does, which is why "it won't connect"
 * is three different problems wearing the same sentence.
 *
 * The radio is drawn as the glyph a manual uses - a fixed number of arcs whose count
 * is the signal - rather than as three circles breathing on staggered delays, which was
 * wallpaper. Each attempt now travels once and stops where it actually stops failing,
 * so the difference between "too far", "phone side" and "dead port" is three different
 * pictures instead of one animation that never resolves.
 */
export function BluetoothLink({ fault, label, compact }: SceneProps) {
  const initial = {
    link: LINK_FAULT[fault ?? ""] ?? "none",
    distance: 3,
  };
  const [link, setLink] = useState(initial.link);
  const [distance, setDistance] = useState(initial.distance);
  const { host, replay } = useReplay();

  const broken = link === "phone" ? 1 : link === "adapter" ? 2 : link === "port" ? 3 : 0;
  const strength = clamp(1 - distance / 24, 0.05, 1);
  const outOfRange = distance > 22;
  const dead = broken > 0 || outOfRange;
  const arcs = outOfRange ? 0 : Math.max(1, Math.round(strength * 3));

  /* How far an attempt gets across the radio hop: all the way, or not. */
  const reach = broken === 1 ? 0.34 : outOfRange ? 0.6 : 1;
  const radioX = 60 + 76 * reach;

  /* Walking away is a different experiment, so run the attempt again at the new distance. */
  useEffect(() => {
    replay();
  }, [link, distance, replay]);

  const nodes = [
    { x: 40, label: "phone", color: BLUE },
    { x: 150, label: "adapter", color: PINK },
    { x: 258, label: "controller", color: VOLT },
  ];

  return (
    <>
      <svg ref={host} viewBox="0 0 320 200" role="img" aria-label={label} data-scene="1" focusable="false">
        {/* phone */}
        <rect x="26" y="66" width="34" height="60" rx="4" fill="var(--well)" stroke={BLUE} strokeWidth="1.5" />
        <rect x="31" y="74" width="24" height="40" rx="2" fill={broken === 1 ? "var(--danger-dim)" : "var(--raise)"} stroke={FRAME} />

        {/* adapter dongle */}
        <rect x="136" y="80" width="30" height="30" rx="4" fill="var(--well)" stroke={broken === 3 ? DANGER : PINK} strokeWidth="1.5" />
        <path d="M140 110 v10 M162 110 v10" stroke={STRUCT} strokeWidth="2" />

        {/* controller */}
        <rect x="238" y="66" width="46" height="58" rx="4" fill="var(--well)" stroke={broken === 3 ? DANGER : VOLT} strokeWidth="1.5" />
        {Array.from({ length: 4 }).map((_, i) => (
          <line key={i} x1={246 + i * 9} y1="74" x2={246 + i * 9} y2="86" stroke={FRAME} strokeWidth="2" />
        ))}

        {/*
          Signal strength as a count of arcs, not as three circles pulsing out of phase.
          Losing bars is the thing the reader already understands about a radio; a breathing
          glow is not. Nothing is drawn at all once the distance is past range.
        */}
        {Array.from({ length: arcs }, (_, i) => {
          const r = 8 + i * 7;
          const dx = (r * 0.57).toFixed(1);
          const dy = (r * 0.82).toFixed(1);
          return (
            <path
              key={i}
              d={`M${100 + Number(dx)} ${96 - Number(dy)} A${r} ${r} 0 0 1 ${100 + Number(dx)} ${96 + Number(dy)}`}
              fill="none"
              stroke={broken === 1 ? DANGER : BLUE}
              strokeWidth="1.4"
              opacity={(0.45 + 0.55 * strength) * (1 - i * 0.22)}
            />
          );
        })}
        {/* the radio hop itself, drawn only as far as the attempt actually gets */}
        <path
          d={`M60 96 H${radioX.toFixed(1)}`}
          stroke={broken === 1 || outOfRange ? DANGER : BLUE}
          strokeWidth="1.5"
          fill="none"
          opacity={broken === 1 || outOfRange ? 1 : strength}
        />
        {reach < 1 && (
          <text x={radioX.toFixed(1)} y="118" textAnchor="middle" fill={DANGER} fontSize="8" fontFamily="var(--font-mono)">
            {outOfRange ? "no reply" : "nothing answers"}
          </text>
        )}
        <g transform={`translate(${radioX.toFixed(1)} 96)`}>
          <circle r="2.8" fill={reach === 1 ? BLUE : DANGER} />
          {/* the path is written relative to the arrival point so the resting frame is the failure */}
          <animateMotion path={`M${(60 - radioX).toFixed(1)} 0 L0 0`} dur="1.1s" begin="indefinite" fill="freeze" />
        </g>

        {/*
          Wire adapter -> controller. A cable does not visibly march, so the dash animation is
          gone: a broken port gets a permanent gap in the copper, and a working one gets a single
          message that travels once and arrives.
        */}
        <path
          d={broken === 3 ? "M166 95 H192 M212 95 H238" : "M166 95 H238"}
          stroke={broken === 3 ? DANGER : VOLT}
          strokeWidth="2"
          fill="none"
        />
        {!dead && (
          <g transform="translate(238 95)">
            <circle r="2.6" fill={VOLT} />
            <animateMotion path="M-72 0 L0 0" dur="0.9s" begin="indefinite" fill="freeze" />
          </g>
        )}

        {broken === 2 && (
          <g>
            <circle cx="151" cy="52" r="12" fill="none" stroke={WARN} strokeWidth="1.5" />
            {Mono(140, 55, "busy", WARN)}
            <path d="M151 64 V80" stroke={WARN} strokeWidth="1.5" strokeDasharray="2 2" />
          </g>
        )}

        {broken > 0 && (
          <g transform={`translate(${broken === 3 ? 202 : 98} 96)`}>
            <path d="M-6 -8 L6 8 M6 -8 L-6 8" stroke={DANGER} strokeWidth="2.5" strokeLinecap="round" fill="none" />
          </g>
        )}

        {nodes.map((n) => (
          <text key={n.label} x={n.x + 16} y="150" textAnchor="middle" fill="var(--art-3)" fontSize="8" fontFamily="var(--font-mono)">
            {n.label}
          </text>
        ))}

        <Caption
          text={
            outOfRange
              ? "too far - the wireless link drops long before the cable does"
              : broken === 1
                ? "phone side: permissions, or the adapter is paired to something else"
                : broken === 2
                  ? "the adapter is talking to another device - it only talks to one at a time"
                  : broken === 3
                    ? "nothing at the port: wiring, power, or a dead board"
                    : "three devices, two links - and it's usually the phone"
          }
        />
      </svg>
      <Controls
        compact={compact}
        onReset={() => {
          setLink(initial.link);
          setDistance(initial.distance);
        }}
      >
        <Picks label="which part fails" items={LINKS} value={link} onPick={setLink} accent={DANGER} />
        <Knob
          label="distance"
          value={distance}
          min={0}
          max={30}
          unit="m"
          accent={outOfRange ? DANGER : strength < 0.5 ? WARN : BLUE}
          onChange={setDistance}
        />
        <Readout
          items={[
            {
              label: "radio signal",
              value: outOfRange ? "none" : `${Math.round(strength * 100)}%`,
              tone: strength < 0.35 ? "bad" : strength < 0.7 ? "warn" : "ok",
            },
          ]}
        />
      </Controls>
    </>
  );
}
