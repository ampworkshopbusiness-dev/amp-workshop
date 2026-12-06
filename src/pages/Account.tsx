import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { copy } from "../data/copy";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";
import type { PlanId } from "../config/membership";
import { fetchMembership, memberAction, type MembershipStatus } from "../lib/membership";

/**
 * The member-facing side of the subscription.
 *
 * Identity is the signed `ampmember` cookie from the checkout return - there is no
 * password and no account row. Every visit asks `/api/membership`, which in turn asks
 * Stripe for the live subscription, so a cancellation done in the Stripe dashboard
 * appears here without a cache to clear.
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

export function Account() {
  useSeo(pageMeta("/account"));
  const [data, setData] = useState<MembershipStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      setData(await fetchMembership());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read the membership.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // `load` only reads state setters and the network; it is stable enough for a mount effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const periodEnd = data ? dateLabel(data.periodEnd) : "";
  const otherPlan: PlanId | null = data?.plan === "monthly" ? "yearly" : data?.plan === "yearly" ? "monthly" : null;

  return (
    <div className="page-narrow">
      <header style={{ marginBottom: 20 }}>
        <h1 className="t-page">{copy.account.h1}</h1>
        <p className="t-lead" style={{ marginTop: 10 }}>
          {copy.account.lead}
        </p>
      </header>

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
        <div className="panel" style={{ padding: 18, display: "grid", gap: 8 }}>
          <strong style={{ fontSize: 15.5 }}>
            {data.status === "canceled" ? copy.account.endedTitle : copy.account.signedOutTitle}
          </strong>
          <p className="muted" style={{ margin: 0, fontSize: 14, lineHeight: 1.68 }}>
            {data.status === "canceled" ? copy.account.endedBody : copy.account.signedOutBody}
          </p>
          <Link to="/passes" className="btn btn-primary" style={{ justifySelf: "start", marginTop: 4 }}>
            {copy.account.joinCta}
          </Link>
        </div>
      ) : null}

      {data && data.active ? (
        <div className="panel" style={{ padding: 18, display: "grid", gap: 14 }}>
          <div style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
            <strong style={{ fontSize: 17 }}>{planLabel(data.plan)}</strong>
            <span className="chip" style={{ color: data.status === "past_due" ? "var(--warn)" : "var(--volt)" }}>
              {statusLabel(data.status, data.active)}
            </span>
            {data.expiresInDays > 0 && (
              <span className="muted" style={{ fontSize: 12.5 }}>
                {data.expiresInDays} {copy.account.daysLeft}
              </span>
            )}
          </div>

          <div style={{ display: "grid", gap: 5, fontSize: 14.2, lineHeight: 1.65 }}>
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
              <b>{copy.account.cancelsOn} {periodEnd}.</b> {copy.account.cancelsBody}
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
          </div>

          {data.canChange && otherPlan && (
            <p className="muted" style={{ margin: 0, fontSize: 12.6, lineHeight: 1.6 }}>
              {copy.account.changeNote}
            </p>
          )}
        </div>
      ) : null}

      <p className="muted" style={{ fontSize: 12.5, lineHeight: 1.65, marginTop: 16 }}>
        {copy.account.stripeNote}
      </p>
    </div>
  );
}
