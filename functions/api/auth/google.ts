import { googleConfigured, json, type Env } from "../../lib";
import { googleAuthUrl, mintState } from "../../google";

/**
 * "Sign in with Google", step one: send the browser to Google's consent screen with a
 * signed one-use state value. The redirect back lands on
 * `/api/auth/google/callback`, a separate file, because Pages Functions map paths to
 * files.
 *
 * The state cookie is httpOnly and lasts ten minutes, so a callback that arrives
 * without it - assembled by someone else, or replayed hours later - is refused.
 */
const STATE_COOKIE = "ampgstate";
const STATE_TTL_S = 600;
/** Remembers which page asked for the sign-in. Only "course", "build", "friends" and "inventory" are ever acted on. */
const BACK_COOKIE = "ampgback";

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!googleConfigured(env)) {
    return json(
      { error: "Google sign-in is not configured on this deployment." },
      503,
      { "cache-control": "no-store" },
    );
  }
  if (!env.MEMBER_TOKEN) {
    return json({ error: "Membership is not configured on this deployment." }, 503, {
      "cache-control": "no-store",
    });
  }

  const url = new URL(request.url);
  const redirectUri = `${url.origin}/api/auth/google/callback`;
  const state = await mintState(env);
  const secure = url.protocol === "https:";

  const headers = new Headers({ location: googleAuthUrl(env, redirectUri, state), "cache-control": "no-store" });
  headers.append(
    "set-cookie",
    `${STATE_COOKIE}=${encodeURIComponent(state)}; Path=/api/auth/google; HttpOnly;${secure ? " Secure;" : ""} SameSite=Lax; Max-Age=${STATE_TTL_S}`,
  );
  const to = url.searchParams.get("to");
  const back = to === "course" || to === "build" || to === "friends" || to === "inventory" ? to : "";
  headers.append(
    "set-cookie",
    `${BACK_COOKIE}=${back}; Path=/api/auth/google; HttpOnly;${secure ? " Secure;" : ""} SameSite=Lax; Max-Age=${back ? STATE_TTL_S : 0}`,
  );
  return new Response(null, { status: 302, headers });
};

export { BACK_COOKIE, STATE_COOKIE, STATE_TTL_S };
