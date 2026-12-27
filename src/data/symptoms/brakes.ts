import type { Symptom } from "../types";

/**
 * Brakes. Two paths, because riders report them separately: how the lever feels,
 * and what the thing sounds like. Both start with the same discipline - identify
 * the system before ordering anything, then prove the friction surface before
 * blaming the hydraulics.
 *
 * Everything here assumes an e-bike duty cycle. A 100 kg system at 15 mph carries
 * roughly two and a half times the energy of a 75 kg cyclist at 11 mph, and
 * kinetic energy goes up with the *square* of speed, so pads, rotors and fluid all
 * age faster than the same parts on a pedal bike. Service intervals written for a
 * bicycle are optimistic for a bike with a motor on it.
 */
export const brakeSymptoms: Symptom[] = [
  {
    id: "brake-feel",
    slug: "ebike-brake-lever-spongy-weak",
    categoryId: "brakes",
    title: "Brake lever feels spongy, sinks to the bar, or doesn't bite",
    blurb:
      "The lever is soft, pulls further than it used to, or comes right up to the handlebar. You stop slower, and squeeze earlier and harder than before.",
    common: true,
    urgent: true,
    say: ["brakes dont work", "brakes weak", "brakes soft", "brakes mushy", "brake lever to handlebar", "bleed brakes", "brake fluid leak", "no brakes", "wont stop well", "oil on brake pads", "new brake pads", "brake bleed", "bleeding brakes", "brake fluid", "brake fluid leaking", "leaking brake", "brake lost pressure", "no brake pressure", "soft brake", "mushy brake", "air in brake line", "brake hose", "brake line", "weak brakes", "brakes wont stop", "brakes fade", "brake lever goes to the bar", "adjust brakes", "mushy", "hydraulic brake", "brake not working", "brake issue", "brake problem", "brake lever stuck", "lever leaking", "leaking at lever"],
    animation: "brake-hydraulic",
    guideTitle: "Spongy or weak e-bike brake lever: fluid, pads, or cable",
    guideIntro:
      "Three faults cause almost every 'my brakes feel weird' report. Gas in a hydraulic line gives a soft, springy lever that firms up when you pump it. Worn seals give a lever that keeps sinking. Contaminated or glazed pads give a lever like a stone and a bike that won't slow down. First work out whether you have hydraulic or cable brakes - the repairs share no parts. Then accept that e-bike brakes wear faster than the manuals say, because your bike is heavier, faster, and stops more often.",
    flow: [
      "q-brake-type",
      "q-lever-behavior",
      "q-pads-and-fluid",
      "q-cable-check",
      "q-when-it-started",
    ],
    questions: [
      {
        id: "q-brake-type",
        prompt: "First: are these hydraulic or mechanical (cable) brakes?",
        why: "This splits the repair in half, and on an e-bike you can't tell from the badge. A hydraulic lever pushes a piston in a sealed bore of fluid: look for a reservoir - a sight window, a rubber cap, a box on the bar - and a bleed nipple on the caliper. A cable lever pulls a wire: a bare inner wire at the lever, a barrel adjuster, a housing loop to the caliper. Plenty of cheap e-bikes hide cable calipers in a body that looks hydraulic, and a bleed kit on one of those wastes an afternoon and a set of parts.",
        kind: "look",
        animation: "brake-hydraulic",
        steps: [
          "Look where the lever clamps to the bar. A window with liquid in it, or a screw-on cap with a rubber bladder under it, means a fluid reservoir.",
          "Trace the line to the caliper. A sealed hose with a brass nipple means hydraulic. A wire with a metal ferrule and a barrel adjuster means cable.",
          "Check the caliper. Two round piston faces facing each other across the rotor means hydraulic. A cam, a pivoting arm, or one pad moving toward a fixed pad means cable - though some cable calipers move both.",
          "If it is hydraulic, find out which fluid it takes before you buy anything. Mineral oil (Shimano, Tektro, Magura, SRAM's mountain levers) and DOT fluid (SRAM and most road-style groupsets, Hope, Formula, motorcycle-derived levers) are not interchangeable. The lever body or the manual says which. DOT in a mineral-oil system swells the seals and ruins the lever; the other way round softens the wrong rubbers just as surely.",
        ],
        tools: ["A torch", "The model number stamped on the lever body"],
        answers: [
          {
            id: "hydraulic-mineral",
            label: "Hydraulic, and it takes mineral oil",
            meaning:
              "One reservoir cap, one bleed nipple, one fluid. Buy a bleed kit made for that system.",
            evidence: [
              { cause: "air-in-line", weight: 2 },
              { cause: "sticky-caliper", weight: 1 },
            ],
          },
          {
            id: "hydraulic-dot",
            label: "Hydraulic, and it takes DOT fluid",
            meaning:
              "DOT soaks up water from the air. That's why old DOT fluid boils on a long descent and gives a spongy lever with no leak anywhere.",
            evidence: [
              { cause: "air-in-line", weight: 3 },
              { cause: "master-cylinder-wear", weight: 1 },
            ],
          },
          {
            id: "cable",
            label: "Mechanical - I can see a wire and a barrel adjuster",
            evidence: [
              { cause: "cable-stretch", weight: 4 },
              { cause: "worn-pads", weight: 1 },
              { cause: "air-in-line", weight: -5 },
              { cause: "master-cylinder-wear", weight: -5 },
            ],
          },
          {
            id: "mixed",
            label: "Different front and back",
            meaning:
              "Common on commuter and cargo bikes - hydraulic front, cable rear. Treat them as two separate problems. A soft lever at one end tells you nothing about the other.",
            evidence: [{ cause: "cable-stretch", weight: 2 }],
          },
          {
            id: "cant-tell",
            label: "I honestly can't tell",
            meaning:
              "Then buy nothing yet. Photograph the lever body, the caliper and the hose end, and ask a local shop. A bleed kit used on the wrong system is a return plus a contaminated rotor.",
            evidence: [],
          },
        ],
        branch: {
          cable: ["q-lever-behavior", "q-cable-check", "q-pads-and-fluid"],
          "hydraulic-mineral": ["q-lever-behavior", "q-pads-and-fluid"],
          "hydraulic-dot": ["q-lever-behavior", "q-pads-and-fluid"],
        },
      },
      {
        id: "q-lever-behavior",
        prompt: "Stand beside the bike, squeeze the lever hard, and hold it. What does it do?",
        why: "Spongy and weak come from different places, and you can tell them apart by feel. Gas in the fluid compresses, so the lever is soft and bouncy but still stops the bike. Lost fluid, or a seal letting pressure past, gives a lever that keeps sinking until it hits the bar. Contaminated or glazed pads give a rock-hard lever - the hydraulics are fine - and a bike that keeps going. Get this right and you'll know where to look.",
        kind: "feel",
        animation: "brake-hydraulic",
        steps: [
          "Park on flat ground, wheel down, and squeeze the lever with steady pressure for ten seconds.",
          "Call it: soft and springy, firm but long, or short and hard.",
          "Pump it five times quickly, then hold. A lever that firms up as you pump is squeezing gas, or drawing fluid past a worn seal.",
          "Get someone to watch the caliper while you squeeze. The pistons should move smoothly, and both pads should close on the rotor evenly.",
          "For cable brakes, squeeze and watch the wire where it leaves the housing at the caliper. If the wire moves but the pad barely does, the force is going in the housing, not the pads.",
        ],
        safety:
          "Do this with the bike parked, not on the road. Never do it with the wheel off the ground and the motor switched on - a spinning wheel plus a lever you're testing is how knuckles get dragged into a rotor.",
        tools: ["Nothing"],
        answers: [
          {
            id: "soft-springy",
            label: "Soft and springy, and it firms up if I pump it",
            meaning:
              "Gas in a system that should have none. Air gets in through a low reservoir, a worn lever seal, or a bleed that was never finished. Water in DOT fluid turns to vapor on a long descent and does the same from inside.",
            evidence: [
              { cause: "air-in-line", weight: 5 },
              { cause: "master-cylinder-wear", weight: 1 },
              { cause: "glazed-pads", weight: -2 },
            ],
          },
          {
            id: "collapses",
            label: "It goes straight to the bar with no pressure at all - one finger does it",
            evidence: [
              { cause: "air-in-line", weight: 4 },
              { cause: "master-cylinder-wear", weight: 4 },
              { cause: "worn-pads", weight: 1 },
            ],
            stop: true,
            stopMessage:
              "Stop. Do not ride this bike, not even to the shop round the corner. A lever that gives nothing has lost nearly all its fluid, or lost the ability to push it: a burst or unseated hose, a bleed screw that has backed out, a cracked lever bore, a pad that has fallen out of the caliper, or a caliper bolt that has let the whole body shift. Wetness on the frame, the wheel or the ground tells you which. Topping up the reservoir and hoping is not a repair - whatever opened the system is still open. And an e-bike has two and a half times the energy of a pedal bike to stop, with one brake doing it. Walk it to a mechanic. Or, if you can see the leak and fix it properly, fix it and bleed the system before the bike goes back on the road.",
            recommendService: true,
          },
          {
            id: "hard-but-weak",
            label: "Lever is hard and short, but the bike doesn't slow",
            meaning:
              "Then the hydraulics are fine. The problem is friction where the pad meets the rotor: contamination, glaze, or material that has worn away.",
            evidence: [
              { cause: "contaminated-pads", weight: 5 },
              { cause: "glazed-pads", weight: 4 },
              { cause: "worn-pads", weight: 2 },
              { cause: "air-in-line", weight: -4 },
              { cause: "master-cylinder-wear", weight: -3 },
            ],
          },
          {
            id: "grabs-late",
            label: "Nothing for most of the travel, then it bites suddenly",
            evidence: [
              { cause: "glazed-pads", weight: 3 },
              { cause: "contaminated-pads", weight: 3 },
              { cause: "sticky-caliper", weight: 3 },
              { cause: "worn-pads", weight: 2 },
            ],
          },
          {
            id: "long-but-solid",
            label: "Long travel but a consistent, firm feel, and the pads look thin",
            evidence: [
              { cause: "worn-pads", weight: 5 },
              { cause: "air-in-line", weight: 1 },
              { cause: "sticky-caliper", weight: 2 },
            ],
          },
          {
            id: "cable-travels",
            label: "The lever moves and the cable moves, but the pad barely does",
            evidence: [
              { cause: "cable-stretch", weight: 5 },
              { cause: "sticky-caliper", weight: 2 },
              { cause: "air-in-line", weight: -5 },
            ],
          },
          {
            id: "sinks-under-hard-pull",
            label: "Light pulls feel fine, but a hard, fast grab makes the lever sink",
            meaning:
              "That's the classic freebleed sign. The seal holds at low pressure and lets fluid past at high pressure, so the lever only fails when you really need it.",
            evidence: [
              { cause: "master-cylinder-wear", weight: 5 },
              { cause: "air-in-line", weight: 2 },
            ],
          },
        ],
      },
      {
        id: "q-pads-and-fluid",
        prompt: "Look at the pads, the rotor surface, and the reservoir.",
        why: "Feel ranks the suspects. This confirms them. Pad thickness, the friction face, rotor color and fluid state each point to a different fault, and you can check all four in five minutes without taking any hydraulic part off. Watch for what you can't see. Pads wear unevenly, with the inner pad far thinner than the outer, so one look through the gap is not proof.",
        kind: "look",
        animation: "brake-hydraulic",
        steps: [
          "Look through the caliper gap, or take the wheel out and lift the pads out. Measure the friction material on both. You want more than about 0.5 mm (1/50 in) above the backing plate, and roughly the same on each pad.",
          "Look at the surface. A shiny, glassy or waxy sheen is glaze from overheating. Dark stains, a wet look or drip marks mean contamination.",
          "Look at the rotor face. You want even color, no grooves you can catch a fingernail in, no blue or straw-colored heat marks, and no crack where the arms meet the braking surface.",
          "Sight down the chainstay with the rotor edge-on and spin the wheel. A wobble of more than about a millimeter will drag once per turn.",
          "Read the reservoir window or lift the diaphragm cap. Fluid should be clear to light amber. Milky means water in DOT fluid. Dark or gritty means a full fluid change, not just a bleed.",
        ],
        safety:
          "A rotor straight off a ride is hot enough to burn you through a glove. Disc brakes often reach 200°C or more on a long descent, and e-bikes run hotter because they are heavier. Let them cool before you touch them, and never judge rotor color while it is wet and hot.",
        tools: ["Torch", "Feeler gauge or a worn pad as a reference", "Metric or imperial ruler for the wobble"],
        answers: [
          {
            id: "thin",
            label: "Pads are thin - under about half a millimeter, or one is far thinner than the other",
            evidence: [
              { cause: "worn-pads", weight: 5 },
              { cause: "sticky-caliper", weight: 2 },
              { cause: "air-in-line", weight: -1 },
            ],
          },
          {
            id: "glazed-face",
            label: "Pads and/or rotor look shiny and glassy, and the material has turned dark or hard",
            evidence: [
              { cause: "glazed-pads", weight: 5 },
              { cause: "contaminated-pads", weight: 1 },
              { cause: "worn-pads", weight: -2 },
            ],
          },
          {
            id: "oily",
            label: "Oily sheen, dark wet patches on the pads, or a greasy film on the rotor",
            meaning:
              "Oil is the enemy here, and it came from somewhere: chain lube overspray, fork or shock seal oil, penetrating spray on a squeaky pivot, a leaking hub motor seal, or a hand that wiped the rotor after touching the chain.",
            evidence: [
              { cause: "contaminated-pads", weight: 5 },
              { cause: "glazed-pads", weight: 2 },
              { cause: "air-in-line", weight: -3 },
            ],
          },
          {
            id: "reservoir-bad",
            label: "Reservoir is low, milky, or has debris in it",
            meaning:
              "Fluid doesn't vanish from a closed system. It leaves through a leak or past a worn seal, and a low reservoir means air has been pulled in behind it. Find the exit before you bleed the entry.",
            evidence: [
              { cause: "air-in-line", weight: 4 },
              { cause: "master-cylinder-wear", weight: 3 },
            ],
          },
          {
            id: "rotor-heat",
            label: "Blue or straw discoloration on the rotor, cracking at the arms, or deep grooves",
            meaning:
              "That rotor has been heated past what its steel can take. It is soft, it will warp, and a cracked arm can break away under a hard stop.",
            evidence: [
              { cause: "glazed-pads", weight: 4 },
              { cause: "contaminated-pads", weight: 1 },
              { cause: "worn-pads", weight: 2 },
            ],
            recommendService: true,
          },
          {
            id: "all-looks-right",
            label: "Pads are thick, rotor looks clean, fluid is clear and full",
            meaning:
              "So the fault is in how force reaches the pads: the lever seals, the caliper pistons, or a bleed that was started and never finished.",
            evidence: [
              { cause: "master-cylinder-wear", weight: 3 },
              { cause: "air-in-line", weight: 3 },
              { cause: "sticky-caliper", weight: 3 },
              { cause: "worn-pads", weight: -3 },
              { cause: "contaminated-pads", weight: -3 },
            ],
          },
        ],
      },
      {
        id: "q-cable-check",
        prompt: "For cable brakes: find where the lever's force is being thrown away.",
        why: "A cable brake has no fluid and no bleed. Your hand pulls a wire. Force gets lost in four places, and the most common is not stretch. It is a housing end that is not seated square in its stop, or a cracked ferrule - the housing bends instead of passing the pull on. Then a wire rusted in a kinked housing, and a slipping anchor bolt. Real wire stretch comes last, and mostly happens in the first weeks of a new cable.",
        kind: "measure",
        animation: "brake-hydraulic",
        steps: [
          "Squeeze the lever and watch the wire where it leaves the housing at the caliper. The pad arm should move with the lever. If the wire slides in the clamp, the anchor bolt is loose.",
          "Run a fingertip along the last 10 cm of exposed wire at both ends, feeling for a 'whisker' - a single broken strand poking out. That wire is failing, not stretching.",
          "Check both housing ends. The ferrule must be undamaged and pushed fully home in the frame stop and the lever. A crushed or split end wastes most of your lever force.",
          "Wind the barrel adjuster nearly all the way in and reset the pad gap at the caliper. If someone wound it out to cover for wear, the lever now has less leverage.",
          "Flick the lever back after a squeeze. It should snap back. A lazy return means friction in the housing or a sticky caliper pivot.",
        ],
        tools: ["5 mm hex", "Cable cutters", "Small pick"],
        answers: [
          {
            id: "frayed",
            label: "There's a broken strand or a frayed end on the inner wire",
            meaning:
              "A fraying brake wire lets go on a hard pull - usually the one you need most. Replace the wire and the housing as a set.",
            evidence: [{ cause: "cable-stretch", weight: 5 }],
            recommendService: true,
          },
          {
            id: "slipping-clamp",
            label: "The wire slides in the anchor clamp",
            evidence: [
              { cause: "cable-stretch", weight: 4 },
              { cause: "worn-pads", weight: 1 },
            ],
          },
          {
            id: "bad-housing",
            label: "Crushed, kinked, split housing or a cracked ferrule",
            evidence: [
              { cause: "cable-stretch", weight: 5 },
              { cause: "sticky-caliper", weight: 1 },
              { cause: "air-in-line", weight: -3 },
            ],
          },
          {
            id: "sticky-caliper-feel",
            label: "Cable and housing are smooth, but the caliper arm doesn't spring back",
            meaning:
              "Then the wire is fine. A gummed pivot, or a pad stuck in its slot, means only one side of the rotor gets pushed - and it feels like a long, vague lever.",
            evidence: [
              { cause: "sticky-caliper", weight: 5 },
              { cause: "cable-stretch", weight: -2 },
              { cause: "worn-pads", weight: 2 },
            ],
          },
          {
            id: "cable-fine",
            label: "Wire, housing, clamp and return are all fine",
            evidence: [
              { cause: "cable-stretch", weight: -4 },
              { cause: "worn-pads", weight: 3 },
              { cause: "contaminated-pads", weight: 2 },
              { cause: "glazed-pads", weight: 2 },
            ],
          },
        ],
      },
      {
        id: "q-when-it-started",
        prompt: "When did the change happen, and what happened just before it?",
        why: "Brake faults come with a history, and the history is cheaper than any tool. A lever that was fine yesterday and went soft on a long descent is vapor in hot fluid, not a leak. A soft lever after someone opened the system is trapped air. Bite that vanished after you lubed the chain is contamination. A lever that slowly lengthened over weeks is wear or cable bedding-in. Guess wrong here and you'll buy a bleed kit when you needed pads.",
        kind: "spec",
        animation: "brake-hydraulic",
        answers: [
          {
            id: "after-descent",
            label: "During or after a long hill descent, or after hard braking",
            meaning:
              "Heat. Water in DOT fluid boils at a far lower temperature than the fluid itself. So a system that has soaked up moisture for a year will vapor-lock on a descent, even though it tests fine on the flat.",
            evidence: [
              { cause: "air-in-line", weight: 4 },
              { cause: "glazed-pads", weight: 3 },
              { cause: "master-cylinder-wear", weight: 1 },
            ],
          },
          {
            id: "after-work",
            label: "Right after the brakes were bled, pads changed, or the wheel removed",
            evidence: [
              { cause: "air-in-line", weight: 5 },
              { cause: "contaminated-pads", weight: 2 },
              { cause: "sticky-caliper", weight: 2 },
            ],
          },
          {
            id: "after-lube",
            label: "After I sprayed lubricant, cleaner, or penetrating oil anywhere near the wheel",
            evidence: [
              { cause: "contaminated-pads", weight: 5 },
              { cause: "glazed-pads", weight: 1 },
              { cause: "air-in-line", weight: -3 },
            ],
          },
          {
            id: "gradual",
            label: "Gradually, over weeks or months",
            evidence: [
              { cause: "worn-pads", weight: 3 },
              { cause: "cable-stretch", weight: 3 },
              { cause: "air-in-line", weight: 2 },
              { cause: "master-cylinder-wear", weight: 2 },
              { cause: "sticky-caliper", weight: 1 },
            ],
          },
          {
            id: "sudden-no-work",
            label: "Suddenly, with no work done and nothing sprayed",
            meaning:
              "Then there is a leak or a failed seal. Look for wetness on the hose, at the banjo fittings, around the lever pivot and behind the caliper. Fluid does not evaporate.",
            evidence: [
              { cause: "air-in-line", weight: 4 },
              { cause: "master-cylinder-wear", weight: 4 },
            ],
            recommendService: true,
          },
          {
            id: "sitting",
            label: "After the bike has stood for months, or the pistons look dirty",
            evidence: [
              { cause: "sticky-caliper", weight: 5 },
              { cause: "air-in-line", weight: 2 },
              { cause: "master-cylinder-wear", weight: 2 },
            ],
          },
        ],
      },
    ],
    causes: [
      {
        id: "air-in-line",
        name: "Air or vapor in the hydraulic line",
        summary:
          "Fluid doesn't compress; trapped gas does. A soft, springy lever that firms up when you pump it is a bleed waiting to happen.",
        prior: 3,
        severity: "moderate",
        diyLevel: "intermediate",
        timeEst: "45–90 min per lever",
        costEstUsd: [25, 140],
        animation: "brake-hydraulic",
        explanation:
          "Hydraulic brakes work because liquid barely compresses: whatever your lever moves arrives at the caliper and pushes the pistons. Gas doesn't. A bubble in the line squashes under your squeeze, so lever travel goes into shrinking it instead of clamping the rotor - the springy feel. Pumping helps because it gathers the bubble and moves it to the reservoir. Gas gets in two ways: a reservoir that ran low, a leaking fitting, or a bleed stopped too soon; or, and most people miss this, DOT fluid soaking up moisture from the air. Water boils at around 100°C; DOT 4 boils above 230°C dry. On a long descent with an e-bike's weight behind it, that water flashes to vapor and the lever goes soft with no leak anywhere. That's why a scheduled fluid change beats an extra bleed.",
        fix: {
          steps: [
            {
              title: "Confirm it's gas, and find why it got in",
              body: "Check the reservoir level, then look for wetness on the hose, the banjo fittings and the lever pivot. Bleeding a system that is still leaking buys you one firm day. Dark or milky fluid means a full fluid change, not a top-up bleed.",
            },
            {
              title: "Set up and bleed with the right kit",
              body: "Level the bike so the reservoir sits upright. Fit the correct adapter to the caliper nipple, and put a bleed block or clean pad spacer in the caliper so the pistons can't shoot out. Keep the reservoir open and topped up so the master cylinder never runs dry. Pushing fluid up from the caliper with a syringe is the easiest one-person method: push clean fluid in slowly, watch for bubbles at the reservoir, cap it when they stop, then close the nipple while fluid is still flowing and wipe up with a clean rag.",
              caution:
                "Never squeeze the lever with the pads and spacer out, unless you are pushing the pistons back and are ready to catch them. A piston with nothing in front of it can shoot out and spray fluid. Keep fluid off the rotor and pads - one drop of DOT on a pad means a new pad.",
            },
            {
              title: "Test it, then check again over two days",
              body: "The lever should be firm, with short travel and no springiness. Refit the wheel, check for rub, then test from walking pace up in a safe empty area. If it goes soft again within a day or two, air is getting in somewhere or the seal is letting pressure past. That's the master cylinder, not a bad bleed.",
            },
            {
              title: "Bleed at the nipple, not by pumping on an open valve",
              body: "Stand the bike so the reservoir sits level, fit the adapter that actually fits your nipple, and run clear tubing into a jar. Crack the nipple, squeeze the lever slowly, then close the nipple *before* you let the lever come back. Pumping with the valve open pulls air back past the threads and you will chase bubbles all afternoon. Watch the stream instead of counting strokes: a clear, steady flow with no bubbles is the end point.",
              caution: "Check the reservoir every few strokes and top it up before it reads low. If it runs dry, start again from the top - air in the master cylinder takes far longer to shift than air at the caliper.",
            },
            {
              title: "Protect the paint and the pads while the system is open",
              body: "Wrap a rag around the nipple and the lever body before you start; brake fluid strips paint and swells rubber. Leave the bleed block or a clean pad spacer in the caliper so a stray lever pull cannot push a piston out. Never reuse the fluid that came out, however clean it looks.",
            },
          ],
          parts: [
            {
              name: "Bleed kit matched to your lever's fluid type and nipple",
              why: "The right adapters and tubing make a one-person job possible. Makeshift tubing lets air back in.",
              beforeBuying:
                "Work out mineral oil versus DOT first. A DOT kit used on a mineral-oil lever damages the seals the moment you use it. Then check the bleed nipple size and adapter shape for your exact lever model. 'Universal' kits miss the awkward ones.",
              search: "hydraulic disc brake bleed kit mineral oil",
              estCostUsd: [25, 70],
            },
            {
              name: "Fresh, sealed fluid in the correct spec",
              why: "You need enough to flush the whole circuit, not just top up.",
              beforeBuying:
                "DOT 4 and DOT 5.1 soak up water from the air. Buy small sealed bottles and never use one that's been open for months. Never use DOT 5 (silicone-based) unless the maker says it's compatible. Never put alcohol-based brake cleaner in a lever bore to 'clean' it - it foams in the master cylinder for days.",
              search: "brake fluid DOT 4 sealed bottle small volume",
              estCostUsd: [8, 22],
            },
            {
              name: "Pad spacer / bleed block",
              why: "Keeps the pistons seated while you work and protects the new pads from fluid.",
              beforeBuying: "They are caliper-specific in shape. Buy for the caliper model, not the bike brand.",
              search: "disc brake bleed block spacer pair",
              estCostUsd: [8, 20],
            },
          ],
        },
        escalate:
          "If the lever goes soft again within days of a proper bleed, stop bleeding it. You have a leak you haven't found, or a failed master cylinder. A third bleed only moves the problem.",
        premium: true,
        relatedSymptoms: ["brake-noise"],
      },
      {
        id: "worn-pads",
        name: "Friction material worn out",
        summary:
          "The boring answer, and on an e-bike it comes round far sooner than the manuals say.",
        prior: 3,
        severity: "moderate",
        diyLevel: "basic",
        timeEst: "20–40 min per caliper",
        costEstUsd: [15, 70],
        animation: "brake-hydraulic",
        explanation:
          "Braking turns movement energy into heat in a couple of square centimeters of pad. Energy rises with the square of speed, so a 100 kg rider and bike at 15 mph has to dump roughly two and a half times the energy of a 75 kg cyclist at 11 mph - and an e-bike does it far more often, because it accelerates harder between stops. So pad material thins quickly, and unevenly: a piston that retracts less keeps its pad hotter and wears it faster, and on a cable caliper the moving pad does nearly all the work. Replace pads in pairs per wheel, because one thick and one thin clamp unevenly and make the lever feel wrong. Below about 0.5 mm you are close to the backing plate, and steel on steel is a fast, expensive, loud way to learn that.",
        fix: {
          steps: [
            {
              title: "Measure rather than eyeball",
              body: "Take the wheel out and remove the pads. Measure the friction material, not the backing plate, at the thickest point away from the wear slots, and compare the two. A 0.5 mm feeler gauge is a quick check: thinner than the gauge means finished.",
            },
            {
              title: "Clean and check the caliper while it's open",
              body: "Blow out the dust, scrape the pad pocket clean, and check the pistons pull back evenly. With the pads out, press the lever *slowly* and watch the pistons come out. Stop before one leaves its bore, and never let one shoot out - the system then needs a full bleed.",
              caution:
                "Do not press the lever with the pads out unless you are ready to push the pistons back square afterwards. A piston that shoots out means lost fluid and air in the line.",
            },
            {
              title: "Fit new pads and bed them in",
              body: "Put a film of high-temperature paste on the pad backing ears only - never near the friction face. Refit the retaining pin and spring, center the caliper, then bed the pads in on a quiet road: ten or fifteen firm stops from around 15 mph, each down to walking pace, with a couple of minutes to cool between. This lays an even layer of pad material on the rotor. Skip it and new pads can squeal or feel weak for a few weeks.",
            },
          ],
          parts: [
            {
              name: "Pads for your caliper model, in the right compound",
              why: "Fit by caliper, not by bike brand - the same lever model appears under dozens of frames.",
              beforeBuying:
                "Choose the compound on purpose. Resin/organic: quiet, bites hard cold, wears quickly on a heavy bike. Sintered/metallic: lasts longer and stays consistent hot, squeals until warm, and glazes if it never gets hot enough. Cargo riders and heavier riders usually want the harder compound. Gentle commuters often find metal pads never come alive.",
              search: "sintered disc brake pads ebike pair",
              estCostUsd: [15, 45],
            },
            {
              name: "High-temperature pad paste or ceramic grease",
              why: "Stops the pads seizing in their pocket - the difference between a pair that wears evenly and one that wears crooked.",
              beforeBuying:
                "It must be rated for brake temperatures, and goes on the back and edges only. Any grease that reaches the friction face or the rotor ruins the pads you just bought.",
              search: "brake caliper paste high temperature ceramic anti squeal",
              estCostUsd: [6, 16],
            },
          ],
        },
        relatedSymptoms: ["brake-noise"],
      },
      {
        id: "contaminated-pads",
        name: "Oil or grease on the pads and rotor",
        summary:
          "Hard lever, no braking, and a shiny wet film on the rotor. Pads are porous, and a soaked pad usually can't be saved.",
        prior: 2,
        severity: "serious",
        diyLevel: "intermediate",
        timeEst: "1–2 hr including drying",
        costEstUsd: [20, 120],
        animation: "brake-hydraulic",
        explanation:
          "Pad material is porous on purpose - sintered pads are bonded granules with gaps between them, resin pads are minerals in a rubber binder. Both act like a wick. Oil soaks deep in within a few braking cycles, so the contamination isn't on the surface, it's *in* the pad. Scuff the face and you get an hour of decent braking; then the oil works back out. A rotor is solid steel, so contamination sits on the surface and can be cleaned off - which is why a dirty rotor ruins the next pads you fit. Replace the pads and clean or replace the rotor together, and find the source or you'll do it twice. Usual sources: chain lube overspray, fork or shock oil, a leaking hub motor seal, and penetrating spray on a squeaking brake - the classic self-inflicted one. 'WD-40' products are penetrants and cleaners, not brake lubricants, and they travel.",
        fix: {
          steps: [
            {
              title: "Find and stop the source",
              body: "Wipe the chain, check the fork seals for a ring of oil below the wipers, look behind the chainring for flung lube, and check whether anyone has sprayed anything near the wheel. Until you fix the source, cleaning is pointless.",
            },
            {
              title: "Clean the rotor properly",
              body: "Wash the rotor with hot water and degreaser, or a dedicated disc brake cleaner. Scuff the face with a fresh scotch-brite pad or 240-grit paper on a flat block, working around the disc, then finish with a clean lint-free cloth and isopropyl. If the disc was hot and soaked, or is still deeply stained, replace it - a new rotor is cheaper than a second set of pads.",
            },
            {
              title: "Decide honestly on the pads, then bed in the ones you keep",
              body: "Light surface contamination can be scuffed off on a flat plate with 120–180 grit paper, then degreased and dried. Pads that were dripping, or that still smell of oil after scuffing, are finished: the oil is inside the material. Some riders bake pads to drive the oil out. It damages the binder, warps the plate, and rarely lasts as long as a new pair. Handle cleaned rotors and new pads by the edges, bed them in with a dozen firm stops, and check the surface again after a few rides. A shine that comes back that fast means the contamination is still there.",
              caution:
                "Never sand a pad on a belt sander, and never go deeper than the wear slots allow. You can't put that material back, and thin pads fade early.",
            },
          ],
          parts: [
            {
              name: "Replacement pads for the contaminated pair",
              why: "Pads are the part that has to go in this fault. The oil is inside them.",
              beforeBuying:
                "Don't fit your cheapest spare set to 'test' the cleaning job. Cheap resin on a dirty rotor is how people end up buying two sets. Get the right compound for your weight and your riding.",
              search: "disc brake pads caliper model replacement pair",
              estCostUsd: [15, 45],
            },
            {
              name: "Disc brake cleaner / degreaser and abrasive pads",
              why: "Cleans the rotor without leaving a film, and scuffs the surface so new pad material can grip it.",
              beforeBuying:
                "Not carb cleaner, not petrol, not a multi-purpose spray, and not a 'chain wash' meant to leave a protective film. Use dedicated brake cleaner, or plain isopropyl plus a scuffing pad.",
              search: "disc brake cleaner aerosol abrasive scotch brite pad",
              estCostUsd: [8, 20],
            },
            {
              name: "Replacement rotor",
              why: "For a disc that was hot and soaked, or that won't come clean.",
              beforeBuying:
                "Match the diameter and the mounting (6-bolt versus centerlock). Going larger needs an adapter; going smaller leaves an unmachined lip on the frame.",
              search: "ebike disc brake rotor 180mm 6 bolt",
              estCostUsd: [25, 90],
            },
          ],
        },
        escalate:
          "If contamination keeps coming back and you can't see a source, it is often a hub motor seal or a fork seal pushing oil out under load. That's a mechanical job with the wheel in your hand, not a parts question.",
        relatedSymptoms: ["brake-noise"],
      },
      {
        id: "glazed-pads",
        name: "Glazed pads and rotor from overheating",
        summary:
          "Hard lever, shiny pads, a mirror band on the rotor, and braking that fades the moment you need it.",
        prior: 2,
        severity: "moderate",
        diyLevel: "intermediate",
        timeEst: "45–90 min",
        costEstUsd: [20, 130],
        animation: "rotor-rub",
        explanation:
          "Pad material works by tearing itself against the rotor and leaving a thin layer behind. Overheat it and the binder burns off the surface, and the minerals fuse into a hard, glassy skin. The rotor does the same, polishing into a slick band. Grip collapses, so you brake harder, which makes more heat and more glaze - a loop that ends with a shiny disc and a long, hard lever. Glazing also happens at the other extreme: sintered pads that never get hot enough collect resin from their own binder and from brake dust. That's why a gentle commuter with 'performance' metal pads often reports brakes that do nothing until they're warm. Look for the combination: glossy pad faces, a polished band on the rotor, a disc gone straw or blue, and pads that measure fine but do nothing.",
        fix: {
          steps: [
            {
              title: "Scuff or replace, depending on how deep it goes",
              body: "Light surface glaze comes off. Lay 120–180 grit paper on a flat block and rub the pad faces until dull, porous material shows across the whole surface, then degrease. If the shine comes back within a few rides of sanding, the binder is cooked through and the pads are finished.",
            },
            {
              title: "Renew the rotor's braking surface",
              body: "Scuff the rotor faces with an abrasive pad and solvent, then check how true it runs and how thick it is. A rotor that has gone blue, is visibly grooved, or is near its printed minimum thickness is scrap. Glaze on a heat-softened disc will only come back, and a thin disc sheds heat worse than a thick one.",
            },
            {
              title: "Change the way you use them",
              body: "Bed new pads in with a series of firm stops, not one panic pull. On descents, use lower gears and coast where you can, and brake in firm bursts with cooling time instead of dragging the levers. If your routes include long hills, fit rotors one size up if the frame allows, and a harder pad compound.",
            },
          ],
          parts: [
            {
              name: "Pads in a compound suited to your riding",
              why: "The right compound stops the glaze returning: harder for weight and speed, resin for quiet cold-weather commuting.",
              beforeBuying:
                "Check whether your caliper has an e-bike-specific pad listing. E-bike compounds have a bigger friction area and a tougher binder; a standard bicycle pad fits the same caliper but lasts half as long.",
              search: "ebike specific sintered disc brake pads caliper model",
              estCostUsd: [18, 50],
            },
            {
              name: "Replacement rotor, possibly larger diameter",
              why: "Gives you a proper friction surface again, and one size up adds heat capacity - which is what an e-bike needs.",
              beforeBuying:
                "Check the post-mount adapter size you already have, and the biggest rotor the maker allows, before ordering a larger disc. The wrong adapter leaves the caliper at the end of its adjustment range.",
              search: "brake rotor 180mm 203mm 6 bolt ebike adapter",
              estCostUsd: [30, 110],
            },
          ],
        },
        escalate:
          "A rotor with blue heat marks, cracks where the arms meet, or grooves you can catch a fingernail in is a safety item, not a cosmetic one. Replace it, and find out why it got that hot. Usually a sticking piston.",
        relatedSymptoms: ["brake-noise"],
      },
      {
        id: "cable-stretch",
        name: "Stretched, frayed, or binding cable (mechanical brakes)",
        summary:
          "On a cable brake, long travel almost always means force is being lost in the housing - not a soft lever.",
        prior: 2,
        severity: "serious",
        diyLevel: "basic",
        timeEst: "30–60 min per brake",
        costEstUsd: [10, 45],
        animation: "brake-hydraulic",
        explanation:
          "A cable lever pulls a stainless wire through a sealed housing, and every joint on that route eats travel. New wire 'seats' as the strands settle around the ferrules and the housing ends compress - a few millimeters gone in the first weeks, often mistaken for a fault. After that the losses come from crushed or kinked housing, a ferrule that isn't square in its stop, grit and rust from a split end cap, and a slipping anchor bolt. A fraying wire is a different fault. Strands break at the clamp, or where the wire bends over the lever's pulley, and the rest carry the load until they can't - a lever that suddenly goes to the bar with a bang. So a whisker of broken wire means replacement, not lubrication. On an e-bike it takes more cable force for the same clamping, so housing friction costs you proportionally more stopping power.",
        fix: {
          steps: [
            {
              title: "Replace wire and housing as a set",
              body: "Old wire inside new housing just wears the new housing out. Pull both. Cut the housing square with proper cable cutters - side cutters crush the round wire inside. File the bore clean, then dry-fit so every end sits fully in its stop with the ferrule undamaged.",
              caution:
                "Never use a grinding wheel or pliers to cut housing - a deformed end won't seat and the brake loses travel before you ever notice.",
            },
            {
              title: "Lubricate the right places",
              body: "A drop of light oil inside the housing and along the wire before fitting, plus a little grease on the caliper pivot. No oil near the rotor or pads, and wipe the wire clean after routing so flung oil doesn't reach the disc.",
            },
            {
              title: "Set it up properly, then check again after a ride",
              body: "With the barrel adjuster nearly closed, set the pad gap at the caliper to roughly a hair's breadth either side of the rotor. Anchor the wire snug, pulling out the slack before you tighten, and take up the last of the travel at the barrel. A new cable beds in, so expect to tighten it once more after the first ride.",
            },
          ],
          parts: [
            {
              name: "Brake inner wire and hose-end housing set",
              why: "The whole repair, and cheap enough that doing it properly costs little more than doing it twice.",
              beforeBuying:
                "Brake housing is not shift housing. Shift housing has a thinner wall and crushes under brake loads, giving a spongy lever you'll blame on something else. Buy housing with the right end caps for your barrel adjusters, and the right wire diameter and end type (pillar versus button) for your levers.",
              search: "bicycle brake cable housing set barrel end caps",
              estCostUsd: [10, 32],
            },
            {
              name: "Cable puller or a third-hand clamp",
              why: "Lets you pull the wire tight without stretching it with your thumbs, which is how anchoring goes wrong.",
              beforeBuying: "Optional - a pair of pliers and patience work, but they also bruise the wire.",
              search: "bicycle cable puller tool brake",
              estCostUsd: [8, 25],
            },
          ],
        },
        escalate:
          "If you're replacing cables every couple of months to keep the same poor power, cable brakes are the wrong system for your bike's weight. A proper e-bike hydraulic lever and caliper is the real upgrade - and it's cheaper than another year of wires.",
      },
      {
        id: "master-cylinder-wear",
        name: "Worn lever seals (hydraulic freebleed)",
        summary:
          "The lever sinks when you grab it hard, even though the pads are thick, the fluid is full, and a bleed didn't help.",
        prior: 1,
        severity: "serious",
        diyLevel: "intermediate",
        timeEst: "1–2 hr, or a shop visit",
        costEstUsd: [30, 260],
        animation: "brake-hydraulic",
        explanation:
          "The pressure in a hydraulic brake comes from a small piston and rubber cup seal inside the lever body - the master cylinder, working like a motorcycle's. Two things go wrong there. The seal and bore wear, or the seal hardens with age and heat, and high pressure squeezes past the edge instead of reaching the caliper. Light pulls feel normal, but a hard grab sends the lever to the bar. That's why it's called a freebleed, and why it's so easy to mistake for air. The other fault is a scored or corroded bore: grit from a worn caliper, or the wrong fluid attacking the rubber, leaves a ring the seal can never close against. The tell-tale sign: after a proper bleed the lever is fine for a day, then the sinking comes back. Seals don't let air in, so the bleed fixed the symptom, not the cause. A bent pivot from a dropped bike, or a cracked reservoir-cap vent that draws air in on release, does the same. Check both before you blame the seals.",
        fix: {
          steps: [
            {
              title: "Prove the pressure is slipping past the seal",
              body: "With the pads confirmed thick and the reservoir full, hold the lever at a steady hard pull for ten seconds. If it keeps moving and nothing is wet on the hose, the fittings or the lever, the pressure is slipping past the seal inside the bore, not leaking out of the system.",
            },
            {
              title: "Inspect before you order",
              body: "Look at the bore and piston through the reservoir opening. A scored ring, corrosion or swollen rubber tells you what failed. Check the lever pivot isn't bent, and the cap and its vent aren't cracked.",
              caution:
                "Swollen, mushy rubber means the wrong fluid has already been used. Every seal in the system is damaged, and the caliper must be flushed too. A lever-only repair on a contaminated system won't hold.",
            },
            {
              title: "Rebuild or replace, then bleed",
              body: "Rebuild only if your lever model really has a seal kit. Few do. Fit new seals with clean fluid on them, then bleed the whole circuit. On sealed motorcycle-derived levers with a scored bore, replacing the master cylinder is the honest answer - a seal kit will fail within weeks.",
            },
          ],
          parts: [
            {
              name: "Master cylinder seal/rebuild kit for the exact lever model",
              why: "Pennies against a new lever, and correct where the bore is still smooth.",
              beforeBuying:
                "Search by the model number cast into the lever body, not the bike brand. Seals are size- and fluid-specific, and plenty of popular levers have no kit at all. Check it exists before you take anything apart.",
              search: "hydraulic brake master cylinder seal kit lever model rebuild",
              estCostUsd: [12, 40],
            },
            {
              name: "Complete replacement lever/master cylinder",
              why: "The practical fix for a scored bore, a sealed lever, or a model with no seals available.",
              beforeBuying:
                "Match the fluid type (mineral versus DOT - that decides the seals), the hose fitting and thread, the bar clamp diameter, and whether your bike needs the lever to carry an electrical cutoff connector. A lever without the cutoff can leave the assist running while you brake.",
              search: "ebike hydraulic brake lever mineral oil OR dot replacement",
              estCostUsd: [40, 200],
            },
          ],
        },
        escalate:
          "A lever that sinks under load is a lever that will one day reach the bar. If you don't have bleed tools, the right fluid and a way to check the bore, have a shop replace and bleed it. This is the one brake fault where 'good enough' isn't.",
        relatedSymptoms: ["brake-noise"],
      },
      {
        id: "sticky-caliper",
        name: "Sluggish pistons, seized pad, or a caliper that isn't centered",
        summary:
          "Drag, heat, a long lever, and bite that arrives late - the pads never fully let go, or never fully arrive.",
        prior: 2,
        severity: "moderate",
        diyLevel: "intermediate",
        timeEst: "40–90 min",
        costEstUsd: [10, 90],
        animation: "rotor-rub",
        explanation:
          "Pressure pushes hydraulic pistons out. What pulls them back is the tiny twist of their square-section rubber seal - the whole retraction mechanism, and it fails quietly. Moisture and brake dust get past the seal lip, the aluminum bore corrodes, the piston stops moving freely, and the pad stays in contact. Now the caliper must fight its own drag to apply the other pad. So the lever feels long and vague, the rotor runs hot, and heat glazes the surface locally. That is how one sticky piston ends up costing you pads, a rotor *and* a bleed. The cable version is a pad rusted into its pocket, or an arm gummed with old grease: the pad doesn't move toward the rotor when it should, and doesn't come back when it should. A caliper bolted on off-center, or fitted over dirty mounting faces, clamps unevenly - it feels like a soft lever, but shows up as uneven pad wear.",
        fix: {
          steps: [
            {
              title: "Look at pad position with the wheel out",
              body: "With the lever released, both pads should sit roughly the same distance from the rotor. One pad pressed against the disc while the other is clear means a piston that isn't pulling back, or a pad jammed in its slot.",
            },
            {
              title: "Free the pistons and clean the bores",
              body: "Remove the pads and the caliper. Push the pistons back in square with a clean, flat tool while the reservoir is open, and watch for one that refuses. If a piston is sticky, take it out, clean the bore and the seal ring, and refit it with a film of fresh correct fluid on the seal. Never lever a piston back with a screwdriver against the pad pocket - you'll score the bore and chip the seal.",
              caution:
                "Do not use compressed air to blow a piston out unless you are holding it. It comes out with no warning and sprays the workshop with fluid.",
            },
            {
              title: "Clean the hardware and re-center",
              body: "Scrape the pad pockets and the anti-rattle spring clean, and grease the pad backs and ears only. Refit the caliper on clean mounting faces and tighten the mount bolts evenly, opposite each other, so the body sits square. Then check the rotor sits centered between the pads with the wheel fully closed.",
            },
          ],
          parts: [
            {
              name: "Piston seal kit for the caliper model",
              why: "Stops fluid leaking past a hardened seal once the piston is free again.",
              beforeBuying:
                "A piston that had to be forced back usually means the bore is corroded too. A scratched or pitted bore will eat a new seal in weeks, and the caliper needs replacing instead.",
              search: "disc brake caliper piston seal kit model number",
              estCostUsd: [8, 30],
            },
            {
              name: "Caliper cleaning and anti-rattle service kit (spring, pins, paste)",
              why: "Most 'sticky pad' complaints are a corroded pocket and a worn retainer, both cheap.",
              beforeBuying: "Buy by caliper model. Pad retainers are shaped parts, and only near-universal within one brand's range.",
              search: "disc brake caliper pad retainer spring anti rattle kit",
              estCostUsd: [6, 20],
            },
            {
              name: "Replacement caliper",
              why: "For pitted bores, or a body that a previous owner's clever repair has cracked and welded.",
              beforeBuying:
                "Check the rotor size it fits, the mount standard (post mount versus flat mount, plus the adapter that goes with it) and the hose fitting thread. Calipers are not cross-compatible between those standards.",
              search: "ebike hydraulic brake caliper replacement post mount",
              estCostUsd: [40, 180],
            },
          ],
        },
        escalate:
          "A caliper with a pitted bore, a piston that has to come out and go back in against spring pressure, and a full bleed afterwards is a bench job. If the drag comes back within a month of a clean, it's the bore, not your technique.",
        relatedSymptoms: ["brake-noise"],
      },
    ],
  },

  {
    id: "brake-noise",
    slug: "ebike-brakes-squealing-rubbing-ticking",
    categoryId: "brakes",
    title: "Brakes squeal, squeak, or tick and rub all the time",
    blurb:
      "A high squeal when you brake, a squeal that only happens in the wet, a tick once per wheel turn while coasting, or a low groan you feel through the lever.",
    say: ["brakes squeal", "brakes squeak", "brakes squeaking", "brakes grinding", "brake rubbing", "rotor rubbing", "disc rubbing", "warped rotor", "bent rotor", "warped disc", "noisy brakes", "ticking brake", "brake ticks", "brakes are loud", "loud brakes", "brakes screech", "screeching brakes", "brakes grind", "grinding brakes", "brakes scrape", "pad rubbing", "pads drag", "pad dragging on rotor", "rotor bent", "brakes noisy when wet"],
    animation: "rotor-rub",
    guideTitle: "Why e-bike brakes squeal, tick, or grind - and which of those is a real problem",
    guideIntro:
      "Brake noise is vibration, and vibration needs a force, a frequency, and something loose enough to ring. That's why most squealing brakes need adjustment, not parts - pad alignment, a rotor a fraction of a millimeter out, a shim that hasn't settled, or a compound that sings until it's hot. A few noises mean something is failing. Metal on metal means the pads are gone. A groan you can feel means a caliper that isn't clamped solid. A grind with a heat-blue rotor means a disc past its service life. This page sorts them by ear first and wallet second, and says which fixes are free.",
    flow: [
      "q-noise-kind",
      "q-spin-test",
      "q-hardware-tight",
      "q-pad-surface",
      "q-pad-compound",
    ],
    questions: [
      {
        id: "q-noise-kind",
        prompt: "What does it sound like, and when exactly does it happen?",
        why: "Each noise has its own cause, and the bike tells you which one you have. A tick once per wheel turn while coasting is geometry - something touches and lets go as the disc turns. A squeal only under braking is the pad material and the state of its surface. A squeal loudest on the first stop after rain, then gone, is normal for a metal pad. A harsh grinding you can feel through the lever is metal on metal - a repair, not a tune-up. A groan with a shudder is a loose part ringing.",
        kind: "listen",
        animation: "rotor-rub",
        steps: [
          "Ride slowly and note which brake makes the noise, and whether it changes when you lightly squeeze one lever while coasting.",
          "Listen on the first stop after a wet ride, and again after half a dozen stops once everything is dry and warm.",
          "Note whether the noise is there while coasting with no lever applied at all.",
          "Feel for it. Put a hand near (not on) the lever and the bar, and see whether you feel a shudder or pulsing with the noise.",
        ],
        answers: [
          {
            id: "tick-coasting",
            label: "A tick or swish once per wheel revolution, even when I'm not braking",
            meaning:
              "It's a geometry problem. Something comes within a hair of something else once per turn: a rotor that isn't true, a caliper that isn't centered, or a wheel that isn't seated.",
            evidence: [
              { cause: "alignment-rub", weight: 5 },
              { cause: "loose-hardware", weight: 2 },
              { cause: "worn-through", weight: -3 },
            ],
          },
          {
            id: "squeal-braking",
            label: "High squeal when I brake that settles as they warm up",
            evidence: [
              { cause: "pad-resonance", weight: 4 },
              { cause: "contaminated-pads", weight: 2 },
              { cause: "glazed-pads", weight: 1 },
            ],
          },
          {
            id: "squeal-wet",
            label: "Only when wet, or on the first stops after rain - then it's silent",
            meaning:
              "Normal for sintered/metallic pads. A thin film of oxide and water sits between pad and rotor for a few stops until both boil off. Annoying, not wrong, and it needs no repair.",
            evidence: [
              { cause: "pad-resonance", weight: 5 },
              { cause: "glazed-pads", weight: 1 },
              { cause: "alignment-rub", weight: -2 },
              { cause: "contaminated-pads", weight: -1 },
            ],
          },
          {
            id: "squeal-new",
            label: "Started when the pads or rotor were new",
            evidence: [
              { cause: "pad-resonance", weight: 4 },
              { cause: "glazed-pads", weight: 3 },
              { cause: "alignment-rub", weight: 2 },
            ],
          },
          {
            id: "grinding",
            label: "A harsh grinding or scraping that I can feel in the lever",
            meaning:
              "That's metal on metal. The friction material is gone and the steel backing plate is cutting the rotor. Stop using that brake and look at it.",
            evidence: [
              { cause: "worn-through", weight: 5 },
              { cause: "contaminated-pads", weight: -2 },
              { cause: "pad-resonance", weight: -4 },
            ],
            recommendService: true,
          },
          {
            id: "groan-shudder",
            label: "A low groan or creak, sometimes with a shudder when I brake",
            evidence: [
              { cause: "loose-hardware", weight: 4 },
              { cause: "glazed-pads", weight: 2 },
              { cause: "contaminated-pads", weight: 2 },
              { cause: "sticking-pistons", weight: 1 },
            ],
          },
          {
            id: "drag-constant",
            label: "A steady swishing drag that's there all the time, not a tick",
            evidence: [
              { cause: "alignment-rub", weight: 3 },
              { cause: "sticking-pistons", weight: 5 },
              { cause: "pad-resonance", weight: -1 },
            ],
          },
        ],
      },
      {
        id: "q-spin-test",
        prompt: "Lift the wheel, spin it, and watch the gap between pad and rotor.",
        why: "This tells alignment problems apart from friction-surface problems in a minute, and it catches the free fix riders miss most: a wheel or axle that wasn't closed fully. The rotor sits between the pads with a gap of a fraction of a millimeter, so a wheel a millimeter proud in the dropout is enough to rub all the time. Sight down the chainstay with the disc edge-on and the wobble shows. Most 'bent rotors' are a fraction of a millimeter out, and truing one takes five minutes with a clean adjustable wrench, not a new disc.",
        kind: "look",
        animation: "rotor-rub",
        steps: [
          "Switch the bike off and make sure the wheel can't be driven. Then hold the bike so the wheel hangs free.",
          "Spin it and watch the gap between pad and rotor on both sides. Then sight along the chainstay at the rotor edge to check how true it runs.",
          "Time the tick against the valve. Once per turn at the rotor means a bent disc or alignment. Twice, or in step with the tire, means a buckled rim or a tire touching the frame.",
          "Squeeze the lever firmly while the wheel spins. If the rub disappears under clamping load, the caliper is off-center or the pads are set up for the wrong side.",
          "Remove the wheel, blow out the caliper, refit the wheel with the axle fully closed and the quick-release/cassette side seated home in the dropouts, then spin it again.",
        ],
        safety:
          "Keep hands, sleeves and cable ties away from a spinning rotor and the chainring. Make sure the assist can't switch on while a hand is near the wheel.",
        tools: ["No tools for the test", "Axle lever or 15 mm/m6 socket for refitting"],
        answers: [
          {
            id: "fixed-by-axle",
            label: "The rub went away after I re-seated the wheel and closed the axle properly",
            meaning:
              "The most common cause of a 'new' rub after a puncture or a clean. Nothing is broken. The wheel just wasn't home in the dropouts.",
            evidence: [
              { cause: "alignment-rub", weight: 4 },
              { cause: "loose-hardware", weight: 2 },
              { cause: "glazed-pads", weight: -2 },
            ],
          },
          {
            id: "visible-wobble",
            label: "I can see the rotor wobble - it touches and releases once per turn",
            evidence: [
              { cause: "alignment-rub", weight: 5 },
              { cause: "sticking-pistons", weight: -1 },
            ],
          },
          {
            id: "even-drag",
            label: "No wobble, but both pads are lightly touching all the way round",
            evidence: [
              { cause: "sticking-pistons", weight: 5 },
              { cause: "alignment-rub", weight: 2 },
              { cause: "pad-resonance", weight: -2 },
            ],
          },
          {
            id: "stops-when-braking",
            label: "It rubs free, and stops rubbing the moment I squeeze the lever",
            evidence: [
              { cause: "alignment-rub", weight: 4 },
              { cause: "sticking-pistons", weight: 3 },
            ],
          },
          {
            id: "one-side-only",
            label: "Only the outer pad or only the inner pad is touching",
            evidence: [
              { cause: "alignment-rub", weight: 3 },
              { cause: "sticking-pistons", weight: 4 },
              { cause: "loose-hardware", weight: 2 },
            ],
          },
          {
            id: "quiet-spin",
            label: "Silent and clean when spinning - the noise only appears under braking",
            evidence: [
              { cause: "alignment-rub", weight: -4 },
              { cause: "pad-resonance", weight: 3 },
              { cause: "glazed-pads", weight: 3 },
              { cause: "contaminated-pads", weight: 3 },
            ],
          },
        ],
      },
      {
        id: "q-hardware-tight",
        prompt: "Check everything that clamps the brake together. Two minutes with a hex key.",
        why: "Noise is vibration, and loose parts vibrate before anything else does. The caliper is held to the frame or fork by two bolts, often through an adapter that lines it up with your rotor size. The rotor is clamped to the hub by six small bolts or a lockring. All of those should be rigid, and any can be loose after a wheel change, a fork service, or a bike built from a box. A loose caliper isn't just noisy. The body shifts sideways under load, and the one bolt left takes the whole stopping force of a heavy bike. That is how it shears.",
        kind: "measure",
        animation: "rotor-rub",
        steps: [
          "With the pads clear of the rotor, try to rock the caliper body side to side by hand. There should be no movement at all.",
          "Check the two caliper mount bolts and, if fitted, the two adapter bolts. Any that turn without real effort have come loose. Clean the threads and the mounting faces, then tighten them in turn, opposite each other, so the body seats square.",
          "Grip the rotor with a gloved hand and try to twist it on its mount. A six-bolt rotor with a loose bolt will rock. A centerlock rotor that wasn't tightened properly sits loosely on its splines.",
          "Check the pad retaining pin, clip and anti-rattle spring. A pad with play in its slot will sing at the slightest touch.",
          "Compare the rotor's printed minimum thickness with what you measure. Many discs start around 1.8 mm and are scrap under about 1.5 mm.",
        ],
        tools: ["Hex keys", "Torque wrench if you have one", "Feeler gauge or caliper for rotor thickness"],
        answers: [
          {
            id: "caliper-loose",
            label: "The caliper rocks, or a mount/adapter bolt turned without effort",
            evidence: [
              { cause: "loose-hardware", weight: 5 },
              { cause: "alignment-rub", weight: 2 },
            ],
            stop: true,
            stopMessage:
              "Stop. A caliper that rocks is held on by two bolts that are supposed to be clamped solid, and every hard brake now shifts the whole body sideways. One bolt takes the full load, hardens, and shears. Then the second follows, usually in the corner or on the downhill where you needed that brake. Don't ride the bike until the mount bolts and adapter bolts are clean, undamaged and properly tightened. Use a torque wrench and the maker's figure, not 'as hard as I can get it with this hex key' - over-tightening strips aluminum tabs and shears M5 bolts. If a hole has stretched out, a bolt has stretched, or the threads are chewed, the caliper, adapter or frame tab needs checking before the wheel goes back on. Loose rotor bolts are the same kind of problem: stop, fix them, and throw away any bolt you find yourself tightening more than once.",
            recommendService: true,
          },
          {
            id: "rotor-loose",
            label: "The rotor itself moves on the hub",
            evidence: [
              { cause: "loose-hardware", weight: 5 },
              { cause: "alignment-rub", weight: 3 },
            ],
            recommendService: true,
          },
          {
            id: "pad-play",
            label: "Everything's tight but the pads have side-to-side play in the caliper",
            evidence: [
              { cause: "pad-resonance", weight: 5 },
              { cause: "alignment-rub", weight: 2 },
            ],
          },
          {
            id: "thin-rotor",
            label: "The rotor is under its minimum thickness, or grooved, or has gone blue",
            evidence: [
              { cause: "worn-through", weight: 4 },
              { cause: "glazed-pads", weight: 3 },
              { cause: "loose-hardware", weight: -1 },
            ],
            recommendService: true,
          },
          {
            id: "all-tight",
            label: "Every bolt is solid, the disc is thick enough, no pad play",
            evidence: [
              { cause: "loose-hardware", weight: -5 },
              { cause: "pad-resonance", weight: 3 },
              { cause: "glazed-pads", weight: 2 },
              { cause: "contaminated-pads", weight: 2 },
              { cause: "alignment-rub", weight: 2 },
            ],
          },
        ],
      },
      {
        id: "q-pad-surface",
        prompt: "Pull the pads out and look at the faces, then look at the rotor surface in daylight.",
        why: "Three of the possible causes live on the pad surface, and they look different close up. Contamination is dark, wet or patchy. Glaze is a hard, shiny skin over material that is otherwise full thickness. Wear is thin material, closed-up wear slots, or bare metal. A pad that looks fine but came out of an oily caliper still needs replacing, because the oil is inside it. Look at both pads on the wheel: uneven wear blames the caliper, the piston or the alignment, not the material.",
        kind: "look",
        animation: "rotor-rub",
        safety:
          "Let the brakes cool first. A rotor after a hard ride will blister skin at once, and pads hold heat long after the wheel has stopped. Handle pads by the backing plate - oil from your fingers is enough to glaze a new pair.",
        steps: [
          "Remove the wheel and lift the pads out with their retaining pin, noting which way the spring sits.",
          "Look at the friction face in daylight at a low angle. Shine, color and contamination show far better than under a torch.",
          "Measure material thickness at several points, including the corners, and compare the inner pad with the outer.",
          "Scratch a pad face lightly with a pick. Glaze feels like glass and leaves a shiny patch. Healthy material feels gritty and goes dull.",
          "Smell them. A burnt, resinous smell means the pad got hot enough to cook the binder.",
        ],
        tools: ["5 mm hex", "Feeler gauge", "Fine abrasive paper"],
        answers: [
          {
            id: "shiny",
            label: "Glassy, shiny faces, hard to scratch, dark or discolored",
            evidence: [
              { cause: "glazed-pads", weight: 5 },
              { cause: "contaminated-pads", weight: 1 },
              { cause: "pad-resonance", weight: 1 },
            ],
          },
          {
            id: "oily-pads",
            label: "Dark, wet-looking, patchy, or oily-smelling pads",
            evidence: [
              { cause: "contaminated-pads", weight: 5 },
              { cause: "glazed-pads", weight: 2 },
            ],
          },
          {
            id: "metal-showing",
            label: "Very thin material, wear slots closed up, or the steel backing plate showing",
            evidence: [
              { cause: "worn-through", weight: 5 },
              { cause: "alignment-rub", weight: 1 },
            ],
            recommendService: true,
          },
          {
            id: "uneven",
            label: "One pad is far thinner than the other",
            meaning:
              "That's a caliper fault wearing the pads unevenly: a piston that isn't pulling back, or a pad stuck in its pocket. New pads alone won't fix it.",
            evidence: [
              { cause: "sticking-pistons", weight: 4 },
              { cause: "alignment-rub", weight: 3 },
              { cause: "worn-through", weight: 2 },
            ],
          },
          {
            id: "pads-normal",
            label: "Pads look healthy and even, and the rotor looks clean",
            evidence: [
              { cause: "pad-resonance", weight: 4 },
              { cause: "alignment-rub", weight: 3 },
              { cause: "contaminated-pads", weight: -3 },
              { cause: "glazed-pads", weight: -2 },
            ],
          },
        ],
      },
      {
        id: "q-pad-compound",
        prompt: "Which pads are fitted, and does the noise depend on temperature and weather?",
        why: "Pad compound decides how much noise you get before anything else happens. Resin/organic pads are quiet, bite when cold, and wear quickly on a heavy bike. Sintered/metallic pads need to be hot to grip, sing when cold and wet, and glaze if you never brake hard enough to clean themselves. That's a common combination on a commuter who brakes gently all year. Half of the 'my expensive new pads are terrible' reports are a compound chosen for a riding style the bike never asks for.",
        kind: "spec",
        animation: "rotor-rub",
        answers: [
          {
            id: "metal-cold-noise",
            label: "Loud when cold or wet, and clearly better once I've braked a few times",
            evidence: [
              { cause: "pad-resonance", weight: 5 },
              { cause: "glazed-pads", weight: 2 },
              { cause: "contaminated-pads", weight: -2 },
            ],
          },
          {
            id: "resin-wear",
            label: "Quiet, but they need replacing every 1,200 miles or so",
            evidence: [
              { cause: "pad-resonance", weight: 2 },
              { cause: "worn-through", weight: 2 },
              { cause: "glazed-pads", weight: 1 },
            ],
          },
          {
            id: "always-squeals",
            label: "Squeals in every condition, including after a long ride",
            evidence: [
              { cause: "contaminated-pads", weight: 3 },
              { cause: "glazed-pads", weight: 3 },
              { cause: "alignment-rub", weight: 3 },
              { cause: "loose-hardware", weight: 2 },
            ],
          },
          {
            id: "after-swap-pads",
            label: "Started with a specific new pad brand or a 'performance' upgrade",
            evidence: [
              { cause: "pad-resonance", weight: 4 },
              { cause: "glazed-pads", weight: 2 },
            ],
          },
          {
            id: "unknown-compound",
            label: "No idea what compound is fitted",
            meaning:
              "Pull a pad out and look. A soft, chalky black or gray material is resin. A hard, dull silver material with a grainy look is sintered. Sanding a corner tells you quickly: metal filings for sintered, dark powder for resin.",
            evidence: [{ cause: "pad-resonance", weight: 2 }],
          },
        ],
      },
    ],
    causes: [
      {
        id: "alignment-rub",
        name: "Caliper off-center, wheel not seated, or a slightly bent rotor",
        summary:
          "The most common cause of ticking and rubbing, and the one that costs nothing to fix.",
        prior: 3,
        severity: "minor",
        diyLevel: "basic",
        timeEst: "10–30 min",
        costEstUsd: [0, 40],
        animation: "rotor-rub",
        explanation:
          "A disc passes between two pads with a gap of well under a millimeter each side, so tiny position errors become contact. Three things cause it. The wheel isn't home in the dropouts, or the axle isn't fully closed, which moves the whole disc sideways. The caliper isn't centered - it was knocked, the mount bolts were tightened on the diagonal, or the pads favor one side. Or the rotor has been bent: a dropped bike, a hot disc sprayed with cold water, or a wheel clamped with the brake squeezed. Squeezing the lever while you tighten the bolts fixes most centering problems, because the caliper finds its own center under load instead of the one you guessed. A rotor a fraction of a millimeter out can be trued by hand: bend the thin braking surface back in tiny steps with a clean adjustable wrench, working from both sides as you find the high spot against the pads.",
        fix: {
          steps: [
            {
              title: "Seat the wheel first, always",
              body: "Loosen the axle. Push the wheel fully home into the dropouts (cassette side first on a rear). Close the axle or thru-axle with the lever properly tensioned. Then spin. Far more rubs end here than anywhere else.",
            },
            {
              title: "Center the caliper with the squeeze method",
              body: "Loosen the two caliper mount bolts just enough that the body can shift. Squeeze the lever hard and hold it, then tighten the bolts evenly, a little at a time on each, while the lever is held. Release, spin, check. The clamping load pulls the body square between the pads. If it still rubs, repeat with one pad spacer in place, or slip a shim of paper under one bolt to move the body a tenth of a millimeter at a time.",
              caution:
                "Do this with the wheel secure and the assist off. If you have to hold the lever while tightening, that's a two-person job. Don't wedge the lever with a stick - a wedged lever drags the pads, overheats the caliper, and can glaze a brand-new set.",
            },
            {
              title: "True the rotor if it's the disc",
              body: "Sight down the chainstay and find where the gap closes. Clamp a clean adjustable wrench across the rotor at the high spot and bend it back a fraction, then check again, working around the disc in small steps and from both sides. Chase the wobble down instead of trying to make it perfect in one go. If it's still visibly out after a few passes, or the disc is cracked at the arms, replace it.",
            },
          ],
          parts: [
            {
              name: "Rotor truing/bending tool, or a clean adjustable wrench",
              why: "Purpose-made tools have clean, flat jaws that don't mark the disc. Any wrench works if it's spotless.",
              beforeBuying:
                "Don't use pliers with teeth, or a wrench with grease on it. You'll score the braking surface, and those scores then wear the pads unevenly.",
              search: "disc brake rotor truing tool bent rotor fix",
              estCostUsd: [0, 22],
            },
            {
              name: "Caliper shims or a new post-mount adapter",
              why: "For when the caliper is as centered as its bolts allow and still sits too far to one side. An adapter of the wrong thickness, or a worn slot, does exactly this.",
              beforeBuying:
                "Measure what you need, and match the mount standard (post mount versus flat mount) and the rotor diameter the adapter is made for. If you have to shim a post-mount caliper more than about a millimeter, the wrong adapter is fitted.",
              search: "disc brake caliper adapter post mount rotor diameter shim",
              estCostUsd: [8, 25],
            },
          ],
        },
        escalate:
          "A rotor that won't come within about a millimeter of true, or that shows a crack at the arms, is finished. So is a fork or frame tab that moves when the caliper bolts are tight - that needs a machinist, not a wrench.",
        relatedSymptoms: ["brake-feel"],
      },
      {
        id: "pad-resonance",
        name: "Pad vibration - the cheap fixes (toe-in, shims, bedding)",
        summary:
          "Everything is sound, the pads are fine, and the brake still sings. This is a tuning problem, not a fault.",
        prior: 2,
        severity: "cosmetic",
        diyLevel: "basic",
        timeEst: "20–40 min of adjustment",
        costEstUsd: [0, 40],
        animation: "rotor-rub",
        explanation:
          "A squeal is the pad and rotor ringing, like a bow drawn across a violin string: friction catches and lets go at a frequency the pad amplifies. Anything that changes how the two are joined changes the note. Toe-in - angling the pad so its leading edge touches a hair before its trailing edge - breaks the catching action, and it's the most effective free fix. Shims, a thin stainless or copper sheet behind the pad, keep the steel backing plate off the piston so it can't ring. Anti-rattle springs and a smear of high-temperature paste on the pad backs do the same job. A pad that was never properly bedded in keeps a glazed, uneven transfer layer, and will squeal until it has one. Compound sets the baseline too. Metallic pads are noisier when cold, and no adjustment changes that.",
        fix: {
          steps: [
            {
              title: "Toe the pads in",
              body: "Loosen each pad's fixing enough that it can be angled. Set the pad so the front edge of the rotor face meets it a fraction before the rear - a piece of paper or a business card slipped under the rear edge is the classic gauge. Retighten with the spacer holding the angle. Spin, and check for rub as well as noise.",
            },
            {
              title: "Fit shims and quiet the hardware",
              body: "Clean the pad backs and piston faces. Fit thin shims behind the pads where the caliper has room - some designs don't. Put a tiny amount of high-temperature paste on the backing plate ears and the pad-to-piston contact only. Replace a weak or missing anti-rattle spring. A pad that slides in its slot will always ring.",
              caution:
                "Not one trace of paste, grease or oil on the friction face or the rotor. Get any there and the pads are contaminated, and now you have a real repair.",
            },
            {
              title: "Bed the pads in properly",
              body: "Do about twenty gradual stops from moderate speed. Make each one firm but not a lock-up, with a minute or two of coasting between so the disc can shed heat. This lays an even transfer layer, and usually cures a 'new pad' squeal better than anything you can buy.",
            },
          ],
          parts: [
            {
              name: "Pad shim kit (stainless or copper backing shims)",
              why: "Damps the vibration between the piston and the pad plate. A couple of grams of metal that silences a whole bike.",
              beforeBuying:
                "Check your caliper has room. Shims add thickness, and on some pads the friction material then sticks out past the pocket. Match the shim shape to the pad shape.",
              search: "disc brake anti squeal pad shims stainless",
              estCostUsd: [6, 18],
            },
            {
              name: "High-temperature brake quiet / caliper paste",
              why: "Holds down the ringing surfaces on the pad back and where the piston touches.",
              beforeBuying:
                "Buy a product made for brake pad backs or caliper hardware, not a general grease. And accept that aerosol 'brake quiet' sprayed over the whole caliper is how people contaminate their own rotors.",
              search: "brake quiet caliper paste high temperature anti squeal",
              estCostUsd: [7, 20],
            },
            {
              name: "A different pad compound",
              why: "Sometimes the honest answer is that this compound is noisy. A semi-metallic or e-bike-specific pad often silences what no amount of shimming will.",
              beforeBuying:
                "Expect a trade-off: quieter compounds usually wear faster on a heavy bike. Fit by caliper model number and change pads in pairs per wheel.",
              search: "low noise semi metallic disc brake pads caliper model ebike",
              estCostUsd: [18, 45],
            },
          ],
        },
        relatedSymptoms: ["brake-feel"],
      },
      {
        id: "glazed-pads",
        name: "Glazed pads or rotor polishing itself",
        summary:
          "A shiny, hard pad face and a mirror-finish disc: reduced friction, a squeal, and a longer stop.",
        prior: 2,
        severity: "moderate",
        diyLevel: "intermediate",
        timeEst: "45–90 min",
        costEstUsd: [20, 120],
        animation: "rotor-rub",
        explanation:
          "When a pad overheats, the binder on its surface burns away and the minerals fuse into a smooth, hard skin with far less grip than the material under it. The rotor does the same, polishing into a slick band instead of holding the dull transfer layer it needs. Grip has dropped, so you brake harder and later, which makes more heat and more glaze. The sound comes from the same physics: a glazed surface slides and sticks at a higher frequency than a healthy one, and that's the scream. The other route to the same surface is running too cool. Sintered pads that never get hot enough collect resin and dust instead of cleaning themselves off. That's why a 'performance' pad that works on a mountain trail can be worthless on a 2-mile flat commute.",
        fix: {
          steps: [
            {
              title: "Deglaze the pads",
              body: "Lay 120–180 grit paper on a flat surface and rub the pad faces until the shine is gone and an even dull, gritty surface shows across the whole pad, corners included. Degrease, dry and refit. If the shine comes back within a handful of stops, the binder is cooked and the pads are finished.",
            },
            {
              title: "Renew the rotor surface",
              body: "Scuff both faces with an abrasive pad and solvent, and check how true it runs and how thick it is while you're there. A disc that has gone straw or blue has softened and will glaze again. A disc with a visible lip at its edge is close to minimum thickness. A new one is often cheaper than a second attempt at saving it.",
            },
            {
              title: "Change the usage or the compound",
              body: "If the pads glaze on your routes, you need either a harder compound and a bigger rotor to soak up heat, or a softer compound that runs cooler and cleans itself. Braking in firm bursts with cooling time, instead of dragging the levers down a hill, does more than any product.",
            },
          ],
          parts: [
            {
              name: "Pads matched to how you actually ride",
              why: "Glazing means the compound and your route don't match in temperature. The right compound ends it.",
              beforeBuying:
                "Check whether an e-bike-specific version exists for your caliper. They have more friction area and a tougher binder for the extra energy. Match the model number cast on the caliper body.",
              search: "sintered ebike disc brake pads caliper model heat resistant",
              estCostUsd: [18, 50],
            },
            {
              name: "Larger or thicker rotor within your mount's range",
              why: "More mass and more area means more heat capacity, which is what causes glazing on heavy bikes.",
              beforeBuying:
                "Confirm the maximum rotor size your fork/frame supports and buy the matching adapter. Going up without the correct adapter leaves the caliper at the end of its adjustment range, which is worse than the glaze.",
              search: "brake rotor 203mm 180mm thick ebike adapter",
              estCostUsd: [30, 95],
            },
          ],
        },
        escalate:
          "A blue or rainbow-colored rotor, one with a crack at an arm, or one under its printed minimum thickness has failed. It isn't a surface to be scuffed. Replace it, and find out why it got that hot. Usually a dragging piston.",
        relatedSymptoms: ["brake-feel"],
      },
      {
        id: "contaminated-pads",
        name: "Contamination on the friction surface",
        summary:
          "Patchy, dark, shiny pads with a squeal that fades into a complete loss of bite.",
        prior: 2,
        severity: "serious",
        diyLevel: "intermediate",
        timeEst: "1–2 hr",
        costEstUsd: [20, 130],
        animation: "rotor-rub",
        explanation:
          "Oil where the pad meets the rotor does two things at once, which is why it's so often misdiagnosed. It lubricates the contact and kills friction, and it makes the pad stick and slip, which causes the squeal and the juddering grab. On a rotor it can be cleaned off, because the surface is solid. Inside a pad it can't: pad material is porous and soaks contamination deep into the body. A soaked pad behaves normally for a day after sanding, then weeps oil back out as it heats. Find where the oil came from before anything else. Lube flung off a dry, over-oiled chain is the most common. Then fork seals weeping past the wiper, a rear shock, a hub motor seal, and someone's well-meant spray of penetrating oil onto a noisy brake.",
        fix: {
          steps: [
            {
              title: "Trace the oil",
              body: "Wipe the chain. Check for a film on the inside of the chainstay and on the fork legs, and look for a wet ring below the fork wipers or around the hub. If you can't find a source, ask who worked on what, and when.",
            },
            {
              title: "Clean the rotor or replace it",
              body: "Degrease both faces, scuff them with a fresh scotch-brite pad or 240-grit paper, and finish with isopropyl and a clean cloth. If the staining stays, or the disc was hot when it happened, fit a new rotor. Don't carry the contamination onto your new pads.",
            },
            {
              title: "Replace the pads",
              body: "Fit new pads once the caliper and its pocket are clean, and bed them in. Sanding contaminated pads is a short-term fix at best, and a false economy when a pair costs less than an hour of your time.",
            },
          ],
          parts: [
            {
              name: "New pads for the wheel that was contaminated",
              why: "The pads are porous, so they are the part that has to go.",
              beforeBuying:
                "Order for the caliper model. Don't mix compounds front and rear on purpose - different grip at each end changes how the bike dives and how the rear lifts under braking.",
              search: "disc brake pads caliper model replacement contaminated pair",
              estCostUsd: [15, 45],
            },
            {
              name: "New rotor",
              why: "Where cleaning leaves stains, grooves, or heat discoloration.",
              beforeBuying:
                "Match diameter, mount type, and minimum thickness. Rotors are cheap; riding a heat-cracked disc is not.",
              search: "brake rotor 6 bolt centerlock replacement diameter",
              estCostUsd: [25, 90],
            },
            {
              name: "Degreaser and abrasive cleaning pads",
              why: "For the caliper body, the pocket, and everything nearby that has an oily film on it.",
              beforeBuying:
                "Use a degreaser that rinses clean. One made to leave a protective film does the opposite of what you want on a brake.",
              search: "bicarbonate degreaser parts cleaner abrasive disc cleaning pad",
              estCostUsd: [8, 22],
            },
          ],
        },
        escalate:
          "If contamination recurs after a proper clean and new pads, the source is internal - a hub motor seal or a fork seal - and that's a repair, not a wash.",
        relatedSymptoms: ["brake-feel"],
      },
      {
        id: "sticking-pistons",
        name: "Piston or pad not releasing, so the brake always drags",
        summary:
          "A constant swish rather than a tick, a hot wheel, and pads that wear on one side.",
        prior: 2,
        severity: "moderate",
        diyLevel: "intermediate",
        timeEst: "45–90 min",
        costEstUsd: [10, 90],
        animation: "rotor-rub",
        explanation:
          "A hydraulic caliper has no spring to pull its pistons back. The square-section seal does it, by twisting slightly and pulling the piston back a few hundredths of a millimeter when pressure drops. Corrosion, grit past the seal lip, or a seal that has hardened with age stops that movement, and the pad stays against the rotor. You hear it as a steady swish, feel it as a hot rim after a ride, and measure it as one pad much thinner than the other. Drag also puts constant heat into the disc, which glazes the surface and heats the fluid - so a sticking piston is behind a surprising number of 'soft lever' and 'screaming brake' complaints. The cable version is an arm gummed with old grease and grit, or a pad rusted into its pocket.",
        fix: {
          steps: [
            {
              title: "Confirm which side is stuck",
              body: "With the wheel off and the pads out, press the lever slowly and watch the pistons come out. Then release and check how far back each one sits. A piston that stays proud is the sticky one. Stop before either piston leaves its bore.",
              caution:
                "Never hold the lever with a piston out of its bore - it can eject, and you'll be bleeding the whole system afterwards.",
            },
            {
              title: "Free and clean the piston",
              body: "Take the piston out with compressed air trapped behind a clean pad in a vice, or by refitting the pads and squeezing gently. Clean the bore and the seal with fresh correct fluid and a soft brush. Wipe the piston clean, and refit it with a film of fluid on the seal so it doesn't roll or nick going back in.",
            },
            {
              title: "Clean the hardware",
              body: "Scrape the pad pockets bright, refit a sound anti-rattle spring, and put the pads back with paste on the backs and ears only. Then re-center the caliper with the lever-squeeze method and confirm the wheel spins freely and stays cool on a test ride.",
            },
          ],
          parts: [
            {
              name: "Piston seal kit for the caliper model",
              why: "A freed piston with a hardened seal will just stick again, and a leaking seal loses fluid.",
              beforeBuying:
                "Check the bore first. Corroded or pitted aluminum bores eat new seals quickly. In that case buy the caliper, not the seals.",
              search: "disc brake caliper piston seal kit model",
              estCostUsd: [8, 28],
            },
            {
              name: "Correct brake fluid, small sealed bottle",
              why: "You'll be opening the system, and you need clean fluid to flush the bore and re-bleed afterwards.",
              beforeBuying:
                "Mineral oil or DOT - decided by the lever maker, not the color of the old fluid. The wrong one swells every rubber seal in the system.",
              search: "ebike brake fluid mineral oil OR DOT 4 sealed bottle",
              estCostUsd: [8, 22],
            },
            {
              name: "Replacement caliper",
              why: "For a pitted bore, or a piston scored too badly for cleaning to fix.",
              beforeBuying:
                "Match the mount standard and the rotor diameter you run, and confirm the hose fitting thread. Calipers and levers from different makers are not freely mixable.",
              search: "hydraulic disc brake caliper replacement post mount ebike",
              estCostUsd: [40, 180],
            },
          ],
        },
        escalate:
          "If the drag comes back within a month of a clean, the bore is corroding and the caliper needs replacing. Or find out why it's getting dirty - on a winter bike that usually means no seal anywhere is still intact.",
        premium: true,
        relatedSymptoms: ["brake-feel"],
      },
      {
        id: "worn-through",
        name: "Pads worn through to the plate, or a ruined rotor",
        summary:
          "The grinding stage. Metal on metal, a scored disc, and very little left of either.",
        prior: 1,
        severity: "dangerous",
        diyLevel: "basic",
        timeEst: "1–2 hr, more if the rotor and caliper need work",
        costEstUsd: [40, 200],
        animation: "rotor-rub",
        explanation:
          "When the friction material is gone, the steel backing plate rides on the steel rotor. Friction doesn't vanish completely - that's why riders keep going for weeks - but it drops sharply, gets noisy, and starts cutting. The rotor gets grooved. The pad plate wears through and can start to touch the pistons. Heat in the caliper goes up, because steel carries heat far better than pad material does. That heat reaches the fluid, and a disc that has been ground on will fade and glaze for the rest of its short life. A plate that has worn unevenly can also jam in the caliper pocket, so the pads come out crooked. Check the pistons for scoring before you refit anything.",
        fix: {
          steps: [
            {
              title: "Stop riding that brake and check the damage",
              body: "Measure the rotor thickness in several places. Look for grooves you can catch a nail in, a blue or rainbow surface, and a lip at the outer edge. Anything under the printed minimum, or scored right through, gets replaced. Don't try to 'run it in'.",
            },
            {
              title: "Replace rotor and pads together",
              body: "A worn rotor won't bed in with new pads. It will squeal and wear them unevenly. Fit a new disc and a fresh pair of pads in the right compound. Clean the pad pockets, and check the pistons pull back evenly before you put it together.",
              caution:
                "If a piston has been pushed out by a worn-through pad, it may be scored or contaminated with metal. Inspect before refitting; a scored piston eats a seal.",
            },
            {
              title: "Bed in, then check the mounting",
              body: "Bed the new pads in with gradual stops. Then look for the reason it got this far. Pads that wear unevenly point to a sticking piston or a bent caliper mount. That's the fault to fix, so the next set lasts.",
            },
          ],
          parts: [
            {
              name: "New rotor",
              why: "Grinding damages the disc far more than the pads.",
              beforeBuying:
                "Match diameter, mounting (6-bolt or centerlock) and thickness. Use new bolts on a 6-bolt rotor and tighten them evenly in a star pattern. Sheared rotor bolts are a common cause of a wobbling rotor, and reusing a stretched bolt brings the fault back.",
              search: "brake rotor replacement 6 bolt centerlock ebike diameter thickness",
              estCostUsd: [25, 90],
            },
            {
              name: "New pads (both, per wheel)",
              why: "The plates are already damaged and the friction material has gone.",
              beforeBuying:
                "Check the caliper body for gouges where the plate has been cutting, and confirm the pad retaining pin hasn't been worn thin.",
              search: "disc brake pads caliper model ebike compound",
              estCostUsd: [15, 45],
            },
            {
              name: "Rotor bolt set or centerlock lockring tool",
              why: "Small, cheap, and impossible to improvise safely on a front brake.",
              beforeBuying:
                "Six-bolt rotors take specific bolts with the correct thread length for your rotor; a bolt that is long will foul the hub. Torque them with a wrench, not by feel.",
              search: "brake rotor bolts 6 bolt set OR centerlock lockring tool",
              estCostUsd: [6, 25],
            },
          ],
        },
        escalate:
          "Riding a grinding brake ruins a rotor you could have saved. And once the plate starts cutting the pistons, you're replacing a caliper too. If you've heard metal on metal, get the bike to a shop instead of riding home on it.",
        relatedSymptoms: ["brake-feel"],
      },
      {
        id: "loose-hardware",
        name: "Loose caliper, adapter, or rotor bolts",
        summary:
          "A groan or clunk under braking that you can feel. Not a noise problem - a clamping problem.",
        prior: 1,
        severity: "dangerous",
        diyLevel: "basic",
        timeEst: "20–40 min",
        costEstUsd: [0, 40],
        animation: "rotor-rub",
        explanation:
          "Two bolts hold the caliper to the frame or fork. Two more hold the adapter that lines it up with your rotor size. Six bolts, or one lockring, hold the rotor to the hub. When any of them are loose, the part moves under load, and that movement is the noise: a groan, a click, sometimes a shudder through the lever. The danger isn't the sound. A loose caliper shifts sideways under braking, which puts everything through one bolt - and M5 and M6 steel bolts in aluminum do shear when one of them carries a heavy bike's stopping force alone. A loose six-bolt rotor is just as bad: it wobbles, it rubs, and in the end the bolts work themselves out or snap. Bolts come loose from vibration, from dirty or oily threads, and from being tightened on the diagonal so the parts never seat square.",
        fix: {
          steps: [
            {
              title: "Strip, clean, and inspect",
              body: "Undo the caliper and adapter bolts one set at a time. Clean the threads and the mounting faces. Look for a stretched-out hole, a stripped tab, a stretched or rounded bolt head, or a bolt of the wrong length. Replace fasteners instead of reusing a doubtful one.",
            },
            {
              title: "Refit and tighten in sequence",
              body: "Fit clean bolts with a drop of medium-strength threadlocker on a bolt that has previously come loose, then tighten opposite bolts in small steps so the part seats square rather than cocked on one bolt.",
              torque:
                "Use the figure printed by the brake maker. If you have nothing better, 4–5 Nm (roughly 35–45 lbf·in) for M6 rotor bolts; caliper and adapter bolts are usually a similar M5/M6 figure. If you can't get a torque wrench into the space, get a slim one. Guessing on a brake bolt is the wrong trade.",
              caution:
                "Do not overtighten to 'make sure'. Stripping an aluminum frame tab or shearing a bolt head turns a five-minute job into a machining one.",
            },
            {
              title: "Check again after a ride",
              body: "Any bolt that was loose should be checked again after the first ride and again a week later. A bolt that comes loose twice has a cause - wrong length, missing threadlocker, worn hole - not a coincidence.",
            },
          ],
          parts: [
            {
              name: "Correct length and grade bolts for the caliper/adapter/rotor",
              why: "A stretched or wrong-length bolt is the real fault far more often than the torque setting.",
              beforeBuying:
                "Match thread, length, and head type to the part you removed, and use the grade the maker specifies. Rotors have a bolt length that suits their thickness; a long bolt will foul the hub flange.",
              search: "brake caliper bolt M5 M6 rotor bolt set length grade",
              estCostUsd: [5, 18],
            },
            {
              name: "Slim-profile torque wrench",
              why: "The tool that makes this repair correct rather than hopeful, and useful on the whole bike.",
              beforeBuying:
                "Check the head thickness against your caliper bolt recess - a standard wrench won't fit behind some mount bolts.",
              search: "torque wrench 2-14Nm slim head bicycle",
              estCostUsd: [25, 70],
            },
          ],
        },
        escalate:
          "An elongated mounting hole, a stripped frame tab, or a sheared bolt is a machinist's job or a frame warranty conversation. Do not ride the bike while waiting for it.",
        relatedSymptoms: ["brake-feel"],
      },
    ],
  },
];
