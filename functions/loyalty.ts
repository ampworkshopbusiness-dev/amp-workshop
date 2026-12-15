import {
  CODE_RE,
  CUST_PREFIX,
  LOYAL_EMAIL_PREFIX,
  LOYAL_PREFIX,
  LOYAL_SUB_PREFIX,
  LOYAL_TTL_S,
  SUB_PREFIX,
  newCode,
  type Env,
  type Member,
} from "./lib";
import { getSubscription, subscriptionPeriodEnd, subscriptionPlan } from "./stripe";

export type LoyaltyTier = "free" | "monthly" | "yearly";
export type LoyaltyCardStatus = "active" | "frozen" | "completed" | "expired";
export type LoyaltyRewardStatus = "available" | "used" | "expired";
export type LoyaltyMilestone = 2 | 4 | 5;
export type LoyaltyEventType = "stamp" | "boost" | "reward" | "freeze" | "resume" | "card" | "expired";

export interface LoyaltyReward {
  milestone: LoyaltyMilestone;
  tier: LoyaltyTier;
  status: LoyaltyRewardStatus;
  earnedAt: number;
  usedAt: number | null;
}

export interface LoyaltyEvent {
  at: number;
  type: LoyaltyEventType;
  milestone?: LoyaltyMilestone;
}

export interface LoyaltyCard {
  index: number;
  tier: LoyaltyTier;
  stamps: number;
  maxStamps: number;
  startedAt: number;
  expiresAt: number;
  frozenAt: number | null;
  status: LoyaltyCardStatus;
  rewards: LoyaltyReward[];
  events: LoyaltyEvent[];
}

export interface LoyaltyAccount {
  version: 1;
  code: string;
  email: string;
  memberSub: string;
  tier: LoyaltyTier;
  cards: LoyaltyCard[];
  currentCard: number;
  paidThrough: number;
  createdAt: number;
  updatedAt: number;
  rev: number;
}

export interface LoyaltyMemberState {
  sub: string;
  email: string;
  plan: string;
  status: string;
  active: boolean;
  periodEnd: number;
}

const ACTIVE = new Set(["active", "trialing", "past_due"]);
const MILESTONES: LoyaltyMilestone[] = [2, 4, 5];
const MAX_CARDS = 40;
const CARD_MONTHS = 6;

function plusMonths(ms: number, months: number): number {
  const date = new Date(ms);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return date.getTime();
}

function tierForPlan(plan: string): LoyaltyTier {
  return plan === "yearly" ? "yearly" : plan === "free" ? "free" : "monthly";
}

function event(card: LoyaltyCard, type: LoyaltyEventType, at: number, milestone?: LoyaltyMilestone) {
  card.events.push({ at, type, ...(milestone ? { milestone } : {}) });
  card.events = card.events.slice(-20);
}

function ensureRewards(card: LoyaltyCard, now: number) {
  for (const milestone of MILESTONES) {
    if (card.stamps < milestone || card.rewards.some((reward) => reward.milestone === milestone)) continue;
    card.rewards.push({ milestone, tier: card.tier, status: "available", earnedAt: now, usedAt: null });
  }
}

function newCard(tier: LoyaltyTier, index: number, now: number, boost = false): LoyaltyCard {
  const card: LoyaltyCard = {
    index,
    tier,
    stamps: boost ? 1 : 0,
    maxStamps: tier === "yearly" && index === 1 ? 6 : 5,
    startedAt: now,
    expiresAt: plusMonths(now, tier === "free" ? 12 : CARD_MONTHS),
    frozenAt: null,
    status: "active",
    rewards: [],
    events: [],
  };
  if (boost) event(card, "boost", now);
  return card;
}

function appendCard(account: LoyaltyAccount, card: LoyaltyCard) {
  account.cards.push(card);
  if (account.cards.length > MAX_CARDS) account.cards = account.cards.slice(-MAX_CARDS);
  account.currentCard = account.cards.length - 1;
}

export function createAccount(code: string, email: string, state: LoyaltyMemberState | null, now = Date.now()): LoyaltyAccount {
  const tier: LoyaltyTier = state ? tierForPlan(state.plan) : "free";
  const account: LoyaltyAccount = {
    version: 1,
    code,
    email,
    memberSub: state?.sub ?? "",
    tier,
    cards: [],
    currentCard: 0,
    paidThrough: state?.periodEnd ?? 0,
    createdAt: now,
    updatedAt: now,
    rev: 0,
  };
  const card = newCard(tier, 0, now);
  if (state && !state.active) {
    card.status = "frozen";
    card.frozenAt = now;
    event(card, "freeze", now);
  }
  account.cards.push(card);
  return account;
}

