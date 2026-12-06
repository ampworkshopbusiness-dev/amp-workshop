import { useState } from "react";
import type { SceneProps } from "./types";
import { Caption, Controls, Knob, Picks, Readout, clamp, ramp, useDemo } from "./kit";

const FRAME = "var(--line-strong)";
const STRUCT = "var(--art-2)";
const VOLT = "var(--volt)";
const WARN = "var(--warn)";
const DANGER = "var(--danger)";
const FLUID = "var(--fluid)";

const AIR = [
  { id: "none", label: "none" },
  { id: "some", label: "a little" },
  { id: "lots", label: "a lot" },
] as const;

const PAD_FACE = [
  { id: "clean", label: "clean" },
  { id: "oily", label: "oil-soaked" },
] as const;

/**
 * Closed hydraulic loop: lever, master cylinder, line, caliper, pads, rotor.
 * Pull the lever and watch what the fluid does with it - with air in the line
 * the same pull spends itself compressing gas instead of moving the pads.
 */
export function BrakeHydraulic({ fault, label, compact }: SceneProps) {
  const initial = {
    air: fault === "air" ? "some" : "none",
    face: fault === "contaminated" || fault === "glazed" ? "oily" : "clean",
    pull: 40,
    wear: fault === "worn" || fault === "glazed" ? 85 : 10,
  };
  const [air, setAir] = useState(initial.air);
  const [face, setFace] = useState(initial.face);
  const [pull, setPull] = useState(initial.pull);
  const [wear, setWear] = useState(initial.wear);

  const airFrac = air === "none" ? 0 : air === "some" ? 0.35 : 0.7;
  const bubbles = air === "none" ? 0 : air === "some" ? 3 : 6;
  const thick = 16 - 9 * (wear / 100);
  const gap = 2 * (1 - pull / 100);
  const padX = 250 - gap - thick;
  const clampForce = Math.round(clamp(pull / 100, 0, 1) * (1 - airFrac) * (wear > 92 ? 0.4 : 1) * 100);
  const bite = Math.round(30 + airFrac * 70);
  const dirty = face === "oily";
  const hot = fault === "overheat";
  const flowDur = clamp(1.6 - pull * 0.012, 0.5, 1.6);

  return (
    <>
      <svg viewBox="0 0 320 200" role="img" aria-label={label}>
        {/* lever + master */}
        <path
          d="M28 60 L74 74"
          stroke={STRUCT}
          strokeWidth="6"
          strokeLinecap="round"
          transform={`rotate(${(-pull * 0.22).toFixed(1)} 80 76)`}
        />
        <circle cx="80" cy="76" r="7" fill="var(--well)" stroke={STRUCT} />
        <rect x="88" y="66" width="52" height="20" rx="6" fill="var(--well)" stroke={FRAME} />
        <rect x="92" y="70" width={44 - 22 * (pull / 100)} height="12" rx="3" fill={FLUID} opacity="0.75" />
        <text x="114" y="60" textAnchor="middle" fill="var(--muted-2)" fontSize="8.5" fontFamily="var(--font-mono)">
          master cylinder
        </text>

        {/* line */}
        <path d="M140 76 C172 76 168 118 196 118" stroke={STRUCT} strokeWidth="4" fill="none" strokeLinecap="round" />
        {/* fluid flow */}
        {air === "none" && (
          <circle r="2.6" fill={VOLT}>
            <animateMotion dur={`${flowDur.toFixed(2)}s`} repeatCount="indefinite" path="M140 76 C172 76 168 118 196 118" />
          </circle>
        )}
        {Array.from({ length: bubbles }).map((_, i) => (
          <circle
            key={i}
            cx={150 + i * 8}
            cy={78 + i * 7}
            r={3 + (i % 3) * 0.7}
            fill={WARN}
            opacity="0.75"
            className="vw-pulse"
          >
            <animate attributeName="r" values={`${2.6 + (i % 3)};${5 + (i % 3)};${2.6 + (i % 3)}`} dur="1.4s" repeatCount="indefinite" />
          </circle>
        ))}

        {/* caliper */}
        <rect x="196" y="96" width="46" height="44" rx="8" fill="var(--well)" stroke={STRUCT} />
        <text x="219" y="90" textAnchor="middle" fill="var(--muted-2)" fontSize="8.5" fontFamily="var(--font-mono)">
          caliper
        </text>
        {/* pads */}
        <rect x={padX} y="102" width={thick} height="16" rx="2" fill={dirty ? "var(--warn-dim)" : "var(--muted)"} />
        <rect x={padX} y="118" width={thick} height="16" rx="2" fill={dirty ? "var(--warn-dim)" : "var(--muted)"} />
        {/* rotor */}
        <rect x="250" y="94" width="7" height="52" rx="3" fill={hot ? DANGER : "var(--muted-3)"} />
        <path d="M253 88 V152" stroke={FRAME} strokeWidth="1" strokeDasharray="3 3" />
        {clampForce > 60 && (
          <path d="M250 96 V144" stroke={WARN} strokeWidth="2" className="vw-pulse" opacity="0.6" />
        )}

        {/* piston arrows */}
        <path d={`M${padX - 16} 110 L${padX - 4} 110`} stroke={air === "none" ? VOLT : "var(--art-2)"} strokeWidth="2" />
        <path d={`M${padX - 16} 126 L${padX - 4} 126`} stroke={air === "none" ? VOLT : "var(--art-2)"} strokeWidth="2" />

        {/* lever travel gauge */}
        <path d="M28 60 L44 108" stroke={FRAME} strokeWidth="1" strokeDasharray="3 3" />
        <text x="30" y="124" fill={air === "none" ? "var(--muted-2)" : DANGER} fontSize="8.5" fontFamily="var(--font-mono)">
          {bite >= 95 ? "lever pulls to the grip" : `bites at ~${bite}% pull`}
        </text>

        <Caption
          text={
            air === "lots"
              ? "the lever pulls all the way in and nothing happens - the bubbles just squeeze"
              : air === "some"
                ? "bubbles squeeze, fluid can't - the lever feels soft and bites late"
                : dirty
                  ? "oil soaks into the pad and can't be washed out"
                  : wear > 85
                    ? "no pad left - the metal backing is cutting the disc"
                    : "fluid can't be squeezed, so both pistons move the same"
          }
        />
      </svg>
      <Controls
        compact={compact}
        onReset={() => {
          setAir(initial.air);
          setFace(initial.face);
          setPull(initial.pull);
          setWear(initial.wear);
        }}
      >
        <Picks label="air in the line" items={AIR} value={air} onPick={setAir} accent={WARN} />
        <Picks label="pad face" items={PAD_FACE} value={face} onPick={setFace} accent={WARN} />
        <Knob label="lever pull" value={pull} min={0} max={100} unit="%" onChange={setPull} />
        <Knob
          label="pad wear"
          value={wear}
          min={0}
          max={100}
          unit="%"
          accent={wear > 85 ? DANGER : VOLT}
          onChange={setWear}
        />
        <Readout
          items={[
            { label: "grip on the disc", value: `${clampForce}%`, tone: clampForce < 30 ? "bad" : "ok" },
            { label: "pad left", value: `${((thick / 16) * 4).toFixed(1)} mm`, tone: wear > 85 ? "bad" : "ok" },
          ]}
        />
      </Controls>
    </>
  );
}

