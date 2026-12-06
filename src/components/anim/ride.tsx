import { useContext, useState, type ReactNode } from "react";
import type { SceneProps } from "./types";
import { BareScene, Controls, Knob, Picks, Readout, clamp } from "./kit";

const FRAME = "var(--line-strong)";
const STRUCT = "var(--art-2)";
const STEEL = "var(--art-3)";
const VOLT = "var(--volt)";
const WARN = "var(--warn)";
const DANGER = "var(--danger)";
const INFO = "var(--info)";

/**
 * The paragraph these scenes carry under the drawing.
 *
 * Deliberately not the kit's `Caption`: that is an SVG `<text>` meant to live
 * inside a 320x200 viewBox, and these run far too long for it. Placed outside the
 * drawing it renders as unstyled body text with every line break welded shut -
 * "the forkstarts the ride" - so it gets a real element instead.
 *
 * Absent in a preview, exactly like `Controls`. A home-page card is the drawing
 * cropped to a band, and this paragraph is three times taller than the band: it
 * used to spill out of the card and sit under the next one, with the art painted
 * over it. The card says the same thing in its own words underneath anyway.
 */
function Note({ children }: { children: ReactNode }) {
  const { bare } = useContext(BareScene);
  if (bare) return null;
  return (
    <p
      className="t-sm"
      style={{ margin: 0, padding: "10px 13px 13px", maxWidth: "none", lineHeight: 1.6, color: "var(--muted-2)" }}
    >
      {children}
    </p>
  );
}

const OIL = [
  { id: "fresh", label: "fresh" },
  { id: "worn", label: "worn thin" },
  { id: "low", label: "low / leaking" },
] as const;

/**
 * A telescopic fork loaded by a bump.
 *
 * The point the scene makes is the difference between the spring and the damper: the
 * spring decides how far the fork sinks, the oil decides whether it stops there or
 * keeps going. Preload moves the *starting* position, which is the thing riders most
 * often expect it to change and does not.
 */
