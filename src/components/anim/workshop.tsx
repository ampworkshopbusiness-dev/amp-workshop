import type { SceneProps } from "./types";

const FRAME = "var(--line-strong)";
const STRUCT = "var(--art-2)";
const STEEL = "var(--art-3)";
const ACCENT = "var(--accent)";

/**
 * The build lab's drawing: both hands on a socket on the axle nut, one stroke, click,
 * back again, forever.
 *
 * The stroke is the whole joke of a ratchet, so the timing follows it: a slow build, the
 * wrench giving and swinging through, a beat at the end of the travel, then a fast return
 * that does not turn anything. One 1.8s period, and the frame at the end is the frame at
 * the start.
 *
 * The wrench turns with `animateTransform` about the axle; the arms are paths whose `d` is
 * animated between the same two poses on the same clock, so the hands stay on the handle
 * instead of sliding off it. The hands themselves live inside the turning group, because
 * that is where hands on a wrench actually are.
 *
 * What is on the floor is as much the subject as what is on the axle: the bike is partway
 * through being built, so the disc, the sprocket, the chain and the panel are lying around
 * waiting. That is also why the machine itself stops at the swingarm - a seat post drawn
 * into thin air read as a broken bike, and an incomplete one is the truth.
 */
const DUR = "1.8s";
const KEYS = "0;0.06;0.55;0.62;0.85;1";
/** Rest, build, the swing, hold at full travel, return, rest. Six stops, five legs. */
const SPLINES = "0.4 0 0.6 1; 0.55 0.05 0.3 1; 0 0 1 1; 0.4 0 0.6 1; 0 0 1 1";
const AXLE = "150 141";
/**
 * The hip sits at the top of the tyre, so the torso rises the full height of the wheel and the
 * figure reads as working on the machine rather than standing next to it. The legs are folded
 * under that - a crouch, which is two bent lines, rather than a seated figure, which needs a
 * seat to sit on.
 */
const HIP = "78 112";

const stroke = (deg: number, pivot: string) => `${deg} ${pivot}`;

/* Both arms run shoulder -> elbow -> hand, and the hand ends on a grip circle that lives inside
   the turning group. So the pulled pose is that grip rotated -12 degrees about the axle, with the
   shoulder moved to where the leaning torso actually puts it. Each arm keeps the same total length
   between the two poses - only the elbow straightens - otherwise the limb stretches and the figure
   reads as rubber rather than as pulling. -12 degrees is as far as a shoulder at this height can
   reach without that happening. */
const ARM_NEAR = "M96 66 L119 84 L112 112";
const ARM_NEAR_PULLED = "M92 65 L103 91 L107 120";
const ARM_FAR = "M96 66 L122 86 L120 118";
const ARM_FAR_PULLED = "M92 65 L107 94 L116 125";

/** Hold a pose for the first two stops, swing, hold, then come back. */
const pose = (a: string, b: string) => [a, a, b, b, a, a].join(";");
const angles = (a: number, b: number, pivot: string) =>
  pose(stroke(a, pivot), stroke(b, pivot));

