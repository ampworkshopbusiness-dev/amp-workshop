/** What one open tab tells the owner's live view. No name, no address, nothing typed. */
export interface LivePing {
  /** Made up when the tab opens and gone when it closes. Never stored on the device. */
  id: string;
  path: string;
  doing: string;
  from: string;
  phone: boolean;
}
export interface LiveVisitor {
  n: number;
  path: string;
  doing: string;
  from: string;
  area: string;
  phone: boolean;
  since: number;
}
export interface LiveMove {
  at: number;
  n: number;
  what: string;
}
export interface LiveView {
  now: LiveVisitor[];
  moves: LiveMove[];
}

export const PING_MS = 40_000;
/** Two missed pings and a tab counts as gone. */
export const GONE_MS = 100_000;
export const KEEP_MS = 24 * 60 * 60 * 1000;
/** What a visitor can be doing: filling in the booking form, just sent it, or riding a map. */
const DOING = /^(?:|form|sent|ride:[a-z]{2,12})$/;

export function cleanPing(raw: unknown): LivePing | null {
  const r = raw as Partial<LivePing> | null;
  if (!r || typeof r !== "object") return null;
  if (typeof r.id !== "string" || !/^[a-z0-9]{8,24}$/.test(r.id)) return null;
  if (typeof r.path !== "string" || !/^\/[a-z0-9/-]{0,120}$/.test(r.path)) return null;
  return {
    id: r.id,
    path: r.path.length > 1 ? r.path.replace(/\/$/, "") : r.path,
    doing: typeof r.doing === "string" && DOING.test(r.doing) ? r.doing : "",
    from: typeof r.from === "string" && /^[a-z0-9.-]{1,40}$/.test(r.from) ? r.from : "",
    phone: r.phone === true,
  };
}
