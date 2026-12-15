import { copy } from "../data/copy";

export type StampTier = "free" | "monthly" | "yearly";
export type StampStatus = "active" | "frozen" | "completed" | "expired";
export type StampRewardStatus = "available" | "used" | "expired";
export type StampMilestone = 2 | 4 | 5;
export type StampEventType = "stamp" | "boost" | "reward" | "freeze" | "resume" | "card" | "expired";

export interface StampReward {
  milestone: StampMilestone;
  tier: StampTier;
  status: StampRewardStatus;
  earnedAt: number;
  usedAt: number | null;
}

export interface StampEvent {
  at: number;
  type: StampEventType;
  milestone?: StampMilestone;
}

export interface StampCardData {
  index: number;
  tier: StampTier;
  stamps: number;
  maxStamps: number;
  startedAt: number;
  expiresAt: number;
  frozenAt: number | null;
  status: StampStatus;
  rewards: StampReward[];
  events: StampEvent[];
}

export interface StampAccount {
  code: string;
  tier: StampTier;
  currentCard: number;
  cards: StampCardData[];
  paidThrough: number;
  rev: number;
  email?: string;
  memberSub?: string;
}

export class StampRequestError extends Error {
  status: number;
  account?: StampAccount;

  constructor(message: string, status: number, account?: StampAccount) {
    super(message);
    this.name = "StampRequestError";
    this.status = status;
    this.account = account;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    credentials: "same-origin",
    headers: {
      accept: "application/json",
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!res.ok) {
    const value = body as { error?: string; account?: StampAccount } | null;
    throw new StampRequestError(value?.error ?? `Request failed (${res.status})`, res.status, value?.account);
  }
  return body as T;
}

export function fetchStampCard(code = ""): Promise<StampAccount> {
  const query = code ? `?code=${encodeURIComponent(code)}` : "";
  return request<StampAccount>(`/api/stamps${query}`);
}

export function fetchOwnerStampCard(code: string): Promise<StampAccount> {
  return request<StampAccount>(`/api/stamps?code=${encodeURIComponent(code)}&admin=1`);
}

export function stampAction(
  code: string,
  input: {
    action: "stamp" | "reward";
    expectedRev: number;
    mutationId: string;
    card?: number;
    milestone?: StampMilestone;
  },
): Promise<StampAccount> {
  return request<StampAccount>("/api/stamps", {
    method: "POST",
    body: JSON.stringify({ code, ...input }),
  });
}

export function stampTierLabel(tier: StampTier): string {
  return tier === "yearly" ? copy.stamps.tiers.yearly : tier === "monthly" ? copy.stamps.tiers.monthly : copy.stamps.tiers.free;
}

export function stampStatusLabel(status: StampStatus): string {
  return copy.stamps.statuses[status];
}

export function stampRewardLabel(tier: StampTier, milestone: StampMilestone): string {
  const rewards = copy.stamps.rewards[tier];
  return milestone === 2 ? rewards.two : milestone === 4 ? rewards.four : rewards.five;
}

export function stampRewardStatusLabel(status: StampRewardStatus): string {
  return copy.stamps.rewardStatuses[status];
}

export function stampEventLabel(type: StampEventType): string {
  return copy.stamps.events[type];
}

export function stampDate(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}
