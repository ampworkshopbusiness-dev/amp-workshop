import { useSyncExternalStore } from "react";
import { BOT, CODE, POSE, ROOM_MAPS, SEND_HZ, SHARE_HZ, TAPE_ID, TAPE_STEPS, TIMES, areBots, cleanGift, isDeed, isPose, isShared, readCode, type RoomMap, type Shared, type FromServer, type Gift, type Pose, type RoomState, type Setup, type Tape, type TimeOfDay } from "../config/rooms";

/** The page's side of racing friends: one connection, who is in the room, and where they are. */
export type LiveError = "code" | "gone" | "full" | "lost" | "off" | "busy";
export interface Live {
  code: string;
  joining: boolean;
  room: RoomState | null;
  error: LiveError | null;
  /** The host's day, rain and traffic amount, for everyone else in the room. */
  sky: { time: TimeOfDay; rain: boolean; density: number } | null;
}
/** Someone else on the road right now. `bot` is the computer bike they ride. */
export interface Other {
  key: string;
  id: number;
  bot: number | null;
  /** A computer rider's finish, once it has one. */
  time: number | null;
  pose: Pose;
}

const IDLE: Live = { code: "", joining: false, room: null, error: null, sky: null };
let now: Live = IDLE;
let socket: WebSocket | null = null;
let onGo: (() => void) | null = null;
const heard = new Set<() => void>();
const say = (next: Partial<Live>) => {
  now = { ...now, ...next };
  for (const l of heard) l();
};
export const liveNow = (): Live => now;
export const useLive = (): Live => useSyncExternalStore((l) => (heard.add(l), () => heard.delete(l)), liveNow, () => IDLE);
export const amHost = (): boolean => now.room !== null && now.room.host === now.room.you;
/** Two or more riders in a room: the place is shared and nothing can be paused. */
export const together = (): boolean => now.room !== null && now.room.players.length > 1;
/* The place as the host last sent it, and what the others did to it since. */
let place: (Shared & { at: number }) | null = null;
let deeds: number[][] = [];
/** The host's last word on the streets, with how old it is in seconds. Null once it has gone quiet. */
export function sharedPlace(): { clock: number; age: number; v: number[] } | null {
  if (!place || amHost()) return null;
  const old = (performance.now() - place.at) / 1000;
  return old < 1.6 ? { clock: place.w[0] + old, age: old, v: place.v } : null;
}
export function takeDeeds(): number[][] {
  const out = deeds;
  if (out.length) deeds = [];
  return out;
}
/** The ride on screen hears the start here. */
let onGift: ((g: Gift) => void) | null = null;
export const hearGift = (f: typeof onGift): void => void (onGift = f);
export const hearGo = (f: (() => void) | null): void => void (onGo = f);

/* Positions come ten times a second and are drawn sixty: each rider is shown a moment late, between two known spots. */
interface Track {
  id: number;
  bot: number | null;
  time: number | null;
  seen: { at: number; p: Pose }[];
}
const tracks = new Map<string, Track>();
const DELAY = 160;
const note = (key: string, id: number, bot: number | null, time: number | null, p: Pose) => {
  let t = tracks.get(key);
  if (!t) tracks.set(key, (t = { id, bot, time, seen: [] }));
  t.bot = bot;
  t.time = time;
  /* Bumpy networks deliver in clumps: spread them out again. */
  const at = performance.now();
  t.seen.push({ at, p });
  if (t.seen.length > 8) t.seen.shift();
};
const short = (d: number) => Math.atan2(Math.sin(d), Math.cos(d));
export function others(): Other[] {
  const out: Other[] = [];
  const t0 = performance.now() - DELAY;
  for (const [key, t] of tracks) {
    const s = t.seen;
    if (!s.length || performance.now() - s[s.length - 1].at > 6000) continue;
    let i = s.length - 1;
    while (i > 0 && s[i - 1].at > t0) i--;
    const b = s[i];
    const a = s[Math.max(0, i - 1)];
    const span = b.at - a.at;
    /* Past the last word heard it rolls on for a moment, then waits. */
    const k = span > 0 ? Math.min(1 + 250 / span, Math.max(0, (t0 - a.at) / span)) : 1;
    const jump = Math.hypot(b.p[0] - a.p[0], b.p[2] - a.p[2]) > 40;
    out.push({ key, id: t.id, bot: t.bot, time: t.time, pose: jump ? b.p : a.p.map((v, n) => (n === 3 ? v + short(b.p[3] - v) * k : v + (b.p[n] - v) * k)) });
  }
  return out;
}

