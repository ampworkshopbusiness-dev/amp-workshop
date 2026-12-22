import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { copy } from "../data/copy";
import { useEntitlement } from "../components/money/PremiumGate";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";
import type { PlanId, RenewalConsent } from "../config/membership";
import { confirmCheckout, probeCheckout, startCheckout } from "../lib/membership";
import { useBike } from "../lib/customer";
import { captchaConfigured, solve } from "../lib/captcha";
import { PlanCards } from "../components/money/PlanCards";
import { BrandMark } from "../components/ui/BrandMark";
import { ContactHelp } from "../components/money/ContactHelp";
import { StampCardExplainer } from "../components/money/StampCard";
import { GuideMotor3D } from "../components/money/GuideMotor3D";
import { rich } from "../components/ui/Rich";

type CheckoutState = "idle" | "confirming" | "success" | "cancelled" | "failed";

/** Split existing copy into sentences so a long lead can show its first line first. */
function sentences(text: string): string[] {
  return text.match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [text];
}

export function Passes() {
  const { unlocked, member, refresh } = useEntitlement();
  const bike = useBike();
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [state, setState] = useState<CheckoutState>("idle");
  const [busyPlan, setBusyPlan] = useState<PlanId | null>(null);
  const [error, setError] = useState("");
  const handledReturn = useRef(false);
  useSeo(pageMeta("/passes"));

  useEffect(() => {
    let live = true;
    void probeCheckout().then((ok) => {
      if (live) setConfigured(ok);
    });
    return () => {
      live = false;
    };
  }, []);

  /*
   * The return from Stripe. `session_id` is only a reference: `confirmCheckout` asks
   * Stripe for that session with the secret key, so a typed-in success URL proves
   * nothing. The query is cleared from the address bar so a refresh does not repeat it.
   */
  useEffect(() => {
    if (handledReturn.current) return;
    const params = new URLSearchParams(window.location.search);
    const outcome = params.get("checkout");
    const sessionId = params.get("session_id");
    if (outcome === "success" && sessionId) {
      handledReturn.current = true;
      setState("confirming");
      window.history.replaceState({}, "", "/passes");
      void confirmCheckout(sessionId)
        .then(async (next) => {
          await refresh();
          setState(next.active ? "success" : "failed");
        })
        .catch(() => setState("failed"));
    } else if (outcome === "cancelled") {
      handledReturn.current = true;
      setState("cancelled");
      window.history.replaceState({}, "", "/passes");
    }
  }, [refresh]);

  async function buy(plan: PlanId, consent: RenewalConsent) {
    if (configured !== true || busyPlan) return;
    setBusyPlan(plan);
    setError("");
    try {
      const token = captchaConfigured() ? await solve("checkout") : "";
      const url = await startCheckout(plan, token, consent);
      window.location.assign(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout could not be opened.");
      setBusyPlan(null);
    }
  }

  const memberPlan = member.plan === "monthly" ? copy.passes.tiers[1].name : member.plan === "yearly" ? copy.passes.tiers[2].name : "";
  const memberTone =
    member.plan === "monthly" ? copy.passes.tiers[1].tone : member.plan === "yearly" ? copy.passes.tiers[2].tone : "var(--volt)";

  /*
   * Whether this browser can already open a card. Two things make it so, and neither is a
   * lookup: `useBike().code` is the six characters under `amp.bike.code`, and `member.active`
   * is seeded from the `amp.member` hint before the entitlement reply lands - so the stamp
   * button's wording cannot change under a finger that is already tapping it. The card page
   * does its own identity check, which is why a wrong guess here only costs a sentence.
   */
  const hasCard = Boolean(bike.code || member.email || member.active);

  return (
    <div className="page passes-page">
      <header className="stack stack-2 passes-head">
        <h1 className="t-page">{copy.passes.h1}</h1>
        {/* Lead with the free promise; the longer reason sits one step down, same words. */}
        <p className="t-lead">{rich(sentences(copy.passes.lead)[0])}</p>
        {sentences(copy.passes.lead).length > 1 && (
          <p className="muted passes-lead-rest">{rich(sentences(copy.passes.lead).slice(1).join(" "))}</p>
        )}
      </header>

      {unlocked ? (
        <div
          className="panel"
          style={{
            padding: 18,
            marginBottom: 20,
            display: "grid",
            gap: 10,
            borderColor: "color-mix(in oklab, var(--volt) 35%, var(--line))",
            background:
              "linear-gradient(180deg, color-mix(in oklab, var(--volt) 10%, var(--panel)), var(--panel))",
          }}
        >
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <BrandMark size={20} />
            <strong style={{ fontSize: "calc(17px * var(--text-scale))" }}>{copy.passes.memberTitle}</strong>
            {memberPlan && (
              <span
                className="chip"
                style={{ color: memberTone, borderColor: `color-mix(in oklab, ${memberTone} 35%, var(--line))` }}
              >
                {memberPlan}
              </span>
            )}
          </div>
          <p className="muted" style={{ margin: 0, fontSize: "calc(14.2px * var(--text-scale))", lineHeight: 1.68 }}>
            {rich(copy.passes.memberBody)}
          </p>
          <Link to="/account" className="btn btn-ghost" style={{ justifySelf: "start" }}>
            {copy.passes.manageCta}
          </Link>
        </div>
      ) : null}

      {configured === false ? (
        <p className="warn-box" style={{ marginBottom: 20 }}>
          <b>{copy.passes.notReadyLead} </b>
          {copy.passes.notReadyBody}
        </p>
      ) : configured === true ? (
        <div className="passes-notice" role="note">
          <b>{copy.passes.noticeLead}</b>
          {sentences(copy.passes.noticeBody).map((line) => (
            <span key={line}>{line}</span>
          ))}
        </div>
      ) : null}

      {state === "confirming" && (
        <p className="muted" style={{ fontSize: "calc(14px * var(--text-scale))", marginBottom: 18 }}>
          {copy.passes.confirming}
        </p>
      )}
      {state === "success" && (
        <div
          className="panel"
          style={{
            padding: 18,
            marginBottom: 18,
            display: "grid",
            gap: 8,
            borderColor: "color-mix(in oklab, var(--volt) 35%, var(--line))",
            background:
              "linear-gradient(180deg, color-mix(in oklab, var(--volt) 10%, var(--panel)), var(--panel))",
          }}
        >
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <BrandMark size={18} />
            <strong style={{ fontSize: "calc(16.5px * var(--text-scale))" }}>{copy.passes.successTitle}</strong>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: "calc(14.2px * var(--text-scale))", lineHeight: 1.68 }}>
            {rich(copy.passes.successBody)}
          </p>
        </div>
      )}
      {state === "cancelled" && (
        <div className="panel" style={{ padding: 15, marginBottom: 18 }}>
          <strong style={{ fontSize: "calc(15px * var(--text-scale))" }}>{copy.passes.canceledTitle}</strong>
          <p className="muted" style={{ margin: "5px 0 0", fontSize: "calc(14px * var(--text-scale))", lineHeight: 1.65 }}>
            {copy.passes.canceledBody}
          </p>
        </div>
      )}
      {state === "failed" && (
        <div className="panel" style={{ padding: 15, marginBottom: 18 }}>
          <strong style={{ fontSize: "calc(15px * var(--text-scale))" }}>{copy.passes.failedTitle}</strong>
          <p className="muted" style={{ margin: "5px 0 0", fontSize: "calc(14px * var(--text-scale))", lineHeight: 1.65 }}>
            {copy.passes.failedBody}
          </p>
        </div>
      )}
      {error && (
        <p style={{ color: "var(--ds-cyan-soft)", fontSize: "calc(13.6px * var(--text-scale))", marginBottom: 16 }} role="alert">
          {error} <ContactHelp />
        </p>
      )}

      <div className="passes-section-head">
        <h2>Pick a plan</h2>
        <p>Compare what each plan includes. The free half stays free.</p>
      </div>

      <PlanCards configured={configured} unlocked={unlocked} busyPlan={busyPlan} onBuy={(plan, consent) => void buy(plan, consent)} />

      <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.65, margin: "14px 0 0", maxWidth: "72ch" }}>
        {copy.passes.smallPrint}
      </p>

      <div className="passes-section-head">
        <h2>Stamp card</h2>
        <p>Preview each plan’s card. Switching the preview never starts or changes a plan.</p>
      </div>
      <StampCardExplainer hasCard={hasCard} />

      <section className="passes-why" aria-labelledby="passes-why-title">
        <div className="passes-why-copy">
          <h2 id="passes-why-title" className="t-h2">{copy.passes.whyTitle}</h2>
          <p className="t-body">{copy.passes.whyBody}</p>
        </div>
        <GuideMotor3D />
      </section>
    </div>
  );
}
