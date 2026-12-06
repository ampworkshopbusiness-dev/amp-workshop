import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { CSSProperties } from "react";
import { symptoms } from "../data";
import { copy } from "../data/copy";
import { Scene } from "../components/anim/Scene";
import { useEntitlement } from "../components/money/PremiumGate";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";
import type { PlanId } from "../config/membership";
import { confirmCheckout, probeCheckout, startCheckout } from "../lib/membership";
import { captchaConfigured, solve } from "../lib/captcha";

const premiumCauses = symptoms.flatMap((s) =>
  s.causes.filter((c) => c.premium).map((c) => ({ symptom: s, cause: c })),
);

/**
 * Which card is which plan is a rendering decision, not wording. The free tier gets the
 * ghost button and the muted price; the two paid cards are checkout buttons. `copy.ts`
 * asks that tier entries are added rather than reordered, which is what makes an index
 * safe to hang this on.
 */
const FREE_TIER = 0;
const PAID_PLANS: (PlanId | null)[] = [null, "monthly", "yearly"];

type CheckoutState = "idle" | "confirming" | "success" | "cancelled" | "failed";

export function Passes() {
  const { unlocked, member, refresh } = useEntitlement();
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

  async function buy(plan: PlanId) {
    if (configured !== true || busyPlan) return;
    setBusyPlan(plan);
    setError("");
    try {
      const token = captchaConfigured() ? await solve("checkout") : "";
      const url = await startCheckout(plan, token);
      window.location.assign(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout could not be opened.");
      setBusyPlan(null);
    }
  }

  const memberPlan = member.plan === "monthly" ? copy.passes.tiers[1].name : member.plan === "yearly" ? copy.passes.tiers[2].name : "";

  return (
    <div className="page">
      <header className="stack stack-2" style={{ maxWidth: 680, marginBottom: 24 }}>
        <h1 className="t-page">{copy.passes.h1}</h1>
        <p className="t-lead">{copy.passes.lead}</p>
      </header>

      {unlocked ? (
        <div className="panel" style={{ padding: 16, marginBottom: 20, display: "grid", gap: 8 }}>
          <strong style={{ fontSize: 15.5 }}>{copy.passes.memberTitle}</strong>
          <p className="muted" style={{ margin: 0, fontSize: 14, lineHeight: 1.65 }}>
            {copy.passes.memberBody}
            {memberPlan ? ` ${memberPlan}.` : ""}
          </p>
          <Link to="/account" className="btn btn-ghost" style={{ justifySelf: "start", marginTop: 4 }}>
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
        <div className="panel" style={{ padding: 15, marginBottom: 18 }}>
          <strong style={{ fontSize: 15 }}>{copy.passes.successTitle}</strong>
          <p className="muted" style={{ margin: "5px 0 0", fontSize: 14, lineHeight: 1.65 }}>
            {copy.passes.successBody}
          </p>
        </div>
      )}
      {state === "cancelled" && (
        <div className="panel" style={{ padding: 15, marginBottom: 18 }}>
          <strong style={{ fontSize: 15 }}>{copy.passes.cancelledTitle}</strong>
          <p className="muted" style={{ margin: "5px 0 0", fontSize: 14, lineHeight: 1.65 }}>
            {copy.passes.cancelledBody}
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
          {error}
        </p>
      )}

      <div style={{ display: "grid", gap: 13, gridTemplateColumns: "repeat(auto-fill, minmax(272px, 1fr))" }}>
        {copy.passes.tiers.map((t, i) => {
          const forever = i === FREE_TIER;
          const plan = PAID_PLANS[i] ?? null;
          return (
            <div
              key={t.name}
              className="card-tint"
              style={{ "--tint": t.tone, display: "grid", gap: 12 } as CSSProperties}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
                <h2 className="t-h3" style={{ color: t.tone }}>
                  {t.name}
                </h2>
                <span className="t-num" style={{ fontSize: 14.5, color: forever ? "var(--muted)" : t.tone }}>
                  {t.price}
                </span>
              </div>
              <p className="t-sm" style={{ margin: 0, maxWidth: "none" }}>
                {t.line}
              </p>
              <ul className="list" style={{ "--tone": t.tone, margin: 0, maxWidth: "none" } as CSSProperties}>
                {t.includes.map((item) => (
                  <li key={item}>{item}</li>
                ))}
                {t.exclude.map((item) => (
                  <li key={item} className="muted">
                    <span aria-hidden>{copy.passes.notWord} </span>
                    {item}
                  </li>
                ))}
              </ul>
              {forever ? (
                <Link to="/diagnose" className="btn btn-ghost" style={{ marginTop: "auto" }}>
                  {t.cta}
                </Link>
              ) : unlocked ? (
                <Link to="/account" className="btn btn-ghost" style={{ marginTop: "auto" }}>
                  {copy.passes.manageCta}
                </Link>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ marginTop: "auto" }}
                  disabled={configured !== true || busyPlan !== null || !plan}
                  onClick={() => plan && void buy(plan)}
                >
                  {plan && busyPlan === plan ? copy.passes.opening : t.cta}
                </button>
              )}
            </div>
          );
        })}
      </div>

      <p className="muted" style={{ fontSize: 12.8, lineHeight: 1.65, margin: "14px 0 0", maxWidth: "72ch" }}>
        {copy.passes.smallPrint}
      </p>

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
