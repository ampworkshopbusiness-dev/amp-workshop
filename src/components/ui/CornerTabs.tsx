import { Link, NavLink, useLocation } from "react-router-dom";
import { copy } from "../../data/copy";
import "../../styles/profile.css";

const { account, game, label } = copy.nav.corner;

/** The same pages as the two menus in the header, because a phone has no menu to hover over. The switch on top goes between the account and the game. */
export function CornerTabs() {
  const { pathname } = useLocation();
  const here = game.items.some((n) => pathname.startsWith(n.to)) ? game : account;
  return (
    <nav className="corner" aria-label={label}>
      <div className="corner-switch">
        {[account, game].map((g) => (
          <Link key={g.title} to={g.items[0].to} aria-current={g === here ? "true" : undefined}>
            {g.title}
          </Link>
        ))}
      </div>
      <div className="corner-tabs">
        {here.items.map((n) => (
          <NavLink key={n.to} to={n.to}>
            {n.label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
