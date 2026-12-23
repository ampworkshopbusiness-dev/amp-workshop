import type { CSSProperties } from "react";
import { colorOfRank, type Rank } from "../../config/junkyard";
import { copy } from "../../data/copy";

/** The rarity of a part or finish, in words and in its color. */
export function Rarity({ tier }: { tier: Rank }) {
  return (
    <small className="rarity" style={{ "--tier": colorOfRank(tier) } as CSSProperties}>
      {copy.labs.ride.junk.tiers[tier]}
    </small>
  );
}
