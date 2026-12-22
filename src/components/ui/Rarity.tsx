import type { CSSProperties } from "react";
import { tierOf, type Tier } from "../../config/junkyard";
import { copy } from "../../data/copy";

/** The rarity of a part or finish, in words and in its color. */
export function Rarity({ tier }: { tier: Tier }) {
  return (
    <small className="rarity" style={{ "--tier": tierOf(tier).color } as CSSProperties}>
      {copy.labs.ride.junk.tiers[tier]}
    </small>
  );
}
