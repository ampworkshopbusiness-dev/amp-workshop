import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { copy } from "../data/copy";
import { useSeo } from "../lib/useSeo";
import { syncStats, useRideStats } from "../lib/rideStats";
import { useWallet } from "../lib/wallet";
import { CornerTabs } from "../components/ui/CornerTabs";
import { WorthBadge, useNetWorth } from "../components/ui/Rating";
import { pageMeta } from "../config/pages";
import { visitFeeDiscount } from "../config/benefits";
import type { PlanId, RenewalConsent } from "../config/membership";
import { fetchMembership, forgetMember, memberAction, startCheckout, type MembershipStatus } from "../lib/membership";
import { linkEmail, restoreByEmail, useBike } from "../lib/customer";
import { captchaConfigured, solve } from "../lib/captcha";
import { MemberThanks } from "../components/money/MemberThanks";
import { PlanCards } from "../components/money/PlanCards";
import { ContactHelp } from "../components/money/ContactHelp";
import { Tour, tourSeen } from "../components/money/Tour";
import { rich } from "../components/ui/Rich";

/**
 * The member-facing side of the subscription.
 *
 * Identity is the signed `ampmember` cookie from the checkout return - there is no
 * password and no account row. Every visit asks `/api/membership`, which in turn asks
 * Stripe for the live subscription, so a cancellation done in the Stripe dashboard
 * appears here without a cache to clear.
 *
 * Four settled views, one question each:
 *
 *   member      - is it open, and when does it close. Then the three things you can do
 *                 about it, then your bike, your stamp card, your messages.
 *   signed in   - who you are, what you still have, where to start a membership.
 *   signed out  - an invitation, not an error: see the plans, or pick up the one you paid
 *                 for on another device.
 *   broken      - the read failed. Nothing changed on the account; one way to retry.
 *
 * `useEntitlement()` in `PremiumGate.tsx` paints from a local hint so a guide never flashes
 * a paywall. This page cannot do that: it shows dates and a plan name, and a hint only
 * carries yes/no. So the whole page waits on one request and says it is waiting, rather than
 * painting a guess a second later correcting.
 *
 * `cancel` means *at period end*: the member keeps what they paid for until the renewal date
 * and can undo it with one tap, which is why it is the only action here that asks first. A
 * plan change is prorated on the next invoice rather than charged immediately, which is the
 * least surprising option for a one-person shop. Nothing here can move money on its own.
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
    case "gift":
      return copy.account.statusGift;
    case "unverified":
      return copy.account.statusUnverified;
    case "none":
      return copy.account.statusNone;
    default:
      return active ? copy.account.statusActive : copy.account.statusNone;
  }
};

/**
 * Anything the server could not match to a price - including the literal `"unknown"`
 * `/api/membership` answers with for a subscription that did not start at the checkout
 * button - is called a membership, never a plan, so the page cannot promise a monthly or
 * yearly price it is not reading.
 */
const planLabel = (plan?: string): string =>
  plan === "monthly"
    ? copy.account.planMonthly
    : plan === "yearly"
      ? copy.account.planYearly
      : copy.account.planUnknown;

const dateLabel = (ms: number): string =>
  ms > 0 ? new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }) : "";

/**
 * Whole days left in the paid period, rounded up, counted from the same instant the renewal
 * date is printed from.
 *
 * Rounding down would put "0 days left" beside an open membership on its last day, which
 * reads as "I lost it today"; clamping at zero covers the other edge, where a `past_due`
 * period has already run out and a negative number is a date nobody can pay back. The
 * server's own `expiresInDays` is deliberately not used: on the fallback paths it counts the
 * sign-in cookie's life rather than the subscription's, and two clocks on one panel is how a
 * renewal date and a day count start disagreeing with each other.
 */
const daysLeft = (periodEnd: number): number =>
  periodEnd > 0 ? Math.max(0, Math.ceil((periodEnd - Date.now()) / 86_400_000)) : 0;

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
};

/**
 * Sizes this page repeats, held once. `index.css` owns the visual layer and is not growing a
 * member-page class for one page's layout, so bespoke spacing lives here - and eleven copies
 * of the same object is what drifts when one of them is tweaked on a phone.
 */
const bodyText: CSSProperties = { margin: 0, fontSize: "calc(14.4px * var(--text-scale))", lineHeight: 1.68 };
const noteText: CSSProperties = { margin: 0, fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.6 };
const btnRow: CSSProperties = { display: "flex", gap: 9, flexWrap: "wrap", alignItems: "center" };
const stack: CSSProperties = { display: "grid", gap: 6 };
const divider: CSSProperties = { ...stack, borderTop: "1px solid var(--line-soft)", paddingTop: 12 };

