/**
 * Cloudflare Turnstile, loaded on demand.
 *
 * The script is fetched only when a form actually needs it, because a visitor on a phone
 * should not pay for a bot-check library on a page that never asks them for one. Nothing
 * here decides whether a submission is trusted - the Pages Function verifies the token
 * server-side and fails closed. This module's job is to get a token, or report honestly
 * that it could not.
 *
 * With `VITE_TURNSTILE_SITE_KEY` unset, `solve()` resolves to an empty string and the
 * caller says so rather than pretending a check happened.
 */
const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

export const captchaSiteKey = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) ?? "";

/** Whether the widget is wired up on this build. Drives the honest wording on each form. */
export const captchaConfigured = () => captchaSiteKey.length > 0;

interface TurnstileApi {
  execute(
    container: HTMLElement,
    opts: {
      sitekey: string;
      action?: string;
      appearance?: "always" | "interaction-only" | "explicit";
      callback?: (token: string) => void;
      "error-callback"?: () => void;
      "expired-callback"?: () => void;
      "timeout-callback"?: () => void;
    },
  ): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let loader: Promise<TurnstileApi | null> | null = null;

function loadApi(): Promise<TurnstileApi | null> {
  if (typeof document === "undefined") return Promise.resolve(null);
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (loader) return loader;

  loader = new Promise<TurnstileApi | null>((resolve) => {
    const el = document.createElement("script");
    el.src = SRC;
    el.async = true;
    el.defer = true;
    /* A failed or timed-out load drops the cached promise and the dead tag, so the next
       submission tries again instead of returning an empty token for the rest of the tab. */
    const fail = () => {
      clearTimeout(timer);
      loader = null;
      el.remove();
      resolve(null);
    };
    const timer = setTimeout(fail, 6_000);
    el.onload = () => {
      clearTimeout(timer);
      const api = window.turnstile ?? null;
      if (!api) loader = null;
      resolve(api);
    };
    el.onerror = fail;
    document.head.appendChild(el);
  });
  return loader;
}

/**
 * Runs the challenge and resolves with a verification token, or "" if there is no widget,
 * the script was blocked, or the visitor did not clear it in time.
 *
 * `appearance: "always"` keeps the checkbox visible. The old `interaction-only` setting
 * hid the box while the error copy told the visitor to tap it, which is a dead end - a
 * visible box makes the instruction true and gives the check a real chance.
 */
export async function solve(action: string, timeoutMs = 12_000): Promise<string> {
  if (!captchaConfigured()) return "";
  const api = await loadApi();
  if (!api) return "";

  const host = document.createElement("div");
  /*
   * Kept on-screen rather than parked at -9999px: the box is always rendered, so an
   * offscreen host would hide the very prompt the visitor is asked to tick. Above the
   * settings dock (plus the safe-area inset), so the one thing that can block a save is
   * not behind the one thing that is always on screen.
   */
  host.style.cssText =
    "position:fixed;left:50%;transform:translateX(-50%);bottom:calc(96px + env(safe-area-inset-bottom));z-index:80;width:300px";
  document.body.appendChild(host);

  return new Promise<string>((resolve) => {
    let settled = false;
    const finish = (token: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      host.remove();
      resolve(token);
    };
    const timer = setTimeout(() => finish(""), timeoutMs);
    try {
      api.execute(host, {
        sitekey: captchaSiteKey,
        action,
        appearance: "always",
        callback: (token) => finish(token),
        "error-callback": () => finish(""),
        "expired-callback": () => finish(""),
        "timeout-callback": () => finish(""),
      });
    } catch {
      finish("");
    }
  });
}