export async function loadAccount(env: Env, code: string): Promise<LoyaltyAccount | null> {
  const raw = await env.AMP_DEV.get(LOYAL_PREFIX + code, "text");
  if (!raw) return null;
  try {
    const account = JSON.parse(raw) as LoyaltyAccount;
    if (!account || account.version !== 1 || account.code !== code || !Array.isArray(account.cards)) return null;
    if (!account.cards.length) return null;
    account.currentCard = Math.max(0, Math.min(account.currentCard, account.cards.length - 1));
    account.rev = Number.isFinite(account.rev) ? account.rev : 0;
    return account;
  } catch {
    return null;
  }
}

async function putMapping(env: Env, key: string, value: string) {
  if (await env.AMP_DEV.get(key, "text") === value) return;
  await env.AMP_DEV.put(key, value, { expirationTtl: LOYAL_TTL_S });
}

export async function commitAccount(env: Env, account: LoyaltyAccount) {
  account.updatedAt = Date.now();
  account.rev += 1;
  await env.AMP_DEV.put(LOYAL_PREFIX + account.code, JSON.stringify(account), { expirationTtl: LOYAL_TTL_S });
  if (account.memberSub) await putMapping(env, LOYAL_SUB_PREFIX + account.memberSub, account.code);
  if (account.email) await putMapping(env, LOYAL_EMAIL_PREFIX + (await emailHash(account.email)), account.code);
}

export function publicView(account: LoyaltyAccount) {
  return {
    code: account.code,
    tier: account.tier,
    currentCard: account.currentCard,
    cards: account.cards.map((card) => ({ ...card, events: card.events.slice(-12) })),
    paidThrough: account.paidThrough,
    rev: account.rev,
  };
}

export function ownerView(account: LoyaltyAccount) {
  return { ...publicView(account), email: account.email, memberSub: account.memberSub };
}

async function emailHash(email: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email.trim().toLowerCase()));
  return Array.from(new Uint8Array(bytes)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function mappedCode(env: Env, prefix: string, value: string): Promise<string | null> {
  return env.AMP_DEV.get(prefix + value, "text");
}

export async function mappedEmailCode(env: Env, email: string): Promise<string | null> {
  return mappedCode(env, LOYAL_EMAIL_PREFIX, await emailHash(email));
}

export async function customerCodeByEmail(env: Env, email: string): Promise<string | null> {
  const needle = email.trim().toLowerCase();
  if (!needle) return null;
  let cursor: string | undefined;
  do {
    const page = await env.AMP_DEV.list({ prefix: CUST_PREFIX, limit: 500, cursor });
    for (const key of page.keys) {
      const raw = await env.AMP_DEV.get(key.name, "text");
      if (!raw) continue;
      try {
        const record = JSON.parse(raw) as { contact?: { email?: unknown } };
        if (typeof record.contact?.email === "string" && record.contact.email.toLowerCase() === needle) {
          return key.name.slice(CUST_PREFIX.length);
        }
      } catch {
        /* One corrupt customer record must not block the card lookup. */
      }
    }
    cursor = page.cursor;
  } while (cursor);
  return null;
}

export async function unusedCode(env: Env): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = newCode();
    if (!CODE_RE.test(code)) continue;
    const [card, customer] = await Promise.all([
      env.AMP_DEV.get(LOYAL_PREFIX + code, "text"),
      env.AMP_DEV.get(CUST_PREFIX + code, "text"),
    ]);
    if (!card && !customer) return code;
  }
  throw new Error("Could not allocate a stamp-card code.");
}

export function canLink(account: LoyaltyAccount, state: LoyaltyMemberState): boolean {
  if (!state.email) return false;
  if (account.email && account.email.toLowerCase() !== state.email.toLowerCase()) return false;
  return !account.memberSub || account.memberSub === state.sub;
}

export async function stateForMember(env: Env, member: Member): Promise<LoyaltyMemberState> {
  if (!member.sub) {
    return {
      sub: "",
      email: member.email,
      plan: member.plan,
      status: "unverified",
      active: true,
      periodEnd: member.plan === "free" ? 0 : member.exp * 1000,
    };
  }
  return (await stateForSub(env, member.sub, member.email, member.plan)) ?? {
    sub: member.sub,
    email: member.email,
    plan: member.plan,
    status: "unverified",
    active: true,
    periodEnd: member.exp * 1000,
  };
}

export async function stateForSub(
  env: Env,
  sub: string,
  fallbackEmail = "",
  fallbackPlan = "monthly",
): Promise<LoyaltyMemberState | null> {
  if (!sub) return null;
  const live = await getSubscription(env, sub);
  if (live.ok && live.data) {
    const status = String(live.data.status ?? "unknown");
    return {
      sub,
      email: fallbackEmail,
      plan: subscriptionPlan(env, live.data),
      status,
      active: ACTIVE.has(status),
      periodEnd: subscriptionPeriodEnd(live.data) * 1000,
    };
  }
  const raw = await env.AMP_DEV.get(SUB_PREFIX + sub, "text");
  if (raw) {
    try {
      const saved = JSON.parse(raw) as { status?: unknown; plan?: unknown; email?: unknown; periodEnd?: unknown };
      const status = typeof saved.status === "string" ? saved.status : "unknown";
      return {
        sub,
        email: typeof saved.email === "string" ? saved.email : fallbackEmail,
        plan: typeof saved.plan === "string" ? saved.plan : fallbackPlan,
        status,
        active: ACTIVE.has(status),
        periodEnd: typeof saved.periodEnd === "number" ? saved.periodEnd : 0,
      };
    } catch {
      /* A corrupt cache falls through to the same fail-open rule as membership. */
    }
  }
  return { sub, email: fallbackEmail, plan: fallbackPlan, status: "unverified", active: true, periodEnd: 0 };
}

