import { Link, useLocation } from "react-router-dom";
import { copy } from "../data/copy";
import { site } from "../data";
import { Prose } from "../components/ui/Prose";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";

/**
 * Terms, privacy and refunds - three addresses, one component.
 *
 * The route table maps all three to this page and the document is chosen from the
 * pathname, so adding a fourth policy is one entry in `copy.legal` and one route rather
 * than a new page file, a new chunk and a new pre-render target.
 *
 * Everything below the headings comes from `copy.legal`, which is a registered content
 * root: a policy the owner cannot reword from a phone is a policy that goes stale the
 * first time a retention period or a price changes.
 */
const DOCS = ["terms", "privacy", "refund"] as const;
type DocId = (typeof DOCS)[number];

/** A section is prose, bullets, or both - `list` only exists where the points are parallel. */
interface LegalSection {
  h: string;
  p?: string[];
  list?: string[];
}
interface LegalDoc {
  h1: string;
  lead: string;
  sections: LegalSection[];
}

const isDoc = (v: string): v is DocId => (DOCS as readonly string[]).includes(v);

/** `/terms/` and `/terms` both ask for the same document; anything else falls back to terms. */
function docForPath(path: string): DocId {
  const key = path.replace(/^\/|\/+$/g, "");
  return isDoc(key) ? key : "terms";
}

export function Legal() {
  const { pathname } = useLocation();
  const slug = docForPath(pathname);
  const doc = copy.legal[slug] as LegalDoc;
  useSeo(pageMeta(`/${slug}`));

  const others = DOCS.filter((d) => d !== slug);
  const labels: Record<DocId, string> = {
    terms: copy.legal.termsLink,
    privacy: copy.legal.privacyLink,
    refund: copy.legal.refundLink,
  };

  /*
   * A policy is read for one clause, not start to finish, so the page is set like the
   * document it is: a measured column, one heading level per clause, the date and the
   * clause numbers in the mono face, and an index that addresses each clause the way the
   * headings do. No word below is written here — every string comes from `copy.legal`.
   */
  return (
    <div className="page disc">
      <header className="legal-head" style={{ marginBottom: 26 }}>
        <h1 className="t-page">{doc.h1}</h1>
        <p className="t-lead">{doc.lead}</p>
        <div className="legal-meta">
          <span className="chip legal-date">
            {`${copy.legal.updatedLead}: ${copy.legal.updated}`}
          </span>
          {others.map((d) => (
            <Link key={d} to={`/${d}`} className="chip">
              {labels[d]}
            </Link>
          ))}
        </div>
      </header>

      <nav className="legal-index" aria-label={doc.h1}>
        {doc.sections.map((section, i) => (
          <a key={section.h} href={`#legal-sec-${i}`}>
            <span className="legal-num">{`§${i + 1}`}</span>
            {section.h}
          </a>
        ))}
      </nav>

      <div className="legal-doc" style={{ marginTop: 26 }}>
        {doc.sections.map((section, i) => (
          <section key={section.h} id={`legal-sec-${i}`} className="legal-sec">
            <h2 className="t-h2 legal-sec-head">
              <span className="legal-num" aria-hidden>
                {`§${i + 1}`}
              </span>
              {section.h}
            </h2>
            {section.p?.map((para) => (
              <Prose key={para} text={para} className="t-body" style={{ margin: "0 0 10px" }} />
            ))}
            {section.list && <Prose text={section.list} className="t-sm" />}
          </section>
        ))}
      </div>

      <div className="panel legal-contact" style={{ padding: 16, marginTop: 26, maxWidth: 720 }}>
        <strong className="t-h3" style={{ fontSize: "calc(15px * var(--text-scale))" }}>
          {site.brand}
        </strong>
        <p className="muted" style={{ fontSize: "calc(14px * var(--text-scale))", lineHeight: 1.65, margin: "6px 0 0" }}>
          {copy.legal.openLead}{" "}
          <a href={`mailto:${site.contactEmail}`} className="linkish" style={{ color: "var(--volt)" }}>
            {site.contactEmail}
          </a>
        </p>
        <div className="disc-flex guide-card-actions" style={{ marginTop: 12 }}>
          <Link to="/service" className="btn btn-ghost">
            {copy.legal.backToShop}
          </Link>
          <Link to="/passes" className="btn btn-ghost">
            {copy.legal.backToPasses}
          </Link>
        </div>
      </div>
    </div>
  );
}