const forget = () => {
  tracks.clear();
  place = null;
  deeds = [];
};
/** Which map a typed code belongs to, or why it can't be joined. */
export async function findRoom(typed: string): Promise<{ code: string; map: RoomMap } | LiveError> {
  const code = readCode(typed);
  if (!CODE.test(code)) return "code";
  try {
    const res = await fetch(`/api/room?code=${code}`);
    if (!res.ok) return res.status === 404 ? "gone" : res.status === 429 ? "busy" : "off";
    return { code, map: ((await res.json()) as { map: RoomMap }).map };
  } catch {
    return "off";
  }
}

/* The room outlives the ride: change the bike in the garage and come back to it. Only Leave room forgets it. */
const ROOM_KEY = "amp.ride.room";
/** Links already followed, so an old one in the address bar never pulls anyone back. */
const spent = new Set<string>();
const rawKept = (): string => {
  try {
    return sessionStorage.getItem(ROOM_KEY) ?? "";
  } catch {
    return "";
  }
};
const readKept = (raw: string): { map: RoomMap; code: string } | null => {
  const [map, code] = raw.split(":");
  return ROOM_MAPS.includes(map as RoomMap) && CODE.test(code ?? "") ? { map: map as RoomMap, code } : null;
};
export const keptRoom = () => readKept(rawKept());
export function keepRoom(map: string, code: string): void {
  try {
    if (code) sessionStorage.setItem(ROOM_KEY, `${map}:${code}`);
    else sessionStorage.removeItem(ROOM_KEY);
  } catch {
    /* Private mode: the room lasts for this ride. */
  }
  for (const l of heard) l();
}
export function useKeptRoom() {
  return readKept(useSyncExternalStore((l) => (heard.add(l), () => heard.delete(l)), rawKept, () => ""));
}

const HI = { name: "", gear: 0, build: "" };
let me = HI;

