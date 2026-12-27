import type { Symptom } from "../types";

/**
 * Battery & range. Two paths: the pack collapses under load, or it never
 * reaches full charge. Both are the highest-margin diagnostics on the site
 * because the wrong answer costs a rider a $400 pack.
 */
export const batterySymptoms: Symptom[] = [
  {
    id: "range-collapse",
    slug: "ebike-dies-under-load",
    categoryId: "battery",
    title: "Shows full charge, then dies on hills or under load",
    blurb:
      "Bars read full when you stop. Hit a climb or make the motor pull hard, and the display drops to one bar or the bike cuts out. A few minutes later it works again.",
    common: true,
    say: ["battery dies fast", "battery drains fast", "losing range", "less range", "dies on hills", "dies uphill", "voltage sag", "battery drops fast", "shuts off uphill", "cuts out on hills", "bad range", "battery percentage drops", "miles per charge", "range in cold", "lasts half as long", "half the range", "battery dies early", "drains my battery", "kills my battery", "eats battery", "draining batteries", "low voltage", "bad battery", "defective battery", "weak battery", "bms cuts out", "bms trips", "battery cuts off", "dead cell", "old battery", "battery doesnt last", "not lasting", "killing my battery", "sucking the battery", "is it the battery", "battery life", "battery repair", "battery not working", "second battery not working", "dual battery", "battery dead"],
    animation: "voltage-sag",
    guideTitle: "Why your e-bike dies under load but recovers after resting",
    guideIntro:
      "Voltage sag is the most misdiagnosed e-bike fault. Riders buy a new battery, and the problem follows the bike to the new pack. The real cause was the BMS cutoff, the charger, or a controller pulling more amps than the pack can give.",
    flow: [
      "q-rest-vs-load",
      "q-recovery-time",
      "q-temperature",
      "q-charge-end-voltage",
      "q-seat-and-connector",
    ],
    questions: [
      {
        id: "q-rest-vs-load",
        prompt: "Watch the battery display while the motor works hard. What do you see?",
        why: "This tells a truly empty pack apart from one whose voltage drops when amps flow. A full pack shows full voltage until you pull current - then resistance eats some of it. Empty is gradual. Sag is instant.",
        kind: "look",
        animation: "voltage-sag",
        steps: [
          "Find a gentle climb, or prop the bike so the rear wheel hangs free.",
          "Note the bars at rest.",
          "Use full assist on the highest level for the climb, or hold the throttle with the wheel in the air.",
          "Watch the bars for the hardest 10 seconds, then again the moment you stop.",
        ],
        tools: ["Nothing - you're observing, not measuring"],
        answers: [
          {
            id: "instant-collapse",
            label: "Bars drop several steps the instant I pull hard, then bounce back when I stop",
            meaning:
              "Voltage sag. The energy is in the pack - it just can't get out fast enough.",
            evidence: [
              { cause: "cell-internal-resistance", weight: 4 },
              { cause: "weak-cell-group", weight: 2 },
              { cause: "genuinely-empty", weight: -3 },
            ],
          },
          {
            id: "gradual",
            label: "It drains smoothly and evenly, just much faster than it used to",
            meaning:
              "Energy is going somewhere other than the wheel, or the pack has lost capacity.",
            evidence: [
              { cause: "capacity-fade", weight: 3 },
              { cause: "mechanical-drag", weight: 3 },
              { cause: "phantom-draw", weight: 2 },
            ],
          },
          {
            id: "hard-cutoff",
            label: "Fine one second, completely dead - display off, no assist, no throttle",
            meaning:
              "The BMS opened the circuit. An empty pack usually warns you first.",
            evidence: [
              { cause: "bms-cutoff", weight: 4 },
              { cause: "connector-fault", weight: 3 },
              { cause: "cell-internal-resistance", weight: -1 },
            ],
          },
          {
            id: "cold-only",
            label: "Only happens in cold weather",
            evidence: [{ cause: "cold-derate", weight: 5 }],
          },
        ],
        branch: {
          "hard-cutoff": ["q-recovery-time", "q-seat-and-connector"],
          "cold-only": ["q-temperature"],
        },
      },
      {
        id: "q-recovery-time",
        prompt: "After it cuts out, how long until it works again - and what does it feel like?",
        why: "How it recovers names the cause. A BMS heat trip needs minutes to cool. A cell group rebuilding surface charge takes seconds. A loose connector works again once the shaking stops.",
        kind: "feel",
        answers: [
          {
            id: "seconds",
            label: "A few seconds, and one bar comes back",
            evidence: [
              { cause: "weak-cell-group", weight: 4 },
              { cause: "cell-internal-resistance", weight: 2 },
            ],
          },
          {
            id: "minutes-hot",
            label: "5–20 minutes, and the pack or controller is warm to the touch",
            meaning:
              "Heat is the trigger. Most BMS boards cut current above a set cell temperature and restore it as the pack cools.",
            evidence: [{ cause: "bms-cutoff", weight: 4 }],
          },
          {
            id: "jiggle",
            label: "Only when I nudge, reseat, or bump the battery in its mount",
            evidence: [{ cause: "connector-fault", weight: 5 }],
            recommendService: true,
          },
          {
            id: "never",
            label: "It stays dead until I put it back on the charger",
            evidence: [
              { cause: "bms-cutoff", weight: 2 },
              { cause: "genuinely-empty", weight: 3 },
            ],
          },
        ],
      },
      {
        id: "q-temperature",
        prompt: "How old is the pack, how full does your charger take it, and does the weather matter?",
        why: "Li-ion loses capacity and gains internal resistance as it ages, and cold makes both worse. Two years of daily use, a pack stored at 100%, and a 2°C morning all look the same on the display.",
        kind: "spec",
        animation: "battery-pack",
        steps: [
          "Read the date on the label, or guess when you first used it.",
          "Roughly count full charge cycles. A daily commuter uses about 250 a year.",
          "Feel the case after a ride: warm is normal, hot enough to avoid holding is not.",
          "Check whether your charger stops at ~42.0V (full) or ~41.0V (long-life mode) for a 36V/10S pack. That is 54.6V for 48V/13S and 58.8V for 52V/14S.",
        ],
        tools: ["Charger label or a multimeter across the charge port"],
        answers: [
          {
            id: "old-daily",
            label: "2+ years old and charged nearly every day",
            evidence: [{ cause: "capacity-fade", weight: 4 }],
          },
          {
            id: "cold",
            label: "Cold here - regularly under 10°C / 50°F",
            evidence: [{ cause: "cold-derate", weight: 4 }],
          },
          {
            id: "hot-pack",
            label: "The pack case gets very hot during a ride",
            meaning:
              "Case heat above ~45°C is a warning sign, not normal running.",
            evidence: [{ cause: "bms-cutoff", weight: 3 }],
            recommendService: true,
            stop: true,
            stopMessage:
              "Stop riding and do not charge it. A case too hot to hold means something is turning far too much power into heat: a failing cell acting as a heater, or a connection with real resistance. Both get worse every cycle, and charging a hot pack is how thermal runaway starts. Let it cool away from anything that can burn, then get the pack checked before it goes back on the bike. You can still rank the other suspects, but the hot pack is the answer.",
          },
          {
            id: "new",
            label: "Under a year old, mild climate, treated gently",
            evidence: [
              { cause: "cell-internal-resistance", weight: -3 },
              { cause: "capacity-fade", weight: -4 },
              { cause: "weak-cell-group", weight: 1 },
            ],
          },
        ],
      },
      {
        id: "q-charge-end-voltage",
        prompt: "Unplug the charger and measure the pack immediately. What does it read?",
        why: "Resting voltage is the only number that shows whether the pack is full, the charger is lying, or one cell group is dragging the rest down. A display is a charge counter with an opinion. A multimeter is a measurement.",
        kind: "measure",
        safety:
          "Probe the discharge port carefully. A metal tool bridging + and − is a dead short that can weld itself to the terminals. Use insulated probes and one hand. Never probe a pack that is hot, swollen, or hissing.",
        animation: "battery-pack",
        steps: [
          "Set a multimeter to DC volts, range above your pack voltage.",
          "Find the port polarity from the label or a polarity tester. The center pin varies by maker.",
          "Read resting voltage 2–5 minutes after unplugging.",
          "Ride until the cutout, then read again immediately and after 10 minutes of rest.",
        ],
        tools: ["Multimeter", "Insulated probes"],
        answers: [
          {
            id: "full-then-sags",
            label: "Full voltage at rest, but drops 3V+ the moment I load it",
            evidence: [{ cause: "cell-internal-resistance", weight: 5 }],
          },
          {
            id: "low-charge",
            label: "Never reaches full voltage, even after a long charge",
            meaning:
              "The charger is stopping early, or the BMS is. The pack was never full.",
            evidence: [{ cause: "genuinely-empty", weight: 4 }],
            recommendService: true,
          },
          {
            id: "recovers-high",
            label: "Rides fine, but one cell-group lead reads much lower than the others",
            safety:
              "Checking group voltages through the balance leads does not require opening the pack. If your pack does not expose balance leads, do not open it - a pack with a weak group is replaced, not repaired.",
            evidence: [{ cause: "weak-cell-group", weight: 5 }],
          },
          {
            id: "no-meter",
            label: "I don't have a multimeter or don't want to probe a lithium pack",
            meaning:
              "That is fine. Skip it - what you noticed above usually ranks the causes.",
            evidence: [],
          },
        ],
      },
      {
        id: "q-seat-and-connector",
        prompt: "With the bike off, look at how the battery sits and at its contact pins.",
        why: "A blackout that comes and goes with touch is a connection problem until proven otherwise. A half-made high-current connection keeps corroding as it arcs. This 5-minute check can catch a dangerous fault.",
        kind: "look",
        animation: "connector-corrosion",
        steps: [
          "Power off, remove the key, then lift the battery out and look at both halves of the connector.",
          "Check pin length and straightness. A pin shorter than its neighbors has been arcing.",
          "Look for dark soot, green/white crust, or melted plastic around any pin.",
          "Refit it and feel for the click. Wiggle it hard - the pack should not move in the cradle.",
          "Check the lock or key switch is not worn enough to break contact.",
        ],
        answers: [
          {
            id: "dirty",
            label: "Pins are dark, crusty, or discolored",
            evidence: [{ cause: "connector-fault", weight: 5 }],
          },
          {
            id: "loose",
            label: "The pack shifts in the cradle or the lock feels sloppy",
            evidence: [{ cause: "connector-fault", weight: 4 }],
          },
          {
            id: "clean",
            label: "Pins are bright and the pack is rock solid",
            evidence: [
              { cause: "connector-fault", weight: -4 },
              { cause: "bms-cutoff", weight: 2 },
            ],
          },
        ],
      },
    ],
    causes: [
      {
        id: "cell-internal-resistance",
        name: "Old cells with high internal resistance",
        summary:
          "The pack holds energy but can't deliver it. Voltage collapses when the motor asks for amps.",
        prior: 3,
        severity: "moderate",
        diyLevel: "pro-only",
        timeEst: "Diagnosis 30 min · replacement 1–2 weeks",
        costEstUsd: [180, 600],
        animation: "voltage-sag",
        explanation:
          "A fresh cell might sit at 20–30 mΩ of internal resistance. After a few hundred cycles it climbs past 80 mΩ - faster with fast charging, heat, or storage at 100%. A 15 A draw across a 10S pack whose resistance tripled then loses several volts at the terminals. The BMS reads terminal voltage, not stored charge, so it calls the pack empty and shuts down. Stop, and the losses vanish: voltage returns and the display shows two bars. Nothing was refilled - the meter was lying about *available* energy. Capacity fade and resistance rise usually come together, but the resistance rise is what you notice under load, and the fade is what shows up as shorter range.",
        fix: {
          steps: [
            {
              title: "Prove it before spending money",
              body: "Charge to full, rest 10 minutes, note the voltage. Ride the same hard climb and note the voltage at cutout. A drop over about 0.25 V per series cell that recovers within a minute means high internal resistance.",
            },
            {
              title: "Rule out the cheap impostors",
              body: "Check that the charger reaches full voltage, that the pack is warm (above 15°C) for the test, and that tire pressure and brake drag are right. Those three cause a surprising share of 'my battery died' calls.",
            },
            {
              title: "Replace the pack",
              body: "A pack with high internal resistance has cells that are past their useful life. The pack is replaced with a new one, or recycled if the cells are no longer safe to use. Packs are not opened and rebuilt - the energy stored inside is too dangerous to work on without specialized equipment and training.",
            },
          ],
          parts: [
            {
              name: "Kit battery (drop-in replacement)",
              why: "Faster, and often better value than an OEM pack, if your frame takes a standard kit.",
              beforeBuying:
                "Match voltage, connector (often XT60 or Anderson SB), size, and BMS continuous and peak amps to your controller's draw.",
              search: "ebike kit battery XT60 48V 13Ah",
              estCostUsd: [250, 600],
            },
          ],
        },
        escalate:
          "A pack with high internal resistance needs replacement, not repair. Opening a sealed pack means handling energy that can dump hundreds of amps into a short. Send it to a recycler or replace it with a new pack.",
        relatedSymptoms: ["wont-charge"],
      },
      {
        id: "weak-cell-group",
        name: "One weak cell group dragging the whole pack down",
        summary:
          "A series string is only as strong as its weakest group. That group hits cutoff first and takes the pack with it.",
        prior: 2,
        severity: "serious",
        diyLevel: "pro-only",
        timeEst: "Diagnosis 1 hr · replacement 1–2 weeks",
        costEstUsd: [150, 500],
        animation: "battery-pack",
        explanation:
          "A pack is parallel groups wired in series, and the same current flows through all of them. If group 4 has one high-resistance or worn cell, its voltage dives twice as deep as the others under load. The BMS protects each group, so when that one drops past the low-voltage limit it cuts the whole pack - though groups 1, 2, 3, and 5 still hold charge. On charge, the weak group hits the top limit first, so the BMS stops early and the pack never fills. That is why one fault reads as both 'the charger stopped too soon' and 'the bike died too soon'.",
        fix: {
          steps: [
            {
              title: "Get group-level readings",
              body: "With the balance leads reachable, note every group voltage at rest, at full charge, and after a hard discharge. A spread over ~50 mV at rest after a long charge is an imbalance the BMS cannot fix - a weak group, not drift.",
            },
            {
              title: "Confirm with a load test",
              body: "Discharge at a steady 10 A and watch which group falls fastest. The one that sags hardest while the pack still looks healthy is the culprit - 'needs new cells', not 'needs balancing'.",
            },
            {
              title: "Replace the pack",
              body: "A pack with a weak cell group is replaced with a new one. Individual cell groups are not swapped inside a sealed pack - the energy stored inside is too dangerous, and mixing cell ages in a series string causes the new group to overwork and fail quickly.",
              caution:
                "Never mix cell ages, brands, or capacities in one series string. It is the most common reason a repair comes back broken.",
            },
          ],
          parts: [
            {
              name: "Replacement pack (matched cells from factory)",
              why: "A new pack has matched cells from the same production batch, not a mix of old and new.",
              beforeBuying: "Match voltage, connector, physical fit, and BMS continuous and peak amps to your controller's draw.",
              search: "ebike replacement battery same voltage connector high discharge",
              estCostUsd: [250, 600],
            },
          ],
        },
        escalate:
          "A pack with a weak cell group needs replacement, not repair. Opening a sealed pack to swap cells is dangerous without specialized equipment and training. Send it to a recycler.",
        relatedSymptoms: ["wont-charge"],
      },
      {
        id: "bms-cutoff",
        name: "BMS cutting out on current or temperature",
        summary:
          "The cells are fine. The protection board is doing its job - maybe because something else on the bike is asking for too much.",
        prior: 2,
        severity: "moderate",
        diyLevel: "intermediate",
        timeEst: "Diagnosis 1–2 hr · fix varies",
        costEstUsd: [60, 220],
        animation: "thermal",
        explanation:
          "The protection board sits between your pack and the bike. It stops over-discharge, over-charge, and over-current. Every trip looks like 'the bike randomly died'. Continuous and peak limits differ: a board rated 15 A continuous may take 25 A for a few seconds - exactly how long a hard climb lasts. If a controller pulls more than the pack is built for, or a phase wire is partly shorted, the BMS is the breaker that trips. Heat lowers those limits further, which is why the same hill cuts out in July and not April.",
        fix: {
          steps: [
            {
              title: "Work out what trips it",
              body: "Note what you were doing at each cutoff: assist level, slope, speed, air temperature, time into the ride. Cutoffs only on climbs mean current limits. Cutoffs late in a hot ride mean heat.",
            },
            {
              title: "Measure actual draw",
              body: "A clamp meter on one DC lead shows whether the system pulls more than the BMS continuous rating. If it does, the BMS is innocent - the controller, motor, or a chafed phase wire is the fault.",
            },
            {
              title: "Improve the pack's cooling",
              body: "Take off any sleeve trapped against the case and keep the vent path clear. Never charge straight after a hard ride - let the pack cool first.",
            },
            {
              title: "Fix the overdraw, not the BMS",
              body: "If the controller is pulling more than the pack is rated for, the fix is a lower-current controller tune, a different motor, or fixing a chafed phase wire. The BMS is doing its job by tripping. A pack whose BMS has failed internally is replaced, not opened.",
              caution:
                "A bigger BMS that stops the trips without fixing the overdraw just removes the safety net.",
            },
          ],
          parts: [
            {
              name: "DC clamp meter",
              why: "Answers 'is my controller really pulling too much' without cutting anything.",
              search: "DC clamp meter 400A trms",
              estCostUsd: [45, 130],
            },
            {
              name: "Replacement pack if BMS has failed",
              why: "A BMS that has failed internally means the pack is replaced, not opened.",
              beforeBuying: "Match voltage, connector, physical fit, and BMS continuous and peak amps to your controller's draw.",
              search: "ebike replacement battery same voltage connector high discharge",
              estCostUsd: [250, 600],
            },
          ],
        },
        escalate:
          "If the pack trips and will not reset, or the case is warm while the bike is off, stop using it and get it checked. A board that shut down for good was asked to survive something it should not have. The pack is replaced, not repaired internally.",
      },
      {
        id: "capacity-fade",
        name: "Real capacity fade",
        summary:
          "The pack has lost stored energy. It drains evenly and fast instead of collapsing under load.",
        prior: 2,
        severity: "minor",
        diyLevel: "basic",
        timeEst: "Diagnosis 1 hr · replacement when it annoys you",
        costEstUsd: [0, 600],
        animation: "battery-pack",
        explanation:
          "Fade and resistance rise are cousins, not the same fault. Fade is lost usable amp-hours: the lithium and the graphite that holds it are permanently reduced, so the discharge curve is shorter but still smooth. You feel it as range that dropped bit by bit over months, the same in any weather, with no drama on a climb. Resistance rise feels different - full bars, then a cliff under load. Most older packs have both. Fade alone is a comfort and budget choice; a sagging pack may still hold plenty of energy and only need the right charger, a cooler working range, or a lower-current controller.",
        fix: {
          steps: [
            {
              title: "Measure real capacity once",
              body: "Charge to full, rest 10 minutes, ride a flat loop at one steady assist level inside one bar band, and log the distance. Repeat monthly. Two clean numbers beat a hundred impressions; a steady downward line over a year is normal aging, not a fault.",
            },
            {
              title: "Decide whether it's worth acting on",
              body: "A pack at 70% of rated capacity that still covers your trips is not broken. Replacing it is a comfort purchase - say so before you spend.",
            },
          ],
          parts: [
            {
              name: "Replacement pack",
              why: "The only way to get back the amp-hours the pack has lost. No charger or controller can put them back.",
              beforeBuying:
                "Check your frame's mounting and connector first. Also see whether a second, smaller pack charged at work is cheaper than one big one.",
              search: "ebike replacement battery pack 48V mounted",
              estCostUsd: [250, 700],
            },
          ],
        },
        escalate:
          "No rush. A faded pack is a budget choice, not a safety one - unless it also swells, gets hot at rest, or smells. Then stop and treat it as a fault.",
        relatedSymptoms: ["wont-charge"],
      },
      {
        id: "connector-fault",
        name: "Poor battery connection or worn lock",
        summary:
          "A high-current joint that is not fully made. The circuit opens with vibration or heat, then closes again.",
        prior: 2,
        severity: "serious",
        diyLevel: "basic",
        timeEst: "20 min",
        costEstUsd: [10, 120],
        animation: "connector-corrosion",
        explanation:
          "Everything between your pack and the controller is a connection until it becomes a part. A half-made connection acts just like a dying battery: it delivers until the load asks for more, then arcs, heats, and opens. The tell is that the fault answers to touch - a curb, a reseat, a wiggle of the pack in its cradle. A short or pushed-back pin carries less than its neighbors, overheats, and slowly works itself out. Worn key switches and locking cams let the pack move a hair, and that movement destroys a high-current connector.",
        fix: {
          steps: [
            {
              title: "Clean and inspect under good light",
              body: "Take the pack off and look at both halves. A pin shorter than its neighbors, a dark ring around a contact, or melted or discolored plastic means the connector is the fault, not the battery.",
            },
            {
              title: "Restore the contact",
              body: "Contact cleaner, a fiberglass pen for heavy oxide, then push it firmly home. The pack should not move once locked, and the key should not wobble.",
            },
            {
              title: "Replace what's damaged",
              body: "A pushed-back pin can sometimes be re-pinned. A burnt connector should be cut out and replaced, not cleaned. Match the amp rating, not just the shape.",
              caution:
                "Never trim a burnt pin and put it back. The contact area carries the current, and you have just made it smaller.",
            },
          ],
          parts: [
            {
              name: "High-current connector set (XT60 / Anderson SB style)",
              why: "Cheap, and the real fix once the old pair shows arcing.",
              beforeBuying:
                "Match housing, polarity, and wire gauge to your draw. A connector that fits but has the wrong plating or gauge will fail again in the same place.",
              search: "XT60 connector set 12AWG molded ebike battery",
              estCostUsd: [8, 25],
            },
            {
              name: "Battery mounting/lock kit or shim",
              why: "Stops the tiny movement that re-corrodes a clean connector within weeks.",
              beforeBuying: "Frame-specific; check whether the cradle itself is worn before buying hardware for it.",
              search: "ebike battery mount lock cradle replacement",
              estCostUsd: [15, 70],
            },
          ],
        },
        escalate:
          "If the connector or the pack's terminal block is visibly melted, have a professional repair it. A re-crimped high-current joint that fails later is a fire, not an annoyance.",
      },
      {
        id: "cold-derate",
        name: "Cold-weather capacity and voltage loss",
        summary:
          "Your battery is fine. Lithium just moves ions slowly at 0°C, and the numbers drop fast below that.",
        prior: 1,
        severity: "minor",
        diyLevel: "basic",
        timeEst: "Immediate - behavior change",
        costEstUsd: [0, 60],
        animation: "battery-pack",
        explanation:
          "Two things happen in the cold, and riders mix them up. First, capacity falls: the electrolyte conducts worse and resistance climbs, so a pack rated 13 Ah may only give 8–9 Ah near freezing. Second, the higher resistance causes the voltage sag that triggers early cutoff, so the bike dies while energy remains. The first is temporary physics; the second is why an old pack collapses in winter when it was fine in autumn. **Discharging** in the cold costs capacity you get back on warming, but **charging** below 0°C plates metallic lithium onto the anode - permanent damage and a dendrite risk. Warm the pack before you plug it in.",
        fix: {
          steps: [
            {
              title: "Charge indoors, at temperature",
              body: "Bring the pack inside for 30–60 minutes before charging. It is the best winter habit, and it protects the cells, not just your range.",
            },
            {
              title: "Insulate, but don't heat blindly",
              body: "A neoprene sleeve slows heat loss and buys real range. Never wrap a pack so tightly that heat from a fault cannot escape, and never put an unregulated heater against the case.",
            },
            {
              title: "Re-plan the ride",
              body: "Plan for 25–40% less range below 5°C / 41°F. Use a lower assist level on the way out, so the return trip - when the pack is colder and lower - still has margin.",
            },
          ],
          parts: [
            {
              name: "Neoprene battery sleeve",
              why: "Cheap, reversible, and it keeps the pack warm during a ride.",
              beforeBuying: "Measure the case; sleeves are frame- and pack-shape specific.",
              search: "neoprene ebike battery sleeve cover",
              estCostUsd: [12, 30],
            },
            {
              name: "Thermistor-safe heating pad (advanced)",
              why: "Only for a controlled, temperature-limited warm-up circuit. Not for a heating wire strapped on by hand.",
              beforeBuying: "Understand that uncontrolled heating of a lithium pack is a fire risk.",
              search: "battery heating pad lithium safe thermistor",
              estCostUsd: [20, 60],
            },
          ],
        },
      },
      {
        id: "mechanical-drag",
        name: "Something else is eating your watts",
        summary:
          "Brake rub, soft tires, and a dry drivetrain can cost 15–30% of your range and look exactly like a failing battery.",
        prior: 2,
        severity: "minor",
        diyLevel: "basic",
        timeEst: "20 min",
        costEstUsd: [0, 40],
        animation: "rotor-rub",
        explanation:
          "Rolling resistance grows with tire flex, so a road tire at 45 psi instead of its rated 70 psi really changes amp draw. Cargo bikes and fat tires make it worse. A disc rubbing a pad burns steady energy as heat, and glazed pads grab and drag. Riders buy a $400 pack and the new one 'dies just as fast', because the drag stayed with the frame.",
        fix: {
          steps: [
            {
              title: "The spin test",
              body: "Lift each wheel and give it a firm spin. It should turn many times and coast down slowly and quietly. Anything that stops fast or ticks is your answer.",
            },
            {
              title: "Pressure, then drivetrain",
              body: "Pump the tires to the sidewall range for your load. Then clean the chain and add a dry or wet lube for your weather - not more oil on grit.",
            },
          ],
          parts: [
            {
              name: "Pressure gauge rated for your tire volume",
              why: "Pump gauges on small valves read high. A proper gauge ends the guessing.",
              search: "bicycle tire pressure gauge digital",
              estCostUsd: [10, 25],
            },
            {
              name: "E-bike-specific chain lube",
              why: "Higher torque throws light oil off faster. A wax or e-bike lube lasts longer and picks up less grit.",
              search: "ebike chain lube wax dry",
              estCostUsd: [10, 22],
            },
          ],
        },
      },
      {
        id: "phantom-draw",
        name: "Battery drain while parked",
        summary:
          "The pack is fine - it's just being used by something you forgot was switched on.",
        prior: 1,
        severity: "minor",
        diyLevel: "basic",
        timeEst: "1 hr",
        costEstUsd: [0, 35],
        animation: "circuit-flow",
        explanation:
          "Displays, USB ports, alarms and trackers, lights on an always-live rail, even a half-pressed brake lever - they keep drawing milliamps to amps the whole time. A 100 mA standby drain sounds small until you do the sum: 2.4 Ah a day, about 12 Ah over a work week parked, enough for the controller's undervoltage lockout to trip on Saturday's first hill. Cold also speeds up self-discharge in an old pack, which muddies the diagnosis.",
        fix: {
          steps: [
            {
              title: "Measure standby current",
              body: "With the bike off, put a multimeter in series on the negative lead (or a DC clamp on one wire). Anything above a few tens of milliamps once everything is asleep is worth chasing.",
              caution:
                "Never put the probes across the pack terminals to measure current. That is a meter straight across a battery. Start on the lowest range with a fused lead.",
            },
            {
              title: "Pull accessories one at a time",
              body: "Unplug USB loads, lights, the tracker, and any aftermarket switch one at a time until the draw drops. Ten minutes finds it.",
            },
            {
              title: "Store at 40–60% for more than a couple of weeks",
              body: "Storing at full charge ages the pack and adds self-discharge. About 3.8 V per cell is the parking spot.",
            },
          ],
          parts: [
            {
              name: "Battery cutoff switch / key isolator",
              why: "Opens the discharge rail for storage, killing every standby path at once.",
              search: "ebike battery cutoff switch isolator",
              estCostUsd: [8, 22],
            },
          ],
        },
      },
      {
        id: "genuinely-empty",
        name: "The charger isn't actually finishing the charge",
        summary:
          "A green light is not proof of a full pack. A charger that stops early leaves 20–40% unused.",
        prior: 1,
        severity: "moderate",
        diyLevel: "basic",
        timeEst: "10 min",
        costEstUsd: [40, 140],
        animation: "circuit-flow",
        explanation:
          "A switch-mode charger finishes in constant-voltage mode: current tapers and the light turns green once it drops below a set point. As chargers age, their capacitors drift and that point comes early. Or the BMS stops the charge to balance the cells, and the light says full while the pack sits 3 V low. Some chargers are set to a 'long life' stop (about 41.0 V for a 10S pack), trading roughly 10% capacity for lifespan. Check which you own before blaming the battery.",
        fix: {
          steps: [
            {
              title: "Read the charger label and the port voltage",
              body: "Compare the printed output voltage with what you measure at the port 5 minutes after green. A charger marked 42.0 V that tops out at 40.5 V is finished.",
            },
            {
              title: "Leave it plugged in after green",
              body: "An extra hour lets the BMS finish balancing. If the display reads higher on the next ride, the pack was just unbalanced.",
            },
            {
              title: "Check the charge port, not just the charger",
              body: "A worn charge inlet or a loose DC jack can cut the charge short without any sign. Look for heat marks.",
            },
          ],
          parts: [
            {
              name: "Replacement smart charger",
              why: "Gives back proper constant-current and constant-voltage charging and, on a good unit, an accurate stop and balancing stage.",
              beforeBuying:
                "Voltage and chemistry must match exactly. A wrong-voltage charger is a fire, not a downgrade. Check plug polarity and the barrel size.",
              search: "ebike smart charger 42V 2A balance connector",
              estCostUsd: [35, 90],
            },
          ],
        },
      },
    ],
  },

  {
    id: "wont-charge",
    slug: "ebike-battery-wont-charge",
    categoryId: "battery",
    title: "Charger light stays red, or the battery won't take a charge",
    blurb:
      "You plug in and nothing happens, the charger flashes, or it goes green in under a minute with the pack still low.",
    common: true,
    say: ["battery not charging", "wont charge", "charger light green", "charger stays green", "charger stays red", "charger not working", "charge port", "charging port", "stops charging early", "charger no light", "wont take a charge", "wont hold a charge", "charging problem", "charging issue", "charger issue", "charge problem", "stops charging", "takes forever to charge", "charges slowly", "bms wont charge", "bms problem", "charger gets hot", "charger wont turn on", "battery problem", "battery issue", "charger"],
    animation: "circuit-flow",
    guideTitle: "E-bike battery won't charge: the red-light / green-light split",
    guideIntro:
      "Almost every no-charge fault is one of four things: a dead charger, a BMS protecting itself, a broken charge port, or a pack drained below the board's recovery point. Test them in order - the last one is dangerous to force.",
    flow: ["q-led-behavior", "q-port-and-cord", "q-deep-discharge", "q-temperature-gate"],
    questions: [
      {
        id: "q-led-behavior",
        prompt: "Plug it in and watch the charger brick. What do the lights do?",
        why: "The charger's light shows whether the fault is outside the pack (dead charger, short detected) or inside it (BMS refusing current). One look halves the possibilities, which is why I ask before touching a multimeter.",
        kind: "look",
        animation: "circuit-flow",
        steps: [
          "Plug the charger into the wall first, then into the pack. Watch the light at each step.",
          "See whether red shows with the pack unplugged. That tells you the charger is alive.",
          "Feel the brick after 10 minutes. Warm means it is working; stone cold with red means it is not.",
        ],
        answers: [
          {
            id: "no-light",
            label: "No light at all, even unplugged from the battery",
            evidence: [{ cause: "charger-failed", weight: 5 }],
          },
          {
            id: "red-green-fast",
            label: "Goes green almost immediately with the pack still low",
            evidence: [
              { cause: "bms-refusing", weight: 4 },
              { cause: "deep-discharge", weight: 4 },
            ],
          },
          {
            id: "red-flashing",
            label: "Red light flashing or blinking, sometimes with a beep",
            evidence: [
              { cause: "port-fault", weight: 3 },
              { cause: "short-or-wiring", weight: 4 },
            ],
          },
          {
            id: "solid-red-forever",
            label: "Solid red forever, pack never gains voltage",
            evidence: [
              { cause: "bms-refusing", weight: 3 },
              { cause: "cold-gate", weight: 3 },
              { cause: "charger-weak", weight: 3 },
            ],
          },
        ],
      },
      {
        id: "q-port-and-cord",
        prompt: "Look at the charge port on the pack and at both ends of the cord.",
        why: "Charge inlets take the abuse: yanked cables, water, grit, plugs forced in at an angle. Resistance there makes the charger see an open or short circuit, so it shuts down - and the light makes it look like a battery problem.",
        kind: "look",
        animation: "connector-corrosion",
        safety:
          "If you find melted plastic or a burnt smell, unplug it and stop. Do not try again. A charge port that has been running hot is on its way to a fire.",
        steps: [
          "Shine a light into the inlet. Look for bent pins, green crust, or a blackened contact.",
          "Wiggle the plug at the pack and at the brick while watching the LED for flicker.",
          "Check the barrel/connector for a loose center pin and the cord for kinks or chew marks.",
          "Try a socket you know works. A switched or faulty wall socket fools people more often than chargers do.",
        ],
        answers: [
          {
            id: "corroded",
            label: "Crust, moisture, or dark marks inside the inlet",
            evidence: [{ cause: "port-fault", weight: 5 }],
          },
          {
            id: "flicker",
            label: "LED flickers or changes when I move the plug",
            evidence: [
              { cause: "port-fault", weight: 4 },
              { cause: "charger-failed", weight: 2 },
            ],
          },
          {
            id: "clean-port",
            label: "Port and cords look perfect",
            evidence: [
              { cause: "port-fault", weight: -4 },
              { cause: "bms-refusing", weight: 2 },
            ],
          },
        ],
      },
      {
        id: "q-deep-discharge",
        prompt: "How long has the pack sat, and does it still light the display?",
        why: "Lithium self-discharges. Leave a pack at low charge for months and one group can fall below the BMS protection limit. The board then opens the charge path so it cannot push current into a damaged cell. A green light means the board is refusing, not the pack accepting.",
        kind: "spec",
        answers: [
          {
            id: "months",
            label: "Sat unused for a month or more, and the display is totally dead",
            meaning:
              "Probably deep-discharged. Do not keep charging it. A pack below the protection limit needs a supervised recovery, or recycling.",
            evidence: [{ cause: "deep-discharge", weight: 5 }],
            stop: true,
            stopMessage:
              "Stop here. A pack below its BMS protection limit is already damaged at the cell level, and forcing current into worn lithium is how pack fires start. Some shops can revive it with a controlled, current-limited pre-charge while watching every group voltage; others must recycle it. Take it to a professional or a recycler. Never leave it charging unattended while you try.",
          },
          {
            id: "recent",
            label: "Used it recently and it still shows charge on the display",
            evidence: [{ cause: "deep-discharge", weight: -4 }],
          },
        ],
      },
      {
        id: "q-temperature-gate",
        prompt: "What temperature is the pack, and where are you charging it?",
        why: "Most good BMS boards control charging by temperature: they refuse below ~0°C to avoid lithium plating, and taper or refuse above ~45–60°C after a hard ride. A pack that 'won't charge' in a January garage is often the protection working as designed.",
        kind: "spec",
        animation: "thermal",
        answers: [
          {
            id: "freezing",
            label: "Garage or outdoors and near/below freezing",
            evidence: [{ cause: "cold-gate", weight: 5 }],
          },
          {
            id: "just-rode",
            label: "Straight off a long, hard ride and the case is hot",
            evidence: [{ cause: "thermal-gate", weight: 4 }],
          },
          {
            id: "room",
            label: "Room temperature, been resting for hours",
            evidence: [
              { cause: "cold-gate", weight: -4 },
              { cause: "thermal-gate", weight: -3 },
              { cause: "charger-weak", weight: 2 },
            ],
          },
        ],
      },
    ],
    causes: [
      {
        id: "charger-failed",
        name: "Failed or wrong charger",
        summary: "No output, or output that collapses the instant the pack asks for current.",
        prior: 3,
        severity: "minor",
        diyLevel: "basic",
        timeEst: "10 min",
        costEstUsd: [35, 90],
        animation: "circuit-flow",
        explanation:
          "Switch-mode chargers fail predictably. A main capacitor ages and the current limit drifts, or a rectifier dies and there is no output at all. A charger that shows 42 V with nothing connected but drops to 35 V the moment it meets a low pack goes green at once and never charges - so test a charger *loaded*. Also check the obvious: some have a fan that stalls, and the board shuts down from heat after a few minutes.",
        fix: {
          steps: [
            {
              title: "Test it loaded",
              body: "Measure the output voltage at the plug with the pack connected. If it sags far below the label, the charger is finished.",
            },
            {
              title: "Listen and feel",
              body: "A fan that does not spin, a whine that comes and goes, or a brick that stays cold while showing red all point inside the charger.",
            },
          ],
          parts: [
            {
              name: "Correct-voltage smart charger",
              why: "The whole fix. Buy one that stops accurately so balancing can finish.",
              beforeBuying:
                "Match series count and chemistry exactly: 36 V/10S → 42.0 V, 48 V/13S → 54.6 V, 52 V/14S → 58.8 V. Never use a higher voltage, and check connector polarity.",
              search: "ebike charger 48V 2A smart balance lead",
              estCostUsd: [35, 90],
            },
          ],
        },
      },
      {
        id: "charger-weak",
        name: "Charger undersized or aging",
        summary: "It works - just too slowly or too weakly to reach full, which reads as a fault.",
        prior: 2,
        severity: "cosmetic",
        diyLevel: "basic",
        timeEst: "10 min",
        costEstUsd: [35, 120],
        animation: "circuit-flow",
        explanation:
          "A 2 A charger on a 20 Ah pack takes ten hours to finish the taper stage. If you unplug after a night, you keep stopping at 85–90%, and the lost range looks like battery decay. Cheap chargers often deliver less than their rated current, and after years the current limit drifts down.",
        fix: {
          steps: [
            {
              title: "Time a full charge",
              body: "From low to green, then leave it another hour. If the next ride goes noticeably further, your charging window was the problem.",
            },
          ],
          parts: [
            {
              name: "Higher-amperage charger",
              why: "Cuts the taper time a lot - if your pack's BMS and cells can take the faster rate.",
              beforeBuying:
                "Check the maker's maximum charge current. Charging above it wears the cells and, on a marginal pack, is a safety risk.",
              search: "ebike fast charger 48V 5A",
              estCostUsd: [60, 120],
            },
          ],
        },
      },
      {
        id: "bms-refusing",
        name: "BMS blocking the charge path",
        summary: "The board has opened the charge MOSFET. From outside it looks just like a dead charger.",
        prior: 2,
        severity: "serious",
        diyLevel: "pro-only",
        timeEst: "1–3 hr diagnosis",
        costEstUsd: [25, 500],
        animation: "thermal",
        explanation:
          "Charge current flows through the same MOSFETs as discharge current, so a protection event on the discharge side can leave the board fully closed. The pack then looks like an open circuit, and the charger says 'done' within seconds. Common triggers: a group went over-voltage on the last charge, a temperature sensor has come loose and now reads a value that makes no sense, or a balancer lead has worked out of its pin.",
        fix: {
          steps: [
            {
              title: "Check the temperature sensor first",
              body: "A loose or damaged NTC thermistor is an often-missed cause. Many boards read an open sensor as 'too hot' and refuse both charge and discharge.",
            },
            {
              title: "Look for a reset",
              body: "Some packs have a reset button on the BMS, or wake up after you cycle the main switch. Read the documentation instead of guessing.",
            },
            {
              title: "Replace the pack if it will not reset",
              body: "If all groups sit in a healthy range but the board won't close, the BMS has failed and the pack is replaced. A pack that refuses to charge and has a suspect group voltage should not be charged again and again - send it to a recycler.",
            },
          ],
          parts: [
            {
              name: "Replacement pack",
              why: "A BMS that has failed internally means the pack is replaced, not opened.",
              beforeBuying: "Match voltage, connector, physical fit, and BMS continuous and peak amps to your controller's draw.",
              search: "ebike replacement battery same voltage connector high discharge",
              estCostUsd: [250, 600],
            },
          ],
        },
        escalate:
          "A pack that refuses to charge and has a suspect group voltage should not be charged again and again by someone untrained. Replace it or send it to a recycler.",
      },
      {
        id: "port-fault",
        name: "Damaged charge port or wiring",
        summary: "The electricity is fine; the connection isn't.",
        prior: 2,
        severity: "moderate",
        diyLevel: "intermediate",
        timeEst: "30–90 min",
        costEstUsd: [10, 60],
        animation: "connector-corrosion",
        explanation:
          "Charge inlets are soldered or crimped to the pack's internal bus with short, stiff leads - exactly the shape that cracks when a cable is yanked sideways. Corrosion from a wet port raises contact resistance, which shows as heat and a charger that stops early. A port can also pass a visual check and still have a lifted solder pad inside.",
        fix: {
          steps: [
            {
              title: "Clean and dry",
              body: "Contact cleaner and a soft brush, then compressed air. If water got in, let it dry completely before charging.",
            },
            {
              title: "Replace the port if damaged",
              body: "A charge port that is cracked, melted, or has broken solder joints means the pack is replaced. The port is soldered to the pack's internal bus, and repairing it requires opening the sealed pack - which is not safe without specialized equipment.",
              caution:
                "Do not attempt to open a sealed pack to repair a charge port. The energy stored inside can cause a fire or explosion if shorted.",
            },
          ],
          parts: [
            {
              name: "Replacement pack if port is damaged",
              why: "A damaged charge port means the pack is replaced, not opened.",
              beforeBuying: "Match voltage, connector, physical fit, and BMS continuous and peak amps to your controller's draw.",
              search: "ebike replacement battery same voltage connector high discharge",
              estCostUsd: [250, 600],
            },
            {
              name: "Contact cleaner + dielectric brush",
              why: "The first thing to try, and useful on every other connector on the bike.",
              search: "electrical contact cleaner safe for plastics",
              estCostUsd: [8, 18],
            },
          ],
        },
      },
      {
        id: "short-or-wiring",
        name: "Damaged charge lead or a short the charger detects",
        summary:
          "The charger is shutting down on purpose. The cable or port is showing a fault, not a normal load.",
        prior: 1,
        severity: "dangerous",
        diyLevel: "intermediate",
        timeEst: "30–60 min",
        costEstUsd: [10, 90],
        animation: "connector-corrosion",
        explanation:
          "A blinking charger light usually means the brick's own protection has tripped: over-current, short circuit, or reversed polarity at the plug. The usual cause is a charge cord with a broken inner wire that now and then touches the other one, an inlet that took water, or a plug forced in at an angle so its pins bridge. Here, trying again and again is the wrong instinct - every attempt pushes current through a defect that is heating something you cannot see.",
        fix: {
          steps: [
            {
              title: "Isolate which side is at fault",
              body: "Plug the charger into the wall with the pack disconnected. A steady red light with no load means the brick is fine and the fault is further on: the cord, the port, or the pack's charge path.",
            },
            {
              title: "Continuity-check the cord",
              body: "Bend the cable along its length while measuring continuity on each wire. A reading that drops out only when bent is the answer. That cord belongs in the bin, not taped up.",
              caution:
                "Do not probe both terminals of the plug at once on a live charger, and do not bridge anything with a metal tool.",
            },
            {
              title: "Dry and inspect the inlet",
              body: "After washing or riding in heavy rain, let the port dry fully. Then look for moisture, debris, or a pin pushed back in its housing.",
            },
          ],
          parts: [
            {
              name: "Replacement charge lead / charger assembly",
              why: "Cords are rarely safe to repair at these currents, and the brick and cable usually age together.",
              beforeBuying:
                "Match output voltage and connector polarity exactly. A higher-voltage charger will destroy the pack, not charge it faster.",
              search: "ebike charger with replaceable cable output voltage match",
              estCostUsd: [35, 90],
            },
            {
              name: "Inline fuse and holder",
              why: "Many packs ship without one. Cheap insurance against a rubbed lead cooking the wiring.",
              beforeBuying: "Size it to the system's real draw, not to the fuse's marketing.",
              search: "ebike inline blade fuse holder 30A waterproof",
              estCostUsd: [6, 18],
            },
          ],
        },
        escalate:
          "If the charger trips with a cord you know is good and a dry port, the fault is inside the pack's charge circuit. Stop and send it out. That is a short sitting against busbars that carry hundreds of amps.",
      },
      {
        id: "cold-gate",
        name: "Low-temperature charge lockout",
        summary: "The pack is refusing to charge below freezing. That is correct behavior.",
        prior: 2,
        severity: "minor",
        diyLevel: "zero-tools",
        timeEst: "30–60 min warm-up",
        costEstUsd: [0, 0],
        animation: "thermal",
        explanation:
          "Charging cold lithium forces lithium metal onto the anode instead of slotting it into the graphite. That plating is permanent capacity loss, and the dendrites it grows can pierce the separator inside the cell. Good BMS boards therefore block charging below roughly 0°C and taper between 0 and 10°C. Carry a cold pack straight inside and the core can still be below the limit for a while, even though the case feels fine.",
        fix: {
          steps: [
            {
              title: "Warm it slowly",
              body: "Bring the pack into a room above 15°C and wait 30–60 minutes before charging. The core warms slower than the surface. Patience is the tool.",
            },
            {
              title: "Charge right after the ride when you can",
              body: "The cells are warm from discharging. That is the one time on a winter ride when charging is safest - as long as you stay under the board's upper limit.",
            },
          ],
          parts: [],
        },
      },
      {
        id: "thermal-gate",
        name: "Over-temperature charge lockout",
        summary: "Hot pack, hot charger: the board waits for you to cool down.",
        prior: 1,
        severity: "moderate",
        diyLevel: "zero-tools",
        timeEst: "20–40 min",
        costEstUsd: [0, 0],
        animation: "thermal",
        explanation:
          "Charging makes heat on top of the heat left from riding. Above about 45–60°C, most boards stop completely. It becomes a real fault when the pack's sleeve traps heat, the charger's fan is blocked, or a high-resistance connection makes extra heat that the sensor reads as pack temperature.",
        fix: {
          steps: [
            {
              title: "Wait, then check",
              body: "Let the pack reach room temperature, then charge as normal. If it still refuses when cool, that is a sensor or board fault.",
            },
            {
              title: "Find unnecessary heat",
              body: "Feel the charger brick, the plug, and the port after a session. A plug far hotter than the brick means contact resistance at that connector.",
            },
          ],
          parts: [],
        },
      },
      {
        id: "deep-discharge",
        name: "Pack drained below the protection limit",
        summary: "The cells have fallen too far for safe charging, and the board is refusing.",
        prior: 1,
        severity: "dangerous",
        diyLevel: "pro-only",
        timeEst: "Professional assessment",
        costEstUsd: [150, 700],
        animation: "battery-pack",
        explanation:
          "Below about 2.5 V per cell, copper from the anode's current collector starts dissolving into the electrolyte. When the cell is charged again, that copper plates back out as dendrites that can short it from inside - so the failure often shows up days later. The BMS cuts the pack off to stop exactly this, and a pack on a shelf self-discharges into it. That is why 'I left it in the shed over winter' is the most common thing said at a battery recycler.",
        fix: {
          steps: [
            {
              title: "Do not force it again and again",
              body: "Some boards will pre-charge a deeply low pack at a trickle, under supervision. Yours may not. Repeated attempts on a pack you know nothing about are how accidents happen.",
            },
            {
              title: "Have someone with the right tools read the group voltages",
              body: "A professional can tell in minutes whether the pack can be saved or belongs at a recycler. Many councils and retailers take lithium packs for free.",
            },
            {
              title: "Prevent the next one",
              body: "Store at 40–60% charge, top up every 2–3 months during long storage, and never store a pack that's already near empty.",
            },
          ],
          parts: [
            {
              name: "Battery storage/charge controller",
              why: "A timer plus a proper charger ends the 'forgot to top up in March' failure mode.",
              search: "smart battery charger timer storage lithium",
              estCostUsd: [15, 45],
            },
          ],
        },
        escalate:
          "Any pack that won't accept charge after months of storage should be assessed or recycled, not revived at the kitchen table.",
        relatedSymptoms: ["range-collapse"],
      },
    ],
  },
];
