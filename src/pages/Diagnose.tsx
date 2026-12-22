import { useEffect } from "react";
import { DiagnoseFlow } from "../components/DiagnoseFlow";
import { BatteryPack3D } from "../components/ui/BatteryPack3D";
import { symptoms, validateContent } from "../data";
import { copy } from "../data/copy";
import { usePrefs } from "../lib/usePrefs";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";

/**
 * The pack beside the flow, for rotation and inspection only: drag or use the arrow
 * keys to turn it. It does not run a test or cycle a highlight - the guided checks in
 * the flow are what narrow the fault.
 */
function DiagnosePack() {
  const prefs = usePrefs();

  return (
    <aside className="dx-pack" aria-label="Battery pack inspection">
      <div className="dx-pack-head">
        <span className="t-kicker">{copy.diagnose.packTitle}</span>
        <span className="dx-pack-group">{copy.diagnose.packHint}</span>
      </div>
      <BatteryPack3D mode="inspect" quality={prefs.quality} label="Battery pack, drag or use arrow keys to rotate" />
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
