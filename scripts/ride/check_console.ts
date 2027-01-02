/** The owner's console: every command read the way it was typed, and the bikes that ride along. */
import { readCommand, suggest, type Command } from "../../src/ride/console";
import { cleanGift } from "../../src/config/rooms";
import { ITEMS } from "../../src/ride/gifts";
import { createCrew } from "../../src/ride/crew";

let bad = 0;
const ok = (is: boolean, what: string) => {
  if (!is) bad++;
  console.log(`${is ? "ok  " : "FAIL"} ${what}`);
};
const reads = (typed: string, want: Command) => ok(JSON.stringify(readCommand(typed)) === JSON.stringify(want), `${typed} -> ${JSON.stringify(readCommand(typed))}`);
reads("/fly", { do: "fly" });
reads("FLY", { do: "fly" });
reads("/debug", { do: "debug" });
reads("/jump 4", { do: "jump", times: 4 });
reads("/jump", { do: "jump", times: 1 });
reads("/run 2.5x", { do: "run", times: 2.5 });
reads("/run 9999", { do: "run", times: 10 });
reads("/run fast", { do: "wrong", about: "run" });
reads("/run -2", { do: "wrong", about: "run" });
reads("/spawn traffic 6", { do: "spawn", what: "traffic", n: 6 });
reads("/spawn animals", { do: "spawn", what: "animals", n: 4 });
reads("/spawn bike", { do: "spawn", what: "bikes", n: 1 });
reads("/spawn bikes 0", { do: "spawn", what: "bikes", n: 0 });
reads("/spawn bikes 99", { do: "spawn", what: "bikes", n: 4 });
reads("/spawn dragon", { do: "wrong", about: "spawn" });
reads("/gift", { do: "who" });
reads("/gift me coins 500", { do: "gift", to: "me", gift: { kind: "coins", n: 500 } });
reads("/gift Big Al coins500", { do: "gift", to: "Big Al", gift: { kind: "coins", n: 500 } });
reads("/gift coins 50", { do: "gift", to: "", gift: { kind: "coins", n: 50 } });
reads("/gift Rider 2 loot", { do: "gift", to: "Rider 2", gift: { kind: "loot", n: 1 } });
reads("/gift everyone loot 3", { do: "gift", to: "everyone", gift: { kind: "loot", n: 3 } });
reads("/gift me coins", { do: "wrong", about: "gift" });
reads("/gift me coins -5", { do: "wrong", about: "gift" });
reads("/teleport", { do: "wrong", about: null });
ok(suggest("/", []).length === 7 && suggest("/fl", [])[0] === "/fly", "/ offers every command, /fl offers fly");
ok(suggest("/gift B", ["Big Al"])[0] === "/gift Big Al ", "a name can be finished");
ok(suggest("/gift Big Al c", ["Big Al"])[0] === "/gift Big Al coins ", "then what to give");

const item = (to: string, id: string): Command => ({ do: "gift", to, gift: { kind: "item", id } });
reads("/gift Big Al motor 5000-hub", item("Big Al", "m-5000-hub"));
reads("/gift me battery 72v", item("me", "b-20"));
reads("/gift me battery 72", item("me", "b-20"));
reads("/gift everyone skin Tiger", item("everyone", "tiger"));
reads("/gift me frame heavy", item("me", "frame-heavy"));
reads("/gift me blueprints 5", { do: "gift", to: "me", gift: { kind: "blueprints", n: 5 } });
reads("/gift Big Al member 30", { do: "gift", to: "Big Al", gift: { kind: "member", n: 30 } });
reads("/gift Big Al membership", { do: "gift", to: "Big Al", gift: { kind: "member", n: 30 } });
reads("/gift Big Al member 9999", { do: "gift", to: "Big Al", gift: { kind: "member", n: 365 } });
ok(!cleanGift({ kind: "member", n: 366 }) && !cleanGift({ kind: "member", n: 0 }), "a year of membership at most");
reads("/gift motor", { do: "pick", shelf: "motor" });
reads("/gift me skin plaid", { do: "pick", shelf: "skin" });
reads("/help", { do: "help", about: null });
reads("/help gift", { do: "help", about: "gift" });
ok(suggest("/gift Big Al skin t", ["Big Al"]).join() === "/gift Big Al skin tiger,/gift Big Al skin toxic", "then which one");
for (const [shelf, list] of Object.entries(ITEMS)) {
  ok(list.length > 2 && new Set(list.map((i) => i.short)).size === list.length, `${list.length} to pick from under ${shelf}: ${list.map((i) => i.short).join(" ")}`);
  ok(list.every((i) => cleanGift({ kind: "item", id: i.id })), `and the server takes every ${shelf}`);
}
ok(!cleanGift({ kind: "item", id: "m-1" }) && !cleanGift({ kind: "item", id: "nope" }) && !cleanGift({ kind: "coins", n: 1e9 }) && !cleanGift({ kind: "toString", n: 1 }), "and nothing made up");

const crew = createCrew(() => 0);
crew.set(3);
let [x, z, yaw] = [0, 0, 0];
let [jump, close, off] = [0, Infinity, 0];
let was = crew.step({ x, y: 0, z, yaw }, 1 / 60);
for (let i = 0; i < 1800; i++) {
  yaw += Math.sin(i / 90) * 0.012;
  x += (Math.sin(yaw) * 15) / 60;
  z -= (Math.cos(yaw) * 15) / 60;
  const now = crew.step({ x, y: 0, z, yaw }, 1 / 60);
  for (const [k, p] of now.entries()) {
    jump = Math.max(jump, Math.hypot(p[0] - was[k][0], p[2] - was[k][2]));
    close = Math.min(close, Math.hypot(p[0] - x, p[2] - z));
    if (i > 120) off = Math.max(off, Math.abs(p[6] - 15));
  }
  was = now;
}
ok(was.length === 3 && jump < 0.45, `three bikes ride along with no jumps (most in a frame ${jump.toFixed(2)} m)`);
ok(close > 4, `never on top of the rider (closest ${close.toFixed(1)} m)`);
ok(off < 2.5, `at the rider's own speed (most off ${off.toFixed(1)} m/s)`);
const waits = crew.step(null, 1 / 60);
ok(waits.length === 3 && Math.hypot(waits[0][0] - was[0][0], waits[0][2] - was[0][2]) < 0.7, "they wait while the rider is on foot");
if (bad) process.exit(1);
