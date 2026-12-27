import type { Symptom } from "../types";

/**
 * Electrical. One path for now: the cut-out that comes and goes. It is the most
 * common "my controller is dead" job in the shop, and most of the time it is a
 * connection, not a part. That is why this page is built around finding where
 * the circuit opens before anyone buys anything.
 */
export const electricalSymptoms: Symptom[] = [
  {
    id: "power-cuts",
    slug: "ebike-power-cuts-out-over-bumps",
    categoryId: "electrical",
    title: "Power cuts out over bumps, curbs, or at random",
    blurb:
      "The bike runs fine until it hits a bump or a curb. Then the assist vanishes, or the whole bike goes dark for a second and comes back. Cold and wet make it worse. New parts do not fix it.",
    common: true,
    urgent: true,
    say: ["cuts out over bumps", "cuts out randomly", "randomly shuts off", "turns off while riding", "loses power randomly", "loose connection", "loose wire", "cuts out when turning bars", "intermittent power", "cuts out when i turn the handlebars", "cuts out turning", "intermittent", "intermittent problem", "shuts off randomly", "random shut off", "power drops out", "dropping out", "drops out", "cuts in and out", "cutting out", "keeps cutting out", "shuts off over bumps", "hit a pothole and it shut off", "breaker trips", "breaker keeps tripping", "bad connection", "dirty contacts", "corroded contacts", "clean contacts", "broken wire", "dies while riding", "solder", "soldering", "terminal", "terminal block", "breaker switch", "switch turns off when riding", "blown fuse", "fuse", "loss of power", "wire came off", "crimp"],
    animation: "circuit-flow",
    guideTitle: "E-bike cutting out over bumps: finding a connection that comes and goes",
    guideIntro:
      "A fault that comes and goes has two families of cause, and the display tells you which you have. If the screen goes dark, the main power dropped out - the battery is not seated, the discharge connector is arcing, the lock switch opened for a moment, or the harness is chafed. If the screen stays lit and the assist goes, the power is fine and something in the signal chain is telling the controller to stop - brake cut-off, a throttle wire breaking inside its boot, or a pin backed out of a loom connector. Work that out first, then wiggle and heat the suspects one at a time. Most are found in under an hour, for free.",
    flow: [
      "q-display-goes-black",
      "q-what-sets-it-off",
      "q-recovery-signature",
      "q-wiggle-and-heat",
      "q-connector-and-heat",
    ],
    questions: [
      {
        id: "q-display-goes-black",
        prompt:
          "When it cuts, does the display go dark too, or does the screen stay lit while the assist disappears?",
        why: "This one observation splits the fault in two, so it is worth a proper test ride. The display and the motor share one battery feed. If the screen dies, no current is reaching the bike: check the pack mount, the discharge connector, the lock switch, a fuse, the main cable. If the screen stays bright, the power is fine and the controller has *chosen* to stop - a brake, throttle or pedal-sensor input told it to, or its own loom opened. Battery and controller get blamed for each other's faults. This question stops you guessing.",
        kind: "look",
        animation: "circuit-flow",
        steps: [
          "Rear wheel off the ground, switch on. Have someone watch the display while you make the fault happen: bounce the rear axle, twist the grip, squeeze each lever, hold assist.",
          "Note which happens: total blackout, lights included, or assist gone with the screen and lights still on.",
          "On the road, watch for the same at the first curb. What the display does in the half-second after the cut tells you more than any meter.",
          "See whether switching the bike off and on resets it.",
        ],
        tools: ["A stand, or a wall and a patient passenger"],
        answers: [
          {
            id: "blackout",
            label: "Everything goes dark - display, lights, assist - then comes back",
            meaning:
              "The main power is dropping out. Nothing to do with sensors or the controller's logic.",
            evidence: [
              { cause: "battery-seat", weight: 4 },
              { cause: "discharge-connector", weight: 4 },
              { cause: "controller-loom", weight: 2 },
              { cause: "brake-cutoff-stick", weight: -4 },
              { cause: "throttle-boot-break", weight: -4 },
            ],
          },
          {
            id: "assist-only",
            label: "The screen stays lit, but the motor stops helping",
            evidence: [
              { cause: "brake-cutoff-stick", weight: 4 },
              { cause: "throttle-boot-break", weight: 4 },
              { cause: "controller-loom", weight: 3 },
              { cause: "battery-seat", weight: -3 },
              { cause: "discharge-connector", weight: -2 },
            ],
          },
          {
            id: "flicker",
            label: "The display flickers or the bars jump but it never fully dies",
            evidence: [
              { cause: "discharge-connector", weight: 3 },
              { cause: "battery-seat", weight: 3 },
              { cause: "water-ingress", weight: 2 },
              { cause: "harness-chafe", weight: 2 },
            ],
          },
          {
            id: "restart-needed",
            label: "It stays dead until I switch it off and on, or reseat the battery",
            evidence: [
              { cause: "battery-seat", weight: 3 },
              { cause: "controller-loom", weight: 3 },
              { cause: "water-ingress", weight: 2 },
              { cause: "discharge-connector", weight: 1 },
            ],
          },
        ],
        branch: {
          blackout: ["q-recovery-signature", "q-connector-and-heat"],
          "assist-only": ["q-what-sets-it-off", "q-wiggle-and-heat"],
          flicker: ["q-connector-and-heat"],
          "restart-needed": ["q-connector-and-heat", "q-recovery-signature"],
        },
      },
      {
        id: "q-what-sets-it-off",
        prompt:
          "What sets it off? A bump, the brake lever, the grip, wet weather, or nothing you can reproduce?",
        why: "The trigger names the mechanism, because each input has its own route through the bike. Bumps: a connection opening under shock - a battery shifting in its cradle, a pin on the edge of contact, a cracked joint. Brake lever: that circuit closing, on purpose or by a worn wire touching the frame. Grip: a wire fatiguing where the throttle turns. Rain or a wash: water in a connector. A rack fitted last week: its bolt sitting on the harness.",
        kind: "spec",
        animation: "circuit-flow",
        steps: [
          "Test each one on purpose, somewhere safe and private. Run over a curb slowly. Squeeze each brake lever in turn while holding assist. Turn the grip through its full travel. Press the battery down in its cradle - parked, wheel clear, not riding.",
          "Note whether it is worse with you on the bike or on a stand. A cut that only happens under your weight is frame flex or a loose mount.",
          "Write down whether it started after rain, a wash, a knock, a drop or a new accessory. Dates matter.",
          "Check whether the bars, stem or headset move as it cuts. A harness clamped to a turning part flexes every time you steer.",
        ],
        tools: ["Notebook", "Nothing else"],
        answers: [
          {
            id: "bumps",
            label: "Only over bumps, curbs, tracks, or when I put my weight on it",
            evidence: [
              { cause: "battery-seat", weight: 4 },
              { cause: "controller-loom", weight: 3 },
              { cause: "discharge-connector", weight: 2 },
              { cause: "water-ingress", weight: -2 },
            ],
          },
          {
            id: "brake-lever",
            label: "It cuts when I squeeze a brake lever, or when I ride one finger on the lever",
            meaning:
              "That is the cut-off working, or a worn wire in that circuit failing. Either way, not the motor.",
            evidence: [
              { cause: "brake-cutoff-stick", weight: 5 },
              { cause: "harness-chafe", weight: 2 },
              { cause: "battery-seat", weight: -3 },
            ],
          },
          {
            id: "grip-rotation",
            label: "It cuts when I twist the grip, or when I carry the bike by the bars",
            evidence: [
              { cause: "throttle-boot-break", weight: 5 },
              { cause: "harness-chafe", weight: 1 },
              { cause: "brake-cutoff-stick", weight: -2 },
            ],
          },
          {
            id: "wet",
            label: "Only in the rain, after a wash, or on damp mornings",
            evidence: [
              { cause: "water-ingress", weight: 5 },
              { cause: "discharge-connector", weight: 2 },
              { cause: "battery-seat", weight: 1 },
            ],
          },
          {
            id: "after-fitting",
            label: "It started after a rack, mudguard, panel or seatpost was fitted",
            evidence: [
              { cause: "harness-chafe", weight: 5 },
              { cause: "controller-loom", weight: 2 },
              { cause: "battery-seat", weight: 1 },
            ],
          },
          {
            id: "nothing-pattern",
            label: "I cannot find a pattern at all",
            meaning:
              "Then do the wiggle and heat tests instead of guessing. A fault that seems random nearly always has a pattern. You have just not set it off yet.",
            evidence: [
              { cause: "controller-loom", weight: 3 },
              { cause: "throttle-boot-break", weight: 2 },
              { cause: "battery-seat", weight: 2 },
            ],
          },
        ],
        branch: {
          "brake-lever": ["q-wiggle-and-heat"],
          "grip-rotation": ["q-wiggle-and-heat"],
          wet: ["q-connector-and-heat"],
          "after-fitting": ["q-connector-and-heat", "q-wiggle-and-heat"],
        },
      },
      {
        id: "q-recovery-signature",
        prompt:
          "When it comes back, what brought it back? How long was the bike dead?",
        why: "How it recovers is the best free clue in the diagnosis. A connection that has opened only closes when vibration moves it, so it comes back by itself in under a second, or when you nudge something. A controller that shut down on a bad sensor reading or a current spike stays off until the key cycles. A pack whose protection board has opened needs a pause, sometimes a switch-off. A heat cut-out needs minutes to cool. Riders describe all this accurately, tools or not, and telling them apart can save several hundred dollars in parts.",
        kind: "feel",
        animation: "signal-trace",
        steps: [
          "Time the next three cut-outs, from stop to working again, without touching anything.",
          "On the stand, try one at a time: a firm tap on the battery case, a push on the pack, a wiggle of the main cable, a key cycle, a squeeze of a lever.",
          "Note whether the fix holds for the rest of the ride or the cut returns within a minute.",
          "If it needs a key cycle, note whether the display shows the same charge or a lower one.",
        ],
        tools: ["Phone timer"],
        answers: [
          {
            id: "instant-self",
            label: "Back by itself within a second, like a switch bouncing",
            evidence: [
              { cause: "battery-seat", weight: 4 },
              { cause: "discharge-connector", weight: 3 },
              { cause: "controller-loom", weight: 3 },
              { cause: "water-ingress", weight: -1 },
            ],
          },
          {
            id: "nudge",
            label: "Only when I jiggle, lean on, or reseat the battery, or push a cable",
            evidence: [
              { cause: "battery-seat", weight: 5 },
              { cause: "discharge-connector", weight: 3 },
              { cause: "harness-chafe", weight: 2 },
              { cause: "controller-loom", weight: 2 },
            ],
            recommendService: true,
          },
          {
            id: "key-cycle",
            label: "Dead until I switch it off and on again",
            meaning:
              "The controller shut itself down and needs restarting. That points at its own supply or loom, or an input that read wrong - not a loose connection.",
            evidence: [
              { cause: "controller-loom", weight: 4 },
              { cause: "throttle-boot-break", weight: 3 },
              { cause: "brake-cutoff-stick", weight: 2 },
              { cause: "battery-seat", weight: -1 },
            ],
          },
          {
            id: "cools-down",
            label: "Needs ten minutes or more, then works again once it has rested",
            evidence: [
              { cause: "discharge-connector", weight: 3 },
              { cause: "controller-loom", weight: 2 },
              { cause: "battery-seat", weight: -2 },
            ],
          },
          {
            id: "dry-out",
            label: "Comes back after a dry ride or a day in the garage",
            evidence: [
              { cause: "water-ingress", weight: 5 },
              { cause: "discharge-connector", weight: 2 },
              { cause: "battery-seat", weight: -2 },
            ],
          },
        ],
      },
      {
        id: "q-wiggle-and-heat",
        prompt:
          "Two tests find a fault that comes and goes: work through the connectors one at a time, then add heat. Bike on, wheel clear, patience.",
        why: "A circuit that only opens now and then will not show on a resistance check at rest, so you provoke it. Flexing a cable either side of a connector does what a curb does. Pressing a housing does what a pin on the edge of contact does. A hair dryer gives you twenty minutes of riding in minutes; canned air held upside down gives you a cold morning on a warm bench. Faults that only show warm are almost always a cracked joint or a connector expanding into contact. Faults that only show cold are usually a broken wire with hardened strands. One thing at a time, display in view.",
        kind: "measure",
        animation: "signal-trace",
        safety:
          "The rear wheel will spin if you trigger assist by accident. Keep hands, cables and clothing clear, and never leave the bike running unattended on a stand. Never probe across the battery's discharge terminals - a screwdriver bridging them is a huge short that will weld itself and can throw molten metal. Use a hair dryer, not a heat gun. A heat gun softens the loom, the connector housings and the paint under them.",
        steps: [
          "Bike on, rear wheel clear, display in view, and a second person if you have one.",
          "Go through the chain in order: battery to cradle, main discharge plug, key or lock switch, controller's small plug block, display plug at the stem, each brake sensor, the throttle, the pedal-assist or torque sensor. At each one, press the housing firmly, then flex the cable 50 mm either side. One connector at a time.",
          "If the bike cuts on a connector, mark it and keep going. You want the worst, not the first that flickered.",
          "Tap the controller case and the display body with the handle of a screwdriver, not a hammer.",
          "Warm a suspect area with a hair dryer for five minutes and retest. For a fault you only get in the cold, blast the same spot with canned air held upside down.",
          "Finish with the brake-lever test, assist held. Squeeze each lever slowly and watch for the exact point where the motor stops. Let go and see whether it recovers at once or stays off.",
        ],
        tools: ["Hair dryer", "Can of compressed air", "Multimeter if you want voltages rather than anecdotes"],
        answers: [
          {
            id: "connector-found",
            label: "One specific connector or cable flex reliably reproduces the cut",
            evidence: [
              { cause: "controller-loom", weight: 5 },
              { cause: "throttle-boot-break", weight: 3 },
              { cause: "harness-chafe", weight: 3 },
              { cause: "battery-seat", weight: 2 },
            ],
          },
          {
            id: "heat-only",
            label: "It only happens once the electronics are warm, and never on a cold start",
            evidence: [
              { cause: "controller-loom", weight: 5 },
              { cause: "discharge-connector", weight: 2 },
              { cause: "battery-seat", weight: -2 },
            ],
          },
          {
            id: "cold-only",
            label: "Only cold - it works fine once the bike and I have been going a while",
            evidence: [
              { cause: "throttle-boot-break", weight: 3 },
              { cause: "controller-loom", weight: 2 },
              { cause: "water-ingress", weight: 2 },
            ],
          },
          {
            id: "brake-point",
            label: "The lever test reproduced it: it cuts at one specific point in the lever's travel",
            evidence: [
              { cause: "brake-cutoff-stick", weight: 5 },
              { cause: "harness-chafe", weight: 2 },
              { cause: "controller-loom", weight: -2 },
            ],
          },
          {
            id: "nothing-reproduces",
            label: "None of it reproduced the fault",
            evidence: [
              { cause: "controller-loom", weight: -2 },
              { cause: "battery-seat", weight: -2 },
              { cause: "water-ingress", weight: 2 },
              { cause: "harness-chafe", weight: 2 },
            ],
          },
        ],
      },
      {
        id: "q-connector-and-heat",
        prompt:
          "Power off, battery out. Look closely at the heavy-current path: the cradle contacts, the discharge connector, and the cable to the controller.",
        why: "This is the one part of the fault where the damage gets worse over time. A high-current connection that is half-made arcs every time it breaks. Each arc pits the metal. Pitted metal heats. Heat discolors and softens the plastic around it, until one day the connection does not come back. So look for what that cycle leaves behind - crust, soot, a pin shorter or more pitted than its neighbors, plastic that has lost its shine or changed color, insulation gone stiff near the plug. Cleaning a corroded contact is a repair. Re-using a heated housing is not.",
        kind: "look",
        animation: "connector-corrosion",
        safety:
          "Work with the bike off, the key out and the pack removed. Do not bridge contacts with a tool to see what happens, and never clean a live connector. If you find melted plastic, a burnt smell, or a pack case that is warm while the bike has been sitting, stop and read the answer below.",
        steps: [
          "Lift the pack out and inspect both halves: pin length, straightness, color, and any dark soot or green or white crust.",
          "A pin shorter or more corroded than its neighbors has been arcing. Note it even if everything else looks clean.",
          "Warmth test on the road: after a normal ride, feel the connector housing and the cable for 100 mm either side. A connector too hot to be comfortable has resistance in it.",
          "Check the pack sits square and cannot move once locked, and that the lock or key switch is not loose enough to let it lift.",
          "Trace the main cable end to end, especially where it crosses a frame edge, a bolt, a rack stay or a suspension pivot.",
        ],
        tools: ["Torch", "Contact cleaner and a non-conducting brush", "Calipers if you want to measure pin length"],
        answers: [
          {
            id: "hot-or-melted",
            label: "Melted or discolored plastic, a burnt smell, soot, or a pack that is warm when the bike is off",
            stop: true,
            stopMessage:
              "Do not clean it up and ride home, and do not charge that pack tonight. Softened or discolored plastic, soot, or a pack warm while the bike is off means a high-current connection has been running hot, and the insulation around it is next. A short inside a frame bag or against a cable guide starts a fire no bike shop can put back together. Unplug the battery and leave it outside, or on something that will not burn. Have the connector, the cable and the pack's terminals checked by someone who does this for a living. If the pack case is swollen or hot, treat it as a hazard, not a repair, and stop using it.",
          },
          {
            id: "corrosion",
            label: "Green or white crust, or dark marks on the pins, but the plastic is intact",
            evidence: [
              { cause: "discharge-connector", weight: 5 },
              { cause: "battery-seat", weight: 2 },
              { cause: "water-ingress", weight: 3 },
            ],
          },
          {
            id: "loose-pack",
            label: "The pack moves in the cradle, the lock feels sloppy, or a contact pin is bent or pushed short",
            evidence: [
              { cause: "battery-seat", weight: 5 },
              { cause: "discharge-connector", weight: 1 },
              { cause: "controller-loom", weight: -2 },
            ],
          },
          {
            id: "chafe-visible",
            label: "The cable is worn, flattened, or has no clearance where it passes a bolt or a frame edge",
            evidence: [
              { cause: "harness-chafe", weight: 5 },
              { cause: "discharge-connector", weight: 2 },
              { cause: "battery-seat", weight: -1 },
            ],
          },
          {
            id: "wet-evidence",
            label: "Moisture, droplets, or a damp trail inside a connector, or the fault follows a wash",
            evidence: [
              { cause: "water-ingress", weight: 5 },
              { cause: "discharge-connector", weight: 2 },
              { cause: "controller-loom", weight: 1 },
            ],
          },
          {
            id: "all-clean",
            label: "Pins bright, plastic shiny, pack rock solid, cable clean",
            meaning:
              "Good news, and it points you elsewhere. The power path is sound, so the cut is in the signal chain: the brake cut-offs, the throttle boot, the controller's small plug block.",
            evidence: [
              { cause: "discharge-connector", weight: -4 },
              { cause: "battery-seat", weight: -4 },
              { cause: "throttle-boot-break", weight: 3 },
              { cause: "brake-cutoff-stick", weight: 3 },
              { cause: "controller-loom", weight: 2 },
            ],
          },
        ],
      },
    ],
    causes: [
      {
        id: "battery-seat",
        name: "Battery not fully seated, worn cradle, or a bent contact pin",
        summary:
          "The pack moves a fraction of a millimeter in its mount, so the discharge pins keep making and breaking tens of amps.",
        prior: 3,
        severity: "moderate",
        diyLevel: "zero-tools",
        timeEst: "10–30 min",
        costEstUsd: [0, 90],
        animation: "connector-corrosion",
        explanation:
          "Keyed rails locate the pack and a lock holds it. The joint is a few pins pressed hard onto their sockets, with no room to move. Rails wear with every insertion. A cradle's plastic takes a set after years of sun and load. A lock barrel wears until the pack lifts a fraction under a bump. Then the contacts part for milliseconds at a curb. That is the whole fault, and it starts a second one: every break in a high-current circuit arcs, the arcing wears the pin, the worn pin heats, and the heat ruins the plastic around it. Also check for a pin pushed back into its housing by a pack fitted at an angle - continuous at rest, never touching under load. A lock that lets the pack lift is also how a bike loses its battery over a pothole.",
        fix: {
          steps: [
            {
              title: "Fit it properly, then prove it cannot move",
              body: "Take the pack out, line the keys up square, and push it home until you feel and hear it click. Do not lean on it at an angle to make it sit. Lock it, grab the pack, and try hard to lift and rock it. Any movement is the fault, and it needs the mount fixed, not a new battery.",
            },
            {
              title: "Inspect and clean the contacts, both halves",
              body: "Switch off and remove the pack. Look for crust, dark marks and pins of unequal length. Clean with contact cleaner and a non-conducting brush, then dry fully. Straighten a bent pin only if the metal is not hardened and white at the bend - a pin whitened at a crease will snap and strand you, so replace it.",
              caution:
                "Never force a pin back into its housing with pliers on a live circuit. Never clean a connector while the battery can still deliver current.",
            },
            {
              title: "Fix how the pack is held",
              body: "If the rails or cradle are worn, take up the slack with the maker's replacement rail, wear strip or mount hardware. Never shim it with folded plastic or tape: it moves, and a pack that rocks on a shim heats at its contacts. If the lock barrel lets the pack lift, replace the lock.",
            },
          ],
          parts: [
            {
              name: "Battery contact pins",
              why: "A short, pitted or pushed-back pin is the usual electrical half of this fault, and far cheaper than a pack.",
              beforeBuying:
                "Measure the old pin's diameter and length, and check how it is fitted: soldered into a bus bar, or crimped on. The wrong type will not fit without cutting something you would rather not cut.",
              search: "replacement battery contact pin crimp solder ebike pack connector",
              estCostUsd: [5, 25],
            },
            {
              name: "Lock barrel or mounting hardware for the cradle",
              why: "If the pack can lift, no amount of cleaning will keep the contacts made.",
              beforeBuying: "Match the frame and battery model. Lock barrels are keyed, so expect the pack's keys with it.",
              search: "ebike battery lock barrel mounting rail replacement",
              estCostUsd: [20, 70],
            },
            {
              name: "Electrical contact cleaner and dielectric brush",
              why: "The first thing to try, and it earns its keep on every other connector on the bike.",
              beforeBuying: "Check it is safe for plastics and electronics, not an engine or brake cleaner.",
              search: "electrical contact cleaner safe on plastics brush",
              estCostUsd: [8, 20],
            },
          ],
        },
        escalate:
          "A cracked or heat-warped cradle is a frame-side repair. If the pack's own terminals are damaged or the case is swollen, stop and have the pack checked. Do not keep riding a battery that has been cooking its own connection.",
        relatedSymptoms: ["range-collapse"],
      },
      {
        id: "discharge-connector",
        name: "Corroded or arcing discharge connector",
        summary:
          "The main plug between pack and controller has resistance in it. At tens of amps, that means heat and lost voltage.",
        prior: 3,
        severity: "serious",
        diyLevel: "intermediate",
        timeEst: "30 min to test · 1–2 hr to replace properly",
        costEstUsd: [15, 90],
        animation: "connector-corrosion",
        explanation:
          "XT60-style and Anderson-type connectors are excellent parts when clean, fully mated and properly crimped. They fail in a set order. A loose or half-made joint arcs each time the current changes. The plating breaks through. The bare metal corrodes into green or white crust. Contact resistance climbs. The heat that follows discolors the housing and eventually turns it to carbon. Carbonised plastic conducts, which is how a connector that only felt warm starts leaking current and tracking. The trap: in this state it often measures near zero ohms at rest and only loses volts under motor load, so a resistance check tells you nothing. Measure the voltage *drop* across the mated connector while the bike works; expect a couple of tenths of a volt at most. Feel tells you as much: after a normal ride, a housing hotter than the cable beside it is a bad joint.",
        fix: {
          steps: [
            {
              title: "Measure the volt-drop under load",
              body: "With the bike working hard - rear wheel braced and assist applied, or on a hill - put a voltmeter across the two halves of the joined connector, probe to probe, not to the terminals. Anything near a volt is a bad joint. Compare it with the pack voltage at the same moment to see how much you are losing.",
            },
            {
              title: "Replace rather than re-use anything heated",
              body: "Cut the old connector off and strip back to clean copper. Fit a new housing with new pins, using a real crimp tool sized to the terminal - or solder with a properly hot iron and a heat sink on the wire, so heat does not creep into the new housing. Replace both halves as a pair: their plating and wear differ, and a good half mated to a ruined one still fails.",
              caution:
                "Keep the polarity keyed and check it before you ever load it. Reversing a lithium pack into a controller is not a part failure. It is an event.",
            },
            {
              title: "Fix why it failed",
              body: "A connector that has been arcing is nearly always also being pulled, twisted or left half-made by a mount that lets the pack move. Add a strain-relief loop and stop the pack shifting. If it lives where it gets washed, fit a weatherproof hood or a sealed housing.",
            },
          ],
          parts: [
            {
              name: "Replacement connector pair",
              why: "The whole repair, and the only reliable version of it once the plastic has been heated.",
              beforeBuying:
                "Match the type and size exactly. An XT60 will physically jam into an incompatible housing, and an Anderson rated below your controller's peak current is a downgrade. Check the wire gauge against the original (usually 12 or 10 AWG), and choose gold-over-nickel plating for anything that lives outdoors.",
              search: "XT60 XT90 Anderson SB replacement connector pair high current wire",
              estCostUsd: [6, 30],
            },
            {
              name: "Ratcheting crimp tool for the terminal",
              why: "A gas-tight crimp is what makes the repair last; pliers are what makes it come back.",
              beforeBuying: "Confirm the tool matches the terminal series and gauge, not just 'ring terminal'.",
              search: "ratcheting crimp tool heavy gauge connector terminal",
              estCostUsd: [20, 65],
            },
            {
              name: "Adhesive-lined heat-shrink and a heat sink",
              why: "Seals the joint against water and stops flex concentrating at the crimp.",
              beforeBuying: "Size it to the insulation, not the wire, and use adhesive-lined for anything outdoors.",
              search: "adhesive lined heat shrink solder seal connector heat sink clip",
              estCostUsd: [8, 20],
            },
          ],
        },
        escalate:
          "If the damage reaches the pack's own terminals or its internal bus bar, it is inside the battery case. The pack is replaced, not opened and repaired.",
        relatedSymptoms: ["range-collapse"],
      },
      {
        id: "brake-cutoff-stick",
        name: "Brake cut-off switch or wiring cutting out intermittently",
        summary:
          "A cut-off closing at the wrong moment, or a wire in that circuit worn through to the frame, keeps telling the controller to stop for no visible reason.",
        prior: 2,
        severity: "minor",
        diyLevel: "basic",
        timeEst: "10–40 min",
        costEstUsd: [0, 35],
        animation: "circuit-flow",
        explanation:
          "The brake input overrides throttle and pedal assist alike, so anything that closes that circuit cuts your drive and leaves the display bright - exactly the shape of most 'random power cut' complaints. Three things cause it, and all three come and go. A reed sensor's magnet has turned or crept, so the sensor sits at the edge of its window and a bump pushes it across. A lever returns slowly - stiff pivot, hardened boot, over-tight cable, weak pad spring - and sits close enough to the grip that the switch flickers on rough ground. Or the sensor's two wires are worn through where they leave the lever or run down the fork, and touch the frame or each other only when the bars or wheel move. A cut-off fault is also a brake fault in disguise: a lever that will not return fully is the same mechanical problem, and will rub a disc hot.",
        fix: {
          steps: [
            {
              title: "Find which circuit is doing it",
              body: "Bike on with assist applied, squeeze each lever slowly and note where in the travel the motor stops. Unplug the sensors one at a time and ride, or spin the wheel. The side that stops cutting out is the culprit. Hydraulic brakes often use a sensor on the caliper, so look at the plunger and its magnet, not the lever.",
            },
            {
              title: "Reset the sensor and free the lever",
              body: "Refit or move the magnet so it pulls back properly at rest, with a gap of about 2 mm when the lever is released - check your maker's figure. Then free the lever: clean and oil the pivot, ease the cable so the lever has a little play, and check the pads and their return springs are not holding the piston out.",
              caution:
                "Fixing the cut-off is not permission to leave the brake dangerous. If the lever is stiff because of contamination, glazed pads or a swollen seal, that is a brake repair, not a wiring one.",
            },
            {
              title: "Repair the wiring and give it relief",
              body: "Where the sensor leads are worn, cut out the damaged section and re-join it with solder or a crimp inside adhesive-lined heat-shrink. Re-route it so the bars cannot pinch or drag it. Leave a loop at the lever, so steering bends the loop instead of the wire.",
            },
          ],
          parts: [
            {
              name: "Brake cut-off sensor",
              why: "The part that fails, and cheap enough to replace rather than persuade.",
              beforeBuying:
                "Check whether your system uses a lever-mounted reed sensor, a magnet and sensor pair, or a caliper switch, and match the connector. The small two-pin housings look alike but are not interchangeable.",
              search: "ebike brake lever cut off sensor replacement two pin",
              estCostUsd: [5, 22],
            },
            {
              name: "Cable and loom protection",
              why: "Heat-shrink, a spiral wrap and a couple of cable guards stop a repaired sensor lead failing in the same place next month.",
              beforeBuying:
                "Measure the bundle before ordering spiral wrap. A wrap sized for one cable will not close over a loom, and an open spiral rubs instead of protecting.",
              search: "spiral wrap cable guard bicycle brake hose loom",
              estCostUsd: [5, 18],
            },
          ],
        },
        relatedSymptoms: ["motor-dead"],
      },
      {
        id: "throttle-boot-break",
        name: "Throttle wire broken inside the strain-relief boot",
        summary:
          "The signal wire has broken strand by strand where the grip turns, inside the rubber boot nobody lifts. The controller rejects the reading and cuts power.",
        prior: 2,
        severity: "minor",
        diyLevel: "basic",
        timeEst: "30–60 min",
        costEstUsd: [0, 65],
        animation: "signal-trace",
        explanation:
          "A twist throttle's three wires flex a few degrees every time you turn your wrist, thousands of times a season. The stress lands where the cable cannot move: inside the rubber boot, at the edge of the strain relief. The copper strands break there one at a time, until the signal comes and goes. You feel a cut, not a dead throttle, because the controller treats a bad reading - an open circuit drifting to full voltage, or a voltage outside its range - as a fault and refuses power. That is why it is worse with cold hands and a firm grip, worse when the bike is knocked, and better when the boot holds the broken ends together. Thumb throttles fail the same way, at their switch and solder joints. Before replacing anything, lift the boot and flex the wires with the key on and a meter on the signal wire. If the reading jumps as you bend it, you have found the fault.",
        fix: {
          steps: [
            {
              title: "Prove it at the boot",
              body: "Slide the boot back, key on, meter on the signal wire to ground. Turn the grip slowly and flex each wire where it enters. A reading that jumps, drops to full voltage or disappears while you hold the grip still is a broken strand. A healthy hall throttle sits around 0.8–1.2 V at rest and rises smoothly to about 4 V at full twist - check your own figures.",
            },
            {
              title: "Repair the wire properly, or replace the unit",
              body: "If the copper is sound past the break, cut back to bright strands, join with solder or a small crimp inside adhesive-lined heat-shrink, and route the cable with a service loop so the boot only seals. A unit with a cracked tube or torn boot is usually better replaced than rebuilt around a repair.",
              caution:
                "Do not leave a bare twisted joint wrapped in tape. A 5V signal joint that also has to survive rain will corrode and give you the same fault in a worse place.",
            },
            {
              title: "Remove the cause of the flex",
              body: "Route the cable so it pulls the way the grip turns. Slacken any clamp or bar-end on the sleeve, and check the boot is seated and not stretched. Re-check after a ride, because a re-routed cable settles.",
            },
          ],
          parts: [
            {
              name: "Replacement twist or thumb throttle",
              why: "Where the tube is cracked or the sensor has drifted out of its idle range, a new unit is cheaper than chasing this fault with a meter every month.",
              beforeBuying:
                "Match hall or potentiometer, mount diameter and side, the connector, and whether your display has the buttons built in. A throttle from the wrong side of the bar will not work.",
              search: "ebike twist throttle hall 5V replacement left right",
              estCostUsd: [12, 45],
            },
            {
              name: "Fine multi-core silicone wire and adhesive-lined heat-shrink",
              why: "Silicone stays flexible in the cold, which is where this fault lives.",
              beforeBuying: "Do not use stiff PVC hook-up wire inside a flexing boot - it will fail again in the same place.",
              search: "silicone multi core fine wire adhesive lined heat shrink",
              estCostUsd: [6, 18],
            },
          ],
        },
        relatedSymptoms: ["motor-dead"],
      },
      {
        id: "controller-loom",
        name: "Cracked joint or pushed-back pin in the controller and display loom",
        summary:
          "A pin sitting on insulation instead of copper, or a solder joint that opens as the board warms. The hardest fault to find, and the one most often blamed on the controller.",
        prior: 2,
        severity: "moderate",
        diyLevel: "intermediate",
        timeEst: "1–3 hr to hunt · 30 min per connector re-pinned",
        costEstUsd: [10, 90],
        animation: "circuit-flow",
        premium: true,
        explanation:
          "Connectors fail from how they are handled, not how they are made. A plug pulled by its wire instead of its housing stretches the wire inside the crimp until it sits on plastic, touching only when pressed. A pin pushed in crooked works back out and barely touches. A missing locking tab lets the whole plug walk out with vibration. A display plug at the top of the stem is twisted and yanked every time the bike is carried or the bars turn. On the board the failure is heat, not movement: repeated heating and cooling works a crack through a joint, most often on the big capacitors and the 5V regulator feeding every sensor. That is why these faults show up in hot weather or late in a ride - the crack closes when cold and opens as the case expands. Two warnings. Many controllers are potted solid in epoxy, so no joint inside can be repaired. And re-pinning a connector needs the right crimp tool, not pliers.",
        fix: {
          steps: [
            {
              title: "Isolate the connector by flex, not by looks",
              body: "Work the controller's plug block one connector at a time, bike on and display in view. Flex the cable either side and press the housing. When one plug reliably brings the cut back, open that one. Check the display plug at the stem the same way, bars turned fully left and right.",
            },
            {
              title: "Re-pin the bad connector",
              body: "Release the locking tab with a proper extraction tool, not a knife, and photograph the wire order. Fit new terminals crimped with the right tool, pushed home until the latch clicks. Check the housing's clip or tape is intact, then add strain relief so the cable is anchored beside the plug, not to it.",
              caution:
                "Do not test whether a pin grips by jamming a different-sized plug into it. Forcing 2.54 mm and 2.0 mm housings into each other spreads the sockets and guarantees the fault you were trying to cure.",
            },
            {
              title: "Decide about the board",
              body: "If the fault points at the board - it comes back with heat, or the case shows discolored lacquer or leaking capacitors - check whether yours can be opened or is potted. If the potting is solid, or the crack is under the silicone, replace the controller. If a joint is truly reachable, reflow it with real heat and flux, clean the flux off, and support the part so the joint stops flexing.",
            },
            {
              title: "Map the plug block before you unpin anything",
              body: "Photograph both sides of the controller's plug block and write the wire order on masking tape. The phase and hall plugs are near-twins and only the keying tells them apart; a plug that fits but lands on the wrong pins turns a cable repair into a dead board. Note which way the locking tabs face so the new housings go back the same way round.",
              caution: "Disconnect the battery before releasing a pin. A probe that bridges two live pins in a plug can take out the controller with one touch.",
            },
            {
              title: "Prove the repair while the harness is being flexed",
              body: "With the wheel off the ground and a helper on the throttle, bend the harness the way the frame bends it: at the bar turn, at the seat stay, where it enters the case. A display that blanks or a motor that cuts during that movement means the joint is still wrong. Only cable-tie the loom once it survives the flex test.",
            },
          ],
          parts: [
            {
              name: "Connector and pin kit for the loom",
              why: "Fresh terminals in a fresh housing is the real repair for a pushed-back or spread pin.",
              beforeBuying:
                "Identify the series and pitch from the old plug, with a caliper or by the locking-tab style, and note the wire gauge the terminal takes. Assortment kits are cheap and cover the guesswork.",
              search: "JST SM connector pin kit assortment crimp terminals",
              estCostUsd: [8, 30],
            },
            {
              name: "Crimp and pin-extraction tools",
              why: "Extraction tools save housings, and the right crimper makes the joint. Pliers destroy both.",
              beforeBuying: "Check the tool lists your terminal series explicitly; 'universal' crimpers do not make gas-tight joints.",
              search: "automotive pin extraction tool crimp pliers connector kit",
              estCostUsd: [15, 55],
            },
            {
              name: "Flux, solder and isopropyl for reflowing joints",
              why: "Only useful for an unpotted board with a reachable cracked joint, which is a minority of units.",
              beforeBuying: "Check your controller is not potted before spending anything here - poke a probe at a gap in the case seam.",
              search: "rosin core solder flux pen isopropyl electronics repair",
              estCostUsd: [8, 25],
            },
          ],
        },
        escalate:
          "A potted controller is a replacement, not a repair, and so is any board whose track or pad has lifted. If the fix needs a bench with a hot-air station and a microscope, price the swap first. A new unit often costs less than the labor.",
        relatedSymptoms: ["motor-dead", "hub-noise"],
      },
      {
        id: "harness-chafe",
        name: "Main harness chafed on the frame or a fitting",
        summary:
          "Something bolted on later is sitting on the loom, or the harness is rubbing a frame edge. The fault started the week the rack went on.",
        prior: 2,
        severity: "serious",
        diyLevel: "basic",
        timeEst: "30–90 min",
        costEstUsd: [5, 45],
        animation: "connector-corrosion",
        explanation:
          "A factory harness is routed with clearance and clipped at intervals. An accessory changes that. A rack stay, mudguard bridge, bottle-cage bolt, seatpost clamp or battery bracket catches a few strands of loom and clamps them against a metal edge, and vibration saws at it for a season. Thin signal wires go first, which shows as cut-outs that come and go. A battery or motor lead goes later, and shows as heat. The two spots people miss most are the headset and stem, where the loom flexes every time you steer, and, on full-suspension bikes, a harness with no slack, which moves with the shock and is pulled tight at full compression. There is a dangerous version too: a lead worn through to the frame can make the frame live and leak enough current to trip a GFCI. Riders then say 'the charger is faulty'.",
        fix: {
          steps: [
            {
              title: "Map the route and find every contact point",
              body: "Push the loom aside along its whole length. Look for shiny marks on the frame, a flattened sheath, cut strands, or a bolt head under a cable. Take off or loosen any recently fitted accessory first - if the fault arrived with it, start there.",
            },
            {
              title: "Repair the wire, not just the sleeve",
              body: "Where a wire is nicked but the copper is sound, clean it, insulate it with adhesive-lined heat-shrink and add an outer guard. Where copper is exposed or discolored, or a strand is broken, cut the damaged section out and re-join it, or replace that run of cable. Never re-wrap a length that has gone stiff or glassy from heat.",
              caution:
                "A single worn-through battery lead touching a frame is not cosmetic. Repair it before the next ride, not at the next service.",
            },
            {
              title: "Re-route with clearance and service loops",
              body: "Give the harness a few millimeters of clearance from every edge and bolt. Pass it through a grommet or behind a guard where it crosses metal. Clip it at intervals so it cannot whip. Leave a loop where the bike flexes - at the stem, the swingarm pivot, and the hub where the motor cable comes out.",
            },
          ],
          parts: [
            {
              name: "Split loom, braided sleeve or a cable guard",
              why: "This is the part that stops the repair failing in the same place.",
              beforeBuying: "Check the sleeve fits through any bracket or grommet you plan to reuse, and pick a wall thick enough to survive a bolt head beside it.",
              search: "split loom tubing braided cable sleeve guard bicycle",
              estCostUsd: [6, 22],
            },
            {
              name: "Grommets, cable clamps and tie mounts",
              why: "Re-anchors the loom, so vibration moves the clamp and not the wire.",
              beforeBuying: "For a frame you do not want to drill, use adhesive mounts on degreased paint and add a mechanical tie where the load is high.",
              search: "cable clamp grommet adhesive tie mount bicycle harness",
              estCostUsd: [4, 15],
            },
            {
              name: "Replacement cable of the correct gauge",
              why: "Where a section is too damaged to splice, a short new run is cheaper and safer than a repair.",
              beforeBuying:
                "Match or exceed the original wire thickness, and use silicone insulation anywhere the cable flexes or sits near the motor's heat.",
              search: "silicone wire replacement length ebike harness correct gauge",
              estCostUsd: [8, 30],
            },
          ],
        },
        relatedSymptoms: ["motor-dead"],
      },
      {
        id: "water-ingress",
        name: "Water in a connector after rain or a wash",
        summary:
          "Connectors keep spray out, not a pressure washer. A jet at 60 bar or more will fill a housing that has been dry for years.",
        prior: 1,
        severity: "moderate",
        diyLevel: "basic",
        timeEst: "1–24 hr drying · 30 min after",
        costEstUsd: [0, 70],
        animation: "connector-corrosion",
        explanation:
          "Most e-bike connectors are built for splashes and heavy rain, not a directed jet. A pressure washer forces water past the seals into display housings, connector bodies, the motor cable exit and the hub bearings - and once it is in, it stays. Water bridging a signal wire pulls a throttle or brake line to a voltage the controller rejects, so the bike cuts out with the display lit. That is exactly how a wet-day electrical fault looks. Worse, water wicks along the inside of a cable from any cut in the outer sheath and reaches a connector several centimeters from where it got in, so corrosion shows up days later in an unrelated place. Condensation does a gentler version: a cold bike rolled into a warm garage sweats inside the display and the controller. Drying is the repair; the corrosion it leaves is the next job. A bike should never meet a pressure washer, and a wet port should never meet a charger.",
        fix: {
          steps: [
            {
              title: "Dry it properly, once, not a bit every day",
              body: "Unplug the affected connectors, blow them out with compressed air from a safe distance, and leave the bike upright in a warm, dry, airy space - overnight, not twenty minutes. Open any housing with a drain or a removable plug. Do not charge a pack whose port is wet, and do not use a heat gun on a connector: it deforms the seals you are trying to save.",
            },
            {
              title: "Find how the water got in",
              body: "Find the entry point: a damaged cable jacket letting water wick along the wire, a missing rubber plug in a frame grommet, a display mount that no longer seals, a torn throttle boot, or a connector left unclipped. Fix it, or the next wet week repeats the fault somewhere worse.",
            },
            {
              title: "Protect the contacts, then change how you wash",
              body: "Once dry, clean the contacts, apply a light dielectric protectant, and re-grease the seals where the design allows. Then wash the bike with a bucket, a brush and a low-pressure hose, keeping the stream away from the display, the connectors, the motor cable exit and the hubs. Never charge or switch on until everything is dry.",
              caution:
                "If a GFCI trips when you plug in the charger, there is water in the port or the charger. Resetting it again and again to force a charge is how people burn a port. Dry both, and retire a charger that has been jet-washed.",
            },
          ],
          parts: [
            {
              name: "Dielectric grease or connector protectant",
              why: "Displaces moisture and slows the corrosion a wet connector leaves behind.",
              beforeBuying: "Use a dielectric product, not a WD-40-style penetrant, which attracts grime and does not protect connectors.",
              search: "dielectric grease connector protectant spray electrical",
              estCostUsd: [7, 20],
            },
            {
              name: "Connector hoods, plugs and frame grommets",
              why: "Closes the entry point, the only permanent fix for a water-related cut-out.",
              beforeBuying: "Photograph the old grommet and measure the hole. These sizes vary more between frames than between brands.",
              search: "connector weatherproof hood rubber plug frame grommet ebike",
              estCostUsd: [5, 25],
            },
            {
              name: "Replacement connector with sealed housing",
              why: "Where a housing has taken water and started to corrode inside, sealing the old one only delays the next cut-out.",
              beforeBuying: "Match pitch, pin count and gender, and check the seal orientation before crimping anything.",
              search: "waterproof sealed connector ip67 ebike replacement",
              estCostUsd: [6, 30],
            },
          ],
        },
        escalate:
          "If the cut-outs carry on after the bike is fully dry, or you find green crust in a connector you thought was sealed, the corrosion is now the fault and the part needs replacing. Any water in the pack itself - a battery that was submerged or jet-washed - needs a professional check, not patience and a bowl of rice.",
        relatedSymptoms: ["range-collapse", "motor-dead"],
      },
    ],
  },
];