export function ForkDamping({ fault, label, compact }: SceneProps) {
  const initial = {
    preload: fault === "soft" ? 12 : 55,
    bump: fault === "bottomed" ? 85 : 45,
    oil: fault === "leaking" || fault === "worn-oil" ? "low" : "fresh",
    wear: fault === "bushed" ? 80 : 15,
  };
  const [preload, setPreload] = useState(initial.preload);
  const [bump, setBump] = useState(initial.bump);
  const [oil, setOil] = useState<string>(initial.oil);
  const [wear, setWear] = useState(initial.wear);

  // Travel is 100 units of scene space. Sag eats the bottom of the usable band,
  // preload pushes the ride height back up it.
  const rate = 100 - preload * 0.42;
  const sag = clamp(115 / rate, 0.18, 0.92);
  const used = clamp(sag + (bump / 100) * (1 - sag) * 1.18, 0, 1.32);
  const bottomed = used >= 1;
  const damped = oil === "fresh" ? 1 : oil === "worn" ? 0.5 : 0.22;
  // Extra bounces after the hit: an undamped fork keeps going, a damped one settles.
  const cycles = Math.round(clamp((1 - damped) * 7 + 0.6, 1, 7));
  const amp = (bottomed ? 0.2 : 0.13) * (1 - damped * 0.75);
  const ys: number[] = [];
  for (let i = 0; i <= cycles * 2; i += 1) {
    ys.push(amp * Math.sin((i * Math.PI) / 2) * Math.exp(-i * 0.22 * damped * 2.2));
  }
  const values = ys.map((v) => (v * 30).toFixed(1)).join(";");
  const play = (wear / 100) * 7;
  const travelUsed = Math.round(Math.min(used, 1.32) * 100);

  return (
    <>
      <svg viewBox="0 0 320 200" role="img" aria-label={label}>
        {/* travel scale on the left, so "bottomed" is a measured thing not a vibe */}
        <rect x="26" y="30" width="10" height="100" rx="3" fill="var(--well-deep)" stroke={FRAME} />
        <rect
          x="26"
          y={30 + 100 - Math.min(travelUsed, 100)}
          width="10"
          height={Math.min(travelUsed, 100)}
          rx="3"
          fill={bottomed ? DANGER : WARN}
          opacity="0.75"
        />
        <text x="20" y="26" textAnchor="end" fontSize="9.5" fill="var(--muted)">
          top
        </text>
        <text x="20" y="138" textAnchor="end" fontSize="9.5" fill="var(--muted)">
          bottom
        </text>

        {/* frame head tube, fixed */}
        <path d="M150 18 L176 18 L172 62 L154 62 Z" fill={STRUCT} stroke={FRAME} />
        <rect x="146" y="58" width="36" height="12" rx="3" fill={FRAME} />

        <g transform={`translate(0 ${Math.round(sag * 46)})`}>
          {/* fork lowers + stanchions: the moving half */}
          <rect x="152" y="66" width="9" height="52" rx="3" fill={STEEL} />
          <rect x="167" y="66" width="9" height="52" rx="3" fill={STEEL} />
          <rect x="149" y="104" width="15" height="44" rx="4" fill={STRUCT} stroke={FRAME} />
          <rect x="164" y="104" width="15" height="44" rx="4" fill={STRUCT} stroke={FRAME} />
          {/* spring coil, drawn from the exposed length so preload visibly shortens it */}
          <path
            d={Array.from({ length: 7 }, (_, i) => {
              const y = 70 + i * ((96 - sag * 20) / 7);
              return `M153 ${y.toFixed(1)} L175 ${(y + 5).toFixed(1)}`;
            }).join(" ")}
            stroke={VOLT}
            strokeWidth="3"
            opacity="0.8"
          />
          <g transform={`translate(${play} 0)`}>
            <circle cx="164" cy="166" r="26" fill="none" stroke={FRAME} strokeWidth="7" />
            <circle cx="164" cy="166" r="19" fill="var(--well-deep)" stroke={STRUCT} strokeWidth="2" />
            <path d="M164 140 L164 152" stroke={STEEL} strokeWidth="4" />
          </g>
          {/* seal line: where oil escaping shows up as a wet band */}
          <rect
            x="147"
            y="102"
            width="34"
            height={oil === "fresh" ? 3 : 9}
            rx="2"
            fill={oil === "fresh" ? FRAME : WARN}
            opacity={oil === "fresh" ? 0.9 : 0.55}
          />
          {/* rebound oscillation after the hit */}
          <animateTransform
            attributeName="transform"
            type="translate"
            additive="sum"
            values={values}
            dur={`${clamp(0.5 + cycles * 0.16, 0.6, 2.2).toFixed(2)}s`}
            repeatCount="indefinite"
          />
        </g>

        {/* the bump, drawn as a kerb the wheel meets */}
        <path d="M232 178 h58 v-14 h-18 v-16 h-22 v16 h-18 Z" fill={FRAME} opacity="0.85" />
        <text x="261" y="196" textAnchor="middle" fontSize="10" fill="var(--muted)">
          bump size
        </text>

        {bottomed && (
          <>
            <circle cx="164" cy="150" r="34" fill="none" stroke={DANGER} strokeWidth="2" strokeDasharray="5 4">
              <animate attributeName="r" values="30;38;30" dur="1.6s" repeatCount="indefinite" />
              <animate attributeName="opacity" values="0.9;0.15;0.9" dur="1.6s" repeatCount="indefinite" />
            </circle>
          </>
        )}
        <text x="60" y="182" fontSize="11" fill={bottomed ? DANGER : "var(--muted)"}>
          {bottomed ? "hit the stop" : "travel left"}
        </text>
      </svg>

      <Controls compact={compact}>
        <Knob label="preload" value={preload} min={0} max={100} unit="%" accent={VOLT} onChange={setPreload} />
        <Knob label="bump" value={bump} min={5} max={100} unit="%" accent={WARN} onChange={setBump} />
        <Picks label="fork oil" items={OIL} value={oil} onPick={setOil} accent={oil === "fresh" ? VOLT : WARN} />
        <Knob label="bushing wear" value={wear} min={0} max={100} unit="%" accent={wear > 55 ? DANGER : INFO} onChange={setWear} />
        <Readout
          items={[
            { label: "sag", value: `${Math.round(sag * 100)}%`, tone: sag > 0.8 ? "bad" : sag < 0.35 ? "warn" : "ok" },
            {
              label: "travel used",
              value: `${travelUsed}%`,
              tone: bottomed ? "bad" : travelUsed > 80 ? "warn" : "ok",
            },
            {
              label: "bounces after",
              value: damped > 0.8 ? "settles at once" : damped > 0.4 ? "two or three" : "keeps going",
              tone: damped > 0.8 ? "ok" : damped > 0.4 ? "warn" : "bad",
            },
            { label: "side play", value: wear > 55 ? "felt in the bars" : wear > 30 ? "measurable" : "none", tone: wear > 55 ? "bad" : wear > 30 ? "warn" : "ok" },
          ]}
        />
      </Controls>

      <Note>
        {bottomed
          ? "The fork has run out of travel: the wheel is hitting the hydraulic stop and the hit goes into the frame and your hands. Raise the preload first - and if preload is already at the top of its range, the spring is too soft for the load."
          : damped < 0.5
            ? "The spring is doing the work and nothing is controlling it. The fork returns, overshoots, and takes the next bump mid-bounce - which is what packing down feels like."
            : "Preload sets where in the travel the fork starts the ride; the oil sets whether it stops there. Watch the two bars on the left: sag eats the bottom of the band, and the bump spends what is left."}
      </Note>
    </>
  );
}

