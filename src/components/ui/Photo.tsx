import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { ImageKind, ImageRef } from "../../data/types";
import { copy } from "../../data/copy";

/**
 * The weight each kind of image is shown with.
 *
 * The words live in `copy.photo.kinds`. `illustrative` is deliberately blunt there:
 * an AI-drawn stand-in that looks like a photograph is a trust problem on a site
 * whose entire product is "believe the diagnosis", so it gets said out loud rather
 * than footnoted. The tone travels to the caption and the plate through `--tone`, so
 * the colour is named once and every surface that labels the image reads it back.
 */
const KIND_TONE: Record<ImageKind, string> = {
  photo: "var(--volt)",
  screenshot: "var(--info)",
  diagram: "var(--muted)",
  illustrative: "var(--warn)",
  logo: "var(--muted)",
};

/**
 * Renders an `ImageRef`, and renders its absence usefully.
 *
 * A missing file is not an error state here - it's a slot the technician hasn't
 * filled yet, so it shows what shot belongs there instead of a broken-image
 * glyph. Swapping in a real photo is then a file drop with no content edit.
 *
 * `gallery` is the set the image belongs to. `Guide.tsx` passes every photo on the
 * page in reading order so a rider who enlarges one corroded connector can step to
 * the next instead of closing and hunting; callers with one image pass nothing and
 * keep the old behaviour. Alt, caption, credit and kind always come from the
 * `ImageRef` being shown - never from the list around it.
 */
export function Photo({
  image,
  compact = false,
  gallery,
}: {
  image: ImageRef;
  compact?: boolean;
  gallery?: ImageRef[];
}) {
  const [missing, setMissing] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => setMissing(false), [image.src]);

  /* Only a set of two or more earns prev/next; a gallery of one is a photograph. */
  const slides = gallery && gallery.length > 1 ? gallery : null;
  const start = Math.max(
    0,
    slides ? slides.findIndex((i) => i.src === image.src) : 0,
  );

  const badge = KIND_TONE[image.kind];
  const badgeText = copy.photo.kinds[image.kind];
  const close = () => {
    setZoomed(false);
    /* Back to the thumbnail that opened it, not to the top of the document. */
    trigger.current?.focus();
  };

  return (
    <figure className={"panel-flat rd-ph" + (image.wide ? " rd-ph--wide" : "")}>
      {missing ? (
        <div className="rd-ph-slot">
          <div className="rd-ph-slot-title">{copy.photo.slotTitle}</div>
          <p className="muted rd-ph-slot-alt">{image.alt}</p>
          <code className="rd-ph-slot-src">{image.src}</code>
        </div>
      ) : (
        <button
          ref={trigger}
          type="button"
          className="rd-ph-btn"
          onClick={() => setZoomed(true)}
          aria-label={`${copy.photo.zoomLabel} ${image.alt}`}
        >
          <img
            src={image.src}
            alt={image.alt}
            loading="lazy"
            decoding="async"
            onError={() => setMissing(true)}
            /* The reserved box is `aspect-ratio` in `.rd-ph-img`: a lazy shot that
               lands after the reader has scrolled past it must not shove the page. */
            className={compact ? "rd-ph-img rd-ph-img--compact" : "rd-ph-img"}
          />
        </button>
      )}

      <figcaption className="rd-ph-cap" style={{ "--tone": badge } as CSSProperties}>
        <span className="rd-ph-kind">{badgeText}</span>
        <span className={compact ? "rd-ph-text rd-ph-text--clamp" : "rd-ph-text"}>{image.caption}</span>
        {image.credit && <span className="muted rd-ph-credit">{image.credit}</span>}
      </figcaption>

      {zoomed && !missing && (
        <Lightbox images={slides ?? [image]} index={start} onClose={close} />
      )}
    </figure>
  );
}

/**
 * The enlarged plate, with prev/next when the page carries more than one shot.
 *
 * Portalled to `<body>` for the same reason the glossary bubble is: panels carry an
 * identity `transform`, which in Chrome makes an ancestor the containing block for
 * `position: fixed` and leaves a "fullscreen" plate sized against its card. The
 * portal is only reachable from a click, so the pre-render pass never touches
 * `document`.
 *
 * Keyboard: Escape closes, the arrows step, Tab stays inside the plate, and focus
 * returns to the thumbnail that opened it. The page behind stops scrolling while it
 * is up, and the counter is two digits and a slash so it needs no words of its own.
 */
function Lightbox({ images, index, onClose }: { images: ImageRef[]; index: number; onClose: () => void }) {
  const [at, setAt] = useState(index);
  const root = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const many = images.length > 1;

  const i = Math.min(Math.max(at, 0), images.length - 1);
  const image = images[i];
  const step = useCallback((d: number) => {
    setAt((cur) => (cur + d + images.length) % images.length);
  }, [images.length]);

  /* First tab lands on Close, and the plate starts on a focused control rather than
     on nothing. Deliberately an effect, not `autoFocus`. */
  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onClose();
      if (many && e.key === "ArrowLeft") return step(-1);
      if (many && e.key === "ArrowRight") return step(1);
      if (e.key !== "Tab" || !root.current) return;
      /* A four-control ring: close, prev, next. Cheaper and steadier than a general
         trap, and it is exactly the set that exists while the plate is up. */
      const items = Array.from(root.current.querySelectorAll<HTMLElement>("button:not([disabled])"));
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [many, onClose, step]);

  return createPortal(
    <div ref={root} className="rd-lb" role="dialog" aria-modal="true" aria-label={image.alt} onClick={onClose}>
      <div className="rd-lb-bar" onClick={(e) => e.stopPropagation()}>
        <span className="rd-lb-count rd-num">{many ? `${i + 1} / ${images.length}` : ""}</span>
        <button ref={closeRef} type="button" className="rd-lb-btn" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>

      <div className="rd-lb-stage" onClick={(e) => e.stopPropagation()}>
        <img
          src={image.src}
          alt={image.alt}
          decoding="async"
          className="rd-lb-img"
          onClick={many ? () => step(1) : undefined}
        />
        <p className="rd-lb-cap">{image.caption}</p>
      </div>

      <div
        className="rd-lb-meta"
        style={{ "--tone": KIND_TONE[image.kind] } as CSSProperties}
        onClick={(e) => e.stopPropagation()}
      >
        {many && (
          <div className="rd-lb-nav">
            <button type="button" className="rd-lb-btn" onClick={() => step(-1)} aria-label="Previous photo">
              ‹
            </button>
            <button type="button" className="rd-lb-btn" onClick={() => step(1)} aria-label="Next photo">
              ›
            </button>
          </div>
        )}
        <span className="rd-lb-kind">{copy.photo.kinds[image.kind]}</span>
        {image.credit && <span className="rd-lb-credit">{image.credit}</span>}
      </div>
    </div>,
    document.body,
  );
}
