import { useEffect, useId, useState } from "react";
import type { SceneProps } from "./types";
import { Caption, Controls, Fade, Knob, Picks, Readout, clamp, ramp, useDemo, useReplay } from "./kit";
import { Hatch } from "./lighting";

const FRAME = "var(--line-strong)";
const STRUCT = "var(--art-2)";
const VOLT = "var(--volt)";
const WARN = "var(--warn)";
const DANGER = "var(--danger)";

/**
 * 10S pack as parallel cell groups. The load and the state of charge are yours
 * to move: a weak group looks fine at rest and collapses the moment amps flow,
 * which is the whole reason a series string is only as good as its worst group.
 *
 * The sag is drawn, not cycled. Each bar sits at the height the loaded voltage
 * computes to, and the at-rest level is a dashed line above it with the space
 * between hatched - so the difference is a distance you can measure with a thumbnail
 * instead of a thing that only exists while you are watching a loop. Moving the load
 * knob is the motion here, and it moves the real geometry rather than an overlay that
 * would contradict the numbers printed underneath.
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
  /* The pack can appear twice on one page (the service band and the how-it-runs scene).
     A fixed pattern id would be duplicated in the DOM and both fills would point at the
     first definition; useId keeps each instance's hatch its own. */
  const sagId = `sag-band-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;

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

  /*
   * Meter face. The scale spans what the drawing can actually compute (10 groups at
   * the 2.5 V floor up through a full 4.2 V) and the red sector starts where this
   * scene already starts calling the pack dead - 3.0 V a group - so the needle is
   * reading the same argument the text is making, not a decorative sweep.
   */
  const METER_LO = 25;
  const METER_HI = 42;
  const needle = clamp(((packVolts - METER_LO) / (METER_HI - METER_LO)) * 110 - 55, -55, 55);
  const arm = (a: number, r: number) => `${(r * Math.sin((a * Math.PI) / 180)).toFixed(1)} ${(12 - r * Math.cos((a * Math.PI) / 180)).toFixed(1)}`;

  return (
    <>
      <svg viewBox="0 0 320 200" role="img" aria-label={label} data-scene="1" focusable="false">
        <defs>
          <Hatch id={sagId} color={WARN} gap={3.5} width={0.8} />
        </defs>
        <rect x="26" y="46" width="268" height="96" rx="4" fill="var(--well)" stroke={FRAME} />
        {Array.from({ length: groups }).map((_, i) => {
          const x = 38 + i * 25.6;
          const weak = isWeak(i);
          const atRest = heightAt(i, load * 0.3);
          const sagged = heightAt(i, load);
          const loss = atRest - sagged;
          return (
            <g key={i}>
              <rect x={x} y="64" width="18" height="62" rx="4" fill="var(--panel-2)" stroke={FRAME} />
              <rect
                x={x + 2}
                y={126 - sagged}
                width="14"
                height={sagged}
                rx="3"
                fill={weak ? DANGER : VOLT}
                opacity={weak ? 0.95 : 0.75}
              />
              {/* the volts the load is taking off: a hatched gap, not a wobble */}
              {loss > 0.7 && (
                <>
                  <rect x={x + 2} y={126 - atRest} width="14" height={loss} fill={`url(#${sagId})`} />
                  <path
                    d={`M${x + 2} ${(126 - atRest).toFixed(1)} H${x + 16}`}
                    stroke={WARN}
                    strokeWidth="0.9"
                    strokeDasharray="2 2"
                  />
                </>
              )}
              {/*
               * A dead group gets a bracket and a caret, because the mark that reads
               * as "broken" here has to survive being printed in one colour. A pulse
               * on a dead cell also says the wrong thing: it is dead, that is why it
               * is not moving.
               */}
              {weak && (
                <path
                  d={`M${x + 1} 62 H${x + 17} M${x + 9} 62 V57`}
                  stroke={DANGER}
                  strokeWidth="1.1"
                  fill="none"
                />
              )}
            </g>
          );
        })}
        <path d="M30 148 H290" stroke={STRUCT} strokeWidth="2" />

        {/*
         * A meter movement instead of an LCD box: a scale, a red sector, a needle at
         * the number the readout prints. It rests where the pack actually sits, so a
         * still frame tells the whole story, and it swings when the reader moves the
         * load because the angle is computed, not animated.
         */}
        <g transform="translate(160, 24)">
          <path d={`M${arm(-55, 26)} A26 26 0 0 1 ${arm(55, 26)}`} fill="none" stroke={STRUCT} strokeWidth="1" />
          <path
            d={`M${arm(-55, 26)} A26 26 0 0 1 ${arm(((30 - METER_LO) / (METER_HI - METER_LO)) * 110 - 55, 26)}`}
            fill="none"
            stroke={DANGER}
            strokeWidth="2.5"
            opacity="0.8"
          />
          {[-55, -41, -27.5, -14, 0, 14, 27.5, 41, 55].map((a) => (
            <path
              key={a}
              d={`M${arm(a, 26)} L${arm(a, a % 27.5 === 0 ? 21 : 23.5)}`}
              stroke="var(--muted-2)"
              strokeWidth={a % 27.5 === 0 ? 1.1 : 0.7}
            />
          ))}
          <path d={`M0 12 L${arm(needle, 23)}`} stroke={weakDead ? DANGER : VOLT} strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="0" cy="12" r="2" fill="var(--well-deep)" stroke={STRUCT} strokeWidth="1" />
          <text x="-27" y="22" textAnchor="middle" fill="var(--muted-3)" fontSize="6.5" fontFamily="var(--font-mono)">
            25
          </text>
          <text x="27" y="22" textAnchor="middle" fill="var(--muted-3)" fontSize="6.5" fontFamily="var(--font-mono)">
            42
          </text>
          <text x="0" y="22" textAnchor="middle" fill={weakDead ? DANGER : VOLT} fontSize="8" fontFamily="var(--font-mono)">
            {packVolts.toFixed(1)}V
          </text>
          {/* leads down to the pack - red to the weak end, black along the rail */}
          <path d="M-6 -2 Q-8 10 -5 20" fill="none" stroke={DANGER} strokeWidth="1.2" />
          <path d="M6 -2 Q8 10 5 20" fill="none" stroke={FRAME} strokeWidth="1.2" />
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
              : load > 0
                ? "solid bar is what you get under load · dashed line is what it was at rest"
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
      <svg viewBox="0 0 320 200" role="img" aria-label={label} data-scene="1" focusable="false">
        <rect x="20" y="34" width="280" height="126" rx="4" fill="var(--well)" stroke={FRAME} />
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
        {/*
         * Draws once and stays. `vw-draw` looped the same line for the whole time the
         * reader was trying to compare it to the cutoff, and it faded the finished
         * trace out at the end of every pass, so the answer kept erasing itself. The
         * base dash offset is the drawn state: paused, frozen, or unsupported, you see
         * the complete curve.
         */}
        <path
          d={path}
          fill="none"
          stroke={tripped ? DANGER : VOLT}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={100}
          strokeDasharray="100"
          strokeDashoffset="0"
        >
          <animate
            attributeName="stroke-dashoffset"
            values="100;0"
            keyTimes="0;1"
            dur="1.5s"
            calcMode="spline"
            keySplines="0.25 0 0.2 1"
            repeatCount="1"
            fill="freeze"
          />
        </path>
        {/* the bottom of the dip, measured against the axis the way you would on paper */}
        <path d={`M124 ${yLoad.toFixed(1)} V160`} stroke={tripped ? DANGER : STRUCT} strokeWidth="0.9" strokeDasharray="2 3" />
        <circle cx="124" cy={yLoad.toFixed(1)} r="3" fill="var(--well-deep)" stroke={tripped ? DANGER : VOLT} strokeWidth="1.8" />
        <text x="130" y={(yLoad + 4).toFixed(1)} fill={tripped ? DANGER : "var(--muted-2)"} fontSize="8.5" fontFamily="var(--font-mono)">
          {`${(rest - sag).toFixed(1)} V`}
        </text>
        {tripped && (
          <g>
            <path
              d={`M${(tripX - 6).toFixed(1)} ${(cutoffY - 6).toFixed(1)} L${(tripX + 6).toFixed(1)} ${(cutoffY + 6).toFixed(1)} M${(tripX + 6).toFixed(1)} ${(cutoffY - 6).toFixed(1)} L${(tripX - 6).toFixed(1)} ${(cutoffY + 6).toFixed(1)}`}
              stroke={DANGER}
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <text x={tripX + 11} y={cutoffY + 4} fill={DANGER} fontSize="8.5" fontFamily="var(--font-mono)">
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

/**
 * Current path battery → controller → motor. Pick where the break is, then look at
 * what still arrives.
 *
 * One bead per wire, travelling once and parking where the current gets to. It used to be
 * two beads per wire running on a loop with the return leg faded out, which is the trick
 * that makes any diagram look like it is doing something; here it actively lied, because
 * the wire downstream of a dead break was still shipping beads around it.
 */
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
  const { host, replay } = useReplay();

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

  /*
   * A new break is a new fault to watch get found, so run the pass again. Not on the
   * current knob: restarting a travel every slider tick is stutter, not animation, and
   * the knob already changes the wire's thickness and the bead's speed on the next pass.
   */
  useEffect(() => {
    replay();
  }, [brk, replay]);

  return (
    <>
      <svg ref={host} viewBox="0 0 320 200" role="img" aria-label={label} data-scene="1" focusable="false">
        {/* The rail the boxes hang on. `data-hairline` is the scene hook in `motion.css`:
            one user unit is 0.6 of a device pixel in a thumbnail and vanishes; a
            non-scaling stroke keeps the rule that organises the drawing legible. */}
        <path d="M30 150 H290" stroke={FRAME} strokeWidth="1" data-hairline="1" />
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
          /* a bead that stops short of the gap is the break; one that arrives is the path */
          const stop = broken ? (s.x1 + s.x2) / 2 - 9 : s.x2;
          const mid = (s.x1 + s.x2) / 2;
          return (
            <g key={s.id}>
              <path
                d={`M${s.x1} 95 H${s.x2}`}
                stroke={broken ? "var(--art-1)" : VOLT}
                strokeWidth={broken ? 2 : 2 + amps / 40}
                strokeDasharray={broken ? "3 4" : undefined}
              />
              {flows && (
                <path d={`M${mid - 3} 91 L${mid + 2} 95 L${mid - 3} 99`} fill="none" stroke={VOLT} strokeWidth="1.4" />
              )}
              {live && amps > 0 && (
                <circle cx={stop} cy="95" r="3.2" fill={broken ? WARN : VOLT} opacity="0.95">
                  <animate
                    attributeName="cx"
                    values={`${s.x1};${stop}`}
                    dur={`${dur.toFixed(2)}s`}
                    begin="indefinite"
                    calcMode="spline"
                    keyTimes="0;1"
                    keySplines="0.35 0 0.65 1"
                    fill="freeze"
                  />
                  <Fade dur={`${dur.toFixed(2)}s`} begin="indefinite" />
                </circle>
              )}
              {broken && (
                <g transform={`translate(${mid} 95)`}>
                  <path d="M-5 -7 L5 7 M5 -7 L-5 7" stroke={DANGER} strokeWidth="2" strokeLinecap="round" />
                </g>
              )}
            </g>
          );
        })}
        {/* signal rail - dashed for "logic, not amps", which the dash pattern already says */}
        <path d="M145 72 V52 H239 V72" stroke={WARN} strokeWidth="1.4" fill="none" strokeDasharray="4 4" />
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

