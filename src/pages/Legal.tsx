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

  return (
    <div className="page">
      <header style={{ maxWidth: 680, marginBottom: 20 }}>
        <h1 className="t-h1">{doc.h1}</h1>
        <p className="t-body muted" style={{ marginTop: 12 }}>
          {doc.lead}
        </p>
        <div style={{ display: "flex", gap: 7, flexWrap: "wrap", alignItems: "center", marginTop: 14 }}>
          <span className="chip">{`${copy.legal.updatedLead}: ${copy.legal.updated}`}</span>
          {others.map((d) => (
            <Link key={d} to={`/${d}`} className="chip">
              {labels[d]}
            </Link>
          ))}
        </div>
      </header>

      <div style={{ maxWidth: 720, display: "grid", gap: 22 }}>
        {doc.sections.map((section) => (
          <section key={section.h}>
            <h2 className="t-h3" style={{ marginBottom: 8 }}>
              {section.h}
            </h2>
            {section.p?.map((para) => (
              <Prose key={para} text={para} className="t-body" style={{ margin: "0 0 10px" }} />
            ))}
            {section.list && <Prose text={section.list} className="t-sm" />}
          </section>
        ))}

        <div className="panel" style={{ padding: 16 }}>
          <strong style={{ fontSize: 14.5 }}>{site.brand}</strong>
          <p className="muted" style={{ fontSize: 13.6, lineHeight: 1.65, margin: "6px 0 0" }}>
            {copy.legal.openLead}{" "}
            <a href={`mailto:${site.contactEmail}`} style={{ color: "var(--volt)" }}>
              {site.contactEmail}
            </a>
          </p>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
            <Link to="/service" className="btn btn-ghost">
              {copy.legal.backToShop}
            </Link>
            <Link to="/passes" className="btn btn-ghost">
              {copy.legal.backToPasses}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
