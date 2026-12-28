import { useEffect } from "react";
import { Link } from "react-router-dom";
import { copy } from "../../data/copy";
import { BuildLab } from "../interactive/BuildLab";
import { GARAGE_TABS, type GarageTab } from "../interactive/LabTabs";
import { ModsLab } from "../interactive/ModsLab";
import { TuningLab } from "../interactive/TuningLab";
import { GearStrip } from "../ui/PlayerHub";
import { SoundToggle } from "./SoundToggle";
import { StageProvider } from "./stage";

const TABS: Record<GarageTab, () => React.ReactElement> = { build: BuildLab, tuning: TuningLab, mods: ModsLab };

/** The full-screen garage: one bike, three tabs of things to do to it. */
export function Garage({ tab }: { tab: GarageTab }) {
  const g = copy.labs.garage;
  const Tab = TABS[tab];
  useEffect(() => {
    document.documentElement.classList.add("in-garage");
    return () => document.documentElement.classList.remove("in-garage");
  }, []);
  return (
    <div className="gar">
      <h1 className="sr-only">{copy.labs.doors.garage.title}</h1>
      <StageProvider>
        <header className="gar-top">
          <span className="gar-left">
            <Link to="/labs" className="gar-exit">
              {g.exit}
            </Link>
            <GearStrip />
          </span>
          <nav className="gar-tabs" aria-label={g.tabsLabel}>
            {GARAGE_TABS.map((id) => (
              <Link key={id} to={`/labs?lab=${id}`} replace aria-current={id === tab ? "page" : undefined}>
                {g.tabs[id]}
              </Link>
            ))}
            <Link to="/labs?lab=builder">{copy.labs.builder.tab}</Link>
            <Link to="/inventory" state={{ garage: tab }} className="gar-inv">
              {copy.inventory.title}
            </Link>
          </nav>
          <Link to="/labs?lab=packs" className="gar-exit">
            {g.toLab}
          </Link>
        </header>
        <SoundToggle />
        <Tab key={tab} />
      </StageProvider>
    </div>
  );
}
