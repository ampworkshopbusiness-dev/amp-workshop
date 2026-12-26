import { useEffect, useMemo, useSyncExternalStore } from "react";
import { FRIEND_CODE, type Friend, type FriendCard, type FriendsView } from "../config/friends";
import { WORN, expOf, playerLevel } from "../config/progress";
import type { RoomMap } from "../config/rooms";
import { expOfDeeds, useDeeds } from "./deeds";
import { useMyProfile } from "./progress";
import { PICS, THEMES, topBadges, type RiderProfile } from "./riders";
import { useWallet } from "./wallet";

export type FriendsState = FriendsView & { at: "loading" | "out" | "off" | "ready"; busy: boolean; error: "" | "gone" | "self" | "full" | "slow" | "off" };
const START: FriendsState = { at: "loading", busy: false, error: "", code: "", friends: [], invites: [] };
let now = START;
const heard = new Set<() => void>();
const say = (next: Partial<FriendsState>) => {
  now = { ...now, ...next };
  for (const l of heard) l();
};
export const useFriends = (): FriendsState => useSyncExternalStore((l) => (heard.add(l), () => heard.delete(l)), () => now, () => START);

async function call(body: object): Promise<boolean> {
  say({ busy: true, error: "" });
  try {
    const res = await fetch("/api/friends", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const v = (await res.json().catch(() => ({}))) as Partial<FriendsView> & { error?: string };
    if (res.status === 401) say({ ...START, at: "out" });
    else if (!res.ok) say({ busy: false, at: now.at === "loading" ? "off" : now.at, error: res.status === 429 ? "slow" : v.error === "gone" || v.error === "self" || v.error === "full" ? v.error : "off" });
    else say(v.friends ? { code: v.code ?? "", friends: v.friends, invites: v.invites ?? [], at: "ready", busy: false } : { busy: false });
    return res.ok;
  } catch {
    say({ busy: false, at: now.at === "loading" ? "off" : now.at, error: "off" });
    return false;
  }
}
export const addFriend = (code: string, card: FriendCard) => call({ action: "add", code, card });
export const removeFriend = (id: string) => call({ action: "remove", id });
export const renewLink = () => call({ action: "renew" });
export const inviteFriend = (id: string, map: RoomMap, room: string) => call({ action: "invite", id, map, room });

/** Whose friend link this is, or null when it no longer works. */
export async function whoseLink(code: string): Promise<{ name: string; gear: number } | null> {
  if (!FRIEND_CODE.test(code)) return null;
  try {
    const res = await fetch(`/api/friends?code=${code}`, { credentials: "same-origin" });
    return res.ok ? ((await res.json()) as { name: string; gear: number }) : null;
  } catch {
    return null;
  }
}

/** This rider's card as friends see it. Their own photo stays on this device. */
export function useFriendCard(): FriendCard {
  const me = useMyProfile();
  const wallet = useWallet();
  const deeds = useDeeds();
  return useMemo(
    () => ({ name: me.name, gear: me.gear, exp: expOf(me.stats, wallet.skins) + expOfDeeds(deeds), worth: me.worth, theme: me.theme, pic: (PICS as readonly string[]).includes(me.pic) ? me.pic : "", member: me.member, stats: me.stats }),
    [me, wallet, deeds],
  );
}
/** Loads the list once when it comes on screen. */
export function useFriendsOpen(card: FriendCard): void {
  useEffect(() => {
    void call({ action: "open", card });
    // Asked once per visit: opening the list again asks again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

export function friendProfile({ card }: Friend): RiderProfile {
  return {
    ...card,
    you: false,
    theme: THEMES.find((t) => t.id === card.theme)?.id ?? "volt",
    pic: (PICS as readonly string[]).includes(card.pic) ? card.pic : "",
    ...playerLevel(card.exp),
    worn: topBadges(card.stats).slice(0, WORN),
  };
}

const ADD_KEY = "amp.friend.add";
export const friendLink = (code: string): string => `${location.origin}/friends/?add=${code}`;
/** The code in the address, kept across a sign-in. */
export function pendingCode(): string {
  try {
    const code = new URLSearchParams(location.search).get("add") ?? sessionStorage.getItem(ADD_KEY) ?? "";
    if (code) sessionStorage.setItem(ADD_KEY, code);
    return FRIEND_CODE.test(code) ? code : "";
  } catch {
    return new URLSearchParams(location.search).get("add") ?? "";
  }
}
export function clearPending(): void {
  try {
    sessionStorage.removeItem(ADD_KEY);
  } catch {
    /* Private mode. */
  }
  history.replaceState(history.state, "", location.pathname);
}
