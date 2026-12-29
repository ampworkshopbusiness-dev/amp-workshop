import { useMemo, useSyncExternalStore } from "react";
import { useEntitlement } from "../components/money/PremiumGate";
import { BADGES, WORN, badgeTier, expOf, playerLevel } from "../config/progress";
import { worthOf, type RideStats } from "../config/rating";
import { copy } from "../data/copy";
import { deedsNow, expOfDeeds, useDeeds } from "./deeds";
import { buildScore } from "./buildScore";
import { gearScore } from "./gear";
import { localStats, useRideStats } from "./rideStats";
import { THEMES, picOk, topBadges, type RiderProfile, type ThemeId } from "./riders";
import { useSavedBuild } from "./savedBuild";
import { useWallet, walletNow } from "./wallet";

/** How the rider wants their own card to look. Kept on this device. */
export interface Card {
  name: string;
  theme: ThemeId;
  /** Profile picture: one of ours, their own photo, or empty for the initial. */
  pic: string;
  /** Badges picked to wear. Empty means the best ones. */
  worn: string[];
}
const KEY = "amp.profile";
export const NAME_MAX = 18;
const PLAIN: Card = { name: "", theme: "volt", pic: "", worn: [] };
let card: Card | null = null;
const listeners = new Set<() => void>();

function readCard(): Card {
  if (card) return card;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Card> | null;
    card = {
      name: typeof raw?.name === "string" ? raw.name.slice(0, NAME_MAX) : "",
      theme: THEMES.find((t) => t.id === raw?.theme)?.id ?? "volt",
      pic: picOk(raw?.pic) ? raw.pic : "",
      worn: Array.isArray(raw?.worn) ? raw.worn.filter((id) => BADGES.some((b) => b.id === id)).slice(0, WORN) : [],
    };
  } catch {
    card = PLAIN;
  }
  return card;
}
export function saveCard(next: Partial<Card>): void {
  card = { ...readCard(), ...next };
  try {
    localStorage.setItem(KEY, JSON.stringify(card));
  } catch {
    /* Private mode: it lasts until the tab closes. */
  }
  for (const l of listeners) l();
}
export const useCard = (): Card =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    readCard,
    () => PLAIN,
  );

/** The rider's bests. `gear` in here is hardware points: what they have collected, not the bike they are on. */
export function useMyStats(): RideStats {
  const stats = useRideStats();
  const wallet = useWallet();
  /* City goals unlock parts too, so a new best can raise it as well. */
  return useMemo(() => ({ ...stats, gear: gearScore(wallet) }), [stats, wallet]);
}

/** The rider's own profile: level, gear score, badges and the card they picked. */
export function useMyProfile(): RiderProfile {
  const wallet = useWallet();
  const stats = useMyStats();
  const look = useCard();
  const deeds = useDeeds();
  const { unlocked } = useEntitlement();
  const bike = useSavedBuild().choices;
  return useMemo(() => {
    const theme = THEMES.find((t) => t.id === look.theme)!;
    const picked = look.worn.map((id) => ({ id, tier: badgeTier(BADGES.find((b) => b.id === id)!, stats) })).filter((b) => b.tier > 0);
    return {
      name: look.name.trim() || copy.ranking.you,
      you: true,
      worth: worthOf(wallet.earned, wallet.skins),
      stats,
      gear: buildScore(bike),
      ...playerLevel(expOf(stats, wallet.ever) + expOfDeeds(deeds)),
      theme: theme.member && !unlocked ? "volt" : theme.id,
      member: unlocked,
      pic: look.pic,
      worn: picked.length ? picked : topBadges(stats).slice(0, WORN),
    };
  }, [stats, wallet, look, unlocked, deeds, bike]);
}

/** EXP and level right now, for the ride loop. */
export function progressNow(): { exp: number; level: number } {
  const exp = expOf({ ...localStats(), gear: gearScore(walletNow()) }, walletNow().ever) + expOfDeeds(deedsNow());
  return { exp, level: playerLevel(exp).level };
}
