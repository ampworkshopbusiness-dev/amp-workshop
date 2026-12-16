import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { copy } from "../data/copy";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";
import type { PlanId, RenewalConsent } from "../config/membership";
import { fetchMembership, forgetMember, memberAction, startCheckout, type MembershipStatus } from "../lib/membership";
import { linkEmail, restoreByEmail, useBike } from "../lib/customer";
import { captchaConfigured, solve } from "../lib/captcha";
import { PlanCards } from "../components/money/PlanCards";
import { Tour, tourSeen } from "../components/money/Tour";
import { Scene } from "../components/anim/Scene";
import { rich } from "../components/ui/Rich";

/**
 * The member-facing side of the subscription.
 *
 * Identity is the signed `ampmember` cookie from the checkout return - there is no
 * password and no account row. Every visit asks `/api/membership`, which in turn asks
 * Stripe for the live subscription, so a cancellation done in the Stripe dashboard
 * appears here without a cache to clear.
 *
 * A member arriving on a new computer signs in with Google: the callback proves the
 * email to Stripe's satisfaction, finds the running subscription, and mints the same
 * cookie checkout would have. The saved bike and message thread follow the email too,
 * through `/api/customer/lookup`.
 *
 * `cancel` means *at period end*: the member keeps what they paid for until the renewal
 * date and can undo it with one tap. A plan change is prorated on the next invoice
 * rather than charged immediately, which is the least surprising option for a one-person
 * shop. Nothing here can move money on its own.
 */

const statusLabel = (status?: string, active?: boolean): string => {
  switch (status) {
    case "active":
      return copy.account.statusActive;
    case "trialing":
      return copy.account.statusTrialing;
    case "past_due":
      return copy.account.statusPastDue;
    case "canceled":
      return copy.account.statusCanceled;
    case "unpaid":
      return copy.account.statusUnpaid;
    case "incomplete":
      return copy.account.statusIncomplete;
    case "unverified":
      return copy.account.statusUnverified;
    case "none":
      return copy.account.statusNone;
    default:
      return active ? copy.account.statusActive : copy.account.statusNone;
  }
};

const planLabel = (plan?: string): string =>
  plan === "monthly"
    ? copy.account.planMonthly
    : plan === "yearly"
      ? copy.account.planYearly
      : copy.account.planUnknown;

const dateLabel = (ms: number): string =>
  ms > 0 ? new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }) : "";

/** What `?google=` said on the way back from the consent screen. */
const googleNotice = (outcome: string | null, active: boolean): string => {
  switch (outcome) {
    case "signedin":
      return active ? copy.account.googleSignedInNote : copy.account.googleNoMember;
    case "nomember":
      return copy.account.googleNoMember;
    case "refused":
      return copy.account.googleRefused;
    case "state":
      return copy.account.googleBadState;
    case "unconfigured":
      return copy.account.googleUnconfigured;
    default:
      return "";
  }
}

type ThreadState = "idle" | "checking" | "restored" | "missing" | "linked" | "error";

