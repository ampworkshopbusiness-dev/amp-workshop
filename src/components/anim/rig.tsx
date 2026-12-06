import type { SceneProps } from "./types";

const FRAME = "var(--line-strong)";
const STRUCT = "var(--art-2)";
const STEEL = "var(--art-3)";
const VOLT = "var(--volt)";
const CYAN = "var(--cyan)";

/**
 * Pack tint by nominal volts, so the color carries the one fact a builder must not miss:
 * how much voltage is riding along with the energy.
 */
export function packTint(volts: number): string {
  if (volts <= 48) return "var(--info)";
  if (volts <= 60) return CYAN;
  if (volts <= 76) return VOLT;
  return "var(--warn)";
}

/**
 * One bounce of the suspension. Travel in millimetres becomes drop in drawing units,
 * capped so a 200 mm fork still leaves the bike inside the box.
 */
const BOUNCE = "2.6s";
const KEYS = "0;0.22;0.42;0.62;1";
const SPLINES = "0.3 0 0.6 1; 0.4 0 0.5 1; 0.4 0 0.6 1; 0 0 1 1";

/** The 26-inch wheel that every entry in the tire list is measured against. */
const REF_R = 44;
const REF_D = 26.2;

/**
 * What the build lab draws, from the parts on the list.
 *
 * Every dimension here is a picked number, which is the point: the wheel is the tire you
 * chose, the box is the pack you chose, the glow is the motor you chose, and the amount
 * the frame drops onto the wheels is the travel you chose. Nothing in the drawing is
 * decoration for its own sake, so when a pick changes the picture has to change with it.
 *
 * The colors are a legend rather than an aesthetic. Five chips under the drawing name
 * what each one stands for, and the pack's tint is its *volts*, not its quality - a
 * 96V pack is not a better pack, it is a more dangerous one.
 *
 * The bounce is one 2.6s cycle: the frame drops onto the wheels by the picked travel,
 * recovers partway, drops again, and returns to exactly the frame it started from.
 */
