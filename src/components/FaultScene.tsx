import { copy } from "../data/copy";
import type { AnimationKey } from "../data/types";
import { BUILD_DEFAULTS } from "../lib/buildModel";
import { Diorama } from "./diorama/Diorama";

/** The 3D picture that goes with a fault, and one line on what it shows. */
export function FaultScene({ animation, fault = "", label, className = "" }: { animation: AnimationKey; fault?: string; label: string; className?: string }) {
  return (
    <figure className={`fault-scene ${className}`}>
      <div>
        <Diorama kind="fault" item={`${animation}|${fault}`} choices={BUILD_DEFAULTS} label={label} />
        <small aria-hidden="true">{copy.scenes.hint}</small>
      </div>
      {/* A cause can have its own picture. The general line would describe the wrong one. */}
      {fault ? null : <figcaption>{copy.scenes[animation]}</figcaption>}
    </figure>
  );
}
