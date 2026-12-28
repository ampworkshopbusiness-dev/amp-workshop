import { Link } from "react-router-dom";
import { site } from "../../data";
import { copy } from "../../data/copy";
import type { ShopTopic } from "../../engine/intent";
import "../../styles/service-pitch.css";

const phone = (site.contactPhone ?? "").replace(/\D/g, "");

/** The answer to a question about the shop, printed above any fault the same words also name. */
export function ShopAnswer({ topic }: { topic: ShopTopic }) {
  const w = copy.diagnose.shop;
  const p = copy.diagnose.pitch;
  const s = site.service;
  const a = w[topic];
  const body =
    topic === "area"
      ? `${w.areaBefore} ${s.radiusMiles} ${w.areaMiddle} ${s.from}. ${w.areaVisits} ${s.hotspots.join(", ")}. ${w.areaAfter}`
      : topic === "hours"
        ? `${s.availability}. ${s.replyPromise}.`
        : topic === "vehicles"
          ? `${a.body} ${site.otherVehicles.join(", ")}.`
          : a.body;
  return (
    <aside className="pitch shop-ask" aria-label={w.label}>
      <div>
        <h2>{a.title}</h2>
        <p>{body}</p>
      </div>
      <div className="pitch-ways">
        <Link to={a.to} className="btn btn-primary">
          {a.cta}
        </Link>
        {a.to.includes("service-book") || topic === "codes" ? null : (
          <Link to="/service#service-book" className="btn btn-ghost">
            {w.bookCta}
          </Link>
        )}
        {phone && topic !== "codes" ? (
          <>
            <a className="btn btn-ghost" href={`sms:${phone}`}>
              {p.text}
            </a>
            <a className="btn btn-ghost" href={`tel:${phone}`}>
              {p.call}
            </a>
          </>
        ) : null}
      </div>
      {topic === "codes" ? null : (
        <ul>
          <li>
            <b>${s.hourlyRateUsd}</b> {p.hour}
          </li>
          <li>
            {p.visitBefore} <b>${s.calloutUsd}</b>
          </li>
          <li>
            <b>{p.free}</b> {p.dropoff} {s.dropoffTown}
          </li>
        </ul>
      )}
    </aside>
  );
}
