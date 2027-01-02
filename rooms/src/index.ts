import { DurableObject } from "cloudflare:workers";
import { GONE_MS, KEEP_MS, type LiveMove, type LivePing, type LiveView, type LiveVisitor } from "../../src/config/live";
import { COUNTDOWN, ROOM_MAX, areBots, cleanBuild, cleanGear, cleanGift, cleanName, cleanSetup, isDeed, isPose, isShared, type Player, type RoomState, type Setup } from "../../src/config/rooms";

/** What a rider's connection remembers, so a room can sleep between messages without losing anyone. */
interface Seat {
  id: number;
  name: string;
  gear: number;
  build: string;
  time: number | null;
  /** Said hello, so the others can see them. */
  in: boolean;
  /** Their Google account as a one-way key, or nothing. Never sent to a page. */
  who: string;
}

/** More messages a second than any honest page sends. */
const FLOOD = 40;
/** An empty room is gone after this: long enough for everyone to go and change their bike. */
const EMPTY_MS = 60 * 60 * 1000;

/** One room: up to five riders. It passes positions on and keeps the list of who finished when. */
export class Room extends DurableObject {
  private rate = new Map<WebSocket, { at: number; n: number }>();

  private seats(): [WebSocket, Seat][] {
    return this.ctx.getWebSockets().map((ws) => [ws, ws.deserializeAttachment() as Seat]);
  }

  private async tell(gone?: WebSocket): Promise<void> {
    const setup = await this.ctx.storage.get<Setup>("setup");
    if (!setup) return;
    const seats = this.seats().filter(([ws, s]) => ws !== gone && s.in);
    if (!seats.length) return;
    const players: Player[] = seats.map(([, { id, name, gear, build, time }]) => ({ id, name, gear, build, time })).sort((a, b) => a.id - b.id);
    const racing = !!(await this.ctx.storage.get<number>("from")) && players.some((p) => p.time === null);
    for (const [ws, s] of seats) this.send(ws, { t: "room", you: s.id, host: players[0].id, racing, players, setup } satisfies RoomState);
  }

  private send(ws: WebSocket, what: unknown): void {
    try {
      ws.send(typeof what === "string" ? what : JSON.stringify(what));
    } catch {
      /* It is closing; the close handler tells the others. */
    }
  }

  async fetch(request: Request): Promise<Response> {
    /* Only /api/room asks for these two, after it has checked who is asking. */
    if (request.method === "POST" && new URL(request.url).pathname === "/who") {
      const ask = (await request.json().catch(() => null)) as { to?: unknown } | null;
      const to = this.seats().find(([, s]) => s.in && s.id === ask?.to);
      return to ? Response.json({ who: to[1].who ?? "" }) : new Response(null, { status: 404 });
    }
    if (request.method === "POST" && new URL(request.url).pathname === "/gift") {
      const ask = (await request.json().catch(() => null)) as { to?: unknown; gift?: unknown } | null;
      const gift = cleanGift(ask?.gift);
      const to = this.seats().find(([, s]) => s.in && s.id === ask?.to);
      if (!gift || !to) return new Response(null, { status: 404 });
      this.send(to[0], { t: "gift", gift });
      return new Response(null, { status: 204 });
    }
    if (request.method === "POST") {
      if (await this.ctx.storage.get("setup")) return new Response(null, { status: 409 });
      const setup = cleanSetup(await request.json().catch(() => null));
      if (!setup) return new Response(null, { status: 400 });
      await this.ctx.storage.put("setup", setup);
      await this.ctx.storage.setAlarm(Date.now() + EMPTY_MS);
      return new Response(null, { status: 201 });
    }
    /* Someone typed the code: tell them which map it is. */
    if (request.headers.get("upgrade") !== "websocket") {
      const setup = await this.ctx.storage.get<Setup>("setup");
      return setup ? Response.json({ map: setup.map }) : new Response(null, { status: 404 });
    }
    const [mine, theirs] = Object.values(new WebSocketPair());
    /* A page can't read the status of a refused socket, so it is opened and closed with the reason. */
    const why = !(await this.ctx.storage.get("setup")) ? 4004 : this.ctx.getWebSockets().length >= ROOM_MAX ? 4001 : 0;
    if (why) {
      theirs.accept();
      theirs.close(why);
      return new Response(null, { status: 101, webSocket: mine });
    }
    this.ctx.acceptWebSocket(theirs);
    /* Seated before anything else can run, so two riders never share a number. */
    const id = 1 + Math.max(0, ...this.seats().map(([, s]) => s?.id ?? 0));
    theirs.serializeAttachment({ id, name: "", gear: 0, build: "", time: null, in: false, who: request.headers.get("x-rider") ?? "" } satisfies Seat);
    return new Response(null, { status: 101, webSocket: mine });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== "string" || raw.length > 4096) return ws.close(1009);
    const now = Date.now();
    const r = this.rate.get(ws);
    if (!r || now - r.at > 1000) this.rate.set(ws, { at: now, n: 1 });
    else if (++r.n > FLOOD) return ws.close(1008);
    let m: Record<string, unknown>;
    try {
      m = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }
    if (!m || typeof m !== "object") return;
    const seat = ws.deserializeAttachment() as Seat;
    const isHost = seat.in && !this.seats().some(([, s]) => s.in && s.id < seat.id);
    if (m.t === "p") {
      if (!seat.in || !isPose(m.p)) return;
      const out = JSON.stringify({ t: "p", i: seat.id, p: m.p, ...(isHost && areBots(m.b) ? { b: m.b } : null) });
      for (const [other, s] of this.seats()) if (other !== ws && s.in) this.send(other, out);
    } else if (m.t === "w" || m.t === "e") {
      /* The place itself comes from the host, what happens to it from anyone. */
      if (!seat.in) return;
      let out: string;
      if (m.t === "w" && isHost && isShared(m)) out = JSON.stringify({ t: "w", w: m.w, v: m.v });
      else if (m.t === "e" && isDeed(m.e)) out = JSON.stringify({ t: "e", i: seat.id, e: m.e });
      else return;
      for (const [other, s] of this.seats()) if (other !== ws && s.in) this.send(other, out);
    } else if (m.t === "hi") {
      if (seat.in) return;
      ws.serializeAttachment({ ...seat, name: cleanName(m.name) === "Rider" ? `Rider ${seat.id}` : cleanName(m.name), gear: cleanGear(m.gear), build: cleanBuild(m.build), in: true } satisfies Seat);
      await this.tell();
    } else if (m.t === "set" && isHost) {
      const setup = cleanSetup(m.setup);
      const was = await this.ctx.storage.get<Setup>("setup");
      /* The map stays the one the room was opened on. */
      if (!setup || setup.map !== was?.map) return;
      await this.ctx.storage.put("setup", setup);
      await this.tell();
    } else if (m.t === "go" && isHost) {
      for (const [other, s] of this.seats()) other.serializeAttachment({ ...s, time: null } satisfies Seat);
      await this.ctx.storage.put("from", now + COUNTDOWN * 1000);
      await this.tell();
      for (const [other, s] of this.seats()) if (s.in) this.send(other, { t: "go" });
    } else if (m.t === "done" && typeof m.time === "number" && Number.isFinite(m.time) && seat.in && seat.time === null) {
      const from = await this.ctx.storage.get<number>("from");
      if (!from) return;
      /* A page that stood still or lied can't be quicker than the clock on the wall. */
      const wall = (now - from) / 1000;
      ws.serializeAttachment({ ...seat, time: Math.max(m.time, wall - 1.5) } satisfies Seat);
      await this.tell();
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.rate.delete(ws);
    try {
      ws.close();
    } catch {
      /* Already closed. */
    }
    if (this.ctx.getWebSockets().some((o) => o !== ws)) await this.tell(ws);
    else await this.ctx.storage.setAlarm(Date.now() + EMPTY_MS);
  }
  webSocketError(ws: WebSocket): Promise<void> {
    return this.webSocketClose(ws);
  }

