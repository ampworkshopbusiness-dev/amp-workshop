import { useEffect } from "react";
import { AmbientReviews } from "../components/money/AmbientReviews";
import { ReviewForm } from "../components/ui/ReviewForm";
import { pageMeta } from "../config/pages";
import { site } from "../data";
import { copy } from "../data/copy";
import { useSeo } from "../lib/useSeo";

/**
 * Every review with words, plus the form that adds to the queue.
 *
 * The quotes used to live only as a strip near the bottom of the home page, which
 * meant the shop's social proof had one address and no way to be linked to. It is a
 * page now, so the hero's rating chip can point somewhere real and a customer can be
 * sent here instead of scrolled to.
 *
 * The list is the nine verbatim quotes from the owner's Facebook page, unchanged. The
 * page does not claim the eighteen is on it: the summary line counts ratings and words
 * separately, and the form below says out loud that what you write is held for the
 * owner rather than published. A review queue that silently becomes a public wall is
 * the failure this page is built to avoid.
 */
export function Reviews() {
  useSeo(pageMeta("/reviews"));

  /* After the page's own jump to the top, go where the "Leave a review" button pointed. */
  useEffect(() => {
    if (window.location.hash !== "#leave-a-review") return;
    const t = window.setTimeout(() => document.getElementById("leave-a-review")?.scrollIntoView({ behavior: "instant" }), 250);
    return () => window.clearTimeout(t);
  }, []);

  return (
    <div className="page rd-prose rv-page">
      <header className="rd-hero">
        <h1 className="t-h1">{copy.reviews.pageH1}</h1>
        <p className="rd-p">{copy.reviews.pageLede}</p>
      </header>

      <AmbientReviews />

      {/* The full set - ratings and all - lives off this site, on the owner's own
          listing. Said here rather than implied, because the page shows nine of eighteen. */}
      <p className="rv-listing">
        <a href={site.service.marketplaceUrl} target="_blank" rel="noopener noreferrer">
          {copy.reviews.panelMarketplace}
        </a>
      </p>

      <div className="rv-ask" id="leave-a-review">
        <ReviewForm />
      </div>
    </div>
  );
}