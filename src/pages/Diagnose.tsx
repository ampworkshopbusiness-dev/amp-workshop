import { useEffect } from "react";
import { DiagnoseFlow } from "../components/DiagnoseFlow";
import { symptoms, validateContent } from "../data";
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
      <DiagnoseFlow />
    </div>
  );
}
