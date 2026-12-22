import { Link } from "react-router-dom";
import { copy } from "../../data/copy";
import { LabBookingCTA } from "../interactive/LabConversion";
import type { LabId } from "../interactive/LabTabs";
import { PartLinkRow } from "../money/Parts";
import { Prose } from "../ui/Prose";
import { rich } from "../ui/Rich";
import { LAB_SHOP } from "./labShop";

/** Where each lab sends someone who found their fault, then someone who wants to keep reading. */
const NEXT: Record<LabId, [string, string]> = {
  limits: ["/diagnose?s=controller-config", "/diagnose?s=vooc-no-connect"],
  speed: ["/diagnose?s=controller-config", "/diagnose?s=range-collapse"],
  packs: ["/diagnose?s=range-collapse", "/diagnose?s=wont-charge"],
  build: ["/diagnose?s=range-collapse", "/labs?lab=speed"],
  tuning: ["/diagnose?s=controller-config", "/labs?lab=limits"],
  mods: ["/diagnose?s=controller-config", "/labs?lab=limits"],
};

/**
 * What a lab is and is not, the parts it talks about, and the way to a repair.
 *
 * The model is rough on purpose, and the paragraph that says how rough has to travel with it,
 * so every tab carries this block.
 */
export function LabAbout({ id }: { id: LabId }) {
  const c = copy.labs[id];
  const math = id === "packs" || id === "speed" || id === "limits" ? copy.labs.math[id] : null;
  return (
    <div className="lab-about">
      {math ? (
        <section>
          <h3 className="t-h3">{copy.labs.math.title}</h3>
          <dl className="lab-math">
            {math.map((m) => (
              <div key={m.what}>
                <dt>{m.what}</dt>
                <dd>
                  {m.sum}
                  <small>{m.note}</small>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
      <h3 className="t-h3">{c.h2}</h3>
      <p>{rich(c.body)}</p>
      <div className="lab-cta-row">
        <Link to={NEXT[id][0]} className="btn btn-primary">
          {c.ctaPrimary}
        </Link>
        <Link to={NEXT[id][1]} className="btn btn-ghost">
          {c.ctaGhost}
        </Link>
      </div>
      <Prose text={c.disclaimer} className="t-meta" />
      {LAB_SHOP[id].length ? (
        <section className="lab-about-shop">
          <h4>{copy.labs.shopTitle}</h4>
          {LAB_SHOP[id].map((row) => (
            <PartLinkRow key={row.part.name} part={row.part} categoryId={row.category} />
          ))}
          <p className="t-meta">{copy.parts.disclosure}</p>
        </section>
      ) : null}
      <LabBookingCTA id={id} />
    </div>
  );
}
