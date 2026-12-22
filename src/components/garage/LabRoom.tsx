import { useEffect, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { copy } from "../../data/copy";
import { BUILD_DEFAULTS } from "../../lib/buildModel";
import { Diorama } from "../diorama/Diorama";
import { isGarage, LABS, labCopy, type LabId } from "../interactive/LabTabs";
import { SoundToggle } from "./SoundToggle";

/**
 * The full-screen Lab: a battery pack on a bench in a dark warehouse, a wall of live screens,
 * and the bench you picked on a glass panel in front. Changing bench walks the camera over.
 */
export function LabRoom({ id, children }: { id: LabId; children: ReactNode }) {
  const g = copy.labs.garage;
  const benches = LABS.filter((l) => !isGarage(l.id));
  useEffect(() => {
    document.documentElement.classList.add("in-garage");
    return () => document.documentElement.classList.remove("in-garage");
  }, []);
  return (
    <div className="gar labx">
      <Diorama kind="lab" choices={BUILD_DEFAULTS} focus={benches.findIndex((l) => l.id === id)} label={copy.labs.doors.lab.body} />
      <header className="gar-top">
        <Link to="/labs" className="gar-exit">
          {g.leaveLab}
        </Link>
        <nav className="gar-tabs" aria-label={copy.labs.doors.lab.title}>
          {benches.map((l) => (
            <Link key={l.id} to={`/labs?lab=${l.id}`} replace aria-current={l.id === id ? "page" : undefined}>
              {labCopy(l.id).label}
            </Link>
          ))}
        </nav>
        <Link to="/labs?lab=build" className="gar-exit">
          {copy.labs.doors.garage.title}
        </Link>
      </header>
      <SoundToggle />
      <div className="labx-panel lab-room" key={id} tabIndex={-1}>
        <header className="lab-room-head">
          <h1 className="t-h1">{labCopy(id).name}</h1>
          <p className="t-lead">{labCopy(id).blurb}</p>
        </header>
        {children}
      </div>
    </div>
  );
}