export function Account() {
  useSeo(pageMeta("/account"));
  const [search, setSearch] = useSearchParams();
  const googleOutcome = search.get("google");

  const [data, setData] = useState<MembershipStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showTour, setShowTour] = useState(false);
  const [thread, setThread] = useState<ThreadState>("idle");
  const [planBusy, setPlanBusy] = useState<PlanId | null>(null);
  const [planError, setPlanError] = useState("");
  const bike = useBike();
  const memberEmail = data?.email ?? "";
  const threadChecked = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await fetchMembership());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read the membership.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /* First member view on a browser gets the walk-around, exactly once. */
  useEffect(() => {
    if (data?.active && !tourSeen() && !showTour) setShowTour(true);
  }, [data?.active, showTour]);

  /*
   * After a sign-in (or a purchase on another device), the saved bike and thread are
   * found by email. One attempt, not a loop: a slow lookup must not block the page.
   */
  useEffect(() => {
    if (!data?.active || !memberEmail || threadChecked.current) return;
    threadChecked.current = true;
    if (bike.code && (bike.contact.email ?? "").toLowerCase() === memberEmail.toLowerCase()) {
      setThread("restored");
      return;
    }
    if (bike.code) {
      setThread("idle");
      return;
    }
    setThread("checking");
    void restoreByEmail().then((res) => {
      setThread(res.code ? "restored" : "missing");
      if (res.error) setNotice("");
    });
  }, [data?.active, memberEmail, bike.code, bike.contact.email]);

  /* The outcome banner clears itself with the query string. */
  useEffect(() => {
    if (!googleOutcome) return;
    if (googleOutcome === "signedin") {
      void load();
      window.history.replaceState({}, "", "/account");
      setSearch({}, { replace: true });
    } else {
      setSearch({}, { replace: true });
    }
  }, [googleOutcome, load, setSearch]);

  async function act(action: "cancel" | "resume" | "change", plan?: PlanId) {
    setBusy(action + (plan ?? ""));
    setError("");
    setNotice("");
    try {
      const next = await memberAction(action, plan);
      setData(next);
      setNotice(copy.account.savedNote);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That did not work.");
    } finally {
      setBusy("");
    }
  }

  async function signOut() {
    await forgetMember();
    setThread("idle");
    await load();
  }

  /* A signed-in visitor buying from the account page itself. The return trip and the
     confirmation panel live on /passes, which is where Stripe sends the browser back. */
  async function buy(plan: PlanId, consent: RenewalConsent) {
    if (planBusy !== null) return;
    setPlanBusy(plan);
    setPlanError("");
    try {
      const token = captchaConfigured() ? await solve("checkout") : "";
      window.location.assign(await startCheckout(plan, token, consent));
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : "Checkout could not be opened.");
      setPlanBusy(null);
    }
  }

  async function link() {
    if (!memberEmail) return;
    const err = await linkEmail(memberEmail);
    setThread(err ? "error" : "linked");
  }

  const periodEnd = data ? dateLabel(data.periodEnd) : "";
  /*
   * Days left is counted from the paid period's end, never from the server's
   * `expiresInDays`. On the Google sign-in fallback that field is the remaining life of the
   * member cookie, so a member would read "14 days left" beside a renewal date that says
   * something else - two figures on one panel, only one of them about their subscription.
   */
  const daysLeft = data?.periodEnd
    ? Math.max(0, Math.ceil((data.periodEnd - Date.now()) / 86_400_000))
    : 0;
  const otherPlan: PlanId | null = data?.plan === "monthly" ? "yearly" : data?.plan === "yearly" ? "monthly" : null;
  const gNotice = googleNotice(googleOutcome, data?.active ?? false);
  /* The plan's own tier color drives the panel's tint, so monthly and yearly glow differently. */
  const planTone = data?.plan === "yearly" ? copy.passes.tiers[2].tone : copy.passes.tiers[1].tone;

  return (
    <div className="page-narrow">
      <header style={{ marginBottom: 20 }}>
        <h1 className="t-page">{copy.account.h1}</h1>
        <p className="t-lead" style={{ marginTop: 10 }}>
          {copy.account.lead}
        </p>
        <Link to="/stamps" className="btn btn-primary stamp-jump" style={{ marginTop: 14 }}>
          <span>{copy.account.stampJump}</span>
          <span aria-hidden="true">→</span>
        </Link>
      </header>

      {gNotice && (
        <p className="panel" style={{ padding: 14, fontSize: 13.8, lineHeight: 1.6, marginBottom: 14 }}>
          {gNotice}
        </p>
      )}
      {error && (
        <p style={{ color: "var(--danger)", fontSize: 13.6, lineHeight: 1.6, marginBottom: 14 }} role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p style={{ color: "var(--volt)", fontSize: 13.6, lineHeight: 1.6, marginBottom: 14 }} role="status">
          {notice}
        </p>
      )}

      {loading && !data ? (
        <p className="muted" style={{ fontSize: 14 }}>
          {copy.account.checking}
        </p>
      ) : null}

      {data && data.configured === false ? (
        <div className="panel" style={{ padding: 18, display: "grid", gap: 8 }}>
          <strong style={{ fontSize: 15.5 }}>{copy.account.notConfiguredTitle}</strong>
          <p className="muted" style={{ margin: 0, fontSize: 14, lineHeight: 1.68 }}>
            {copy.account.notConfiguredBody}
          </p>
          <Link to="/passes" className="btn btn-ghost" style={{ justifySelf: "start", marginTop: 4 }}>
            {copy.account.joinCta}
          </Link>
        </div>
      ) : null}

      {data && data.configured && !data.active ? (
        <div className="panel" style={{ padding: 18, display: "grid", gap: 10 }}>
          <strong style={{ fontSize: 15.5 }}>
            {data.status === "canceled" ? copy.account.endedTitle : copy.account.signedOutTitle}
          </strong>

          {data.signedInAs ? (
            <>
              <p style={{ margin: 0, fontSize: 14.4, lineHeight: 1.6 }}>
                <span className="muted">{copy.account.signedInAsLead} </span>
                <strong>{data.signedInAs}</strong>
                <button type="button" className="btn btn-ghost" style={{ padding: "4px 10px", fontSize: 12, marginLeft: 10 }} onClick={() => void signOut()}>
                  {copy.account.signOutCta}
                </button>
              </p>
              <p className="muted" style={{ margin: 0, fontSize: 13.6, lineHeight: 1.65 }}>
                {rich(data.status === "canceled" ? copy.account.endedBody : copy.account.googleNoMember)}
              </p>
            </>
          ) : data.google ? (
            <>
              <a href="/api/auth/google" className="btn btn-primary" style={{ justifySelf: "start" }}>
                {copy.account.googleCta}
              </a>
              <p className="muted" style={{ margin: 0, fontSize: 13.6, lineHeight: 1.65 }}>
                {data.status === "canceled" ? copy.account.endedBody : copy.account.signedOutBody}
              </p>
              <p className="muted" style={{ margin: 0, fontSize: 12.6, lineHeight: 1.6 }}>
                {rich(copy.account.googleNote)}
              </p>
            </>
          ) : (
            <>
              <p className="muted" style={{ margin: 0, fontSize: 14, lineHeight: 1.68 }}>
                {rich(data.status === "canceled" ? copy.account.endedBody : copy.account.signedOutBody)}
              </p>
              <p className="muted" style={{ margin: 0, fontSize: 12.6, lineHeight: 1.6 }}>
                {copy.account.googleUnconfigured}
              </p>
            </>
          )}

          {/* The same boxes as the membership page, right where the question lands:
              signed in, no plan, buy here. Once a plan runs, this whole block is gone. */}
          <div style={{ display: "grid", gap: 10 }}>
            <span className="muted" style={{ fontSize: 12.5 }}>{copy.account.plansLead}</span>
            <PlanCards compact configured={data.configured} unlocked={false} busyPlan={planBusy} onBuy={(plan, consent) => void buy(plan, consent)} />
            {planError && (
              <span style={{ color: "var(--danger)", fontSize: 13 }} role="alert">{planError}</span>
            )}
            <span className="muted" style={{ fontSize: 12.2, lineHeight: 1.6 }}>{copy.account.plansNote}</span>
          </div>

          <Link to="/passes" className="btn btn-ghost" style={{ justifySelf: "start" }}>
            {copy.account.joinCta}
          </Link>

          {/*
           * And the guest gets the battery the site already draws for packs - the free
           * half of the site is where every member started.
           */}
          <div className="aw-rise" style={{ "--i": 3, display: "grid", justifyItems: "center" } as CSSProperties}>
            <Scene animation="battery-pack" label={copy.account.sceneGuest} compact maxWidth={360} />
          </div>
        </div>
      ) : null}

      {data && data.active ? (
        <div
          className="panel aw-rise"
          style={{
            padding: 18,
            display: "grid",
            gap: 14,
            borderColor: `color-mix(in oklab, ${planTone} 35%, var(--line))`,
            background: `linear-gradient(180deg, color-mix(in oklab, ${planTone} 10%, var(--panel)), var(--panel))`,
          }}
        >
          <div style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
            <strong style={{ fontSize: 17, color: planTone }}>{planLabel(data.plan)}</strong>
            <span
              className="chip aw-glow"
              style={{ color: data.status === "past_due" ? "var(--warn)" : "var(--volt)" }}
            >
              {statusLabel(data.status, data.active)}
            </span>
            {daysLeft > 0 && (
              <span className="muted" style={{ fontSize: 12.5 }}>
                {daysLeft} {daysLeft === 1 ? copy.account.daysLeftOne : copy.account.daysLeftMany}
              </span>
            )}
          </div>

          <div style={{ display: "grid", gap: 5, fontSize: 14.2, lineHeight: 1.65 }}>
            {(data.signedInAs || data.email) && (
              <span>
                <span className="muted">{copy.account.signedInAsLead} </span>
                <strong>{data.signedInAs || data.email}</strong>
              </span>
            )}
            {periodEnd && (
              <span>
                <span className="muted">{data.cancelAtPeriodEnd ? copy.account.endsOn : copy.account.renewsOn} </span>
                {periodEnd}
              </span>
            )}
            {data.email && (
              <span>
                <span className="muted">{copy.account.emailLead} </span>
                {data.email}
              </span>
            )}
          </div>

          {data.cancelAtPeriodEnd && (
            <p className="muted" style={{ margin: 0, fontSize: 13.4, lineHeight: 1.65 }}>
              <b>{copy.account.endsOn} {periodEnd}.</b> {copy.account.cancelsBody}
            </p>
          )}
          {data.status === "past_due" && (
            <p style={{ margin: 0, fontSize: 13.4, lineHeight: 1.65, color: "var(--warn)" }}>
              {copy.account.pastDueNote}
            </p>
          )}

          <div style={{ display: "flex", gap: 9, flexWrap: "wrap", marginTop: 2 }}>
            {data.cancelAtPeriodEnd ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={!!busy}
                onClick={() => void act("resume")}
              >
                {busy === "resume" ? copy.account.busy : copy.account.resumeCta}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-ghost"
                disabled={!!busy}
                onClick={() => void act("cancel")}
              >
                {busy === "cancel" ? copy.account.busy : copy.account.cancelCta}
              </button>
            )}

            {data.canChange && otherPlan && (
              <button
                type="button"
                className="btn btn-ghost"
                disabled={!!busy}
                onClick={() => void act("change", otherPlan)}
              >
                {busy === "change" + otherPlan
                  ? copy.account.busy
                  : otherPlan === "monthly"
                    ? copy.account.changeToMonthly
                    : copy.account.changeToYearly}
              </button>
            )}

            <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => void load()}>
              {copy.account.refreshCta}
            </button>

            {data.google && (
              <a href="/api/auth/google" className="btn btn-ghost" style={{ textDecoration: "none" }}>
                {copy.account.switchAccountCta}
              </a>
            )}
            <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => void signOut()}>
              {copy.account.signOutCta}
            </button>
          </div>

          <p className="muted" style={{ margin: 0, fontSize: 12.4, lineHeight: 1.6 }}>
            {copy.account.signOutNote}
          </p>

          {data.canChange && otherPlan && (
            <p className="muted" style={{ margin: 0, fontSize: 12.6, lineHeight: 1.6 }}>
              {copy.account.changeNote}
            </p>
          )}
        </div>
      ) : null}

      {data && data.active ? (
        <>
          <div
            className="panel aw-rise"
            style={{
              padding: 18,
              display: "grid",
              gap: 10,
              marginTop: 14,
              "--i": 1,
              borderColor: "color-mix(in oklab, var(--violet) 30%, var(--line))",
              background: "linear-gradient(180deg, color-mix(in oklab, var(--violet) 8%, var(--panel)), var(--panel))",
            } as CSSProperties}
          >
            <strong style={{ fontSize: 15.5 }}>{copy.account.welcomeTitle}</strong>
            <p className="muted" style={{ margin: 0, fontSize: 14.6, lineHeight: 1.7 }}>
              {rich(copy.account.welcomeBody)}
            </p>
            <button type="button" className="btn btn-ghost" style={{ justifySelf: "start" }} onClick={() => setShowTour(true)}>
              {copy.account.welcomeTourCta}
            </button>
          </div>

          <div
            className="panel aw-rise"
            style={{
              padding: 18,
              display: "grid",
              gap: 9,
              marginTop: 14,
              "--i": 2,
              borderColor: "color-mix(in oklab, var(--cyan) 30%, var(--line))",
              background: "linear-gradient(180deg, color-mix(in oklab, var(--cyan) 8%, var(--panel)), var(--panel))",
            } as CSSProperties}
          >
            <strong style={{ fontSize: 15.5 }}>{copy.account.threadTitle}</strong>
            {thread === "checking" && (
              <p className="muted" style={{ margin: 0, fontSize: 13.6 }}>{copy.account.checking}</p>
            )}
            {thread === "restored" && (
              <p className="muted" style={{ margin: 0, fontSize: 13.6, lineHeight: 1.6 }}>
                {copy.account.threadRestored}
              </p>
            )}
            {thread === "missing" && (
              <>
                <p className="muted" style={{ margin: 0, fontSize: 13.6, lineHeight: 1.6 }}>
                  {copy.account.threadMissing}
                </p>
                <Link to="/labs" className="btn btn-ghost" style={{ justifySelf: "start" }}>
                  {copy.account.threadStart}
                </Link>
              </>
            )}
            {(thread === "idle" || thread === "error") && bike.code ? (
              <>
                <p className="muted" style={{ margin: 0, fontSize: 13.6, lineHeight: 1.6 }}>
                  {thread === "error" ? copy.account.errorLead + " " : ""}
                  {copy.account.threadNote}
                </p>
                <button type="button" className="btn btn-ghost" style={{ justifySelf: "start" }} onClick={() => void link()}>
                  {copy.account.threadLinkCta}
                </button>
              </>
            ) : null}
            {thread === "linked" && (
              <p className="muted" style={{ margin: 0, fontSize: 13.6, lineHeight: 1.6 }}>
                {copy.account.threadLinked}
              </p>
            )}
          </div>

          {/*
           * The celebration gets a bike to prove it: the wheelie the rest of the site
           * already knows how to draw, mounted the same way /passes mounts its hub motor.
           */}
          <div className="aw-rise" style={{ "--i": 3, marginTop: 16, display: "grid", justifyItems: "center" } as CSSProperties}>
            <Scene animation="wheelie" label={copy.account.sceneMember} compact maxWidth={360} />
          </div>
        </>
      ) : null}

      <p className="muted" style={{ fontSize: 12.5, lineHeight: 1.65, marginTop: 16 }}>
        {copy.account.stripeNote}
      </p>

      {showTour ? <Tour onClose={() => setShowTour(false)} /> : null}
    </div>
  );
}
