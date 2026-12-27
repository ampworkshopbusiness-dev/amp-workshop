/**
 * How Build a Bike names a part: its numbers, never its maker.
 *
 * Several listed parts share the same numbers, so the pickers show one line per label. A build
 * saved or shared with another part of the same size keeps that exact part.
 */
const n = (v: number) => v.toLocaleString("en-US");

export const motorKind = (k: { kind: string }) => (k.kind === "mid" ? "mid drive" : "hub motor");
export const motorName = (k: { kind: string; watts: number }) => `${n(k.watts)} W ${motorKind(k)}`;
/** An unlock from before hub motors and mid drives were split. It covers both. */
export const motorUnlockName = (watts: number, kinds: string[]) =>
  kinds.includes("mid") && kinds.some((k) => k !== "mid") ? `${n(watts)} W hub motor and mid drive` : motorName({ watts, kind: kinds[0] ?? "" });
export const controllerName = (c: { batteryAmps: number; phaseAmps: number; voltMax: number }) =>
  `${c.batteryAmps} A battery · ${n(c.phaseAmps)} A phase · ${c.voltMax} V`;
export const packName = (volts: number, ampHours: number) => `${volts} V · ${Number(ampHours.toFixed(1))} Ah`;

/** One entry per label: the current pick when it has that label, then the standard part, then the cheapest. */
export function oneEach<T extends { id: string; priceUsd: number | null }>(list: T[], label: (t: T) => string, current: string, standard = ""): T[] {
  const by = new Map<string, T>();
  for (const t of list) {
    const key = label(t);
    const have = by.get(key);
    if (have && (have.id === current || (have.id === standard && t.id !== current))) continue;
    if (!have || t.id === current || t.id === standard || (t.priceUsd ?? Infinity) < (have.priceUsd ?? Infinity)) by.set(key, t);
  }
  return [...by.values()];
}
