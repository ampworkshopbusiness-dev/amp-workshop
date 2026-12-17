import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { CSSProperties } from "react";
import { symptoms } from "../data";
import { copy } from "../data/copy";
import { Scene } from "../components/anim/Scene";
import { useEntitlement } from "../components/money/PremiumGate";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";
import type { PlanId, RenewalConsent } from "../config/membership";
import { confirmCheckout, probeCheckout, startCheckout } from "../lib/membership";
import { useBike } from "../lib/customer";
import { captchaConfigured, solve } from "../lib/captcha";
import { PlanCards } from "../components/money/PlanCards";
import { ContactHelp } from "../components/money/ContactHelp";
import { StampCardExplainer } from "../components/money/StampCard";
import { rich } from "../components/ui/Rich";

const premiumCauses = symptoms.flatMap((s) =>
  s.causes.filter((c) => c.premium).map((c) => ({ symptom: s, cause: c })),
);

type CheckoutState = "idle" | "confirming" | "success" | "cancelled" | "failed";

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
      <header className="stack stack-2" style={{ maxWidth: 680, marginBottom: 24 }}>
        <h1 className="t-page">{copy.passes.h1}</h1>
        <p className="t-lead">{rich(copy.passes.lead)}</p>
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
            <svg width="20" height="20" viewBox="0 0 64 64" aria-hidden>
              <path d="M34 12 20 36h9l-3 16 18-26h-10l4-14z" fill="var(--volt)" />
            </svg>
            <strong style={{ fontSize: 17 }}>{copy.passes.memberTitle}</strong>
            {memberPlan && (
              <span
                className="chip"
                style={{ color: memberTone, borderColor: `color-mix(in oklab, ${memberTone} 35%, var(--line))` }}
              >
                {memberPlan}
              </span>
            )}
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 14.2, lineHeight: 1.68 }}>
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
        <p className="warn-box" style={{ marginBottom: 20 }}>
          <b>{copy.passes.noticeLead} </b>
          {copy.passes.noticeBody}
        </p>
      ) : null}

      {state === "confirming" && (
        <p className="muted" style={{ fontSize: 14, marginBottom: 18 }}>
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
            <svg width="18" height="18" viewBox="0 0 64 64" aria-hidden>
              <path d="M34 12 20 36h9l-3 16 18-26h-10l4-14z" fill="var(--volt)" />
            </svg>
            <strong style={{ fontSize: 16.5 }}>{copy.passes.successTitle}</strong>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 14.2, lineHeight: 1.68 }}>
            {rich(copy.passes.successBody)}
          </p>
        </div>
      )}
      {state === "cancelled" && (
        <div className="panel" style={{ padding: 15, marginBottom: 18 }}>
          <strong style={{ fontSize: 15 }}>{copy.passes.canceledTitle}</strong>
          <p className="muted" style={{ margin: "5px 0 0", fontSize: 14, lineHeight: 1.65 }}>
            {copy.passes.canceledBody}
          </p>
        </div>
      )}
      {state === "failed" && (
        <div className="panel" style={{ padding: 15, marginBottom: 18 }}>
          <strong style={{ fontSize: 15 }}>{copy.passes.failedTitle}</strong>
          <p className="muted" style={{ margin: "5px 0 0", fontSize: 14, lineHeight: 1.65 }}>
            {copy.passes.failedBody}
          </p>
        </div>
      )}
      {error && (
        <p style={{ color: "var(--danger)", fontSize: 13.6, marginBottom: 16 }} role="alert">
          {error} <ContactHelp />
        </p>
      )}

      <PlanCards configured={configured} unlocked={unlocked} busyPlan={busyPlan} onBuy={(plan, consent) => void buy(plan, consent)} />

      <p className="muted" style={{ fontSize: 12.8, lineHeight: 1.65, margin: "14px 0 0", maxWidth: "72ch" }}>
        {copy.passes.smallPrint}
      </p>

      <StampCardExplainer hasCard={hasCard} />

      <section style={{ marginTop: 42 }}>
        <h2 className="t-kicker" style={{ "--tone": "var(--warn)", marginBottom: 14 } as CSSProperties}>
          {copy.passes.premiumTitle}
        </h2>
        {!premiumCauses.length ? (
          <p className="t-sm">{copy.passes.premiumEmpty}</p>
        ) : (
          <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))" }}>
            {premiumCauses.map(({ symptom, cause }) => (
              <Link
                key={cause.id}
                to={`/guide/${symptom.slug}`}
                className="card-plain"
                style={{ textDecoration: "none", color: "var(--text)", display: "grid", gap: 7 }}
              >
                <span className="t-meta t-num">{symptom.title}</span>
                <strong className="t-h3">{cause.name}</strong>
                <span className="t-sm" style={{ color: "var(--muted)", margin: 0 }}>
                  {cause.summary}
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section
        style={{
          marginTop: 40,
          marginBottom: 20,
          display: "grid",
          gap: 20,
          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
          alignItems: "center",
        }}
      >
        <div className="stack stack-2">
          <h2 className="t-h2">{copy.passes.whyTitle}</h2>
          <p className="t-body">{copy.passes.whyBody}</p>
        </div>
        <Scene animation="hub-motor" fault="gear-wear" label={copy.passes.sceneLabel} />
      </section>
    </div>
  );
}
