import { VIDEO_CALL_CENTS } from "../src/config/videoCall";
import { LEAD_PREFIX, LEAD_TTL_S, type Env } from "./lib";

/** Files a paid video call in the Log beside the request it belongs to. Safe to run twice. */
export async function recordVideoCall(env: Env, session: Record<string, unknown>): Promise<boolean> {
  const id = typeof session.id === "string" ? session.id : "";
  const paid = Number(session.amount_subtotal);
  if ((session.metadata as { kind?: unknown } | null)?.kind !== "video_call" || session.payment_status !== "paid") return false;
  if (!/^cs_[A-Za-z0-9_]{10,200}$/.test(id) || !(paid > 0) || paid % VIDEO_CALL_CENTS) return false;
  const hours = paid / VIDEO_CALL_CENTS;
  const who = (session.customer_details ?? {}) as { email?: unknown; name?: unknown };
  const lead = {
    id: `video-${id.slice(-24)}`,
    at: Date.now(),
    contact: typeof who.email === "string" ? who.email : "",
    bike: "",
    zip: "",
    message: `Paid $${paid / 100} for ${hours} hour${hours === 1 ? "" : "s"}.${typeof who.name === "string" ? ` Name: ${who.name}` : ""}`,
    page: "/requests",
    symptomId: "",
    suspectId: "",
    context: "Paid: Video diagnosis call",
    status: "new",
  };
  await env.AMP_DEV.put(LEAD_PREFIX + lead.id, JSON.stringify(lead), { expirationTtl: LEAD_TTL_S });
  return true;
}