export function BuildRig({ label, rig }: SceneProps) {
  const r = rig;
  const wheelR = r ? Math.max(30, Math.min(52, (r.tireDiameterIn / REF_D) * REF_R)) : REF_R;
  const ground = 182;
  const rearAxle = { x: 86, y: ground - wheelR };
  const frontAxle = { x: 244, y: ground - wheelR };
  /* Travel in mm, in drawing units: 200 mm of fork takes the frame about 13 units down. */
  const drop = r ? Math.min(13, (r.travelMm / 200) * 13) : 0;
  const rearDrop = r ? Math.min(11, (r.rearTravelMm / 200) * 11) : 0;
  const bounce = drop > 0 || rearDrop > 0;
  /* The box: width from watt-hours, so a 500Wh pack is visibly smaller than a 2.5 kWh one. */
  const packW = r ? Math.max(15, Math.min(52, 12 + Math.sqrt(Math.max(0, r.wattHours)) / 3.2)) : 24;
  const packTone = r ? packTint(r.volts) : CYAN;
  /* The hub: opacity and radius both from the rating, because a bigger motor is a hotter one. */
  const hubGlow = r ? Math.max(0.22, Math.min(0.95, r.motorWatts / 9000)) : 0.3;
  const hubR = r ? Math.max(9, Math.min(17, 8 + r.motorWatts / 900)) : 11;

  const seatTop = { x: 138, y: rearAxle.y - 52 };
  const headTop = { x: frontAxle.x - 30, y: frontAxle.y - 62 };

  return (
    <svg viewBox="0 0 320 200" role="img" aria-label={label}>
      <title>{label}</title>
      <path d={`M0 ${ground} H320`} stroke={FRAME} strokeWidth="1.6" />
      <ellipse cx={(rearAxle.x + frontAxle.x) / 2} cy={ground + 4} rx={wheelR * 3.1} ry="5" fill="rgb(0 0 0 / 0.35)" />

      {/* wheels: the picked tire's diameter, knobby in proportion to how wide it looks */}
      {[rearAxle, frontAxle].map((a, i) => (
        <g key={i} className="vw-spin" style={{ animationDuration: `${1 + i * 0.28}s` }}>
          <circle cx={a.x} cy={a.y} r={wheelR} fill="none" stroke={STEEL} strokeWidth={i === 0 ? 8 : 7} />
          <circle cx={a.x} cy={a.y} r={wheelR} fill="none" stroke={STRUCT} strokeWidth={i === 0 ? 8 : 7} strokeDasharray={`${wheelR * 0.42} ${wheelR * 0.42}`} />
          <circle cx={a.x} cy={a.y} r={wheelR - 7} fill="none" stroke={STRUCT} strokeWidth="1.6" />
          {[0, 60, 120].map((deg) => {
            const rad = (deg * Math.PI) / 180;
            return (
              <line
                key={deg}
                x1={a.x - Math.cos(rad) * (wheelR - 9)}
                y1={a.y - Math.sin(rad) * (wheelR - 9)}
                x2={a.x + Math.cos(rad) * (wheelR - 9)}
                y2={a.y + Math.sin(rad) * (wheelR - 9)}
                stroke={STRUCT}
                strokeWidth="1.4"
                opacity="0.8"
              />
            );
          })}
        </g>
      ))}

      {/*
        The sprung mass: frame, battery, bars and the fork's uppers. It drops onto the
        wheels by the travel that was picked, which is why the whole group carries the
        animation instead of each part bouncing on its own clock.
      */}
      <g>
        {bounce && (
          <animateTransform
            attributeName="transform"
            type="translate"
            values={`0 0; 0 ${drop.toFixed(1)}; 0 ${(drop * 0.35).toFixed(1)}; 0 ${drop.toFixed(1)}; 0 0`}
            keyTimes={KEYS}
            calcMode="spline"
            keySplines={SPLINES}
            dur={BOUNCE}
            repeatCount="indefinite"
          />
        )}

        {/* the frame: down tube, top tube, seat tube, chainstay to the drive axle */}
        <path
          d={`M${rearAxle.x} ${rearAxle.y} L${seatTop.x - 6} ${seatTop.y} L${headTop.x + 4} ${headTop.y + 4}`}
          stroke={FRAME}
          strokeWidth="4.5"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={`M${seatTop.x - 6} ${seatTop.y} L${rearAxle.x + 30} ${rearAxle.y - 4} L${rearAxle.x} ${rearAxle.y}`}
          stroke={FRAME}
          strokeWidth="3.6"
          fill="none"
          strokeLinejoin="round"
        />
        <path
          d={`M${seatTop.x - 2} ${seatTop.y + 2} L${rearAxle.x + 44} ${rearAxle.y + 12}`}
          stroke={FRAME}
          strokeWidth="4"
          fill="none"
          strokeLinecap="round"
        />
        {/* the steering head down to the fork uppers, which is what shortens as the fork compresses */}
        <path
          d={`M${headTop.x + 4} ${headTop.y + 4} L${frontAxle.x - 2} ${frontAxle.y - wheelR * 0.42}`}
          stroke={STRUCT}
          strokeWidth="6"
          strokeLinecap="round"
          fill="none"
        />
        <path d={`M${headTop.x - 12} ${headTop.y - 4} q16 -8 30 -1`} stroke={STRUCT} strokeWidth="4" fill="none" strokeLinecap="round" />
        <path d={`M${seatTop.x - 12} ${seatTop.y - 2} q10 -7 20 -2 q6 3 -2 6 l-14 1 z`} fill={STRUCT} stroke={FRAME} strokeWidth="1.2" />

        {/* the pack, sized by watt-hours and tinted by volts */}
        <rect
          x={rearAxle.x + 42}
          y={rearAxle.y - 26}
          width={packW}
          height="20"
          rx="4"
          fill={`color-mix(in oklab, ${packTone} 30%, var(--well-deep))`}
          stroke={packTone}
          strokeWidth="1.8"
        />
        <path
          d={`M${rearAxle.x + 46} ${rearAxle.y - 21} h${Math.max(6, packW - 9)}`}
          stroke={packTone}
          strokeWidth="2"
          opacity="0.45"
          strokeLinecap="round"
        />

        {/* the rear end: a triangle and a shock only on a frame that actually has them */}
        {r?.rearShock && (
          <g>
            <animateTransform
              attributeName="transform"
              type="translate"
              values={`0 ${(-rearDrop).toFixed(1)}; 0 0; ${(-rearDrop * 0.5).toFixed(1)} 0; 0 0; 0 ${(-rearDrop).toFixed(1)}`}
              keyTimes={KEYS}
              calcMode="spline"
              keySplines={SPLINES}
              dur={BOUNCE}
              repeatCount="indefinite"
            />
            <path
              d={`M${rearAxle.x} ${rearAxle.y} L${seatTop.x - 20} ${seatTop.y + 16} L${rearAxle.x + 44} ${rearAxle.y + 12}`}
              stroke={FRAME}
              strokeWidth="3.4"
              fill="none"
              strokeLinejoin="round"
            />
            <path
              d={`M${seatTop.x - 22} ${seatTop.y + 14} L${rearAxle.x + 20} ${rearAxle.y + 2}`}
              stroke={CYAN}
              strokeWidth="5"
              strokeLinecap="round"
              fill="none"
            />
          </g>
        )}
      </g>

      {/* the fork lowers stay with the wheel, so the travel reads as the body moving, not the tire */}
      <path
        d={`M${frontAxle.x - 3} ${frontAxle.y - wheelR * 0.66} L${frontAxle.x} ${frontAxle.y}`}
        stroke={CYAN}
        strokeWidth="6"
        strokeLinecap="round"
        fill="none"
      />
      {bounce && (
        <circle cx={frontAxle.x - 2} cy={frontAxle.y - wheelR * 0.55} r="3.4" fill="none" stroke={CYAN} strokeWidth="1.6" opacity="0.7">
          <animate
            attributeName="cy"
            values={`${(frontAxle.y - wheelR * 0.55 - drop).toFixed(1)};${(frontAxle.y - wheelR * 0.55).toFixed(1)};${(frontAxle.y - wheelR * 0.55 - drop * 0.6).toFixed(1)};${(frontAxle.y - wheelR * 0.55).toFixed(1)};${(frontAxle.y - wheelR * 0.55 - drop).toFixed(1)}`}
            keyTimes={KEYS}
            calcMode="spline"
            keySplines={SPLINES}
            dur={BOUNCE}
            repeatCount="indefinite"
          />
        </circle>
      )}

      {/* the drive hub: a glow whose size and heat both come from the motor's rating */}
      <circle cx={rearAxle.x} cy={rearAxle.y} r={hubR + 7} fill={VOLT} opacity={hubGlow * 0.22} />
      <circle cx={rearAxle.x} cy={rearAxle.y} r={hubR} fill="var(--well-deep)" stroke={VOLT} strokeWidth="2.6" opacity={0.5 + hubGlow * 0.5}>
        {hubGlow > 0.55 && (
          <animate attributeName="stroke-width" values="2.6;4.2;2.6" dur="1.7s" repeatCount="indefinite" calcMode="spline" keySplines="0.4 0 0.6 1; 0.4 0 0.6 1" />
        )}
      </circle>
      <circle cx={rearAxle.x} cy={rearAxle.y} r="3.2" fill={VOLT} />
      <circle cx={frontAxle.x} cy={frontAxle.y} r="3.2" fill={STEEL} />
    </svg>
  );
}