export function AxleSocket({ label }: SceneProps) {
  return (
    <svg viewBox="0 0 320 200" role="img" aria-label={label} data-scene="1" focusable="false">
      <title>{label}</title>

      <path d="M0 175 H320" stroke={FRAME} strokeWidth="1.6" />
      <ellipse cx="150" cy="178" rx="86" ry="5" fill="rgb(0 0 0 / 0.4)" />

      {/* What the bike is not yet: the parts that would make it a bike, lying around on
          the floor of the box. A swingarm with nothing bolted to it used to have a seat
          post and a shock drawn on top anyway, and it read as a broken machine rather
          than a job in progress. Scattered parts say the same thing honestly - this is a
          build somebody is in the middle of. Everything here sits on the floor line, so
          each piece touches 175 and none of them float. */}
      <g>
        {/* a side panel, still leaning against nothing */}
        <path d="M46 150 Q58 145 63 156 L58 172 Q47 170 43 160 Z" fill={STRUCT} stroke={STEEL} strokeWidth="1.4" />
        {/* the drive chain, coiled where it came off */}
        <ellipse cx="34" cy="168" rx="22" ry="7" fill="none" stroke={STEEL} strokeWidth="3" strokeDasharray="3.4 2.6" />
        <ellipse cx="34" cy="170" rx="12" ry="4" fill="none" stroke={STEEL} strokeWidth="2.4" strokeDasharray="3 2.4" opacity="0.7" />
        {/* a socket and its extension bar */}
        <path d="M20 172 H46" stroke={STEEL} strokeWidth="4.5" strokeLinecap="round" fill="none" />
        <path d="M17 169 L23 169 L23 175 L17 175 Z" fill={STRUCT} stroke={FRAME} strokeWidth="1" />
        {/* the brake disc, off the hub, edge-on */}
        <ellipse cx="234" cy="164" rx="20" ry="11" fill="none" stroke={STEEL} strokeWidth="3" />
        <ellipse cx="234" cy="164" rx="20" ry="11" fill="none" stroke={STRUCT} strokeWidth="3" strokeDasharray="4 4" opacity="0.8" />
        <circle cx="234" cy="164" r="4.5" fill="var(--well-deep)" stroke={STRUCT} strokeWidth="1.4" />
        {/* the rear sprocket, flat on the boards */}
        <ellipse cx="276" cy="168" rx="14" ry="6.5" fill="none" stroke={STEEL} strokeWidth="3" strokeDasharray="2.4 2.4" />
        <ellipse cx="276" cy="168" rx="5" ry="2.4" fill="none" stroke={STRUCT} strokeWidth="1.6" />
        {/* the loose hardware: three bolts and a washer */}
        {[258, 266, 292].map((x) => (
          <path key={x} d={`M${x} 170 L${x + 4} 170 L${x + 5} 173 L${x + 2} 175 L${x - 1} 173 Z`} fill={STEEL} opacity="0.85" />
        ))}
        <ellipse cx="302" cy="171" rx="7" ry="3" fill="none" stroke={STRUCT} strokeWidth="2" />
        {/* the tire lever, dropped across the floor */}
        <path d="M196 173 Q212 169 226 172" stroke={STRUCT} strokeWidth="4" strokeLinecap="round" fill="none" />
        {/* each piece sits in its own small shadow, which is what keeps them on the floor */}
        {[
          [34, 176, 24],
          [234, 176, 21],
          [276, 176, 15],
          [52, 174, 12],
        ].map(([x, y, rx]) => (
          <ellipse key={x} cx={x} cy={y} rx={rx} ry="3" fill="rgb(0 0 0 / 0.35)" />
        ))}
      </g>

      {/* the swingarm, and nothing bolted to it yet - that is the point of the drawing */}
      <path d="M150 141 L212 134" stroke={STRUCT} strokeWidth="6" strokeLinecap="round" fill="none" />
      <circle cx="212" cy="134" r="4" fill="var(--well-deep)" stroke={STEEL} strokeWidth="1.6" />

      {/* the wheel being worked on: knobby, spoked, still on the ground */}
      <circle cx="150" cy="141" r="30" fill="none" stroke={STEEL} strokeWidth="7" />
      <circle cx="150" cy="141" r="30" fill="none" stroke={STRUCT} strokeWidth="7" strokeDasharray="11.8 11.8" />
      <circle cx="150" cy="141" r="23" fill="none" stroke={STRUCT} strokeWidth="1.6" />
      {[0, 60, 120].map((a) => {
        const r = (a * Math.PI) / 180;
        const dx = Math.cos(r);
        const dy = Math.sin(r);
        return (
          <line
            key={a}
            x1={150 - dx * 21}
            y1={141 - dy * 21}
            x2={150 + dx * 21}
            y2={141 + dy * 21}
            stroke={STEEL}
            strokeWidth="1.6"
          />
        );
      })}
      <circle cx="150" cy="141" r="14" fill="var(--well-deep)" stroke={STRUCT} strokeWidth="1.6" />

      {/* the far arm and leg sit behind the near ones */}
      <path d="M78 112 L100 132 L90 170" stroke={ACCENT} strokeWidth="8" fill="none" strokeLinecap="round" strokeLinejoin="round" opacity="0.72" />
      <path d="M86 172 H100" stroke={ACCENT} strokeWidth="5.5" strokeLinecap="round" opacity="0.72" />
      <path
        d={ARM_FAR}
        stroke={ACCENT}
        strokeWidth="6"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.72"
      >
        <animate attributeName="d" values={pose(ARM_FAR, ARM_FAR_PULLED)} keyTimes={KEYS} calcMode="spline" keySplines={SPLINES} dur={DUR} repeatCount="indefinite" />
      </path>

      {/* the wrench: socket over the nut, handle up to the hands, all of it turning together */}
      <g>
        <animateTransform attributeName="transform" type="rotate" values={angles(0, -12, AXLE)} keyTimes={KEYS} calcMode="spline" keySplines={SPLINES} dur={DUR} repeatCount="indefinite" />
        <path d="M156.5 141 L153.3 146.6 L146.8 146.6 L143.5 141 L146.8 135.4 L153.3 135.4 Z" fill={STEEL} stroke={FRAME} strokeWidth="1" />
        <circle cx="150" cy="141" r="11" fill="none" stroke={STEEL} strokeWidth="3.4" />
        <path d="M151.8 138.6 L114.4 108.8 L109.6 115.2 L148.2 143.4 Z" fill={STEEL} stroke={FRAME} strokeWidth="1" />
        <path d="M118 116 L110 110" stroke={FRAME} strokeWidth="7" strokeLinecap="round" />
        <circle cx="112" cy="112" r="5.5" fill={ACCENT} />
        <circle cx="120" cy="118" r="5" fill={ACCENT} opacity="0.75" />
      </g>

      {/* the click, at the end of the travel */}
      <circle cx="150" cy="141" r="15" fill="none" stroke={ACCENT} strokeWidth="2">
        <animate attributeName="r" values="14;14;16;19;14;14" keyTimes={KEYS} dur={DUR} repeatCount="indefinite" />
        <animate attributeName="opacity" values="0;0;0.85;0.4;0;0" keyTimes={KEYS} dur={DUR} repeatCount="indefinite" />
      </circle>

      {/* the rider: crouched over the nut, weight forward, shoulders rocking into the pull */}
      <path d="M78 112 L98 138 L78 170" stroke={ACCENT} strokeWidth="9" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M72 172 H86" stroke={ACCENT} strokeWidth="6" strokeLinecap="round" />
      <g>
        <animateTransform attributeName="transform" type="rotate" values={angles(0, -5, HIP)} keyTimes={KEYS} calcMode="spline" keySplines={SPLINES} dur={DUR} repeatCount="indefinite" />
        <path d="M78 112 L96 66" stroke={ACCENT} strokeWidth="13" strokeLinecap="round" />
        <path d="M96 66 L101 57" stroke={ACCENT} strokeWidth="7" strokeLinecap="round" />
        <circle cx="104" cy="45" r="12" fill={ACCENT} />
      </g>
      <path d={ARM_NEAR} stroke={ACCENT} strokeWidth="6.5" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <animate attributeName="d" values={pose(ARM_NEAR, ARM_NEAR_PULLED)} keyTimes={KEYS} calcMode="spline" keySplines={SPLINES} dur={DUR} repeatCount="indefinite" />
      </path>
    </svg>
  );
}
