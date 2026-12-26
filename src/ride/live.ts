import { useSyncExternalStore } from "react";
import { BOT, CODE, POSE, SEND_HZ, TAPE_ID, TAPE_STEPS, areBots, isPose, type FromServer, type Pose, type RoomState, type Setup, type Tape } from "../config/rooms";

/** The page's side of racing friends: one connection, who is in the room, and where they are. */
export type LiveError = "gone" | "full" | "lost" | "off" | "busy";
export interface Live {
  code: string;
  joining: boolean;
  room: RoomState | null;
  error: LiveError | null;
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

const IDLE: Live = { code: "", joining: false, room: null, error: null };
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
/** The ride on screen hears the start here. */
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

const HI = { name: "", gear: 0, build: "" };
let me = HI;

export function join(code: string, who: typeof HI): void {
  leave();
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
      say({ joining: false, room: m });
    } else if (m.t === "go") {
      for (const key of tracks.keys()) if (key[0] === "b") tracks.delete(key);
      onGo?.();
    }
  };
  ws.onclose = (e) => {
    if (socket !== ws) return;
    socket = null;
    tracks.clear();
    say({ ...IDLE, error: e.code === 4004 ? "gone" : e.code === 4001 ? "full" : "lost" });
  };
}
export function leave(): void {
  const ws = socket;
  socket = null;
  tracks.clear();
  ws?.close();
  if (now !== IDLE) say(IDLE);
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
export const setRoom = (setup: Setup): void => send({ t: "set", setup });
export const startRoom = (): void => send({ t: "go" });
export const tellDone = (time: number): void => send({ t: "done", time: Math.round(time * 1000) / 1000 });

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
  return link.map === map ? { room: link.room, vs: link.vs } : { room: "", vs: "" };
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