function expireDueCards(account: LoyaltyAccount, now: number): boolean {
  let changed = false;
  for (const card of account.cards) {
    if (card.status === "frozen" || now <= card.expiresAt) continue;
    let cardChanged = false;
    if (card.status === "active") {
      card.status = "expired";
      cardChanged = true;
    }
    for (const reward of card.rewards) {
      if (reward.status !== "available") continue;
      reward.status = "expired";
      cardChanged = true;
    }
    if (cardChanged) {
      event(card, "expired", now);
      changed = true;
    }
  }
  return changed;
}

export function syncAccount(account: LoyaltyAccount, state: LoyaltyMemberState | null, now = Date.now()): boolean {
  let changed = false;
  const renewed = Boolean(state?.periodEnd && state.periodEnd > account.paidThrough);

  if (state) {
    if (state.sub && account.memberSub !== state.sub) {
      account.memberSub = state.sub;
      changed = true;
    }
    if (state.email && account.email !== state.email) {
      account.email = state.email;
      changed = true;
    }
    if (state.periodEnd > account.paidThrough) {
      account.paidThrough = state.periodEnd;
      changed = true;
    }
  }

  let card = account.cards[account.currentCard];
  if (!card) {
    appendCard(account, newCard(account.tier, 0, now));
    card = account.cards[account.currentCard];
    changed = true;
  }

  if (state?.active) {
    const nextTier = tierForPlan(state.plan);
    if (nextTier === "free") {
      // A free trial never renews, even when a Google identity is still active.
    } else if (account.tier === "free") {
      if (card.status === "completed" || card.status === "expired") {
        appendCard(account, newCard(nextTier, 0, now));
        card = account.cards[account.currentCard];
      } else {
        card.tier = nextTier;
        card.startedAt = now;
        card.expiresAt = plusMonths(now, CARD_MONTHS);
        card.frozenAt = null;
        card.status = "active";
        ensureRewards(card, now);
      }
      account.tier = nextTier;
      changed = true;
    } else if (account.tier !== nextTier) {
      const wasYearly = account.tier === "yearly";
      account.tier = nextTier;
      card.tier = nextTier;
      if (nextTier === "yearly" && !wasYearly) card.index = 0;
      ensureRewards(card, now);
      changed = true;
    }
  }

  if (state && !state.active && account.tier !== "free" && card.status === "active") {
    card.status = "frozen";
    card.frozenAt = now;
    event(card, "freeze", now);
    changed = true;
  }

  if (state?.active && card.status === "frozen") {
    const pausedFor = card.frozenAt ? Math.max(0, now - card.frozenAt) : 0;
    card.expiresAt += pausedFor;
    card.frozenAt = null;
    card.status = "active";
    event(card, "resume", now);
    changed = true;
  }

  if (expireDueCards(account, now)) changed = true;
  card = account.cards[account.currentCard];

  if (state?.active && (card.status === "completed" || card.status === "expired")) {
    if (account.tier === "monthly") {
      appendCard(account, newCard("monthly", card.index + 1, now));
      changed = true;
    } else if (account.tier === "yearly" && card.index === 0) {
      appendCard(account, newCard("yearly", 1, now, true));
      changed = true;
    } else if (account.tier === "yearly" && renewed) {
      appendCard(account, newCard("yearly", 0, now));
      changed = true;
    }
  }

  return changed;
}

export function addStamp(account: LoyaltyAccount, now = Date.now()): string {
  const card = account.cards[account.currentCard];
  if (!card || card.status !== "active") return "This card is not active right now.";
  if (card.stamps >= card.maxStamps) return "This card is already full.";
  card.stamps += 1;
  ensureRewards(card, now);
  event(card, "stamp", now);
  if (card.stamps >= card.maxStamps) {
    card.status = "completed";
    event(card, "card", now);
  }
  return "";
}

export function redeemReward(account: LoyaltyAccount, cardIndex: number, milestone: LoyaltyMilestone, now = Date.now()): string {
  const card = account.cards[cardIndex];
  if (!card) return "That card no longer exists.";
  const reward = card.rewards.find((item) => item.milestone === milestone);
  if (!reward) return "That reward has not been earned.";
  if (reward.status === "used") return "That reward was already used.";
  if (reward.status === "expired") return "That reward has expired.";
  if (now > card.expiresAt && card.status !== "frozen") return "That reward has expired.";
  reward.status = "used";
  reward.usedAt = now;
  event(card, "reward", now, milestone);
  return "";
}
