import { useEffect, useState } from "react";
import { DiagnoseFlow } from "../components/DiagnoseFlow";
import { BatteryPack3D } from "../components/ui/BatteryPack3D";
import { symptoms, validateContent } from "../data";
import { copy } from "../data/copy";
import { usePrefs } from "../lib/usePrefs";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";

/** 13S4P pack: 13 series groups of 4 cells. */
const GROUPS = 13;
const CELLS_PER_GROUP = 4;

function groupCells(group: number): number[] {
  const start = group * CELLS_PER_GROUP;
  return Array.from({ length: CELLS_PER_GROUP }, (_, i) => start + i);
}

/**
 * View-only pack beside the flow. Cells light up group by group while the diagnosis
 * runs; reduced motion and Motion: Off hold one static group instead of cycling.
 */
function DiagnosePack() {
  const prefs = usePrefs();
  const [group, setGroup] = useState(0);

  useEffect(() => {
    const still =
      typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const motion = document.documentElement.dataset.motion;
    if (still || motion === "off" || motion === "calm") {
      setGroup(3);
      return;
    }
    const id = window.setInterval(() => setGroup((g) => (g + 1) % GROUPS), 900);
    return () => window.clearInterval(id);
  }, []);

  return (
    <aside className="dx-pack" aria-label="Battery pack check">
      <div className="dx-pack-head">
        <span className="t-kicker">Pack check</span>
        <span className="dx-pack-group">
          Group {group + 1} / {GROUPS}
        </span>
      </div>
      <BatteryPack3D mode="view" highlight={groupCells(group)} quality={prefs.quality} />
    </aside>
  );
}

export function Diagnose() {
  useSeo(pageMeta("/diagnose"));

  useEffect(() => {
    // Content typos in evidence references are invisible in the UI, so surface them.
    const problems = validateContent(symptoms);
    if (problems.length) {
      console.groupCollapsed(
        `%cAmp Workshop content: ${problems.length} problem${problems.length === 1 ? "" : "s"}`,
        "color:var(--danger);font-weight:600",
      );
      problems.forEach((p) => console.warn(p));
      console.groupEnd();
    }
  }, []);

  return (
    <div className="page">
      <header className="dx-head stack stack-2">
        <h1 className="t-page">{copy.diagnose.h1}</h1>
      </header>
      <div className="dx-layout">
        <div className="dx-flow">
          <DiagnoseFlow />
        </div>
        <DiagnosePack />
      </div>
    </div>
  );
}