/** One panel of the page: an optional colour hook, a label, a heading, then its content. */
function Block({
  kicker,
  title,
  tone,
  index = 0,
  children,
}: {
  kicker?: string;
  title: string;
  tone?: string;
  index?: number;
  children: ReactNode;
}) {
  return (
    <section
      className="panel aw-rise"
      style={
        {
          "--i": index,
          padding: 18,
          display: "grid",
          gap: 10,
          marginTop: index > 0 ? 14 : 0,
          ...(tone
            ? {
                borderColor: `color-mix(in oklab, ${tone} 32%, var(--line))`,
                background: `linear-gradient(180deg, color-mix(in oklab, ${tone} 9%, var(--panel)), var(--panel))`,
              }
            : {}),
        } as CSSProperties
      }
    >
      {kicker ? (
        <span className="t-kicker" style={{ "--tone": tone ?? "var(--muted)" } as CSSProperties}>{kicker}</span>
      ) : null}
      <h2 className="t-h3" style={{ fontSize: "calc(17.5px * var(--text-scale))" }}>{title}</h2>
      {children}
    </section>
  );
}

/** A labelled line inside a panel: the thing, what is true about it, and one control. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={divider}>
      <strong style={{ fontSize: "calc(14px * var(--text-scale))" }}>{label}</strong>
      {children}
    </div>
  );
}

/** An address has to be able to break mid-string or a 390px screen gets a horizontal drag. */
function Address({ email }: { email: string }) {
  return <strong style={{ overflowWrap: "anywhere" }}>{email}</strong>;
}

/**
 * The bike-search states. Two failures are kept apart because they need different repairs: a
 * lookup that never answered is retried, a link that was refused can be tapped again.
 */
type ThreadState =
  | "idle"
  | "checking"
  | "restored"
  | "missing"
  | "linked"
  | "link-error"
  | "lookup-error";

