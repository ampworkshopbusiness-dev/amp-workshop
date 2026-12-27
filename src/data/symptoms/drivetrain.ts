import type { Symptom } from "../types";

/**
 * Pedal-assist behavior and chaindrive wear.
 *
 * assist-lag is mostly an expectations problem plus one very specific, very
 * cheap fault (a missing magnet), so the value here is telling riders which of
 * the two they have before they buy a sensor or a torque-sensor assembly.
 * chain-skip is mostly a measurement problem: a $12 chain checker decides
 * between a $25 fix and a $150 one, and the wrong order of operations is how
 * people destroy a new chain.
 */
export const drivetrainSymptoms: Symptom[] = [
  {
    id: "assist-lag",
    slug: "ebike-pedal-assist-delayed-lagging",
    categoryId: "drivetrain",
    title: "Assist kicks in late, lurches, or drops out while I'm pedaling",
    blurb:
      "You pedal and nothing happens for a beat. Then the motor arrives in a shove. Or assist cuts out at the same point in every stroke. Or it only kicks in once you're already spinning fast.",
    common: true,
    say: ["pedal assist delay", "pedal assist not working", "pas not working", "assist lag", "pedal assist surges", "assist cuts in and out", "cadence sensor", "torque sensor", "motor surges when i pedal", "surges when pedaling", "pas sensor", "pedal assist failure", "pedal assist stopped", "assist cuts out", "assist comes and goes", "no pedal assist", "assist too strong", "assist is weak", "assist delay", "pedal sensor"],
    animation: "sensor-ring",
    guideTitle: "Why e-bike pedal assist feels delayed, lurchy, or drops out",
    guideIntro:
      "Most assist lag is how the sensor works, not a fault. A cadence sensor can't know you're pedaling until the magnets pass, which takes a few tenths of a second at walking pace. Once you know that, the real faults stand out. A missing or shifted magnet cuts assist out at one crank angle per revolution - a sign so specific it saves people buying sensors, controllers, even a torque-sensor assembly. In between are the free fixes: a sensor knocked out of line, or a start-speed and ramp setting doing what it was told.",
    flow: [
      "q-lag-signature",
      "q-crank-position",
      "q-sensor-inspect",
      "q-system-and-settings",
      "q-intermittent-check",
    ],
    questions: [
      {
        id: "q-lag-signature",
        prompt: "Describe what the assist does. Give as much detail as you can.",
        why: "The shape of the delay names the cause. The same short beat every time you start is design: the sensor needs pulses before it can tell you're pedaling. A lurch tied to one crank position is mechanical. A delay that shrinks when you're spinning, or only bites from a dead stop, is a start-speed setting. One that worsens through the ride, or shows an error, is electrical.",
        kind: "feel",
        animation: "sensor-ring",
        steps: [
          "Hold the bike so the rear wheel spins free, or put it in a stand. Turn the cranks slowly by hand with the assist on.",
          "Note how far the cranks turn before the motor answers, and whether it comes in smoothly or as a shove.",
          "Ride off from a dead stop. Then repeat while already rolling at walking pace. Compare the two.",
          "Try each assist level. If your bike has them, try the 'startup', 'sport', or 'eco' modes in the app too.",
          "Note whether the delay changes with gear, cadence, or how hard you press.",
        ],
        answers: [
          {
            id: "consistent-beat",
            label: "Always the same short delay, smoother if I'm already spinning",
            meaning:
              "That's the sensor doing its job. A cadence system counts pulses, and at low crank speed the pulses arrive slowly. The controller has to be sure you're pedaling forward before it feeds the motor.",
            evidence: [
              { cause: "cadence-design-lag", weight: 5 },
              { cause: "missing-magnet", weight: -3 },
              { cause: "torque-sensor-failure", weight: -2 },
            ],
          },
          {
            id: "same-crank-angle",
            label: "It cuts out or hesitates at the same crank angle, once per revolution",
            meaning:
              "Once per revolution means a physical feature on the ring or disc, not an electrical fault. This is the most useful clue on this page.",
            evidence: [
              { cause: "missing-magnet", weight: 5 },
              { cause: "sensor-alignment", weight: 3 },
              { cause: "cadence-design-lag", weight: -4 },
              { cause: "torque-sensor-failure", weight: -2 },
            ],
          },
          {
            id: "lurch-start-only",
            label: "Fine once moving, but a shove or a dead patch from a standstill",
            evidence: [
              { cause: "cadence-design-lag", weight: 3 },
              { cause: "sts-start", weight: 4 },
              { cause: "assist-settings", weight: 3 },
              { cause: "missing-magnet", weight: -2 },
            ],
          },
          {
            id: "hard-pedaling-only",
            label: "Only when I push hard, or only in a high gear",
            evidence: [
              { cause: "cadence-design-lag", weight: 3 },
              { cause: "sts-start", weight: 3 },
              { cause: "torque-calibration", weight: 3 },
              { cause: "assist-settings", weight: 2 },
            ],
          },
          {
            id: "not-pedaling",
            label: "It sometimes drives the wheel when I'm not pedaling at all",
            evidence: [
              { cause: "torque-sensor-failure", weight: 4 },
              { cause: "sensor-alignment", weight: 2 },
              { cause: "cadence-design-lag", weight: -5 },
            ],
            stop: true,
            stopMessage:
              "Stop, and take the battery off before you check anything else. Assist you didn't ask for - the motor driving the wheel while your feet are still - can hurt you badly: it comes without warning, at full torque. It comes from a torque sensor stuck at a nonzero reading, a shorted or crushed throttle signal line, a cadence sensor the controller thinks is turning, or a controller that has lost its input logic. Don't test it on a road or ride it to the shop in traffic. Disconnect the battery, then push it or take the wheel off and have the drive unit bench-tested. If the throttle is the cause, a chafed wire or wet connector is often the whole story.",
            recommendService: true,
          },
          {
            id: "erratic",
            label: "Erratic - random drop-outs, or assist in unpredictable bands",
            evidence: [
              { cause: "sensor-alignment", weight: 3 },
              { cause: "missing-magnet", weight: 2 },
              { cause: "torque-sensor-failure", weight: 4 },
              { cause: "cadence-design-lag", weight: -3 },
            ],
          },
          {
            id: "after-service",
            label: "It changed after the wheel, crank, or motor was off",
            evidence: [
              { cause: "sensor-alignment", weight: 5 },
              { cause: "missing-magnet", weight: 3 },
              { cause: "cadence-design-lag", weight: -3 },
            ],
          },
        ],
        branch: {
          "same-crank-angle": ["q-crank-position", "q-sensor-inspect"],
          "after-service": ["q-sensor-inspect"],
          "lurch-start-only": ["q-system-and-settings"],
          "hard-pedaling-only": ["q-system-and-settings"],
        },
      },
      {
        id: "q-crank-position",
        prompt:
          "Find out whether the drop-out follows a crank position. This test takes three minutes and settles it.",
        why: "This clue saves the most money: a fault that repeats once per crank revolution is a *missing or misplaced magnet*, almost never an electrical fault. A broken wire or a dying controller has no reason to follow your crank angle. A ring with twelve magnets has every reason to. And a magnet that has fallen out costs nothing to replace - or nothing at all, if the sensor can be moved to read the ones that are left.",
        kind: "look",
        animation: "sensor-ring",
        steps: [
          "Put a piece of tape or a marker dot on one crank arm so you can see where it is.",
          "Lift the rear wheel so it spins free. Switch the bike on with assist on, and turn the cranks slowly by hand. Watch where the tape is each time assist cuts out or arrives.",
          "Do five revolutions. If the drop happens at the same crank angle every time, it's positional. If it wanders, it isn't.",
          "Mark the matching point on the magnet ring, or on the spoke that carries the magnet. That shows which magnet the sensor lost.",
          "Turn the cranks slowly and look at the ring through the sensor. Count the magnets. Look for an empty hole, a cracked segment, or a magnet sitting proud or turned the other way.",
        ],
        tools: ["Tape or marker", "Torch", "A stand, or a friend to hold the bike"],
        safety:
          "Keep hands, gloves and sleeves away from the chainring and the chain while the assist is on. Turn the cranks from outside the ring, not across the teeth. Don't do this on the kickstand - the bike can topple when the motor kicks in.",
        answers: [
          {
            id: "same-spot-every-rev",
            label: "Same crank angle every single revolution",
            evidence: [
              { cause: "missing-magnet", weight: 5 },
              { cause: "sensor-alignment", weight: 2 },
              { cause: "torque-sensor-failure", weight: -2 },
              { cause: "assist-settings", weight: -2 },
            ],
          },
          {
            id: "empty-hole",
            label: "I can see a missing magnet, a cracked ring, or one that's turned around",
            evidence: [{ cause: "missing-magnet", weight: 5 }],
          },
          {
            id: "wanders",
            label: "It wanders - different point each time, or random",
            evidence: [
              { cause: "missing-magnet", weight: -4 },
              { cause: "sensor-alignment", weight: 2 },
              { cause: "torque-sensor-failure", weight: 4 },
              { cause: "cadence-design-lag", weight: 1 },
            ],
          },
          {
            id: "no-dropout",
            label: "No cut-out at all by hand - it's smooth when I turn the cranks",
            meaning:
              "Then there is nothing positional to find. What's left is design lag, a threshold setting, or a sensor signal that depends on load.",
            evidence: [
              { cause: "missing-magnet", weight: -4 },
              { cause: "cadence-design-lag", weight: 3 },
              { cause: "sts-start", weight: 2 },
              { cause: "torque-calibration", weight: 2 },
            ],
          },
          {
            id: "ring-rubs",
            label: "The ring rubs the sensor, or the sensor is visibly off to one side",
            evidence: [
              { cause: "sensor-alignment", weight: 5 },
              { cause: "missing-magnet", weight: 1 },
            ],
          },
        ],
      },
      {
        id: "q-sensor-inspect",
        prompt: "Find the cadence/PAS sensor and its magnet ring. Look at both.",
        why: "Magnetic sensors read a field, not a contact, so they only work inside a narrow gap. Too far and the pulses arrive weak or not at all. Too close and the ring touches the sensor. A knock, a wheel change that moved a spoke magnet, or a sensor re-clamped after cleaning all shift that gap, and none of it shows as an error code. This is also where you spot a cracked ring or a sensor spinning on its bolt.",
        kind: "look",
        animation: "sensor-ring",
        steps: [
          "Find the sensor: usually on the chainstay or seatstay near the crank, on a small bracket with a two- or three-wire lead. It reads a plastic ring of magnets on the crank spider, or one magnet on a wheel spoke.",
          "Check the gap between the sensor face and the ring. It should be a couple of millimeters, about two credit cards stacked. It should be the same all the way around.",
          "Try to turn and pull the sensor by hand. It should not move at all. A sensor on one bolt can twist, and then it reads half the ring.",
          "Inspect the ring. Count the magnets. Look for a hole, a crack, a magnet pushed through to the wrong side, and play between the ring and the crank.",
          "Follow the lead back to its connector. Look for a pinched section under a cable tie, corrosion at the join, or a connector that was unplugged while the bike was on.",
        ],
        tools: ["Torch", "Two old cards or a drill bit as a gap gauge", "Small hex key"],
        answers: [
          {
            id: "gap-far",
            label: "The gap is wide, or the sensor sits off to one side of the ring",
            evidence: [
              { cause: "sensor-alignment", weight: 5 },
              { cause: "missing-magnet", weight: 1 },
              { cause: "cadence-design-lag", weight: -1 },
            ],
          },
          {
            id: "sensor-moves",
            label: "The sensor twists or slides when I push it",
            evidence: [
              { cause: "sensor-alignment", weight: 5 },
              { cause: "missing-magnet", weight: -1 },
            ],
          },
          {
            id: "ring-damage",
            label: "A magnet is missing, cracked, reversed, or the ring has play on the crank",
            evidence: [
              { cause: "missing-magnet", weight: 5 },
              { cause: "sensor-alignment", weight: 2 },
            ],
          },
          {
            id: "wiring-bad",
            label: "The sensor lead is pinched, cut, or the connector is green",
            evidence: [
              { cause: "sensor-alignment", weight: 3 },
              { cause: "torque-sensor-failure", weight: 2 },
              { cause: "missing-magnet", weight: -1 },
            ],
          },
          {
            id: "looks-right",
            label: "Ring, gap, mounting, and wiring all look correct",
            evidence: [
              { cause: "sensor-alignment", weight: -4 },
              { cause: "missing-magnet", weight: -3 },
              { cause: "assist-settings", weight: 3 },
              { cause: "torque-calibration", weight: 2 },
              { cause: "cadence-design-lag", weight: 2 },
            ],
          },
          {
            id: "no-sensor-found",
            label: "I can't find a cadence sensor - I think mine has a torque sensor",
            meaning:
              "Mid-drives from the big makers, and many torque-sensing hub bikes, have the sensor inside the bottom bracket or motor. There is no ring to look at. So the diagnosis moves to calibration and settings.",
            evidence: [
              { cause: "torque-calibration", weight: 4 },
              { cause: "cadence-design-lag", weight: -2 },
              { cause: "torque-sensor-failure", weight: 2 },
            ],
          },
        ],
      },
      {
        id: "q-system-and-settings",
        prompt: "What kind of sensing does your bike have, and has anyone changed its settings?",
        why: "Makers put the ramp behavior in software because it's a setting, not a fault. Start speed, acceleration ramp, and whether the motor may push while the cranks are still decide how connected the bike feels. Many 'my assist is laggy' reports end here, and it's a free fix if you can find the menu. The other half is sensor type - a cadence system can never feel as instant as a torque-sensing one, and no part you bolt on changes that.",
        kind: "spec",
        animation: "signal-trace",
        steps: [
          "Check whether your bike has an app or a display menu for assist tuning. Startup behavior, acceleration response, ramp speed, and assist percentage per level are all common settings.",
          "Look for a 'static start', 'zero start', 'walk mode', or 'assist from standstill' option. On a hub-motor bike with a cadence ring, that feature usually needs a multi-magnet ring so the controller knows the crank angle.",
          "Note the sensor type from the manual, or from the parts you found in the last step. A ring on the crank spider plus a sensor on the frame is cadence. A sensor at the bottom bracket spindle or inside the motor, with no ring, is torque-sensing. Some bikes have both.",
          "If the bike has been serviced, had a controller swapped, or been updated, ask what version it came from and whether anything was reset to default.",
          "Wheel size and cadence settings in the config software matter too. A wrong wheel size or pulse count changes how the controller reads the same pulses.",
        ],
        tools: ["The bike's app, or a laptop with the maker's config software and the interface cable"],
        answers: [
          {
            id: "settings-found",
            label: "There are startup/ramp settings and they're at default or unknown",
            evidence: [
              { cause: "assist-settings", weight: 5 },
              { cause: "cadence-design-lag", weight: 1 },
            ],
          },
          {
            id: "cadence-only",
            label: "Cadence sensor only - a ring on the crank and a sensor on the frame",
            meaning:
              "Then some delay is built in. You trade a few hundred milliseconds for a system that is simple, cheap to repair, and works no matter how hard you push the pedals.",
            evidence: [
              { cause: "cadence-design-lag", weight: 4 },
              { cause: "missing-magnet", weight: 2 },
              { cause: "torque-calibration", weight: -3 },
            ],
          },
          {
            id: "torque-sensing",
            label: "Torque-sensing - mid-drive or a system with no ring I can see",
            evidence: [
              { cause: "torque-calibration", weight: 4 },
              { cause: "torque-sensor-failure", weight: 3 },
              { cause: "cadence-design-lag", weight: -3 },
            ],
          },
          {
            id: "static-start",
            label: "Mine has a static/zero-start option, and it's off (or I don't know)",
            evidence: [
              { cause: "sts-start", weight: 5 },
              { cause: "assist-settings", weight: 3 },
            ],
          },
          {
            id: "no-access",
            label: "No app, no settings, nothing I can change",
            evidence: [
              { cause: "assist-settings", weight: -3 },
              { cause: "cadence-design-lag", weight: 2 },
              { cause: "sensor-alignment", weight: 2 },
            ],
          },
          {
            id: "changed-recently",
            label: "Settings, firmware, or a controller were changed just before this started",
            evidence: [
              { cause: "assist-settings", weight: 5 },
              { cause: "torque-calibration", weight: 3 },
              { cause: "cadence-design-lag", weight: -2 },
            ],
          },
        ],
      },
      {
        id: "q-intermittent-check",
        prompt: "Last one: does the fault change when you touch, wiggle, or load the bike?",
        why: "Faults that come and go and answer to touch are connection or mechanical faults. Faults that answer only to how hard you push are sensor faults. That separates a cheap alignment job from an expensive bottom-bracket assembly - $0 against $400. Torque sensors are strain gauges: they measure a tiny elastic twist, so anything that binds the axle, or lets a signal wire break now and then, spoils the reading in a way that looks exactly like an assist fault.",
        kind: "measure",
        animation: "signal-trace",
        steps: [
          "With the assist on and the wheel free, wiggle the sensor lead, unplug and refit its connector, and press on the crank arm.",
          "Grab the crank arm and try to move it side to side. A mid-drive with visible spindle play has worn bushings, and a torque sensor on a binding axle reads wrongly.",
          "Spin the cranks by hand and listen at the bottom bracket for grit, notchiness, or a click once per revolution.",
          "Check the chainline and the chain for stiffness. A drivetrain that binds mechanically feels the same as an assist that hesitates.",
          "Note whether the fault follows an error code, a temperature, or battery level. A hesitation only near empty is a supply problem, not a sensor.",
        ],
        tools: ["Nothing for the first two", "Multimeter if you want to check the connector"],
        answers: [
          {
            id: "wiggling-changes",
            label: "Wiggling the lead or pressing the connector changes it",
            evidence: [
              { cause: "sensor-alignment", weight: 3 },
              { cause: "torque-sensor-failure", weight: 5 },
              { cause: "cadence-design-lag", weight: -4 },
            ],
            recommendService: true,
          },
          {
            id: "crank-play",
            label: "The crank has side-to-side play or feels gritty when turned",
            evidence: [
              { cause: "torque-sensor-failure", weight: 5 },
              { cause: "sensor-alignment", weight: 1 },
            ],
            recommendService: true,
          },
          {
            id: "only-near-empty",
            label: "Only when the battery is low or in cold weather",
            evidence: [
              { cause: "cadence-design-lag", weight: 1 },
              { cause: "assist-settings", weight: 1 },
              { cause: "torque-sensor-failure", weight: -3 },
            ],
            meaning:
              "That's a power supply problem showing up as hesitation. The controller cuts current before the pack shuts off, and it feels like the assist dropping away.",
          },
          {
            id: "chain-binds",
            label: "The cranks feel like they catch mechanically once per turn",
            evidence: [
              { cause: "torque-sensor-failure", weight: -3 },
              { cause: "cadence-design-lag", weight: -3 },
            ],
            meaning:
              "Then you are not chasing electronics at all. A stiff link or a bent chainring makes a catch that feels exactly like a misfiring assist. Go to the chain skipping path.",
          },
          {
            id: "nothing-physical",
            label: "Nothing changes with any physical input",
            evidence: [
              { cause: "cadence-design-lag", weight: 3 },
              { cause: "assist-settings", weight: 2 },
              { cause: "torque-calibration", weight: 2 },
            ],
          },
        ],
      },
    ],
    causes: [
      {
        id: "cadence-design-lag",
        name: "Cadence sensor response time - a design characteristic, not a fault",
        summary:
          "The sensor can't know you're pedaling until the magnets pass it, so expect a 200–600 ms delay from a standstill.",
        prior: 3,
        severity: "cosmetic",
        diyLevel: "zero-tools",
        timeEst: "Understanding, not repair",
        costEstUsd: [0, 30],
        animation: "sensor-ring",
        explanation:
          "A cadence sensor puts out pulses. It can't tell how hard you're pushing, and at low crank speed they arrive slowly: a one-magnet ring at 40 revolutions per minute gives one pulse every 1.5 seconds. So the controller waits, checks which way you're turning, and estimates your cadence before feeding the motor. That costs two to six tenths of a second - longer from a dead stop, shorter once you're spinning. The wait is deliberate: without it the bike would launch the moment you leaned on a pedal at a light. More magnets and Hall sensors shorten it; torque sensors skip it by reading force directly. A consistent, smooth, repeatable beat means nothing is broken. Pedal half a turn early at lights and launch in an easier gear.",
        fix: {
          steps: [
            {
              title: "Confirm it's uniform",
              body: "Turn the cranks slowly with the wheel lifted and time the delay ten times at about the same cadence. A steady, repeatable delay is design. Anything that varies by more than a beat or two has a mechanical cause - check the magnet and the alignment.",
            },
            {
              title: "Ride the delay rather than fighting it",
              body: "Shift to an easier gear before you stop so the first stroke spins up fast, and start the launch half a crank turn early. Riders who muscle away from lights in a high gear read normal sensor timing as a fault for years.",
            },
          ],
          parts: [
            {
              name: "Higher-resolution magnet ring (12+ magnets) if your system supports one",
              why: "More magnets per revolution gives the controller more edges to count, so it works out your cadence sooner.",
              beforeBuying:
                "Your controller may be set for a certain pulse count. Adding magnets without changing that setting makes the assist behave worse, not better. Check for a magnet or pulse-count setting before you order. Mid-drives with a sealed sensor usually have no ring you can change.",
              search: "ebike pas cadence magnet ring 12 magnet replacement",
              estCostUsd: [8, 30],
            },
          ],
        },
        relatedSymptoms: ["chain-skip"],
      },
      {
        id: "missing-magnet",
        name: "Missing, shifted, or reversed magnet in the cadence ring",
        summary:
          "Assist that drops out at exactly one crank angle per revolution. Nearly always a magnet, not an electrical fault.",
        prior: 3,
        severity: "minor",
        diyLevel: "basic",
        timeEst: "20–45 min",
        costEstUsd: [5, 45],
        animation: "sensor-ring",
        explanation:
          "The ring is a plastic carrier with small magnets pressed into holes, and those press-fits don't last. A knock from a curb or a boot pops one out. A ring refitted wrongly after a crank service can end up with a magnet backwards or in the wrong hole. Because the sensor reads a field, a missing magnet leaves a stretch of the revolution where the controller sees nothing. On many systems it decides you've stopped pedaling and drops assist until the next magnet. That is why the sign is so precise: one cut-out per revolution, at the same angle every time. No wiring fault, dying sensor or controller can do that - none of them know where your cranks are. Spoke magnets fail the same way after a wheel change: the magnet goes back in a different place, so the sensor reads it at an unexpected point in the rotation.",
        fix: {
          steps: [
            {
              title: "Locate the dead sector",
              body: "Do the crank-angle test: tape on one arm, wheel lifted, turn slowly and note where assist drops. Then turn the cranks to that angle and look at the ring facing the sensor. Look for an empty hole, a cracked carrier, a magnet sitting proud or sunken, or one flipped the other way round.",
            },
            {
              title: "Replace or reposition the magnet",
              body: "Pressed-in magnets can be popped out and replaced with the right size, driven in squarely with a punch and a block of wood behind the ring. With no spare magnet, some rings let you move the sensor so it reads the remaining magnets evenly. That's a workaround, and it changes the pulse count the controller sees.",
              caution:
                "Don't glue a magnet in with superglue and hope. It cures proud, changes the gap, and the ring becomes almost impossible to remove later. Press in the correct magnet, or replace the ring.",
            },
            {
              title: "Re-test at two cadences",
              body: "Turn the cranks slowly, then ride and repeat the launch-from-a-stop test. A ring that behaves at walking pace but drops out at high cadence has a gap, or a crack that flexes under load. Re-check the sensor distance after the first fix.",
            },
          ],
          parts: [
            {
              name: "Replacement PAS magnet ring and sensor set",
              why: "If the carrier is cracked or several magnets have gone, the pair is cheap and it settles the gap question for good.",
              beforeBuying:
                "Match the magnet count and the sensor type. Your controller may be set for a certain number of pulses per revolution. Change the ring without changing that setting and the assist arrives at the wrong time, or not at all. Check reed versus Hall too.",
              search: "ebike cadence PAS sensor magnet ring replacement",
              estCostUsd: [12, 40],
            },
            {
              name: "Loose magnets of the correct size",
              why: "Pennies, and the whole repair if the carrier is sound.",
              beforeBuying:
                "Measure the hole's width and depth. Magnets sold as '6x3' vary, and one that stands proud will be hit by the sensor. Don't use a stronger magnet than the original on a reed-switch sensor.",
              search: "small cylindrical magnets ebike pas ring size",
              estCostUsd: [4, 10],
            },
          ],
        },
      },
      {
        id: "sensor-alignment",
        name: "Cadence sensor knocked out of position or the gap is wrong",
        summary:
          "A sensor that's too far from the ring, rotated on its bolt, or misaligned after a wheel, crank, or clean.",
        prior: 2,
        severity: "minor",
        diyLevel: "basic",
        timeEst: "15–40 min",
        costEstUsd: [0, 25],
        animation: "sensor-ring",
        explanation:
          "Magnetic sensors work inside a narrow window, typically a couple of millimeters. Too far away and the pulse is weak or missing, so the controller hesitates. It may even miss one part of the ring, which looks exactly like a missing magnet. The usual causes are physical: a bike laid down, a crank arm bumped on a curb, a sensor refitted slightly differently during a clean, or a wheel refitted with the magnet in a new place. You also find a gap that suited a ring since replaced, or a cracked bracket that lets the sensor tilt under load. Nothing is broken electronically, so there is no error code. A shop can spend an hour testing a good sensor, then move it 2 mm and charge you for nothing.",
        fix: {
          steps: [
            {
              title: "Set the gap",
              body: "Loosen the sensor bolt. Bring the face to within about 2 mm of the magnets - two stacked cards works as a gauge - and hold it there while you tighten. Then turn the cranks slowly and check the gap looks the same at every magnet. A ring out of line at only one point is bent, or the crank is.",
            },
            {
              title: "Lock the mounting",
              body: "If the sensor twists by hand, it will drift back. Clean the clamp faces. Fit a second bolt or a new bracket if the slot is worn, and put a dab of threadlocker on the bolt. If the bracket has cracked, replace it instead of gluing it.",
            },
            {
              title: "Prove the pulse train",
              body: "The real test watches the signal, not the wheel. Many config apps show a live cadence or 'sensor pulses' reading. If you can't get that, hold the bike so the wheel spins free and check that assist arrives on every revolution at a slow, steady cadence. If it still misses at one angle once the gap is right, replace the ring, not the sensor.",
            },
          ],
          parts: [
            {
              name: "Cadence sensor bracket or mounting kit",
              why: "A cracked or worn bracket is the reason alignment never stays put.",
              beforeBuying:
                "Photograph the mounting and measure the frame tube. Brackets are clamp-size specific, and a universal one usually needs a spacer.",
              search: "ebike pas sensor bracket mounting clamp",
              estCostUsd: [6, 20],
            },
            {
              name: "Replacement cadence sensor",
              why: "Only if the gap is right and the sensor still misses pulses - sensors do fail, but far less often than they get knocked.",
              beforeBuying:
                "Match the connector pin count and the reed or Hall type. Check the wire length before you order - a loom too short to reach the controller is a common mistake.",
              search: "ebike cadence pas sensor replacement connector",
              estCostUsd: [10, 25],
            },
          ],
        },
      },
      {
        id: "assist-settings",
        name: "Controller ramp and start-speed settings",
        summary:
          "The delay is set, not broken. Free to change if you can get into the software.",
        prior: 2,
        severity: "minor",
        diyLevel: "intermediate",
        timeEst: "20–60 min",
        costEstUsd: [0, 70],
        animation: "signal-trace",
        explanation:
          "Controllers expose the assist behavior as settings. Two decide how the bike feels from a stop: the start speed (how fast the cranks must turn before assist engages) and the acceleration ramp (how fast current builds once it does). A cautious start speed gives you exactly the 'pedal, wait, shove' sequence, and it's often the factory default where rules limit how much power may arrive before the rider is moving. Assist percentage per level matters too. Changing these is free, reversible, and often the whole answer. But a shorter ramp means more current arriving faster through the drivetrain and the controller, so a heavy bike on a small pack is better off with a moderate setting.",
        fix: {
          steps: [
            {
              title: "Find the settings before touching them",
              body: "Start with the maker's rider app. Startup behavior, acceleration, and assist per level are showing up there more and more. If not, the dealer software with the interface cable will have them. Write down every value you change, and change one at a time.",
              caution:
                "Do not raise current limits, the battery low-voltage cutoff, or phase-current settings to 'fix' a lag. Those protect the pack and the controller. Raising them is how riders cook a BMS or a bank of MOSFETs.",
            },
            {
              title: "Adjust the start speed, then the ramp",
              body: "Lower the start speed a little at a time and test the launch each time. If the bike still feels disconnected, shorten the acceleration ramp. Those two cover most of the lag. The leftover delay is the sensor itself, and no setting removes it.",
            },
            {
              title: "Re-check the related parameters",
              body: "Check that wheel size and cadence pulse count are right for your bike. Both change how the controller reads the same sensor signal. A wrong wheel size makes a well-set ramp still feel wrong at speed.",
            },
          ],
          parts: [
            {
              name: "Interface/config cable for your controller",
              why: "Without the lead you can't see or change the settings. It pays for itself against one part you didn't need.",
              beforeBuying:
                "These are controller-specific, not bike-specific. Match the exact controller model. Some bikes need a dealer account for the software, which is worth knowing before you buy the cable.",
              search: "ebike controller configuration cable interface service software",
              estCostUsd: [15, 60],
            },
            {
              name: "Laptop or phone able to run the maker's software",
              why: "The boring requirement. Check driver and operating system support before you order hardware.",
              beforeBuying: "Some service tools are Windows-only.",
              search: "ebike service tool software requirements controller",
              estCostUsd: [0, 10],
            },
          ],
        },
        premium: true,
      },
      {
        id: "torque-calibration",
        name: "Torque sensor behavior and calibration drift",
        summary:
          "On a torque-sensing bike, the link between your leg force and motor current is tuned. It drifts, or it was never set up for you.",
        prior: 2,
        severity: "minor",
        diyLevel: "intermediate",
        timeEst: "30–90 min",
        costEstUsd: [0, 60],
        animation: "signal-trace",
        explanation:
          "A torque sensor measures the tiny elastic twist in an axle, spindle, or chainring spider using strain gauges, and the controller turns that twist into current. That gives the natural feel people pay for, but it rests on two things riders rarely check: a calibration that matches a voltage to a force, and a curve that decides how much assist arrives per newton-meter. Makers often set it for an average rider, so a 50 kg rider and a 120 kg rider on the same bike get very different responses - one eager, one dead. Calibration drifts with age, with a re-torqued or replaced bottom bracket, and after a firmware update. A calibration problem, not a fault, shows up as *proportionality*: assist still arrives when you push, but the amount is wrong, or the ramp has a dead band at the start.",
        fix: {
          steps: [
            {
              title: "Check for a calibration routine",
              body: "Many systems have a recalibration or 'sensor reset' in the app or display menu. It usually needs the cranks still and no pressure on the pedals, and sometimes a set sequence. Follow the instructions exactly, then retest on a route you know.",
            },
            {
              title: "Adjust the response, not just the level",
              body: "If the bike has response or 'dynamics' settings for each assist level, raise the low end, not the peak. A dead band at the start of the stroke is what riders call lag. The top end rarely is.",
            },
            {
              title: "Rule out the mechanical influences",
              body: "Worn bottom-bracket bushings, a binding axle, a dry or stiff drivetrain, and tire pressure all change how your force reaches the sensor. A mid-drive with play in the spindle reads a late, distorted signal whatever the software says. Check for crank play first.",
            },
          ],
          parts: [
            {
              name: "Service/manual for your specific drive system",
              why: "Calibration steps are in the service material, almost never in the rider manual.",
              beforeBuying:
                "Check it covers your model year. Sensor mapping and steps change between generations, and the wrong sequence can leave the system badly calibrated.",
              search: "drive system service manual torque sensor calibration procedure model year",
              estCostUsd: [0, 40],
            },
          ],
        },
        escalate:
          "If recalibration and response settings don't help, or assist comes in bands no matter how hard you pedal, the sensor itself is the suspect. That's the next cause, and it takes the right meter to prove.",
      },
      {
        id: "sts-start",
        name: "Static-start behavior and how the controller decides you've begun",
        summary:
          "From a dead stop, the controller either waits for movement or pushes with the cranks still. Either one feels like a fault if you weren't expecting it.",
        prior: 1,
        severity: "minor",
        diyLevel: "basic",
        timeEst: "15–45 min",
        costEstUsd: [0, 40],
        animation: "sensor-ring",
        explanation:
          "'Static start', also sold as zero-start, standing start, or walk assist, decides what happens while the cranks are not moving. Without it, a cadence system must see rotation before it feeds the motor, so you pedal a quarter turn, feel nothing, then get a shove. With it, the controller delivers at a known crank angle, so it needs a torque sensor or a ring with enough magnets to show position. Turn it on where the ring can't do that and you get the opposite complaint: uneven assist, or a lurch as the controller guesses. Gearing is what you feel: from a stop in a hard gear on a heavy bike the cranks barely turn, and a slow sensor plus a long ramp reads as the motor 'not responding'. Walk mode - throttle only, at walking pace - sits in the same menu and muddies the picture.",
        fix: {
          steps: [
            {
              title: "Establish what your bike is capable of",
              body: "Count the magnets on the ring, and check whether the system has a torque sensor. A ring with one or two magnets can't give reliable crank-angle information, so static start on that hardware is a coin toss.",
            },
            {
              title: "Change one setting and test",
              body: "Turn static or zero start on or off in the app or config software. Then repeat the same launch from a stop, on the same stretch, in the same gear. Test at the lowest and highest assist levels too, since many systems apply the setting per level.",
            },
            {
              title: "Match the ring if you need real static start",
              body: "If you want the feature and your hardware can't do it, the answer is a ring with more magnets plus the matching pulse-count setting. Not a different controller.",
              caution:
                "A ring with more magnets changes the pulse count the controller expects. If you fit one, set the count. Otherwise the assist timing will be worse than the problem you started with.",
            },
          ],
          parts: [
            {
              name: "Multi-magnet cadence ring",
              why: "Gives the controller enough position information to start assist reliably from still cranks.",
              beforeBuying:
                "Clearance is the trap. A taller magnet can hit the frame or the sensor bracket, and the controller must have a pulse-count setting.",
              search: "ebike pas ring 12 magnet high resolution cadence",
              estCostUsd: [10, 35],
            },
          ],
        },
      },
      {
        id: "torque-sensor-failure",
        name: "Failing torque sensor or damaged signal wiring",
        summary:
          "Random drop-outs, no pattern, and it changes when you wiggle a wire. Expensive - and a job for someone with the right meter.",
        prior: 1,
        severity: "serious",
        diyLevel: "pro-only",
        timeEst: "1–2 hr diagnosis · repair or replacement days to weeks",
        costEstUsd: [60, 550],
        animation: "signal-trace",
        explanation:
          "A torque sensor is a strain-gauge bridge bonded to a metal part. What makes it useful - measuring a few thousandths of a millimeter of twist - also makes it fragile. It fails in specific ways. The solder joints or gauge bonding crack from fatigue, the cable chafes where it flexes near the bottom bracket, water gets into the connector and corrodes the bridge, or the axle bushings wear so the spindle binds. The signal then sits at an impossible value or drifts, and the controller gives the wrong assist, cuts out as a safety measure, or throws a code. What separates it from an alignment or magnet problem is that it is *not* repeatable at a crank angle and often *does* answer to touch. A drop-out when you wiggle a cable is a broken wire. Grit or play in the spindle will ruin a new sensor if you fit one without fixing it first.",
        fix: {
          steps: [
            {
              title: "Confirm it's the sensor and not the loom",
              body: "Identify the exact model. Then measure the sensor's output at rest and under a known load with the system powered, and compare it with the maker's voltage range. A rest reading that wanders, or that jumps when you flex the cable near the bracket, is the fault - and it may be a wire you can repair rather than a sensor. Check the connector for corrosion first.",
              caution:
                "This is one of the few brake-adjacent diagnostics where a wrong reading costs a $300 part. If you don't have the service spec for your drive system, don't guess at voltages.",
            },
            {
              title: "Fix the mechanical cause first",
              body: "Fix spindle play and binding first. Worn bushings, a dirty bottom bracket, or a crank that has been hit all distort the signal and will ruin a new sensor. Check crank side-play and how it turns before you order electronics.",
            },
            {
              title: "Repair the cable or replace the assembly",
              body: "If the damage is a chafed cable near the sensor, a proper splice with sealed connectors and strain relief is a real repair. If the gauge itself is at fault, most makers sell the sensor as a sealed unit. It gets replaced, not rebuilt - and on some frames it is built into the motor or the frame casting.",
            },
          ],
          parts: [
            {
              name: "Torque sensor assembly for the exact drive model",
              why: "There is no universal torque sensor. The part, its mounting, and its output are specific to one drive unit and generation.",
              beforeBuying:
                "Order by the drive unit's model and serial range, not the bike brand or year. Sensor revisions change the connector and the output range, and an identical-looking unit from the wrong revision reads wrongly. Check you can get the calibration procedure before you fit it.",
              search: "ebike torque sensor assembly exact drive model number",
              estCostUsd: [90, 450],
            },
            {
              name: "Sealed connector set and multi-core cable for a chafed loom",
              why: "Where the real fault is a broken conductor, this is a $15 repair instead of a $400 part.",
              beforeBuying:
                "Match the connector type and pin count to the original, and use cable with the same shielding. A torque-sensor line carries a weak analogue signal and it picks up noise.",
              search: "waterproof sealed connector set shielded cable ebike sensor",
              estCostUsd: [10, 35],
            },
          ],
        },
        escalate:
          "This one belongs with someone who services drive units. It needs the maker's spec, a steady hand with a multimeter on an analogue bridge, and usually a recalibration afterwards. A torque sensor diagnosed wrongly is the most expensive repair on an e-bike you could have avoided.",
      },
    ],
  },

  {
    id: "chain-skip",
    slug: "ebike-chain-skipping-under-load",
    categoryId: "drivetrain",
    title: "Chain jumps, slips, or grinds when I pedal hard",
    blurb:
      "Under power the drivetrain suddenly lets go. The pedals jump forward, the chain rattles or clanks, and it feels like a missed gear. It is worst in the cogs you use most, and usually only when you're really pushing.",
    say: ["chain skips", "chain slips", "chain skipping", "worn chain", "chain jumps", "chain grinding", "worn cassette", "skipping gears", "chain slipping", "sprocket worn", "worn sprocket", "sprocket problem", "rear sprocket", "freewheel slips", "freewheel broken", "freehub", "pedals spin freely", "cassette skips", "sprocket wobbles", "sprocket and hub", "hub and sprocket", "rear cog", "remove freehub", "remove freewheel", "chainring"],
    animation: "chain-drive",
    guideTitle: "E-bike chain skipping under load: measure the chain before you buy anything",
    guideIntro:
      "Skipping under load is a pitch problem. A worn chain is slightly longer than it was, and a worn cassette has teeth shaped to match that longer pitch. So the two grip each other perfectly until you put one new part between them - then the chain climbs the teeth and jumps off. A chain checker settles which you have for about twelve dollars, and getting it wrong costs real money. Too early and you've replaced a cassette you could have kept. Too late and your new chain has already worn into the shape of the old cogs. E-bikes get there sooner: the motor's steady torque stretches a chain faster and hides the symptoms until the drivetrain is far gone.",
    flow: [
      "q-where-skip",
      "q-chain-measure",
      "q-cassette-look",
      "q-once-per-revolution",
      "q-drivetrain-type",
    ],
    questions: [
      {
        id: "q-where-skip",
        prompt: "Which gears does it happen in, and only under load?",
        why: "Where it happens tells you what is worn. Skipping only in the two or three cogs you use most is cassette wear in those cogs. Skipping in every gear while you accelerate hard is chain wear, or a mismatch across the drivetrain. Skipping only on the biggest ring with the biggest cog points to the derailleur's limit and B-tension, not wear. A jump that happens whether or not you're pedaling, and comes from the hub, is not a chain problem at all.",
        kind: "feel",
        animation: "chain-drive",
        steps: [
          "Find a safe flat stretch and stand on the pedals in a high gear. Note whether it frees off.",
          "Repeat in each of the cogs you normally ride in, one at a time.",
          "Try the biggest ring with the biggest and the smallest cog, to load the derailleur to its extremes.",
          "Coast, then accelerate with the assist on the lowest level, then the highest. Note which combinations bring it back.",
          "Listen for where the sound comes from: the cassette, the chainring, or the middle of the rear hub.",
        ],
        answers: [
          {
            id: "worn-cogs",
            label: "Only in the two or three cogs I use most, when I stand on the pedals",
            evidence: [
              { cause: "worn-cassette", weight: 5 },
              { cause: "worn-chain", weight: 2 },
              { cause: "derailleur-setup", weight: -2 },
            ],
          },
          {
            id: "every-gear",
            label: "Every gear, under hard acceleration",
            evidence: [
              { cause: "worn-chain", weight: 4 },
              { cause: "worn-cassette", weight: 3 },
              { cause: "stiff-link", weight: 2 },
              { cause: "wrong-chain-spec", weight: 2 },
            ],
          },
          {
            id: "extremes-only",
            label: "Only in the extremes of the range - biggest-biggest or cross-chained",
            evidence: [
              { cause: "derailleur-setup", weight: 4 },
              { cause: "wrong-chain-spec", weight: 2 },
              { cause: "worn-cassette", weight: -2 },
            ],
          },
          {
            id: "throttle-only",
            label: "Only when the motor is driving the wheel, not when I pedal",
            meaning:
              "Then the load goes through the motor's internal drive or the hub. The chain may not be involved at all.",
            evidence: [
              { cause: "hub-freewheel", weight: 4 },
              { cause: "worn-chain", weight: 1 },
              { cause: "worn-cassette", weight: -2 },
            ],
          },
          {
            id: "not-under-load",
            label: "It jumps or clicks even when I'm coasting",
            evidence: [
              { cause: "stiff-link", weight: 5 },
              { cause: "derailleur-setup", weight: 2 },
              { cause: "worn-cassette", weight: -2 },
            ],
          },
          {
            id: "new-chain",
            label: "It started right after a new chain went on",
            evidence: [
              { cause: "worn-cassette", weight: 5 },
              { cause: "wrong-chain-spec", weight: 3 },
              { cause: "stiff-link", weight: 2 },
            ],
          },
        ],
      },
      {
        id: "q-chain-measure",
        prompt: "Measure the chain with a checker. This is the test that decides the repair.",
        why: "A chain wears at the pin and bushing joints, so each link gets a little longer and the whole chain's pitch grows. A checker spans a fixed number of rollers and shows that growth as a percentage. At 0.5% a derailleur chain has stretched enough to start shaping your cassette's teeth - replace it then and you pay for a chain and keep your cassette. At 0.75% the cogs have already worn to match it, and a new chain won't sit on worn teeth. That's the skipping people then blame on the new part. On an e-bike the numbers come sooner: the motor pushes hard in the gears where a pedal bike would spin easily. Measure in three places or more - wear is never even, and the worst span is the honest number.",
        kind: "measure",
        animation: "chain-drive",
        steps: [
          "Clean the chain first - packed grime holds the tool out and reads low.",
          "Hook the checker onto the rollers, in line with the chain, on a free span well away from the derailleurs. Press with the weight of your hand. Don't force it.",
          "Use the 0.5% end first. If that tip drops fully between the rollers, you're at or past 0.5% wear.",
          "If the 0.5% end didn't drop in, try the 0.75% end. If *that* drops in, the chain is well past its life and the cassette has worn with it.",
          "Read the two ends as a decision, not a score. 0.5% on a derailleur drivetrain means change the chain now and you'll probably save the cogs. 0.75% means the cogs have already worn to the chain's new pitch. On a single-speed or an internal gear hub, the replacement point is 0.75%, because those sprockets are hardened, expensive, and built to run a little long.",
          "Repeat in three places - near the quick link, opposite it, and mid-span - and record the worst. Also note whether the tool drops in at the *front* of a roller and not the back. That means it is riding on worn teeth, so put it back on a clean span.",
        ],
        tools: ["Chain checker (the sort with 0.5% and 0.75% ends)", "Degreaser and a rag"],
        answers: [
          {
            id: "past-half",
            label: "The 0.5% end drops in",
            meaning:
              "The chain is finished. Replace it now, and check the cassette teeth before you assume the new chain will be fine on the old cogs.",
            evidence: [
              { cause: "worn-chain", weight: 5 },
              { cause: "worn-cassette", weight: 2 },
            ],
          },
          {
            id: "past-three-quarters",
            label: "The 0.75% end drops in",
            evidence: [
              { cause: "worn-chain", weight: 5 },
              { cause: "worn-cassette", weight: 5 },
              { cause: "derailleur-setup", weight: -2 },
            ],
          },
          {
            id: "in-spec",
            label: "Neither end drops in - the chain measures inside spec",
            evidence: [
              { cause: "worn-chain", weight: -5 },
              { cause: "worn-cassette", weight: -3 },
              { cause: "stiff-link", weight: 3 },
              { cause: "derailleur-setup", weight: 3 },
              { cause: "wrong-chain-spec", weight: 2 },
            ],
          },
          {
            id: "new-chain-checker",
            label: "The chain is new but the tool still drops in at 0.5%",
            meaning:
              "That's the cassette, not the chain. A new chain on worn teeth sits high, so the tool measures a longer gap than the real pitch. Replace the cassette.",
            evidence: [
              { cause: "worn-cassette", weight: 5 },
              { cause: "worn-chain", weight: -3 },
            ],
          },
          {
            id: "no-tool",
            label: "I don't own a chain checker",
            meaning:
              "Buy one before you buy any drivetrain part. It's the cheapest diagnostic on a bike and it decides a $25 job versus a $150 one.",
            evidence: [],
          },
        ],
      },
      {
        id: "q-cassette-look",
        prompt: "Look at the rear cogs' teeth in good light, and check the chainring too.",
        why: "Wear has a shape. A worn cog's teeth turn hooked - uneven, pointed on one edge, like a shark fin - because a stretched chain rides higher and cuts them away. You can feel that with a fingernail before you can photograph it. Look at the cogs you use most. If the middle ones are hooked and the outer ones are fine, the wear is real and the cassette goes with the chain.",
        kind: "look",
        animation: "chain-drive",
        steps: [
          "Wipe the cassette so you're looking at metal and not grease.",
          "Run a fingernail across a tooth on your most-used cogs. If it catches on a hook, that is wear.",
          "Compare with a new cog of the same pitch if you have one, or with photos of an unworn tooth.",
          "Check the chainring the same way, and look for a missing or damaged tooth.",
          "Look for the shadow the old chain left: a dark, polished band on the cogs where the worn rollers sat.",
        ],
        answers: [
          {
            id: "hooked",
            label: "Teeth look hooked, pointed, or shark-fin shaped",
            evidence: [
              { cause: "worn-cassette", weight: 5 },
              { cause: "worn-chain", weight: 3 },
              { cause: "derailleur-setup", weight: -2 },
            ],
          },
          {
            id: "missing-tooth",
            label: "A tooth is bent, chipped, or missing",
            evidence: [
              { cause: "worn-cassette", weight: 2 },
              { cause: "stiff-link", weight: 1 },
              { cause: "derailleur-setup", weight: 2 },
            ],
          },
          {
            id: "cluster-rocks",
            label: "The whole cluster rocks side to side when I grab the cogs, or the lockring is loose",
            evidence: [{ cause: "worn-cassette", weight: 4 }],
            stop: true,
            stopMessage:
              "Stop. Cogs that rock mean the lockring has backed out, and that is not just a noise. A cluster moving on its freehub can lift the chain off under load, drop it into the spokes, or jam the rear wheel while you brake. Ride nothing until the lockring is off, the threads and splines are checked for chewed metal, and it is refitted with the right tool and real torque. If the splines are cut into, the cogs will keep moving even with a tight lockring, and the wheel needs a mechanic. Don't just tighten it a quarter-turn by feel and go for a ride.",
            recommendService: true,
          },
          {
            id: "clean-teeth",
            label: "Teeth look sharp and symmetrical, nothing hooked",
            evidence: [
              { cause: "worn-cassette", weight: -4 },
              { cause: "stiff-link", weight: 3 },
              { cause: "wrong-chain-spec", weight: 2 },
              { cause: "derailleur-setup", weight: 2 },
            ],
          },
          {
            id: "rusty-chain",
            label: "The chain is rusty or gritty, whatever the tool said",
            evidence: [
              { cause: "stiff-link", weight: 4 },
              { cause: "worn-chain", weight: 3 },
              { cause: "worn-cassette", weight: 1 },
            ],
          },
          {
            id: "just-fitted",
            label: "I fitted a new chain recently and it skips on the old cogs",
            evidence: [
              { cause: "worn-cassette", weight: 5 },
              { cause: "worn-chain", weight: -4 },
              { cause: "stiff-link", weight: 2 },
            ],
          },
        ],
      },
      {
        id: "q-once-per-revolution",
        prompt: "Does the jump happen at a repeatable point in the crank turn, or continuously?",
        why: "A jump once per crank revolution is one thing passing a fixed point: a stiff or pinned link, a bent chainring, a damaged tooth, or the quick link. A jump that happens whenever load arrives, anywhere in the stroke, is wear across the whole chain and cassette. Checking which you have is free, and it stops the most common wasted purchase here: a new cassette for a chain with one link pinched shut when it was fitted.",
        kind: "listen",
        animation: "chain-drive",
        steps: [
          "Lift the wheel off the ground and pedal slowly by hand. Watch the chain as it leaves the bottom of the chainring and as it wraps the cassette.",
          "Count the jumps per crank revolution. One per revolution, always at the same crank angle, is a single link or a single tooth.",
          "Flex each link sideways with your thumb along the top run. A link that resists, or snaps back stiffly, is pinned or crushed.",
          "Check the quick link sits in the chain flat and is fully seated - a half-engaged link is stiff and will click once per turn.",
          "Spin the cranks and look at the chainring edge-on for a wobble. Look for a tooth that has been hit.",
        ],
        tools: ["Your hands", "Chain tool or quick-link pliers if a link needs freeing"],
        answers: [
          {
            id: "stiff-link",
            label: "One jump per crank turn, and I can feel a stiff link",
            evidence: [
              { cause: "stiff-link", weight: 5 },
              { cause: "worn-chain", weight: 1 },
              { cause: "worn-cassette", weight: -3 },
            ],
          },
          {
            id: "bent-ring",
            label: "The wobble follows the chainring - it's a bent ring or a damaged tooth",
            evidence: [
              { cause: "stiff-link", weight: 2 },
              { cause: "derailleur-setup", weight: 2 },
              { cause: "worn-cassette", weight: -2 },
            ],
          },
          {
            id: "load-only",
            label: "No pattern - it only frees off when I put real load on it, anywhere in the stroke",
            evidence: [
              { cause: "worn-chain", weight: 4 },
              { cause: "worn-cassette", weight: 4 },
              { cause: "stiff-link", weight: -4 },
            ],
          },
          {
            id: "hub-click",
            label: "The clunk or free-off comes from inside the rear hub, and the chain looks fine",
            evidence: [
              { cause: "hub-freewheel", weight: 5 },
              { cause: "worn-chain", weight: -3 },
              { cause: "worn-cassette", weight: -3 },
            ],
          },
          {
            id: "both",
            label: "Both - a pattern and it's worst under load",
            evidence: [
              { cause: "stiff-link", weight: 3 },
              { cause: "worn-chain", weight: 3 },
              { cause: "worn-cassette", weight: 2 },
            ],
          },
        ],
      },
      {
        id: "q-drivetrain-type",
        prompt: "What sort of drivetrain is on the bike?",
        why: "The faults don't carry over. A derailleur drivetrain skips from chain and cog wear. An internal gear hub slips when its oil is old, its clutches are worn, or a motor has overloaded its cogs - and that slip feels the same as a chain jump. A belt drive doesn't stretch and must never be oiled: one with chain oil on it slips and howls, and a belt or sprocket worn past its limit jumps teeth. Single-speed and hub-motor setups put all their torque into one engagement, so they wear faster, without the warning shifting used to give you.",
        kind: "spec",
        animation: "chain-drive",
        answers: [
          {
            id: "derailleur",
            label: "Derailleur with a cassette",
            evidence: [
              { cause: "worn-chain", weight: 3 },
              { cause: "worn-cassette", weight: 3 },
              { cause: "derailleur-setup", weight: 2 },
            ],
          },
          {
            id: "igh",
            label: "Internal gear hub - Rohloff, Pinion, Enviolo, Shimano Nexus/Alfine, or an e-bike hub",
            evidence: [
              { cause: "igh-belt", weight: 5 },
              { cause: "worn-chain", weight: 1 },
              { cause: "hub-freewheel", weight: 2 },
            ],
          },
          {
            id: "belt",
            label: "Carbon belt drive",
            evidence: [
              { cause: "igh-belt", weight: 5 },
              { cause: "worn-chain", weight: -5 },
              { cause: "worn-cassette", weight: -5 },
            ],
          },
          {
            id: "single",
            label: "Single speed / direct drive with a chain",
            evidence: [
              { cause: "worn-chain", weight: 4 },
              { cause: "wrong-chain-spec", weight: 3 },
              { cause: "stiff-link", weight: 2 },
              { cause: "derailleur-setup", weight: -4 },
            ],
          },
          {
            id: "hub-motor",
            label: "Rear hub motor, whatever the gears are",
            evidence: [
              { cause: "hub-freewheel", weight: 3 },
              { cause: "worn-cassette", weight: 2 },
            ],
          },
          {
            id: "mid-motor",
            label: "Mid-drive - the motor goes through the chain",
            meaning:
              "Then every watt the motor makes goes through that chain. That is why mid-drive chains and cassettes wear two or three times faster than on a pedal bike, and why a worn cassette skips even on flat ground.",
            evidence: [
              { cause: "worn-chain", weight: 4 },
              { cause: "worn-cassette", weight: 4 },
              { cause: "wrong-chain-spec", weight: 3 },
            ],
          },
        ],
      },
    ],
    causes: [
      {
        id: "worn-chain",
        name: "Worn (elongated) chain",
        summary:
          "Pins and bushes wear away, the pitch grows, and the chain starts riding up on the teeth instead of sitting between them.",
        prior: 3,
        severity: "moderate",
        diyLevel: "basic",
        timeEst: "30–60 min",
        costEstUsd: [15, 80],
        animation: "chain-drive",
        explanation:
          "A chain is a row of pin-and-bushing joints, and they wear as metal rubs on metal with grit grinding in between. As the bushes thin, the pins sit further apart and the links get longer. Nothing looks different - it doesn't rust or kink - so riders ignore it while the pitch grows by half a percent or more. But a chain only pushes properly when its rollers sit between well-shaped teeth. A stretched chain rides high, and under enough torque it slides over the top. That is the skip. E-bikes get there faster: the torque is far higher and sustained in exactly the gears a pedal bike would spin through, and the motor hides the early warning. On a pedal bike you feel the rough drivetrain and ghost shifts for months. On an e-bike the first clear sign is a full slip under power at 15 mph - by which time the cogs have taken the shape of the worn chain.",
        fix: {
          steps: [
            {
              title: "Measure before replacing",
              body: "Use a chain checker in three places or more and take the worst reading. Under 0.5%, the chain is not your problem. Look at the stiff links, the derailleur setup, and the chainring instead. Between 0.5% and 0.75%, changing only the chain is usually safe on a derailleur bike, but check the cogs for hooks first. Past 0.75%, expect to replace the cassette too.",
            },
            {
              title: "Fit the new chain to the correct length and the right direction",
              body: "Size the new chain on the largest cog plus the largest ring, with the derailleur in its normal position: wrap it around those two and leave two full links of overlap. Then check the cage is not overstretched in the small-small gear. Some chains have a direction - fit it backwards and shifting suffers. Seat the quick link fully by pulling the chain tight with the cranks forward, then flex it sideways to check.",
            },
            {
              title: "Break the chain in properly, then measure again in a month",
              body: "New chains wear fastest in the first few hundred miles, while the surfaces bed in. Clean and oil it properly: dry the chain after washing, oil the rollers, then wipe off the excess. An oily outside pulls in the grit that does the wearing. Re-check wear after a few weeks. If it has jumped to 0.5% in two weeks, the cassette was already worn and is dragging the new chain down with it.",
            },
          ],
          parts: [
            {
              name: "Chain with the correct speed count, ideally an e-bike-rated model",
              why: "Chain width must match the drivetrain's speed count. E-bike chains use harder bushes and plates to take the extra torque.",
              beforeBuying:
                "Count the cogs at the rear and buy that speed count. An 8-speed chain will not shift correctly on an 11-speed cassette, and a 'universal single-speed' 1/8 in chain will not fit a derailleur drivetrain at all. If you have a mid-drive, pick a model rated for e-bike torque. The price difference is small next to the difference in how long it lasts.",
              search: "ebike chain 8 9 10 11 speed reinforced torque rated",
              estCostUsd: [15, 55],
            },
            {
              name: "Chain checker",
              why: "The tool that prevents every expensive mistake on this page.",
              beforeBuying:
                "Get one with both 0.5% and 0.75% ends, not a single-sided gauge. The difference between those two numbers is the difference between buying a chain and buying a whole drivetrain.",
              search: "chain checker 0.5 0.75 bicycle wear tool",
              estCostUsd: [8, 20],
            },
            {
              name: "Quick links in the matching speed count",
              why: "You need at least one per chain change, and a reused link is a stiff link waiting to happen.",
              beforeBuying:
                "Quick links are single-use and speed-specific. A 10-speed link on an 11-speed chain sits at the wrong width and will bind on the cassette.",
              search: "missing link quick link chain speed count matching",
              estCostUsd: [4, 14],
            },
          ],
        },
        relatedSymptoms: ["assist-lag"],
      },
      {
        id: "worn-cassette",
        name: "Worn rear cogs - a new chain on an old cassette",
        summary:
          "The expensive lesson. Worn teeth grip an elongated chain perfectly and reject a new one.",
        prior: 3,
        severity: "moderate",
        diyLevel: "intermediate",
        timeEst: "45–90 min with a cassette tool and chain whip",
        costEstUsd: [35, 260],
        animation: "chain-drive",
        explanation:
          "Teeth wear to match the chain that runs on them. As the chain's pitch grows, the rollers sit higher on each tooth and cut it into a lopsided hook. Because both parts change together, an old chain and an old cassette fit each other perfectly - the wear is *shared*. Put a new chain on that cassette and its rollers sit low in the tooth valley, which the worn teeth no longer have. Under torque the chain climbs the hook and jumps. That is why a skip that starts the day after a chain change is not a faulty chain, and why a cassette replaced because 'the chain was only a bit worn' usually means the chain was well past 0.75% and nobody measured. Mid-drives suffer most: 1000 W through one small cog, over and over, wears down even a hardened steel cluster. A new cassette plus a new chain costs less than two chains worn out on a dying cassette.",
        fix: {
          steps: [
            {
              title: "Prove the pairing before ordering",
              body: "Put the old chain back on if you still have it. If the old chain runs without skipping and the new one skips, that settles it. Otherwise, look for hooked teeth on your most-used cogs and compare the chain's measurement with the shape of the teeth. Past 0.75%, assume the cassette goes with it.",
            },
            {
              title: "Remove the cluster correctly",
              body: "You need a cassette or freewheel remover that matches your splines, a chain whip to hold the cluster still, and a good grip on the lockring. The lockring is much tighter than people expect, and undoing it with a slipping spanner is how knuckles and splines get wrecked. Note the order and direction of every spacer as it comes apart.",
              caution:
                "On a freehub body, check whether the cogs have chewed into the splines. A freehub that has been cut into needs replacing too, or a new cassette will still rock under load.",
            },
            {
              title: "Fit, torque, and re-index",
              body: "Refit the cogs and spacers in the right places. Tighten the lockring firmly with the right tool - about 40 Nm (30 lbf·ft) for a Shimano-type lockring, but use your maker's number if you have it. Then check the smallest cog is not rubbing the frame, and re-check the limit screws and B-tension, since a new cluster sits slightly differently.",
            },
          ],
          parts: [
            {
              name: "Cassette matching your speed count and freehub standard",
              why: "The replacement part, and the one that must be matched exactly.",
              beforeBuying:
                "Match the number of cogs *and* the freehub body type. HG, micro-spline and XD-style bodies are not interchangeable, and a cassette that overhangs the smallest cog will hit your frame. Pick a chromoly or coated cluster if you run a mid-drive. The cheapest cassette is often the one you buy twice.",
              search: "bicycle cassette speed count freehub HG chromoly ebike",
              estCostUsd: [30, 180],
            },
            {
              name: "Cassette remover and chain whip",
              why: "There is no safe homemade version of these two on a modern cluster.",
              beforeBuying:
                "The remover is spline-specific. Check yours matches your freehub and cassette. The wrong one rounds off the notches and turns a $35 job into a wheel rebuild.",
              search: "cassette lockring remover chain whip tool set",
              estCostUsd: [18, 45],
            },
            {
              name: "New chain, fitted at the same time",
              why: "A new cassette with a worn chain ruins the cassette in weeks. It is the one combination that guarantees the same complaint again.",
              beforeBuying: "Chains are the cheap half of this repair. Never fit a used chain to new cogs.",
              search: "replacement chain matching speed count ebike reinforced",
              estCostUsd: [15, 55],
            },
          ],
        },
        escalate:
          "If the cogs have cut into the freehub splines, or you have a hub motor with a built-in drive unit at the rear, the wheel needs a mechanic. A hub motor's drive side is no place to improvise with a whip and a breaker bar.",
        premium: true,
      },
      {
        id: "stiff-link",
        name: "Stiff or pinned link",
        summary:
          "A link that won't flex clicks and jumps once per revolution - and it's fixed with a pair of hands, not a new drivetrain.",
        prior: 2,
        severity: "minor",
        diyLevel: "basic",
        timeEst: "10–25 min",
        costEstUsd: [0, 20],
        animation: "chain-drive",
        explanation:
          "Every link has to bend as it comes onto the chainring and leaves the cassette. If a chain tool pinched a link shut, or a quick link went in at an angle, or rust has welded the plates together, that link stays rigid and kinks instead of bending. Each time it passes a sprocket you get a clunk and a jump - one per revolution, always at the same point. That is why it is so often mistaken for something far worse, and it is the most common cause of a skip that starts right after a chain change. Rust is the other version: a chain left wet and dry gets stiff links along its whole length, and that chain is usually finished rather than fixable.",
        fix: {
          steps: [
            {
              title: "Find it by feel",
              body: "Hold the chain in both hands and flex each link side to side along the top run, working around the whole chain. A good link has a little sideways play. The stiff one doesn't move, or snaps back. Mark it with a dab of paint or a twist of wire.",
            },
            {
              title: "Free it",
              body: "Pull the link sideways with your thumbs until it bends, then flex it in several directions to work the plates back into place. If a chain tool's pin left the plates clamped, gently lever them apart with the tool's driver so the link can swing. A fraction of a millimeter is enough.",
              caution:
                "Don't twist the link with pliers so hard that you loosen the joint. If a link frees up but stays loose and rattly, replace it.",
            },
            {
              title: "Replace the link if freeing didn't hold",
              body: "If the quick link is the problem, fit a new one of the right speed count and seat it by pulling the chain tight with the cranks forward. If a chain has several stiff links from rust, you need a new chain. Check the cassette too, because a rusty chain wears cogs quickly.",
            },
          ],
          parts: [
            {
              name: "Quick links in the correct speed count",
              why: "The clean way to remove a bad link, and cheap enough to keep spares.",
              beforeBuying:
                "Speed-count specific and single-use. A link from the wrong count changes the roller spacing and will bind on the cassette.",
              search: "quick link chain speed count replacement pack",
              estCostUsd: [4, 14],
            },
            {
              name: "Chain tool",
              why: "Needed for sizing a chain and for freeing a link you've pinched shut.",
              beforeBuying:
                "Check it has a driver that suits your chain. Some 11 and 12-speed chains use a special pin and need the matching driver.",
              search: "bicycle chain tool master link pliers",
              estCostUsd: [12, 30],
            },
          ],
        },
        relatedSymptoms: ["assist-lag"],
      },
      {
        id: "wrong-chain-spec",
        name: "Wrong chain specification for the drivetrain",
        summary:
          "Width, speed count, and torque rating all matter. A chain that 'fits' can still be the wrong part.",
        prior: 2,
        severity: "moderate",
        diyLevel: "basic",
        timeEst: "20–40 min",
        costEstUsd: [15, 90],
        animation: "chain-drive",
        explanation:
          "A chain's 'speed count' is really its width. A single-speed chain has 1/8 in between the inner plates. A derailleur chain is narrower, and gets narrower with each extra cog, because it has to slide sideways across closely spaced cogs. Put a 1/8 in chain on a derailleur drivetrain and it binds on the cassette and jumps under load. Put an 11-speed chain on an 8-speed cluster and it rattles, sits badly, and wears the cogs unevenly. Beyond width, e-bike-rated chains use harder bushes and often thicker plates to take the torque a motor delivers all the time. A standard bike chain on a mid-drive will reach 0.5% wear in a fraction of the distance. The other trap is internal gear hub and single-speed setups, where a wide chain on a narrow sprocket only grips part of the tooth. That skip is one no adjustment will fix. Belt drives are their own world: pitch and width must match the sprockets exactly, and there is no substitute.",
        fix: {
          steps: [
            {
              title: "Count cogs, measure width, then buy",
              body: "Count the rear cogs, and check the spec on the old chain's plates or in the drivetrain's paperwork. Check that the new chain's inner width suits your sprockets. On a single-speed sprocket it should sit without wobbling side to side. On a derailleur's cogs it should slide freely.",
            },
            {
              title: "Match the duty",
              body: "If you have a mid-drive or a high-torque hub bike, buy the e-bike-rated version in the right speed count. The extra cost is small. The difference in how fast it reaches 0.5% wear is not.",
            },
            {
              title: "Re-check the skip after fitting the right chain",
              body: "If the right chain still skips in the same cogs, the sprockets were worn to suit the wrong part, or the cassette is at the end of its life. Fit the new chain, measure the wear on the old one, and decide about the cassette from that, not from guesswork.",
            },
          ],
          parts: [
            {
              name: "Correctly specified chain (speed count and e-bike rating)",
              why: "This is the entire repair.",
              beforeBuying:
                "Don't be talked into 'fits all speeds'. Check the count for your cassette. For a hub motor or internal gear hub, check the inner width against the sprocket you actually run.",
              search: "ebike rated chain speed count inner width 1/8 OR 3/32",
              estCostUsd: [15, 60],
            },
            {
              name: "Replacement sprocket or cog set",
              why: "If the wrong chain has worn a narrow set of teeth, the sprocket goes with the chain.",
              beforeBuying:
                "Check the tooth count and the mounting (bolt-circle, spline, or keyed) against the original, not against a product photo.",
              search: "single speed sprocket IGH cog replacement tooth count",
              estCostUsd: [12, 60],
            },
          ],
        },
      },
      {
        id: "derailleur-setup",
        name: "Derailleur B-tension, indexing, hanger alignment, or limits",
        summary:
          "If the chain and cogs measure fine, the problem is how the derailleur holds the chain.",
        prior: 2,
        severity: "minor",
        diyLevel: "intermediate",
        timeEst: "30–60 min",
        costEstUsd: [0, 45],
        animation: "chain-drive",
        explanation:
          "Three settings get blamed for skipping, and sometimes they cause it. B-tension sets the gap between the upper pulley and the cassette. Too close and the pulley fights the cogs on the biggest one, and the chain runs crooked as it bends. Too far and shifts become slow and sloppy. Indexing decides how squarely the chain sits under each cog. A stretched cable, a kinked housing, or a barrel adjuster backed right off leaves the chain half on the neighbouring cog, and under torque it walks off. That feels exactly like a skip. And a hanger bent in a fall puts the whole cage out of line, so the derailleur can't hold the chain square on any cog. A worn or bent chainring, a stiff cage pivot, or a clutch that isn't engaged on a 1x bike make the same clunk. None of these wear metal out. They just put the chain in the wrong place, which is why they are worth ruling out before you spend money on a cluster.",
        fix: {
          steps: [
            {
              title: "Set the pulley gap",
              body: "Shift to the largest cog and look at the gap between the upper pulley tooth and the cog. Most derailleur makers call for about 12–15 mm (1/2 in), and some 1x designs want clearly more. Check your model's figure. Too tight and the cage can touch the cassette. Too loose and every shift turns to mush. Adjust with the B-screw and check again.",
            },
            {
              title: "Reset the limits and the indexing",
              body: "Wind the barrel adjuster back to its middle. Set the high and low limit screws so the chain sits centered under the smallest and largest cogs, with no rub and no overshoot into the spokes. Then index one click at a time while pedaling lightly. If it only shifts correctly with the barrel almost fully out, the cable or housing needs replacing, not adjusting.",
              caution:
                "Never test the limit screws with the wheel in the bike and the chain running towards the spokes. Check the low limit by hand, with the cranks turned backwards and the chain off, or with the chain on the largest cog only.",
            },
            {
              title: "Check the hanger and the cage",
              body: "Look at the derailleur cage from behind. It should be parallel to the cogs in every gear. A cage that tilts in and out as it moves means a bent hanger. That needs a proper alignment tool or a new hanger. Straightening a thin hanger with pliers hardens the metal, and it bends again at the first knock.",
            },
          ],
          parts: [
            {
              name: "Derailleur hanger for your frame",
              why: "The part designed to take the damage. It is usually bent before it breaks.",
              beforeBuying:
                "Hangers are frame-specific, and they look interchangeable when they are not. Identify yours by frame model and year. A substitute will thread in and sit a millimeter crooked.",
              search: "derailleur hanger frame model replacement",
              estCostUsd: [12, 35],
            },
            {
              name: "Cable and housing set",
              why: "Indexing that needs the barrel maxed out is a friction problem, not a setting.",
              beforeBuying:
                "Use the correct end caps and a housing length that doesn't kink where it enters the derailleur.",
              search: "derailleur cable housing set indexed shifting",
              estCostUsd: [10, 28],
            },
            {
              name: "Chain wear and derailleur tool set (B-tension gauge, hanger alignment)",
              why: "Only worth owning if you will use them again. Otherwise the shop's jig does a better job on a bent hanger.",
              beforeBuying: "Hanger alignment gauges are one tool per brand of jig. Buy the correct one or pay for the job.",
              search: "derailleur hanger alignment tool gauge",
              estCostUsd: [20, 70],
            },
          ],
        },
        escalate:
          "A bent hanger, a derailleur cage with sideways play, or indexing that won't hold after a new cable: a shop has a hanger gauge and will settle it in twenty minutes.",
      },
      {
        id: "igh-belt",
        name: "Internal gear hub or belt drive wear and slip",
        summary:
          "On a hub or belt drive, 'skipping' is usually internal slip, low oil, a worn belt, or contamination - not chain stretch.",
        prior: 1,
        severity: "moderate",
        diyLevel: "intermediate",
        timeEst: "1–3 hr, or a shop visit for the hub",
        costEstUsd: [20, 400],
        animation: "chain-drive",
        explanation:
          "An internal gear hub sends torque through planetary gears and, on most designs, a set of pawls or clutches that lock up under load. When they are dry, when the oil has broken down, or when a motor's torque has rounded off the teeth, they don't stop working. They slip for a moment, with a distinctive run-up sound, and it feels exactly like a chain jumping. That is why a hub diagnosed as 'skipping' often just needs a service: hub oil wears out and has a change interval, and e-bike use shortens it. Belt drives are different again. A carbon belt doesn't stretch like a chain. So a belt that slips or jumps teeth has worn teeth on the belt or the sprocket, tension that is too low, sprockets that are out of line, or contamination. And belt contamination nearly always means chain lube, flung or applied by someone who thought it needed oil. It will howl and slip until the belt is replaced. Measure belt stretch with the maker's gauge - you can't judge it by eye. Sprocket wear on a belt system shows as a hooked shape on the plastic-coated teeth.",
        fix: {
          steps: [
            {
              title: "Confirm the source of the slip",
              body: "For a hub: does the run-up happen under load in one gear only, or in several? One gear usually means one clutch set or one cog. All gears, with dark or burnt-smelling oil, means the hub has overheated and needs a full service. For a belt: check the tension with the maker's gauge, look along the two sprockets for alignment, and inspect the belt's toothed face for wear, glazing, or grit stuck in it.",
            },
            {
              title: "Service within the design's limits",
              body: "Hub oil changes are simple on most designs. Drain it, refill with the maker's oil in the stated amount, and set the neutral position for shifting correctly. Clean belts with water and a soft brush, or plain isopropyl. Never use solvent degreaser - it attacks the cord casing. Re-tension to the maker's figure and check the belt runs straight after a short ride.",
              caution:
                "Do not oil a belt drive. Do not use a hub oil that isn't the maker's specified grade. Friction inside the hub is part of the design, and the wrong oil makes the clutches grab or slip.",
            },
            {
              title: "Know when it's internal",
              body: "If the hub still slips after a proper oil change and the drive cog shows wear, the insides are finished. That means a rebuild by someone with the hub's service manual, or a replacement unit. Belts with visibly worn teeth or a shiny glazed face get replaced, along with any sprockets that have lost their shape.",
            },
          ],
          parts: [
            {
              name: "Manufacturer-specified hub oil and crush washer/drain hardware",
              why: "How the hub grips depends entirely on the right oil in the right amount.",
              beforeBuying:
                "Match the hub model exactly. Rohloff, Pinion, Enviolo and the Shimano, Continental and Sachs families use different oils and different amounts, and ordinary gear oil changes how the gears engage.",
              search: "internal gear hub oil specific model fill quantity",
              estCostUsd: [12, 45],
            },
            {
              name: "Replacement belt and sprocket set",
              why: "Belts and sprockets wear together. Replacing only one half of a matched pair rarely lasts.",
              beforeBuying:
                "Pitch and width must match the sprockets, and the belt length is set by your chainstay. Measure with the maker's tool instead of counting teeth on an old, worn belt.",
              search: "carbon belt drive replacement belt sprocket set pitch length",
              estCostUsd: [60, 220],
            },
            {
              name: "Belt tension gauge",
              why: "A belt that is too loose is the main cause of belt jump under motor torque, and you can't judge it by hand.",
              beforeBuying: "These are belt-system specific. The right one is cheap. The wrong one just gives you false confidence.",
              search: "belt drive tension gauge carbdn carbon belt",
              estCostUsd: [15, 55],
            },
          ],
        },
        escalate:
          "A hub that slips after fresh oil, or a hub with metal in the oil, needs someone with the exploded diagram and the torque tables. The inside of a sealed hub is not a kitchen-table repair, and on a hub-motor bike the same goes for anything behind the drive-side cover.",
      },
      {
        id: "hub-freewheel",
        name: "Hub-motor freewheel or drive coupling failing",
        summary:
          "A clunk and a free-off with a chain that measures perfectly. The sound comes from inside the motor, not the drivetrain.",
        prior: 1,
        severity: "serious",
        diyLevel: "pro-only",
        timeEst: "Professional diagnosis; repair days to weeks",
        costEstUsd: [60, 500],
        animation: "chain-drive",
        explanation:
          "A rear hub motor has to let the wheel be pedalled forward while its shell drives it. An internal freewheel does that: a set of springs and pawls, or a roller clutch, inside the motor casing. When those pawls wear, chip, or lose spring tension, the drive lets go for a moment under load. You feel a jump and a clunk that is very convincing as a skipping chain. What separates it from a drivetrain fault is where and when. The noise and the slip come from the hub shell, not the cassette. The chain measures inside spec. The cogs look sharp. And it is worst at the moment of most torque - pulling away from a stop, or climbing, in your hardest gear. On a mid-drive it only happens if there is a one-way clutch somewhere else in the system. This is an expensive part of the bike, and riders who don't know the fault exists spend weeks buying chains, cassettes and freehubs before anyone lifts the wheel and spins the motor by hand to listen.",
        fix: {
          steps: [
            {
              title: "Rule the drivetrain out first",
              body: "Measure the chain, check the cogs for hooks, and make sure there is no stiff link. If everything is in spec and the jump is worst at peak torque, with a clunk you can feel through the axle, it is the hub. A shop will do this in minutes. Do it yourself before you buy parts.",
            },
            {
              title: "Isolate the noise",
              body: "Lift the wheel and turn it forward by hand, feeling for a notch or a gritty catch through the drive. Then spin it and squeeze the assist briefly, somewhere safe. A click or a shudder from the shell, with no load on the chain, points to the motor's internal drive rather than the sprockets.",
              caution:
                "Do not stand the wheel in a fork and run a hub motor at full torque with the axle loose. It wants to spin itself out of your hands the first time a pawl engages.",
            },
            {
              title: "Get it assessed before authorizing anything",
              body: "Internal freewheels can often only be serviced by the drive unit's maker, or by a specialist with the right pawl and spring set. On some units, replacing the freewheel means opening a sealed motor. Ask for a written diagnosis of the drive unit before you approve a repair, and compare it with the cost of a replacement wheel. Sometimes the whole wheel costs less than the labor.",
            },
          ],
          parts: [
            {
              name: "Freewheel / pawl set for the specific motor model",
              why: "If the unit can be serviced, this is the whole repair.",
              beforeBuying:
                "Identify the motor by the model and revision stamped on the shell, not by the bike brand. Check the part is sold as a service item. Pawl sets differ between revisions that look identical.",
              search: "hub motor freewheel pawl set replacement drive unit model",
              estCostUsd: [40, 180],
            },
            {
              name: "Spoke protector for the drive-side flange",
              why: "A failing freewheel spins backwards hard when a pawl lets go, and it saws through the spokes on that side before you've stopped.",
              beforeBuying: "Match flange and spoke count; a cheap protector is better than a wheel rebuild.",
              search: "spoke protector hub motor drive side flange",
              estCostUsd: [5, 20],
            },
          ],
        },
        escalate:
          "This belongs with someone who opens drive units. Besides the risk of cutting spokes, a hub motor's insides need the right reassembly, sealing and torque, and a bad reseal turns a freewheel repair into a motor full of water.",
        relatedSymptoms: ["assist-lag"],
      },
    ],
  },
];
