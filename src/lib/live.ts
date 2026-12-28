import { PING_MS } from "../config/live";

/**
 * Tells the owner's live view that this tab is open and which page it shows. The number is made
 * up in memory, so closing or reloading the tab makes a new visitor and nothing is left behind.
 * A browser that asks not to be tracked sends nothing.
 */
let id = "";
let path = "";
let doing = "";
let from = "";
let timer = 0;

const quiet = () => {
  const n = navigator as Navigator & { globalPrivacyControl?: boolean };
  return n.webdriver || n.globalPrivacyControl === true || n.doNotTrack === "1";
};

function ping() {
  if (!path || document.visibilityState !== "visible") return;
  void fetch("/api/live", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id, path, doing, from, phone: matchMedia("(pointer: coarse)").matches }),
    keepalive: true,
  }).catch(() => {});
}

/** The page on screen. An empty one, for the owner's own pages, stops the pings. */
export function livePage(next: string) {
  if (quiet()) return;
  path = next;
  doing = "";
  if (!id) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => (b % 36).toString(36)).join("");
    try {
      const host = document.referrer ? new URL(document.referrer).hostname : "";
      from = (new URLSearchParams(location.search).get("utm_source") ?? (host === location.hostname ? "" : host)).toLowerCase().replace(/^www\./, "");
    } catch {
      /* No source is a fine answer. */
    }
    timer = window.setInterval(ping, PING_MS);
    document.addEventListener("visibilitychange", ping);
  }
  if (timer) ping();
}

export function liveDoing(what: string) {
  if (!id || doing === what) return;
  doing = what;
  ping();
}
