import { useState } from "react";
import type { SceneProps } from "./types";
import { Caption, Controls, Fade, Knob, Picks, Readout, clamp, ramp, useDemo } from "./kit";

const FRAME = "var(--line-strong)";
const STRUCT = "var(--art-2)";
const VOLT = "var(--volt)";
const WARN = "var(--warn)";
const DANGER = "var(--danger)";

/**
 * 10S pack as parallel cell groups. The load and the state of charge are yours
 * to move: a weak group looks fine at rest and collapses the moment amps flow,
 * which is the whole reason a series string is only as good as its worst group.
 */
export function BatteryPack({ fault, label, compact }: SceneProps) {
  const initial = {
    charge: fault === "deep-discharge" ? 8 : 85,
    load: fault === "deep-discharge" ? 4 : 18,
    weak: fault === "weak-group" ? 4 : fault === "overheat" ? 6 : 0,
  };
  const [charge, setCharge] = useState(initial.charge);
  const [load, setLoad] = useState(initial.load);
  const [weakAt, setWeakAt] = useState(initial.weak);

  const groups = 10;

  /**
   * The charge on screen. Opened, that is the knob; as a preview the pack runs
   * itself down and back up, because an empty pack is a row of 3-unit slivers and
   * reads as a broken drawing rather than an empty one.
   */
  const demo = useDemo();
  const level = demo === null ? charge : Math.round(ramp(demo, [[0, 92], [0.42, 6], [0.58, 6], [1, 92]]));

  const openV = 3.0 + 1.2 * (level / 100);
  const REST_MOHM = 8;
  const WEAK_MOHM = 120;
  const isWeak = (i: number) => weakAt > 0 && i === weakAt - 1;
  const voltsAt = (i: number, amps: number) =>
    Math.max(2.5, openV - (amps * (isWeak(i) ? WEAK_MOHM : REST_MOHM)) / 1000);
  const heightAt = (i: number, amps: number) => 58 * clamp((voltsAt(i, amps) - 3.0) / 1.2, 0.06, 1);

  let packVolts = 0;
  for (let i = 0; i < groups; i++) packVolts += voltsAt(i, load);
  const weakest = voltsAt(weakAt > 0 ? weakAt - 1 : 0, load);
  const weakDead = weakAt > 0 && weakest < 3.0;

  return (
    <>
      <svg viewBox="0 0 320 200" role="img" aria-label={label}>
        <rect x="26" y="46" width="268" height="96" rx="12" fill="var(--well)" stroke={FRAME} />
        {Array.from({ length: groups }).map((_, i) => {
          const x = 38 + i * 25.6;
          const weak = isWeak(i);
          const rest = heightAt(i, load * 0.3);
          const peak = heightAt(i, load);
          const hot = weak && load * WEAK_MOHM > 1000;
          return (
            <g key={i}>
              <rect x={x} y="64" width="18" height="62" rx="4" fill="var(--panel-2)" stroke={FRAME} />
              <rect
                x={x + 2}
                y={126 - rest}
                width="14"
                height={rest}
                rx="3"
                fill={weak ? DANGER : VOLT}
                opacity={weak ? 0.95 : 0.75}
              >
                <animate
                  attributeName="height"
                  values={`${rest.toFixed(1)};${peak.toFixed(1)};${rest.toFixed(1)}`}
                  dur="2.6s"
                  repeatCount="indefinite"
                />
                <animate
                  attributeName="y"
                  values={`${(126 - rest).toFixed(1)};${(126 - peak).toFixed(1)};${(126 - rest).toFixed(1)}`}
                  dur="2.6s"
                  repeatCount="indefinite"
                />
              </rect>
              {weak && (
                <circle
                  cx={x + 9}
                  cy="70"
                  r={hot ? 14 : 11}
                  fill="none"
                  stroke={DANGER}
                  strokeWidth="1"
                  className="vw-pulse"
                />
              )}
            </g>
          );
        })}
        <path d="M30 148 H290" stroke={STRUCT} strokeWidth="2" />

        {/* Voltmeter probing a cell - shows real-time voltage reading */}
        <g transform="translate(160, 30)">
          {/* Voltmeter body */}
          <rect x="-14" y="-18" width="28" height="16" rx="3" fill="var(--well-deep)" stroke={VOLT} strokeWidth="1.5" />
          {/* Display screen */}
          <rect x="-11" y="-15" width="22" height="10" rx="1.5" fill={VOLT} opacity="0.2" />
          {/* Voltage reading */}
          <text x="0" y="-8" textAnchor="middle" fill={VOLT} fontSize="7" fontFamily="var(--font-mono)" fontWeight="bold">
            {packVolts.toFixed(1)}V
            <animate attributeName="opacity" values="1;0.7;1" dur="2s" repeatCount="indefinite" />
          </text>
          {/* Probe wires going down to cells */}
          <path d="M-6 -2 Q-8 10 -5 20" fill="none" stroke={DANGER} strokeWidth="1.2" />
          <path d="M6 -2 Q8 10 5 20" fill="none" stroke={FRAME} strokeWidth="1.2" />
          {/* Probe tips */}
          <circle cx="-5" cy="20" r="1.5" fill={DANGER} />
          <circle cx="5" cy="20" r="1.5" fill={FRAME} />
        </g>

        <text x="30" y="164" fill="var(--muted-2)" fontSize="9" fontFamily="var(--font-mono)">
          B−
        </text>
        <text x="280" y="164" fill="var(--muted-2)" fontSize="9" fontFamily="var(--font-mono)">
          B+
        </text>
        <text x="160" y="164" textAnchor="middle" fill={weakDead ? DANGER : "var(--muted-2)"} fontSize="9" fontFamily="var(--font-mono)">
          {weakAt > 0 ? `${load} A drawn · group #${weakAt} at ${weakest.toFixed(2)} V` : `${load} A drawn · all groups even`}
        </text>
        <Caption
          text={
            weakDead
              ? "the weak group drains first, and the pack follows it down"
                : level < 20
                ? "cells are below the safe level"
                : "cells in a row · the weakest one sets the limit"
          }
        />
      </svg>
      <Controls
        compact={compact}
        onReset={() => {
          setCharge(initial.charge);
          setLoad(initial.load);
          setWeakAt(initial.weak);
        }}
      >
        <Knob label="charge level" value={charge} min={0} max={100} unit="%" onChange={setCharge} />
        <Knob
          label="load"
          value={load}
          min={0}
          max={40}
          unit="A"
          accent={WARN}
          onChange={setLoad}
        />
        <Knob
          label="weak group"
          value={weakAt}
          min={0}
          max={10}
          accent={DANGER}
          format={(v) => (v === 0 ? "none" : `#${v}`)}
          onChange={setWeakAt}
        />
        <Readout
          items={[
            { label: "pack volts", value: `${packVolts.toFixed(1)} V`, tone: weakDead ? "bad" : "ok" },
            {
              label: weakAt > 0 ? `group #${weakAt}` : "weakest group",
              value: `${weakest.toFixed(2)} V`,
              tone: weakDead ? "bad" : "ok",
            },
          ]}
        />
      </Controls>
    </>
  );
}

