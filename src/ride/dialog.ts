import { useEffect, type RefObject } from "react";

/** A full-screen step before a ride: takes the focus, stops the page behind it, and Escape goes back. */
export function useStep(card: RefObject<HTMLDivElement | null>, onBack: () => void) {
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    card.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onBack();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
      before?.focus?.({ preventScroll: true });
    };
    // Each step mounts once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