/** Where the deposit sits in the gap, and how thick it gets with resistance. */
const CRUST: [number, number, number][] = [
  [-11, -2, 2.4],
  [-6.5, 3, 1.8],
  [-2, -3.5, 2.6],
  [2.5, 2.5, 2.1],
  [8, -1.5, 2.7],
  [12, 3, 1.6],
];

/**
 * Two mating pins. Current and contact resistance are yours: V = I × R, and heat = I² × R.
 *
 * The fault here is a *substance*, so it is drawn as one: a mottled deposit bridging the
 * gap that grows to its authored thickness once and stays, with the heat conducted along
 * the brass of the pin rather than hung in the air as a pulsing red circle. A halo that
 * throbs says "look here"; crust that stays says "this connector is the reason".
 */
export function ConnectorCorrosion({ fault, label, compact }: SceneProps) {
  const initial = { amps: fault === "clean" ? 15 : 22, mohm: fault === "clean" ? 5 : 60 };
  const [amps, setAmps] = useState(initial.amps);
  const [mohm, setMohm] = useState(initial.mohm);
  const { host, replay } = useReplay();

  const bad = mohm > 15;
  const drop = (amps * mohm) / 1000;
  const heat = (amps * amps * mohm) / 1000;
  /* how far the joint has cooked along the pin it was made on, straight from I²R */
  const burn = clamp(4 + Math.sqrt(heat) * 1.1, 4, 26);
  const crust = clamp((mohm - 15) / 285, 0, 1);
  const dur = clamp(1.5 - amps * 0.02, 0.35, 1.5);
  const stallsAt = bad ? 148 : 200;

  useEffect(() => {
    replay();
  }, [bad, replay]);

  return (
    <>
      <svg ref={host} viewBox="0 0 320 200" role="img" aria-label={label} data-scene="1" focusable="false">
        <rect x="18" y="60" width="120" height="76" rx="4" fill="var(--well)" stroke={FRAME} />
        <rect x="182" y="60" width="120" height="76" rx="4" fill="var(--well)" stroke={FRAME} />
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
            <rect x={(144 - burn).toFixed(1)} y="78" width={burn.toFixed(1)} height="10" fill={DANGER} opacity="0.22" />
            <rect x="176" y="78" width={burn.toFixed(1)} height="10" fill={DANGER} opacity="0.42" />
            <g transform="translate(160 83)">
              <animateTransform
                attributeName="transform"
                type="scale"
                values="0.25;1"
                keyTimes="0;1"
                calcMode="spline"
                keySplines="0.2 0 0.3 1"
                dur="1.6s"
                begin="indefinite"
                additive="sum"
                fill="freeze"
              />
              {CRUST.map(([dx, dy, r], i) => (
                <circle
                  key={i}
                  cx={dx}
                  cy={dy}
                  r={(r * (0.45 + crust * 0.8)).toFixed(2)}
                  fill={i % 3 === 0 ? "var(--volt-lo)" : "var(--art-2)"}
                  opacity="0.9"
                />
              ))}
            </g>
            <path d="M144 83 L152 79 L150 85 L158 81" stroke={WARN} strokeWidth="1.4" fill="none" />
            <text x="160" y="70" textAnchor="middle" fill="var(--muted-2)" fontSize="8" fontFamily="var(--font-mono)">
              {`${mohm} mΩ of film`}
            </text>
          </g>
        )}
        {/* the current itself: crosses once, or stalls at the film and arcs */}
        {amps > 0 && (
          <circle cx={stallsAt} cy="83" r="2.8" fill={bad ? WARN : VOLT}>
            <animate
              attributeName="cx"
              values={`120;${stallsAt}`}
              dur={`${dur.toFixed(2)}s`}
              begin="indefinite"
              calcMode="spline"
              keyTimes="0;1"
              keySplines="0.3 0 0.6 1"
              fill="freeze"
            />
            <Fade dur={`${dur.toFixed(2)}s`} begin="indefinite" />
          </circle>
        )}
        {/*
         * Sized for the longest equation the two knobs can produce, not for the default:
         * at 40 A and 300 mO the line is 227 units wide, so a 200-unit box let it hang off
         * both ends. It also sits clear of the caption, which grows upward from y=188 and
         * starts a second line right where this box used to end.
         */}
        <rect x="28" y="140" width="264" height="25" rx="4" fill="var(--well)" stroke={FRAME} />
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

