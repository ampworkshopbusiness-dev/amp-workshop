import { NavLink } from "react-router-dom";
import { copy } from "../../data/copy";
import "../../styles/profile.css";

/** The same places as the account menu, as tabs, because a phone has no menu to hover over. */
export function CornerTabs() {
  return (
    <nav className="corner-tabs" aria-label={copy.nav.corner.title}>
      {copy.nav.corner.items.map((n) => (
        <NavLink key={n.to} to={n.to}>
          {n.label}
        </NavLink>
      ))}
    </nav>
  );
}
