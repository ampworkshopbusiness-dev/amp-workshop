import { useEffect, useRef } from "react";
import "../../styles/city3d.css";
import { hasWebGL } from "../../lib/webgl";

const isStill = () => {
  const m = document.documentElement.dataset.motion;
  return m === "off" || m === "calm" || matchMedia("(prefers-reduced-motion: reduce)").matches;
};

/** The neon city behind the page. The 3D code loads after the page does, and never blocks it. */
export function City3D({ quality = "high" }: { quality?: "high" | "low" }) {
  const host = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = host.current;
    if (!el || !hasWebGL()) return;
    let gone = false;
    let stop: (() => void) | null = null;
    void import("./neonCity")
      .then(({ createNeonCity }) => {
        if (!gone) stop = createNeonCity(el, quality === "high", isStill);
      })
      .catch(() => {
        /* The dark gradient in city3d.css is the backdrop then. */
      });
    return () => {
      gone = true;
      stop?.();
    };
  }, [quality]);
  return (
    <div className="city3d" aria-hidden="true">
      <div className="city3d-host" ref={host} />
    </div>
  );
}