export function Account() {
  const stats = useRideStats();
  const wallet = useWallet();
  useEffect(() => void syncStats(), []);
  useSeo(pageMeta("/account"));
  const [search, setSearch] = useSearchParams();
  const googleOutcome = search.get("google");

  const [data, setData] = useState<MembershipStatus | null>(null);
  const [loading, setLoading] = useState(true);
  /*
   * A failed *read* and a failed *change* are different problems. The read failure takes the
   * page down to a retry; an action failure stays beside the buttons that caused it, so a
   * refused POST never hides the renewal date the member came here to read.
   */
  const [readError, setReadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [showTour, setShowTour] = useState(false);
  const [thread, setThread] = useState<ThreadState>("idle");
  const [linking, setLinking] = useState(false);
  const [planBusy, setPlanBusy] = useState<PlanId | null>(null);
  const [planError, setPlanError] = useState("");
  /* The effect below clears `?google=` from the address, so the banner keeps its own copy
     of the outcome; without it the notice vanished on the very next render. */
  const [googleKept, setGoogleKept] = useState<string | null>(null);
  const bike = useBike();
  const memberEmail = data?.email ?? "";
  const threadChecked = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setReadError("");
    try {
      setData(await fetchMembership());
    } catch (err) {
      setReadError(err instanceof Error ? err.message : "");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /* First member view on a browser gets the walk-around, exactly once. */
  useEffect(() => {
    if (data?.active && data.status !== "gift" && !tourSeen() && !showTour) setShowTour(true);
  }, [data?.active, data?.status, showTour]);

  /*
   * After a sign-in (or a purchase on another device), the saved bike and thread are found by
   * email. One attempt, not a loop: a slow lookup must not block the page.
   */
  const sameEmail =
    !!memberEmail && (bike.contact.email ?? "").toLowerCase() === memberEmail.toLowerCase();

  useEffect(() => {
    if (!data?.active || !memberEmail || threadChecked.current) return;
    threadChecked.current = true;
    if (bike.code) {
      setThread(sameEmail ? "restored" : "idle");
      return;
    }
    setThread("checking");
    void restoreByEmail().then((res) => {
      if (res.error) setThread("lookup-error");
      else setThread(res.code ? "restored" : "missing");
    });
  }, [data?.active, memberEmail, bike.code, sameEmail]);

  /* A new status means a new answer, so an open cancel prompt must not survive it. */
  useEffect(() => {
    setConfirmCancel(false);
  }, [data?.status, data?.cancelAtPeriodEnd, data?.periodEnd]);

  /* The outcome banner clears itself with the query string. */
  useEffect(() => {
    if (!googleOutcome) return;
    setGoogleKept(googleOutcome);
    if (googleOutcome === "signedin") {
      void load();
      window.history.replaceState({}, "", "/account");
    }
    setSearch({}, { replace: true });
  }, [googleOutcome, load, setSearch]);

  async function act(action: "cancel" | "resume" | "change", plan?: PlanId) {
    setBusy(action + (plan ?? ""));
    setActionError("");
    setNotice("");
    setConfirmCancel(false);
    try {
      const next = await memberAction(action, plan);
      /*
       * The POST builds its view from Stripe alone, so it answers with an empty `signedInAs`
       * and `google: false`: replacing the whole object would drop the identity line and the
       * switch-account control the moment anyone cancelled. Carry them from the GET.
       */
      setData((prev) =>
        prev
          ? {
              ...next,
              google: next.google || prev.google,
              signedInAs: next.signedInAs || prev.signedInAs,
              signedInName: next.signedInName || prev.signedInName,
            }
          : next,
      );
      setNotice(copy.account.savedNote);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : copy.account.errorLead);
    } finally {
      setBusy("");
    }
  }

  async function signOut() {
    await forgetMember();
    threadChecked.current = false;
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
      setPlanError(err instanceof Error ? err.message : copy.account.errorLead);
      setPlanBusy(null);
    }
  }

  async function link() {
    if (!memberEmail) return;
    setLinking(true);
    const err = await linkEmail(memberEmail);
    setThread(err ? "link-error" : "linked");
    setLinking(false);
  }

  const periodEnd = data?.periodEnd ?? 0;
  const plan = data?.plan ?? "";
  const active = data?.active === true;
  /* Given by me: nothing is being paid, so there is nothing to cancel. */
  const gifted = data?.status === "gift";
  const days = active ? daysLeft(periodEnd) : 0;
  const otherPlan: PlanId | null = plan === "monthly" ? "yearly" : plan === "yearly" ? "monthly" : null;
  /* `canChange` says both prices exist on the deployment; it says nothing about this plan. */
  const canSwitch = data?.canChange === true;
  /**
   * One button when the plan is known - the other one. Two when it is not, because picking a
   * price the site recognises is also what repairs an unrecognised subscription.
   */
  const switchOptions: PlanId[] = otherPlan ? [otherPlan] : ["monthly", "yearly"];
  const gNotice = googleNotice(googleOutcome ?? googleKept, active);

  /*
   * Which visit-fee sentence is true is decided by the same function the price pages use, so
   * an unrecognised plan cannot be promised a discount `discountVisitFee` will not apply.
   */
  const discount = active ? visitFeeDiscount(plan) : 0;

  /** The same two tokens `copy.passes.tiers` gives monthly and yearly, looked up by plan and
   *  not by array index - the membership page's tier order is the owner's to change. */
  const planTone = plan === "yearly" ? "var(--violet)" : "var(--volt)";
  const ended = data?.status === "canceled";
  /* Cancel is the only action here that is worth a second tap - it is undone by `resume`. */
  const confirming = confirmCancel && data?.cancelAtPeriodEnd !== true;

  const c = copy.account.ride;
  const bests: [string, string][] = [
    [c.topSpeed, stats.topMph ? `${stats.topMph.toFixed(1)} mph` : c.none],
    [c.wheelie, stats.wheelieFt ? `${Math.round(stats.wheelieFt).toLocaleString("en-US")} ft` : c.none],
    [c.air, stats.airS ? `${stats.airS.toFixed(1)} s` : c.none],
    [c.coins, wallet.earned.toLocaleString("en-US")],
  ];
  return (
    <div className="page-narrow">
      <CornerTabs />
      <header style={{ marginBottom: 20 }}>
        <span className="t-kicker" style={{ "--tone": "var(--volt)" } as CSSProperties}>
          {copy.account.kicker}
        </span>
        <h1 className="t-h1" style={{ marginTop: 9 }}>{copy.account.h1}</h1>
        <p className="muted" style={{ ...bodyText, marginTop: 8 }}>{copy.account.lead}</p>
      </header>

      {gNotice && (
        <p className="panel-flat" role="status" style={{ ...bodyText, padding: 14, marginBottom: 14 }}>
          {gNotice}
        </p>
      )}
      {readError && !data && (
        <Block title={copy.account.brokenTitle} tone="var(--danger)">
          <p className="muted" style={bodyText}>{copy.account.brokenBody}</p>
          <p style={{ ...noteText, color: "var(--danger)", overflowWrap: "anywhere" }}>{readError}</p>
          <div>
            <button type="button" className="btn btn-primary" style={{ justifySelf: "start" }} onClick={() => void load()}>
              {copy.account.retryCta}
            </button>
          </div>
        </Block>
      )}

      {/* A failed *refresh* must not hide the answer that is already on screen: it says the
          numbers below are the previous ones, and offers the same retry. */}
      {readError && data && (
        <div
          className="panel-flat"
          role="alert"
          style={{ padding: 12, marginBottom: 14, display: "flex", gap: 10, ...btnRow }}
        >
          <span style={{ ...noteText, color: "var(--warn)", flex: "1 1 220px" }}>{readError}</span>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: "8px 14px", fontSize: "calc(13px * var(--text-scale))" }}
            disabled={loading}
            onClick={() => void load()}
          >
            {copy.account.retryCta}
          </button>
        </div>
      )}

      {!data && loading && (
        <Block kicker={copy.account.statusKicker} title={copy.account.loadingTitle}>
          <p className="muted" style={bodyText}>{copy.account.loadingBody}</p>
        </Block>
      )}

      {data && !data.configured && (
        <Block kicker={copy.account.statusKicker} title={copy.account.notConfiguredTitle} tone="var(--warn)">
          <p className="muted" style={bodyText}>{copy.account.notConfiguredBody}</p>
          <Link to="/passes" className="btn btn-ghost" style={{ justifySelf: "start" }}>
            {copy.account.joinCta}
          </Link>
        </Block>
      )}

      {/* ------------------------------------------------------------- a member */}
      {data && active && !gifted && <MemberThanks small plan={data.plan} name={data.signedInName ?? ""} />}
      {data && active && (
        <Block kicker={copy.account.statusKicker} title={statusLabel(data.status, data.active)} tone={planTone}>
          <div style={btnRow}>
            <span
              className="chip"
              style={{ color: planTone, borderColor: `color-mix(in oklab, ${planTone} 45%, var(--line))` }}
            >
              {planLabel(data.plan)}
            </span>
            {days > 0 && (
              <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))" }}>
                {days} {days === 1 ? copy.account.daysLeftOne : copy.account.daysLeftMany}
              </span>
            )}
          </div>

          {periodEnd > 0 ? (
            <p style={bodyText}>
              <span className="muted">
                {data.cancelAtPeriodEnd || gifted ? copy.account.endsOn : copy.account.renewsOn}{" "}
              </span>
              <strong>{dateLabel(periodEnd)}</strong>
            </p>
          ) : (
            <p className="muted" style={bodyText}>{copy.account.renewsUnknown}</p>
          )}

          {data.looksCode ? (
            <p style={noteText}>
              <span className="muted">{copy.account.looksCodeLead} </span>
              <strong>{data.looksCode}</strong>
            </p>
          ) : null}

          {data.email && !gifted && (
            <p style={noteText}>
              <span className="muted">{copy.account.emailLead} </span>
              <Address email={data.email} />
            </p>
          )}
          {/* The two addresses are usually the same one, and repeating it reads as two accounts. */}
          {data.signedInAs && data.signedInAs.toLowerCase() !== memberEmail.toLowerCase() && (
            <p style={noteText}>
              <span className="muted">{copy.account.signedInAsLead} </span>
              <Address email={data.signedInAs} />
            </p>
          )}

          {data.status === "unverified" && (
            <p style={{ ...noteText, color: "var(--info)" }}>{copy.account.unverifiedNote}</p>
          )}
          {data.status === "past_due" && (
            <p style={{ ...noteText, color: "var(--warn)" }}>{copy.account.pastDueNote}</p>
          )}
          {actionError && (
            <p role="alert" style={{ ...noteText, color: "var(--danger)" }}>{actionError}</p>
          )}
          {notice && <p role="status" style={{ ...noteText, color: "var(--volt)" }}>{notice}</p>}

          {/*
           * One row for the three things a member can do, with the consequence of the tap
           * already on screen under it. Cancel is the only one that asks first, and the ask
           * sits above the buttons so it is read before the confirming tap, not after.
           */}
          {!gifted && (
          <div style={divider}>
            {confirming && (
              <p style={{ ...bodyText, color: "var(--warn)" }}>{copy.account.cancelAsk}</p>
            )}
            <div style={btnRow}>
              {data.cancelAtPeriodEnd ? (
                <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => void act("resume")}>
                  {busy === "resume" ? copy.account.busy : copy.account.resumeCta}
                </button>
              ) : confirming ? (
                <>
                  <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => void act("cancel")}>
                    {busy === "cancel" ? copy.account.busy : copy.account.cancelConfirmCta}
                  </button>
                  <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => setConfirmCancel(false)}>
                    {copy.account.cancelKeepCta}
                  </button>
                </>
              ) : (
                <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => setConfirmCancel(true)}>
                  {copy.account.cancelCta}
                </button>
              )}
              <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => void load()}>
                {copy.account.refreshCta}
              </button>
            </div>
            <p className="muted" style={noteText}>
              {data.cancelAtPeriodEnd ? copy.account.resumeNote : copy.account.cancelsBody}
            </p>
          </div>
          )}

          {canSwitch && (
            <div style={divider}>
              <div style={btnRow}>
                {switchOptions.map((to) => (
                  <button
                    key={to}
                    type="button"
                    className="btn btn-ghost"
                    disabled={!!busy}
                    onClick={() => void act("change", to)}
                  >
                    {busy === "change" + to
                      ? copy.account.busy
                      : to === "monthly"
                        ? copy.account.changeToMonthly
                        : copy.account.changeToYearly}
                  </button>
                ))}
              </div>
              <p className="muted" style={noteText}>
                {otherPlan ? copy.account.changeNote : copy.account.switchUnknownNote}
              </p>
            </div>
          )}

          <div style={divider}>
            <span className="t-kicker" style={{ "--tone": "var(--muted)" } as CSSProperties}>
              {copy.account.browserKicker}
            </span>
            <div style={btnRow}>
              {data.google && (
                <a href="/api/auth/google" className="btn btn-ghost" style={{ textDecoration: "none" }}>
                  {copy.account.switchAccountCta}
                </a>
              )}
              <button type="button" className="btn btn-ghost" onClick={() => void signOut()}>
                {copy.account.signOutCta}
              </button>
            </div>
            <p className="muted" style={noteText}>{copy.account.signOutNote}</p>
          </div>
        </Block>
      )}

      {/* ------------------------------------------------- signed in, no plan */}
      {data && data.configured && !active && (
        <Block
          kicker={copy.account.statusKicker}
          title={ended ? copy.account.endedTitle : data.signedInAs ? copy.account.signedInTitle : copy.account.signedOutTitle}
          tone="var(--info)"
        >
          {data.signedInAs && (
            <p style={noteText}>
              <span className="muted">{copy.account.signedInAsLead} </span>
              <Address email={data.signedInAs} />
            </p>
          )}
          <p className="muted" style={bodyText}>
            {rich(ended ? copy.account.endedBody : data.signedInAs ? copy.account.signedInBody : copy.account.signedOutBody)}
          </p>

          <div style={btnRow}>
            <Link to="/passes" className="btn btn-primary">
              {copy.account.joinCta}
            </Link>
            {data.google && (
              <a href="/api/auth/google" className="btn btn-ghost" style={{ textDecoration: "none" }}>
                {copy.account.googleCta}
              </a>
            )}
            {data.signedInAs && (
              <button type="button" className="btn btn-ghost" onClick={() => void signOut()}>
                {copy.account.signOutCta}
              </button>
            )}
          </div>

          {data.google ? (
            <p className="muted" style={noteText}>{rich(copy.account.googleNote)}</p>
          ) : (
            <p className="muted" style={noteText}>{copy.account.googleUnconfigured}</p>
          )}

          {data.signedInAs && (
            /*
             * The same boxes as the membership page, right where the question lands: someone
             * already identified on this browser can start here instead of hunting for it.
             * Once a plan runs, this whole block is gone.
             */
            <div style={{ ...divider, gap: 10 }}>
              <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))" }}>{copy.account.plansLead}</span>
              <PlanCards
                compact
                configured={data.configured}
                unlocked={false}
                busyPlan={planBusy}
                onBuy={(p, consent) => void buy(p, consent)}
              />
              {planError && (
                <span role="alert" style={{ color: "var(--danger)", fontSize: "calc(13px * var(--text-scale))" }}>
                  {planError} <ContactHelp />
                </span>
              )}
              <span className="muted" style={noteText}>{copy.account.plansNote}</span>
            </div>
          )}
        </Block>
      )}

      {/* ------------------------------------------------------- what it buys */}
      {data && active && !gifted && (
        <Block title={copy.account.welcomeTitle} index={1}>
          <p className="muted" style={bodyText}>{rich(copy.account.welcomeBody)}</p>
          <p style={{ ...bodyText, color: discount > 0 ? "var(--volt)" : "var(--warn)" }}>
            {discount > 0
              ? plan === "yearly"
                ? copy.account.discountYearly
                : copy.account.discountMonthly
              : copy.account.discountUnknown}
          </p>
          <div>
            <button type="button" className="btn btn-ghost" style={{ justifySelf: "start" }} onClick={() => setShowTour(true)}>
              {copy.account.welcomeTourCta}
            </button>
          </div>
        </Block>
      )}

      {/* ------------------------------------------------------ your own things */}
      {data && (
        <Block title={copy.account.threadTitle} index={2}>
          <Row label={copy.account.rowBike}>
            <p className="muted" style={bodyText}>
              {bike.code ? copy.account.bikeOn : copy.account.bikeOff}
            </p>
            <Link to="/labs" className="btn btn-ghost" style={{ alignSelf: "start" }}>
              {copy.account.bikeCta}
            </Link>
          </Row>

          {/* One control, and the card stays where it is drawn: `/stamps` owns it. */}
          <Row label={copy.account.rowCard}>
            <p className="muted" style={bodyText}>{copy.account.stampNote}</p>
            <Link to="/stamps" className="btn btn-ghost" style={{ alignSelf: "start" }}>
              {copy.account.stampJump}
            </Link>
          </Row>

          <Row label={copy.account.rowThread}>
            <p className="muted" style={bodyText}>{copy.account.threadDockNote}</p>
            {bike.unseen > 0 && (
              <span className="chip" style={{ color: "var(--info)", alignSelf: "start" }}>
                {bike.unseen} {bike.unseen === 1 ? copy.account.replyNounOne : copy.account.replyNounMany}
              </span>
            )}
            {/* Only a member's address can be searched: `/api/customer/lookup` needs the cookie. */}
            {active && (
              <>
                {thread === "checking" && (
                  <p className="muted" style={noteText}>{copy.account.threadChecking}</p>
                )}
                {thread === "restored" && (
                  <p className="muted" style={noteText}>{copy.account.threadRestored}</p>
                )}
                {thread === "missing" && (
                  <>
                    <p className="muted" style={noteText}>{copy.account.threadMissing}</p>
                    <Link to="/labs" className="btn btn-ghost" style={{ alignSelf: "start" }}>
                      {copy.account.threadStart}
                    </Link>
                  </>
                )}
                {thread === "lookup-error" && (
                  <p style={{ ...noteText, color: "var(--danger)" }}>{copy.account.threadLookupError}</p>
                )}
                {thread === "linked" && (
                  <p className="muted" style={noteText}>{copy.account.threadLinked}</p>
                )}
                {/*
                 * `idle` means this device holds a bike the member's email does not, which is
                 * the one case the link button fixes; a refused link offers it again.
                 */}
                {(thread === "idle" || thread === "link-error") && bike.code && memberEmail && (
                  <>
                    {thread === "link-error" ? (
                      <p style={{ ...noteText, color: "var(--danger)" }}>{copy.account.threadLinkError}</p>
                    ) : (
                      <p className="muted" style={noteText}>{copy.account.threadNote}</p>
                    )}
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ alignSelf: "start" }}
                      disabled={linking}
                      onClick={() => void link()}
                    >
                      {linking ? copy.account.busy : copy.account.threadLinkCta}
                    </button>
                  </>
                )}
              </>
            )}
          </Row>
        </Block>
      )}

      <p className="muted" style={{ ...noteText, marginTop: 18 }}>{copy.account.stripeNote}</p>

      {showTour ? <Tour onClose={() => setShowTour(false)} /> : null}
      <Block title={c.title} index={1}>
        <p className="muted" style={bodyText}>{c.lead}</p>
        <dl className="ride-stats">
          {bests.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <p className="muted" style={noteText}>{c.coinsNote}</p>
        <Link to="/ranking" className="btn btn-ghost" style={{ justifySelf: "start" }}>
          {c.cta} <WorthBadge worth={useNetWorth()} />
        </Link>
      </Block>
    </div>
  );
}
