import { GIFT_MOST, type Countable, type Gift } from "../config/rooms";
import { ITEMS, SHELVES, findItem, type Shelf } from "./gifts";

/**
 * The owner's console: what was typed, turned into something to do. Nothing here touches the ride,
 * so `scripts/ride/check_console.ts` can try every command.
 */
export const COMMANDS = ["fly", "jump", "run", "spawn", "gift", "debug", "help"] as const;
export type CommandName = (typeof COMMANDS)[number];
export const SPAWNS = ["traffic", "animals", "bikes"] as const;
export type Spawn = (typeof SPAWNS)[number];
/** Most bikes that will ride along at once. Each is a whole 3D bike to draw. */
export const CREW_MAX = 4;
/** The most of each thing in one go. */
export const SPAWN_MAX: Record<Spawn, number> = { traffic: 12, animals: 12, bikes: CREW_MAX };
/** A gifted membership when no number of days is typed. */
const MEMBER_DAYS = 30;
export const BOOST_MAX = 10;
/** Everyone in the room, the one who typed it too. */
export const EVERYONE = "everyone";

export type Command =
  | { do: "fly" }
  | { do: "debug" }
  | { do: "help"; about: CommandName | null }
  | { do: "jump"; times: number }
  | { do: "run"; times: number }
  | { do: "spawn"; what: Spawn; n: number }
  | { do: "who" }
  | { do: "gift"; to: string; gift: Gift }
  /** A kind of thing was named but not which one, or not one there is. */
  | { do: "pick"; shelf: Shelf }
  | { do: "wrong"; about: CommandName | null };

/** The kinds of gift, in the order they are offered. */
export const KINDS = ["coins", "loot", "blueprints", "member", ...SHELVES] as const;
const KIND = /^(?:(.*?\S)\s+)?(coins?|loot|blueprints?|members?|memberships?|motors?|controllers?|battery|batteries|skins?|frames?)(?:\s*(?=\d)|\s+|$)(.*)$/i;

const whole = (text: string | undefined, most: number, none = Number.NaN): number => {
  if (text === undefined) return none;
  return /^\d+$/.test(text) ? Math.min(most, Number(text)) : Number.NaN;
};

export function readCommand(typed: string): Command {
  const [first = "", ...rest] = typed.trim().replace(/^\/+/, "").trim().split(/\s+/);
  const name = COMMANDS.find((c) => c === first.toLowerCase());
  const wrong: Command = { do: "wrong", about: name ?? null };
  if (!name) return wrong;
  if (name === "fly" || name === "debug") return { do: name };
  if (name === "help") return { do: "help", about: COMMANDS.find((c) => c === rest[0]?.toLowerCase().replace(/^\/+/, "")) ?? null };
  if (name === "jump" || name === "run") {
    /* No number puts it back to normal. */
    const times = rest.length ? Number(rest[0].replace(/x$/i, "")) : 1;
    return rest.length > 1 || !Number.isFinite(times) || times <= 0 ? wrong : { do: name, times: Math.min(BOOST_MAX, Math.max(0.5, times)) };
  }
  if (name === "spawn") {
    const what = SPAWNS.find((s) => s === rest[0]?.toLowerCase() || s === `${rest[0]?.toLowerCase()}s`);
    if (!what || rest.length > 2) return wrong;
    const n = whole(rest[1], SPAWN_MAX[what], what === "bikes" ? 1 : 4);
    return n >= 0 && (n > 0 || what === "bikes") ? { do: "spawn", what, n } : wrong;
  }
  if (!rest.length) return { do: "who" };
  /* A name can have spaces in it, so look for the first word that is a kind of gift: "Big Al coins 500". */
  const said = KIND.exec(rest.join(" "));
  if (!said) return wrong;
  const [, to = "", word, which = ""] = said;
  const kind = word.toLowerCase().replace(/^(motor|controller|skin|frame|blueprint)s?$/, "$1").replace(/^batteries$/, "battery").replace(/^coin$/, "coins").replace(/^member(s|ships?)$/, "member");
  const shelf = SHELVES.find((q) => q === kind);
  if (shelf) {
    const item = findItem(shelf, which);
    return item ? { do: "gift", to, gift: { kind: "item", id: item.id } } : { do: "pick", shelf };
  }
  const count: Countable = kind === "blueprint" ? "blueprints" : (kind as Countable);
  const n = whole(which || undefined, GIFT_MOST[count], count === "coins" ? Number.NaN : count === "member" ? MEMBER_DAYS : 1);
  return n > 0 ? { do: "gift", to, gift: { kind: count, n } } : wrong;
}

/** What could come next, for the line under the box. Tab takes the first one. */
export function suggest(typed: string, names: string[]): string[] {
  const text = typed.replace(/^\s+/, "");
  const starts = (list: readonly string[], head: string, tail = "") =>
    list.filter((w) => w.toLowerCase().startsWith(tail.toLowerCase()) && w.toLowerCase() !== tail.toLowerCase()).map((w) => `${head}${w}`);
  if (!/\s/.test(text)) return starts(COMMANDS, "/", text.replace(/^\/+/, ""));
  const spawn = /^\/?spawn\s+(\S*)$/i.exec(text);
  if (spawn) return starts(SPAWNS, "/spawn ", spawn[1]);
  const gift = /^\/?gift\s+(.*)$/i.exec(text);
  if (!gift) return [];
  const named = [...names, EVERYONE].find((n) => gift[1].toLowerCase().startsWith(`${n.toLowerCase()} `));
  if (!named) return starts([...names, EVERYONE].map((n) => `${n} `), "/gift ", gift[1]);
  const after = gift[1].slice(named.length + 1);
  const kind = /^(\S+)\s+(.*)$/.exec(after);
  if (!kind) return starts(KINDS.map((k) => `${k} `), `/gift ${named} `, after);
  const shelf = SHELVES.find((q) => q === kind[1].toLowerCase());
  return shelf ? starts(ITEMS[shelf].map((i) => i.short), `/gift ${named} ${shelf} `, kind[2]) : [];
}
