import { useEffect, useRef, useState, type FormEvent } from "react";
import { site } from "../../data";
import { copy } from "../../data/copy";
import { fx, spark } from "../../lib/fx";
import { submitReview } from "../../lib/reviews";

/**
 * "Leave a review" - the box where a customer says how a job went.
 *
 * Structurally the same as the suggestion box, and for the same reason: it is a
 * public write path on a site run by one person, so it carries a honeypot, a bot
 * check that fails closed once configured, and a per-address budget. The owner
 * reads what arrives in the panel.
 *
 * The difference that matters is what happens to it. A suggestion is a correction
 * the owner acts on; a review is a claim about him printed on his own site. So
 * nothing submitted here is ever published automatically - it waits in a queue
 * until he decides. The form says so out loud, because a customer who thinks their
 * words went straight onto the page is entitled to know they did not.
 *
 * The star rating has no default. Pre-filling five stars would manufacture the
 * highest possible claim from a customer who never made it, and the published set
 * is already seventeen five-star reviews out of eighteen - an inflated default is
 * how that number stops meaning anything.
 */
export function ReviewForm() {
  const [name, setName] = useState("");
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [subject, setSubject] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");
  const form = useRef<HTMLElement | null>(null);

  /* The one moment a form is allowed to make a noise: it answers a request that
     left the device. */
  useEffect(() => {
    if (status === "sent") {
      fx("good");
      spark(form.current);
      /* The thank-you is much shorter than the form, so a phone would be left looking at the footer. */
      form.current?.scrollIntoView({ block: "center" });
    } else if (status === "error") {
      fx("bad");
    }
  }, [status]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) {
      setStatus("error");
      setError(rating < 1 ? copy.reviews.bothMissing : copy.reviews.nameMissing);
      return;
    }
    if (rating < 1) {
      setStatus("error");
      setError(copy.reviews.ratingMissing);
      return;
    }
    if (text.trim().length < 8) {
      setStatus("error");
      setError(copy.reviews.tooShort);
      return;
    }
    setStatus("sending");
    setError("");
    const res = await submitReview({
      name: name.trim(),
      rating,
      text: text.trim(),
      subject: subject.trim(),
      email: email.trim(),
      website,
    });
    if (res.ok) {
      setStatus("sent");
      setName("");
      setRating(0);
      setText("");
      setSubject("");
      setEmail("");
      setWebsite("");
      return;
    }
    setStatus("error");
    setError(res.error ?? copy.reviews.failed);
  }

  if (status === "sent") {
    return (
      <div ref={(el) => void (form.current = el)} className="panel rv-form">
        <strong className="rv-form-title">{copy.reviews.sentTitle}</strong>
        <p className="muted rv-form-text">{copy.reviews.sentBody}</p>
        <button type="button" className="btn btn-ghost" onClick={() => setStatus("idle")}>
          {copy.reviews.againCta}
        </button>
      </div>
    );
  }

  return (
    <form ref={(el) => void (form.current = el)} onSubmit={submit} className="panel rv-form">
      <div>
        <h3 className="rv-form-title">{copy.reviews.formTitle}</h3>
        <p className="muted rv-form-text">{copy.reviews.formBody}</p>
      </div>

      <fieldset className="rv-rating-set">
        <legend className="rv-rating-legend">{copy.reviews.ratingLegend}</legend>
        <div className="rv-stars">
          {[1, 2, 3, 4, 5].map((n) => (
            <label className="rv-star" key={n} data-lit={n <= rating || undefined}>
              {/* Visually hidden, still focusable: the arrows move between stars and the
                  screen reader reads the number rather than five shapes. */}
              <input
                className="rv-star-input"
                type="radio"
                name="review-rating"
                value={n}
                checked={rating === n}
                onChange={() => setRating(n)}
              />
              <span className="rv-star-glyph" aria-hidden="true">
                ★
              </span>
              <span className="hmp-sr">
                {n === 1 ? copy.reviews.starOne : `${n} ${copy.reviews.starMany}`}
              </span>
            </label>
          ))}
          <span className="rv-stars-said" aria-hidden="true">
            {rating === 0 ? "" : rating === 1 ? copy.reviews.starOne : `${rating} ${copy.reviews.starMany}`}
          </span>
        </div>
      </fieldset>

      <input
        className="field rv-field"
        type="text"
        name="review-name"
        placeholder={copy.reviews.namePlaceholder}
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoComplete="name"
        aria-label={copy.reviews.nameAria}
      />

      <textarea
        className="field rv-field"
        rows={4}
        name="review-text"
        placeholder={copy.reviews.textPlaceholder}
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label={copy.reviews.textAria}
      />

      <input
        className="field rv-field"
        type="text"
        name="review-subject"
        placeholder={copy.reviews.subjectPlaceholder}
        value={subject}
        onChange={(e) => setSubject(e.target.value)}
        aria-label={copy.reviews.subjectAria}
      />

      {/* An optional address still has to bring the right keyboard up, or the one
          field that gets an answer back is the one people mistype in. */}
      <input
        className="field rv-field"
        type="email"
        name="review-email"
        inputMode="email"
        placeholder={copy.reviews.emailPlaceholder}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        autoComplete="email"
        aria-label={copy.reviews.emailAria}
      />

      {/* Honeypot: off-screen but present, so a form-filler fills it and a person never does. */}
      <input
        className="hp-field"
        type="text"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        name="website"
      />

      {status === "error" ? (
        <p className="rv-form-error" role="status">
          {error} {copy.reviews.errorBefore} {site.contactEmail} {copy.reviews.errorAfter}
        </p>
      ) : null}

      <div className="rv-form-actions">
        <button type="submit" className="btn btn-primary" disabled={status === "sending"}>
          {status === "sending" ? copy.reviews.sending : copy.reviews.submitCta}
        </button>
        <span className="muted rv-form-privacy">{copy.reviews.privacyNote}</span>
      </div>
    </form>
  );
}