/**
 * What this device tells the account, worked out without touching the network. Every account that has
 * signed in here has its own link, so two people can share a computer and neither gets the other's coins.
 */
export interface Pocket {
  earned: number;
  skins: string[];
  /** Sold again. Kept because having owned something still counts for EXP. */
  sold: string[];
}
export interface Link {
  device: string;
  /** Coins this device added to the account, less what it spent. */
  n: number;
  log: Record<string, number>;
}
export interface Links {
  /** The account the pocket belongs to right now, "" before the first sign-in. */
  who: string;
  /** The pocket as it was at the last sync. The difference is what the account has not heard about. */
  base: number;
  known: string[];
  of: Record<string, Link>;
}
export const NO_LINKS: Links = { who: "", base: 0, known: [], of: {} };

/** Folds everything new in the pocket into the link of the account that is signed in. */
export function linkUp(links: Links, pocket: Pocket, who: string, now: number, newDevice: () => string): Links {
  const mine = links.of[who] ?? { device: newDevice(), n: 0, log: {} };
  const change = pocket.earned - links.base;
  /* Someone else signed in: they get what was picked up since, and never the other account's spending. */
  const same = links.who === who || links.who === "";
  const log = { ...mine.log };
  for (const id of pocket.skins) if (!links.known.includes(id)) log[id] = now;
  if (same) for (const id of [...links.known, ...pocket.sold.filter((s) => !log[s])]) if (!pocket.skins.includes(id)) log[id] = -now;
  return {
    who,
    base: pocket.earned,
    known: [...pocket.skins],
    of: { ...links.of, [who]: { ...mine, n: mine.n + (same ? change : Math.max(0, change)), log } },
  };
}

/** The account's answer, plus whatever was earned while waiting for it. */
export function takeIn(links: Links, pocket: Pocket, sent: Pocket, total: Pocket): { links: Links; pocket: Pocket } {
  const gained = pocket.skins.filter((id) => !sent.skins.includes(id));
  const lost = sent.skins.filter((id) => !pocket.skins.includes(id));
  return {
    links: { ...links, base: total.earned, known: [...total.skins] },
    pocket: {
      earned: Math.max(0, total.earned + pocket.earned - sent.earned),
      skins: [...new Set([...total.skins, ...gained])].filter((id) => !lost.includes(id)),
      sold: [...new Set([...total.sold, ...pocket.sold.filter((id) => !sent.sold.includes(id))])],
    },
  };
}