/**
 * Terminal voltage under a current step. Drag the load and the pack resistance:
 * the sag is just amps times resistance, and whether it crosses the cutoff is
 * what separates "aged pack" from "empty pack".
 */
export function VoltageSag({ fault, label, compact }: SceneProps) {
  const initial = {
    load: fault === "healthy" ? 12 : 28,
    mohm: fault === "healthy" ? 45 : 220,
    cutoff: 41.5,
  };
  const [load, setLoad] = useState(initial.load);
  const [mohm, setMohm] = useState(initial.mohm);
  const [cutoff, setCutoff] = useState(initial.cutoff);

  const rest = 51;
  const yOf = (v: number) => clamp(62 + (rest - v) * 8, 34, 158);
  const sag = (load * mohm) / 1000;
  const yRest = yOf(rest);
  const yLoad = yOf(rest - sag);
  const ySettled = yOf(rest - sag * 0.3);
  const yAfter = yOf(rest - sag * 0.12);
  const cutoffY = yOf(cutoff);
  const tripped = rest - sag < cutoff;
  const tripX = tripped && yLoad > yRest ? 108 + ((cutoffY - yRest) / (yLoad - yRest)) * 16 : 0;

  const path = `M20 ${yRest} L108 ${yRest} L124 ${yLoad.toFixed(1)} L140 ${ySettled.toFixed(1)} L220 ${ySettled.toFixed(1)} L236 ${yLoad.toFixed(1)} L252 ${yAfter.toFixed(1)} L300 ${yAfter.toFixed(1)}`;

  return (
    <>
      <svg viewBox="0 0 320 200" role="img" aria-label={label}>
        <rect x="20" y="34" width="280" height="126" rx="8" fill="var(--well)" stroke={FRAME} />
        {/* load band */}
        <rect x="112" y="34" width="130" height="126" fill={WARN} opacity="0.06" />
        <text x="177" y="48" textAnchor="middle" fill={WARN} fontSize="8.5" fontFamily="var(--font-mono)">
                    {`${load} A of assist`}
        </text>
        {/* cutoff */}
        <path d={`M20 ${cutoffY.toFixed(1)} H300`} stroke={DANGER} strokeWidth="1" strokeDasharray="4 4" opacity="0.7" />
        <text x="26" y={cutoffY - 6} fill={DANGER} fontSize="8.5" fontFamily="var(--font-mono)">
                    {`cutoff ${cutoff.toFixed(1)} V`}
        </text>
        {/* axes */}
        <path d="M20 160 H300" stroke={FRAME} />
        <path d="M20 34 V160" stroke={FRAME} />
        {/* trace */}
        <path
          d={path}
          fill="none"
          stroke={tripped ? DANGER : VOLT}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={100}
          strokeDasharray="100"
          className="vw-draw"
        />
        {tripped && (
          <g className="vw-pulse">
            <circle cx={tripX.toFixed(1)} cy={cutoffY.toFixed(1)} r="5" fill={DANGER} opacity="0.55" />
            <text x={tripX + 8} y={cutoffY + 12} fill={DANGER} fontSize="8.5" fontFamily="var(--font-mono)">
              trips here
            </text>
          </g>
        )}
        <text x="26" y="28" fill="var(--muted-2)" fontSize="9" fontFamily="var(--font-mono)">
          terminal volts
        </text>
        <text x="298" y="176" textAnchor="end" fill="var(--muted-2)" fontSize="9" fontFamily="var(--font-mono)">
          time →
        </text>
        <Caption
          text={
            tripped
              ? "the drop goes under the cutoff with charge still in the pack"
              : "healthy: recovers almost fully"
          }
        />
      </svg>
      <Controls
        compact={compact}
        onReset={() => {
          setLoad(initial.load);
          setMohm(initial.mohm);
          setCutoff(initial.cutoff);
        }}
      >
        <Knob label="load" value={load} min={0} max={60} unit="A" accent={WARN} onChange={setLoad} />
        <Knob label="battery resistance" value={mohm} min={20} max={400} step={5} unit="mΩ" accent={DANGER} onChange={setMohm} />
        <Knob
          label="cutoff"
          value={cutoff}
          min={36}
          max={48}
          step={0.5}
          digits={1}
          unit="V"
          onChange={setCutoff}
        />
        <Readout
          items={[
            { label: "sag under load", value: `${sag.toFixed(2)} V`, tone: sag > 3 ? "bad" : "ok" },
            { label: "lowest terminal", value: `${(rest - sag).toFixed(1)} V`, tone: tripped ? "bad" : "ok" },
          ]}
        />
      </Controls>
    </>
  );
}