export function join(code: string, who: typeof HI): void {
  hangUp();
  me = who;
  if (!CODE.test(code)) return say({ error: "gone" });
  say({ code, joining: true, error: null });
  const ws = new WebSocket(`${location.protocol === "http:" ? "ws" : "wss"}://${location.host}/api/room?code=${code}`);
  socket = ws;
  ws.onopen = () => ws.send(JSON.stringify({ t: "hi", ...me }));
  ws.onmessage = (e) => {
    if (socket !== ws) return;
    let m: FromServer;
    try {
      m = JSON.parse(String(e.data)) as FromServer;
    } catch {
      return;
    }
    if (m.t === "p") {
      if (isPose(m.p)) note(`p${m.i}`, m.i, null, null, m.p);
      if (areBots(m.b)) m.b.forEach((b, n) => note(`b${n}`, 0, b[0], b[1] || null, b.slice(BOT - POSE)));
    } else if (m.t === "room") {
      const here = new Set(m.players.map((p) => `p${p.id}`));
      for (const key of tracks.keys()) if (key[0] === "p" && !here.has(key)) tracks.delete(key);
      spent.add(code);
      if (!now.room) keepRoom(m.setup.map, code);
      say({ joining: false, room: m });
    } else if (m.t === "w") {
      if (!isShared(m)) return;
      place = { w: m.w, v: m.v, at: performance.now() };
      const sky = { time: TIMES[m.w[1]] ?? "day", rain: m.w[2] > 0, density: Math.min(1, Math.max(0, m.w[3])) };
      if (now.sky?.time !== sky.time || now.sky.rain !== sky.rain || now.sky.density !== sky.density) say({ sky });
    } else if (m.t === "e") {
      if (isDeed(m.e) && deeds.length < 60) deeds.push(m.e);
    } else if (m.t === "gift") {
      const gift = cleanGift(m.gift);
      if (gift) onGift?.(gift);
    } else if (m.t === "go") {
      for (const key of tracks.keys()) if (key[0] === "b") tracks.delete(key);
      onGo?.();
    }
  };
  ws.onclose = (e) => {
    if (socket !== ws) return;
    socket = null;
    forget();
    if (e.code === 4004) keepRoom("", "");
    say({ ...IDLE, error: e.code === 4004 ? "gone" : e.code === 4001 ? "full" : "lost" });
  };
}
/** Out of the ride, but still in the room's book: coming back joins it again. */
export function hangUp(): void {
  const ws = socket;
  socket = null;
  forget();
  ws?.close();
  if (now !== IDLE) say(IDLE);
}
export function leave(): void {
  spent.add(now.code);
  hangUp();
  keepRoom("", "");
}
export async function open(setup: Setup, who: typeof HI): Promise<void> {
  say({ joining: true, error: null });
  try {
    const res = await fetch("/api/room", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(setup) });
    if (!res.ok) return say({ joining: false, error: res.status === 429 ? "busy" : "off" });
    join(((await res.json()) as { code: string }).code, who);
  } catch {
    say({ joining: false, error: "off" });
  }
}
const send = (what: unknown) => {
  if (socket?.readyState === 1) socket.send(JSON.stringify(what));
};
/** From the owner's console to one rider in this room. The server checks who is asking. "out" is a membership for someone not signed in with Google. */
export async function sendGift(code: string, to: number, gift: Gift): Promise<"sent" | "out" | "failed"> {
  const res = await fetch("/api/room", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ code, to, gift }) }).catch(() => null);
  return res?.ok ? "sent" : res?.status === 409 ? "out" : "failed";
}
export const setRoom = (setup: Setup): void => send({ t: "set", setup });
export const startRoom = (): void => send({ t: "go" });
export const tellDone = (time: number): void => send({ t: "done", time: Math.round(time * 1000) / 1000 });

let placeAt = 0;
/** The host's streets, a few times a second. */
export function tellPlace(make: () => Shared): void {
  const at = performance.now();
  if (!together() || !amHost() || at - placeAt < 1000 / SHARE_HZ - 4) return;
  placeAt = at;
  send({ t: "w", ...make() });
}
export const tellDeed = (kind: number, ...how: number[]): void => {
  if (together()) send({ t: "e", e: [kind, ...how.map((v) => Math.round(v * 100) / 100)] });
};

let sentAt = 0;
let sentLast = "";
/** Called every frame. Sends ten times a second, and hardly at all while nothing moves. */
export function tellPose(make: () => { p: Pose; b?: number[][] }): void {
  if (!now.room || now.room.players.length < 2 || !socket) return;
  const at = performance.now();
  if (at - sentAt < 1000 / SEND_HZ - 4) return;
  const { p, b } = make();
  const round = (v: number) => Math.round(v * 1000) / 1000;
  const body = JSON.stringify({ t: "p", p: p.map(round), ...(b?.length ? { b: b.map((x) => x.map(round)) } : null) });
  if (body === sentLast && at - sentAt < 2000) return;
  sentAt = at;
  sentLast = body;
  if (socket.readyState === 1) socket.send(body);
}

