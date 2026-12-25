import { useEffect, type CSSProperties } from "react";
import { Link, useLocation } from "react-router-dom";
import { COIN_SKINS } from "../../config/coins";
import { BUILD_DEFAULTS } from "../../lib/buildModel";
import { copy } from "../../data/copy";
import { clearFreshDeeds, noteDeed, useFreshDeeds } from "../../lib/deeds";
import { useCard } from "../../lib/progress";
import { useSavedBuild } from "../../lib/savedBuild";
import { useWallet } from "../../lib/wallet";
import { useEntitlement } from "../money/PremiumGate";
import { DEED_GLYPH } from "./DeedWall";
import { Medal, tierColor } from "./Medal";
import "../../styles/profile.css";

/** Notices the achievements that are earned around the site, and says so once in the corner. */
export function DeedWatch() {
  const { pathname, search } = useLocation();
  const card = useCard();
  const { skins } = useWallet();
  const { unlocked } = useEntitlement();
  const build = useSavedBuild().choices;
  const fresh = useFreshDeeds();

  useEffect(() => {
    noteDeed("pages", pathname.replace(/\/+$/, "") || "/");
    const now = new Date();
    noteDeed("days", `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`);
    if (now.getHours() < 5) noteDeed("night");
    const lab = pathname.startsWith("/labs") ? new URLSearchParams(search).get("lab") : null;
    if (lab && /^(packs|speed|limits|build|tuning|mods)$/.test(lab)) noteDeed("labs", lab);
  }, [pathname, search]);
  useEffect(() => {
    if (card.name.trim()) noteDeed("card", "name");
    if (card.pic) noteDeed("card", "pic");
  }, [card]);
  useEffect(() => {
    for (const s of skins) if (COIN_SKINS[s]) noteDeed("skins", s);
  }, [skins]);
  useEffect(() => {
    if (unlocked) noteDeed("member");
  }, [unlocked]);
  useEffect(() => {
    const keys = ["motorId", "controllerId", "series", "wheelId", "brakeId", "suspId", "treadId", "colorId", "chassisId"] as const;
    if (keys.some((k) => build[k] !== undefined && BUILD_DEFAULTS[k] !== undefined && build[k] !== BUILD_DEFAULTS[k])) noteDeed("build");
  }, [build]);
  useEffect(() => {
    if (!fresh.length) return;
    const t = window.setTimeout(clearFreshDeeds, 5200);
    return () => window.clearTimeout(t);
  }, [fresh]);

  const best = [...fresh].sort((a, b) => b.tier - a.tier)[0];
  const c = copy.ranking.deeds;
  return (
    <div className="deed-news" role="status">
      {best ? (
        <Link key={best.id} to="/achievements" className="deed-toast" style={{ "--tier": tierColor(best.tier) } as CSSProperties} onClick={clearFreshDeeds}>
          <Medal glyph={DEED_GLYPH[best.id]} tier={best.tier} size={40} label="" />
          <span>
            <small>{c.unlocked}</small>
            <strong>{c.list[best.id].name}</strong>
          </span>
          {fresh.length > 1 ? <em>{`+${fresh.length - 1}${c.more}`}</em> : null}
        </Link>
      ) : null}
    </div>
  );
}