/** Current path battery → controller → motor. Pick where the break is, then watch what still flows. */
export function CircuitFlow({ fault, label, compact }: SceneProps) {
  const initialBreak =
    fault === "battery" || fault === "connector"
      ? "pack"
      : fault === "controller"
        ? "ctrl"
        : fault === "motor"
          ? "motor"
          : "none";
  const [brk, setBrk] = useState(initialBreak);
  const [amps, setAmps] = useState(20);

  const boxes = [
    { x: 24, name: "PACK" },
    { x: 118, name: "CTRL" },
    { x: 212, name: "MOTOR" },
  ];
  const segs = [
    { x1: 78, x2: 118, id: "pack" },
    { x1: 172, x2: 212, id: "motor" },
  ];
  const dur = clamp(1.6 - amps * 0.02, 0.3, 1.6);
  const live = brk !== "pack";

  return (
    <>
      <svg viewBox="0 0 320 200" role="img" aria-label={label}>
        <path d="M30 150 H290" stroke={FRAME} strokeWidth="1" />
        {boxes.map((b, i) => (
          <g key={b.name}>
            <rect
              x={b.x}
              y="72"
              width="54"
              height="46"
              rx="8"
              fill="var(--well)"
              stroke={brk === "ctrl" && i === 1 ? DANGER : STRUCT}
              strokeWidth={brk === "ctrl" && i === 1 ? 1.8 : 1}
            />
            <text x={b.x + 27} y="99" textAnchor="middle" fill="var(--text-2)" fontSize="10" fontFamily="var(--font-mono)">
              {b.name}
            </text>
          </g>
        ))}
        {segs.map((s) => {
          const broken = brk === s.id;
          const flows = !broken && live && amps > 0;
          return (
            <g key={s.id}>
              <path
                d={`M${s.x1} 95 H${s.x2}`}
                stroke={broken ? "var(--art-1)" : VOLT}
                strokeWidth={broken ? 2 : 2 + amps / 40}
                strokeDasharray={broken ? "3 4" : undefined}
              />
              {flows && (
                <>
                  <circle r="3" fill={VOLT}>
                    <animate attributeName="cx" values={`${s.x1};${s.x2}`} dur={`${dur.toFixed(2)}s`} repeatCount="indefinite" />
                    <animate attributeName="cy" values="95;95" dur={`${dur.toFixed(2)}s`} repeatCount="indefinite" />
                    <Fade dur={`${dur.toFixed(2)}s`} />
                  </circle>
                  <circle r="3" fill={VOLT} opacity="0.5">
                    <animate
                      attributeName="cx"
                      values={`${s.x1};${s.x2}`}
                      dur={`${dur.toFixed(2)}s`}
                      begin={`${(dur / 2).toFixed(2)}s`}
                      repeatCount="indefinite"
                    />
                    <animate attributeName="cy" values="95;95" dur={`${dur.toFixed(2)}s`} repeatCount="indefinite" />
                    <Fade dur={`${dur.toFixed(2)}s`} begin={`${(dur / 2).toFixed(2)}s`} peak={0.5} />
                  </circle>
                </>
              )}
              {broken && (
                <g transform={`translate(${(s.x1 + s.x2) / 2} 95)`} className="vw-pulse">
                  <path d="M-5 -7 L5 7 M5 -7 L-5 7" stroke={DANGER} strokeWidth="2" strokeLinecap="round" />
                </g>
              )}
            </g>
          );
        })}
        {/* signal rail */}
        <path d="M145 72 V52 H239 V72" stroke={WARN} strokeWidth="1.4" fill="none" strokeDasharray="4 4" className="vw-dash" />
        <text x="192" y="47" textAnchor="middle" fill={WARN} fontSize="8.5" fontFamily="var(--font-mono)">
          throttle / pedal sensor / brake cut-off
        </text>
        <Caption
          text={
            brk === "pack"
              ? "break between battery and controller: nothing after it gets power"
              : brk === "ctrl"
                ? "controller's output stage is dead: signals fine, switching isn't"
                : brk === "motor"
                  ? "break on the motor side: the controller runs, the wheel gets nothing"
                  : "one unbroken path - a single bad joint stops all of it"
          }
        />
      </svg>
      <Controls compact={compact} onReset={() => { setBrk(initialBreak); setAmps(20); }}>
        <Picks
          label="where it breaks"
          items={[
            { id: "none", label: "nowhere" },
            { id: "pack", label: "battery lead" },
            { id: "ctrl", label: "controller" },
            { id: "motor", label: "motor lead" },
          ]}
          value={brk}
          onPick={setBrk}
          accent={DANGER}
        />
        <Knob label="current" value={amps} min={0} max={60} unit="A" onChange={setAmps} />
        <Readout
          items={[
            { label: "reaching the motor", value: `${brk === "none" ? amps : 0} A`, tone: brk === "none" ? "ok" : "bad" },
          ]}
        />
      </Controls>
    </>
  );
}