/** Notes a run as it is ridden, so it can be sent to a friend. Long rides are noted less often. */
export function createTape() {
  let step = 0.1;
  let path: number[] = [];
  return {
    reset(): void {
      step = 0.1;
      path = [];
    },
    add(time: number, x: number, y: number, z: number, yaw: number, lift: number): void {
      while (path.length / 5 <= time / step) {
        path.push(Math.round(x * 100), Math.round(y * 100), Math.round(z * 100), Math.round(short(yaw) * 1000), Math.round(lift * 1000));
        if (path.length < TAPE_STEPS * 5) continue;
        path = path.filter((_, i) => Math.floor(i / 5) % 2 === 0);
        step *= 2;
      }
    },
    take: () => ({ step, path: [...path] }),
  };
}
/** Where a taped run was `time` seconds in, or null once it is over. */
export function tapeAt(t: Pick<Tape, "step" | "path">, time: number): Pose | null {
  const k = Math.max(0, time) / t.step;
  const i = Math.floor(k) * 5;
  if (i + 10 > t.path.length) return null;
  const f = k - Math.floor(k);
  const v = (n: number) => t.path[i + n] + (t.path[i + 5 + n] - t.path[i + n]) * f;
  const yaw = t.path[i + 3] / 1000;
  const turn = short(t.path[i + 8] / 1000 - yaw);
  const speed = Math.hypot(t.path[i + 5] - t.path[i], t.path[i + 7] - t.path[i + 2]) / 100 / t.step;
  /* The tape has no lean, but a turn at a speed only has one that holds it up. */
  return [v(0) / 100, v(1) / 100, v(2) / 100, yaw + turn * f, Math.max(-0.8, Math.min(0.8, Math.atan((speed * turn) / t.step / 9.8))), v(4) / 1000, speed, 0, 0];
}
export async function fetchTape(id: string): Promise<Tape | null> {
  if (!TAPE_ID.test(id)) return null;
  try {
    const res = await fetch(`/api/challenge?id=${id}`);
    return res.ok ? ((await res.json()) as Tape) : null;
  } catch {
    return null;
  }
}
export async function sendTape(tape: Tape): Promise<string | null> {
  try {
    const res = await fetch("/api/challenge", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(tape) });
    return res.ok ? `${location.origin}/labs/?ride=${tape.setup.map}&vs=${((await res.json()) as { id: string }).id}` : null;
  } catch {
    return null;
  }
}

/* A link's code has to survive a trip to Google's sign-in and back. */
const LINK_KEY = "amp.ride.link";
export function linkFor(map: string): { room: string; vs: string } {
  const q = new URLSearchParams(location.search);
  let link = { map: q.get("ride") ?? "", room: q.get("room") ?? "", vs: q.get("vs") ?? "" };
  try {
    if (!link.room && !link.vs) link = { ...link, ...(JSON.parse(sessionStorage.getItem(LINK_KEY) ?? "{}") as object) };
    sessionStorage.removeItem(LINK_KEY);
  } catch {
    /* Private mode: the link still works when no sign-in is needed. */
  }
  return link.map === map ? { room: spent.has(link.room) ? "" : link.room, vs: link.vs } : { room: "", vs: "" };
}
export function keepLink(): void {
  const q = new URLSearchParams(location.search);
  if (!q.get("room") && !q.get("vs")) return;
  try {
    sessionStorage.setItem(LINK_KEY, JSON.stringify({ map: q.get("ride") ?? "", room: q.get("room") ?? "", vs: q.get("vs") ?? "" }));
  } catch {
    /* Private mode. */
  }
}
export const roomLink = (map: string, code: string): string => `${location.origin}/labs/?ride=${map}&room=${code}`;
/** The phone's own share sheet where there is one, otherwise the clipboard. */
export async function shareLink(url: string, text: string): Promise<"shared" | "copied" | null> {
  try {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {
      await navigator.share({ url, text });
      return "shared";
    }
    await navigator.clipboard.writeText(url);
    return "copied";
  } catch {
    return null;
  }
}
