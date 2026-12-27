import type { Symptom } from "../types";

/**
 * Suspension and steering.
 *
 * The mechanical half of the site: nothing electrical fails here, and the checks are
 * the ones a rider can do in a driveway with a metric hex set and a tire gauge. On
 * the dirt bikes and pit bikes the bench sees most, suspension is not a luxury item
 * either - a fork that packs through hits the stops and the rider feels it in the
 * bars, which reads as a wobble rather than as a setup problem.
 *
 * Costs are parts-and-shop rates, not what a rider pays a friend. Where a job is
 * really "take it to someone with a press", `escalate` says so.
 */
export const suspensionSymptoms: Symptom[] = [
  {
    id: "fork-pack-dive",
    categoryId: "suspension",
    slug: "ebike-front-fork-dives-under-braking",
    title: "The front end dives, then the bike wanders on the brakes",
    blurb: "It feels like the bars go light, and the bike wanders or clunks when I brake hard or hit a bump.",
    common: true,
    say: ["fork leaking", "fork seal", "fork oil", "fork too soft", "fork stiff", "front suspension", "front end dives", "forks bottom out", "fork clunks", "front shock", "fork bottoms out", "fork stuck", "fork wont compress", "fork problem", "fork", "fork tubes", "inverted fork", "stanchion"],
    animation: "fork-damping",
    guideTitle: "Front fork dives and the bike feels unstable under braking",
    guideIntro:
      "A fork that uses up all its travel on normal bumps is a setup problem before it is a broken part. Work through the four checks in this order and you can tell a soft spring from worn bushings, dead oil, or simply under-inflated tires pretending to be both.",
    questions: [
      {
        id: "when-it-happens",
        kind: "feel",
        prompt: "When does the front end feel wrong?",
        why: "The trigger tells us whether the fork is running out of travel or whether something is actually loose. Diving is a spring-and-preload question; a clunk or a notch is a hardware question.",
        animation: "fork-damping",
        steps: [
          "Ride a stretch you know, and note the moment it feels wrong: braking, bumps, or all the time.",
          "Try it twice. Once sitting, once standing on the pegs or pedals.",
        ],
        answers: [
          {
            id: "under-braking",
            label: "Under hard braking - the bars go light and the dive is sudden",
            meaning: "The fork is using its whole travel to do the job a stiffer spring or more preload should do.",
            evidence: [
              { cause: "preload-too-soft", weight: 3 },
              { cause: "rebound-oil-degraded", weight: 1 },
            ],
          },
          {
            id: "bumps-only",
            label: "Over bumps and curbs, but braking feels normal",
            evidence: [{ cause: "rebound-oil-degraded", weight: 2 }],
          },
          {
            id: "always",
            label: "All the time, even rolling on flat ground",
            meaning: "Nothing is compressing, so something has play in it.",
            evidence: [
              { cause: "bushings-worn", weight: 3 },
              { cause: "tyre-pressure-low", weight: 1 },
            ],
          },
          {
            id: "one-side",
            label: "It pulls or knocks to one side",
            evidence: [{ cause: "bushings-worn", weight: 2 }],
          },
        ],
        branch: { always: ["bounce-test"], "under-braking": ["bounce-test"] },
      },
      {
        id: "bounce-test",
        kind: "feel",
        prompt: "Push down hard on the bars and let go. How does it come back?",
        why: "This is the rebound test, and it separates a spring problem from an oil problem. A fork should settle after one return. Springing back up and down repeatedly means the oil that damps the movement has lost its thickness or level.",
        steps: [
          "Stand beside the bars, front brake held so the wheel can't roll.",
          "Push the bars down hard with both hands, then let go quickly.",
          "Watch the front of the bike, not the wheel.",
        ],
        safety: "Hold the front brake before you lean on the bars. A bike with no wheel chock can roll forward and come down on you.",
        animation: "fork-damping",
        answers: [
          {
            id: "one-return",
            label: "Compresses and returns once, then settles",
            meaning: "That is a fork doing what it should. The feeling is coming from somewhere else.",
            evidence: [{ cause: "tyre-pressure-low", weight: 2 }],
          },
          {
            id: "pogo",
            label: "Bounces up and down two or three times",
            evidence: [
              { cause: "rebound-oil-degraded", weight: 3 },
              { cause: "preload-too-soft", weight: 1 },
            ],
          },
          {
            id: "hard-stop",
            label: "Hard and jarring, like it hits something at the end",
            evidence: [{ cause: "preload-too-soft", weight: 3 }],
          },
          {
            id: "notchy",
            label: "Moves in steps, or sticks and then frees",
            meaning: "Stiction - the seals or the bushings are grabbing the stanchion instead of sliding on it.",
            evidence: [{ cause: "bushings-worn", weight: 3 }],
          },
        ],
      },
      {
        id: "fork-type",
        kind: "spec",
        prompt: "What kind of forks are on the bike?",
        why: "The remedy depends entirely on this. A coil fork with a preload collar takes oil and spacers. An air fork takes a pump and a service kit. A basic no-name fork has no adjustment at all, and the honest answer is different parts.",
        answers: [
          {
            id: "air",
            label: "Air - there's a valve like a tire valve on top of one side",
            evidence: [
              { cause: "preload-too-soft", weight: 2 },
              { cause: "rebound-oil-degraded", weight: 1 },
            ],
          },
          {
            id: "coil",
            label: "Coil spring, with a threaded collar or a snap ring on top",
            evidence: [{ cause: "preload-too-soft", weight: 2 }],
          },
          {
            id: "no-adjust",
            label: "Nothing to adjust - it's a plain fork",
            evidence: [
              { cause: "bushings-worn", weight: 2 },
              { cause: "tyre-pressure-low", weight: 1 },
            ],
          },
          {
            id: "unknown",
            label: "I don't know",
            meaning: "Look for a valve cap on top of the right fork tube. Air fork if there is one.",
            evidence: [{ cause: "preload-too-soft", weight: 1 }],
          },
        ],
      },
      {
        id: "tyre-pressure",
        kind: "measure",
        prompt: "What are the front tire pressures, measured today?",
        why: "Low pressure makes a bike feel soft, vague and unstable, and it is the single most common reason a rider arrives believing the suspension is broken. It costs nothing to rule out and takes a minute.",
        tools: ["A gauge that reads down to 5 psi"],
        steps: [
          "Check cold - before riding, or within a few minutes of stopping.",
          "Compare with the number on the tire sidewall, which is the maximum, not the target.",
          "Fat tires on commuters want far less than people assume; knobbies on a dirt bike want a different range again.",
        ],
        answers: [
          {
            id: "low",
            label: "Clearly under the range the tire is marked for",
            evidence: [{ cause: "tyre-pressure-low", weight: 3 }],
          },
          {
            id: "right",
            label: "Inside the range, checked today",
            meaning: "Pressure ruled out. That is worth knowing before spending anything.",
            evidence: [
              { cause: "preload-too-soft", weight: 2 },
              { cause: "rebound-oil-degraded", weight: 1 },
            ],
          },
          {
            id: "never",
            label: "Never measured it",
            evidence: [{ cause: "tyre-pressure-low", weight: 2 }],
          },
        ],
      },
    ],
    causes: [
      {
        id: "preload-too-soft",
        name: "Preload or spring rate too soft for the rider",
        summary: "The fork is using all its travel on ordinary bumps because it was never set for your weight.",
        prior: 3,
        severity: "minor",
        diyLevel: "basic",
        timeEst: "30-60 min",
        costEstUsd: [0, 60],
        animation: "fork-damping",
        explanation:
          "Preload is how much the spring is squeezed before the fork is even loaded. Add preload and the fork starts the ride higher in its travel, so the same bump uses less of it. It does not make the spring stiffer - a common confusion - it changes where in the travel you sit. Setting it means aiming for a measured *sag*: the amount the fork compresses with you on the bike. For trail riding, something near 25-30% of the travel is the usual starting point; a heavier rider needs more preload or a stiffer spring, and no amount of oil will substitute.",
        fix: {
          steps: [
            {
              title: "Measure the sag you have",
              body: "With the bike upright and no weight on it, measure from a fixed point on the fork tube to the top of the seal or lower. Sit on the bike in riding position, have someone read the same measurement again, and stand off. The difference is your sag.",
            },
            {
              title: "Adjust preload in equal steps",
              body: "Turn the collar or add a spacer a few threads at a time, then re-measure. On a coil fork the collar usually needs a spanner or a hard punch; on an air fork, add pressure in 10 psi steps and re-measure.",
              caution: "A collar that has been sitting can seize. Ease it free rather than forcing, which is how fork uppers get marked and bent.",
            },
            {
              title: "Repeat the bounce test",
              body: "Same push, same brake. If it settles after one return and the dive is gone under braking, the setting was the whole problem.",
            },
          ],
          parts: [
            {
              name: "Fork oil, correct weight for the fork",
              why: "If the fork is opened to change springs, the oil is fresh oil at the same time. Never re-use drained oil.",
              beforeBuying: "The weight and the volume are per fork model. Guessing the volume is how a fork ends up with too little oil and a harsh bottom.",
              search: "fork oil 7.5wt suspension",
              estCostUsd: [12, 30],
            },
          ],
        },
        escalate:
          "If the fork still packs through at the top of its preload range, the spring rate is wrong for the weight. A rate change is a parts job, and on a sealed fork a full service is worth doing at the same time.",
        relatedSymptoms: ["rear-shock-bottom"],
      },
      {
        id: "rebound-oil-degraded",
        name: "Fork oil degraded or low",
        summary: "The damping oil that controls the return has thinned out, leaked past a seal, or was never at the right level.",
        prior: 2,
        severity: "moderate",
        diyLevel: "intermediate",
        timeEst: "1.5-3 hr",
        costEstUsd: [25, 120],
        animation: "fork-damping",
        explanation:
          "A spring stores energy; oil is what stops it handing that energy back to you. Inside the fork, a piston with small ports is forced through the oil as the wheel rebounds, and the resistance is what makes the return smooth instead of a pogo. Oil shears and thins over years, and a scored or hardened seal lets it escape, so the level drops and the piston starts moving through air. The result is a fork that still springs but no longer controls: lively under braking, harsh at the end of travel, and bouncing after a bump.",
        fix: {
          steps: [
            {
              title: "Look for the leak first",
              body: "An oily film down the fork leg, or dirt stuck to it in a line, says the seal is past. A dry leg with the same symptoms says the oil has simply aged or the level was wrong at the last service.",
            },
            {
              title: "Drain and measure what comes out",
              body: "Loosen the damper or drain plug and let it drain into a graduated cup. Note both the volume and the color. Thin, gray, or metallic-looking oil is telling you something about the inside of that fork.",
              caution: "Drain into a container you can close. Fork oil is not something to leave in an open cup in a garage.",
            },
            {
              title: "Refill to the model's volume, not to a guess",
              body: "Set the oil height with a syringe or a marked tube if the fork calls for a level rather than a volume, then reassemble with new seals and a fresh wiper.",
            },
          ],
          parts: [
            {
              name: "Fork seal and wiper kit for the model",
              why: "The seal keeps oil in and the wiper keeps grit out. Opening a fork and re-using the old seals means doing the job twice.",
              beforeBuying: "Fork diameter and year. A kit that is 2mm wide will weep for a different reason than a torn one.",
              search: "suspension fork seal and wiper kit",
              estCostUsd: [12, 35],
            },
          ],
        },
        escalate:
          "A scored fork tube - a groove you can feel with a fingernail along the chrome - will destroy every new seal you fit. That is a replacement tube or a rebuild, not a service.",
        relatedSymptoms: ["fork-pack-dive", "rear-shock-bottom"],
      },
      {
        id: "bushings-worn",
        name: "Worn fork bushings or a loose axle",
        summary: "The fork slides on play rather than on fit, so the front end moves sideways as well as up and down.",
        prior: 2,
        severity: "moderate",
        diyLevel: "intermediate",
        timeEst: "1-2 hr",
        costEstUsd: [20, 140],
        animation: "fork-damping",
        explanation:
          "Telescopic forks locate the wheel with bushings or bearings at the top and bottom of the lowers. As they wear, the fit loosens, and the wheel gains a small side-to-side movement that the tire flex used to hide. The feel is a front end that wanders, knocks over bumps, and tracks oddly one-way after a tip-over. A quick check before blaming parts: with the wheel off the ground, grab the lower fork legs and try to move the wheel forward and back. Any click or notch is play, and the axle nut is the first thing to check, because a loose axle mimics worn bushings perfectly and costs nothing.",
        fix: {
          steps: [
            {
              title: "Torque the axle and the pinch bolts",
              body: "Clean the seat surfaces, refit the axle, torque to the bike's number, then re-test the forward-and-back movement. A good share of these faults close here.",
            },
            {
              title: "Check the play is in the fork, not the steering",
              body: "Hold the lower legs and rock while watching the head tube. If the movement is at the steering rather than the wheel, the answer is the headset.",
            },
            {
              title: "Replace bushings one pair at a time",
              body: "Press or drive the old bushings out, clean the bores, fit the new pair, and re-check before the wheel goes back on.",
              caution: "Driving a bushing in crooked scores the housing. A press makes this a clean job; a hammer makes it a fork replacement.",
            },
          ],
          parts: [
            {
              name: "Fork bushing set",
              why: "Worn bushings let the wheel move sideways under load, which is the wander you are feeling.",
              beforeBuying: "Diameter and length of the old bushings, measured - not the model's marketing name.",
              search: "fork bushing set suspension",
              estCostUsd: [18, 60],
            },
          ],
        },
        escalate:
          "If the play is in the casting rather than the bushings - a worn or ovalised bore - the fork needs machining or replacing. Keep riding on it and the next thing to fail is the axle.",
        relatedSymptoms: ["steering-wobble", "power-cuts"],
      },
      {
        id: "tyre-pressure-low",
        name: "Tyre pressure doing the pretending",
        summary: "Under-inflation makes a bike feel soft, vague and unstable, and nothing on the bike is actually wrong.",
        prior: 1,
        severity: "cosmetic",
        diyLevel: "zero-tools",
        timeEst: "5 min",
        costEstUsd: [0, 25],
        animation: "fork-damping",
        explanation:
          "The tire is the first inch of suspension and it has no damping at all. A soft carcass deflects under braking, so the geometry slackens and the bars feel light. Fat-tire commuters make this worse because a big volume at a low number still looks and feels like a soft tire, and riders run them far below what they intend. It also hides: correct the pressure and the vague feel often vanishes on the same ride, which is why this is worth ruling out before buying parts for a fork that is fine.",
        fix: {
          steps: [
            {
              title: "Set it cold, to the tire's own range",
              body: "The sidewall number is a maximum. For a fat commuter, a starting point around 15-20 psi, and for a knobby dirt tire something near 15-18 psi, then adjust by feel in small steps.",
            },
            {
              title: "Re-test the same corner",
              body: "Ride the stretch that felt vague and compare directly rather than by memory. Suspension feel is easy to imagine fixed.",
            },
          ],
          parts: [
            {
              name: "A low-range gauge",
              why: "Pump-station gauges are inaccurate at the numbers these tires run, which is where the whole problem starts.",
              search: "tyre gauge low range psi",
              estCostUsd: [10, 25],
            },
          ],
        },
        relatedSymptoms: ["assist-lag"],
      },
    ],
  },
  {
    id: "rear-shock-bottom",
    categoryId: "suspension",
    slug: "ebike-rear-suspension-bottoming-out",
    title: "The rear suspension bottoms out over small bumps",
    blurb: "A hard clunk from the back over things that should not be big hits, and the bike feels kicked around.",
    say: ["rear shock", "shock leaking", "back suspension", "rear suspension", "bottoms out", "too bouncy", "rear end sags", "shock blown", "suspension squeaks", "mushy suspension"],
    animation: "rear-shock",
    guideTitle: "Rear suspension bottoms out with a clunk over small bumps",
    guideIntro:
      "Bottoming is almost always a setting that drifted rather than a part that failed. Measuring sag takes ten minutes and answers most of it; the rest is a shock that has lost its damping, or linkage bearings with play in them.",
    questions: [
      {
        id: "when-bottoming",
        kind: "feel",
        prompt: "When does it bottom?",
        why: "Bottoming with a passenger or cargo is a spring-rate or preload question. Bottoming with the rider alone means the shock is nowhere near its intended ride height, which is a setting, a sag, or a tired damper.",
        animation: "rear-shock",
        answers: [
          {
            id: "loaded-only",
            label: "Only with a passenger or a load",
            evidence: [{ cause: "preload-too-low", weight: 3 }],
          },
          {
            id: "rider-only",
            label: "With just me on it, over things I'd call small",
            evidence: [
              { cause: "preload-too-low", weight: 2 },
              { cause: "damping-worn", weight: 2 },
            ],
          },
          {
            id: "sharp-clunk",
            label: "With a sharp metal clunk, not a soft cushioning feel",
            meaning: "Metal on metal means travel is gone and something is hitting a hard stop.",
            evidence: [
              { cause: "damping-worn", weight: 2 },
              { cause: "linkage-bearing-play", weight: 2 },
            ],
          },
          {
            id: "one-side-clunk",
            label: "With a knock that I can feel is side to side",
            evidence: [{ cause: "linkage-bearing-play", weight: 3 }],
          },
        ],
      },
      {
        id: "measure-sag",
        kind: "measure",
        prompt: "Measure the rear sag: how much does the suspension settle with you on it?",
        why: "Sag is the number that tells us where in the travel the bike rides. Too little sag and the shock is wound up high with no travel left for a bump to use; too much and it sits at the bottom of its range and clunks on everything. Everything else on this page is guesswork until this is measured.",
        tools: ["A tape measure or a zip tie on the shock shaft", "Somewhere to sit on the bike without falling over"],
        steps: [
          "Park on level ground with the bike upright, no weight on it, and measure the eye-to-eye length of the shock, or the shaft showing.",
          "Sit on the bike in riding position, feet on the pegs or pedals, and read it again.",
          "Subtract. Divide by the total available travel if you know it, to get a percentage.",
          "Bounce once or twice to settle it before reading, otherwise you measure stiction rather than sag.",
        ],
        safety: "Have someone hold the bike or lean it against a wall you trust. You are going to be sitting on it with a tape measure in hand.",
        answers: [
          {
            id: "hardly-any",
            label: "Barely moves at all - under about 10%",
            meaning: "The spring is wound up hard and the wheel can't rise into a bump.",
            evidence: [{ cause: "preload-too-high", weight: 3 }],
          },
          {
            id: "in-range",
            label: "Roughly 20-30% of the travel",
            evidence: [{ cause: "damping-worn", weight: 2 }],
          },
          {
            id: "sits-low",
            label: "Sits very low - more like 35% or more",
            evidence: [{ cause: "preload-too-low", weight: 3 }],
          },
          {
            id: "cant-measure",
            label: "I can't measure it on this bike",
            meaning: "Some shocks have no visible shaft and no easy reference.",
            evidence: [{ cause: "damping-worn", weight: 1 }],
          },
        ],
      },
      {
        id: "rebound-behavior",
        kind: "feel",
        prompt: "Compress the rear hard and let go. What does it do?",
        why: "Same test as the forks: the spring's job is to store, the damper's job is to release. A shock that keeps moving after you let go, or that packs down and stays down, has lost its control rather than its spring.",
        steps: [
          "Hold the bars, push the seat down hard and release.",
          "Do it three times and watch the tail of the bike.",
        ],
        animation: "rear-shock",
        answers: [
          {
            id: "settles-once",
            label: "Comes up once and stops",
            evidence: [{ cause: "preload-too-low", weight: 2 }],
          },
          {
            id: "keeps-moving",
            label: "Keeps oscillating for two or three cycles",
            evidence: [{ cause: "damping-worn", weight: 3 }],
          },
          {
            id: "packs-down",
            label: "Gets lower and lower as I keep pushing",
            meaning: "Packing down - the shock never fully returns between hits.",
            evidence: [{ cause: "damping-worn", weight: 3 }],
          },
          {
            id: "stiff-jerky",
            label: "Very stiff and jarring, hardly moves",
            evidence: [{ cause: "preload-too-high", weight: 2 }],
          },
        ],
      },
      {
        id: "shock-look",
        kind: "look",
        prompt: "Look at the shock body and the linkage with a torch. What do you see?",
        why: "A shock that has lost its oil says so on the outside, and worn linkage bearings show as movement you can measure with your hands. This check costs nothing and can end the diagnosis in one look.",
        steps: [
          "Wipe the shock shaft clean and look for an oily band or drips below it.",
          "Grip the swingarm or the linkage and try to move it side to side.",
          "Check the mounts where the shock meets the frame at both ends.",
        ],
        answers: [
          {
            id: "wet-shock",
            label: "The shock is oily or wet down one side",
            meaning: "The seal has gone. The damping is leaking out onto your swingarm.",
            evidence: [{ cause: "damping-worn", weight: 3 }],
            recommendService: true,
          },
          {
            id: "linkage-play",
            label: "The linkage or swingarm moves side to side, or clicks",
            evidence: [{ cause: "linkage-bearing-play", weight: 3 }],
          },
          {
            id: "dry-clean",
            label: "Dry and clean, no visible play",
            evidence: [
              { cause: "preload-too-low", weight: 2 },
              { cause: "preload-too-high", weight: 1 },
            ],
          },
          {
            id: "cracked-mount",
            label: "A mount is cracked, elongated, or a bolt is missing",
            meaning: "That is a structural problem, not a setup problem.",
            stop: true,
            stopMessage:
              "A cracked or ovalised shock mount means the suspension is no longer positively located to the frame. Stop riding it: the failure mode is the mount giving way under load. Get it welded or replaced properly before the next ride.",
          },
        ],
      },
    ],
    causes: [
      {
        id: "preload-too-low",
        name: "Sag set too low - preload or air pressure out",
        summary: "The shock is sitting at the bottom of its travel before you hit anything.",
        prior: 3,
        severity: "minor",
        diyLevel: "basic",
        timeEst: "20-40 min",
        costEstUsd: [0, 40],
        animation: "rear-shock",
        explanation:
          "Rear travel is split: some of it is left for the bump to use, some is already taken by the rider's weight. Sag is that second number, and if it is too big there is nothing left when the wheel kicks up. Coil shocks take preload - a threaded collar or a snap-ring position - and air shocks take pressure. Both are meant to be changed when the bike carries a different load, which is exactly why so many bikes are set up for a solo rider and then spend their life carrying a passenger.",
        fix: {
          steps: [
            {
              title: "Set the sag you want, not the sag you have",
              body: "Add preload or pressure in small steps, bounce, and re-measure each time. Aim for the middle of the range the bike's type wants - around 25-30% is the usual starting point for trail use.",
            },
            {
              title: "Re-test the bump that was clunking",
              body: "Find the same kerb or speed bump. If the sharp bottoming is gone, the setting was the fault and nothing needs replacing.",
            },
          ],
          parts: [
            {
              name: "Shock pump, if it's an air shock",
              why: "A track pump won't read the small changes an air shock needs, and a gauge that rounds to the nearest 10 makes setup guesswork.",
              search: "shock pump air suspension gauge",
              estCostUsd: [25, 40],
            },
          ],
        },
        relatedSymptoms: ["fork-pack-dive"],
      },
      {
        id: "preload-too-high",
        name: "Sag set too high - wound up with no give left",
        summary: "The shock is so preloaded that the wheel can't rise, so every bump goes into the frame instead.",
        prior: 1,
        severity: "minor",
        diyLevel: "basic",
        timeEst: "20 min",
        costEstUsd: [0, 40],
        animation: "rear-shock",
        explanation:
          "The opposite error, and it feels similar to a rider: harsh and skipping, and a clunk when the wheel is forced up. Too much preload keeps the suspension high in its travel, so the tire and the linkage take the hit instead of the spring. It also loses traction because the wheel skips across the bump rather than following it, which riders describe as the back end 'going light'.",
        fix: {
          steps: [
            {
              title: "Back the preload off in steps",
              body: "Reduce it a few turns or a few psi, bounce, re-measure. Note the starting position so you can come back to it.",
              caution: "A threaded collar under load can be tight. Release the spring tension first by taking the wheel off the ground or the weight off the bike.",
            },
          ],
          parts: [],
        },
        relatedSymptoms: ["fork-pack-dive"],
      },
      {
        id: "damping-worn",
        name: "Shock oil leaking or damping gone",
        summary: "The spring still works and the damper doesn't, so the bike pogo's and then hits the bottom.",
        prior: 2,
        severity: "moderate",
        diyLevel: "pro-only",
        timeEst: "Shop job",
        costEstUsd: [45, 260],
        animation: "rear-shock",
        explanation:
          "Cheap coil-over shocks on commuter and kids' bikes often have very little damping at all from the factory - a spring and a sealed tube with oil enough to lubricate, not to control. When the seal weeps, even that goes. The tell is the rebound test: the spring returns whatever the oil is doing, so a shock that keeps oscillating or packs lower with each hit has lost control rather than support. Replacement is usually the honest answer on a budget shock; rebuilding one only makes sense if the unit is serviceable and worth the labor.",
        fix: {
          steps: [
            {
              title: "Confirm it's the damper, not the setting",
              body: "Set the sag correctly and re-test. If the packing-down and the oscillation stay, the damping is the fault.",
            },
            {
              title: "Measure the shock before ordering",
              body: "Eye-to-eye length and stroke, measured on the bike. Two shocks that look identical for the same model commonly differ by 5mm, and the wrong one changes the geometry.",
            },
          ],
          parts: [
            {
              name: "Replacement rear shock",
              why: "Where the original is a sealed, non-serviceable coil-over, a new unit costs less than a rebuild.",
              beforeBuying: "Length and stroke measured off the bike, plus the mount hardware sizes.",
              search: "coil rear shock ebike replacement",
              estCostUsd: [45, 200],
            },
          ],
        },
        escalate:
          "A remote-reservoir or a proper air shock is worth servicing rather than replacing, and that is a shop job with the right gas and tools.",
        relatedSymptoms: ["fork-pack-dive", "steering-wobble"],
      },
      {
        id: "linkage-bearing-play",
        name: "Worn linkage or swingarm bearings",
        summary: "The pivot has play, so the rear end knocks sideways and the shock never sees the bump squarely.",
        prior: 1,
        severity: "moderate",
        diyLevel: "intermediate",
        timeEst: "1.5-3 hr",
        costEstUsd: [25, 160],
        animation: "bearing-play",
        explanation:
          "Full-suspension frames multiply the wheel's movement through links and pivots, and every pivot is a bearing with a bolt through it. Water and grit get in at the seal, the races wear, and the arm starts to move sideways as well as rotating. The knock you hear is that movement taking up its slack under load. It is often mistaken for a failing shock because the bike feels soft and clunky at the same time - but a shock cannot be moved sideways by hand, and a worn pivot can.",
        fix: {
          steps: [
            {
              title: "Find which pivot",
              body: "With the wheel off the ground, grip each end of the swingarm and rock it side to side while watching every pivot bolt. Movement at one bolt and none at the others is the answer.",
            },
            {
              title: "Check the bolt before the bearing",
              body: "Pivot bolts loosen. Clean the threads, torque to a sensible number for the size and grade, and re-test.",
              caution: "Do not run a pivot bolt at full torque on dry or dirty threads - you can stretch it and read a false 'tight'.",
            },
            {
              title: "Press the bearings out and clean the housing",
              body: "Note which way they came out, clean the bores, and fit new bearings squarely. Grease the seals' lips if they're serviceable.",
            },
          ],
          parts: [
            {
              name: "Pivot bearing set",
              why: "The bearings take the side load the frame puts through the links.",
              beforeBuying: "Bearing size stamped on the old race - usually a metric number like 6002 or 6804 - plus sealed versus open.",
              search: "pivot bearing 6002 6804 sealed",
              estCostUsd: [12, 45],
            },
          ],
        },
        escalate:
          "A pivot bore that has worn oval in the frame is not a bearing job. It needs a frame shop, and on an aluminium frame that is a serious conversation about whether the bike is worth it.",
        relatedSymptoms: ["fork-pack-dive"],
      },
    ],
  },
  {
    id: "steering-wobble",
    categoryId: "suspension",
    slug: "ebike-handlebars-wobble-or-click-when-braking",
    title: "The handlebars wobble, or there's a click from the steering when I brake",
    blurb: "A knock or a notch when I brake or turn, and the bars feel loose or notchy at low speed.",
    urgent: true,
    say: ["speed wobble", "death wobble", "handlebars shake", "handlebars wobble", "headset loose", "steering loose", "clunk when braking", "front end shakes", "play in steering", "shimmy", "handlebar shake", "loose headset", "headset play", "front end clunk", "notchy steering", "stiff steering", "wobble on my", "shimmy wobble", "steering tube", "steering play", "steering wobble", "steering head"],
    animation: "steering-load",
    guideTitle: "Handlebar wobble or clicking from the steering under braking",
    guideIntro:
      "Steering play has three sources and they feel almost identical: a headset that needs adjusting, a bearing that is already damaged, or a clamp bolt that has loosened. The order of the checks here goes from free to expensive, and one of them is a reason to stop riding today.",
    questions: [
      {
        id: "where-is-it",
        kind: "listen",
        prompt: "Where does the knock or the looseness seem to come from?",
        why: "Hand position matters here. A headset click arrives with the front brake on and the bars still; a fork or wheel click arrives with the wheel moving up and down. Put a hand on the head tube and on the lowers so you can feel which one is moving.",
        steps: [
          "Rest a palm on the frame where the fork enters the head tube.",
          "Rock the bike hard forward and backward with the front brake held.",
          "Note where the movement is felt rather than where it is heard - noise travels along a frame.",
        ],
        animation: "steering-load",
        answers: [
          {
            id: "head-tube",
            label: "Right at the head tube, felt through the frame",
            evidence: [
              { cause: "headset-loose", weight: 3 },
              { cause: "headset-worn", weight: 1 },
            ],
          },
          {
            id: "clamp",
            label: "Up at the stem or the top clamp bolts",
            evidence: [{ cause: "clamp-torque-lost", weight: 3 }],
          },
          {
            id: "wheel",
            label: "Down at the wheel or the hub",
            evidence: [{ cause: "hub-bearing-loose", weight: 3 }],
          },
          {
            id: "cant-tell",
            label: "Can't tell - it's all round the front",
            evidence: [{ cause: "headset-loose", weight: 1 }],
          },
        ],
      },
      {
        id: "rock-test",
        kind: "feel",
        prompt: "Hold the front brake and rock the bike hard back and forth. Does the steering notch or click?",
        why: "This is the standard headset test, and it works because the brake locks the wheel to the fork while the fork is loaded forward and back through the steering. A click or a distinct notch that you feel with your hand on the head tube is play that shouldn't be there.",
        steps: [
          "Stand beside the bike, front brake clamped hard.",
          "Rock the bike forward and backward sharply.",
          "Pinch the fork legs against the frame with your fingers to feel for the moment of movement.",
        ],
        animation: "bearing-play",
        answers: [
          {
            id: "notch",
            label: "Yes - a distinct click or notch each time",
            evidence: [
              { cause: "headset-loose", weight: 3 },
              { cause: "headset-worn", weight: 2 },
            ],
          },
          {
            id: "silky",
            label: "No, it moves smoothly with nothing to feel",
            evidence: [{ cause: "clamp-torque-lost", weight: 2 }],
          },
          {
            id: "gritty",
            label: "No click, but it feels grainy when I turn the bars",
            meaning: "Racing or grit inside the bearing, rather than looseness.",
            evidence: [{ cause: "headset-worn", weight: 3 }],
          },
        ],
      },
      {
        id: "notchy-steering",
        kind: "feel",
        prompt: "With the front wheel lifted off the ground, turn the bars slowly from lock to lock. Does it bind anywhere?",
        why: "A worn headset has a comfortable spot where the bearings have brinelled - small dents from load - and a tight notch over the dents. It also tells us whether the problem follows the bars or the wheel, which separates steering from fork.",
        steps: [
          "Support the bike so the front wheel is off the ground safely.",
          "Let the bars swing down through the center and watch whether they settle off-centre.",
          "Feel for a notch as you turn, slowly.",
        ],
        safety: "Chock or hold the bike so it cannot fall on you while the front wheel is free. Do not prop it on a kickstand you would not lean on twice.",
        animation: "bearing-play",
        answers: [
          {
            id: "centre-notch",
            label: "A notch right at straight ahead",
            meaning: "Classic brinelling - dents where the bearings sit under the most load.",
            evidence: [{ cause: "headset-worn", weight: 3 }],
          },
          {
            id: "loose-centre",
            label: "Dead free at straight ahead, tighter at the ends",
            evidence: [{ cause: "headset-loose", weight: 3 }],
          },
          {
            id: "smooth",
            label: "Smooth all the way, no binding",
            evidence: [
              { cause: "hub-bearing-loose", weight: 2 },
              { cause: "clamp-torque-lost", weight: 1 },
            ],
          },
          {
            id: "bars-drop",
            label: "The bars drop hard to one side and stay there",
            evidence: [{ cause: "clamp-torque-lost", weight: 2 }],
          },
        ],
      },
      {
        id: "history",
        kind: "look",
        prompt: "Did anything happen before this started?",
        why: "Steering play has a history. A tip-over or a curb hit loosens clamps and bends things; a wash drives water into a bearing; and 'it has felt like that since I bought it' usually means nobody ever set the headset up at all.",
        answers: [
          {
            id: "drop",
            label: "It fell over, or I dropped it off a curb",
            evidence: [
              { cause: "clamp-torque-lost", weight: 2 },
              { cause: "headset-worn", weight: 2 },
            ],
          },
          {
            id: "after-wash",
            label: "After a wash or a lot of rain",
            meaning: "Water got in where a seal should have kept it out.",
            evidence: [{ cause: "headset-worn", weight: 3 }],
          },
          {
            id: "new-bike",
            label: "Since I got it - it's never felt right",
            evidence: [{ cause: "headset-loose", weight: 3 }],
          },
          {
            id: "gradual",
            label: "Gradually, over months",
            evidence: [
              { cause: "headset-loose", weight: 2 },
              { cause: "hub-bearing-loose", weight: 2 },
            ],
          },
        ],
      },
    ],
    causes: [
      {
        id: "headset-loose",
        name: "Headset preload loose",
        summary: "The bearing race is not clamped, so the steering rocks forward and back under brake load.",
        prior: 3,
        severity: "moderate",
        diyLevel: "basic",
        timeEst: "20-45 min",
        costEstUsd: [0, 20],
        animation: "steering-load",
        explanation:
          "A headset is two bearing races clamped between the frame and the fork, with a top cap and bolt that set the clamp load before the stem or the top yoke bolts pinch the fork. The preload bolt does the adjusting; the pinch bolts hold it. When only the pinch bolts are tight, the preload creeps loose with every bump, and the play comes back. This is the most common steering complaint on a new assembly, and it is the reason 'torque the bolts' is not the whole job - the preload has to be set first, then the pinch bolts hold what you set.",
        fix: {
          steps: [
            {
              title: "Slacken the pinch bolts",
              body: "On a threadless steering stem, loosen the two bolts on the stem's top yoke or the bolts clamping the fork's upper tube. The fork has to be able to move in the frame for preload to change.",
            },
            {
              title: "Snug the top cap until the play disappears",
              body: "Turn the top bolt a small fraction at a time, testing the rock-and-brake movement between each. Stop the moment the play is gone, then turn a little more.",
              caution: "Over-tight here is what makes the bars notch when turning. Add a quarter turn at a time, never a full one.",
            },
            {
              title: "Re-tighten the pinch bolts, then re-test",
              body: "Tighten the pinch bolts evenly, alternating sides, then do the rock test and the lock-to-lock turn again. If the notch came back after pinching, the stem is binding - check the spacers are clean and stacked correctly.",
            },
          ],
          parts: [],
        },
        escalate:
          "If the play returns within a few rides of setting it correctly, the star nut or the compression plug is not holding, or a race is cracked. Both mean the fork comes out.",
        relatedSymptoms: ["fork-pack-dive"],
      },
      {
        id: "clamp-torque-lost",
        name: "Stem, yoke or axle bolts loose",
        summary: "Something that clamps the fork to the frame or the wheel to the fork has backed off.",
        prior: 3,
        severity: "serious",
        diyLevel: "zero-tools",
        timeEst: "15 min",
        costEstUsd: [0, 20],
        animation: "steering-load",
        explanation:
          "Vibration backs bolt threads out, and on an electric bike it happens faster than on a petrol one because there is no engine noise to mask a knock. A loose stem clamp lets the bars rotate or move independently of the fork, which feels like wobble. Loose triple-clamp or yoke bolts let the whole fork move in the head tube. Loose axle bolts let the wheel shift in the dropouts, which shows up as a knock plus a steering that pulls to one side.",
        fix: {
          steps: [
            {
              title: "Go round the front end with the right key",
              body: "Axle nuts, pinch bolts, stem faceplate, brake caliper bolts, the bolt holding the fender and the brake line guide. Check each; note which ones moved before you reach resistance.",
            },
            {
              title: "Torque rather than grunt",
              body: "Common sizes want somewhere near 8-15 Nm on M8 and M6 fasteners in aluminium, but the bike's own numbers beat a general rule. Use a torque wrench for anything structural.",
              caution: "Aluminium threads strip and crush well before steel does. A bolt that was already tight and keeps going is a bolt that is about to be ruined.",
            },
            {
              title: "Re-test",
              body: "Rock test and lock-to-lock turn after, not before, so you can tell whether the bolts were the whole cause.",
            },
          ],
          parts: [],
        },
        relatedSymptoms: ["fork-pack-dive", "steering-wobble"],
      },
      {
        id: "headset-worn",
        name: "Damaged or contaminated headset bearing",
        summary: "The races are dented, pitted, or full of grit, so the steering is notchy and grainy.",
        prior: 2,
        severity: "moderate",
        diyLevel: "intermediate",
        timeEst: "1-2.5 hr",
        costEstUsd: [15, 90],
        animation: "bearing-play",
        explanation:
          "There are two ways a headset bearing dies. Water gets past a seal and the races pit and the balls corrode, which feels grainy. Or the headset takes an impact with no preload, the balls hammer dents into the races at the resting position, which feels like a notch exactly at straight ahead. Both come back whatever you do to the adjustment, because the damage is in the steel. Loose preload plus a rough ride is a very good recipe for the second one, so a bike that gets ridden with a notchy steering and no play usually needs races, not a spanner.",
        fix: {
          steps: [
            {
              title: "Confirm the damage is in the bearing, not the adjustment",
              body: "Back the preload off completely and turn the bars slowly. A notch that is still there with no load on the bearing is a damaged bearing.",
            },
            {
              title: "Pull the fork and inspect",
              body: "Remove the front wheel and the spacers, note the order of the parts, and slide the fork out. Look at both races for pits, brown staining, or a ring of dents.",
              caution: "The brake line and any wiring run down the fork. Free them before pulling, rather than pulling hard enough to find out how tight they are.",
            },
            {
              title: "Clean, regrease, or replace",
              body: "Light corrosion with the races still smooth is a clean-and-grease job. Pitted races, or a ring of dents, means new bearings and possibly new races.",
            },
          ],
          parts: [
            {
              name: "Headset bearing set",
              why: "Both races wear, and a new top bearing in a damaged bottom race only lasts as long as the mismatch allows.",
              beforeBuying: "The size stamped on the old bearing, or measured from the frame's cup. Headsets are not interchangeable between bikes.",
              search: "headset bearing set e-bike",
              estCostUsd: [15, 60],
            },
          ],
        },
        escalate:
          "Pressing races in and out of an aluminium frame needs a press and a steady hand. A damaged frame bore is a machining conversation rather than a parts order.",
        relatedSymptoms: ["fork-pack-dive", "rear-shock-bottom"],
      },
      {
        id: "hub-bearing-loose",
        name: "Wheel hub bearing play",
        summary: "The knock is in the wheel rather than the steering, which feels identical until you test it.",
        prior: 1,
        severity: "moderate",
        diyLevel: "intermediate",
        timeEst: "45 min - 2 hr",
        costEstUsd: [10, 120],
        animation: "bearing-play",
        explanation:
          "Grab the wheel at the tire, opposite sides, and try to move it side to side with the bike up. Any click is hub bearing play - worn races, an under-adjusted cone, or on a hub motor the bearing that carries the torque as well as the load. It feels like steering wobble because the wheel is the thing at the end of the fork, and it is worse under braking because that is when the load through it is highest. On a motorised hub it deserves attention sooner: a bearing with play lets the rotor move against the stator, and the next stage is scoring the magnets or the casing.",
        fix: {
          steps: [
            {
              title: "Confirm it's the hub",
              body: "Hold the brake to clamp the disc or drum, then rock the wheel side to side. Movement with the brake held and none without is the hub. Both moving means the axle or the dropouts.",
            },
            {
              title: "Adjust a cone hub before replacing anything",
              body: "Back the locknut, adjust the cone until the wheel spins freely with no play, tighten the locknut while holding the cone, and re-check.",
              caution: "On a hub motor, the phase and hall leads run inside the axle. Pulling a motor wheel is not like pulling a bicycle wheel - the cable has a length and a route you have to respect.",
            },
            {
              title: "Replace the bearing if adjustment doesn't hold",
              body: "A cone that cannot be set without play, or a bearing that roughs up once loaded, is finished. Press the new one in squarely.",
            },
          ],
          parts: [
            {
              name: "Hub bearing for the wheel",
              why: "Worn bearings are the play, and adjusting around a worn race only moves the noise.",
              beforeBuying: "Bearing size stamped on the race, and whether the hub is sealed or uses loose balls and cones.",
              search: "hub bearing 6001 6002 sealed",
              estCostUsd: [8, 30],
            },
          ],
        },
        escalate:
          "A hub motor with bearing play that has been ridden hard usually has rotor-to-stator contact by now. If it grinds or hums as well as knocking, stop and have the wheel opened before the magnets or the winding take the damage.",
        relatedSymptoms: ["hub-noise", "fork-pack-dive"],
      },
    ],
  },
];
