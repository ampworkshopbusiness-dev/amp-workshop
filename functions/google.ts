import { timingSafeEqual, hmac, type Env } from "./lib";

/**
 * The Google half of "sign in with Google".
 *
 * Nothing here trusts the browser. The code Google hands back is exchanged
 * server-to-server with the client secret, and the id_token's RS256 signature is
 * verified against Google's published keys before a single claim is read - a forged
 * token, or a token minted for a different app, never gets past `verifyIdToken`.
 *
 * What the site takes from the token is only what a purchase already implies: the
 * verified email. That email is looked up in Stripe to find the subscription, so
 * signing in proves nothing on its own - it just tells the site which customer to ask
 * Stripe about. The member cookie it mints is the same one checkout mints.
 */

export interface GoogleIdentity {
  email: string;
  name: string;
  sub: string;
}

const AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const JWKS_ENDPOINT = "https://www.googleapis.com/oauth2/v3/certs";

/** openid is implicit; email is the one claim this site has a use for. */
export const GOOGLE_SCOPE = "openid email profile";

export function googleAuthUrl(env: Env, redirectUri: string, state: string): string {
  const form = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID ?? "",
    redirect_uri: redirectUri,
    response_type: "code",
    scope: GOOGLE_SCOPE,
    access_type: "online",
    prompt: "select_account",
    state,
  });
  return `${AUTH_ENDPOINT}?${form}`;
}

interface TokenReply {
  id_token?: string;
  error?: string;
  error_description?: string;
}

export async function exchangeCode(
  env: Env,
  code: string,
  redirectUri: string,
): Promise<{ ok: true; idToken: string } | { ok: false; error: string }> {
  let res: Response;
  try {
    res = await fetch(TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID ?? "",
        client_secret: env.GOOGLE_CLIENT_SECRET ?? "",
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }).toString(),
    });
  } catch {
    return { ok: false, error: "Could not reach Google." };
  }
  let out: TokenReply = {};
  try {
    out = (await res.json()) as TokenReply;
  } catch {
    /* handled below */
  }
  if (!res.ok || !out.id_token) {
    return { ok: false, error: out.error_description ?? "Google refused that sign-in." };
  }
  return { ok: true, idToken: out.id_token };
}

/* --------------------------------------------------------------- id_token ---- */

const b64urlToBytes = (value: string): Uint8Array => {
  const s = value.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(s + "=".repeat((4 - (s.length % 4)) % 4));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
};

const b64urlToJson = (value: string): Record<string, unknown> => {
  try {
    return JSON.parse(new TextDecoder().decode(b64urlToBytes(value))) as Record<string, unknown>;
  } catch {
    return {};
  }
};

interface Jwk {
  kid?: string;
  kty?: string;
  n?: string;
  e?: string;
  alg?: string;
}

let jwksCache: { at: number; keys: Jwk[] } | null = null;

async function googleKeys(): Promise<Jwk[]> {
  /* Cached for an hour: the keys rotate rarely, and this runs once per sign-in. */
  if (jwksCache && Date.now() - jwksCache.at < 60 * 60 * 1000) return jwksCache.keys;
  let keys: Jwk[] = [];
  try {
    const res = await fetch(JWKS_ENDPOINT, { cf: { cacheTtl: 3600 } });
    const out = (await res.json()) as { keys?: Jwk[] };
    keys = Array.isArray(out.keys) ? out.keys : [];
  } catch {
    /* An unreachable key set must mean "not verified", never "assume fine". */
  }
  jwksCache = { at: Date.now(), keys };
  return keys;
}

/**
 * Verifies the id_token the way the spec says: signature against Google's keys, then
 * issuer, audience and expiry. Returns the identity only if every check passes.
 */
export async function verifyIdToken(env: Env, idToken: string): Promise<GoogleIdentity | null> {
  const parts = idToken.split(".");
  if (parts.length !== 3) return null;
  const header = b64urlToJson(parts[0]);
  const claims = b64urlToJson(parts[1]);
  const kid = typeof header.kid === "string" ? header.kid : "";
  if (!kid) return null;

  const key = (await googleKeys()).find((k) => k.kid === kid && k.kty === "RSA");
  if (!key?.n || !key.e) return null;

  const material = await crypto.subtle.importKey(
    "jwk",
    { kty: "RSA", n: key.n, e: key.e, alg: "RS256", ext: true },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const signature = b64urlToBytes(parts[2]);
  const data = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  const good = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", material, signature, data);
  if (!good) return null;

  if (claims.iss !== "https://accounts.google.com" && claims.iss !== "accounts.google.com") return null;
  if (claims.aud !== env.GOOGLE_CLIENT_ID) return null;
  const exp = typeof claims.exp === "number" ? claims.exp : 0;
  if (exp * 1000 < Date.now()) return null;
  if (claims.email_verified !== true) return null;
  const email = typeof claims.email === "string" ? claims.email.toLowerCase() : "";
  if (!email) return null;

  return {
    email,
    name: typeof claims.name === "string" ? claims.name : "",
    sub: typeof claims.sub === "string" ? claims.sub : "",
  };
}

/* ------------------------------------------------------------------- state --- */

/**
 * A one-use nonce for the OAuth redirect, signed with MEMBER_TOKEN so the callback
 * can tell our own outbound link from a link someone else assembled. Ten minutes.
 */
export async function mintState(env: Env): Promise<string> {
  const nonce = b64url(crypto.getRandomValues(new Uint8Array(12)));
  return `${nonce}.${await hmac(env.MEMBER_TOKEN ?? "", nonce)}`;
}

export async function stateOk(env: Env, state: string | null): Promise<boolean> {
  if (!env.MEMBER_TOKEN || !state) return false;
  const [nonce, sig] = state.split(".");
  if (!nonce || !sig) return false;
  return timingSafeEqual(await hmac(env.MEMBER_TOKEN, nonce), sig);
}

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