const PRELOAD = [
  { id: "loose", label: "loose" },
  { id: "set", label: "correctly set" },
  { id: "tight", label: "over-tight" },
] as const;

const RACE = [
  { id: "smooth", label: "smooth races" },
  { id: "dented", label: "dented (brinelled)" },
  { id: "pitted", label: "pitted / gritty" },
] as const;

/**
 * Steering loads through the headset, so this shows the play where it actually is:
 * between the bearing races, at the head tube. Braking is what reveals it, which is
 * why every rider notices it on the lever and not in the bearing.
 */
export function SteeringLoad({ fault, label, compact }: SceneProps) {
  const [preload, setPreload] = useState<string>(fault === "port-dead" || fault === "loose" ? "loose" : "set");
  const [race, setRace] = useState<string>(fault === "worn" ? "dented" : "smooth");
  const [brake, setBrake] = useState(fault === "loose" ? 70 : 45);

  const play = preload === "loose" ? 1 : preload === "tight" ? 0 : 0;
  const notch = race === "dented" ? 1 : race === "pitted" ? 0.6 : 0;
  const swing = (brake / 100) * (play * 6 + (preload === "tight" ? -2 : 0));
  const angle = Math.round(swing + notch * 1.5 * Math.sin(brake / 9));
  const bind = preload === "tight" ? "notchy at straight ahead" : notch > 0.5 ? "a notch you can feel" : "free";

  return (
    <>
      <svg viewBox="0 0 320 200" role="img" aria-label={label}>
        {/* head tube, fixed to the frame */}
        <rect x="130" y="44" width="46" height="96" rx="6" fill={STRUCT} stroke={FRAME} />
        {/* the two bearing races, top and bottom of the head tube */}
        {[54, 128].map((y) => (
          <g key={y}>
            <rect x="124" y={y} width="58" height="10" rx="4" fill={FRAME} />
            <rect
              x="124"
              y={y}
              width="58"
              height="10"
              rx="4"
              fill="none"
              stroke={play || notch ? DANGER : VOLT}
              strokeWidth="2"
              opacity="0.85"
            />
            {Array.from({ length: 6 }, (_, i) => (
              <circle
                key={i}
                cx={130 + i * 9}
                cy={y + 5}
                r={race === "dented" && i === 3 ? 1.6 : 2.4}
                fill={race === "pitted" ? WARN : STEEL}
                opacity={race === "smooth" ? 0.9 : 0.7}
              />
            ))}
          </g>
        ))}
        <text x="192" y="60" fontSize="10" fill="var(--muted)">
          upper race
        </text>
        <text x="192" y="134" fontSize="10" fill="var(--muted)">
          lower race
        </text>

        {/* steer tube + bars + fork, rocking by the play amount */}
        <g transform={`rotate(${angle} 153 100)`}>
          <rect x="147" y="24" width="12" height="130" rx="4" fill={STEEL} />
          <rect x="132" y="16" width="44" height="14" rx="4" fill={FRAME} />
          <path d="M132 24 L96 30 M176 24 L212 30" stroke={STRUCT} strokeWidth="7" strokeLinecap="round" />
          <rect x="147" y="150" width="5" height="34" rx="2" fill={STRUCT} />
          <rect x="159" y="150" width="5" height="34" rx="2" fill={STRUCT} />
          <circle cx="156" cy="186" r="14" fill="none" stroke={FRAME} strokeWidth="6" />
        </g>

        {/* the brake that produces the load */}
        <g opacity={brake / 100}>
          <path d="M226 96 q26 14 0 34" stroke={WARN} strokeWidth="3" fill="none" />
          <path d="M226 96 l8 -6 M226 96 l8 6" stroke={WARN} strokeWidth="2.5" fill="none" />
        </g>
        <text x="236" y="88" fontSize="10" fill={WARN}>
          brake load
        </text>

        {play > 0 && (
          <path d="M104 100 h18 M104 100 l6 -5 M104 100 l6 5 M184 100 h18 M184 100 l-6 -5 M184 100 l-6 5" stroke={DANGER} strokeWidth="2" fill="none">
            <animate attributeName="opacity" values="1;0.25;1" dur="1.2s" repeatCount="indefinite" />
          </path>
        )}
      </svg>

      <Controls compact={compact}>
        <Picks label="headset preload" items={PRELOAD} value={preload} onPick={setPreload} accent={preload === "set" ? VOLT : DANGER} />
        <Picks label="bearing races" items={RACE} value={race} onPick={setRace} accent={race === "smooth" ? VOLT : WARN} />
        <Knob label="braking force" value={brake} min={0} max={100} unit="%" accent={WARN} onChange={setBrake} />
        <Readout
          items={[
            { label: "play under brake", value: play ? "yes - forward and back" : "none", tone: play ? "bad" : "ok" },
            { label: "turn feel", value: bind, tone: bind === "free" ? "ok" : "warn" },
            {
              label: "what you'd hear",
              value: play ? "a knock, every hard brake" : notch > 0.5 ? "a click through the bars" : "nothing",
              tone: play || notch ? "warn" : "ok",
            },
          ]}
        />
      </Controls>

      <Note>
        The front brake loads the fork forward, and if the bearing races aren&apos;t clamped, the
        whole fork rocks in the frame. That is the knock. Dents in the races feel different and
        identical at once: no play, but a notch at straight ahead where the balls have hammered
        into the steel.
      </Note>
    </>
  );
}