/** Two mating pins. Current and contact resistance are yours: V = I × R, and heat = I² × R. */
export function ConnectorCorrosion({ fault, label, compact }: SceneProps) {
  const initial = { amps: fault === "clean" ? 15 : 22, mohm: fault === "clean" ? 5 : 60 };
  const [amps, setAmps] = useState(initial.amps);
  const [mohm, setMohm] = useState(initial.mohm);

  const bad = mohm > 15;
  const drop = (amps * mohm) / 1000;
  const heat = (amps * amps * mohm) / 1000;
  const glow = clamp(5 + Math.sqrt(heat) * 1.3, 5, 22);
  const dur = clamp(1.5 - amps * 0.02, 0.35, 1.5);

  return (
    <>
      <svg viewBox="0 0 320 200" role="img" aria-label={label}>
        <rect x="18" y="60" width="120" height="76" rx="10" fill="var(--well)" stroke={FRAME} />
        <rect x="182" y="60" width="120" height="76" rx="10" fill="var(--well)" stroke={FRAME} />
        <text x="78" y="52" textAnchor="middle" fill="var(--muted-2)" fontSize="9" fontFamily="var(--font-mono)">
          pack side
        </text>
        <text x="242" y="52" textAnchor="middle" fill="var(--muted-2)" fontSize="9" fontFamily="var(--font-mono)">
          load side
        </text>
        {[0, 1].map((i) => (
          <g key={i}>
            <rect x="120" y={78 + i * 28} width="24" height="10" rx="3" fill={STRUCT} />
            <rect x="176" y={78 + i * 28} width="24" height="10" rx="3" fill={bad && i === 0 ? DANGER : STRUCT} />
          </g>
        ))}
        {bad && (
          <g>
            <circle cx="168" cy="83" r={glow} fill={DANGER} opacity="0.18" className="vw-pulse" />
            <path d="M160 76 q6 4 2 9 q-5 4 0 9" stroke="var(--volt-lo)" strokeWidth="2" fill="none" opacity="0.85" />
            <path d="M170 74 q5 5 1 9" stroke="var(--volt-lo)" strokeWidth="1.6" fill="none" opacity="0.7" />
          </g>
        )}
        {/* the current itself: crosses cleanly, or stalls at the gap and arcs */}
        {amps > 0 && (
          <circle r="2.6" fill={bad ? WARN : VOLT}>
            <animate attributeName="cx" values={bad ? "120;158" : "120;200"} dur={`${dur.toFixed(2)}s`} repeatCount="indefinite" />
            <animate attributeName="cy" values="83;83" dur={`${dur.toFixed(2)}s`} repeatCount="indefinite" />
            <Fade dur={`${dur.toFixed(2)}s`} />
          </circle>
        )}
        {bad && (
          <path d="M144 83 L152 79 L150 85 L158 81" stroke={WARN} strokeWidth="1.4" fill="none" className="vw-pulse" />
        )}
        {/*
         * Sized for the longest equation the two knobs can produce, not for the default:
         * at 40 A and 300 mO the line is 227 units wide, so a 200-unit box let it hang off
         * both ends. It also sits clear of the caption, which grows upward from y=188 and
         * starts a second line right where this box used to end.
         */}
        <rect x="28" y="140" width="264" height="25" rx="7" fill="var(--well)" stroke={FRAME} />
        <text x="160" y="156" textAnchor="middle" fill={bad ? DANGER : VOLT} fontSize="10.5" fontFamily="var(--font-mono)">
          {bad
            ? `${amps} A × ${mohm} mΩ = ${drop.toFixed(2)} V lost → ${heat.toFixed(0)} W`
            : "clean contact · negligible drop"}
        </text>
        <Caption
          text={
            bad
              ? "arcing raises resistance, resistance raises heat, heat raises resistance"
              : "clean contact, almost nothing lost"
          }
        />
      </svg>
      <Controls
        compact={compact}
        onReset={() => {
          setAmps(initial.amps);
          setMohm(initial.mohm);
        }}
      >
        <Knob label="current" value={amps} min={0} max={40} unit="A" onChange={setAmps} />
        <Knob
          label="contact resistance"
          value={mohm}
          min={5}
          max={300}
          step={5}
          unit="mΩ"
          accent={DANGER}
          onChange={setMohm}
        />
        <Readout
          items={[
            { label: "voltage lost", value: `${drop.toFixed(2)} V`, tone: bad ? "bad" : "ok" },
            { label: "heat at the pins", value: `${heat.toFixed(0)} W`, tone: heat > 20 ? "bad" : heat > 5 ? "warn" : "ok" },
          ]}
        />
      </Controls>
    </>
  );
}

