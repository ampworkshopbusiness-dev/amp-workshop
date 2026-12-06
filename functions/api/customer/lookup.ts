import { CUST_PREFIX, json, readMember, type Env } from "../../lib";

/**
 * A member's saved bike and message thread follow them to a new computer.
 *
 * The credential for those records has always been the six-character code in the
 * browser's localStorage - useless on a fresh device. After a Google sign-in the member
 * cookie carries an email Stripe already charged, so this endpoint scans the records
 * for one claiming that address and hands back its code, which the client then puts
 * where the dock expects it.
 *
 * One honest limit: the email inside a customer record was typed by whoever created
 * it, not verified. The worst case is a member being handed the code to a junk record
 * someone else filled with their address - a confusion, not a leak, since the person
 * who typed the address already knew that record's contents. Worth knowing, not worth
 * an identity database.
 */
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const member = await readMember(request, env);
  if (!member?.email) {
    return json({ error: "No membership is signed in on this browser." }, 401, {
      "cache-control": "no-store",
    });
  }

  const needle = member.email.toLowerCase();
  let cursor: string | undefined;
  do {
    const page = await env.AMP_DEV.list({ prefix: CUST_PREFIX, limit: 500, cursor });
    for (const key of page.keys) {
      const raw = await env.AMP_DEV.get(key.name, "text");
      if (!raw) continue;
      try {
        const rec = JSON.parse(raw) as { contact?: { email?: string } };
        if ((rec.contact?.email ?? "").toLowerCase() === needle) {
          const code = key.name.slice(CUST_PREFIX.length);
          return json({ code }, 200, { "cache-control": "no-store" });
        }
      } catch {
        /* One corrupt record must not sink the lookup. */
      }
    }
    cursor = page.cursor;
  } while (cursor);

  return json({ code: null }, 200, { "cache-control": "no-store" });
};