  /** Nobody left: forget the room. */
  async alarm(): Promise<void> {
    if (this.ctx.getWebSockets().length) await this.ctx.storage.setAlarm(Date.now() + EMPTY_MS);
    else await this.ctx.storage.deleteAll();
  }
}

/** One object for the whole site: which tabs are open now, and the last moves they made. */
export class Live extends DurableObject {
  private tabs = new Map<string, LiveVisitor & { seen: number }>();
  private rate = new Map<string, number>();
  private window = 0;

  async fetch(request: Request): Promise<Response> {
    const now = Date.now();
    for (const [id, t] of this.tabs) if (now - t.seen > GONE_MS) this.tabs.delete(id);
    const moves = ((await this.ctx.storage.get<LiveMove[]>("moves")) ?? []).filter((m) => now - m.at < KEEP_MS);
    if (request.method !== "POST") {
      const seen = [...this.tabs.values()].map(({ seen: _, ...t }) => t).sort((a, b) => a.n - b.n);
      return Response.json({ now: seen, moves } satisfies LiveView);
    }
    const p = (await request.json()) as LivePing & { area: string; key: string };
    if (now - this.window > 60_000) {
      this.window = now;
      this.rate.clear();
    }
    /* Far more than one household reads in a minute, and far less than a flood. */
    const asked = (this.rate.get(p.key) ?? 0) + 1;
    this.rate.set(p.key, asked);
    const was = this.tabs.get(p.id);
    if (asked > 90 || (!was && this.tabs.size >= 300)) return new Response(null, { status: 204 });
    /* A tab that slept keeps no number, so the count goes on from the last one shown. */
    const n = was?.n ?? 1 + Math.max(0, moves.at(-1)?.n ?? 0, ...[...this.tabs.values()].map((t) => t.n), ...moves.map((m) => m.n));
    this.tabs.set(p.id, { n, path: p.path, doing: p.doing, from: p.from, area: p.area, phone: p.phone, since: was?.since ?? now, seen: now });
    if (was?.path !== p.path || (p.doing && was.doing !== p.doing)) {
      await this.ctx.storage.put("moves", [...moves, { at: now, n, what: p.doing || p.path }].slice(-30));
      await this.ctx.storage.setAlarm(now + KEEP_MS);
    }
    return new Response(null, { status: 204 });
  }

  /** A day without a visitor: forget the moves. */
  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}

export default {
  fetch: () => new Response("Not found.", { status: 404 }),
};
