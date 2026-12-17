import { site } from "../../data/categories";
import { copy } from "../../data/copy";

/**
 * The way out when a form or checkout fails: the shop's own email and phone as links.
 *
 * Shared by the quote form and the two checkout surfaces so a failure always ends with a
 * way to reach a person directly, not just an error sentence.
 */
export function ContactHelp() {
  const telHref = `tel:${site.contactPhone.replace(/\D/g, "")}`;
  return (
    <>
      {copy.contactFallback.mailBefore}
      <a href={`mailto:${site.contactEmail}`} style={{ color: "var(--volt)" }}>
        {site.contactEmail}
      </a>
      {site.contactPhone ? (
        <>
          {copy.contactFallback.orCall}
          <a href={telHref} style={{ color: "var(--volt)" }}>
            {site.contactPhone}
          </a>
        </>
      ) : null}
      {copy.contactFallback.after}
    </>
  );
}
