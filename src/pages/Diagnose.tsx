import { useEffect } from "react";
import { DiagnoseFlow } from "../components/DiagnoseFlow";
import { symptoms, validateContent } from "../data";
import { copy } from "../data/copy";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";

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
      <div className="dx-flow">
        <DiagnoseFlow />
      </div>
    </div>
  );
}
