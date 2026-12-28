import { Link } from "react-router-dom";
import { site } from "../../data";
import { copy } from "../../data/copy";
import type { Cause } from "../../data/types";
import { VIDEO_CALL_CENTS } from "../../config/videoCall";
import type { Danger } from "../../engine/intent";
import { advise } from "../../engine/nlMatch";
import "../../styles/service-pitch.css";

const phone = (site.contactPhone ?? "").replace(/\D/g, "");

/**
 * "Let me look at it", beside every answer the site gives. How hard it recommends a visit follows
 * the fault: a dangerous one says stop and book, an easy one says try it and come back if it
 * doesn't work. Never a scare for a job the rider can do, because that costs the next visit too.
 * Every figure is the shop's own, from `site.service`.
 */
export function ServicePitch({ cause, danger }: { cause?: Cause; danger?: Danger | null }) {
  const w = copy.diagnose.pitch;
  const s = site.service;
  const level = danger ?? (cause ? advise(cause) : "unsure");
  return (
    <aside className="pitch" data-level={level} aria-label={w.label}>
      <div>
        <h2>{w.title[level]}</h2>
        <p>{w.body[level]}</p>
      </div>
      <div className="pitch-ways">
        <Link to="/service#service-book" className="btn btn-primary">
          {w.book}
        </Link>
        {phone ? (
          <a className="btn btn-ghost" href={`sms:${phone}`}>
            {w.text}
          </a>
        ) : null}
        {phone ? (
          <a className="btn btn-ghost" href={`tel:${phone}`}>
            {w.call}
          </a>
        ) : null}
        <a className="btn btn-ghost" href={`mailto:${site.contactEmail}`}>
          {w.email}
        </a>
      </div>
      <ul>
        <li>
          <b>${s.hourlyRateUsd}</b> {w.hour}
        </li>
        <li>
          {w.visitBefore} <b>${s.calloutUsd}</b>
        </li>
        <li>
          <b>{w.free}</b> {w.dropoff} {s.dropoffTown}
        </li>
        <li>
          <Link to="/requests">
            {w.video} <b>${VIDEO_CALL_CENTS / 100}</b> {w.videoAfter}
          </Link>
        </li>
      </ul>
    </aside>
  );
}