const LOOSE = [
  { id: "none", label: "nothing" },
  { id: "axle", label: "axle nuts" },
  { id: "caliper", label: "caliper bolts" },
] as const;

/**
 * Rotor truth and pad clearance, viewed from behind the disc. Spin it and add
 * runout: the shake is tied to the rotation, so you can see the one-tick-per-
 * revolution rub that a warped disc makes.
 */
export function RotorRub({ fault, label, compact }: SceneProps) {
  const initial = {
    runout: fault === "bent" || fault === "rub" ? 0.4 : 0.05,
    rpm: 120,
    loose: fault === "loose-axle" ? "axle" : fault === "loose-caliper" ? "caliper" : "none",
  };
  const [runout, setRunout] = useState(initial.runout);
  const [rpm, setRpm] = useState(initial.rpm);
  const [loose, setLoose] = useState(initial.loose);

  const spin = rpm >= 1;
  const dur = clamp(180 / Math.max(rpm, 1), 0.35, 30);
  const bent = runout > 0.15;
  const gap = Math.max(0, 0.3 - runout);

  return (
    <>
      <svg viewBox="0 0 320 200" role="img" aria-label={label}>
        {/* rotor face */}
        <circle
          cx="150"
          cy="94"
          r="62"
          fill="var(--well-deep)"
          stroke={bent ? WARN : STRUCT}
          strokeWidth="2.5"
          className={bent && spin ? "vw-shake" : undefined}
          style={bent && spin ? { animationDuration: `${dur.toFixed(2)}s` } : undefined}
        />
        <circle cx="150" cy="94" r="20" fill="var(--well)" stroke={FRAME} strokeWidth="2" />
        <g className={spin ? "vw-spin" : undefined} style={spin ? { animationDuration: `${dur.toFixed(2)}s` } : undefined}>
          {/* 6-bolt */}
          {Array.from({ length: 6 }).map((_, i) => {
            const a = (i / 6) * Math.PI * 2;
            return <circle key={i} cx={150 + Math.cos(a) * 13} cy={94 + Math.sin(a) * 13} r="2.6" fill={STRUCT} />;
          })}
          {/* vents */}
          {Array.from({ length: 12 }).map((_, i) => {
            const a = (i / 12) * Math.PI * 2;
            return (
              <rect
                key={i}
                x={150 + Math.cos(a) * 46 - 2}
                y={94 + Math.sin(a) * 46 - 5}
                width="4"
                height="10"
                rx="2"
                fill="var(--panel-2)"
                transform={`rotate(${(a * 180) / Math.PI} ${150 + Math.cos(a) * 46} ${94 + Math.sin(a) * 46})`}
              />
            );
          })}
        </g>

        {/* pads either side with the running gap called out */}
        <rect x="212" y="82" width="10" height="12" rx="2" fill="var(--muted)" />
        <rect x="212" y="96" width="10" height="12" rx="2" fill="var(--muted)" />
        <path d="M212 92 H222" stroke={bent ? DANGER : VOLT} strokeWidth="1.4" />
        <text x="228" y="96" fill={bent ? DANGER : VOLT} fontSize="9" fontFamily="var(--font-mono)">
          {bent ? "contact" : `${gap.toFixed(2)} mm`}
        </text>
        <rect x="224" y="76" width="16" height="38" rx="4" fill="var(--well)" stroke={STRUCT} />

        {/* the tick: once per revolution, at the moment the high spot passes the pad */}
        {bent && spin && (
          <circle cx="222" cy="92" r="5" fill={DANGER}>
            <animate
              attributeName="opacity"
              values="0;1;0;0"
              keyTimes="0;0.08;0.22;1"
              dur={`${dur.toFixed(2)}s`}
              repeatCount="indefinite"
            />
          </circle>
        )}

        {/* wobble indicator */}
        {runout > 0.05 && (
          <g className="vw-pulse">
            <path d="M208 62 q10 8 0 16" stroke={DANGER} strokeWidth="1.6" fill="none" />
            <text x="196" y="56" fill={DANGER} fontSize="8.5" fontFamily="var(--font-mono)">
                            {`wobble ${runout.toFixed(2)} mm`}
            </text>
          </g>
        )}

        {/* axle */}
        <path d="M40 94 H110" stroke={STRUCT} strokeWidth="4" strokeLinecap="round" />
        {loose === "axle" && (
          <g className="vw-pulse">
            <path d="M96 76 l-10 -10 M96 112 l-10 10" stroke={DANGER} strokeWidth="2.4" strokeLinecap="round" />
            <text x="46" y="140" fill={DANGER} fontSize="9" fontFamily="var(--font-mono)">
              hub sliding in the frame
            </text>
          </g>
        )}
        {loose === "caliper" && (
          <g className="vw-pulse">
            <path d="M232 70 l-8 -8 M232 118 l-8 8" stroke={DANGER} strokeWidth="2.4" strokeLinecap="round" />
            <text x="196" y="134" fill={DANGER} fontSize="9" fontFamily="var(--font-mono)">
              caliper shifting when you brake
            </text>
          </g>
        )}
        <Caption
          text={
            bent
              ? "a bend rubs once per turn - straightening it beats replacing it"
              : loose !== "none"
                ? "a hub that shifts when you push is a failure waiting to happen"
                : "even gaps either side, no contact at speed"
          }
        />
      </svg>
      <Controls
        compact={compact}
        onReset={() => {
          setRunout(initial.runout);
          setRpm(initial.rpm);
          setLoose(initial.loose);
        }}
      >
        <Knob
          label="disc wobble"
          value={runout}
          min={0}
          max={1}
          step={0.05}
          digits={2}
          unit="mm"
          accent={bent ? DANGER : VOLT}
          onChange={setRunout}
        />
        <Knob label="wheel speed" value={rpm} min={0} max={300} step={5} unit="rpm" onChange={setRpm} />
        <Picks label="what's loose" items={LOOSE} value={loose} onPick={setLoose} accent={DANGER} />
        <Readout
          items={[
            { label: "pad gap", value: bent ? "0.00 mm" : `${gap.toFixed(2)} mm`, tone: bent ? "bad" : "ok" },
            { label: "rubs per minute", value: bent && spin ? `${rpm}` : "0", tone: bent ? "bad" : "ok" },
          ]}
        />
      </Controls>
    </>
  );
}

