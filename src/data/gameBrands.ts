/**
 * Which real brands may be named inside the ride and on the 3D bike.
 *
 * The rule is the owner's: a brand appears in the game only if this site has an Amazon link
 * that names it. Today that is one. To let another brand in, add its link to the parts data
 * first, then its name here exactly as `src/data/builds.ts` spells it. The parts pickers in
 * the labs keep every maker's name, because there it says which part the numbers belong to.
 */
const LINKED = new Set(["Bafang"]);

/** The part's own name when its brand is linked, otherwise the plain description. */
export const gameName = (brand: string, model: string, plain: string): string => (LINKED.has(brand) ? `${brand} ${model}` : plain);