/** Thermal derating: the current limit as a function of cell temperature, with your demand drawn against it. */
export function Thermal({ fault, label, compact }: SceneProps) {
  const initial = { temp: fault === "hot" ? 68 : 28, demand: fault === "hot" ? 42 : 24 };
  const [temp, setTemp] = useState(initial.temp);
  const [demand, setDemand] = useState(initial.demand);

  const limitAt = (t: number) => (t <= 45 ? 50 : Math.max(6, 50 - (t - 45) * 1.7));
  const xT = (t: number) => 26 + (t / 80) * 268;
  const yA = (a: number) => 150 - (a / 60) * 120;

  const curve = Array.from({ length: 17 })
    .map((_, i) => {
      const t = i * 5;
      return `${i === 0 ? "M" : "L"}${xT(t).toFixed(1)} ${yA(limitAt(t)).toFixed(1)}`;
    })
    .join(" ");
  const limit = limitAt(temp);
  const over = demand > limit;
  const derateX = xT(45);

  return (
    <>
      <svg viewBox="0 0 320 200" role="img" aria-label={label}>
        <rect x="26" y="30" width="268" height="120" rx="8" fill="var(--well)" stroke={FRAME} />
        <path d="M26 150 H294" stroke={FRAME} />
        <path d="M26 30 V150" stroke={FRAME} />
        <path d={curve} fill="none" stroke={STRUCT} strokeWidth="2" />
        <path d={`${curve} L294 150 L26 150 Z`} fill={VOLT} opacity="0.09" />
        {/* your demand, breathing the way a hill does */}
        <path d={`M26 ${yA(demand).toFixed(1)} H294`} stroke={over ? DANGER : VOLT} strokeWidth="1.2" strokeDasharray="4 4">
          <animate
            attributeName="d"
            values={`M26 ${yA(demand).toFixed(1)} H294;M26 ${(yA(demand) - 4).toFixed(1)} H294;M26 ${yA(demand).toFixed(1)} H294`}
            dur="2.2s"
            repeatCount="indefinite"
          />
        </path>
        <text x="34" y={yA(demand) - 4} fill={over ? DANGER : VOLT} fontSize="8.5" fontFamily="var(--font-mono)">
                    {`demand ${demand} A`}
        </text>
        {/* operating point */}
        <g transform={`translate(${xT(temp).toFixed(1)} ${yA(Math.min(demand, 60)).toFixed(1)})`}>
          <circle r="5" fill={over ? DANGER : VOLT} className="vw-pulse" />
          <circle r="11" fill="none" stroke={over ? DANGER : VOLT} strokeWidth="1" opacity="0.4" />
        </g>
        <text x="40" y="42" fill="var(--muted-2)" fontSize="8.5" fontFamily="var(--font-mono)">
          max A
        </text>
        <text x="290" y="146" textAnchor="end" fill="var(--muted-2)" fontSize="8.5" fontFamily="var(--font-mono)">
          cell °C
        </text>
        <path d={`M${derateX.toFixed(1)} 30 V150`} stroke={WARN} strokeWidth="1" strokeDasharray="3 4" opacity="0.6" />
        <text x={derateX + 4} y="42" fill={WARN} fontSize="8.5" fontFamily="var(--font-mono)">
          power cut-back starts
        </text>
        <text x="160" y="170" textAnchor="middle" fill={over ? DANGER : "var(--muted-2)"} fontSize="10" fontFamily="var(--font-mono)">
          {over ? "you're asking for more than hot cells allow → it cuts out" : "cool cells give the full rating"}
        </text>
        <Caption text="a good battery still cuts out when heat lowers how much current it allows" />
      </svg>
      <Controls
        compact={compact}
        onReset={() => {
          setTemp(initial.temp);
          setDemand(initial.demand);
        }}
      >
        <Knob label="cell temperature" value={temp} min={0} max={80} unit="°C" accent={WARN} onChange={setTemp} />
        <Knob label="demand" value={demand} min={0} max={60} unit="A" accent={over ? DANGER : VOLT} onChange={setDemand} />
        <Readout
          items={[
            { label: "limit at this temp", value: `${limit.toFixed(0)} A`, tone: over ? "bad" : "ok" },
            {
              label: "headroom",
              value: `${(limit - demand).toFixed(0)} A`,
              tone: over ? "bad" : "ok",
            },
          ]}
        />
      </Controls>
    </>
  );
}
