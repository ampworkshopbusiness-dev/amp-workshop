import { COIN_FRAMES } from "../config/coins";
import { batteryPart, controllerPart, motorPart } from "../config/parts";
import { mythicControllers, mythicMotors, mythicPacks } from "../data/mythics";
import { copy } from "../data/copy";
import { PRIZES } from "../lib/junk";
import { controllerName, motorName } from "../lib/partLabels";

/** Everything in the game that can be owned, sorted the way the console asks for it. */
export const SHELVES = ["motor", "controller", "battery", "skin", "frame"] as const;
export type Shelf = (typeof SHELVES)[number];
export interface Item {
  /** The unlock id. */
  id: string;
  /** What is typed for it: 5000-hub, 72v, tiger. */
  short: string;
  name: string;
}

const volts = (label: string) => `${/\d+/.exec(label)?.[0]}v`;
const won = (kind: Shelf) => PRIZES.filter((p) => p.kind === kind);
const plain = (id: string) => id.replace(/^(?:[mc]|frame)-/, "");
/** Small ones first. */
const bySize = (list: Item[]) => list.sort((a, b) => parseInt(a.short) - parseInt(b.short));

export const ITEMS: Record<Shelf, Item[]> = {
  motor: bySize([...won("motor"), ...mythicMotors.map((m) => ({ id: motorPart(m), name: motorName(m) }))].map(({ id, name }) => ({ id, short: plain(id), name }))),
  controller: bySize(
    [...won("controller"), ...mythicControllers.map((c) => ({ id: controllerPart(c), name: `Controller: ${controllerName(c)}` }))].map(({ id, name }) => ({ id, short: plain(id), name })),
  ),
  battery: bySize([
    ...won("battery").map(({ id, name }) => ({ id, short: volts(name), name })),
    ...mythicPacks.map((b) => ({ id: batteryPart(b.series), short: volts(b.voltsLabel), name: `${b.voltsLabel} battery` })),
  ]),
  skin: won("skin").map(({ id, name }) => ({ id, short: id, name })),
  frame: Object.keys(COIN_FRAMES).map((id) => ({ id, short: plain(id), name: copy.labs.ride.console.frame.replace("{name}", plain(id)) })),
};

export const findItem = (shelf: Shelf, typed: string): Item | undefined => {
  const t = typed.toLowerCase().replace(/\s+/g, "-");
  return ITEMS[shelf].find((i) => i.short === t || i.id === t || i.short === `${t}v`);
};
export const itemName = (id: string): string => Object.values(ITEMS).flat().find((i) => i.id === id)?.name ?? id;
