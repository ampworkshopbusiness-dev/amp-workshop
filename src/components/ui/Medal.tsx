import { useId, type CSSProperties, type ReactNode } from "react";
import { BAND_COLORS, METALS, levelBand, type Band } from "../../config/progress";
import { copy } from "../../data/copy";

/** The color of a badge tier, 1 to 7. 0 is not earned yet. */
export const tierColor = (tier: number): string => BAND_COLORS[tier - 1] ?? "#5b6675";

/** The color of a band: a place on the ladder, or a podium metal. */
export const bandColor = (at: Band): string => (typeof at === "number" ? BAND_COLORS[at] : METALS[at]);

/** A number in the color of its band. The podium and the top bands catch the light; the last is black with a rainbow. */
export function Rk({ at, children }: { at: Band; children: ReactNode }) {
  return (
    <b className="rk" data-band={at} style={{ "--tier": bandColor(at) } as CSSProperties}>
      {children}
    </b>
  );
}

/** A ring of points around 32, 50: a coin edge, a star or a sunburst. */
const burst = (n: number, out: number, dip: number, cx = 32, cy = 50): string =>
  `M${Array.from({ length: n * 2 }, (_, i) => {
    const [a, r] = [(i * Math.PI) / n - Math.PI / 2, i % 2 ? dip : out];
    return `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
  }).join("L")}Z`;
/** The harder the tier, the sharper the medal. */
const EDGE = [burst(32, 25, 25), burst(32, 25.5, 25.5), burst(24, 26.6, 24.8), burst(8, 28, 25), burst(12, 29, 24), burst(16, 30, 23.5), burst(10, 31.5, 22), burst(14, 31.5, 22.5)];
const STAR = (x: number) => burst(5, 4.2, 1.9, x, 73);
const RAINBOW = ["#ff3b6b", "#ffb02e", "#f4ff5a", "#3ddc84", "#22d3ff", "#8a5bff", "#ff4fd8"];

/** A medal on a ribbon. Small ones, beside a name, leave the ribbon off. */
export function Medal({ glyph, tier, size = 44, label }: { glyph: string; tier: number; size?: number; label: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const small = size < 26;
  const stars = Math.max(0, tier - 4);
  return (
    <svg className="medal" viewBox={small ? "0 18 64 64" : "0 0 64 80"} width={size} height={small ? size : size * 1.25} role="img" aria-label={label} data-tier={tier} style={{ "--tier": tierColor(tier) } as CSSProperties}>
      <defs>
        <linearGradient id={`${id}m`} x1="0" y1="0" x2="1" y2="1">
          <stop className="m-hi" offset="0" />
          <stop className="m-mid" offset="0.38" />
          <stop className="m-lo" offset="0.62" />
          <stop className="m-mid" offset="0.8" />
          <stop className="m-hi" offset="1" />
        </linearGradient>
        <linearGradient id={`${id}h`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" />
          <stop className="m-pic" offset="1" />
        </linearGradient>
        <radialGradient id={`${id}f`} cx="0.38" cy="0.28" r="0.9">
          <stop className="m-face" offset="0" />
          <stop className="m-deep" offset="1" />
        </radialGradient>
        {tier > 4 ? (
          <>
            <linearGradient id={`${id}r`}>
              {RAINBOW.map((color, i) => (
                <stop key={color} offset={i / 6} stopColor={color} />
              ))}
            </linearGradient>
            <linearGradient id={`${id}g`}>
              <stop offset="0" stopColor="#fff" stopOpacity="0" />
              <stop offset="0.5" stopColor="#fff" stopOpacity="0.95" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <clipPath id={`${id}c`}>
              <path d={EDGE[tier]} />
            </clipPath>
          </>
        ) : null}
      </defs>
      {small ? null : (
        <g className="medal-ribbon">
          <path d="M12 0h15l12 30-13 7z" />
          <path className="is-over" d="M52 0H37L25 30l13 7z" />
          <path className="is-line" d="M19.5 0l13 33M44.5 0l-13 33" style={tier === 7 ? { stroke: `url(#${id}r)` } : undefined} />
        </g>
      )}
      <path className="medal-rim" d={EDGE[tier]} fill={`url(#${id}m)`} style={tier === 7 ? { stroke: `url(#${id}r)` } : undefined} />
      <circle className="medal-face" cx="32" cy="50" r="18.5" fill={`url(#${id}f)`} />
      <circle className="medal-beads" cx="32" cy="50" r="16.6" />
      {/* Struck into the metal: a shadow under it, then the raised picture. */}
      {[0.9, 0].map((down) => (
        <path key={down} className={`medal-glyph${glyph[0] === "S" ? " is-solid" : ""}${down ? " is-under" : ""}`} d={glyph.replace(/^S/, "")} transform={`translate(19.6 ${37.6 + down}) scale(1.03)`} fill={`url(#${id}h)`} />
      ))}
      {Array.from({ length: stars }, (_, i) => (
        <path key={i} className="medal-star" d={STAR(32 + (i - (stars - 1) / 2) * 9)} />
      ))}
      {tier > 4 ? (
        <g clipPath={`url(#${id}c)`}>
          {tier === 7 ? <rect className="medal-glint is-rainbow" x="-46" y="10" width="42" height="80" fill={`url(#${id}r)`} /> : null}
          <rect className="medal-glint" x="-24" y="10" width="16" height="80" fill={`url(#${id}g)`} />
        </g>
      ) : null}
    </svg>
  );
}

