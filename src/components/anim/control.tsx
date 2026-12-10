import { useState } from "react";
import type { SceneProps } from "./types";
import { Caption, Controls, Fade, Knob, Picks, Readout, clamp } from "./kit";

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
  /** Ramped across the full slider range: a relative glow, never a temperature claim. */
  const heat = clamp((amps - 55) / 245, 0, 1);
  const hotTone = heat > 0.66 ? "bad" : heat > 0.3 ? "warn" : "ok";

  return (
    <>
      <svg viewBox="0 0 320 200" role="img" aria-label={label}>
        <rect x="24" y="34" width="180" height="120" rx="10" fill="var(--well)" stroke={FRAME} strokeWidth="1.5" />
        {Mono(34, 30, "controller", "var(--muted-2)")}
        {Mono(230, 30, "motor", "var(--muted-2)")}

        {/* heatsink block */}
        <rect x="38" y="48" width="152" height="34" rx="5" fill="var(--raise)" stroke={STRUCT} />
        <rect x="38" y="48" width="152" height="34" rx="5" fill={DANGER} opacity={heat * 0.55} />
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
              {/* gate drive: each phase switches in turn */}
              {!highDead && (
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
              {!lowDead && (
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
                <g className="vw-pulse">
                  <path
                    d={`M${x + 5} ${highDead ? 95 : 119} l12 10 M${x + 17} ${highDead ? 95 : 119} l-12 10`}
                    stroke={DANGER}
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    fill="none"
                  />
                </g>
              )}
              <rect x={x + 30} y={92} width={12} height={40} rx={2} fill="none" stroke={FRAME} />
            </g>
          );
        })}
        {Mono(38, 148, "3 high switches", "var(--art-3)")}
        {Mono(38, 158, "3 low switches", "var(--art-3)")}

        {/* battery rail in */}
        <path d="M14 100 H24" stroke={VOLT} strokeWidth="3" />
        {Mono(6, 94, "V+", VOLT)}
        <path d="M14 114 H24" stroke={STRUCT} strokeWidth="3" />

        {/* phase wires out */}
        <circle cx="256" cy="112" r="30" fill="var(--well)" stroke={STRUCT} strokeWidth="1.5" />
        <circle cx="256" cy="112" r="12" fill="var(--panel-2)" stroke={FRAME} />
        {phases.map((p) => {
          const isDead = burnt && p === 1;
          const y = 96 + p * 16;
          return (
            <path
              key={p}
              d={`M204 ${y} H226`}
              stroke={isDead ? DANGER : [VOLT, WARN, BLUE][p]}
              strokeWidth="2.5"
              className={isDead ? undefined : "vw-dash"}
              strokeDasharray={isDead ? "3 3" : undefined}
              opacity={isDead ? 0.8 : 1}
            />
          );
        })}
        {burnt && (
          <text x="256" y="116" textAnchor="middle" fill={DANGER} fontSize="8" fontFamily="var(--font-mono)" className="vw-pulse">
            drags
          </text>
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

  return (
    <>
      <svg viewBox="0 0 320 200" role="img" aria-label={label}>
        {/* Battery pack with cells */}
        <g>
          <rect x="20" y="40" width="100" height="110" rx="8" fill="var(--well)" stroke={FRAME} />
          <text x="70" y="30" textAnchor="middle" fill={VOLT} fontSize="9.5" fontFamily="var(--font-mono)" style={{ textTransform: "uppercase" }}>
            battery
          </text>
          {/* Cell groups */}
          {Array.from({ length: 6 }).map((_, i) => {
            const cellX = 28 + i * 15;
            const cellH = hOf(bars[0].now) * 0.9;
            return (
              <g key={i}>
                <rect x={cellX} y="50" width="12" height="90" rx="2" fill="var(--panel-2)" stroke={FRAME} strokeWidth="0.8" />
                <rect x={cellX + 1} y={140 - cellH} width="10" height={cellH} rx="1.5" fill={VOLT} opacity={0.7}>
                  <animate
                    attributeName="height"
                    values={`0;${cellH.toFixed(1)};${cellH.toFixed(1)};0`}
                    keyTimes="0;0.35;0.8;1"
                    dur="3.4s"
                    repeatCount="indefinite"
                  />
                  <animate
                    attributeName="y"
                    values={`140;${(140 - cellH).toFixed(1)};${(140 - cellH).toFixed(1)};140`}
                    keyTimes="0;0.35;0.8;1"
                    dur="3.4s"
                    repeatCount="indefinite"
                  />
                </rect>
              </g>
            );
          })}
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
              className="vw-pulse"
            >
              {`limited at ${bars[0].cap} A`}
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
          {/* 3 phase wires */}
          {[0, 1, 2].map((p) => {
            const wireY = 75 + p * 20;
            const wireColor = [VOLT, WARN, BLUE][p];
            return (
              <g key={p}>
                <path
                  d={`M140 ${wireY} H195`}
                  stroke={wireColor}
                  strokeWidth="2.5"
                  className="vw-dash"
                />
                {/* Current flow animation */}
                <circle r="2" fill={wireColor}>
                  <animate
                    attributeName="cx"
                    values="140;195"
                    dur="0.8s"
                    begin={`${p * 0.27}s`}
                    repeatCount="indefinite"
                  />
                  <animate
                    attributeName="cy"
                    values={`${wireY};${wireY}`}
                    dur="0.8s"
                    begin={`${p * 0.27}s`}
                    repeatCount="indefinite"
                  />
                  <Fade dur="0.8s" begin={`${p * 0.27}s`} />
                </circle>
              </g>
            );
          })}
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
              className="vw-pulse"
            >
              {`limited at ${bars[1].cap} A`}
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
              ? "the battery is the limit, the motor isn't - weak on hills, motor stays cool"
              : phaseCapped && !batteryCapped
                ? "the motor is the limit - it still climbs, but it's the part heating up"
                : batteryCapped && phaseCapped
                  ? "both limits are under what you asked for - the bike feels flat"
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
 */
export function ConfigParams({ fault, label, compact }: SceneProps) {
  const initial = {
    cutoff: fault === "cutoff-high" ? 41 : 35,
    sag: fault === "cutoff-high" ? 3 : 2,
  };
  const [cutoff, setCutoff] = useState(initial.cutoff);
  const [sag, setSag] = useState(initial.sag);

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

  return (
    <>
      <svg viewBox="0 0 320 200" role="img" aria-label={label}>
        <rect x="34" y="30" width="252" height="122" rx="8" fill="var(--well)" stroke={FRAME} />
        {Mono(38, 26, "battery voltage", "var(--art-3)")}
        {Mono(250, 168, "distance →", "var(--art-3)")}

        {/* the sagging ride line */}
        <path d={curve} fill="none" stroke={VOLT} strokeWidth="2.5" className="vw-dash" />
        {/* load spikes: the hills */}
        {[110, 176, 232].map((x, i) => (
          <path
            key={x}
            d={`M${x} ${(yOf(vStart) + 12 + i * 16).toFixed(1)} l6 ${dip.toFixed(1)} l6 ${(-dip).toFixed(1)}`}
            fill="none"
            stroke={WARN}
            strokeWidth="1.8"
            opacity="0.85"
            className="vw-pulse"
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
            <rect x={crossX} y={cutoffY} width={Math.max(0, 276 - crossX)} height={Math.max(0, 152 - cutoffY)} fill={DANGER} opacity="0.12" />
            <text x="213" y="146" textAnchor="middle" fill={DANGER} fontSize="8.5" fontFamily="var(--font-mono)" className="vw-pulse">
              charge still here
            </text>
            <text x="213" y="157" textAnchor="middle" fill={DANGER} fontSize="7.5" fontFamily="var(--font-mono)">
              controller won't use it
            </text>
          </>
        )}

        <circle r="4" fill="var(--text)">
          <animateMotion dur="4s" repeatCount="indefinite" path={curve} />
        </circle>

        <Caption
          text={crosses ? "a limit, not an empty battery" : "the cutoff sits under the dip - the battery really is empty"}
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
 */
export function BluetoothLink({ fault, label, compact }: SceneProps) {
  const initial = {
    link: LINK_FAULT[fault ?? ""] ?? "none",
    distance: 3,
  };
  const [link, setLink] = useState(initial.link);
  const [distance, setDistance] = useState(initial.distance);

  const broken = link === "phone" ? 1 : link === "adapter" ? 2 : link === "port" ? 3 : 0;
  const strength = clamp(1 - distance / 24, 0.05, 1);
  const outOfRange = distance > 22;
  const dead = broken > 0 || outOfRange;

  const nodes = [
    { x: 40, label: "phone", color: BLUE },
    { x: 150, label: "adapter", color: PINK },
    { x: 258, label: "controller", color: VOLT },
  ];

  return (
    <>
      <svg viewBox="0 0 320 200" role="img" aria-label={label}>
        {/* phone */}
        <rect x="26" y="66" width="34" height="60" rx="6" fill="var(--well)" stroke={BLUE} strokeWidth="1.5" />
        <rect x="31" y="74" width="24" height="40" rx="2" fill={broken === 1 ? "var(--danger-dim)" : "var(--raise)"} stroke={FRAME} />

        {/* adapter dongle */}
        <rect x="136" y="80" width="30" height="30" rx="5" fill="var(--well)" stroke={broken === 3 ? DANGER : PINK} strokeWidth="1.5" />
        <path d="M140 110 v10 M162 110 v10" stroke={STRUCT} strokeWidth="2" />

        {/* controller */}
        <rect x="238" y="66" width="46" height="58" rx="6" fill="var(--well)" stroke={broken === 3 ? DANGER : VOLT} strokeWidth="1.5" />
        {Array.from({ length: 4 }).map((_, i) => (
          <line key={i} x1={246 + i * 9} y1="74" x2={246 + i * 9} y2="86" stroke={FRAME} strokeWidth="2" />
        ))}

        {/* radio waves phone -> adapter, fading with distance */}
        {[0, 1, 2].map((i) => (
          <circle
            key={i}
            cx="118"
            cy="96"
            r={4 + i * 7}
            fill="none"
            stroke={broken === 1 || outOfRange ? DANGER : BLUE}
            strokeWidth="1.2"
            opacity={0.7 * strength}
            className="vw-pulse"
            style={{ animationDelay: `${i * 0.35}s` }}
          />
        ))}
        <path
          d="M60 96 H136"
          stroke={broken === 1 || outOfRange ? DANGER : BLUE}
          strokeWidth="1.5"
          className="vw-dash"
          fill="none"
          opacity={broken === 1 || outOfRange ? 1 : strength}
        />

        {/* wire adapter -> controller */}
        <path
          d="M166 95 H238"
          stroke={broken === 3 ? DANGER : VOLT}
          strokeWidth="2"
          fill="none"
          className={broken === 3 ? undefined : "vw-dash"}
          strokeDasharray={broken === 3 ? "3 3" : undefined}
        />
        {!dead && (
          <circle r="2.6" fill={VOLT}>
            <animate attributeName="cx" values="166;238" dur="0.9s" repeatCount="indefinite" />
            <animate attributeName="cy" values="95;95" dur="0.9s" repeatCount="indefinite" />
            <Fade dur="0.9s" />
          </circle>
        )}

        {broken === 2 && (
          <g className="vw-pulse">
            <circle cx="151" cy="52" r="12" fill="none" stroke={WARN} strokeWidth="1.5" />
            {Mono(140, 55, "busy", WARN)}
            <path d="M151 64 V80" stroke={WARN} strokeWidth="1.5" strokeDasharray="2 2" />
          </g>
        )}

        {broken > 0 && (
          <g className="vw-pulse" transform={`translate(${broken === 3 ? 202 : 98} 96)`}>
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