/**
 * Bearing play, shown as the cross-section rather than the assembly: a shaft inside
 * a race, with the clearance you can measure by hand.
 */
export function BearingPlay({ fault, label, compact }: SceneProps) {
  const [play, setPlay] = useState(fault === "bushed" || fault === "worn" ? 62 : 12);
  const [load, setLoad] = useState(60);
  const [grease, setGrease] = useState<string>(fault === "corrosion" ? "watered" : "good");

  const gap = (play / 100) * 9;
  const shift = (load / 100) * gap * (grease === "watered" ? 1.15 : 1);
  const rough = grease === "watered" || play > 70;

  return (
    <>
      <svg viewBox="0 0 320 200" role="img" aria-label={label}>
        {/* outer race, fixed */}
        <rect x="60" y="34" width="200" height="18" rx="5" fill={STRUCT} stroke={FRAME} />
        <rect x="60" y="148" width="200" height="18" rx="5" fill={STRUCT} stroke={FRAME} />
        <text x="60" y="28" fontSize="10" fill="var(--muted)">
          outer race, pressed into the housing
        </text>

        {/* shaft, displaced by the play under load */}
        <g transform={`translate(0 ${shift.toFixed(1)})`}>
          <rect x="40" y="88" width="240" height="24" rx="6" fill={STEEL} />
          <rect x="40" y="88" width="240" height="24" rx="6" fill="none" stroke={FRAME} />
          <text x="286" y="104" fontSize="10" fill="var(--muted)">
            shaft
          </text>
        </g>

        {/* balls: the only thing holding the shaft centred */}
        {Array.from({ length: 8 }, (_, i) => {
          const cx = 72 + i * 25;
          const topY = 62 - shift * 0.7;
          const botY = 138 - shift * 0.7;
          return (
            <g key={cx}>
              <circle cx={cx} cy={topY} r="10" fill={rough ? WARN : FRAME} opacity="0.95" />
              <circle cx={cx} cy={botY} r="10" fill={rough ? WARN : FRAME} opacity="0.95" />
              {rough && i % 3 === 0 && <circle cx={cx + 4} cy={topY - 3} r="2" fill={DANGER} opacity="0.8" />}
            </g>
          );
        })}

        {/* the clearance, drawn so it is a number rather than an idea */}
        {gap > 0.5 && (
          <>
            <path d={`M272 62 v${(138 - 62 - 20 - gap * 2).toFixed(1)}`} stroke={DANGER} strokeWidth="1.5" strokeDasharray="3 3" />
            <path d="M268 64 h8 M268 134 h8" stroke={DANGER} strokeWidth="1.5" />
            <text x="292" y="102" fontSize="10.5" fill={DANGER} fontFamily="var(--font-mono)">
              {(gap * 0.08).toFixed(2)}
            </text>
          </>
        )}

        <g transform={`translate(0 ${shift.toFixed(1)})`}>
          <path
            d={`M150 176 q${gap.toFixed(1)} -8 ${(gap * 2).toFixed(1)} 0`}
            stroke={gap > 3 ? DANGER : VOLT}
            strokeWidth="2.5"
            fill="none"
          >
            <animate attributeName="opacity" values="1;0.35;1" dur="1.1s" repeatCount="indefinite" />
          </path>
        </g>
        <text x="150" y="194" textAnchor="middle" fontSize="10" fill="var(--muted)">
          movement you can feel with your hand
        </text>
      </svg>

      <Controls compact={compact}>
        <Knob label="clearance" value={play} min={0} max={100} unit="%" accent={play > 45 ? DANGER : VOLT} onChange={setPlay} />
        <Knob label="load" value={load} min={0} max={100} unit="%" accent={WARN} onChange={setLoad} />
        <Picks
          label="grease"
          items={[
            { id: "good", label: "clean grease" },
            { id: "watered", label: "water in it" },
          ]}
          value={grease}
          onPick={setGrease}
          accent={grease === "good" ? VOLT : DANGER}
        />
        <Readout
          items={[
            { label: "play", value: gap < 1 ? "within spec" : gap < 4 ? "measurable" : "clunky", tone: gap < 1 ? "ok" : gap < 4 ? "warn" : "bad" },
            { label: "noise", value: rough ? "grinding, then knocking" : gap > 4 ? "knock on load" : "silent", tone: rough || gap > 4 ? "bad" : "ok" },
            { label: "what wears next", value: grease === "watered" ? "the races, fast" : gap > 4 ? "the housing bore" : "nothing yet", tone: grease === "watered" || gap > 4 ? "warn" : "ok" },
          ]}
        />
      </Controls>

      <Note>
        A bearing is a shaft held centred by balls rolling in two races. Clearance is what is left
        when those races wear, and load is what makes it knock. Water does the rest: it washes the
        grease out and turns a smooth race into a pitted one, which is why a bearing that has been
        underwater never ends well at the same mileage.
      </Note>
    </>
  );
}

