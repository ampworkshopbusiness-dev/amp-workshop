type Pt = [number, number];
const path = (pts: Pt[]) => `M${pts.map((p) => p.map((n) => n.toFixed(1)).join(" ")).join("L")}Z`;
const star = (points: number, out: number, inner: number) =>
  path(Array.from({ length: points * 2 }, (_, i) => [20 + (i % 2 ? inner : out) * Math.sin((i * Math.PI) / points), 20 - (i % 2 ? inner : out) * Math.cos((i * Math.PI) / points)]));

export interface Mark {
  d: string;
  hue: string;
}
/** A boss's own sticker, in the order of `copy.labs.builder.boss.names`. On a 40 by 40 grid. */
export const BOSS_MARKS: Mark[] = [
  /* Eclipse, Havoc, Glacier, Voltage, Midas, Phantom, Inferno. */
  { d: "M25 9.5a11.5 11.5 0 1 0 5.5 15.5A9.5 9.5 0 1 1 25 9.5Z", hue: "#d98cff" },
  { d: star(9, 13, 6), hue: "#ff5a4a" },
  { d: star(6, 13, 3.6), hue: "#8fdcff" },
  { d: "M23 6L11 22h7.5L16 34l13-17h-8Z", hue: "#d4ff4a" },
  { d: "M8.5 28.500V14l6 5L20 9.500l5.5 9.5 6-5v14.500Z", hue: "#ffcf4a" },
  { d: "M10 31V18.500a10 10 0 0 1 20 0V31l-3.3-2.800L23.3 31 20 28.2 16.7 31l-3.4-2.800ZM14 18a2.2 2.6 0 1 0 4.4 0a2.2 2.6 0 1 0-4.4 0ZM21.6 18a2.2 2.6 0 1 0 4.4 0a2.2 2.6 0 1 0-4.4 0Z", hue: "#b9c6ff" },
  { d: "M20.5 6.500c1.5 6.5 8.5 8.5 8.5 16.500a9 9 0 0 1-18 0c0-4.5 2.5-6.5 4.3-9 .2 3 1.2 4.4 2.9 5.200C19 15.5 18.3 11 20.5 6.500Z", hue: "#ff8a3c" },
];
/** The six computer riders, in the order of `RIDERS`: wall, brake disc, wave, corner, rocket, dice. */
export const RIDER_MARKS: Mark[] = [
  { d: "M9 11h10v5H9ZM21 11h10v5H21ZM9 24h10v5H9ZM21 24h10v5H21ZM9 17.500h4.500v5H9ZM15.5 17.500h9v5h-9ZM26.5 17.500H31v5h-4.500Z", hue: "#ffb45e" },
  { d: "M20 8a12 12 0 1 0 0 24a12 12 0 1 0 0-24ZM20 15.500a4.5 4.5 0 1 1 0 9a4.5 4.5 0 1 1 0-9Z", hue: "#ff7d8e" },
  { d: "M7 17c4.5-6 8.5-6 13-1.500s8.5 4 13-1v6c-4.5 5-8.5 5.5-13 1s-8.5-4.5-13 1.500ZM7 27c4.5-6 8.5-6 13-1.500s8.5 4 13-1v4.500c-4.5 5-8.5 5.5-13 1s-8.5-4.5-13 1.500Z", hue: "#7fe0ff" },
  { d: "M20 8l12.5 22.500h-7L20 20l-5.5 10.500h-7Z", hue: "#6dffb0" },
  { d: "M20 6c5 4 6.5 9.5 5.5 15.500l4 4.500v5l-6-3h-7l-6 3v-5l4-4.500C13.5 15.5 15 10 20 6ZM17.8 16a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0-4.4 0Z", hue: "#c9a2ff" },
  { d: "M10 10h20v20H10ZM13.5 15.500a2 2 0 1 0 4 0a2 2 0 1 0-4 0ZM22.5 15.500a2 2 0 1 0 4 0a2 2 0 1 0-4 0ZM18 20a2 2 0 1 0 4 0a2 2 0 1 0-4 0ZM13.5 24.500a2 2 0 1 0 4 0a2 2 0 1 0-4 0ZM22.5 24.500a2 2 0 1 0 4 0a2 2 0 1 0-4 0Z", hue: "#ffe066" },
];
