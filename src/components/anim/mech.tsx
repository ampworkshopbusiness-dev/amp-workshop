import { useEffect, useState } from "react";
import type { SceneProps } from "./types";
import { Caption, Controls, Fade, Knob, Picks, Readout, clamp, ramp, useDemo, useReplay } from "./kit";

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
 *
 * One pull, one delivery. The fluid dot used to run the length of the hose forever and
 * the bubbles breathed on a 1.4s cycle, which turned a closed loop into a lava lamp. Now
 * the dot leaves the master cylinder once and parks in the caliper, the static bubbles
 * are sized by how hard the lever is being pulled - squeezed, which is exactly where your
 * travel went - and one pocket of air travels with the fluid and lodges behind the pads,
 * which is where air actually ends up.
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
  const { host, replay } = useReplay();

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
  /** gas is compressible and fluid is not: the pull is what squeezes them */
  const squeeze = 1 - 0.45 * (pull / 100);

  /** a point on the hose's cubic, so the air sits in the line rather than near it */
  const onLine = (t: number) => {
    const m = 1 - t;
    return {
      x: m ** 3 * 140 + 3 * m ** 2 * t * 172 + 3 * m * t ** 2 * 168 + t ** 3 * 196,
      y: m ** 3 * 76 + 3 * m ** 2 * t * 76 + 3 * m * t ** 2 * 118 + t ** 3 * 118,
    };
  };

  useEffect(() => {
    replay();
  }, [air, replay]);

  return (
    <>
      <svg ref={host} viewBox="0 0 320 200" role="img" aria-label={label} data-scene="1" focusable="false">
        {/* lever + master */}
        <path
          d="M28 60 L74 74"
          stroke={STRUCT}
          strokeWidth="6"
          strokeLinecap="round"
          transform={`rotate(${(-pull * 0.22).toFixed(1)} 80 76)`}
        />
        <circle cx="80" cy="76" r="7" fill="var(--well)" stroke={STRUCT} />
        <rect x="88" y="66" width="52" height="20" rx="4" fill="var(--well)" stroke={FRAME} />
        <rect x="92" y="70" width={44 - 22 * (pull / 100)} height="12" rx="3" fill={FLUID} opacity="0.75" />
        <text x="114" y="60" textAnchor="middle" fill="var(--muted-2)" fontSize="8.5" fontFamily="var(--font-mono)">
          master cylinder
        </text>

        {/* line */}
        <path d="M140 76 C172 76 168 118 196 118" stroke={STRUCT} strokeWidth="4" fill="none" strokeLinecap="round" />
        {/* fluid, sent once: parked at the caliper when the run is over */}
        {air === "none" && (
          <g transform="translate(196 118)">
            <circle r="2.6" fill={VOLT}>
              <animateMotion
                dur={`${flowDur.toFixed(2)}s`}
                begin="indefinite"
                calcMode="spline"
                keyTimes="0;1"
                keySplines="0.35 0 0.55 1"
                fill="freeze"
                path="M-56 -42 C-24 -42 -28 0 0 0"
              />
            </circle>
          </g>
        )}
        {Array.from({ length: bubbles }).map((_, i) => {
          const p = onLine(0.12 + (i / Math.max(bubbles - 1, 1)) * 0.76);
          return (
            <circle
              key={i}
              cx={p.x.toFixed(1)}
              cy={p.y.toFixed(1)}
              r={(2.6 + (i % 3) * 0.7) * squeeze}
              fill="none"
              stroke={WARN}
              strokeWidth="1.2"
              opacity="0.9"
            />
          );
        })}
        {/* the pocket that makes it down to the caliper and stays there */}
        {bubbles > 0 && (
          <g transform="translate(196 118)">
            <circle r="4" fill={WARN} opacity="0.55">
              <animateMotion
                dur="2.4s"
                begin="indefinite"
                calcMode="linear"
                keyTimes="0;1"
                keyPoints="0;1"
                fill="freeze"
                path="M-56 -42 C-24 -42 -28 0 0 0"
              />
            </circle>
          </g>
        )}

        {/* caliper */}
        <rect x="196" y="96" width="46" height="44" rx="4" fill="var(--well)" stroke={STRUCT} />
        <text x="219" y="90" textAnchor="middle" fill="var(--muted-2)" fontSize="8.5" fontFamily="var(--font-mono)">
          caliper
        </text>
        {/* pads */}
        <rect x={padX} y="102" width={thick} height="16" rx="2" fill={dirty ? "var(--warn-dim)" : "var(--muted)"} />
        <rect x={padX} y="118" width={thick} height="16" rx="2" fill={dirty ? "var(--warn-dim)" : "var(--muted)"} />
        {/* rotor */}
        <rect x="250" y="94" width="7" height="52" rx="3" fill={hot ? DANGER : "var(--muted-3)"} />
        <path d="M253 88 V152" stroke={FRAME} strokeWidth="1" strokeDasharray="3 3" />
        {/* how hard the pads are actually on the disc - a standing line, not a throb */}
        {clampForce > 60 && (
          <path d="M250 96 V144" stroke={WARN} strokeWidth="2" opacity={(0.2 + clampForce / 160).toFixed(2)} />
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
 *
 * The disc got two motions and needed one. `vw-shake` slid the whole rotor left and right
 * on the same clock as the spin, which is not what runout looks like from behind and reads
 * as a screen glitch; it is gone. What stays is the tick at the pad, phase-locked to the
 * spin because both run on `dur` - the flash and the high spot arrive at the pad on the same
 * frame, and that coincidence *is* the diagnosis. A loose hub or caliper is now drawn as a
 * position it ends up in rather than a pulse hung over it.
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
  const { host, replay } = useReplay();

  const spin = rpm >= 1;
  const dur = clamp(180 / Math.max(rpm, 1), 0.35, 30);
  const bent = runout > 0.15;
  const gap = Math.max(0, 0.3 - runout);
  /** runout drawn as the distance it is, in the only direction the pad can feel it */
  const wander = runout * 14;

  useEffect(() => {
    replay();
  }, [loose, replay]);

  return (
    <>
      <svg ref={host} viewBox="0 0 320 200" role="img" aria-label={label} data-scene="1" focusable="false">
        {/*
         * What runout means seen from behind: the disc sweeps a circle bigger than itself,
         * and the moment that envelope reaches past the pad you have a rub. Ghosted because
         * it is a path, not a part.
         */}
        {bent && (
          <circle
            cx="150"
            cy="94"
            r={(62 + wander).toFixed(1)}
            fill="none"
            stroke={FRAME}
            strokeWidth="1"
            strokeDasharray="3 4"
            opacity="0.85"
          />
        )}
        <g transform={loose === "axle" ? `translate(${wander.toFixed(1)} 0)` : undefined}>
          {loose === "axle" && (
            <animateTransform
              attributeName="transform"
              type="translate"
              values={`0 0;${(wander + 1.5).toFixed(1)} 0;${wander.toFixed(1)} 0`}
              keyTimes="0;0.7;1"
              dur="0.9s"
              begin="indefinite"
              fill="freeze"
            />
          )}
          {/* rotor face */}
          <circle cx="150" cy="94" r="62" fill="var(--well-deep)" stroke={bent ? WARN : STRUCT} strokeWidth="2.5" />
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
          {/*
           * The high spot, carried round with the disc, in its own spinning group: `.vw-spin`
           * turns about the content's bounding box, so a mark parked on the rim would move
           * that box and set the whole disc orbiting off-centre. Same `dur`, mounted in the
           * same commit, so the two stay in phase - and the spot meets the pad on the frame
           * the tick fires. Break that agreement and the one-per-turn story stops being true.
           */}
          {bent && (
            <g
              className={spin ? "vw-spin" : undefined}
              style={
                spin
                  ? {
                      transformBox: "view-box",
                      transformOrigin: "150px 94px",
                      animationDuration: `${dur.toFixed(2)}s`,
                    }
                  : undefined
              }
            >
              <path d="M212 88 l5 6 l-5 6" stroke={WARN} strokeWidth="1.6" fill="none" />
            </g>
          )}
        </g>

        {/* pads either side with the running gap called out */}
        <rect x="212" y="82" width="10" height="12" rx="2" fill="var(--muted)" />
        <rect x="212" y="96" width="10" height="12" rx="2" fill="var(--muted)" />
        <path d="M212 92 H222" stroke={bent ? DANGER : VOLT} strokeWidth="1.4" />
        <text x="228" y="96" fill={bent ? DANGER : VOLT} fontSize="9" fontFamily="var(--font-mono)">
          {bent ? "contact" : `${gap.toFixed(2)} mm`}
        </text>
        <g transform={loose === "caliper" ? `translate(${wander.toFixed(1)} 0)` : undefined}>
          {loose === "caliper" && (
            <animateTransform
              attributeName="transform"
              type="translate"
              values={`0 0;${(wander + 1.5).toFixed(1)} 0;${wander.toFixed(1)} 0`}
              keyTimes="0;0.7;1"
              dur="0.9s"
              begin="indefinite"
              fill="freeze"
            />
          )}
          <rect x="224" y="76" width="16" height="38" rx="4" fill="var(--well)" stroke={STRUCT} />
        </g>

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

        {/* how much the disc is off by, called out the way you would write it on the bike */}
        {runout > 0.05 && (
          <g>
            <path
              d={`M${(150 + 62 + wander).toFixed(1)} 66 V48 h32`}
              stroke={DANGER}
              strokeWidth="0.9"
              fill="none"
              strokeDasharray="2 3"
            />
            <text x="196" y="44" fill={DANGER} fontSize="8.5" fontFamily="var(--font-mono)">
              {`wobble ${runout.toFixed(2)} mm`}
            </text>
          </g>
        )}

        {/* axle */}
        <path d="M40 94 H110" stroke={STRUCT} strokeWidth="4" strokeLinecap="round" />
        {loose === "axle" && (
          <g>
            <path d="M96 76 l-10 -10 M96 112 l-10 10" stroke={DANGER} strokeWidth="2.4" strokeLinecap="round" />
            <text x="46" y="140" fill={DANGER} fontSize="9" fontFamily="var(--font-mono)">
              hub sliding in the frame
            </text>
          </g>
        )}
        {loose === "caliper" && (
          <g>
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

/**
 * Head unit mock. Set the pack, the speed and the assist level, then break the link and
 * see what changes.
 *
 * The pack bar used to drain to 55% and refill on a six-second loop, which is not a
 * symptom of anything - a display does not recharge your battery by being looked at. It now
 * reads the pack it is wired to. What does repeat is the fault the reader picked: a
 * flickering screen is defined by coming back, so the dropout runs on a long, uneven clock
 * (lit, lit, out, lit) instead of the shared 1.5s pulse that made every warning on the site
 * throb at the same rate.
 */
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
  const { host, replay } = useReplay();

  const blank = mode === "blank";
  const flicker = mode === "flicker" || mode === "brownout";
  const code = mode === "code";

  useEffect(() => {
    replay();
  }, [mode, replay]);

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
      <svg ref={host} viewBox="0 0 320 200" role="img" aria-label={label} data-scene="1" focusable="false">
        <rect x="88" y="40" width="144" height="90" rx="4" fill="var(--well)" stroke={STRUCT} strokeWidth="2" />
        <rect x="100" y="52" width="120" height="66" rx="8" fill="var(--bg)" stroke={FRAME} />
        <g opacity="1">
          {mode === "flicker" && (
            <animate
              attributeName="opacity"
              values="1;1;0.35;1;1"
              keyTimes="0;0.58;0.64;0.72;1"
              dur="3.6s"
              repeatCount="indefinite"
            />
          )}
          {mode === "brownout" && (
            <animate
              attributeName="opacity"
              values="1;1;0.4;0.4;1"
              keyTimes="0;0.26;0.44;0.62;1"
              dur="6.4s"
              repeatCount="indefinite"
            />
          )}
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
              <rect x="188" y="68" width={packWidth} height="8" rx="1.5" fill={pack < 20 ? DANGER : VOLT} />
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
          <circle cx="160" cy="170" r="2.6" fill={VOLT}>
            <animate attributeName="cy" values="150;170" dur="0.8s" begin="indefinite" fill="freeze" />
            <Fade dur="0.8s" begin="indefinite" />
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
