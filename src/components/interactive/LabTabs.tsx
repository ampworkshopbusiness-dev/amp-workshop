import { Link, useLocation } from "react-router-dom";
import type { CSSProperties } from "react";
import { copy } from "../../data/copy";

/**
 * The lab list, in one place, because three things read it: the tab strip, the
 * panel the page renders, and the head metadata. A lab that exists in only two of
 * those is a dead tab or an unreachable tool.
 *
 * Tabs are links with the id in the query rather than buttons with local state, so
 * a tab can be shared, survives a reload, and is already selected in the
 * pre-rendered HTML.
 *
 * Only the id and the color live here. The words a lab is described with are content,
 * so they come from `copy.labs.items` and are read at render time - a string spread
 * into this array at import would freeze the bundle value and the published edit would
 * never reach the tab the owner changed it from.
 *
 * `tone` is the lab's own color, which the tab box and the chooser card both read.
 * Without it three tabs of identical grey text say nothing about being three
 * different tools.
 */
export const LABS = [
  { id: "packs", tone: "var(--info)" },
  { id: "speed", tone: "var(--violet)" },
  { id: "limits", tone: "var(--warn)" },
  { id: "build", tone: "var(--cyan)" },
  { id: "tuning", tone: "var(--rose)" },
  { id: "mods", tone: "var(--danger)" },
] as const;

export type LabId = (typeof LABS)[number]["id"];

/** The tabs that work on the 3D bike. The rest are benches in the Lab. */
export const GARAGE_TABS = ["build", "tuning", "mods"] as const;
export type GarageTab = (typeof GARAGE_TABS)[number];
export const isGarage = (id: LabId): id is GarageTab => (GARAGE_TABS as readonly string[]).includes(id);

/** The tab label, the chooser heading and the one-line description for a lab. */
export const labCopy = (id: LabId) => copy.labs.items[id];

/**
 * The selected lab, or null.
 *
 * Null is the intended default for `/labs` with no query: the page shows the chooser
 * and waits. Falling back to the first lab meant a visitor who wanted the pack
 * numbers got the current-limits model open in front of them on arrival, and had to
 * notice a tab strip before they could do anything else.
 */
export function labId(value: string | null | undefined): LabId | null {
  return LABS.find((l) => l.id === value)?.id ?? null;
}

export function LabTabs({ current }: { current: LabId | null }) {
  const { pathname } = useLocation();
  /* The live host adds a trailing slash. */
  const onLabs = pathname.replace(/\/$/, "") === "/labs";
  return (
    <nav aria-label={copy.labs.h1} className="tabbox">
      {LABS.filter((l) => !isGarage(l.id)).map((l) => (
        <Link
          key={l.id}
          to={`/labs?lab=${l.id}`}
          className="tab"
          aria-current={onLabs && l.id === current ? "page" : undefined}
          style={{ "--tone": l.tone } as CSSProperties}
        >
          {labCopy(l.id).label}
        </Link>
      ))}
    </nav>
  );
}
