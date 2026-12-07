import { site } from "../../data/categories";
import { copy } from "../../data/copy";
import type { PartRef } from "../../data/types";
import type { ReactNode } from "react";
import { rich } from "../ui/Rich";
import { CategoryIcon } from "../ui/CategoryIcon";
import { trackPartsClick } from "../../lib/membership";

/**
 * Amazon Associates deep-links to a *search*, not an ASIN, so inventory churn
 * doesn't break the link. Swap `href` construction here if you move to a
 * different program - every affiliate link on the site routes through this file.
 */
export function affiliateUrl(search: string): string {
  return `https://www.amazon.com/s?k=${encodeURIComponent(search)}&tag=${site.affiliateTag}`;
}

export function Disclosure() {
  return (
    <p
      className="muted"
      style={{ fontSize: 12.5, lineHeight: 1.65, margin: "0 0 12px", letterSpacing: "0.01em" }}
    >
      {copy.parts.disclosure}
    </p>
  );
}

export function AffiliateLink({
  search,
  children,
  className = "",
}: {
  search: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <a
      href={affiliateUrl(search)}
      target="_blank"
      rel="nofollow sponsored noopener noreferrer"
      className={className}
      data-affiliate={site.affiliateTag}
      onClick={() => trackPartsClick(search)}
    >
      {children}
    </a>
  );
}

const money = (n: number) => (n === 0 ? copy.parts.free : `$${n}`);

/**
 * A compact affiliate link with a hover preview.
 *
 * The guide pages show a part's full card inline; the codes page and the labs only have
 * room for one line. This row keeps the line small and puts the honest preview in a
 * popover: what the part is, why, the check to run before ordering, the cost range,
 * and exactly which Amazon search it runs - never an image of a specific product,
 * because the links are searches and the listings churn by design. Hover shows it on
 * desktop, focus shows it for keyboards, and on touch it simply opens the search.
 */
export function PartLinkRow({ part, categoryId }: { part: PartRef; categoryId?: string }) {
  return (
    <div className="part-row">
      <AffiliateLink search={part.search} className="part-row-link">
        {categoryId ? (
          <span className="part-row-icon" aria-hidden>
            <CategoryIcon id={categoryId as PartCategory} size={16} />
          </span>
        ) : null}
        <span>{part.name}</span>
        <span className="muted" style={{ fontFamily: "var(--font-mono)", fontSize: 12, whiteSpace: "nowrap" }}>
          {rangeText(part.estCostUsd)}
        </span>
      </AffiliateLink>
      <div className="part-pop" role="tooltip">
        <strong style={{ fontSize: 13.5 }}>{part.name}</strong>
        <p style={{ margin: "6px 0 0", fontSize: 12.8, lineHeight: 1.55 }}>{rich(part.why)}</p>
        {part.beforeBuying && (
          <p style={{ margin: "8px 0 0", fontSize: 12.2, lineHeight: 1.5, color: "var(--warn)" }}>
            <b>{copy.parts.beforeOrderLead}</b> {rich(part.beforeBuying)}
          </p>
        )}
        <p className="muted" style={{ margin: "9px 0 0", fontSize: 11.6, lineHeight: 1.5 }}>
          {copy.parts.popSearch} <span style={{ fontFamily: "var(--font-mono)" }}>&ldquo;{part.search}&rdquo;</span>
        </p>
      </div>
    </div>
  );
}

type PartCategory = Parameters<typeof CategoryIcon>[0]["id"];

export function rangeText([lo, hi]: [number, number]) {
  if (lo === 0 && hi === 0) return copy.parts.noPartsNeeded;
  if (lo === hi) return money(lo);
  return `${money(lo)}–${money(hi)}`;
}

export function PartsList({ parts }: { parts: PartRef[] }) {
  if (!parts.length) {
    return (
      <p className="muted" style={{ fontSize: 13.5 }}>
        {copy.parts.emptyNote}
      </p>
    );
  }
  return (
    <div style={{ display: "grid", gap: 10 }}>
      {parts.map((p) => (
        <div key={p.name} className="panel-flat" style={{ padding: "13px 15px" }}>
          <div style={{ display: "flex", gap: 12, justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap" }}>
            <strong style={{ fontSize: 14, fontWeight: 650 }}>{p.name}</strong>
            <span className="muted" style={{ fontSize: 13, fontFamily: "var(--font-mono)", whiteSpace: "nowrap" }}>
              {rangeText(p.estCostUsd)}
            </span>
          </div>
          <p className="muted" style={{ fontSize: 14.2, lineHeight: 1.68, margin: "6px 0 0" }}>
            {rich(p.why)}
          </p>
          {p.beforeBuying && (
            <p
              style={{
                fontSize: 13,
                lineHeight: 1.55,
                margin: "8px 0 0",
                color: "var(--warn)",
                display: "flex",
                gap: 7,
              }}
            >
              <span aria-hidden style={{ fontFamily: "var(--font-mono)" }}>
                !
              </span>
              <span>
                <b style={{ fontWeight: 650 }}>{copy.parts.beforeOrderLead}</b> {rich(p.beforeBuying)}
              </span>
            </p>
          )}
          <div style={{ marginTop: 11 }}>
            <AffiliateLink search={p.search} className="btn btn-ghost">
              <span aria-hidden>⌕</span> {copy.parts.searchCta}
            </AffiliateLink>
          </div>
        </div>
      ))}
    </div>
  );
}
