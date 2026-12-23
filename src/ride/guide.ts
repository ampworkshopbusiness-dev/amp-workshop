/** The first ride, one small task at a time. No page code here: it only decides what is next. */
export const GUIDE_STEPS = ["go", "stop", "lift", "coins", "yard", "peg"] as const;
export type GuideStep = (typeof GUIDE_STEPS)[number];
const KEY = "amp.ride.guide";

export interface GuideNow {
  mph: number;
  braking: boolean;
  wheelie: boolean;
  peg: boolean;
  coins: number;
  bag: number;
}

export function createGuide() {
  let at = 0;
  try {
    at = localStorage.getItem(KEY) ? GUIDE_STEPS.length : 0;
  } catch {
    /* Private mode: the guide shows once per ride. */
  }
  let coins = -1;
  let fast = false;
  const finish = () => {
    at = GUIDE_STEPS.length;
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      /* As above. */
    }
  };
  return {
    skip: finish,
    /** The step to show, or null once the rider knows the ropes. */
    step(now: GuideNow): GuideStep | null {
      if (at >= GUIDE_STEPS.length) return null;
      if (coins < 0) coins = now.coins;
      if (now.mph > 14) fast = true;
      const done = {
        go: now.mph > 14,
        stop: fast && now.braking && now.mph < 4,
        lift: now.wheelie,
        peg: now.peg,
        coins: now.coins > coins,
        yard: now.bag > 0,
      }[GUIDE_STEPS[at]];
      if (done) {
        at++;
        coins = now.coins;
        if (at >= GUIDE_STEPS.length) finish();
      }
      return GUIDE_STEPS[at] ?? null;
    },
  };
}