const CODES = [
  { id: "E18", label: "E18" },
  { id: "ErL0", label: "ErL0" },
  { id: "03", label: "03" },
  { id: "6 blinks", label: "6 red blinks" },
] as const;

const STATE = [
  { id: "now", label: "happening right now" },
  { id: "latched", label: "left from earlier" },
  { id: "state", label: "it's a state, not a fault" },
] as const;

/**
 * What a code on a screen actually is.
 *
 * Three separate situations produce the same characters, and only one of them means
 * something is broken. This scene exists so the `/codes` page can make that argument
 * before it lists anything.
 */
export function ErrorCode({ fault, label, compact }: SceneProps) {
  const [code, setCode] = useState<string>(fault === "comms" ? "ErL0" : "E18");
  const [state, setState] = useState<string>(fault === "latched" ? "latched" : "now");
  const [confirmed, setConfirmed] = useState(false);

  const blink = code.includes("blink");
  const real = state === "now";
  const tone = real ? DANGER : state === "latched" ? WARN : INFO;

  return (
    <>
      <svg viewBox="0 0 320 200" role="img" aria-label={label}>
        {/* the display */}
        <rect x="72" y="34" width="176" height="94" rx="12" fill="var(--well-deep)" stroke={FRAME} strokeWidth="2" />
        <rect x="84" y="46" width="152" height="70" rx="8" fill="#04080a" stroke={tone} strokeWidth="1.5" opacity="0.9" />
        {blink ? (
          <g>
            {Array.from({ length: 6 }, (_, i) => (
              <circle key={i} cx={110 + i * 21} cy="81" r="7" fill={DANGER} opacity="0.25">
                <animate attributeName="opacity" values="0.2;1;0.2" dur="1.4s" begin={`${i * 0.12}s`} repeatCount="indefinite" />
              </circle>
            ))}
            <text x="160" y="110" textAnchor="middle" fontSize="10.5" fill="var(--muted)">
            red, 6 times
            </text>
          </g>
        ) : (
          <>
            <text
              x="160"
              y="92"
              textAnchor="middle"
              fontSize="34"
              fontFamily="var(--font-mono)"
              fontWeight="700"
              fill={tone}
              letterSpacing="2"
            >
              {code}
            </text>
            <rect x="92" y="52" width="46" height="9" rx="2" fill={tone} opacity="0.22" />
            <text x="115" y="59.5" textAnchor="middle" fontSize="7" fill={tone}>
              FAULT
            </text>
          </>
        )}

        {/* where it came from */}
        <path d="M160 128 v16" stroke={FRAME} strokeWidth="2" />
        <rect x="118" y="144" width="84" height="26" rx="6" fill={STRUCT} stroke={FRAME} />
        <text x="160" y="161" textAnchor="middle" fontSize="10" fill="var(--text-2)">
          controller
        </text>
        <path d="M118 157 H70 V96 H72" stroke={WARN} strokeWidth="1.5" strokeDasharray="4 3" fill="none" opacity="0.7" />
        <text x="24" y="120" fontSize="9.5" fill="var(--muted)">
          one wire
        </text>

        <text x="160" y="190" textAnchor="middle" fontSize="10.5" fill={tone}>
          {real
            ? "the fault is present - go and find it"
            : state === "latched"
              ? "a memory of a fault - clear it, then see if it returns"
              : "a normal condition the screen is reporting like a fault"}
        </text>
      </svg>

      <Controls compact={compact}>
        <Picks label="what you see" items={CODES} value={code} onPick={setCode} accent={tone} />
        <Picks label="situation" items={STATE} value={state} onPick={setState} accent={tone} />
        <Picks
          label="is the meaning sourced?"
          items={[
            { id: "no", label: "not yet" },
            { id: "yes", label: "vendor table or bench" },
          ]}
          value={confirmed ? "yes" : "no"}
          onPick={(v) => setConfirmed(v === "yes")}
          accent={confirmed ? VOLT : WARN}
        />
        <Readout
          items={[
            {
              label: "next move",
              value: real ? "run the matching test" : state === "latched" ? "clear and re-ride" : "no repair needed",
              tone: real ? "warn" : "ok",
            },
            {
              label: "what we can tell you",
              value: confirmed ? "the code's meaning" : "the mechanism to test, not the meaning",
              tone: confirmed ? "ok" : "warn",
            },
          ]}
        />
      </Controls>
    </>
  );
}
