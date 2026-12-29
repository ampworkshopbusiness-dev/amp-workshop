import { useEffect, useSyncExternalStore } from "react";
import { useWallet } from "./wallet";

/**
 * Whether this browser has entered a looks code. The server checks the code; this only remembers
 * which one was accepted, and drops it when the server says it no longer works.
 */
const KEY = "amp.looks";
let code: string | null = null;
let asked = false;
const listeners = new Set<() => void>();

function read(): string {
  if (code !== null) return code;
  try {
    code = localStorage.getItem(KEY) ?? "";
  } catch {
    code = "";
  }
  return code;
}

function keep(next: string) {
  code = next;
  try {
    if (next) localStorage.setItem(KEY, next);
    else localStorage.removeItem(KEY);
  } catch {
    /* Private mode: it lasts until the page closes. */
  }
  listeners.forEach((f) => f());
}

/** True or false is the server's answer. It throws when there was no answer. */
async function check(value: string): Promise<boolean> {
  const res = await fetch("/api/looks", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code: value }),
  });
  const body = (await res.json().catch(() => null)) as { ok?: unknown; error?: string } | null;
  if (!res.ok || typeof body?.ok !== "boolean") throw new Error(body?.error);
  return body.ok;
}

export async function enterLooksCode(value: string): Promise<boolean> {
  const ok = await check(value);
  if (ok) keep(value.trim());
  return ok;
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

/** Looks and skins are open with a code, or for the shop's own account. */
export function useLooks(): boolean {
  const held = useSyncExternalStore(subscribe, read, () => "");
  const { unlimited } = useWallet();
  useEffect(() => {
    if (!held || asked) return;
    asked = true;
    check(held).then((ok) => ok || keep(""), () => {});
  }, [held]);
  return Boolean(held) || unlimited;
}