const SCREEN = [
  { id: "healthy", label: "healthy" },
  { id: "blank", label: "blank" },
  { id: "flicker", label: "flicker" },
  { id: "brownout", label: "dims on hills" },
  { id: "code", label: "error code" },
] as const;

/** Head unit mock. Set the pack, the speed and the assist level, then break the link and see what changes. */
export function DisplayMock({ fault, label, compact }: SceneProps) {
  const initial = {
    mode:
      fault === "blank" || fault === "cable"
        ? "blank"
        : fault === "flicker"
          ? "flicker"
          : fault === "brownout"
            ? "brownout"
            : fault === "code"
              ? "code"
              : "healthy",
    battery: 80,
    speed: 15,
    assist: 3,
  };
  const [mode, setMode] = useState(initial.mode);
  const [battery, setBattery] = useState(initial.battery);
  const [speed, setSpeed] = useState(initial.speed);
  const [assist, setAssist] = useState(initial.assist);

  const blank = mode === "blank";
  const flicker = mode === "flicker" || mode === "brownout";
  const code = mode === "code";

  /**
   * What the screen shows. Opened, that is whatever the knobs are set to; as a
   * preview it runs itself through a ride - up to full assist, dropped to nothing at
   * a cutoff, built back up slower, dropped again - because a readout frozen at 15
   * mph teaches nobody anything.
   */
  const demo = useDemo();
  const shown =
    demo === null
      ? null
      : {
          speed: Math.round(ramp(demo, [[0, 0], [0.16, 26], [0.24, 22], [0.3, 0], [0.46, 12], [0.54, 11], [0.6, 0], [0.82, 25], [1, 25]])),
          assist: Math.round(ramp(demo, [[0, 0], [0.16, 5], [0.3, 0], [0.46, 3], [0.6, 0], [0.82, 4], [1, 4]])),
          pack: Math.round(ramp(demo, [[0, 92], [0.3, 74], [0.6, 52], [1, 26]])),
        };
  const mph = shown ? shown.speed : speed;
  const level = shown ? shown.assist : assist;
  const pack = shown ? shown.pack : battery;
  const packWidth = 22 * (pack / 100);

  return (
    <>
      <svg viewBox="0 0 320 200" role="img" aria-label={label}>
        <rect x="88" y="40" width="144" height="90" rx="14" fill="var(--well)" stroke={STRUCT} strokeWidth="2" />
        <rect x="100" y="52" width="120" height="66" rx="8" fill="var(--bg)" stroke={FRAME} />
        <g className={flicker ? "vw-pulse" : undefined}>
          {code ? (
            <>
              <text x="160" y="82" textAnchor="middle" fill={DANGER} fontSize="22" fontFamily="var(--font-mono)" fontWeight="600">
                ERR 21
              </text>
              <text x="160" y="102" textAnchor="middle" fill="var(--muted-3)" fontSize="8.5" fontFamily="var(--font-mono)">
                what it means depends on the brand
              </text>
            </>
          ) : blank ? (
            <text x="160" y="90" textAnchor="middle" fill="var(--art-1)" fontSize="10" fontFamily="var(--font-mono)">
              nothing on screen
            </text>
          ) : (
            <>
              <text x="112" y="78" fill={VOLT} fontSize="18" fontFamily="var(--font-mono)" fontWeight="600">
                {mph}
              </text>
              <text x="146" y="78" fill="var(--muted-3)" fontSize="9" fontFamily="var(--font-mono)">
                mph
              </text>
              {/* pack */}
              <rect x="186" y="66" width="24" height="12" rx="3" fill="none" stroke={STRUCT} strokeWidth="1.2" />
              <rect x="210" y="70" width="2.5" height="4" fill={STRUCT} />
              <rect x="188" y="68" width={packWidth} height="8" rx="1.5" fill={pack < 20 ? DANGER : VOLT}>
                <animate
                  attributeName="width"
                  values={`${packWidth.toFixed(1)};${(packWidth * 0.55).toFixed(1)};${packWidth.toFixed(1)}`}
                  dur="6s"
                  repeatCount="indefinite"
                />
              </rect>
              {/* assist bars */}
              <text x="112" y="94" fill="var(--muted-3)" fontSize="8" fontFamily="var(--font-mono)">
                                {`assist ${level}`}
              </text>
              {Array.from({ length: 5 }).map((_, i) => (
                <rect
                  key={i}
                  x={112 + i * 15}
                  y={98}
                  width="11"
                  height={6 + i * 3}
                  rx="1.5"
                  fill={i < level ? VOLT : "var(--raise)"}
                />
              ))}
            </>
          )}
        </g>

        {/* cable down to controller */}
        <path d="M160 130 V150" stroke={STRUCT} strokeWidth="2" />
        <path
          d={blank ? "M160 150 v6 m0 8 v6" : "M160 150 V170"}
          stroke={blank ? DANGER : VOLT}
          strokeWidth="2"
          strokeDasharray={blank ? "3 3" : undefined}
        />
        {!blank && (
          <circle r="2.6" fill={VOLT}>
            <animate attributeName="cx" values="160;160" dur="0.8s" repeatCount="indefinite" />
            <animate attributeName="cy" values="150;170" dur="0.8s" repeatCount="indefinite" />
          </circle>
        )}
        <text x="176" y="164" fill={blank ? DANGER : "var(--muted-2)"} fontSize="8.5" fontFamily="var(--font-mono)">
          {blank ? "cable broken, or a pin pushed out" : "3 or 4-wire data cable"}
        </text>

        <Caption
          text={
            code
              ? "a code points at an area, not a dead part - check the plug before blaming the screen"
              : mode === "brownout"
                ? "the screen dims with everything else - suspect the battery, not the screen"
                : flicker
                  ? "the backlight dips and comes back as the voltage recovers"
                  : blank
                    ? "the cable fails far more often than the screen does"
                    : "good link, data flowing"
          }
        />
      </svg>
      <Controls
        compact={compact}
        onReset={() => {
          setMode(initial.mode);
          setBattery(initial.battery);
          setSpeed(initial.speed);
          setAssist(initial.assist);
        }}
      >
        <Picks label="what the screen does" items={SCREEN} value={mode} onPick={setMode} accent={DANGER} />
        <Knob
          label="battery"
          value={battery}
          min={0}
          max={100}
          unit="%"
          accent={battery < 20 ? DANGER : VOLT}
          onChange={setBattery}
        />
        <Knob label="speed shown" value={speed} min={0} max={28} unit="mph" onChange={setSpeed} />
        <Knob label="assist level" value={assist} min={0} max={5} onChange={setAssist} />
        <Readout
          items={[
            {
              label: "data cable",
              value: blank ? "broken" : flicker ? "dipping" : "good",
              tone: blank ? "bad" : flicker ? "warn" : "ok",
            },
          ]}
        />
      </Controls>
    </>
  );
}