const hex = (r: number): string =>
  `M${Array.from({ length: 6 }, (_, i) => {
    const a = (i * Math.PI) / 3 - Math.PI / 2;
    return `${(48 + r * Math.cos(a)).toFixed(2)} ${(44 + r * Math.sin(a)).toFixed(2)}`;
  }).join("L")}Z`;

/** A level as an emblem in its range's color. The outline fills up towards the next level, and higher ranges grow wings. */
export function LevelMark({ level, part, size = 88 }: { level: number; /** How far into the level, 0 to 1. */ part: number; size?: number }) {
  const at = levelBand(level);
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const c = copy.ranking.profile;
  return (
    <svg className="lvm" viewBox="0 0 96 88" width={size * 1.09} height={size} role="img" aria-label={`${c.level} ${level}, ${c.tiers[at]}`} data-band={at} style={{ "--tier": BAND_COLORS[at] } as CSSProperties}>
      <defs>
        <linearGradient id={`${id}p`} x1="0" y1="0" x2="0.6" y2="1">
          <stop className="m-face" offset="0" />
          <stop className="m-deep" offset="1" />
        </linearGradient>
        {at > 3 ? (
          <>
            <linearGradient id={`${id}r`}>
              {(at === 6 ? RAINBOW : ["#ffffff00", "#fffffff2", "#ffffff00"]).map((color, i, all) => (
                <stop key={i} offset={i / (all.length - 1)} stopColor={color} />
              ))}
            </linearGradient>
            <clipPath id={`${id}c`}>
              <path d={hex(41)} />
            </clipPath>
          </>
        ) : null}
      </defs>
      {Array.from({ length: Math.min(3, Math.max(0, at - 1)) }, (_, i) => (
        <path key={i} className="lvm-wing" d={`M${9 - i * 3} ${32 + i * 11}l-${7 - i} ${5}l${10 - i} 7M${87 + i * 3} ${32 + i * 11}l${7 - i} ${5}l-${10 - i} 7`} />
      ))}
      <path className="lvm-track" d={hex(39)} />
      <path className="lvm-plate" d={hex(34)} fill={`url(#${id}p)`} />
      {at > 3 ? (
        <g clipPath={`url(#${id}c)`}>
          <rect className={`medal-glint${at === 6 ? " is-rainbow" : ""}`} x="-40" y="-6" width={at === 6 ? 44 : 24} height="100" fill={`url(#${id}r)`} />
        </g>
      ) : null}
      <path className="lvm-fill" d={hex(39)} pathLength="1" strokeDasharray={`${Math.max(0, Math.min(1, part))} 1`} style={at === 6 ? { stroke: `url(#${id}r)` } : undefined} />
      <text className="lvm-word" x="48" y="30" textAnchor="middle">
        {c.level}
      </text>
      <text className="lvm-num" x="48" y="59" textAnchor="middle" fontSize={level > 99 ? 26 : 32}>
        {level}
      </text>
    </svg>
  );
}
