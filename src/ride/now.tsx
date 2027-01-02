import { useSyncExternalStore, type ReactNode } from "react";

/** A value that changes several times a second. Only the `Now` that shows it is drawn again, not the whole ride screen. */
export function createNow<X>(first: X) {
  let now = first;
  const heard = new Set<() => void>();
  return {
    get: () => now,
    set(next: (was: X) => X): void {
      const was = now;
      now = next(was);
      if (now !== was) for (const f of heard) f();
    },
    listen(f: () => void): () => void {
      heard.add(f);
      return () => void heard.delete(f);
    },
  };
}
type Store<X> = ReturnType<typeof createNow<X>>;

export function Now<X>({ of, children }: { of: Store<X>; children: (now: X) => ReactNode }) {
  return <>{children(useSyncExternalStore(of.listen, of.get, of.get))}</>;
}
