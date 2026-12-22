import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePrefs } from "../../lib/usePrefs";
import { EMoto3D, type EMoto3DProps, type EMotoJob } from "../labs/EMoto3D";
import type { SwapKind } from "../labs/garage";

type StageProps = Omit<EMoto3DProps, "room" | "quality" | "className">;
const Stage = createContext<((p: StageProps) => void) | null>(null);

/**
 * One 3D bike for the whole garage. The tabs say what it should show with `useStage`; the
 * bike itself never unmounts, so changing tab keeps the same machine on the turntable.
 */
export function StageProvider({ children }: { children: ReactNode }) {
  const prefs = usePrefs();
  const [props, setProps] = useState<StageProps | null>(null);
  return (
    <Stage.Provider value={setProps}>
      <div className="gar-stage">{props ? <EMoto3D {...props} room quality={prefs.quality} /> : null}</div>
      {children}
    </Stage.Provider>
  );
}

export function useStage(props: StageProps) {
  const put = useContext(Stage);
  useEffect(() => put?.(props));
}

let jobs = 0;

/** Acts a mod or a setting out on the bike. A slider's stream of values becomes one job. */
export function useJob(): [EMotoJob | undefined, (kind: SwapKind, refit: boolean, title: string, detail: string) => void] {
  const [job, setJob] = useState<EMotoJob>();
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return [
    job,
    (kind, refit, title, detail) => {
      window.clearTimeout(timer.current);
      const go = () => setJob({ n: ++jobs, kind, refit, title, detail });
      if (refit) go();
      else timer.current = window.setTimeout(go, 380);
    },
  ];
}
