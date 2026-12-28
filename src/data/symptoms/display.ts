import type { Symptom } from "../types";

/**
 * Displays and the controller↔display link. One path, because from the saddle
 * every version of this fault looks like "the screen has gone mad".
 *
 * The order matters more than the count here: connector and harness before
 * electronics, electronics before buying a display, and never condemn a display
 * until the logic supply at the connector has been proven. The expensive
 * mistake on this page is a $60–$200 display fitted to a bike whose real fault
 * was a plug that hadn't clicked in, or a pack sagging under load.
 */
export const displaySymptoms: Symptom[] = [
  {
    id: "display-errors",
    slug: "ebike-display-blank-flickering-error-code",
    categoryId: "display",
    title: "Screen is blank, flickering, or showing an error code",
    blurb:
      "The display won't come on, or it drops out. It may dim or restart when you accelerate hard, or show a code while the bike rides oddly. Usually it's a plug, the power supply, or another part reporting through the screen. It's rarely the display itself.",
    common: true,
    say: ["error code", "screen blank", "screen black", "display not working", "display flickers", "screen flickers", "display went out", "cracked screen", "shows an error", "screen white", "error message", "shows error", "code on screen", "display blank", "display went blank", "black screen", "blank screen", "screen is dead", "screen not working", "display problem", "display issue", "display froze", "screen froze", "screen cracked", "battery error", "error", "error number", "screen", "lcd", "screen problem", "reset display", "service reset", "service light"],
    animation: "display-mock",
    guideTitle:
      "E-bike display blank, flickering, or showing an error code: what the screen is telling you",
    guideIntro:
      "A display is a screen, not the brain. It shows what the controller reports, and it takes its power from the controller. That power comes through a cable that gets bent, yanked, soaked and pinched every time the bike moves. So a blank screen is usually a plug. A flicker at full throttle is usually a battery. An error code usually names a part of the bike, not the display. There is no universal error-code table, whatever the forums say, so this page works from what you can see.",
    flow: [
      "q-screen-behavior",
      "q-connector-inspect",
      "q-load-correlation",
      "q-error-code",
      "q-harness-flex",
    ],
    questions: [
      {
        id: "q-screen-behavior",
        prompt: "Switch the bike on and watch the screen. What does it do?",
        why: "Each behavior points at a different fault. No backlight at all means no power, so look at the plug or the supply. A screen that starts, goes blank and starts again is losing a connection, or the voltage that keeps its electronics alive. A screen that flickers only when the motor works hard is a battery fault that looks like a display fault. A screen that stays lit and shows a code has power and is talking to the controller, so you're looking for something else.",
        kind: "look",
        animation: "display-mock",
        steps: [
          "Turn the bike on. Hold the power button until any start-up animation finishes.",
          "Check whether the backlight comes on with no numbers showing. That proves power is arriving and the screen driver is not.",
          "Slowly turn the handlebars all the way left and right while watching the screen.",
          "Squeeze each brake lever and listen for the cutoff click. A cutoff stuck on holds assist off and can raise a code.",
          "Ride on the flat, then up a hill, and note which one brings the fault on.",
        ],
        tools: ["Nothing, you're only watching"],
        answers: [
          {
            id: "stone-dead",
            label: "Nothing at all: no backlight, no segments, no beep",
            meaning:
              "No power is reaching it: a joint, a broken wire, or a dead supply inside the controller, most likely in that order.",
            evidence: [
              { cause: "connector-pins", weight: 4 },
              { cause: "harness-fault", weight: 3 },
              { cause: "display-failed", weight: 1 },
              { cause: "voltage-sag", weight: -2 },
            ],
          },
          {
            id: "boot-loop",
            label: "Lights up, goes blank, then starts again, over and over",
            meaning:
              "It's restarting, not switching off. The power is dropping too low, or vibration is breaking a joint.",
            evidence: [
              { cause: "voltage-sag", weight: 4 },
              { cause: "connector-pins", weight: 3 },
              { cause: "harness-fault", weight: 2 },
              { cause: "water-ingress", weight: 2 },
            ],
          },
          {
            id: "flicker-under-load",
            label: "Flickers or dims only when I accelerate hard, climb, or run low charge",
            meaning:
              "Look at the battery. The screen is fine. The display and the controller electronics share one supply. When the cells sag, the electronics give out before the motor does.",
            evidence: [
              { cause: "voltage-sag", weight: 5 },
              { cause: "display-failed", weight: -3 },
              { cause: "connector-pins", weight: 1 },
            ],
          },
          {
            id: "code-shown",
            label: "It stays lit and shows a code, a symbol, or flashing segments",
            meaning:
              "The display is fine. It's passing on a fault from elsewhere, and the number is the least useful part.",
            evidence: [
              { cause: "peripheral-code", weight: 4 },
              { cause: "harness-fault", weight: 2 },
              { cause: "water-ingress", weight: 1 },
              { cause: "display-failed", weight: -3 },
            ],
          },
          {
            id: "ghosting",
            label: "Segments ghost, numbers change on their own, or it comes right when I press the cable or the casing",
            meaning:
              "Moisture, or a cracked joint. If pressing the body or cable changes it, it's a physical connection, not software.",
            evidence: [
              { cause: "water-ingress", weight: 4 },
              { cause: "connector-pins", weight: 3 },
              { cause: "harness-fault", weight: 2 },
              { cause: "display-failed", weight: 2 },
            ],
          },
        ],
        branch: {
          "code-shown": ["q-error-code", "q-connector-inspect"],
          "flicker-under-load": ["q-load-correlation"],
          "stone-dead": ["q-connector-inspect", "q-harness-flex"],
        },
      },
      {
        id: "q-connector-inspect",
        prompt:
          "Unplug the display connector and look at the pins. This check often finds it.",
        why: "The display plugs into the wiring harness through one or two small connectors, usually at the head tube or under the stem. It's an 8-pin clip plug (sold as RJ65 on many bikes) or a 3- or 4-pin moulded plug. The pins are brass, held in plastic by friction and a small tab, so they can slide back. Force the plug in at an angle, or yank the cable during a fork change or battery swap, and one does. That short pin still touches until vibration breaks it. I find this more than any other display fault, and it takes ten minutes to rule out.",
        kind: "measure",
        animation: "connector-corrosion",
        safety:
          "Power off first: key out, battery switch off, or pack out. Never unplug a display cable while the bike is on. On many bikes that cable carries full battery voltage. A tool or half-pulled plug that bridges the wrong two pins will arc and weld, and can kill the controller.",
        steps: [
          "Follow the cable to its first connector. Squeeze the clip squarely and pull straight. Don't twist against the display body. It breaks the solder joints inside.",
          "Hold the connector side-on under a light. Every pin should sit at the same depth and angle. One that is shorter, pushed back, splayed or a different color is your fault.",
          "Smell it. An overheated pin leaves a sour smell that doesn't wash out, because current has been flowing through a joint that was only partly made.",
          "Check the clip and housing for cracks, and the cable where it enters the display. A stretched or kinked sleeve there means a broken wire is coming.",
          "Push it back until the clip clicks, then tug the cable, not the plug. A good fit isn't enough: if the cable runs tight, every turn of the bars works that joint.",
        ],
        tools: ["Torch or phone light", "Tweezers or a sewing needle", "Contact cleaner"],
        answers: [
          {
            id: "backed-out-pin",
            label: "A pin is shorter, pushed back, bent, or discolored",
            meaning:
              "Found it. A backed-out pin makes and breaks with vibration. One that arcs burns until it's too resistive to carry the data line cleanly.",
            evidence: [
              { cause: "connector-pins", weight: 5 },
              { cause: "display-failed", weight: -2 },
              { cause: "voltage-sag", weight: -1 },
            ],
          },
          {
            id: "wet-or-crusted",
            label: "Green or white crust, water droplets, or mist inside the lens",
            evidence: [
              { cause: "water-ingress", weight: 5 },
              { cause: "connector-pins", weight: 2 },
              { cause: "harness-fault", weight: 1 },
            ],
          },
          {
            id: "burnt",
            label: "The plastic is discolored, blistered, or melted, or it smells burnt",
            evidence: [
              { cause: "connector-pins", weight: 5 },
              { cause: "harness-fault", weight: 4 },
              { cause: "display-failed", weight: 1 },
            ],
            stop: true,
            stopMessage:
              "Stop, and take the battery off the bike. Melted or discolored plastic means current has been flowing through a joint that wasn't making proper contact. That resistance makes heat, inside a cable that runs past your hands and down the frame. Don't power it back up to see if it still works. Every cycle makes the joint worse and the insulation more likely to catch fire. Cut the damaged section out and replace it with a sealed, crimped or soldered joint. Cleaning or taping it isn't enough. If you can't see the damage, this is a shop job, and a cheap one next to the frame it would ruin.",
            recommendService: true,
          },
          {
            id: "broken-clip",
            label: "The clip is snapped or the plug keeps working itself loose",
            evidence: [
              { cause: "connector-pins", weight: 4 },
              { cause: "harness-fault", weight: 2 },
            ],
          },
          {
            id: "clean-but-taut",
            label: "Clean and clicked in, but the cable is stretched tight between the bars and the frame",
            meaning:
              "A tight cable pulls on the pins every time you turn the bars. Pins back out that way, and it's where a wire inside finally snaps.",
            evidence: [
              { cause: "harness-fault", weight: 3 },
              { cause: "connector-pins", weight: 2 },
            ],
          },
          {
            id: "connector-fine",
            label: "Pins perfect, plug solid, cable has slack",
            evidence: [
              { cause: "connector-pins", weight: -4 },
              { cause: "harness-fault", weight: 2 },
              { cause: "peripheral-code", weight: 1 },
            ],
          },
        ],
      },
      {
        id: "q-load-correlation",
        prompt:
          "Does the fault only happen when the motor works? Does anything else go dim at the same moment?",
        why: "This saves some people a new battery and others a new display. The display, the controller electronics and often the lights all run off the same battery. Old or cold cells have internal resistance, and at 15–25 A it steals several volts. The electronics supply misbehaves first because it has the least headroom, so a battery fault shows on the screen before the wheel. The tell is timing. When the bars drop, the assist cuts and the screen blinks within the same second, you are chasing the battery.",
        kind: "feel",
        animation: "signal-trace",
        steps: [
          "Pick a test you can repeat: the same short steep hill, or the rear wheel off the ground on the throttle.",
          "Run it at half charge on the highest assist. Watch the charge bars and the screen together.",
          "Repeat at full charge in mild weather. If it goes away, you've measured sag, not fixed a display.",
          "Note whether a light, a USB accessory, or the throttle response changes at the same moment.",
        ],
        tools: ["Multimeter at the pack connector if you're comfortable using one"],
        answers: [
          {
            id: "same-instant",
            label: "The charge bars collapse at the same instant the screen blinks or reboots",
            evidence: [{ cause: "voltage-sag", weight: 5 }],
          },
          {
            id: "everything-dims",
            label: "Lights dim and the assist stutters too",
            meaning:
              "Several things on one supply lose power at once. That rules out the display and points at the battery, its main connector, or a controller drawing too much.",
            evidence: [
              { cause: "voltage-sag", weight: 5 },
              { cause: "display-failed", weight: -4 },
              { cause: "harness-fault", weight: 1 },
            ],
          },
          {
            id: "cold-or-low",
            label: "Only in cold weather or below about a quarter charge",
            evidence: [
              { cause: "voltage-sag", weight: 4 },
              { cause: "display-failed", weight: -2 },
            ],
          },
          {
            id: "after-rain",
            label: "Only after heavy rain, a hose, or a wash, and the screen does it standing still",
            evidence: [
              { cause: "water-ingress", weight: 5 },
              { cause: "voltage-sag", weight: -2 },
              { cause: "connector-pins", weight: 2 },
            ],
          },
          {
            id: "at-rest",
            label: "Happens at a standstill with the motor off, or only for a few seconds after switching on",
            evidence: [
              { cause: "voltage-sag", weight: -4 },
              { cause: "connector-pins", weight: 2 },
              { cause: "harness-fault", weight: 2 },
              { cause: "display-failed", weight: 2 },
            ],
          },
        ],
      },
      {
        id: "q-error-code",
        prompt: "There's a code. Write it down, then do this instead of hunting for a table online.",
        why: "Codes depend on the maker and the firmware. The same Chinese controller family is sold under dozens of bike brands with different numbers, so there is no universal table. Anyone claiming one has guessed. Every code points at one of a few things: low voltage, too much current, throttle out of range, brake cutoff, motor position (Hall) sensors, too hot, or lost contact with the display. A code points at an area. Read it as a part number and you buy a display you never needed. So the useful test is substitution: unplug one suspect at a time and see whether the message changes.",
        kind: "spec",
        animation: "signal-trace",
        steps: [
          "Write down exactly what the screen does: any blinking icon, a second code flashing in turn, or a beep count. Some bikes signal faults with beeps, not numbers.",
          "Read the model numbers off the controller and display themselves. The bike's brand almost never makes either part. The controller's model number decides which code list you have.",
          "With the bike off, unplug one part at a time (throttle, each brake cutoff, cadence/PAS sensor, speed sensor), then switch on. A code that changes or clears is your answer, not a hint.",
          "Note whether assist still works. 'Code but it still rides' is often an old fault in memory you can ignore. 'Code and no assist' means the controller has locked assist out on purpose.",
          "Only then look for a service sheet, or the maker's app or dealer tool, for your exact pair. Nowhere else is the fault written in plain words.",
        ],
        tools: ["Phone camera for the labels", "Nothing else to start"],
        answers: [
          {
            id: "code-but-rides",
            label: "Code appears but assist still works and it clears after a restart",
            meaning:
              "An old fault stored in memory. One hard sag, one wet ride or one brief break in a sensor wire sets a code that never comes back.",
            evidence: [
              { cause: "peripheral-code", weight: 4 },
              { cause: "voltage-sag", weight: 2 },
              { cause: "water-ingress", weight: 1 },
            ],
          },
          {
            id: "code-no-assist",
            label: "Code plus no assist at all, or assist that cuts as soon as I pedal",
            evidence: [
              { cause: "peripheral-code", weight: 5 },
              { cause: "harness-fault", weight: 2 },
              { cause: "protocol-mismatch", weight: 1 },
            ],
          },
          {
            id: "brake-or-throttle-icon",
            label: "There's a brake or throttle symbol lit on the screen",
            meaning:
              "Most displays show brake cutoff and throttle state. A brake icon with the lever out means the cutoff sensor has moved or its magnet has come unglued, so the controller refuses to assist, as designed. A throttle icon means the controller sees an impossible throttle voltage and locks out to stop a runaway motor. That one is a safety fault.",
            evidence: [
              { cause: "peripheral-code", weight: 5 },
              { cause: "harness-fault", weight: 2 },
              { cause: "water-ingress", weight: 1 },
            ],
          },
          {
            id: "since-swap",
            label: "It started the day a different controller, display, or battery was fitted",
            evidence: [
              { cause: "protocol-mismatch", weight: 5 },
              { cause: "connector-pins", weight: 3 },
              { cause: "display-failed", weight: -1 },
            ],
          },
          {
            id: "since-service",
            label: "It started after the bike had work done: fork out, wheel out, cables rerouted",
            evidence: [
              { cause: "connector-pins", weight: 4 },
              { cause: "harness-fault", weight: 4 },
              { cause: "peripheral-code", weight: 1 },
            ],
          },
          {
            id: "cant-identify",
            label: "I can't identify the controller or display at all",
            meaning:
              "That's normal. Photograph the labels and both connector faces, and count the pins. Pin count and plug shape tell you which family of parts you have. You'll need that before anyone can quote you.",
            evidence: [{ cause: "protocol-mismatch", weight: 2 }],
          },
        ],
      },
      {
        id: "q-harness-flex",
        prompt:
          "Free the cable between display and controller, then bend it by hand with the screen on.",
        why: "The data line carries little current and resists it a lot, so a break doesn't stop the bike. It only interrupts the conversation. Breaks are never random. They sit where the cable leaves the display, where the harness loops over the head tube and bends with the steering, and at the controller end, where a plug was left unclipped, pinched or corroded. Bending the cable with the power on brings the fault back in seconds. That's faster than staring at the screen, and it tells you whether the display is the suspect.",
        kind: "measure",
        animation: "signal-trace",
        steps: [
          "Cut the ties holding the section over the head tube or down the frame, so the cable can move.",
          "With the display on, bend that section, twist the sleeve, and pull gently on both ends of every joint. Watch the screen, not the cable.",
          "Push each connector in from the back. Pins are spring-loaded, so a plug can look seated and still not be touching.",
          "Where the harness meets the controller, look for a worn bare spot, a melt mark from a hot phase wire, or a plug sitting crooked.",
          "If the fault follows the bars, trace where the cable crosses the headset or steerer clamp. A tie pulled tight over a cable has cut more wiring than any factory fault.",
        ],
        tools: ["Hex keys for the ties", "Multimeter with a continuity buzzer"],
        answers: [
          {
            id: "flex-reproduces",
            label: "Bending or twisting the cable makes the screen come and go",
            meaning:
              "A broken wire inside a sleeve that looks fine. The break spreads every week, so repair it soon.",
            evidence: [
              { cause: "harness-fault", weight: 5 },
              { cause: "connector-pins", weight: 2 },
              { cause: "water-ingress", weight: -1 },
            ],
          },
          {
            id: "pressing-brings-back",
            label: "Pressing the plug where it meets the controller brings the screen back",
            evidence: [
              { cause: "harness-fault", weight: 4 },
              { cause: "connector-pins", weight: 3 },
            ],
          },
          {
            id: "found-chafe",
            label: "I found a bare, cut, or melted spot on the loom",
            evidence: [
              { cause: "harness-fault", weight: 5 },
              { cause: "water-ingress", weight: 2 },
            ],
            recommendService: true,
          },
          {
            id: "loom-fine",
            label: "Cable and every joint look right and behave when flexed",
            meaning:
              "Now you can suspect the display, but first check the controller is putting power on the right pins. A dead 5 V regulator in a controller looks exactly like a dead display, and the display is the cheaper mistake.",
            evidence: [
              { cause: "harness-fault", weight: -4 },
              { cause: "display-failed", weight: 3 },
              { cause: "protocol-mismatch", weight: 2 },
              { cause: "water-ingress", weight: 1 },
            ],
          },
        ],
      },
    ],
    causes: [
      {
        id: "connector-pins",
        name: "Bent, backed-out, or unseated display connector pins",
        summary:
          "By far the most common cause: a plug that hasn't clicked in, or a pin that has slid out of its housing.",
        prior: 3,
        severity: "minor",
        diyLevel: "basic",
        timeEst: "15–45 min",
        costEstUsd: [0, 45],
        animation: "connector-corrosion",
        explanation:
          "Display connectors (the 8-pin clip type sold as RJ65, or a 3- or 4-pin moulded plug at the head tube) are built for assembly, not yanking. The brass pins sit in plastic, held only by friction and a small tab. Force the plug in at an angle, or pull the cable during a fork swap, and a pin slides back until it can't reach its partner. That contact comes and goes, so it arcs, and each arc leaves carbon. Resistance climbs until the data line can't switch cleanly, and the controller reads that as a broken conversation. So a display can come and go for months, then go blank a week after a service. The work broke the joint, not the screen.",
        fix: {
          steps: [
            {
              title: "Split the joint properly",
              body: "Power down and take the battery off. Press the clip fully and pull the halves straight apart. Twisting at the display body shears the solder joints inside, and turns a $0 repair into a new display.",
            },
            {
              title: "Read the pin face, then correct it",
              body: "Under a light, look along the connector to see how deep each pin sits. Straighten a bent pin with a needle and tweezers. A *recessed* pin has slid out of its housing: release the locking tab, push it forward until it seats, and check the plastic for a crack, or it will walk out again.",
              caution:
                "Two or more backed-out pins means the plug has been forced too often. Fit a new moulded plug. Don't try to rescue the old one.",
            },
            {
              title: "Seat it and take the strain off",
              body: "Push it back until the clip clicks. Then re-route the cable with a slack loop under the stem, so the bars turn fully without pulling the connector. Replace a missing clip with a cable tie, and move any tie that clamps the cable against a hard edge.",
            },
          ],
          parts: [
            {
              name: "Replacement display cable/connector of the same pin count",
              why: "A new moulded plug ends the fault for good. A rescued one usually returns within a season.",
              beforeBuying:
                "Count the pins and photograph both faces first. Plug families look interchangeable and are not: what the trade calls 'RJ65' is often an 8P8C (RJ45-shaped) plug, and the two differ in shell width and pin spacing. Check whether you need the cable with the plug fitted, or the plug alone.",
              search: "ebike display cable 8 pin connector waterproof extension",
              estCostUsd: [8, 26],
            },
            {
              name: "Contact cleaner and dielectric grease",
              why: "Cleans the carbon off an arcing pin. The grease slows the corrosion that follows.",
              beforeBuying:
                "Use a cleaner safe on plastics and switch contacts. Don't use carb or brake cleaner. Some solvents crack the housing.",
              search: "electrical contact cleaner safe on plastics dielectric grease",
              estCostUsd: [8, 20],
            },
          ],
        },
        escalate:
          "If the pins are sound, the plug clicks and the fault is still there, stop buying connector parts. Move on to the harness and the controller's supply.",
      },
      {
        id: "harness-fault",
        name: "Broken or chafed wire in the harness between controller and display",
        summary:
          "A wire snapped inside a sleeve that looks fine, usually where the cable bends with the steering.",
        prior: 2,
        severity: "moderate",
        diyLevel: "intermediate",
        timeEst: "1–3 hr",
        costEstUsd: [15, 180],
        animation: "signal-trace",
        explanation:
          "The display talks to the controller over one or two signal wires, plus power and ground. Those wires are fine until they are bent again and again at one point: over the head tube, behind the stem, or where the cable leaves the frame. Stranded wire breaks from the outside in, so a cable that reads connected when straight goes open the moment you turn the bars. It also fails at joints: a half-seated plug corrodes quietly, and a strap pulled tight flattens the wires until they short. The signal is weak, so nothing blows a fuse. The screen just lies.",
        fix: {
          steps: [
            {
              title: "Prove which wire is broken",
              body: "Set a multimeter to continuity and probe the same-colored wire at both ends, one wire at a time, while someone bends the section between them. Or bend it yourself against a frame stop. A reading that buzzes then drops out is the fault, and it tells you where. Check power and ground just as carefully: a ground that comes and goes makes the screen ghost, like a dying display.",
            },
            {
              title: "Cut out the damaged section and repair it properly",
              body: "Strip back to good insulation and cut out the damaged length. Splice one wire at a time so you can't cross two colors. Solder and seal with adhesive-lined heat-shrink, or use a sealed crimp sleeve. Twist the pairs back as they were, and leave a slack loop at the steering so it bends gently.",
              caution:
                "A crimp or splice on a signal wire must be gas-tight. A solder-only joint at a bending point goes brittle and cracks again, and a taped bare twist corrodes within months, especially on a bike that rides wet.",
            },
            {
              title: "Rebuild the loom if it's failed in more than one place",
              body: "If the cable is worn in several places, or runs inside the frame with the break stuck in a tube, fit an outside cable of the right pin count instead of pulling one through the frame. Add ties that hold the cable, so the cable isn't holding the ties.",
            },
            {
              title: "Put switches and lights on the signal side",
              body: "A brake-cutoff switch and a display feed are signals, not motor power. Join them at the plug made for them, never into a phase wire. If the controller has a lighting or accessory output, use it; otherwise a light needs its own fused feed switched from the battery side. Where your model's wiring diagram says something different, the diagram wins.",
              caution: "Never branch a switch or a light into the three heavy phase leads. They carry motor current, not switched accessory power, and a tap there puts pack current through whatever you connected.",
            },
            {
              title: "Check the new branch with the wheel off the ground",
              body: "Switch on with the wheel lifted: the display should stay steady, the cutoff should kill assist when the lever is pulled, and a light should come on at the right switch position without the motor reacting at all. If any of those overlap, the branch is on the wrong circuit and it goes back apart.",
            },
          ],
          parts: [
            {
              name: "Replacement or extension loom for your display/controller pair",
              why: "Faster and more reliable than three splices, with sealed plugs.",
              beforeBuying:
                "Match the wire count, the plug at *both* ends, and the length. An 'extension' has the same plug on both ends, so it won't replace a loom. Get the pin count off the part, not the bike's brand.",
              search: "ebike wiring harness extension display controller connector cable",
              estCostUsd: [10, 45],
            },
            {
              name: "Adhesive-lined heat-shrink and sealed crimp sleeves",
              why: "The only splice covering that stays watertight outdoors.",
              beforeBuying:
                "Check the shrink diameter against the *insulated* wire, not the bare copper, and buy an assortment, because one size always turns out wrong.",
              search: "adhesive lined marine heat shrink tubing assorted crimp sealed connectors",
              estCostUsd: [8, 25],
            },
            {
              name: "Multimeter with a continuity buzzer",
              why: "Without one, finding a cable fault is guesswork, and you'll buy parts to find it.",
              beforeBuying: "It must buzz as well as show resistance, because you're listening while you bend a cable.",
              search: "digital multimeter continuity auto ranging",
              estCostUsd: [20, 60],
            },
          ],
        },
        escalate:
          "More than two damaged wires, damage inside a frame tube, or wear where the cable touches a battery lead: that's a full rebuild. A shop with the wiring diagram will do it faster and more safely than guessing at the kitchen table.",
        premium: true,
      },
      {
        id: "water-ingress",
        name: "Moisture inside the display or its connector",
        summary:
          "Rain and washing get past the cable grommet, the button membrane or a lifted lens edge. Then corrosion does the rest.",
        prior: 2,
        severity: "moderate",
        diyLevel: "intermediate",
        timeEst: "1 hr plus 24 hr drying",
        costEstUsd: [10, 130],
        animation: "connector-corrosion",
        explanation:
          "A display is sealed for rain, not for a pressure washer or a winter in an open garage. Water gets in at three places: the cable grommet, the button membrane, and the lens edge if the unit has been dropped or the glue has lifted. Inside, the LCD connects to the board through a soft conductive strip called a 'zebra', and corrosion can work in there without you seeing it. No broken circuit is needed: a film of water across a weak signal trace leaks enough current to make segments ghost and the backlight flicker. The real damage comes weeks later, as corrosion creeps along the copper. A wet ride in November becomes a dead display in February. Condensation that clears indoors is normal; condensation that leaves a residue means a failed seal.",
        fix: {
          steps: [
            {
              title: "Dry it out fully before you test anything",
              body: "Unplug it and leave the bike in a warm, dry room for a day. Powering a wet board turns a recoverable soak into a burned track. No heat gun, no radiator: the LCD and zebra strip are damaged above about 60°C. Open the case only if it's meant to open; snap-fit and potted units can't be opened without ruining the lens seal. Inside, clean the board with 90%+ isopropyl and a soft brush, working on the connector and the zebra area, then let it air-dry.",
            },
            {
              title: "Re-seal the entry points",
              body: "Run neutral-cure silicone round the cable entry and lens edge, or wrap the joint with self-amalgamating tape. Then route the cable so it loops *below* the connector: water runs down a cable, and a drip loop takes it to the ground, not into the housing.",
            },
            {
              title: "Decide whether the unit is worth keeping",
              body: "Corrosion that has lifted a track or eaten a connector's plating will come back. On a sealed unit, replacing it with the same model is usually cheapest. On one that opens, cleaning and resealing often buys another two seasons.",
            },
          ],
          parts: [
            {
              name: "Isopropyl alcohol 90%+ and a soft brush",
              why: "Pushes water out, cleans the film off, and dries without residue. The one fluid that belongs on electronics.",
              beforeBuying:
                "Not WD-40, not oily 'contact spray', not household cleaner. Anything that leaves a film leaves a conductive film.",
              search: "isopropyl alcohol 99 electronics cleaning brush",
              estCostUsd: [8, 18],
            },
            {
              name: "Neutral-cure silicone sealant or self-amalgamating tape",
              why: "Restores the seal where the cable enters, which is where most displays let water in.",
              beforeBuying:
                "Acetoxy (vinegar-smelling) silicone corrodes electronics. Use neutral-cure, or tape if you want the job reversible.",
              search: "neutral cure electronics silicone sealant self amalgamating tape",
              estCostUsd: [6, 16],
            },
            {
              name: "Replacement display unit",
              why: "The realistic answer for a sealed unit where corrosion has crept in, and cheaper than repeated rescues.",
              beforeBuying:
                "Identical model number, not 'compatible'. A part that plugs in but speaks a different language gives you a blank or code-ridden screen, and a return you'll half pay for. Read the protocol mismatch cause first.",
              search: "ebike LCD display replacement same model connector",
              estCostUsd: [45, 160],
            },
          ],
        },
        escalate:
          "If you find water in the display connector at the head tube, assume it's in the rest of the cable too. Dry the whole bike for a day, and check the controller connector for crust before buying displays.",
      },
      {
        id: "voltage-sag",
        name: "Battery sag under load rebooting the electronics",
        summary:
          "A screen that flickers, dims or restarts at full throttle is a battery fault that looks like a display fault.",
        prior: 2,
        severity: "serious",
        diyLevel: "basic",
        timeEst: "30 min of testing · repair depends on the cause",
        costEstUsd: [25, 620],
        animation: "voltage-sag",
        explanation:
          "The controller makes its low-voltage supply from the battery, and the display runs off it. Voltage looks fine at rest and collapses when current flows: cells that read 48 V parked may give only 41 V on a 20 A climb. How far they fall depends on internal resistance, which rises with age, cold and one weak group. The controller's low-voltage cut-off sits close to where the electronics misbehave, so the screen blinks or restarts just before assist would cut out. A loose or corroded main battery contact does the same, by adding resistance in the path. So the display gets blamed first.",
        fix: {
          steps: [
            {
              title: "Correlate, then measure",
              body: "Ride the same climb at half charge with a multimeter clipped to the battery connector, leads secured so you're not holding them. Note the lowest voltage at the moment of the flicker. More than about 0.25 V of sag per cell that recovers at rest means high internal resistance. A sag that only shows near empty is normal. It just happens lower than your electronics like.",
              caution:
                "Use insulated leads and one hand. Never do this on a battery that's hot, swollen or hissing. Nothing here needs the battery opened.",
            },
            {
              title: "Check the cheap series resistances, then borrow a pack",
              body: "Check the main battery contacts, the discharge plug, and any added switch or fuse holder. A contact that's discolored or warm after a ride loses volts under load, exactly like a sagging cell, and costs nothing to clean or replace. Then borrow a good battery of the right rating and ride the same hill. If the screen behaves, the fault is the battery, and it cost you nothing to find out. More new batteries come back for skipping this step than for any other.",
            },
            {
              title: "Reduce the load while you decide",
              body: "A lower assist level, a lower gear on climbs and mild weather all cut the current, and can make the fault disappear. It isn't a repair, but it keeps you riding safely while you arrange one.",
            },
          ],
          parts: [
            {
              name: "Second or replacement pack of the same voltage and connector",
              why: "The sure fix once sag is confirmed and the battery is old or has a weak group.",
              beforeBuying:
                "Match voltage, connector, physical fit and, most important, the BMS continuous and peak current against what your controller draws. A battery that's too small sags *sooner* than the tired one it replaces. Check your charger suits the new battery's chemistry and full-charge voltage.",
              search: "ebike replacement battery same voltage connector high discharge",
              estCostUsd: [220, 620],
            },
            {
              name: "Multimeter with pinned test leads",
              why: "Turns 'my display is broken' into a measurement in about four minutes.",
              beforeBuying: "Look for hook or clamp leads, because you can't safely hold probes while riding.",
              search: "multimeter insulated test leads alligator clamp set",
              estCostUsd: [20, 55],
            },
          ],
        },
        escalate:
          "A battery that sags hard enough to restart the electronics often has a weak or worn group of cells. Have it load-tested before you leave it charging unattended again, and stop charging if the case gets hot.",
        relatedSymptoms: ["range-collapse", "wont-charge"],
      },
      {
        id: "protocol-mismatch",
        name: "Controller and display protocols that don't match, despite fitting",
        summary:
          "Makers share the same 5 V, ground and data pin, but signal them in completely different ways. A plug that fits proves nothing.",
        prior: 1,
        severity: "moderate",
        diyLevel: "intermediate",
        timeEst: "1–2 hr of cross-checking",
        costEstUsd: [0, 260],
        animation: "signal-trace",
        explanation:
          "Bafang controllers and displays use Bafang's own signaling, and even within that range C-series and D-series units don't swap freely. Kits sold as VF, KLYUE and similar use a different data format and voltage thresholds on a plug that looks the same. Other kits expect their own protocol, and some cheap systems send no data at all. They read a voltage level or a string of pulses. All of them want 5 V, ground and a 'data' pin, so a mismatched pair can look correctly wired and even light the backlight, while never agreeing on what a byte means. Pin adaptors only re-map power and ground. They can't translate a protocol.",
        fix: {
          steps: [
            {
              title: "Identify both ends separately",
              body: "Read the model numbers off the controller and the display themselves. Count the pins and note the plug's shape and size. The bike brand tells you almost nothing; the controller's sticker tells you the family.",
            },
            {
              title: "Check compatibility with the maker, in writing",
              body: "Ask the seller to confirm in writing that the two exact model numbers work together. Don't rely on the product page headline. Protocol versions change between production runs, and the seller's notes are the only current source.",
            },
            {
              title: "Configure the pair after fitting",
              body: "Even a matched pair behaves oddly until you set wheel size, cadence sensor type and pulse count, throttle type and display model in the maker's app or setup software. Many 'new display doesn't work' cases are just not set up yet.",
            },
          ],
          parts: [
            {
              name: "Configuration interface cable for the controller",
              why: "Most mismatch symptoms are really settings that were never set, and you can't check them without the cable.",
              beforeBuying:
                "The cable is made for a controller model, not a bike. Check it names your exact controller and works with your firmware's software.",
              search: "ebike controller USB configuration cable service tool lead",
              estCostUsd: [15, 60],
            },
            {
              name: "Correctly paired display, sold by model number",
              why: "The only reliable fix when the pair really can't be made to talk.",
              beforeBuying:
                "Do not buy a 'universal 8-pin' display. Universal only means the plug fits. Before ordering, confirm the protocol, wheel size range, cadence sensor type and pulse count, brake cutoff plugs, throttle type and voltage range.",
              search: "ebike display protocol compatible specific controller model number",
              estCostUsd: [45, 180],
            },
          ],
        },
        escalate:
          "If the pair is listed as compatible and still won't talk, phone the seller before ordering another part. A different firmware version is usually the answer, and only they know which batch you got.",
      },
      {
        id: "display-failed",
        name: "Failed display unit",
        summary:
          "It happens, but far less often than people think. Prove the power supply first, then buy.",
        prior: 1,
        severity: "minor",
        diyLevel: "basic",
        timeEst: "20–40 min",
        costEstUsd: [45, 220],
        animation: "display-mock",
        explanation:
          "There's little inside a display to go wrong: a voltage regulator, an LCD driver, a conductive strip pressed between glass and board, and a rubber keypad. A drop breaks the strip's pressure contact, showing as missing segments that return when you squeeze the case. Keypad membranes wear through, and a stuck up-assist button looks like an assist fault. The impostor that costs money is the controller's 5 V supply: if that regulator has died, every display you fit stays blank and the good original sits in a drawer. A real display failure is a diagnosis of exclusion. Rule out the connector, the cable, the supply and the protocol, and only then the display.",
        fix: {
          steps: [
            {
              title: "Confirm the supply is arriving",
              body: "With the bike on, and the pin layout from the maker's diagram, check that the power and ground pins are live at the connector. No 5 V means the fault is in the controller or the cable, not the display.",
            },
            {
              title: "Exercise the buttons and the glass",
              body: "Press every key and watch for a response. A stuck or dead key is a keypad failure, repairable on some units. If gentle pressure near the lens brings missing segments back, the strip contact has lifted. That usually means a new display, sometimes a reseat.",
            },
            {
              title: "Swap to prove it",
              body: "The decisive test is a known-good display of the same model on the same cable. If it works, you've found the fault without guessing. If it doesn't, the cable and controller are still suspects.",
            },
          ],
          parts: [
            {
              name: "Identical replacement display model",
              why: "Same protocol, same plug, same settings. Fit it and forget it.",
              beforeBuying:
                "Match the model number and, where marked, the firmware generation. 'Fits the same bike' listings often ship a different protocol version, and you'll pay return postage on a part that was never going to talk to your controller.",
              search: "ebike LCD display exact model number replacement",
              estCostUsd: [45, 190],
            },
            {
              name: "Rubber keypad / button membrane for the model",
              why: "When the fault is a sticky or dead key, the membrane costs pennies against a whole display.",
              beforeBuying: "Only order it if the model has a replaceable membrane. Many are glued in.",
              search: "ebike display keypad membrane replacement buttons",
              estCostUsd: [5, 18],
            },
          ],
        },
        escalate:
          "If the display is dead *and* there's no power at the controller's display connector, you're inside a controller. Repair or replace, the battery is still connected nearby, so leave it to someone who does it regularly.",
      },
      {
        id: "peripheral-code",
        name: "The code is reporting a fault in another part of the bike",
        summary:
          "Throttle, brake cutoff, cadence sensor, heat and low voltage all show up on the screen. The display is only the messenger.",
        prior: 2,
        severity: "moderate",
        diyLevel: "basic",
        timeEst: "30–90 min",
        costEstUsd: [10, 120],
        animation: "signal-trace",
        explanation:
          "The controller decides whether to assist from several inputs: throttle voltage, brake cutoff, cadence or torque pulses, motor position (Hall) signals, battery voltage and its own temperature. If one stops making sense, it sets a fault and the display shows it. Two deserve real respect. A throttle whose voltage has drifted reads as 'not at zero', so the controller locks out assist to avoid running the motor with no input. It's a safety decision, and the screen is fine. A brake cutoff whose magnet has moved, or whose wire has rubbed through, tells it you're braking all the time, so assist never comes on. Both are cheap, and easy to prove: unplug the suspect and test again.",
        fix: {
          steps: [
            {
              title: "Isolate by disconnection",
              body: "Switch off, unplug the throttle, switch on, and test the bike on pedal assist alone, parked with the wheels on the ground. Repeat with each brake cutoff unplugged, then the cadence sensor, plugging each one back in before you touch the next. Whichever unplugging changes the code holds your fault. Do not ride with a cutoff unplugged. This is only a test.",
              caution:
                "Never bypass a brake cutoff or a throttle and ride. Both are safety locks, and a motor that assists while you brake is a crash waiting for a corner.",
            },
            {
              title: "Check the throttle at rest",
              body: "With the throttle unplugged and the bike on, the reference wire should sit steady at its rest voltage. Most Hall throttles idle near 0.8–1.0 V on a 5 V supply and rise toward 4 V at full twist. One that reads full voltage at rest has failed, and will run the motor the moment the safety lock lets it.",
            },
            {
              title: "Set the cutoffs and check the sensors",
              body: "On a magnetic cutoff the gap between magnet and sensor is a couple of millimeters, and position matters. A knocked lever, or a magnet that has spun in its holder, reads as permanently on. Adjust the sensor, not the lever, and check the cutoff releases when the lever comes back.",
            },
          ],
          parts: [
            {
              name: "Replacement twist throttle for your protocol",
              why: "The usual fix for a throttle-range code, and a part that wears on a hard-used bike.",
              beforeBuying:
                "Confirm the pin count *and* the output type (linear Hall or potentiometer), and whether your controller expects 5 V or 3.3 V. A throttle that reads high at rest will drive the motor without you touching it, so test the rest voltage before riding.",
              search: "ebike twist throttle 5V hall replacement connector",
              estCostUsd: [12, 40],
            },
            {
              name: "Cadence (PAS) sensor and magnet ring",
              why: "An assist code that comes and goes, with nothing else to explain it, is often cracked magnets in the ring or a sensor gap knocked out.",
              beforeBuying:
                "Count the magnets and check whether your system expects a reed or a Hall sensor. Pulses per turn change how the assist behaves if you get it wrong.",
              search: "ebike pas cadence sensor magnet disc hall",
              estCostUsd: [10, 32],
            },
            {
              name: "Brake lever with cutoff, or a standalone cutoff sensor",
              why: "Where the cutoff body itself is cracked or the internal reed has failed.",
              beforeBuying:
                "Brake levers are safety parts: they mount differently model to model, and on hydraulic brakes they affect the fluid. If your system has a separate cutoff sensor, fit that instead.",
              search: "ebike brake lever cutoff sensor motor inhibitor",
              estCostUsd: [12, 55],
            },
          ],
        },
        escalate:
          "If a code survives with every sensor unplugged one at a time, the fault is inside the controller: a power rail, a MOSFET driver or the firmware. Get the exact model before buying anything, and take it to someone who tests controllers instead of swapping them.",
        relatedSymptoms: ["range-collapse"],
      },
    ],
  },
];
