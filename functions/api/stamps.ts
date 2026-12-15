import {
  CODE_RE,
  CUST_PREFIX,
  LOYAL_OP_PREFIX,
  LOYAL_SUB_PREFIX,
  allowed,
  clipText,
  clientKey,
  denied,
  gated,
  json,
  noToken,
  normalizeCode,
  readGUser,
  readJson,
  readMember,
  throttle,
  type Env,
} from "../lib";
import {
  addStamp,
  canLink,
  commitAccount,
  createAccount,
  customerCodeByEmail,
  loadAccount,
  mappedCode,
  mappedEmailCode,
  ownerView,
  publicView,
  redeemReward,
  stateForMember,
  stateForSub,
  syncAccount,
  unusedCode,
  type LoyaltyMemberState,
  type LoyaltyMilestone,
} from "../loyalty";

const bad = (message: string) => json({ error: message }, 400);
const missing = (message: string) => json({ error: message }, 404);
const conflict = (message: string, account?: unknown) => json({ error: message, ...(account ? { account } : {}) }, 409);

async function customer(env: Env, code: string): Promise<{ exists: boolean; email: string }> {
  const raw = await env.AMP_DEV.get(CUST_PREFIX + code, "text");
  if (!raw) return { exists: false, email: "" };
  try {
    const record = JSON.parse(raw) as { contact?: { email?: unknown } };
    return { exists: true, email: typeof record.contact?.email === "string" ? record.contact.email : "" };
  } catch {
    return { exists: true, email: "" };
  }
}

function sameEmail(a: string, b: string): boolean {
  return Boolean(a && b && a.toLowerCase() === b.toLowerCase());
}

async function memberCode(env: Env, state: LoyaltyMemberState): Promise<string> {
  if (state.sub) {
    const bySub = await mappedCode(env, LOYAL_SUB_PREFIX, state.sub);
    if (bySub) return bySub;
  }
  if (state.email) {
    const byEmail = await mappedEmailCode(env, state.email);
    if (byEmail) return byEmail;
    const byCustomer = await customerCodeByEmail(env, state.email);
    if (byCustomer) return byCustomer;
  }
  return unusedCode(env);
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const owner = url.searchParams.get("admin") === "1";
  if (owner) {
    if (!env.DEV_TOKEN) return noToken();
    if (!(await allowed(request, env))) return denied();
  }

  const code = normalizeCode(url.searchParams.get("code"));
  if (code && !CODE_RE.test(code)) return bad("That code is not the shape we hand out.");

  const now = Date.now();
  const member = await readMember(request, env);
  const google = member ? null : await readGUser(request, env);
  const identity = member ?? (google ? { email: google.email, plan: "free", sub: "", exp: google.exp } : null);
  const memberState = identity ? await stateForMember(env, identity) : null;
  let account = null;
  let state: LoyaltyMemberState | null = null;
  let changed = false;

  if (code) {
    account = await loadAccount(env, code);
    if (!account) {
      const saved = await customer(env, code);
      if (!saved.exists) {
        const room = await throttle(env, `stamp-guess:${await clientKey(request, "stamp-guess")}`, 20, 600);
        if (!room.allowed) return gated(room.retryAfter);
        return missing("No stamp card under that code yet.");
      }
      const linked = memberState && sameEmail(saved.email, memberState.email) ? memberState : null;
      account = createAccount(code, saved.email, linked, now);
      changed = true;
    } else if (memberState && canLink(account, memberState)) {
      if (account.memberSub !== memberState.sub) {
        account.memberSub = memberState.sub;
        changed = true;
      }
      if (memberState.email && account.email !== memberState.email) {
        account.email = memberState.email;
        changed = true;
      }
    }
    state = memberState && account.memberSub === memberState.sub
      ? memberState
      : account.memberSub
        ? await stateForSub(env, account.memberSub, account.email, account.tier)
        : null;
  } else {
    if (owner) return bad("Enter a customer code.");
    if (!memberState) {
      return json({ error: "Save a bike or sign in to open a stamp card." }, 401, { "cache-control": "no-store" });
    }
    const resolved = await memberCode(env, memberState);
    account = await loadAccount(env, resolved);
    if (!account) {
      account = createAccount(resolved, memberState.email, memberState, now);
      changed = true;
    } else if (canLink(account, memberState)) {
      if (account.memberSub !== memberState.sub) {
        account.memberSub = memberState.sub;
        changed = true;
      }
      if (memberState.email && account.email !== memberState.email) {
        account.email = memberState.email;
        changed = true;
      }
    }
    state = memberState;
  }

  if (syncAccount(account, state, now)) changed = true;
  if (changed) await commitAccount(env, account);
  return json(owner ? ownerView(account) : publicView(account), 200, { "cache-control": "no-store" });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DEV_TOKEN) return noToken();
  if (!(await allowed(request, env))) return denied();

  let body: {
    code?: unknown;
    action?: unknown;
    card?: unknown;
    milestone?: unknown;
    expectedRev?: unknown;
    mutationId?: unknown;
  } = {};
  try {
    body = await readJson<typeof body>(request);
  } catch {
    return bad("Send a JSON body.");
  }

  const code = normalizeCode(body.code);
  if (!CODE_RE.test(code)) return bad("Enter the six-character customer code.");
  if (body.action !== "stamp" && body.action !== "reward") return bad("Unknown stamp-card action.");
  if (typeof body.expectedRev !== "number" || !Number.isFinite(body.expectedRev)) {
    return bad("Reload the card before changing it.");
  }
  const mutationId = clipText(body.mutationId, 80).replace(/[^A-Za-z0-9_-]/g, "");
  const operationKey = mutationId ? LOYAL_OP_PREFIX + code + ":" + mutationId : "";

  if (operationKey && (await env.AMP_DEV.get(operationKey, "text"))) {
    const existing = await loadAccount(env, code);
    if (existing) return json(ownerView(existing), 200, { "cache-control": "no-store" });
  }

  const room = await throttle(env, `stamp-write:${code}`, 1, 1);
  if (!room.allowed) return gated(room.retryAfter);

  const account = await loadAccount(env, code);
  if (!account) return missing("No stamp card under that code yet.");
  if (account.rev !== body.expectedRev) return conflict("The card changed while this screen was open. Reload it and try again.", ownerView(account));

  const now = Date.now();
  const state = account.memberSub ? await stateForSub(env, account.memberSub, account.email, account.tier) : null;
  syncAccount(account, state, now);

  let error = "";
  if (body.action === "stamp") {
    error = addStamp(account, now);
  } else {
    const card = body.card;
    const milestone = body.milestone;
    if (typeof card !== "number" || !Number.isInteger(card) || card < 0) return bad("Choose a reward card.");
    if (milestone !== 2 && milestone !== 4 && milestone !== 5) return bad("Choose a reward milestone.");
    error = redeemReward(account, card, milestone as LoyaltyMilestone, now);
  }
  if (error) return conflict(error, ownerView(account));

  syncAccount(account, state, now);
  await commitAccount(env, account);
  if (operationKey) await env.AMP_DEV.put(operationKey, String(account.rev), { expirationTtl: 3600 });
  return json(ownerView(account), 200, { "cache-control": "no-store" });
};