/**
 * Thermal derating: the current limit as a function of cell temperature, with your
 * demand drawn against it.
 *
 * The demand line used to breathe up and down four amps on a two-second loop, "the way a
 * hill does", which is a nice thing to write and a bad thing to draw: the reader could not
 * say what amp value the line was on, and the hatched band between your demand and the
 * limit says the same thing without moving. The one motion left is the cut-back itself -
 * the operating point dropping off your demand onto the ceiling and staying there.
 */
export function Thermal({ fault, label, compact }: SceneProps) {
  const initial = { temp: fault === "hot" ? 68 : 28, demand: fault === "hot" ? 42 : 24 };
  const [temp, setTemp] = useState(initial.temp);
  const [demand, setDemand] = useState(initial.demand);
  const { host, replay } = useReplay();
  /* A guide can show the thermal scene for two causes at once; a fixed hatch id would be
     duplicated on the page. Same per-instance pattern as `sagId` above. */
  const hatchId = `cut-band-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;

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
  const xOp = xT(temp);
  const yDemand = yA(demand);
  const yLimit = yA(limit);
  /** where the drive actually runs: you get the smaller of asking and being allowed */
  const yOp = yA(Math.min(demand, limit));

  useEffect(() => {
    replay();
  }, [over, replay]);

  return (
    <>
      <svg ref={host} viewBox="0 0 320 200" role="img" aria-label={label} data-scene="1" focusable="false">
        <defs>
          <Hatch id={hatchId} color={DANGER} gap={4.5} width={0.9} />
        </defs>
        <rect x="26" y="30" width="268" height="120" rx="4" fill="var(--well)" stroke={FRAME} />
        <path d="M26 150 H294" stroke={FRAME} />
        <path d="M26 30 V150" stroke={FRAME} />
        <path d={curve} fill="none" stroke={STRUCT} strokeWidth="2" />
        <path d={`${curve} L294 150 L26 150 Z`} fill={VOLT} opacity="0.09" />
        <path d={`M26 ${yDemand.toFixed(1)} H294`} stroke={over ? DANGER : VOLT} strokeWidth="1.2" strokeDasharray="4 4" />
        <text x="34" y={yDemand - 4} fill={over ? DANGER : VOLT} fontSize="8.5" fontFamily="var(--font-mono)">
                    {`demand ${demand} A`}
        </text>
        {over && (
          <>
            {/* the amps being asked for above the ceiling: there is no wire that carries these */}
            <rect
              x={xOp.toFixed(1)}
              y={yDemand.toFixed(1)}
              width={(294 - xOp).toFixed(1)}
              height={(yLimit - yDemand).toFixed(1)}
              fill={`url(#${hatchId})`}
            />
            <text x={(xOp + 6).toFixed(1)} y={((yDemand + yLimit) / 2 + 3).toFixed(1)} fill={DANGER} fontSize="8" fontFamily="var(--font-mono)">
              {(demand - limit).toFixed(0)} A not available
            </text>
          </>
        )}
        {/* operating point */}
        <g transform={`translate(${xOp.toFixed(1)} ${yOp.toFixed(1)})`}>
          {over && (
            <animateTransform
              attributeName="transform"
              type="translate"
              additive="sum"
              values={`0 ${(yDemand - yLimit).toFixed(1)};0 0`}
              keyTimes="0;1"
              calcMode="spline"
              keySplines="0.3 0 0.35 1"
              dur="1.1s"
              begin="indefinite"
              fill="freeze"
            />
          )}
          <circle r="4.5" fill={over ? DANGER : VOLT} />
          <path d="M0 0 V-9" stroke={over ? DANGER : STRUCT} strokeWidth="1" opacity="0.7" />
        </g>
        <path d={`M${xOp.toFixed(1)} 150 V${yOp.toFixed(1)}`} stroke={STRUCT} strokeWidth="0.9" strokeDasharray="2 3" />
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
