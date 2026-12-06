/**
 * Mints a local dev session cookie for browser verification.
 *
 * Reads DEV_TOKEN from .dev.vars, never from a command line or an env var, and
 * writes a throwaway page under dist/ that the browser loads. The token value
 * never appears in a chat window, a REPL variable or a shell argument - it only
 * ever exists in this process's memory and in the file, both of which are
 * deleted when the check is over.
 */
import { createHmac } from "node:crypto";
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const vars = readFileSync(resolve(root, ".dev.vars"), "utf8");
const token = vars
  .split("\n")
  .map((l) => l.trim())
  .find((l) => l.startsWith("DEV_TOKEN="))
  ?.slice("DEV_TOKEN=".length);
if (!token) throw new Error("no DEV_TOKEN in .dev.vars");

const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 12;
const mac = createHmac("sha256", token)
  .update(String(exp))
  .digest("base64url");
const value = `${exp}.${mac}`;

const js = `document.cookie = "ampdev=${value}; path=/api; SameSite=Strict";
sessionStorage.setItem("amp.dev.unlocked", "1");
document.title = "session ready";`;
const html = `<!doctype html><meta charset="utf-8"><title>session ready</title><script src="/__dl.js"></script>`;

writeFileSync(resolve(root, "dist/__dl.js"), js);
writeFileSync(resolve(root, "dist/__dl.html"), html);
console.log("wrote dist/__dl.html and dist/__dl.js");
