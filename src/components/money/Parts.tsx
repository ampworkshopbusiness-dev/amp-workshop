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
    <p className="muted fl-disclosure">{copy.parts.disclosure}</p>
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
        {part.estCostUsd && <span className="muted fl-row-cost">{rangeText(part.estCostUsd)}</span>}
      </AffiliateLink>
      <div className="part-pop fl-pop" role="tooltip">
        <strong className="fl-pop-name">{part.name}</strong>
        <p className="fl-pop-why">{rich(part.why)}</p>
        {part.beforeBuying && (
          <p className="fl-pop-warn">
            <b>{copy.parts.beforeOrderLead}</b> {rich(part.beforeBuying)}
          </p>
        )}
        <p className="muted fl-pop-search">
          {copy.parts.popSearch} <span className="fl-pop-query">&ldquo;{part.search}&rdquo;</span>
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
      <p className="muted fl-parts-empty">{copy.parts.emptyNote}</p>
    );
  }
  return (
    <div className="fl-parts">
      {parts.map((p) => (
        <div key={p.name} className="panel-flat fl-part">
          <div className="fl-part-top">
            <strong className="fl-part-name">{p.name}</strong>
            {p.estCostUsd && <span className="muted fl-part-cost">{rangeText(p.estCostUsd)}</span>}
          </div>
          <p className="fl-part-why">{rich(p.why)}</p>
          {p.beforeBuying && (
            <p className="fl-part-warn">
              <span>
                <b>{copy.parts.beforeOrderLead}</b> {rich(p.beforeBuying)}
              </span>
            </p>
          )}
          <AffiliateLink search={p.search} className="btn btn-ghost fl-part-cta">
            {copy.parts.searchCta}
          </AffiliateLink>
        </div>
      ))}
    </div>
  );
}
