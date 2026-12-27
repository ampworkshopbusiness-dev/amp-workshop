import type { Symptom } from "../types";

/**
 * Controllers & tuning. This file is the shop's differentiator: programmable FOC
 * units - FarDriver and the like - where nothing is broken and everything is
 * configured. Both paths are written at the mechanism level on purpose. Exact
 * menu names, default parameter values, error-code tables and per-model feature
 * lists vary between firmware builds, so where a number is needed the copy tells
 * the reader *how to find theirs* instead of asserting one. Anything the bench
 * should confirm is flagged as such in the text.
 */
export const controllerSymptoms: Symptom[] = [
  {
    id: "controller-config",
    slug: "ebike-controller-settings-wrong",
    categoryId: "controller",
    title: "The bike behaves wrong but no part is broken",
    blurb:
      "Weak on hills, dies at half charge, jerks from a stop, or started acting up the day it was updated. Battery tests fine, motor tests fine - the numbers in the controller don't match the bike in front of you.",
    say: ["controller settings", "more torque", "more power settings", "tune controller", "current limit", "low voltage cutoff", "after i tuned it", "jerky throttle", "field weakening", "cuts power at 40 percent", "cuts off early", "cuts off with battery left", "after changing settings", "changed settings", "bms settings", "parameter", "controller programming", "undervoltage", "voltage cutoff", "reprogram controller", "program controller", "controller tuning", "tuning", "settings menu", "wrong voltage setting", "set the voltage"],
    animation: "config-params",
    guideTitle: "E-bike controller settings wrong: what your programmable unit is really doing",
    guideIntro:
      "A programmable controller decides when the bike is empty, how hard it may pull, how smoothly it starts, and whether it believes you turned the grip. Change one number and the bike's character changes with it. That is why so many 'failed battery' and 'dying motor' jobs end at a settings screen. Work out which limit you are hitting. It is an energy limit (undervoltage cutoff), a current limit (battery or phase), a calibration error (throttle or sensor range), or a control-mode choice (field-oriented control, with or without rotor feedback). Each has its own feel, its own test, and a fix that costs nothing. This page will not quote a target amperage or cutoff voltage. Those depend on your cell count, your battery management board and your wiring. Guessing them switches off a safety feature.",
    flow: [
      "q-what-changed",
      "q-dead-or-soft",
      "q-load-behavior",
      "q-smoothness-and-start",
      "q-read-the-profile",
    ],
    questions: [
      {
        id: "q-what-changed",
        prompt:
          "When did it start, and what happened just before? A flash, a swap, a new battery, a knock, or nothing at all?",
        why: "Settings faults have a birthday. Wear faults don't. A change dated to an update, a flash, a swap or a new pack means the settings describe another bike, or a profile went back to default when the app lost its backup. If it crept in over months, look at a connector or a wearing part instead.",
        kind: "spec",
        animation: "config-params",
        steps: [
          "Match the fault to events: last firmware update, last app connection, controller or display swap, battery swap, crash, wash, or a wheel or motor re-fit.",
          "Note whether it came on suddenly after one job, or slowly. Sudden plus a date points to settings.",
          "If someone else has had the app open on the bike, ask what they touched - and whether it was saved or only previewed.",
          "Check whether another bike running the same profile behaves the same way. A shared template spreads mistakes fast.",
        ],
        tools: ["Whatever you remember about the last month"],
        answers: [
          {
            id: "after-flash",
            label: "Right after a firmware update, a re-flash, or the app connecting",
            meaning:
              "Updates and writes often leave a setting at its factory value instead of yours. Check the whole set, not just the one you were editing.",
            evidence: [
              { cause: "profile-lost", weight: 5 },
              { cause: "throttle-calibration", weight: 2 },
              { cause: "foc-mode", weight: 1 },
            ],
          },
          {
            id: "after-parts",
            label: "After a throttle, display, motor or battery was swapped",
            evidence: [
              { cause: "throttle-calibration", weight: 4 },
              { cause: "cutoff-voltage", weight: 4 },
              { cause: "phase-limit", weight: 1 },
            ],
          },
          {
            id: "never-worked",
            label: "It has behaved like this since the unit was fitted",
            evidence: [
              { cause: "battery-current-low", weight: 3 },
              { cause: "phase-limit", weight: 3 },
              { cause: "foc-mode", weight: 2 },
              { cause: "cutoff-voltage", weight: 1 },
            ],
          },
          {
            id: "gradual",
            label: "No event - it got worse over weeks or months",
            meaning:
              "Then stop looking at settings. Slow change points at a connector, a wearing sensor, or a pack losing capacity.",
            evidence: [
              { cause: "profile-lost", weight: -4 },
              { cause: "cutoff-voltage", weight: -3 },
              { cause: "battery-current-low", weight: -2 },
            ],
            recommendService: true,
          },
          {
            id: "after-knock",
            label: "After a crash, a drop, or a wet ride",
            evidence: [
              { cause: "foc-mode", weight: 2 },
              { cause: "profile-lost", weight: -3 },
              { cause: "throttle-calibration", weight: 1 },
            ],
          },
        ],
        branch: {
          "after-flash": ["q-read-the-profile", "q-dead-or-soft"],
          "after-parts": ["q-smoothness-and-start", "q-dead-or-soft"],
          gradual: ["q-load-behavior"],
          "never-worked": ["q-dead-or-soft", "q-load-behavior"],
          "after-knock": ["q-smoothness-and-start"],
        },
      },
      {
        id: "q-dead-or-soft",
        prompt:
          "Is the assist really gone, or just weak? Try it parked with the wheel off the ground, then under load on the flat, then on a hill.",
        why: "This tells a protection trip apart from a limit being obeyed. A cutoff trips: output stops dead and comes back once the pack rests. A current cap saturates instead: the motor still pulls, it just can't be asked for more, and the bars barely move. Riders call both 'dead', but the parts for each are unrelated.",
        kind: "feel",
        animation: "voltage-sag",
        steps: [
          "Put the rear wheel in a stand and hold full assist for ten seconds. Note whether the wheel reaches speed easily or stalls the moment you slow it by hand.",
          "Ride a flat stretch at full assist and watch the charge display: does it plunge toward empty, or stay put?",
          "Climb a hill you can repeat. Note whether the cut comes at the steep part, and how long the bike stays unwilling afterwards.",
          "Let it rest two minutes without switching off, then try the same hill again.",
        ],
        tools: ["Stand or a wall", "A hill you can repeat"],
        safety:
          "A wheel off the ground at full assist can pull a sleeve or a finger into the spokes, and a bike on a shaky stand can walk itself off it. Prop the bike so it cannot fall, keep hands, clothing and bystanders clear of the spinning wheel and drivetrain, and stop the moment anything sounds or feels wrong.",
        answers: [
          {
            id: "bars-collapse",
            label: "Output stops and the charge bars collapse, then climb back after a couple of minutes",
            meaning:
              "That is a voltage threshold being crossed under load, not charge being used up. Either the pack really sags, or the cutoff sits above what the pack can hold.",
            evidence: [
              { cause: "cutoff-voltage", weight: 5 },
              { cause: "battery-current-low", weight: 1 },
              { cause: "phase-limit", weight: -2 },
            ],
            safety:
              "Don't 'fix' this by lowering the cutoff until you know the pack's real cell count and chemistry. Below a safe floor you are not protecting the battery any more, you are damaging it - and a deeply drained lithium pack can fail without warning on the next charge.",
          },
          {
            id: "strong-flat-weak-hill",
            label: "Strong on the flat, runs out of words on a hill or from a stop, with no code and no bar drop",
            evidence: [
              { cause: "battery-current-low", weight: 5 },
              { cause: "phase-limit", weight: 3 },
              { cause: "cutoff-voltage", weight: -3 },
            ],
          },
          {
            id: "weak-everywhere",
            label: "Equally soft everywhere, even spinning freely in the air",
            evidence: [
              { cause: "phase-limit", weight: 4 },
              { cause: "foc-mode", weight: 2 },
              { cause: "battery-current-low", weight: 2 },
            ],
          },
          {
            id: "nothing-at-all",
            label: "Nothing at all - no torque on throttle, no assist on the pedals",
            evidence: [
              { cause: "throttle-calibration", weight: 3 },
              { cause: "foc-mode", weight: 3 },
              { cause: "profile-lost", weight: 2 },
              { cause: "cutoff-voltage", weight: 2 },
            ],
            recommendService: true,
          },
          {
            id: "late-ride",
            label: "Fine for the first stretch, then gives up later in the ride while the bars still show charge",
            evidence: [
              { cause: "thermal-note", weight: 4 },
              { cause: "cutoff-voltage", weight: 2 },
              { cause: "phase-limit", weight: -2 },
            ],
          },
        ],
      },
      {
        id: "q-load-behavior",
        prompt:
          "On a long climb, watch what the bike does minute by minute. Does it step down slowly, cut and recover, or stay flat and feeble the whole way?",
        why: "Three limits compete under load, and each shows differently. Thermal derating ramps: output eases back in stages as the board heats, then returns once it cools. A battery-current cap is a wall: the same weakness from the first second, whatever the temperature. An undervoltage cutoff is a cliff: normal, then nothing, then normal again at rest. The shape names the cause.",
        kind: "look",
        animation: "thermal",
        steps: [
          "Pick a climb you can repeat and ride it three times at the same assist level: cold, mid-ride, and after a rest.",
          "Feel the controller case the moment output drops. If it is too hot to hold against your forearm, that is a clue.",
          "Note whether the drop comes in clear steps, all at once, or never recovers until the bike has been parked.",
          "If your app shows temperatures or live current, note the reading at the moment power falls away - and the voltage at the same instant.",
        ],
        tools: ["Your forearm", "Repeatable hill"],
        answers: [
          {
            id: "steps-down",
            label: "It eases back in steps as the climb goes on, then comes back after cooling",
            meaning:
              "Thermal derating. Nothing has failed - the board has reached its heat limit, and the load you asked for pushed it there.",
            evidence: [
              { cause: "thermal-note", weight: 5 },
              { cause: "cutoff-voltage", weight: -2 },
              { cause: "battery-current-low", weight: -1 },
            ],
          },
          {
            id: "cliff",
            label: "Normal right up to the instant it stops, then fine again within a minute or two",
            evidence: [
              { cause: "cutoff-voltage", weight: 4 },
              { cause: "battery-current-low", weight: 2 },
              { cause: "thermal-note", weight: -3 },
            ],
          },
          {
            id: "flat-wall",
            label: "Same feeble output hot or cold, first minute or fortieth",
            evidence: [
              { cause: "battery-current-low", weight: 4 },
              { cause: "phase-limit", weight: 3 },
              { cause: "thermal-note", weight: -4 },
            ],
          },
          {
            id: "worse-cold",
            label: "Worse in cold weather and better once the bike and I have been going",
            evidence: [
              { cause: "cutoff-voltage", weight: 3 },
              { cause: "thermal-note", weight: -3 },
              { cause: "battery-current-low", weight: 1 },
            ],
          },
          {
            id: "noise-with-drop",
            label: "It cuts along with a clunk, groan or jerk rather than quietly",
            evidence: [
              { cause: "foc-mode", weight: 3 },
              { cause: "phase-limit", weight: 2 },
              { cause: "thermal-note", weight: -2 },
            ],
            safety:
              "Stop testing. A drive that clunks under load can be holding current in a winding it can't switch out of. That heats a motor far faster than you will notice.",
          },
        ],
      },
      {
        id: "q-smoothness-and-start",
        prompt:
          "From a dead stop, how does it come in? Smooth, jerky, notchy, noisy, or does it grab before the wheel turns?",
        why: "Field-oriented control has to know where the rotor is, and how it finds out changes the feel. Hall sensors tell it directly, from zero speed. Sensorless control works it out from back-electromotive force, which needs the motor turning to mean anything - so it hunts, hums and wastes current at walking pace, then smooths out. A jerk that follows the *grip* rather than speed is a different fault: an idle voltage outside the range the controller learned.",
        kind: "listen",
        animation: "sensor-ring",
        image: {
          src: "/img/controller/hall-connector-unseated.jpg",
          alt: "Five-pin hall connector pushed partly out of its housing where the motor cable leaves the hub shell",
          caption:
            "Look for a housing that isn't fully latched, and pins sitting short of their sockets. Rotor feedback that comes and goes feels exactly like a bad tune.",
          kind: "illustrative",
        },
        steps: [
          "Roll to a stop, apply assist slowly, and note whether the motor hesitates, judders, or hums before engaging.",
          "Compare throttle with pedal assist at the same speed. If only one is rough, the fault is in that input, not the control mode.",
          "Listen with the rear wheel lifted. A smooth rise in speed means the control loop is stable with no load, so the trouble only shows when you ask for real torque.",
          "Unplug and refit the small position-sensor plug at the motor end, then repeat the roll-away. Faults that come and go often show up here.",
        ],
        tools: ["Torch", "Nothing else"],
        answers: [
          {
            id: "judder-stop",
            label: "Notchy or shuddering below walking pace, then smooth once rolling",
            evidence: [
              { cause: "foc-mode", weight: 5 },
              { cause: "phase-limit", weight: 1 },
              { cause: "cutoff-voltage", weight: -2 },
            ],
          },
          {
            id: "loud-hum",
            label: "An electrical whine or buzz that rises with assist, worst under load",
            evidence: [
              { cause: "foc-mode", weight: 4 },
              { cause: "phase-limit", weight: 3 },
              { cause: "thermal-note", weight: 1 },
            ],
          },
          {
            id: "grabs-instantly",
            label: "It snaps to full strength the instant I touch the grip, with no ramp",
            meaning:
              "The controller sees a demand signal already past its expected idle, so the first tiny movement looks like full twist.",
            evidence: [
              { cause: "throttle-calibration", weight: 5 },
              { cause: "foc-mode", weight: -2 },
              { cause: "profile-lost", weight: 1 },
            ],
          },
          {
            id: "starts-by-itself",
            label: "Assist engages with the grip untouched, or the bike creeps when switched on",
            evidence: [
              { cause: "throttle-calibration", weight: 5 },
              { cause: "profile-lost", weight: 2 },
              { cause: "foc-mode", weight: -1 },
            ],
            safety:
              "Switch the bike off until this is sorted. Uncommanded motion is the one settings fault that hurts somebody, and a walk-assist setting left switched on behaves exactly like a mis-calibrated input.",
            stop: true,
            stopMessage:
              "Do not ride this until the demand input is recalibrated, or unplugged and retested. A controller reading a phantom throttle delivers torque the moment it powers up, with no warning to you or anyone holding the bike. Park it, unplug the battery, unplug the throttle, and see whether the fault goes away. If it does, the grip or its calibration is the problem. If it stays, the controller is being fed something else. Get it on a bench before it throws you or a passenger.",
          },
          {
            id: "one-direction",
            label: "Rough or dead in one direction only, or only on one assist level",
            evidence: [
              { cause: "foc-mode", weight: 3 },
              { cause: "phase-limit", weight: 2 },
              { cause: "profile-lost", weight: 1 },
            ],
          },
        ],
      },
      {
        id: "q-read-the-profile",
        prompt:
          "Connect and read the settings back. Compare every limit with the parts actually fitted, and save a copy of what you find.",
        why: "Controllers store what you wrote, not what you meant. A profile carried over from another bike keeps that bike's assumptions: a cutoff for a different cell count, limits for a different motor, a sensor mode for a hub with no sensors. Reading it back is the only way to spot the mismatch, and saving the original makes a mistake reversible.",
        kind: "measure",
        animation: "config-params",
        image: {
          src: "/img/controller/fardriver-mosfet-burn-mark.jpg",
          alt: "Power board with a darkened, blistered area beside one of the output transistor groups and discolored lacquer around it",
          caption:
            "If you find this while checking settings, stop configuring. A cooked output stage copies several settings faults at once, and no number will repair it.",
          kind: "illustrative",
          wide: true,
        },
        steps: [
          "Before changing anything, write down the current values, or export the profile if your app lets you. You want a version you can put back.",
          "Count your pack's cells in series: the nominal system voltage divided by your chemistry's per-cell voltage. Compare that with any voltage-based limits in the profile. Trust the battery's own label, not the display.",
          "Compare the profile's motor settings with what is fitted: wheel size, pole count where the mode needs it, and whether the motor really has position sensors wired and working.",
          "Change one setting at a time, save, and road-test. Changing several at once makes the result unreadable.",
        ],
        tools: ["Phone with the app", "Battery label or a voltmeter", "Notebook"],
        safety:
          "Reading is safe. Writing is not always. Never lower an undervoltage floor, or raise a current limit past what the weakest part in the chain is rated for. And never ride straight after an edit - do a controlled first test with the wheel clear.",
        answers: [
          {
            id: "mismatch-found",
            label: "A limit clearly describes different parts - a different voltage basis, a different motor",
            evidence: [
              { cause: "cutoff-voltage", weight: 4 },
              { cause: "profile-lost", weight: 3 },
              { cause: "battery-current-low", weight: 2 },
              { cause: "phase-limit", weight: 2 },
            ],
          },
          {
            id: "defaults-back",
            label: "Several values sit at factory defaults when mine were customised",
            meaning:
              "Something reset behind your back: an update, a failed write, or a backup that didn't survive. Compare the whole set, don't just fix the one you noticed.",
            evidence: [
              { cause: "profile-lost", weight: 6 },
              { cause: "throttle-calibration", weight: 1 },
              { cause: "foc-mode", weight: 1 },
            ],
          },
          {
            id: "reads-right",
            label: "Everything matches the build and still the bike behaves wrong",
            evidence: [
              { cause: "phase-limit", weight: 3 },
              { cause: "thermal-note", weight: 3 },
              { cause: "cutoff-voltage", weight: -3 },
              { cause: "profile-lost", weight: -3 },
            ],
            recommendService: true,
          },
          {
            id: "cannot-read",
            label: "I can't connect, so I can't see any of it",
            meaning: "Then the diagnosis is the other page on this category, not this one.",
            evidence: [
              { cause: "profile-lost", weight: 2 },
              { cause: "throttle-calibration", weight: -2 },
            ],
          },
          {
            id: "afraid-touch",
            label: "I'd rather not change these myself",
            evidence: [
              { cause: "cutoff-voltage", weight: 1 },
              { cause: "battery-current-low", weight: 1 },
              { cause: "phase-limit", weight: 1 },
            ],
            recommendService: true,
          },
        ],
      },
    ],
    causes: [
      {
        id: "cutoff-voltage",
        name: "Undervoltage cutoff set for the wrong pack",
        summary:
          "The controller decides the pack is empty by comparing its voltage to a number you can edit. Set it too high and a healthy battery reads dead under load.",
        prior: 3,
        severity: "moderate",
        diyLevel: "intermediate",
        timeEst: "20–60 min",
        costEstUsd: [0, 120],
        animation: "voltage-sag",
        explanation:
          "There is no fuel gauge, not the way riders imagine. The controller watches voltage at its own terminals and stops making torque below a stored threshold, because pulling more current from a low cell damages it. Terminal voltage is resting voltage minus internal losses times current, so the threshold is crossed under load long before the pack is empty. That is how a healthy battery reads dead. Set the floor too high, often a profile borrowed from a pack with fewer cells, and the bike quits at half charge on every hill. Or the pack has real high resistance and sags through a correct floor, which looks like a controller fault but is a battery fault. Log the voltage at rest, at the cut, and two minutes later, then compare with what your series count implies per cell.",
        fix: {
          steps: [
            {
              title: "Work out your pack's real basis",
              body: "Read the battery label for nominal voltage and, if stated, series count. If not, divide the nominal voltage by your chemistry's per-cell figure and check it against a fully charged resting voltage. Everything after this depends on that number.",
            },
            {
              title: "Capture the cut-out voltage",
              body: "Meter across the discharge port. Ride a hill you can repeat and log the reading the instant assist stops, plus the resting value two minutes later. That pair tells you whether the floor is reached fairly or is in the wrong place.",
            },
            {
              title: "Adjust, then check against the pack's own limits",
              body: "If the floor sits well above what your measured sag explains, move it down in small steps and retest the same hill. If the pack really sags that far, the fix is the battery or its connections - not a lower number here.",
              caution:
                "Lowering a cutoff to keep riding switches off a protection. Stay inside your cell maker's safe floor and your management board's limits. Treat a pack that sags to its cutoff while still showing charge as worn or damaged.",
            },
            {
              title: "Rule out added resistance first",
              body: "Clean and reseat the discharge connector and the pack's contacts, and check the cradle isn't letting the battery move. Extra resistance in the cable gives the same sag as an old pack, and costs nothing to rule out.",
            },
          ],
          parts: [
            {
              name: "Digital multimeter",
              why: "The only tool that tells a misplaced threshold from a pack that really sags.",
              beforeBuying:
                "Needs a DC range comfortably above your pack's charged voltage, and leads rated for the job. A meter that can't read your rail is no saving.",
              search: "digital multimeter dc volts high range cat iii",
              estCostUsd: [20, 60],
            },
            {
              name: "Replacement discharge connector and pins",
              why: "For when the sag comes from a heated or corroded joint, not the cells.",
              beforeBuying:
                "Match connector type, current rating and wire gauge to the original, and replace both halves together. The plating and wear differ between them.",
              search: "ebike discharge connector replacement high current pair",
              estCostUsd: [8, 35],
            },
          ],
        },
        escalate:
          "If the pack sags to its floor while still showing plenty of charge, and the connections are clean, the battery has an internal fault - high resistance, a dropped group, or a failing board. Get it tested before you keep riding it flat. A pack with an internal fault is replaced, not repaired.",
        relatedSymptoms: ["range-collapse", "power-cuts"],
      },
      {
        id: "battery-current-low",
        name: "Battery-current limit set conservatively low",
        summary:
          "A cap on the amps drawn from the pack. It sets how hard the whole system may work, and it never throws a fault when you hit it.",
        prior: 3,
        severity: "minor",
        diyLevel: "intermediate",
        timeEst: "20–45 min",
        costEstUsd: [0, 60],
        animation: "current-limits",
        explanation:
          "Programmable drives hold two current figures, and riders mix them up constantly. The battery-side limit is the most the controller may take from the pack. It sets the power available and protects the wiring, connector and management board. Lower it and the bike goes soft on climbs but stays fine on the flat, because speeding up a near-stalled motor draws little from the pack. Obeying a limit is not a fault: no code, no warning, just a ceiling. That is why people buy motors to fix a number. Raising it is a whole-system decision. Pack rating, board, connector, cable gauge, motor heat and heatsinking all have to take the new figure, and the weakest one sets it.",
        fix: {
          steps: [
            {
              title: "Find the weakest rating in your chain",
              body: "Write down the continuous discharge figure for the battery and its management board, the connector and cable ratings, and the motor's limits where published. Your safe ceiling is the lowest number on that list, not the highest.",
            },
            {
              title: "Raise in small steps and re-measure",
              body: "Raise it a little, save, then ride the same hill and feel the difference. Each time, check how warm the pack and connector are after the climb. New warmth means the limit has moved onto a part that can't follow.",
              caution:
                "Do not raise a current limit on a bike whose wiring, connector or pack rating you can't check. Mid-drive conversions in particular get built with cables and packs that were never meant for the numbers now being asked of them.",
            },
            {
              title: "Get range and heat back another way where you can",
              body: "Often the better answer is less current for the same work: correct tire pressure, no brake drag, a lower assist level with more pedaling, easier gearing. Steady maximum draw cooks a heatsink that moderate draw leaves cool.",
            },
          ],
          parts: [
            {
              name: "Higher-rated discharge wiring and connector",
              why: "Only worth buying once you know the pack supports more current. Otherwise you are fitting heavier cable to hit a limit something else enforces.",
              beforeBuying:
                "Check gauge, insulation temperature rating and connector current rating as a set. A heavier plug on a thin cable moves the bottleneck. It doesn't remove it.",
              search: "heavy gauge silicone wire high current connector ebike upgrade",
              estCostUsd: [12, 55],
            },
            {
              name: "Torque arm pair for the motor axle",
              why: "More current through a hub motor is more torque trying to spin the axle in the dropout. An arm transfers that into the frame instead - the upgrade that protects every other part you just paid for.",
              beforeBuying:
                "Match the axle diameter (10 or 12 mm, sometimes M14/M16 on high-power motors) and the dropout style. Arms are sold as pairs for a reason: one arm and one clamped washer is half the help.",
              search: "ebike torque arm pair hub motor axle",
              estCostUsd: [10, 30],
            },
          ],
        },
        escalate:
          "If you don't know your pack's continuous rating - common on unlabelled kit batteries - get it measured or replaced before chasing more current from the controller. Guessing here is how connectors burn and cells swell.",
        relatedSymptoms: ["range-collapse"],
      },
      {
        id: "phase-limit",
        name: "Phase current confused with battery current",
        summary:
          "The winding-side limit shapes low-speed torque. Set low, the bike feels soft from a stop but cruises normally - and the settings 'look right'.",
        prior: 2,
        severity: "minor",
        diyLevel: "intermediate",
        timeEst: "30–60 min",
        costEstUsd: [0, 90],
        animation: "current-limits",
        premium: true,
        explanation:
          "Torque in a permanent-magnet drive is roughly proportional to winding current. At low speed the controller can push far more current through the phases than the pack supplies, because it steps voltage down and current up. That gap is why two limits exist, and why they get mistaken for each other. Trimmed low, the phase limit costs starting pull, slow-gear climbing and loaded acceleration, but leaves flat cruising alone - so a rider who tests on the flat thinks the settings are fine. Set high, it costs heat: copper and magnets soak up that current as loss. Getting it right means knowing which figure your app shows, what your motor can take heat-wise, and what your pack can feed. There is no universal number. Anyone who offers one is describing their own build.",
        fix: {
          steps: [
            {
              title: "Identify which field is which",
              body: "In your app, find which entry changes when you alter pack-side versus winding-side settings, and label your notes to match. Some screens show both without making the difference clear. Editing the wrong one is the most common wasted hour here.",
            },
            {
              title: "Test the signature, not the number",
              body: "With the wheel lifted, note how freely it reaches speed. Then load it from a slow roll on a hill. Soft only under load at low speed points at the winding side. Equal weakness everywhere points at the pack side, or a global power cap.",
            },
            {
              title: "Set against the motor's heat, not the app's headroom",
              body: "Raise it carefully and check hub and controller temperature after a standard climb each time. Winding current is what heats a motor. A hub that is uncomfortably hot after a ride you used to finish warm has gone too far.",
            },
          ],
          parts: [
            {
              name: "Infrared thermometer",
              why: "Turns 'feels softer' into a repeatable number for the shell, the controller and the pack on the same climb.",
              beforeBuying: "Choose a range reaching well past boiling and an emissivity setting suitable for bare metal.",
              search: "infrared thermometer gun high range emissivity adjustable",
              estCostUsd: [15, 45],
            },
            {
              name: "Bluetooth adapter and app reinstall",
              why: "You can't tune what you can't reliably read, and a flaky link causes half-remembered edits.",
              beforeBuying:
                "Check that the adapter matches your controller's protocol and physical port, not just the brand on the listing. Adapter quality varies more than the software does.",
              search: "programmable ebike controller bluetooth programming adapter dongle",
              estCostUsd: [15, 60],
            },
          ],
        },
        escalate:
          "If the winding limit already looks sensible and the bike is still soft, look for a mechanical or electromagnetic cause instead: a phase that only partly conducts, a motor that has lost magnet strength from heat, or a drivetrain that binds. Those need a bench, not a slider.",
        relatedSymptoms: ["hub-noise", "motor-dead"],
      },
      {
        id: "throttle-calibration",
        name: "Throttle range not recalibrated after a swap or a flash",
        summary:
          "The controller stores the voltages that mean 'idle' and 'full'. Fit a different grip, or lose the stored range, and every percentage maps to the wrong request.",
        prior: 3,
        severity: "serious",
        diyLevel: "basic",
        timeEst: "15–45 min",
        costEstUsd: [0, 70],
        animation: "signal-trace",
        image: {
          src: "/img/controller/twist-throttle-idle-window.jpg",
          alt: "Twist grip with its rubber boot slid back, exposing three conductors entering the strain relief where they flex on every turn",
          caption:
            "The boot hides both failure modes: a conductor about to open, and a sleeve held slightly turned so idle never returns to its window.",
          kind: "illustrative",
        },
        explanation:
          "A hall or potentiometer throttle puts out a voltage, and the controller maps a stored range onto it: rest is zero percent, full twist is one hundred. Recalibration teaches it those two ends. Fit a grip with a different rest voltage, or let a write overwrite the range, and the whole mapping shifts. Too high an idle threshold and you twist a long way before anything happens. Too low and the controller sees demand the moment the grip moves a degree. That is also how a bike creeps untouched, with a sleeve held turned by a bag clamp so the sensor never returns to idle. Many units refuse all assist while a demand input sits above idle, so a mis-set range silences the pedals too. Cheap test: unplug the throttle.",
        fix: {
          steps: [
            {
              title: "Prove the input is the problem",
              body: "Unplug the throttle and try pedal assist. If assist comes back, it's the grip or its calibration. Also check that a walk-assist or throttle-enable option hasn't been switched on.",
            },
            {
              title: "Free the grip mechanically first",
              body: "Slide the boot back and check that the outer sleeve snaps fully to rest, the tube isn't cracked on the bar, and no clamp, bar-end or cable is turning the sleeve. Calibration can't make up for a grip that physically won't return.",
            },
            {
              title: "Run the recalibration routine, then check on the road",
              body: "Use your app's throttle learning routine with the grip at rest, then at real full twist, following its prompts exactly. Then test from a stop. It should pick up smoothly from the first degree of travel, not jump.",
              caution:
                "Expect the wheel to spin during the routine. Keep the rear wheel off the ground, keep hands and clothing away from the spokes and sprocket, and keep people from standing behind the bike.",
            },
            {
              title: "Replace the grip if idle drifts back",
              body: "If a freshly calibrated throttle goes odd again within days, the sensor or its mount has moved, or a wire is breaking inside the boot. A new grip is cheaper than recalibrating every week.",
            },
          ],
          parts: [
            {
              name: "Replacement throttle",
              why: "Where the tube is cracked, the boot torn, or the rest voltage no longer stable enough to calibrate.",
              beforeBuying:
                "Match hall versus potentiometer output, mounting side and bar diameter, connector pinout, and whether your display has the buttons built in. A grip from the wrong side won't fit, or won't read.",
              search: "ebike hall throttle replacement left right 5v connector",
              estCostUsd: [12, 45],
            },
            {
              name: "Multimeter",
              why: "Lets you see the idle voltage and watch it change as you flex the boot. That settles calibration-versus-breakage at once.",
              beforeBuying: "DC millivolt resolution helps; a range that reads 0–5 V steadily is enough.",
              search: "digital multimeter dc volts continuity auto ranging",
              estCostUsd: [20, 50],
            },
          ],
        },
        escalate:
          "A demand input that reads correctly at the connector but still confuses the controller points inside the box: an analog input stage, or a stored range the app can't rewrite. Worth a bench check before buying another grip.",
        relatedSymptoms: ["motor-dead", "assist-lag"],
      },
      {
        id: "foc-mode",
        name: "Wrong control mode or rotor-feedback setting",
        summary:
          "Field-oriented control needs to know where the rotor is. Told to run without feedback on a motor that has sensors - or the other way round - it guesses. And you can hear it.",
        prior: 2,
        severity: "moderate",
        diyLevel: "intermediate",
        timeEst: "30–90 min",
        costEstUsd: [0, 140],
        animation: "sensor-ring",
        explanation:
          "To make smooth torque the controller must know the rotor's angle, so current goes into the winding that makes force instead of heat. Hall sensors give it that directly, from zero speed. Sensorless control works it out from back-electromotive force, which is close to nothing while the shaft isn't turning. So a drive forced to guess from a standstill hesitates, judders, hums and burns current hunting for a signal, then smooths once speed makes the guess trustworthy. Neither choice is always better: sensorless survives a failed hall cable, halled control starts cleanly under load. Mismatches show up after a motor swap nobody re-checked, when hall wiring drops out now and then, or when a profile carries a mode the motor can't support.",
        fix: {
          steps: [
            {
              title: "Confirm what feedback exists",
              body: "Follow the small multi-pin plug from the motor. Check it is fully seated and its pins are straight. A hub with no hall wiring can't run halled control. A hub that has it runs far better than sensorless.",
            },
            {
              title: "Pick the mode the hardware supports, one at a time",
              body: "Change only the control or sensor setting, save, and repeat the same roll-away test. Judge it on three things: smoothness from a dead stop, noise under load, and case temperature after a set ride.",
            },
            {
              title: "Check the halls work before blaming the mode",
              body: "If halled running still judders, the sensors may be failing - the tuning may be fine. Turn the wheel slowly and watch each signal change in turn. Or swap in a known-good unit before you replace the controller.",
            },
          ],
          parts: [
            {
              name: "Hall/position sensor connector set",
              why: "Rotor feedback that comes and goes is a connector fault far more often than a sensor fault, and reseating costs nothing.",
              beforeBuying: "Match pin count and housing series. Motor signal plugs look interchangeable and are not.",
              search: "ebike motor hall connector 5 pin waterproof housing",
              estCostUsd: [6, 25],
            },
            {
              name: "Replacement position-sensor board or hub",
              why: "Where a hall board is water-damaged or one element has failed outright.",
              beforeBuying:
                "Check that the board's mounting pattern, magnet-ring style and connector match your shell exactly. Also check whether your controller can run sensorless in the meantime.",
              search: "hub motor hall sensor board replacement magnet ring",
              estCostUsd: [20, 120],
            },
          ],
        },
        escalate:
          "Mode selection depends on motor details you can't see from the saddle. If cycling through settings doesn't change the fault, the problem is probably in the feedback path or the power stage, and it belongs on a bench.",
        relatedSymptoms: ["hub-noise", "motor-dead"],
      },
      {
        id: "profile-lost",
        name: "Overwritten or reverted profile after an update",
        summary:
          "Firmware updates, interrupted writes and lost backups leave the board running factory defaults that describe somebody else's bike.",
        prior: 2,
        severity: "moderate",
        diyLevel: "basic",
        timeEst: "30–90 min",
        costEstUsd: [0, 60],
        animation: "controller-board",
        image: {
          src: "/img/controller/programming-port-corrosion.jpg",
          alt: "Small multi-pin programming connector with green crust between pins and a damp trail running along the cable jacket",
          caption:
            "Corrosion here breaks the link both ways. Writes fail halfway, so the board ends up holding a half-finished profile that looks saved.",
          kind: "illustrative",
        },
        explanation:
          "Settings live in memory on the board. That survives a power cycle, but not much else. An update can reset them to factory values. A write cut off by a dropped link can leave some fields changed and others not. A profile restored from the cloud or a shared template can quietly replace yours with someone else's. The nasty part is that the result looks fine: the app reads back whatever is stored and shows it as normal. So you just feel the bike change character overnight, with no explanation. Only a saved copy reveals it. Export or photograph a working profile before any update, then compare instead of tweaking.",
        fix: {
          steps: [
            {
              title: "Restore from your own saved copy",
              body: "Load the profile you saved when the bike last behaved, then read it back to confirm the write finished. If you never saved one, rebuild it carefully from your measured hardware instead of accepting defaults.",
            },
            {
              title: "Compare every field with the build",
              body: "Voltage basis against your real cell count. Current limits against the weakest rating in the chain. Sensor mode against the feedback fitted. Wheel size and speed limits against the tire. Write down every mismatch before you change anything.",
            },
            {
              title: "Complete writes cleanly",
              body: "Stay close to the adapter. Keep the app in the foreground. Leave the bike powered and still, and don't let anything put the phone to sleep mid-transfer. Then reconnect and read it back. Checking is part of the write, not an optional extra.",
            },
            {
              title: "Start keeping backups",
              body: "Save a copy of every profile that works, named with the date and the hardware it describes. On a programmable drive this is the same as keeping the wiring diagram. It turns a future scare into a five-minute restore.",
            },
          ],
          parts: [
            {
              name: "Spare Bluetooth programming adapter",
              why: "A half-completed write caused by a dropping link is a worse outcome than no write at all.",
              beforeBuying: "Check protocol and port compatibility with your controller before trusting a second-hand or generic adapter.",
              search: "replacement bluetooth programming adapter ebike controller spare",
              estCostUsd: [15, 60],
            },
          ],
        },
        escalate:
          "If a profile won't stick - right when you read it back today, wrong tomorrow - suspect the board's memory, or a supply that sags during writes. That is a hardware fault, not a settings fault.",
        relatedSymptoms: ["display-errors", "power-cuts"],
      },
      {
        id: "thermal-note",
        name: "Thermal derating that looks like a dying drive",
        summary:
          "Output falling away late in a ride and coming back after a rest is the controller protecting itself. Nothing is broken except your assumptions about how hard you can work it.",
        prior: 2,
        severity: "minor",
        diyLevel: "zero-tools",
        timeEst: "15–30 min recovery · 30 min to improve mounting",
        costEstUsd: [0, 70],
        animation: "thermal",
        explanation:
          "Losses in a power stage rise with the square of current, so the jump from cruising to a long climb is enormous, and heat builds rather than arriving at once. The firmware eases current back in steps, stops output if it keeps climbing, then starts again once it cools. It looks like a failing motor: strong, then weak, then fine in the car park. Time is the clue. Derating takes minutes to arrive and minutes to leave, worsens with each climb, and tracks a hot case. A voltage cutoff arrives in a second and recovers almost fully at rest. The cause is usually a small drive doing a big one's job, or a controller bolted to plastic.",
        fix: {
          steps: [
            {
              title: "Time it, don't guess it",
              body: "Log three cut-outs with ride time, gradient and assist level, plus how long recovery took. Minutes to fail and minutes to recover means heat. Seconds means voltage.",
            },
            {
              title: "Give the case a path to the frame",
              body: "On many units the case itself is the heatsink. Bolt the controller to clean bare metal over its whole mounting face. Take off foam, sleeves and cable bundles that insulate it, and clear anything blocking its vents.",
              caution:
                "Check the case isn't already blistered or weeping from an earlier overheat. A controller that has cooked again and again wears toward a shorted output stage, and that fails hard, not gently.",
            },
            {
              title: "Redistribute the work",
              body: "Lower assist, more pedaling and easier gearing draw far fewer amps for the same hill. Break long climbs with a short cool-down, and carry the load early in the ride while the parts are cool - not at the top.",
            },
          ],
          parts: [
            {
              name: "Infrared thermometer",
              why: "Turns a suspicion into a trend you can compare across rides and parts.",
              beforeBuying: "Range to at least 150 °C and a laser sight. Kitchen and body thermometers won't reach these temperatures.",
              search: "infrared thermometer gun 150c laser",
              estCostUsd: [15, 45],
            },
            {
              name: "Thermal interface pad and mounting hardware",
              why: "Restores contact between case and frame where paint, an insulating sleeve or a warped face has taken it away.",
              beforeBuying: "Only useful if the case really clamps to metal. A pad compressed to nothing transfers nothing.",
              search: "thermal pad high conductivity heatsink interface sheet",
              estCostUsd: [6, 20],
            },
          ],
        },
        escalate:
          "Derating that arrives within a few minutes of gentle riding, or never fully recovers, means the heat isn't coming from workload: a partly shorted phase, a failing output device, or a motor losing magnet strength. Measure before you change settings.",
        relatedSymptoms: ["motor-dead", "power-cuts"],
      },
    ],
  },
  {
    id: "vooc-no-connect",
    slug: "fardriver-vooc-wont-connect",
    categoryId: "controller",
    title: "The app won't talk to the controller",
    blurb:
      "Adapter found, adapter spins, adapter connects then drops, or the device never appears at all. Nine times out of ten it's the link, not the board.",
    say: ["app wont connect", "bluetooth wont connect", "wont pair", "cant pair phone", "app not finding", "fardriver app", "cant connect to controller", "bluetooth controller", "controller bluetooth", "controller wont connect"],
    animation: "bluetooth-link",
    guideTitle: "E-bike programming app won't connect: checking the adapter, phone, cable and controller",
    guideIntro:
      "A programming link has four stages, and the whole skill is working out which one failed. One: the adapter is powered and advertising. Two: the phone is allowed to pair, and able to. Three: the cable and port carry data. Four: the controller's logic is alive enough to answer. Each has its own test and its own symptom. Jumping to 'the controller is bricked' is how people buy a new unit to fix an unpowered dongle. Work in this order: prove the adapter is seen, prove the link survives you walking away, prove the port and cable, then judge the board. Android hides Bluetooth pairing behind location permissions. And a second phone, or a tablet already paired, holding the adapter is a common cause in a house with more than one rider.",
    flow: [
      "q-whats-happening",
      "q-second-device",
      "q-port-and-power",
      "q-version-mismatch",
      "q-board-alive",
    ],
    questions: [
      {
        id: "q-whats-happening",
        prompt:
          "Describe exactly where it fails. Device never listed, listed but won't pair, pairs but won't load data, or loads then drops out?",
        why: "Each failure point belongs to a different stage. Never listed means the adapter isn't advertising, or the phone can't see it: power, permissions, or the dongle. Listed but refusing is a handshake problem, usually another device holding the link. Pairs but reads nothing is the data path. Loads then drops is interference, distance, or the adapter losing power. Watching where it stops takes a minute. Guessing at the wrong stage takes an afternoon.",
        kind: "look",
        animation: "bluetooth-link",
        steps: [
          "Watch the adapter itself for a second or two after plugging in: any light, any change at all.",
          "Open the app and note the exact message or state where it stops. 'It doesn't work' won't tell you anything.",
          "Try a second phone on the same adapter, and the first phone on a second adapter if one exists. Two tests, and the faulty half usually names itself.",
          "Stand within a meter of the adapter with nothing metal between you, and retry before assuming range is the issue.",
        ],
        tools: ["A second phone helps enormously"],
        answers: [
          {
            id: "never-listed",
            label: "The controller or adapter never appears in the list at all",
            evidence: [
              { cause: "adapter-fault", weight: 4 },
              { cause: "phone-permission", weight: 3 },
              { cause: "port-wiring", weight: 2 },
            ],
          },
          {
            id: "pairs-no-data",
            label: "It connects, then sits there or shows empty, zeroed or unchanged values",
            evidence: [
              { cause: "port-wiring", weight: 4 },
              { cause: "version-mismatch", weight: 3 },
              { cause: "board-dead", weight: 2 },
            ],
          },
          {
            id: "drops-out",
            label: "It works for a few seconds then loses the link",
            evidence: [
              { cause: "second-holder", weight: 4 },
              { cause: "adapter-fault", weight: 3 },
              { cause: "port-wiring", weight: 2 },
            ],
          },
          {
            id: "busy-refused",
            label: "It says the device is busy, already connected, or refuses the pairing",
            evidence: [
              { cause: "second-holder", weight: 5 },
              { cause: "adapter-fault", weight: 2 },
              { cause: "phone-permission", weight: -1 },
            ],
          },
          {
            id: "worked-before",
            label: "This exact setup connected fine last time and now nothing",
            evidence: [
              { cause: "port-wiring", weight: 3 },
              { cause: "adapter-fault", weight: 3 },
              { cause: "board-dead", weight: 2 },
              { cause: "version-mismatch", weight: 1 },
            ],
          },
        ],
        branch: {
          "never-listed": ["q-port-and-power", "q-second-device"],
          "busy-refused": ["q-second-device"],
          "drops-out": ["q-second-device", "q-port-and-power"],
          "pairs-no-data": ["q-version-mismatch", "q-port-and-power"],
          "worked-before": ["q-port-and-power", "q-board-alive"],
        },
      },
      {
        id: "q-second-device",
        prompt:
          "Has any other phone, tablet or laptop ever paired with this adapter - including one in another room? Turn its Bluetooth off completely and retry.",
        why: "Many of these adapters serve one device at a time, and a remembered device takes the link back the moment it's in range. You lose at the bike to a tablet charging upstairs. So the fault looks random: it works when your partner leaves the house. Reinstalling the app, or a new phone, brings it back. Turning Bluetooth off everywhere else takes thirty seconds and fixes most 'broken adapter' complaints.",
        kind: "swap",
        animation: "bluetooth-link",
        steps: [
          "List every device that has ever opened the app with this adapter: old phones, tablets, a partner's phone, a laptop.",
          "On each one, forget the adapter and switch Bluetooth off completely. Off, not just closing the app.",
          "Power-cycle the adapter after clearing them, then retry from the one phone you intend to use.",
          "If it connects now, switch the other devices back on one at a time to find the thief before you trust the fix.",
        ],
        tools: ["Every phone in the house"],
        answers: [
          {
            id: "cleared-fixed",
            label: "Killing another device's Bluetooth made it connect",
            meaning: "One-client adapter, two clients competing. Nothing is broken.",
            evidence: [
              { cause: "second-holder", weight: 6 },
              { cause: "adapter-fault", weight: -3 },
              { cause: "board-dead", weight: -4 },
            ],
          },
          {
            id: "shared-bike",
            label: "More than one person tunes this bike, or I have two phones",
            evidence: [
              { cause: "second-holder", weight: 4 },
              { cause: "adapter-fault", weight: 1 },
            ],
          },
          {
            id: "only-one-phone",
            label: "Exactly one phone has ever touched it",
            evidence: [
              { cause: "second-holder", weight: -4 },
              { cause: "port-wiring", weight: 3 },
              { cause: "adapter-fault", weight: 3 },
            ],
          },
          {
            id: "reinstalled",
            label: "It stopped working after I reinstalled the app or changed phones",
            evidence: [
              { cause: "second-holder", weight: 3 },
              { cause: "version-mismatch", weight: 3 },
              { cause: "phone-permission", weight: 2 },
            ],
          },
        ],
      },
      {
        id: "q-port-and-power",
        prompt:
          "Look at the physical link: is the adapter really powered, is it in the right socket, and is the cable and plug sound?",
        why: "The adapter runs off the controller's low-voltage side, so an unpowered board means a radio that never wakes - which looks the same as a dead dongle. These ports fail like every small outdoor connector: a pin backed out, corrosion bridging its neighbours, water creeping along the jacket, a socket loosened by years of unplugging. And several look-alike plugs on one loom carry different signals. Forcing the wrong one spreads the socket for good.",
        kind: "measure",
        animation: "connector-corrosion",
        steps: [
          "Confirm the bike is switched on and the display is alive before judging the adapter - no controller supply means no radio.",
          "Check which socket the adapter belongs in against your documentation or the vendor's guidance. Do not force any plug that resists.",
          "Inspect both halves of the connector: pin length and straightness, crust, dark marks, and whether the latch clicks home.",
          "Flex the cable either side of both connectors while the app searches. A connection that appears mid-flex is a broken conductor.",
          "Try a known-good adapter, or your adapter on another bike if possible. Swapping beats inspection here.",
        ],
        tools: ["Torch", "Contact cleaner", "A second adapter if you can borrow one"],
        safety:
          "Switch the bike off before you unplug or refit anything at the controller end. Several of these headers are keyed alike but not the same. Pushing a plug into a socket carrying a different signal can damage the board you are trying to diagnose.",
        answers: [
          {
            id: "no-led",
            label: "The adapter shows no sign of life at all",
            evidence: [
              { cause: "adapter-fault", weight: 4 },
              { cause: "port-wiring", weight: 4 },
              { cause: "board-dead", weight: 2 },
            ],
          },
          {
            id: "corroded",
            label: "Green or white crust, a darkened pin, or moisture inside the housing",
            evidence: [
              { cause: "port-wiring", weight: 5 },
              { cause: "adapter-fault", weight: 1 },
            ],
          },
          {
            id: "flex-found",
            label: "It connects only when I hold the cable at a certain angle",
            evidence: [
              { cause: "port-wiring", weight: 5 },
              { cause: "adapter-fault", weight: 2 },
              { cause: "board-dead", weight: -2 },
            ],
          },
          {
            id: "wrong-socket",
            label: "I'm not certain it's in the correct socket, or the plug needed persuasion",
            meaning:
              "Stop and confirm the port before continuing. Forcing similar small connectors is how a working controller gets damaged.",
            evidence: [
              { cause: "port-wiring", weight: 4 },
              { cause: "adapter-fault", weight: 2 },
            ],
            safety:
              "Do not keep trying to seat a plug that resists. Align the keying, and if it still won't go, it is the wrong socket.",
          },
          {
            id: "new-adapter",
            label: "A different adapter connects immediately",
            evidence: [
              { cause: "adapter-fault", weight: 6 },
              { cause: "board-dead", weight: -4 },
              { cause: "port-wiring", weight: -2 },
            ],
          },
          {
            id: "all-clean-powered",
            label: "Powered, correct socket, pins bright, and still nothing",
            evidence: [
              { cause: "version-mismatch", weight: 3 },
              { cause: "board-dead", weight: 3 },
              { cause: "phone-permission", weight: 2 },
              { cause: "port-wiring", weight: -2 },
            ],
          },
        ],
      },
      {
        id: "q-version-mismatch",
        prompt:
          "Check the software side: app version, adapter firmware, and whether the app recognizes the controller at all once linked.",
        why: "The link is a conversation in an agreed language, and that language changes. An app newer than the adapter's firmware, or an adapter speaking one protocol generation to a board built for another, can advertise happily and never finish the handshake. That looks like a connection fault but is a translation fault. An unknown device, blank fields, or values that never refresh all mean the app can hear the board but can't understand it.",
        kind: "spec",
        animation: "config-params",
        steps: [
          "Update the app. Then check whether your adapter's supplier has published firmware or driver guidance, and follow it exactly.",
          "Note what the app reports once linked: recognized device, unknown model, blank screen, or frozen values. Each is a different answer.",
          "Try the version the vendor recommends if the current one behaves oddly. Newest is not automatically right for older boards.",
          "Ask your seller which app and adapter they ship and support for your exact controller revision. Save the answer somewhere you'll find it.",
        ],
        tools: ["Phone", "Whatever documentation came with the controller"],
        answers: [
          {
            id: "unknown-device",
            label: "It links but reports an unknown or unrecognized device, or shows blank fields",
            evidence: [
              { cause: "version-mismatch", weight: 5 },
              { cause: "board-dead", weight: 1 },
              { cause: "port-wiring", weight: -2 },
            ],
          },
          {
            id: "values-frozen",
            label: "Screen populates once and never refreshes, even as I change something measurable",
            evidence: [
              { cause: "version-mismatch", weight: 3 },
              { cause: "port-wiring", weight: 3 },
              { cause: "adapter-fault", weight: 2 },
            ],
          },
          {
            id: "after-update",
            label: "It broke right after an app or firmware update",
            evidence: [
              { cause: "version-mismatch", weight: 5 },
              { cause: "adapter-fault", weight: 1 },
            ],
          },
          {
            id: "second-phone-works",
            label: "A different phone connects to the same adapter straight away",
            meaning:
              "The link and the board are fine; the first phone is refusing to do something it should.",
            evidence: [
              { cause: "phone-permission", weight: 5 },
              { cause: "adapter-fault", weight: 1 },
              { cause: "board-dead", weight: -4 },
            ],
          },
          {
            id: "never-recog",
            label: "Never recognized it, on any app version or phone I've tried",
            evidence: [
              { cause: "adapter-fault", weight: 3 },
              { cause: "port-wiring", weight: 3 },
              { cause: "board-dead", weight: 2 },
              { cause: "version-mismatch", weight: 2 },
            ],
          },
        ],
      },
      {
        id: "q-board-alive",
        prompt:
          "Decide whether the controller's logic is alive at all. Power up, and look for any response anywhere on the bike - display, lights, a relay click, the motor cogging when pushed.",
        why: "A programming link is the last thing a dying board loses and the first thing a sleeping one never gains. If its processor runs, something shows: a display booting, a rail rising, supply you can measure at the plug. If nothing responds anywhere while main power is present, you've stopped fixing Bluetooth - it's a power input or a failed board. A shorted output stage gives a third answer: electrically dead, mechanically locked.",
        kind: "measure",
        animation: "controller-board",
        safety:
          "Capacitors inside a controller hold a lethal charge after the battery is unplugged, and a lithium pack will happily push hundreds of amps into a slipped tool. Do not probe inside a case to settle a link problem. Once the board itself is the suspect, that is a bench job.",
        steps: [
          "Switch on and watch for any sign of life anywhere: display boot, lights, an audible click, a change in how the motor feels when you turn the wheel.",
          "Measure the low-voltage supply at the controller's own plug, if you know which pins carry it, and compare it with the pack's resting voltage.",
          "Push the bike with the power off. Free-rolling is normal; a notchy, magnetic braking feel with the phases disconnected suggests a shorted output device.",
          "Smell and look at the case: warm plastic, a burnt odour, or bulging or discolored casing means the diagnosis ended before Bluetooth began.",
        ],
        tools: ["Multimeter", "Pins that reach terminals without bridging neighbors"],
        answers: [
          {
            id: "fully-dead",
            label: "Absolutely nothing responds anywhere, and the pack measures fine at the connector",
            evidence: [
              { cause: "board-dead", weight: 5 },
              { cause: "port-wiring", weight: 1 },
              { cause: "adapter-fault", weight: -3 },
            ],
            recommendService: true,
          },
          {
            id: "locked-when-off",
            label: "The motor drags or locks when pushed, especially with the power off",
            evidence: [
              { cause: "board-dead", weight: 5 },
              { cause: "port-wiring", weight: -2 },
              { cause: "adapter-fault", weight: -3 },
            ],
            safety:
              "Unplug the battery and stop riding. A shorted output stage puts full pack voltage across one winding, which heats the motor far faster than you can feel it and can ruin a hub that was otherwise fine.",
            recommendService: true,
          },
          {
            id: "burnt-signs",
            label: "Burnt smell, discolored or bulged case, or a hot controller after a short ride",
            evidence: [
              { cause: "board-dead", weight: 5 },
              { cause: "adapter-fault", weight: -2 },
            ],
            safety:
              "Treat this as a hazard, not a repair. Don't charge or switch on a bike whose controller shows heat damage, and don't leave a damaged lithium pack unattended indoors.",
            stop: true,
            stopMessage:
              "Stop here and unplug the battery. A burnt smell, a discolored or bulged case, or a controller hot after a short ride means something inside has already failed electrically. Powering it up again risks a short that takes the wiring loom, and possibly the pack, with it. A lithium cell driven into thermal failure cannot be repaired. Leave it unplugged, on something that won't burn, not charging. Have the board and pack checked together. A controller that died this way often did so because of something upstream, and swapping only the box invites the new one to fail the same way.",
          },
          {
            id: "alive-but-blind",
            label: "The bike works normally, the display boots, but the link never establishes",
            evidence: [
              { cause: "adapter-fault", weight: 4 },
              { cause: "port-wiring", weight: 3 },
              { cause: "version-mismatch", weight: 2 },
              { cause: "board-dead", weight: -2 },
            ],
          },
          {
            id: "bike-also-odd",
            label: "The bike itself has become unreliable at the same time",
            evidence: [
              { cause: "board-dead", weight: 3 },
              { cause: "port-wiring", weight: 3 },
              { cause: "version-mismatch", weight: -1 },
            ],
            recommendService: true,
          },
        ],
      },
    ],
    causes: [
      {
        id: "phone-permission",
        name: "Phone refusing the permissions Bluetooth pairing needs",
        summary:
          "The adapter is fine and the board is fine. The phone's operating system is blocking the app before it ever reaches the bike.",
        prior: 3,
        severity: "minor",
        diyLevel: "zero-tools",
        timeEst: "2–10 min",
        costEstUsd: [0, 0],
        animation: "bluetooth-link",
        explanation:
          "Bluetooth Low Energy is odd among phone radios. On Android, scanning for nearby devices counts as a location ability, because nearby beacons can give away where you are. So an app never given that permission - or given it while location is off - sees nothing and reports \"no devices found\". That is the same message a dead adapter gives, which is why this costs people dongles. iOS asks for Bluetooth permission per app, and takes it back without telling you. The second cause is bookkeeping: the phone remembers a pairing the adapter no longer does, so the app asks for a link that isn't there and the handshake stalls. Forget the device, don't just disconnect.",
        fix: {
          steps: [
            {
              title: "Give permission, then check it at the system level",
              body: "Check the app's permission list for Bluetooth and Nearby devices. Make sure location is on for the whole phone - don't assume it from the app's own prompt. On Android, a permission given \"only this time\" is taken back when the app is force-closed. That is exactly what people do after a failed connect.",
            },
            {
              title: "Forget the pairing, don't just disconnect",
              body: "In the phone's Bluetooth settings, remove the adapter from saved devices. Close the app fully, switch Bluetooth off and back on, then start from the app. An old saved pairing is the most common reason a link that worked yesterday refuses today.",
            },
            {
              title: "Move the phone next to the adapter",
              body: "Do the first connect standing within arm's reach of the dongle, with no metal between the two. Then walk away to test range once it's connected. Pairing at range fails for reasons that have nothing to do with the fault you are chasing.",
            },
            {
              title: "Prove it with a second phone",
              body: "If another phone connects at once, the fault is in the first phone's settings and nowhere else. That one swap ends more of these diagnoses than any inspection.",
            },
          ],
          parts: [],
        },
        escalate:
          "Nothing to hand to a shop. If a second phone connects and the first never does, reinstall the app cleanly and sweep its permissions. If that fails too, it's a phone version the vendor no longer supports - a phone problem, not a bike problem.",
        relatedSymptoms: ["display-errors", "motor-dead"],
      },
      {
        id: "second-holder",
        name: "Another device already holding the adapter",
        summary:
          "Most programming adapters serve one client at a time, and a remembered phone upstairs grabs the link before you reach the bike.",
        prior: 2,
        severity: "minor",
        diyLevel: "zero-tools",
        timeEst: "5 min",
        costEstUsd: [0, 0],
        animation: "bluetooth-link",
        explanation:
          "These dongles are simple: one radio, one connection, no queue. Whatever pairs first wins. Every other phone sees \"device busy\", or a spinner that never stops. It looks random because the winner is out of sight: a tablet on a charger, a partner's phone in another room, an old handset in a drawer. Two patterns cover almost all of it: a bike more than one person tunes, and a phone upgrade or reinstall where the old device reconnects on its own in range. The takeover beats your app's retry, so you never see the rival - only the failure. The tell is a link that works when one particular phone leaves the house.",
        fix: {
          steps: [
            {
              title: "List every device that knows this adapter",
              body: "Old phones, tablets, a partner's handset, a laptop - whatever the vendor's software ever ran on. The list matters more than the settings, because the one you forget is the one that wins.",
            },
            {
              title: "Forget and disable, on all of them",
              body: "Remove the adapter from saved devices and switch Bluetooth off completely - off at the radio. Just closing the app leaves the phone reconnecting in the background.",
            },
            {
              title: "Power-cycle the adapter, then connect once",
              body: "The dongle needs to drop its stale session too. Unplug, wait for any lights to die, refit, and connect from the single phone you intend to use.",
            },
            {
              title: "Find the thief on purpose",
              body: "Once it works, switch the other devices' Bluetooth back on one at a time. If the link drops when one particular device wakes up, you've found it. Decide which phone is the tuning phone, and remove the adapter from the others for good.",
            },
          ],
          parts: [],
        },
        escalate:
          "No service needed. If you really need two phones to tune the same bike, either keep the adapter paired to one device and treat it as that rider's tool, or use a second adapter.",
        relatedSymptoms: ["power-cuts"],
      },
      {
        id: "adapter-fault",
        name: "The Bluetooth adapter itself",
        summary:
          "Cheap radios fail, and they fail in a way that looks exactly like the bike ignoring you: powered, silent, no error.",
        prior: 3,
        severity: "minor",
        diyLevel: "zero-tools",
        timeEst: "5–15 min",
        costEstUsd: [15, 45],
        animation: "bluetooth-link",
        image: {
          src: "/img/controller/ble-programming-dongle.jpg",
          alt: "Small Bluetooth programming dongle plugged into a controller's multi-pin programming socket, its status LED lit",
          caption:
            "Note whether the adapter shows any sign of life. No light means you are chasing power, not software. And check which socket it belongs in before forcing it.",
          kind: "illustrative",
        },
        explanation:
          "A BLE dongle for an e-bike is a cheap module on the controller's low-voltage rail. It sits in a small box, outdoors, often under a seat where water collects. Its failures are ordinary: a cold solder joint that works warm and opens cold, corrosion at the plug, a regulator that sags when supply dips, or a radio that stopped advertising after a bad update. The adapter is normally invisible - you plug it in and the app finds it or doesn't - so there is no gauge between you and the fault. Rule it out first: swap in another adapter, or try this one on another bike. Most adapters run off the controller's logic side, so a main connector that isn't seated gives a dead radio and a Bluetooth complaint with no Bluetooth fault.",
        fix: {
          steps: [
            {
              title: "Look for any sign of life",
              body: "Watch the adapter for a few seconds after you plug it in, with the bike switched on. A lit or blinking light means power and radio. Nothing at all moves the fault to the supply and connector, not the app.",
            },
            {
              title: "Swap before you analyze",
              body: "Try a known-good adapter on your bike, or your adapter on another bike if anyone nearby has one. Two tests and the faulty half usually names itself. This is faster than any inspection.",
            },
            {
              title: "Check its supply is real",
              body: "Confirm the display boots and the controller really is powered. If the bike is partly dead, you're looking at the wrong part of it. The radio is only as alive as the power feeding it.",
            },
            {
              title: "Inspect the interface it plugs into",
              body: "Look into the adapter's own plug for a pushed-back terminal, green crust, or a housing that has been flexed loose. Adapters fail at their connector far more often than in their silicon.",
            },
          ],
          parts: [
            {
              name: "Replacement programming adapter for your controller family",
              why: "Swapping is the test, and a spare turns a two-hour mystery into a two-minute one.",
              beforeBuying:
                "Match the adapter to the controller brand *and* the protocol generation, not just the plug shape. Several families use look-alike plugs with incompatible firmware. The seller's compatibility list is worth more than a few dollars saved.",
              search: "ebike bluetooth programming adapter controller",
              estCostUsd: [15, 45],
            },
          ],
        },
        escalate:
          "If a borrowed or replacement adapter connects instantly, your old one is finished and there's nothing to repair in it. If no adapter ever connects on this bike, move to the port and the board.",
        relatedSymptoms: ["display-errors", "motor-dead"],
      },
      {
        id: "port-wiring",
        name: "Broken programming lead, pin or socket",
        summary:
          "The data path between dongle and board is a thin, flexed, outdoor connector - and it fails the way every other outdoor connector fails.",
        prior: 3,
        severity: "moderate",
        diyLevel: "intermediate",
        timeEst: "20–60 min",
        costEstUsd: [8, 60],
        animation: "connector-corrosion",
        image: {
          src: "/img/controller/programming-loom-pin-backout.jpg",
          alt: "Multi-pin loom connector with one terminal pushed back out of its chamber so its tip sits short of the mating pin",
          caption:
            "A backed-out pin makes contact only when pressed. Wiggle the cable either side of the housing while the app tries to connect and watch for the moment it succeeds.",
          kind: "illustrative",
        },
        explanation:
          "The programming port carries low-voltage logic signals on fine wires - the worst combination for a bike: thin wire, constant flexing, water, and a plug that gets yanked. Three failures dominate. Wires broken where the cable leaves the strain relief, which is why a link that appears at one particular angle is a diagnosis, not a coincidence. Corrosion inside an unsealed header, where the deposit bridges neighbouring pins and changes what they carry. And a terminal pushed back out of its chamber, usually by probing with a pin or forcing the wrong plug, so the tip stops short and only makes contact under pressure. Behind all three: several look-alike connectors on one loom carry different signals, and forcing the wrong one spreads the socket.",
        fix: {
          steps: [
            {
              title: "Flex-test the cable while the app searches",
              body: "Hold the connectors and bend the lead gently either side of each housing. A link that appears mid-flex is a broken wire, and that is a repair, not a replacement.",
            },
            {
              title: "Confirm the socket identity before refitting",
              body: "Check which port the adapter belongs in against documentation or the vendor's guidance. If a plug needs force, it is the wrong socket - stop.",
            },
            {
              title: "Read both halves of the connector",
              body: "Pin length and straightness, crust, dark marks, whether the latch clicks. Look for a terminal sitting short in its chamber.",
              caution:
                "Work with the battery unplugged. Several headers on a controller loom look alike and carry different signals. Bridging them while powered can take the board with them.",
            },
            {
              title: "Clean, dry, protect",
              body: "Contact cleaner for the deposits. Compressed air, or a moment of drying time, for moisture. Dielectric grease on the seals, not on the contacts. Where a connector lives outdoors, resealing it is what stops the same fault coming back in three months.",
            },
            {
              title: "Re-terminate or replace the lead if a pin is short",
              body: "Re-seat a backed-out terminal with the right tool, or replace the pin. Don't pack material under it to make up the height. If the housing is spread, replace it. A loose connector will fail again and damage the pins it lands on.",
            },
          ],
          parts: [
            {
              name: "Replacement programming lead or connector set",
              why: "When the flex test or the pin check finds the fault, the lead is the cheap fix.",
              beforeBuying:
                "Match connector type, pin count and *keying*, and count the wires. A lead with fewer wires than the socket has positions is a clue it isn't the right one. Buy both halves together where you can.",
              search: "ebike controller programming connector lead multi pin",
              estCostUsd: [8, 35],
            },
            {
              name: "Contact cleaner and dielectric grease",
              why: "The fix for the corrosion case, and it stops the corrosion coming back.",
              beforeBuying: "Fast-evaporating electrical contact cleaner, not a general-purpose spray, and dielectric grease rather than petroleum-based lubricant, which swells rubber seals.",
              search: "electrical contact cleaner dielectric grease kit",
              estCostUsd: [10, 25],
            },
            {
              name: "Terminal extraction tool and spare pins",
              why: "Needed to re-seat or replace a terminal without destroying the housing.",
              beforeBuying: "These are size-specific. Identify the connector family first; a general-purpose pick crushes the latch.",
              search: "automotive terminal removal tool kit pins assorted",
              estCostUsd: [12, 30],
            },
          ],
        },
        escalate:
          "If the port's pins are sound, the cable passes a continuity test, and the adapter works on another bike, the fault is inside the controller. Have the board assessed. And if you find yourself soldering to the board instead of a connector, that needs a workbench and a hot-air station, not a roadside repair.",
        relatedSymptoms: ["display-errors", "power-cuts"],
      },
      {
        id: "version-mismatch",
        name: "App, adapter firmware and controller revision out of agreement",
        summary:
          "The link is healthy and the board is answering - in a language this app can't read. It connects and shows nothing useful.",
        prior: 2,
        severity: "moderate",
        diyLevel: "zero-tools",
        timeEst: "15–45 min",
        costEstUsd: [0, 40],
        animation: "config-params",
        explanation:
          "Programming software for these controllers moves fast and gets documented slowly. A working setup is really three pieces of software that happen to agree: the app, the firmware in the adapter, and the protocol the board answers on. If one moves ahead of the others, the signature is easy to spot. It pairs, the app says connected, then shows a blank screen, an \"unknown device\", or values that never refresh however much you change on the bike. That is the giveaway. A broken cable or dead board stays silent. A translation failure answers, and is unintelligible. Two usual triggers: an app update that drops an older board revision, and a bare controller shipped as a different revision from the listing - differences you often can't see from outside the case.",
        fix: {
          steps: [
            {
              title: "Record what you're running before changing anything",
              body: "App version, adapter model as bought, and the controller's own label - or the seller's listing - for its revision. Without that starting point you can't tell a real change from a coincidence.",
            },
            {
              title: "Read what the app says once linked",
              body: "Recognized device, unknown model, blank fields, or frozen values. Each points somewhere different, and \"connected but unreadable\" is the phrase to use when you ask the seller.",
            },
            {
              title: "Ask the seller which combination they support",
              body: "Not which app is newest - which app and adapter they ship and test against your controller revision. Save the answer somewhere permanent. It will be the same question in a year.",
            },
            {
              title: "Update deliberately, one variable at a time",
              body: "If you do update firmware, use a steady power source with the pack well charged. Use a file checked for your exact model and revision. Do no other app work at the same time. Never interrupt a write, and export your settings file first.",
              caution:
                "A firmware update cut off at the wrong moment can leave the controller unable to run at all. This is the one step here where the fix can create a worse fault. Do it carefully, or not at all.",
            },
          ],
          parts: [],
        },
        escalate:
          "If the vendor's own supported app and adapter still show the board as unknown, that is a seller and warranty matter, not a repair. Ask them before you buy anything else.",
        relatedSymptoms: ["display-errors"],
      },
      {
        id: "board-dead",
        name: "Failed controller board",
        summary:
          "The last suspect, and the only one here that can turn into a hazard. Proven by everything else being ruled out.",
        prior: 1,
        severity: "dangerous",
        diyLevel: "pro-only",
        timeEst: "Assessment 30–60 min · replacement 1–3 hr",
        costEstUsd: [90, 450],
        animation: "controller-board",
        image: {
          src: "/img/controller/blown-lowside-mosfet-board.jpg",
          alt: "Opened controller showing a blown output device with a punctured package and charred surrounding lacquer near one phase leg",
          caption:
            "A destroyed output device on one leg shorts that phase to the rail - which is why a powered-off motor suddenly feels like a locked wheel.",
          kind: "illustrative",
          wide: true,
        },
        explanation:
          "A controller is a logic section, a low-voltage supply and a power stage, and they fail differently. Logic dying means nothing boots - no display, no click - while the pack measures fine at the connector. The cause is a burnt track, a dead regulator, or water in the loom. A shorted output device is distinctive. The transistor fails switched on, so that phase is stuck to a rail, and pedaling turns the hub into a generator with one winding shorted through it. Push the bike with the power off and it drags or notches like a brake is on. Riders call that a seized motor, but the wheel is fine. Repeated overheating walks a board here: each cook wears the devices until one stops switching.",
        fix: {
          steps: [
            {
              title: "Rule the board in by elimination, not by inspection",
              body: "A proven-good adapter. A phone with the right permissions. Every other device's Bluetooth off. A port with sound pins. Only when all four check out is the board really the only suspect left.",
            },
            {
              title: "Test the mechanical signature",
              body: "With the battery unplugged, spin the wheel by hand. Free rotation is normal. Notchy, magnetic braking with the phase wires still connected points at a shorted output device. Unplug the phase leads and test again. If the drag goes away with the wires off, the motor is fine and the board isn't.",
            },
            {
              title: "Look and smell before opening anything",
              body: "Warm plastic, a burnt odour at the case, discoloration or bulging. Any of those ends the diagnostic phase.",
              caution:
                "Do not open a controller case. Capacitors inside can hold a charge that will kill you after the battery is unplugged, and a lithium pack will push hundreds of amps through a slipped tool. Board-level repair is a bench job, with discharged capacitors and the right instruments.",
            },
            {
              title: "Find the reason it died before replacing it",
              body: "Check the phase wiring for rub marks against the frame. Check the pack's voltage and current ability against the replacement's rating. Measure the throttle and brake cut-off inputs. Whatever the fault was, the new board inherits it if you don't.",
            },
            {
              title: "Match the replacement properly",
              body: "Voltage, continuous and peak current, motor type and sensor arrangement, protocol, connector pinout, and how it mounts. A unit that looks close but differs on one of these runs badly enough to get blamed for itself.",
            },
          ],
          parts: [
            {
              name: "Replacement controller matched to the drive",
              why: "Where the board is proven dead, this is the repair.",
              beforeBuying:
                "Write down the label on the old unit - voltage, current figures, model and revision - and match every one. If the old one was programmed, remember that a replacement arrives with default settings. The tuning you liked is gone unless you exported it first.",
              search: "ebike controller replacement voltage current match",
              estCostUsd: [90, 450],
            },
            {
              name: "Multimeter with DC ranges above pack voltage",
              why: "Needed to confirm power at the board, and to rule out the wiring loom before you condemn it.",
              beforeBuying: "Rated for the voltage you will measure, with leads rated for the job. Cheaper meters can be unsafe on high-voltage rails.",
              search: "digital multimeter dc high voltage cat iii",
              estCostUsd: [20, 60],
            },
          ],
        },
        escalate:
          "This is a shop job from the moment heat damage shows. Stop at once if the case is burnt, bulged or hot after a short ride: unplug the battery, leave it unplugged on something that won't burn, and don't charge it. Have the pack checked with the board. A controller that failed this way is often a sign of a battery or wiring fault, and swapping only the box invites the new one to fail the same way.",
        relatedSymptoms: ["motor-dead", "power-cuts", "wont-charge"],
      },
    ],
  },
];
