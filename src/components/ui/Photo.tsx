import { useEffect, useState } from "react";
import type { ImageKind, ImageRef } from "../../data/types";
import { copy } from "../../data/copy";

/**
 * The weight each kind of image is shown with.
 *
 * The words live in `copy.photo.kinds`. `illustrative` is deliberately blunt there:
 * an AI-drawn stand-in that looks like a photograph is a trust problem on a site
 * whose entire product is "believe the diagnosis", so it gets said out loud rather
 * than footnoted.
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
 */
export function Photo({ image, compact = false }: { image: ImageRef; compact?: boolean }) {
  const [missing, setMissing] = useState(false);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => setMissing(false), [image.src]);

  const badge = KIND_TONE[image.kind];
  const badgeText = copy.photo.kinds[image.kind];

  return (
    <figure
      className="panel-flat"
      style={{ margin: 0, padding: 0, overflow: "hidden", gridColumn: image.wide ? "1 / -1" : undefined }}
    >
      {missing ? (
        <div
          style={{
            padding: "26px 18px",
            textAlign: "center",
            border: "1px dashed color-mix(in oklab, var(--volt) 34%, transparent)",
            borderRadius: 12,
            margin: 10,
            background: "color-mix(in oklab, var(--volt) 4%, transparent)",
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase", color: "var(--volt)" }}>
            {copy.photo.slotTitle}
          </div>
          <p className="muted" style={{ fontSize: 13, lineHeight: 1.6, margin: "8px auto 0", maxWidth: 420 }}>
            {image.alt}
          </p>
          <code style={{ fontSize: 11, color: "var(--muted)", display: "block", marginTop: 8 }}>{image.src}</code>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setZoomed(true)}
          aria-label={`${copy.photo.zoomLabel} ${image.alt}`}
          style={{ display: "block", width: "100%", padding: 0, border: 0, background: "none", cursor: "zoom-in" }}
        >
          <img
            src={image.src}
            alt={image.alt}
            loading="lazy"
            decoding="async"
            onError={() => setMissing(true)}
            style={{
              display: "block",
              width: "100%",
              // Reserved box: without this, lazy images land after the text has
              // already been scrolled past and the page jumps under the reader.
              aspectRatio: image.wide ? "3 / 2" : "4 / 3",
              maxHeight: compact ? 210 : 420,
              objectFit: compact ? "contain" : "cover",
              background: "var(--well)",
            }}
          />
        </button>
      )}

      <figcaption style={{ padding: compact ? "8px 12px 10px" : "10px 14px 13px", display: "grid", gap: compact ? 4 : 6 }}>
        <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase", color: badge }}>
          {badgeText}
        </span>
        <span
          style={{
            fontSize: 13,
            lineHeight: 1.55,
            color: "var(--text-2)",
            ...(compact
              ? { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" as const, overflow: "hidden" }
              : null),
          }}
        >
          {image.caption}
        </span>
        {image.credit && (
          <span className="muted" style={{ fontSize: 11.5 }}>
            {image.credit}
          </span>
        )}
      </figcaption>

      {zoomed && !missing && <Lightbox image={image} onClose={() => setZoomed(false)} />}
    </figure>
  );
}

function Lightbox({ image, onClose }: { image: ImageRef; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-label={image.alt}
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 90,
        background: "color-mix(in oklab, var(--bg) 88%, transparent)",
        display: "grid",
        placeItems: "center",
        padding: 20,
        cursor: "zoom-out",
      }}
    >
      <img
        src={image.src}
        alt={image.alt}
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: "100%",
          maxHeight: "84vh",
          objectFit: "contain",
          borderRadius: 12,
          border: "1px solid var(--line)",
          background: "var(--panel)",
        }}
      />
      <p style={{ position: "absolute", bottom: 22, left: 0, right: 0, textAlign: "center", fontSize: 13, color: "var(--text-2)", margin: 0, padding: "0 20px" }}>
        {image.caption}
      </p>
    </div>
  );
}
