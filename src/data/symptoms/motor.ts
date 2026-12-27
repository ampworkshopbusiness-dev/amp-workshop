import type { Symptom } from "../types";

/**
 * Motor. Two paths: noise from a hub that is still working, and a hub that
 * delivers nothing at all. Both are dominated by the same handful of suspects
 * - nylon reduction gears, the one-way clutch, the phase cable, and the
 * controller's inputs - and both are where riders spend $300 on a hub that was
 * never the problem.
 */
export const motorSymptoms: Symptom[] = [
  {
    id: "hub-noise",
    slug: "ebike-hub-motor-noise-clicking-grinding",
    categoryId: "motor",
    title: "Clicking, grinding or whining from the hub motor",
    blurb:
      "A geared hub is never silent, but it has one normal sound. This is the noise that changed: a coarse grind when you pedal hard, a ratchet when you coast, a whine that rises with assist, or a knock each time the motor kicks in.",
    common: true,
    say: ["motor noise", "motor grinding", "motor whine", "motor clicking", "noise from hub", "hub motor noise", "motor rattles", "stripped gears", "motor sounds rough", "grinding noise from rear wheel", "noise from rear wheel", "rear wheel grinding", "noisy motor", "motor making noise", "motor squealing", "motor squeals", "motor whining", "motor vibrates", "motor vibration", "motor is loud", "loud motor", "new motor noise", "mid drive noise", "motor knocking", "motor scraping", "stripped gear", "nylon gear", "motor bearing", "motor hums", "noisy vibrating", "very noisy", "strange noise", "weird sound", "whirring", "rumble", "knocking noise", "grinding sound", "inside the motor", "open the motor", "motor grease"],
    animation: "hub-motor",
    guideTitle: "Hub motor noise: separating gears, clutch, bearings and wiring",
    guideIntro:
      "Most hub-motor noise is not a dying motor. More often it is one of a few cheap things - worn nylon gears, a dry or glazed one-way clutch, a position sensor that leaves the controller guessing, a bearing, or a wheel not clamped in the frame. Test in the right order and you name the fault before you spend anything. Watch what the noise follows - pedal load, cadence, road speed or assist level.",
    flow: [
      "q-noise-tracks-what",
      "q-power-off-spin",
      "q-drive-slipping",
      "q-start-up-behavior",
      "q-heat-and-clamp",
    ],
    questions: [
      {
        id: "q-noise-tracks-what",
        prompt:
          "Ride it and work out what the noise follows. Is it pedal effort, assist level, road speed, or your cadence?",
        why: "This one check sorts almost every hub noise. Motor faults follow assist current. Gears follow torque. Bearings and the wheel follow road speed, and ignore the power switch. Ticking that follows your pedaling comes from the one-way clutch or the crank sensor ring. Get it wrong and you swap a $300 hub to fix $25 of plastic gears, or leave a loose wheel in the frame.",
        kind: "listen",
        animation: "hub-motor",
        steps: [
          "On a flat, safe stretch, ride at assist level 0, then 1, then maximum. Note which change alters the noise.",
          "Watch the pitch: does it follow your pedaling or the speedometer? If it speeds up when you spin faster at the same road speed, it follows the cranks.",
          "Stand up and push hard, then sit and coast with the pedals still. Load noise comes and goes. Drag noise stays.",
          "Pedal hard *above* the assist cut-off speed, or with assist off. That loads the one-way clutch, not the gears.",
        ],
        tools: ["A quiet road and one focused ride"],
        answers: [
          {
            id: "grind-under-load",
            label:
              "A coarse grind or ratcheting that only appears when power goes through the hub, and stops the instant I ease off",
            meaning:
              "Teeth skipping under torque. That is the reduction gears, or the ring gear moving in its housing. The electric side does not care whether you are pedaling.",
            evidence: [
              { cause: "planetary-gears", weight: 4 },
              { cause: "freewheel-clutch", weight: 2 },
              { cause: "wheel-bearing", weight: -2 },
              { cause: "hall-sensors", weight: -2 },
            ],
          },
          {
            id: "cadence-locked",
            label: "A tick or click once or a few times per pedal stroke, even with assist switched off",
            meaning:
              "Something that turns with the cranks is making it: the one-way clutch inside the hub, or the magnet ring and sensor at the bottom bracket. Not the motor windings.",
            evidence: [
              { cause: "freewheel-clutch", weight: 4 },
              { cause: "sts-position-sensor", weight: 3 },
              { cause: "planetary-gears", weight: -1 },
              { cause: "phase-chafe", weight: -3 },
            ],
          },
          {
            id: "speed-only",
            label: "A rumble or rough hum that rises with road speed and is there whether the motor is on or off",
            evidence: [
              { cause: "wheel-bearing", weight: 5 },
              { cause: "loose-axle", weight: 2 },
              { cause: "planetary-gears", weight: -3 },
              { cause: "hall-sensors", weight: -3 },
            ],
          },
          {
            id: "assist-locked",
            label: "An electrical whine or groan that gets louder the harder the motor works, even with the wheel off the ground",
            meaning:
              "If it is still there with no load, it is not gears. Current is doing something wrong: a chafed phase, shorted turns, or a bad position signal.",
            evidence: [
              { cause: "phase-chafe", weight: 4 },
              { cause: "hall-sensors", weight: 2 },
              { cause: "planetary-gears", weight: -3 },
              { cause: "wheel-bearing", weight: -3 },
            ],
          },
          {
            id: "standstill-only",
            label: "Only from a dead stop or below walking pace, then it smooths out completely",
            evidence: [
              { cause: "sts-position-sensor", weight: 4 },
              { cause: "hall-sensors", weight: 3 },
              { cause: "planetary-gears", weight: -2 },
            ],
          },
        ],
        branch: {
          "speed-only": ["q-power-off-spin"],
          "standstill-only": ["q-start-up-behavior", "q-power-off-spin"],
          "assist-locked": ["q-heat-and-clamp", "q-start-up-behavior"],
          "grind-under-load": ["q-drive-slipping", "q-power-off-spin"],
          "cadence-locked": ["q-drive-slipping", "q-start-up-behavior"],
        },
      },
      {
        id: "q-power-off-spin",
        prompt:
          "Switch the bike off, lift the rear wheel, spin it hard by hand and listen. Then grab the tire and try to shift the wheel side to side.",
        why: "With the motor dead, nothing in the drive can make noise by itself. Anything you hear or feel is mechanical: bearings, the axle, something stuck inside, or a loose shell. It is the cheapest test here, and takes about 90 seconds. The side-to-side check matters as much: play at the tire means the hub is not held in place, and play wears the dropouts oval.",
        kind: "feel",
        animation: "hub-motor",
        safety:
          "Support the bike properly: a work stand, or the rear axle on a stable stack. Do not balance it on the display or a fork shaft. Keep fingers, cables and clothing clear of a wheel you just spun hard. The rotor and sprocket edges are sharp.",
        steps: [
          "Shift to the smallest sprocket so the chain does not load the hub. Give the wheel a firm spin and put your ear near the dropout.",
          "Grade what you hear: smooth and silent, a grainy rumble, a regular tick, or a scrape that changes with speed.",
          "Grab the tire at 3 and 9 o'clock and push and pull. Any click or clunk is bearing play. Repeat at 12 and 6 for fore/aft play.",
          "With the wheel still off the ground, look where the motor cable leaves the hub. Is the grommet there? Is the cable touching anything?",
          "Note whether the wheel coasts down slowly and evenly, or stops after a couple of turns with a notchy feel.",
        ],
        tools: ["Work stand or a stable stack of books", "Torch"],
        answers: [
          {
            id: "rough-with-play",
            label: "Grainy rumble or grinding, and I can feel movement side to side",
            evidence: [
              { cause: "wheel-bearing", weight: 5 },
              { cause: "loose-axle", weight: 2 },
              { cause: "planetary-gears", weight: -2 },
              { cause: "phase-chafe", weight: -3 },
            ],
          },
          {
            id: "silent-smooth",
            label: "Silent and smooth with the power off - the noise only exists when the motor is live",
            meaning:
              "Then the wheel and its bearings are fine, and the fault is in the electrics or the gears. Do not buy bearings.",
            evidence: [
              { cause: "wheel-bearing", weight: -4 },
              { cause: "loose-axle", weight: -3 },
              { cause: "planetary-gears", weight: 2 },
              { cause: "hall-sensors", weight: 2 },
              { cause: "phase-chafe", weight: 2 },
            ],
          },
          {
            id: "dragging-notchy",
            label: "It does not coast - the wheel stops quickly with a notchy, magnetic drag",
            evidence: [
              { cause: "freewheel-clutch", weight: 4 },
              { cause: "phase-chafe", weight: 3 },
              { cause: "planetary-gears", weight: -2 },
            ],
          },
          {
            id: "play-no-noise",
            label: "No bearing noise, but the axle nuts are loose or the wheel is not sitting square in the dropouts",
            evidence: [
              { cause: "loose-axle", weight: 5 },
              { cause: "wheel-bearing", weight: 1 },
            ],
          },
          {
            id: "scrape-speed",
            label: "A scrape or rub that sweeps once per wheel revolution",
            evidence: [
              { cause: "wheel-bearing", weight: 2 },
              { cause: "loose-axle", weight: 3 },
              { cause: "freewheel-clutch", weight: -2 },
              { cause: "sts-position-sensor", weight: 1 },
            ],
          },
        ],
      },
      {
        id: "q-drive-slipping",
        prompt:
          "Standing behind the bike with the rear wheel on the ground, does the motor's pull reach the pavement?",
        why: "A geared hub has two jobs: make torque, and pass it to the wheel through a one-way clutch so you can coast. They fail differently. Stripped nylon gears make noise and lose drive in bursts, and the hub revs up as the teeth skip. A glazed or over-greased clutch slips, quietly or with a tick, while the motor spins freely under you. Both look fine with the wheel in the air, which is why riders test on a stand, decide the hub is fine, and get stranded on the first hill.",
        kind: "feel",
        animation: "hub-motor",
        safety:
          "Stand clear of the wheel with the bike stable, ideally with a second person or a stand. A hub that suddenly bites after slipping will lurch the bike sideways.",
        steps: [
          "Rear wheel on the ground, walking pace, and a short pulse of maximum assist. Feel for the bike being pushed, not just the hub changing pitch.",
          "If the hub's note climbs but the bike does not speed up, it is slipping. The rotor is turning faster than the wheel, which only the gears or the clutch can allow.",
          "Now repeat with the rear wheel lifted. If it spins freely in the air but will not drive on the ground, the fault is in the drive path, not the motor.",
          "With assist off, pedal hard standing up and listen for a fast ratchet. Then stop pedaling and push the bike: a clutch that will not release feels like gentle, constant braking.",
        ],
        tools: ["A hill or a wall to lean against helps"],
        answers: [
          {
            id: "revs-no-pull",
            label: "Under load it revs up and pitches higher but the bike does not speed up",
            meaning:
              "Either the reduction gears are stripping teeth or the one-way clutch is slipping. Neither shows up with the wheel in the air.",
            evidence: [
              { cause: "planetary-gears", weight: 4 },
              { cause: "freewheel-clutch", weight: 4 },
              { cause: "hall-sensors", weight: -2 },
            ],
            recommendService: true,
          },
          {
            id: "clutch-ratchet",
            label: "A fast ticking or ratcheting when I pedal, loudest just over the assist cut-off speed",
            evidence: [
              { cause: "freewheel-clutch", weight: 5 },
              { cause: "planetary-gears", weight: -1 },
              { cause: "sts-position-sensor", weight: -2 },
            ],
          },
          {
            id: "holds-back",
            label: "It feels like gentle braking when I coast or pedal without assist, with a crunch at the start of pedaling",
            meaning:
              "The clutch is not releasing, so the wheel drags the rotor round. Common on direct-drive hubs, and often caused by the wrong, over-thick grease in the one-way unit.",
            evidence: [
              { cause: "freewheel-clutch", weight: 4 },
              { cause: "wheel-bearing", weight: 2 },
              { cause: "planetary-gears", weight: -2 },
            ],
          },
          {
            id: "uneven-pull",
            label: "It pulls hard but unevenly - one tight spot or a clunk per revolution",
            evidence: [
              { cause: "planetary-gears", weight: 3 },
              { cause: "loose-axle", weight: 3 },
              { cause: "hall-sensors", weight: 2 },
              { cause: "wheel-bearing", weight: 1 },
            ],
          },
          {
            id: "pulls-normal",
            label: "No slipping at all - it pulls hard and evenly, it is just noisy",
            evidence: [
              { cause: "freewheel-clutch", weight: -4 },
              { cause: "planetary-gears", weight: -2 },
              { cause: "loose-axle", weight: -2 },
            ],
          },
        ],
      },
      {
        id: "q-start-up-behavior",
        prompt: "From a dead stop, how does the hub begin to turn?",
        why: "At a standstill a hub motor makes almost no back-EMF, so the controller cannot tell where the rotor is from the motor alone. Something has to tell it: hall sensors in the hub, or the pedal-assist ring at the cranks. If that signal is gapped wrong, dirty, loose or missing a magnet, the controller fires the wrong winding pair for the first fraction of a turn. You feel that as a judder or a single grind, which goes once the rotor spins fast enough to track itself.",
        kind: "feel",
        animation: "sensor-ring",
        steps: [
          "Launch from a dead stop on the flat at maximum assist, then again at level 1. Note any judder, a hard grind, or the wheel briefly wanting to go backwards.",
          "Turn the cranks slowly by hand with the bike on and listen at the bottom bracket: a click per magnet, or a scrape if the ring is touching the frame or sensor.",
          "Look at the sensor and its magnet ring: gap about 1–3 mm, ring clean and not spinning on the spindle, every magnet present and glued, cable not pinched at the frame.",
          "Read any error code the display shows and write down exactly when it appears - during the judder, or only after it.",
          "If your kit has hall sensors, check whether the judder is the same at level 1 as at level 5. Position faults usually ignore load.",
        ],
        tools: ["Feeler gauge, or a folded business card for a rough gap check", "Display manual for the code list"],
        answers: [
          {
            id: "judder-then-smooth",
            label: "It judders or cogges for the first half-turn, then runs perfectly",
            evidence: [
              { cause: "sts-position-sensor", weight: 4 },
              { cause: "hall-sensors", weight: 4 },
              { cause: "planetary-gears", weight: -2 },
            ],
          },
          {
            id: "no-static-start",
            label: "It will not start from a standstill at all, but assists fine once I am rolling",
            meaning:
              "Classic loss of the position signal. The controller cannot fire the phases blind, so it waits until the rotor is turning before it engages.",
            evidence: [{ cause: "sts-position-sensor", weight: 5 }],
          },
          {
            id: "error-code",
            label: "The display throws an error code exactly when it misbehaves",
            evidence: [
              { cause: "hall-sensors", weight: 4 },
              { cause: "sts-position-sensor", weight: 2 },
              { cause: "phase-chafe", weight: 1 },
            ],
          },
          {
            id: "crank-noise",
            label: "The noise is at the bottom bracket, not the wheel - clicking or scraping by the cranks",
            evidence: [
              { cause: "sts-position-sensor", weight: 4 },
              { cause: "freewheel-clutch", weight: -2 },
              { cause: "planetary-gears", weight: -3 },
            ],
          },
          {
            id: "starts-fine",
            label: "Starts perfectly every time; the noise only appears under heavy load higher up",
            evidence: [
              { cause: "sts-position-sensor", weight: -4 },
              { cause: "hall-sensors", weight: -3 },
              { cause: "planetary-gears", weight: 3 },
            ],
          },
        ],
      },
      {
        id: "q-heat-and-clamp",
        prompt:
          "Last, and the most important: how hot does it get, and how firmly is the wheel held in the frame?",
        why: "Heat and movement are the two things that turn a noisy hub into an expensive or unsafe one. A hub losing torque to a chafed phase or shorted turns turns your amps into heat in the shell instead of rotation in the wheel, so the casing and the cable exit get really hot. And a wheel that can rotate in its dropouts is not a noise problem at all. Motor reaction torque is trying to twist the wheel out of the frame, and each small movement is the knock you have been hearing.",
        kind: "feel",
        animation: "thermal",
        safety:
          "Do not grab a hub shell straight after a hard ride. A hub running on chafed phases can get hot enough to blister bare skin. Test with the back of your hand after the bike has rested a couple of minutes, and keep your hand clear of the spokes and rotor.",
        steps: [
          "After a normal ride, put the back of your hand on the hub shell, then on the cable where it leaves the hub. Warm is fine. Hot enough to pull away is not.",
          "Smell near the cable exit and the phase connector. Burnt varnish or hot plastic ends this diagnostic immediately.",
          "Wheel on the ground, brake held, brief pulse of assist. Watch the axle and dropout for any rotation of the wheel against the frame.",
          "Check the torque arm or the anti-rotation washers: present, the right way round, not cracked, nuts tight. Shiny wear marks or fresh paint rubbed off at the dropout is the tell.",
          "Push the loom along its whole route and look for contact with a rack stay, mudguard bolt, chainstay edge or the chainring.",
        ],
        tools: ["Torch", "Socket or spanner for the axle nuts"],
        answers: [
          {
            id: "burnt-or-scalding",
            label: "It smells of burnt varnish or hot plastic, or the shell is too hot to hold",
            stop: true,
            stopMessage:
              "Stop riding this bike. A burnt-varnish smell, or a hub too hot to hold, means insulation has already failed: either a phase wire shorting to the shell, or turns shorting inside the winding. The motor is now a heater, and the fault will spread to the controller and to any plastic or cable guide touching it. Park it, let it cool, unplug the battery, and do not keep resetting it to see if it recovers. A hub that has cooked its insulation is not saved by a new bolt or a dab of grease. Get the cable, the controller and the windings tested by someone who does this often, and expect the controller to have gone with the motor.",
          },
          {
            id: "hot-cable-exit",
            label: "Warm hub, but the cable where it exits is noticeably hotter than the shell",
            meaning:
              "Heat in the cable, not the motor, means contact resistance or a partial short in the lead. Open that connector and look before you blame the hub.",
            evidence: [
              { cause: "phase-chafe", weight: 5 },
              { cause: "planetary-gears", weight: -1 },
            ],
          },
          {
            id: "wheel-moves",
            label: "The wheel visibly shifts, or knocks once as the motor engages",
            evidence: [
              { cause: "loose-axle", weight: 5 },
              { cause: "wheel-bearing", weight: 2 },
            ],
            recommendService: true,
          },
          {
            id: "cool-and-solid",
            label: "Cool, and the wheel is not moving anywhere",
            meaning:
              "Then this is a wear and noise problem, not a safety one. Take your time with the gear, clutch and bearing tests.",
            evidence: [
              { cause: "phase-chafe", weight: -4 },
              { cause: "loose-axle", weight: -4 },
            ],
          },
          {
            id: "loom-touching",
            label: "The motor cable is pinched or rubbing where a rack, mudguard or bolt was fitted",
            evidence: [
              { cause: "phase-chafe", weight: 4 },
              { cause: "loose-axle", weight: 1 },
            ],
          },
        ],
      },
    ],
    causes: [
      {
        id: "planetary-gears",
        name: "Worn nylon planetary reduction gears",
        summary:
          "The plastic gears inside a geared hub are meant to wear out first. When their teeth chip, they skip under torque and grind.",
        prior: 3,
        severity: "moderate",
        diyLevel: "intermediate",
        timeEst: "1–2 hr to open and inspect · 1–3 days with parts",
        costEstUsd: [25, 150],
        animation: "hub-motor",
        premium: true,
        explanation:
          "A geared hub reduces speed in one or two stages. A steel sun gear on the motor shaft drives three or more nylon planet gears inside a steel ring gear pressed into the shell. Nylon is deliberate: it is quiet, and it shears before an expensive winding does. The failure is gradual. You get a coarse grind or ratchet under pedaling load that gets louder as the load rises and stops when you coast. Each skipped tooth is the noise. Two things speed it up: a factory grease smear instead of a full gear chamber, and full assist from a standstill on steep ground, where the gears take their worst torque. Fully worn, the hub revs without driving the wheel. Check the ring gear too - a worn nylon set often scores it.",
        fix: {
          steps: [
            {
              title: "Confirm before ordering",
              body: "The signature is a grind that follows load, with a hub that spins freely and silently in the air. Lift the wheel and apply assist: quiet and smooth. Put it back on the ground and stand up on the pedals: grinding. That points to the gears, not the bearings or the electrics.",
            },
            {
              title: "Open the shell without losing your way",
              body: "Photograph the washer and spacer stack on each side before anything comes off, and the planet gears as they lift out. Order and count matter: the wrong number of planets, or a missing thrust washer, wrecks a new ring gear. Clean out the old grease, then look for worn or rounded teeth, chips, a ring gear that turns in the shell, and scoring on the sun gear.",
              caution:
                "If the steel ring gear has worked loose in the shell, or the sun gear's teeth are chewed, new nylon gears alone will fail again within weeks.",
            },
            {
              title: "Rebuild with the right grease and a proper closing sequence",
              body: "Fit the new gears with a quality lithium or PTFE EP2 grease packed into the chamber: a generous fill, not a smear, and no light oil, which pumps out of the mesh. Draw the cover or shell down evenly, alternating sides in three stages. A cover pulled in on one side binds the gears and howls. Check the wheel spins freely before the tire goes back on.",
            },
          ],
          parts: [
            {
              name: "Nylon planetary gear set for the hub",
              why: "The whole repair, and typically under half the price of a replacement hub.",
              beforeBuying:
                "Find the hub model and stage count first. Single-stage and two-stage sets are not interchangeable, tooth counts differ between brands with shells that look identical, and the kit must have the right number of planets and thrust washers. Match the ring gear too if yours is scored.",
              search: "ebike hub motor nylon planetary gear set with bearings",
              estCostUsd: [15, 60],
            },
            {
              name: "PTFE or lithium EP2 gear grease",
              why: "Most of these failures are as much starvation as wear. A proper fill is what makes the repair last.",
              beforeBuying: "Do not use thin chain oil, or heavy chassis grease that will not wet a plastic gear.",
              search: "PTFE synthetic grease multipurpose tube",
              estCostUsd: [6, 18],
            },
            {
              name: "Ring gear or complete hub shell",
              why: "Only needed if the steel is scored or the ring has moved in the shell. Price it before you start, so the repair does not leave you with a dead bike.",
              beforeBuying:
                "Check shell diameter (100 mm is the common geared rear size), axle length, dropout spacing, rotor mount, and freewheel or cassette body before you order.",
              search: "hub motor ring gear clutch assembly replacement",
              estCostUsd: [25, 140],
            },
          ],
        },
        escalate:
          "If the ring gear needs pressing in with retaining compound, or the shell threads are damaged, that is a lathe-and-press job. Also stop if you find metal smear inside: a bearing or shaft has gone with the gears.",
        relatedSymptoms: ["motor-dead", "range-collapse"],
      },
      {
        id: "freewheel-clutch",
        name: "Worn or sticky internal one-way clutch / freewheel",
        summary:
          "The clutch that lets you coast is slipping or refusing to release. The motor makes torque; the wheel only sometimes gets it.",
        prior: 2,
        severity: "moderate",
        diyLevel: "intermediate",
        timeEst: "2–4 hr",
        costEstUsd: [20, 120],
        animation: "hub-motor",
        explanation:
          "Every hub that coasts has a one-way clutch: an external freewheel body on most geared hubs, or an internal sprag - wedge-shaped rollers that jam between a race and the shell - on many others. Two failure modes, and they feel opposite. Worn or glazed wedges slip: the motor's note climbs under load while the bike stops accelerating, and you get a fast ratchet past the assist cut-off. Sticky wedges do the reverse: thick grease glues the clutch partly on, so you hear a crunch as pedaling starts and feel light braking while coasting. The sticky version is usually self-inflicted, because the rollers need thin oil to drop into their wedging angle. Watch the trap: a slipping clutch and stripped gears both show as revving with no pull, and one is a $30 part while the other is a full hub service.",
        fix: {
          steps: [
            {
              title: "Separate clutch from gears",
              body: "Pedal at speed with assist off. Clutch noise follows your pedaling, whether or not the motor is drawing current. Gear noise needs torque through the hub and goes quiet when you coast. If pedaling with no assist produces the ratchet, start at the clutch.",
            },
            {
              title: "Service the clutch with the correct lubricant",
              body: "Where the design allows, take off the freewheel or open the clutch end. Clean out every trace of thick grease, then oil the wedges and race with a few drops of light oil. The maker's figure wins, but a thin machine oil or fork oil is the right class of product. Turn the inner race by hand: it should lock one way and spin freely the other.",
              caution:
                "Never pack grease into a sprag chamber. It is the most common way a clutch service comes back worse than it went in.",
            },
            {
              title: "Replace rather than persevere if the race is scored",
              body: "Pitted or blued races, or a freewheel body with rounded teeth, will chew up a new clutch. Fit the new unit, torque or clamp it the way the hub is designed, and re-check the drive under load on the ground, not just on a stand.",
              caution:
                "If the sprocket is threaded onto the clutch, check the thread and the locking method before you ride. A freewheel that comes loose under motor torque will unscrew itself.",
            },
          ],
          parts: [
            {
              name: "Replacement freewheel or sprag clutch assembly",
              why: "The clutch wears out on high-torque bikes. The whole repair is usually the unit plus oil.",
              beforeBuying:
                "Match the hub model and the sprocket interface (13T or 16T, threaded freewheel or cassette body), and check whether your thread is the common 1-inch 24 TPI. Make sure your tool fits before you buy.",
              search: "ebike hub freewheel replacement sprag clutch assembly",
              estCostUsd: [18, 85],
            },
            {
              name: "Light oil for the one-way clutch",
              why: "The rollers need oil thin enough to let them wedge. This is the part people get wrong.",
              beforeBuying:
                "Thin only. Anything thick - grease, heavy chain lube, wet oil - glues the rollers and turns a slipping clutch into a dragging one.",
              search: "fork oil light machine oil one way clutch lubricant",
              estCostUsd: [5, 15],
            },
            {
              name: "Freewheel remover and chainwhip or strap wrench",
              why: "Only if you do not already own them, and only if your hub uses a removable freewheel body.",
              beforeBuying: "Check the spline pattern of your freewheel remover against the sprocket before ordering. The two common ones are close enough to mix up and wreck the notches.",
              search: "freewheel remover chainwhip ebike hub strap wrench",
              estCostUsd: [20, 55],
            },
          ],
        },
        escalate:
          "A direct-drive hub whose sprag has failed inside usually needs the whole shell split and a press. If you do not already have the tools, the labor is worth more than the part - send it out.",
        relatedSymptoms: ["motor-dead"],
      },
      {
        id: "sts-position-sensor",
        name: "Pedal-assist / torque (static-start) sensor fault",
        summary:
          "The hub is fine. The controller does not know where your cranks are, so it fires the phases badly from a standstill.",
        prior: 2,
        severity: "minor",
        diyLevel: "basic",
        timeEst: "20–60 min",
        costEstUsd: [10, 200],
        animation: "sensor-ring",
        explanation:
          "Assist from a dead stop needs to know where the rotor or cranks are. A magnet ring and sensor at the bottom bracket do that, or a strain-gauge torque ring does, and many kits use both. The gap is only a couple of millimeters - the same distance a ring can creep, a magnet can lift out, or a cable can be pinched away. If the signal drops a pulse or arrives late, the controller refuses to start or guesses, and a guess sounds like a grind or judder for the first half crank turn. It repeats: same crank angle every time, worst from a standstill, gone once you roll. Torque sensors fail differently: they measure a tiny flex in the spindle, so a loose crank, a dirty square taper, or a sensor never re-zeroed gives a lurching start, not a noise. Check the gap, the magnets and the cable first - this is the cheapest repair here.",
        fix: {
          steps: [
            {
              title: "Set the air gap and check the ring",
              body: "Clean the magnet ring and the sensor face, then set the gap to about 1–3 mm. A couple of folded business cards is a workable gauge if the maker gives no figure. Check every magnet is present, glued and lined up, and that the ring cannot turn on the spindle. Spin the cranks by hand and watch for the ring touching the sensor or the chainstay.",
            },
            {
              title: "Prove the signal, not the wire",
              body: "Trace the sensor cable back to the controller or the extension loom. Look for a pinch at a frame edge, a crushed section under a rack bolt, or a connector full of grit. Check the pins are not pushed back, and that the sensor's own bolt has not worked loose, letting the body swing as the cable pulls.",
            },
            {
              title: "Re-zero and, on torque systems, check the cranks",
              body: "On a torque-sensor kit, check for crank play at the spindle and clean the interface before you touch the sensor. A crank with a hair of movement reads as rider torque. Then follow your system's calibration routine, which usually means cranks still and unloaded when you switch on.",
              caution:
                "Do not file, sand or heat a strain-gauge torque ring. The sensing elements are glued foil; once damaged the part is scrap.",
            },
          ],
          parts: [
            {
              name: "Pedal-assist / magnet ring sensor set",
              why: "Cheap, and the ring is often the part that failed. Magnets lift out, and the plastic carrier cracks.",
              beforeBuying:
                "Count the magnets (6, 12 and 24 are all common - the resolution changes, and the controller's setting must match). Confirm the mounting diameter and whether your sensor is a reed type or a hall type.",
              search: "ebike pedal assist sensor magnet ring 24 magnet hall",
              estCostUsd: [10, 40],
            },
            {
              name: "Torque sensor assembly",
              why: "Only if the ring or its cable is confirmed dead - do not buy this to fix a gap problem.",
              beforeBuying:
                "Match the spindle interface (square taper or cartridge/ISIS), the bottom bracket shell width, and the connector protocol. A torque sensor from another brand will often talk to your display but not your controller.",
              search: "ebike torque sensor square taper mid drive replacement",
              estCostUsd: [45, 180],
            },
            {
              name: "Contact cleaner and dielectric grease",
              why: "Sensor connectors live in the wettest part of the bike, and corrosion in a 5V signal line mimics a dead sensor.",
              beforeBuying:
                "Dielectric grease on the sealing face only. Getting it onto a reed sensor or into a magnet gap does nothing good.",
              search: "electrical contact cleaner dielectric grease connector",
              estCostUsd: [8, 18],
            },
          ],
        },
        relatedSymptoms: ["motor-dead"],
      },
      {
        id: "hall-sensors",
        name: "Failing hall sensors or a broken hall signal wire",
        summary:
          "The controller is being told the wrong rotor position, so it fires the wrong phase pair - cogging, a harsh start, one dead spot per revolution.",
        prior: 2,
        severity: "moderate",
        diyLevel: "intermediate",
        timeEst: "1–3 hr diagnosis · hall board swap 2–4 hr if the cable is intact",
        costEstUsd: [15, 110],
        animation: "signal-trace",
        explanation:
          "Three hall sensors, spaced 120 electrical degrees around the stator, tell the controller which rotor magnet sits over which slot. They share a 5V supply and ground, and each sends back a signal - which is why the small white connector on your motor loom has five or six wires, while the phase current runs through three fat ones. A dead hall sensor gives a wrong answer for a third of every turn. The motor still runs, but it cogges, starts harshly, whines, and has one hard spot per revolution. A sine-wave controller will often log a fault and cut output. The far more common failure is not the sensor. It is the hall cable flexing at the hub exit, a pin pushed out of that small connector, or 5V not arriving because the loom was pinched. Hall sensors also die of heat: a hub run hot for a season will cook them first.",
        fix: {
          steps: [
            {
              title: "Run the unplug test",
              body: "With the key off, unplug the small hall connector on the motor loom and take a short ride. Many sine-wave controllers fall back to sensorless starting: the hub pulls a little less eagerly but runs smooth and quiet. If the cogging goes away, the fault is in the position signals, not the gears or the wheel. Some square-wave controllers will not start without hall sensors at all, so no-start is also an answer.",
              caution:
                "Do this in an empty car park, at low speed. A bike with its sensors unplugged does not always behave gently.",
            },
            {
              title: "Measure what the meter can see",
              body: "Key on, hall connector unplugged at the controller end: check for about 5V between the supply and ground wires. Plug it back in, roll the bike by hand, and read each signal wire against ground with a DC voltmeter. A healthy hall sensor flips on and off, so it averages near mid-scale while the wheel spins. A dead one sits pinned at 0V or 5V. Crude, but enough to show which of the three to chase.",
            },
            {
              title: "Fix the cable before the board",
              body: "When the fault is a wire, the break is nearly always at the hub exit or wherever the loom flexes. Repair it properly: solder or crimp, plus adhesive-lined heat-shrink, with a service loop so the joint never flexes again. Replacing the hall board means opening the hub and pulling the rotor out without smashing the magnets against the stator. That is a bench job.",
              caution:
                "Inside the hub, keep steel fasteners and tools away from the magnets. They snap across a gap with enough force to break a knuckle or crack a stator lamination.",
            },
          ],
          parts: [
            {
              name: "Hall sensor board for the hub",
              why: "Only buy this once you have proved the cable and the 5V supply are good and one sensor is confirmed dead.",
              beforeBuying:
                "Match the hub model and magnet count. Boards look interchangeable and are not: bolt spacing, sensor position and cable length all vary, and the wrong board means opening the hub twice.",
              search: "hub motor hall sensor board replacement ebike",
              estCostUsd: [8, 30],
            },
            {
              name: "Waterproof hall/phono or JST connector set",
              why: "Re-terminating the small connector ends the pushed-out-pin fault for good, and costs less than a controller.",
              beforeBuying: "Check the pitch and shell color. 2.54 mm and 2.0 mm housings will jam into each other and damage pins.",
              search: "ebike hall connector 5 pin waterproof phono plug",
              estCostUsd: [5, 20],
            },
            {
              name: "Adhesive-lined heat-shrink and thin multi-core",
              why: "For the cable repair, which is the real fault more often than the sensors.",
              beforeBuying: "Use the same or thicker wire, and silicone-insulated flex if the repair is anywhere the loom moves.",
              search: "silicone wire 24 awg adhesive lined heat shrink",
              estCostUsd: [8, 25],
            },
          ],
        },
        escalate:
          "Opening a hub to reach the hall board means separating the shell from a stator full of strong magnets. If you have never done it, or your hub is sealed with thread-lock or a crimped shell, pay for the labor. The risk is a cracked stator, which means a new motor.",
        relatedSymptoms: ["motor-dead"],
      },
      {
        id: "phase-chafe",
        name: "Motor phase leads chafing against the frame or a fitting",
        summary:
          "Three fat wires carrying the full motor current, rubbed through and shorting into each other or the frame under load.",
        prior: 1,
        severity: "serious",
        diyLevel: "intermediate",
        timeEst: "1–3 hr · longer if the cable must be pulled and re-routed",
        costEstUsd: [20, 260],
        animation: "thermal",
        explanation:
          "The phase wires are the only cables on the bike carrying tens of amps of switched current. They leave the hub through a small hole or grommet and run past every sharp edge a frame has. Where they rub, silicone insulation glazes, darkens, lifts, and finally lets two conductors touch. A partial short between two phases takes turns out of one winding and unbalances the drive. The signs: a groan or buzz that only comes with current, cut-outs under hard load as the short heats and moves, a hub shell far hotter than it should be, and heat at the cable exit. A leak to the frame will not shock you through your shoes at 36–52 V, but it is the last warning before a dead short, with molten copper on a plastic cable guide, and it will trip a GFCI. If a hub has been shorting for a while, assume the controller's output stage is hurt too. This fault loves a freshly fitted rack or mudguard, because someone clamped the loom to a bolt without looking under it.",
        fix: {
          steps: [
            {
              title: "Find the chafe point and the extent",
              body: "Work the whole cable route with a torch. Squeeze the loom along its length and flex it where it passes a frame edge, a bolt or a rack stay. Look for glazing, blackening, a flat spot, or bare copper. Then open the phase connector. Heat-discolored or pushed-back pins mean the damage is not only where you found it.",
            },
            {
              title: "Test the motor electrically",
              body: "Unplug the phases and measure resistance between each pair. All three should read a fraction of an ohm, and all the same. A big spread means damage has reached the windings. Then measure each phase to the hub shell: it should read open circuit. Any continuity to the shell means the insulation is broken, and a cable repair alone will not save you. Finally, twist the three phase ends together and spin the wheel by hand. Smooth, heavy, even drag is the healthy answer.",
              caution:
                "Only ever do continuity and resistance tests with the battery disconnected, and never apply a high-voltage insulation tester to a winding that is still wired to electronics.",
            },
            {
              title: "Repair, re-route, and relieve the strain",
              body: "Where the copper is sound beyond the nick, cut out the damaged section and re-join it with solder or a proper crimp inside adhesive-lined heat-shrink. Then re-route the cable so nothing it touches can cut it: away from bolt edges, through a grommet or a split-loom guard, with a service loop that lets the wheel move without pulling the joint. If the damage is at the hub exit itself, pull a new length of silicone three-core cable through from the motor rather than splicing at the shell.",
              caution:
                "Do not re-insulate a charred, stiff length of wire and hope. Once silicone has gone glassy, the insulation next to the visible damage has already failed.",
            },
          ],
          parts: [
            {
              name: "Silicone three-core motor cable",
              why: "The phases must stay flexible at the hub, where ordinary PVC cable cracks within a season.",
              beforeBuying:
                "Match or exceed the original wire thickness and check the connector type your controller uses. Buy it long - a cable pulled tight across a dropout is your next fault.",
              search: "silicone wire 12 awg three core ebike motor phase cable",
              estCostUsd: [12, 45],
            },
            {
              name: "Replacement phase connector set",
              why: "The original connector is usually heat-damaged even when the cable looks fine. A fresh pair of properly crimped pins is what stops the fault coming back.",
              beforeBuying: "Match gender, current rating and pin size, and buy the housing plus pins rather than hoping to clean a burnt set.",
              search: "ebike motor phase connector 3 pin waterproof high current",
              estCostUsd: [6, 25],
            },
            {
              name: "Split loom, grommet and cable guard",
              why: "The part that stops the fault coming back. Cheap, and the reason the repair holds.",
              beforeBuying:
                "Check the inner diameter against the finished loom, not one wire, and make sure the guard clamps behind a bolt you can reach.",
              search: "split loom tubing cable grommet guard bicycle frame",
              estCostUsd: [6, 20],
            },
          ],
        },
        escalate:
          "If a phase reads to the hub shell, or the resistance between pairs is unequal, the motor itself is damaged. So is any controller that has been fed a shorted phase. Get both tested, and expect a burnt smell from the controller case to be the bad news.",
        relatedSymptoms: ["motor-dead", "power-cuts"],
      },
      {
        id: "wheel-bearing",
        name: "Worn hub bearings",
        summary:
          "Noise and rumble that have nothing to do with the motor being switched on, plus play you can feel at the tire.",
        prior: 2,
        severity: "minor",
        diyLevel: "intermediate",
        timeEst: "1–2 hr per side",
        costEstUsd: [10, 80],
        animation: "rotor-rub",
        explanation:
          "A hub motor's bearings carry everything a normal hub carries, plus the motor's weight hanging outside the dropouts, plus reaction torque. And they sit millimeters from parts hot enough to break down their grease. So they wear sooner. The failure has a sound before it has a cost: a grainy rumble that follows road speed and sounds the same with the assist off. The test that settles it is movement you can feel by grabbing the tire at 3 and 9 o'clock and pushing side to side. Leave it and the play does real damage: the axle frets and wears the dropouts oval, and on a motor hub that is a frame repair, not a bearing. Most hub motors use cartridge bearings with the size stamped in the shield, so the part is easy. The skill is getting the old one out and the new one in without pushing the force through the balls.",
        fix: {
          steps: [
            {
              title: "Identify the bearing properly",
              body: "Take it out and read the number stamped in the shield. Then check it with calipers across the inner diameter, outer diameter and width. Stamps wear off and get copied wrong, and some hubs use non-standard wide bearings you will not find from the stamp alone. Replace both bearings on the side you open, and check the axle for a fretted or grooved journal while you are in there.",
            },
            {
              title: "Fit it on the correct race",
              body: "Press the new bearing in on the ring that is the tight fit: the shell for an outer race, a sleeve on the inner race for an inner one. With only a hammer, a long drift and a socket that lands on that one ring will do. But a blow through the wrong race goes through the balls and leaves a permanent groove in a brand-new bearing. You will hear it within a hundred miles.",
              caution:
                "Never pry a bearing out with a screwdriver against the sealing lip, and never spin a dry bearing home. Both destroy the part you just bought.",
            },
            {
              title: "Re-check alignment and play before the ride",
              body: "Refit the wheel square in the dropouts with the correct washers and torque the axle. Then check there is no side-to-side play and the wheel spins freely and quietly. A bearing that still feels tight after assembly usually means the axle is clamped too hard or the spacers are the wrong length, not that the bearing is faulty.",
            },
          ],
          parts: [
            {
              name: "Matched cartridge bearing pair",
              why: "Both sides of one hub age together, and a new bearing next to a worn one buys nothing.",
              beforeBuying:
                "Measure the old part with calipers, and choose sealed (2RS) rather than open unless your hub was made to bathe its bearings in oil.",
              search: "6802 2RS bearing 6804 6903 skateboard hub matched pair",
              estCostUsd: [6, 25],
            },
            {
              name: "Bearing drift or press set",
              why: "The tool that makes this a one-hour job instead of a ruined bearing.",
              beforeBuying: "Only worth buying if you expect to keep doing wheel work; a good bike shop will press a bearing for very little.",
              search: "bearing press drift kit bicycle hub",
              estCostUsd: [25, 90],
            },
          ],
        },
        escalate:
          "If the axle journal is grooved or the dropout is worn oval, no bearing will fix it. That is a machining or frame-check job, and on an aluminum frame it is a safety one.",
        relatedSymptoms: ["range-collapse"],
      },
      {
        id: "loose-axle",
        name: "Loose hub axle or missing torque arm",
        summary:
          "The wheel is rotating inside the dropouts under motor torque. That is the knock, and it is the one on this page that can put you on the floor.",
        prior: 2,
        severity: "dangerous",
        diyLevel: "basic",
        timeEst: "20–45 min",
        costEstUsd: [0, 60],
        animation: "hub-motor",
        explanation:
          "A hub motor pushes against its own axle. The torque that drives the wheel forward tries to spin the hub backwards around the axle, and that push has to leave through the axle nuts, the washers, or a torque arm into the frame. On a vertical rear dropout, an axle that is too loose or has the wrong washers creeps a little on every hard pull. Each creep is a single knock, usually on the first pedal stroke of a hill. That is a wheel working itself loose: it wears the dropout, bends the axle, and on a carbon or thin drop-forged frame it can open a crack. The worst case is a front hub motor on a quick-release skewer, which is made to be undone by hand. A hub with 40 Nm of reaction torque will walk one open. Checking the axle nuts takes two minutes, and the fix is usually free.",
        fix: {
          steps: [
            {
              title: "Clamp it correctly and check what is actually there",
              body: "Take the wheel out. Check the dropouts are clean and undamaged, and that the correct torque washers are fitted on both sides. Refit the wheel square and tighten the axle nuts in stages, alternating sides. 35 Nm (26 ft-lb) is typical for an M10 bolt-on hub axle, but the hub maker's number wins, and on a cast aluminum dropout less is safer than more.",
              torque: "35 Nm (26 ft-lb) typical for an M10 bolt-on hub axle - use the hub's own spec if you have it",
              caution:
                "No impact gun. A hammer-blasted hub nut cracks shells, crushes dropouts and ruins bearings, and it will not tell you the dropout is already damaged.",
            },
            {
              title: "Fit the anti-rotation hardware the motor needs",
              body: "On anything over about 350 W, or any front hub motor, fit a proper torque arm or the maker's anti-rotation washers on both sides. The tab must sit behind the fork or chainstay where it cannot rotate. On a carbon tube use a metal-banded or bolted arm, not a clamp-on strap, and check the fastener's thread-lock.",
              caution:
                "A front hub motor on a quick-release skewer is not a temporary arrangement. Convert to a nutted axle with torque washers, or do not ride it.",
            },
            {
              title: "Prove it, then re-check after a ride",
              body: "Ride a short loop with the hardest acceleration you normally use. Then check the nuts by hand: anything that has moved will now be visibly tighter or looser. Look at the dropout area for shiny scrape marks or hairline cracks. If you find either, stop and have the frame checked.",
            },
          ],
          parts: [
            {
              name: "Torque arm / anti-rotation washer set",
              why: "Takes the reaction torque out of the axle and into the frame. This is what stops the knock coming back.",
              beforeBuying:
                "Match dropout style (vertical or horizontal), axle thickness and frame material. Carbon forks need a clamped arm made for carbon, not a bolt-through tab.",
              search: "ebike torque arm hub motor anti rotation washer dropout",
              estCostUsd: [15, 50],
            },
            {
              name: "Replacement axle nuts with integrated washers",
              why: "Nyloc or serrated flange nuts hold where plain ones creep, and a nut that has already stretched should not be reused.",
              beforeBuying: "Check thread pitch and length - M10 x 1 is common but not universal, and a short nut on a thick dropout is unsafe.",
              search: "m10 nylon insert axle nut serrated flange hub motor",
              estCostUsd: [4, 15],
            },
          ],
        },
        escalate:
          "Any shiny deformation, movement of the fork blade under load, or a crack at the dropout means the frame has been asked to carry torque it was not designed for. Stop riding and have the frame checked. A rear dropout fails under power exactly when you are at maximum load.",
      },
    ],
  },

  {
    id: "motor-dead",
    slug: "ebike-motor-no-assist-cuts-out",
    categoryId: "motor",
    title: "The motor gives me no help at all, or quits when I ask for power",
    blurb:
      "Throttle twisted, display on, and nothing happens. Or it pulls fine on the flat and gives up the moment the hill gets steep. Rarely a dead motor - usually an input, a connection, or heat.",
    common: true,
    urgent: true,
    say: ["motor not working", "motor wont spin", "no power to motor", "throttle not working", "throttle does nothing", "no throttle", "no assist", "motor cuts out", "motor overheating", "controller overheating", "motor stops when hot", "stutters and wont go", "throttle stopped working", "throttle dead", "pedal assist and throttle not working", "brake light stays on", "motor stopped", "motor stopped working", "motor wont run", "motor quit", "motor issue", "motor problem", "no throttle response", "no assist and no throttle", "phase wires", "hall sensor", "hall error", "controller fried", "blown controller", "bad controller", "controller shot", "burnt controller", "power loss", "motor stutters", "motor jerks", "not responding", "non functional", "does not work", "quit working", "broken motor", "broken controller", "controller died", "motor troubleshooting", "throttle problem", "throttle issue", "throttle and pas"],
    animation: "hub-motor",
    guideTitle: "E-bike motor will not assist: the five-minute checks before you buy a hub",
    guideIntro:
      "Losing all assist is the fault riders most often blame on a dead motor, and it almost never is. Usually it is a brake cut-off stuck on, a half-made phase connector, a battery whose voltage collapses the moment amps flow, or a controller protecting itself from heat. A hub that has truly failed is last on the list. A few push tests and unplugs will prove it in under an hour, with no shop manual.",
    flow: [
      "q-fail-pattern",
      "q-brake-lever-test",
      "q-throttle-versus-pas",
      "q-push-drag-test",
      "q-cutout-conditions",
    ],
    questions: [
      {
        id: "q-fail-pattern",
        prompt:
          "With the bike switched on, describe exactly what happens. Does it never engage, engage and quit, or feel like it is fighting you?",
        why: "Three faults hide behind 'the motor stopped working'. Never engaging means the controller has been told not to output, or has no working power stage. Engaging then quitting means something is tripping: heat, low voltage, or a connection that opens as it warms. A motor that brakes you means current is going where it should not. This splits the page in two, so it comes first.",
        kind: "look",
        animation: "hub-motor",
        steps: [
          "On the flat, in a safe place, switch on and try the throttle alone, then the pedal assist alone, at level 1 and at maximum.",
          "Watch the display as you try: does the assist bar respond, does a symbol appear, does an error code show?",
          "Push the bike with the power off, then with it on but not assisting. Note whether the wheel is free, notchy or dragging.",
          "Write down whether the fault is there from cold, appears after a set time, or only on one particular hill.",
        ],
        tools: ["Nothing"],
        answers: [
          {
            id: "never-engages",
            label: "Nothing, ever - no engagement at any assist level, throttle or pedaling",
            evidence: [
              { cause: "brake-cutoff", weight: 4 },
              { cause: "controller-failed", weight: 3 },
              { cause: "phase-connector", weight: 2 },
              { cause: "input-conflict", weight: 3 },
            ],
          },
          {
            id: "works-then-quits",
            label: "Works normally, then cuts out - and comes back after a rest",
            evidence: [
              { cause: "thermal-cutoff", weight: 4 },
              { cause: "pack-sag", weight: 4 },
              { cause: "phase-connector", weight: 2 },
              { cause: "motor-failed", weight: 1 },
            ],
          },
          {
            id: "fighting-me",
            label: "It drags or holds me back, like riding with the brake on, especially with the power off",
            meaning:
              "Something is putting current into the windings when it should not, or a phase is shorted. Stop riding and unplug the battery.",
            evidence: [
              { cause: "controller-failed", weight: 4 },
              { cause: "motor-failed", weight: 3 },
              { cause: "phase-connector", weight: 2 },
              { cause: "thermal-cutoff", weight: -1 },
            ],
            recommendService: true,
          },
          {
            id: "weak-only",
            label: "It assists, but only weakly - level 1 works and level 5 does nothing, or it will not pull at all from a stop",
            evidence: [
              { cause: "pack-sag", weight: 3 },
              { cause: "phase-connector", weight: 2 },
              { cause: "motor-failed", weight: 1 },
            ],
          },
        ],
        branch: {
          "never-engages": ["q-brake-lever-test", "q-throttle-versus-pas"],
          "works-then-quits": ["q-cutout-conditions", "q-push-drag-test"],
          "fighting-me": ["q-push-drag-test"],
          "weak-only": ["q-cutout-conditions", "q-push-drag-test"],
        },
      },
      {
        id: "q-brake-lever-test",
        prompt:
          "Squeeze and release each brake lever while watching the display. Then unplug the brake cut-off connectors and try the motor again.",
        why: "Every road-legal hub system gives the brake input priority over the throttle and pedal assist. So a cut-off switch that is stuck, shifted or shorted tells the controller to produce nothing, all the time, on a healthy bike. It is the most common cause of sudden total loss of assist, and the only one that costs nothing to test. On a reed-switch lever, a small magnet moves with the lever and can rotate, creep or come unglued, so the sensor never sees 'released'. On a caliper switch, a lever that does not return fully keeps the switch closed. The symptom is invisible unless you look for it: no code, no warning.",
        kind: "feel",
        animation: "circuit-flow",
        steps: [
          "Switch on and look for a brake symbol on the display, then squeeze each lever slowly and watch for it appearing and clearing.",
          "Release both levers and check they return fully. A lever held open by a stiff rubber boot, a gummed pivot, an over-tight cable or a pad spring keeps its switch on.",
          "Find the cut-off connectors - usually a small two-pin plug near each lever, or at the caliper on hydraulic brakes - and unplug them one at a time.",
          "Still parked, wheels on the ground: try assist again with each one unplugged. Instant return of assist names the fault without any measurement.",
          "Plug the cut-off back in before the bike moves another meter. A bike that only assists with its brake cut-off disconnected is a bike waiting to crash.",
        ],
        tools: ["Nothing - you are unplugging, not disassembling"],
        safety:
          "A cut-off unplugged is a test, not a repair, and it removes a safety interlock. Do it standing still or in a private space, and only with the mechanical brakes working - the switch only tells the controller you are braking; the pads are what stop the bike. If unplugging one is the only way the motor runs, that is where the test ends: replace the sensor or lever, or book the repair before riding again.",
        answers: [
          {
            id: "unplug-fixed-it",
            label: "Assist came straight back the moment I unplugged a brake cut-off",
            meaning: "Motor, controller and battery are fine. Fix the switch and you are done.",
            evidence: [
              { cause: "brake-cutoff", weight: 5 },
              { cause: "controller-failed", weight: -4 },
              { cause: "motor-failed", weight: -4 },
            ],
          },
          {
            id: "brake-icon-on",
            label: "The display shows a brake symbol, or an error code mentioning the brake, with the levers at rest",
            evidence: [
              { cause: "brake-cutoff", weight: 5 },
              { cause: "input-conflict", weight: -1 },
            ],
          },
          {
            id: "lever-stiff",
            label: "One lever does not come all the way back, or feels sluggish",
            evidence: [
              { cause: "brake-cutoff", weight: 4 },
              { cause: "input-conflict", weight: 1 },
            ],
          },
          {
            id: "no-change",
            label: "Both levers return cleanly, no brake symbol, and unplugging them changed nothing",
            evidence: [
              { cause: "brake-cutoff", weight: -5 },
              { cause: "controller-failed", weight: 2 },
              { cause: "phase-connector", weight: 2 },
            ],
          },
        ],
      },
      {
        id: "q-throttle-versus-pas",
        prompt:
          "Does the throttle work when pedal assist does not - and does assist return when you unplug the throttle?",
        why: "Most hub systems will not produce power if two demand inputs are active at once. A controller must never be caught between a held throttle and a pedal request. So a throttle that does not fully return sits just above idle and silently blocks all assist. That can be a crushed grip, a cracked twist tube, a twisted cable pulling the sleeve round, or a sensor worn off its idle voltage. Unplugging the throttle removes the conflict, so try it before you open anything else. If one input works and the other does not, the power stage is fine and you have a signal problem.",
        kind: "swap",
        animation: "signal-trace",
        steps: [
          "Try throttle alone, then pedal assist alone, and note which one produces anything. Do this with the rear wheel clear of the ground if you can.",
          "Unplug the throttle connector and test pedal assist again. Then, if your bike has a mode or setting that disables the throttle, check that it has not been switched off in the display's advanced menu.",
          "With the key on, measure the throttle signal wire against ground. A hall throttle should sit around 0.8–1.2 V at rest and rise to about 4 V at full twist. Check your maker's figures.",
          "Turn the grip slowly while watching the reading. A dropout or a jump as you turn it is a broken wire inside the boot, not a control fault.",
        ],
        tools: ["Multimeter on DC volts", "Pins or probes that reach the connector without shorting neighbors"],
        safety:
          "Bridge nothing. Probing a 5V signal line next to a battery feed with the same two probes will short them and can kill a controller. Use one probe at a time, and know which pin is which first.",
        answers: [
          {
            id: "unplugged-returned",
            label: "Assist came back as soon as the throttle was unplugged",
            evidence: [
              { cause: "input-conflict", weight: 5 },
              { cause: "controller-failed", weight: -3 },
              { cause: "motor-failed", weight: -3 },
            ],
          },
          {
            id: "no-return",
            label: "The grip stays slightly turned by itself, or does not snap back when I let go",
            evidence: [
              { cause: "input-conflict", weight: 4 },
              { cause: "brake-cutoff", weight: -1 },
            ],
          },
          {
            id: "throttle-only",
            label: "Throttle works but pedaling does nothing, or the reverse",
            meaning:
              "One demand input is dead while the other works. Since the motor spins on one of them, the power stage and the battery are fine. Chase the input that failed.",
            evidence: [
              { cause: "input-conflict", weight: 3 },
              { cause: "brake-cutoff", weight: 1 },
              { cause: "controller-failed", weight: 1 },
              { cause: "motor-failed", weight: -3 },
              { cause: "pack-sag", weight: -2 },
            ],
          },
          {
            id: "code-or-nothing",
            label: "A throttle or pedal-sensor error code appears when I try",
            evidence: [
              { cause: "input-conflict", weight: 3 },
              { cause: "phase-connector", weight: 2 },
              { cause: "controller-failed", weight: 2 },
            ],
          },
          {
            id: "neither",
            label: "Neither input produces anything at all, and unplugging the throttle did not help",
            evidence: [
              { cause: "input-conflict", weight: -4 },
              { cause: "controller-failed", weight: 3 },
              { cause: "phase-connector", weight: 2 },
            ],
          },
        ],
      },
      {
        id: "q-push-drag-test",
        prompt:
          "The push test. Roll the bike with the battery off, then with it on, then with the three phase wires shorted together, and describe the resistance you feel.",
        why: "This is the closest thing to a diagnosis you can get without a second bike. With the phases disconnected, a healthy hub turns with smooth magnetic cogging - the magnets passing the stator teeth - and nothing more. With the controller on but not asked for power, it should still turn freely. A shorted output transistor puts battery voltage straight across a phase pair, and the motor resists in a hard, pulsing pattern you will recognize at once. Shorting all three phases turns the motor into a generator feeding itself: an unbroken winding gives smooth, heavy, even drag, and a broken or shorted one gives notchy, uneven, or almost none. Three conditions, and the motor tells you which part of the chain is broken.",
        kind: "feel",
        animation: "hub-motor",
        steps: [
          "Battery off, on a clear stretch or with the wheel in a stand: push and note the feel - free, coggy, grinding, or notching.",
          "Battery on but hands off the controls: push again and compare. Any new pulsing resistance means the controller is energising a winding when it should not.",
          "With the battery off and the phase connector unplugged, twist the three phase ends together and roll the wheel by hand. Expect smooth, uniform, heavy drag.",
          "Separate them again, then open the phase connector and look at the pins: pushed back, green, blackened, or melted. Feel the cable along its route for a hot or swollen section.",
        ],
        tools: ["Your hands", "Wire strippers or a connector to unplug"],
        safety:
          "Shorting the phases is a safe test with the battery disconnected - you are loading the motor as a generator, not the battery. Do not bridge anything across the battery-side connector, which will deliver a very high current into your tool.",
        answers: [
          {
            id: "free-when-shorted",
            label: "Nearly free when I short the three phases together",
            meaning: "No current can flow, so a winding or a phase wire is broken somewhere. That is a break, not a dead motor.",
            evidence: [
              { cause: "phase-connector", weight: 5 },
              { cause: "motor-failed", weight: 3 },
              { cause: "controller-failed", weight: -2 },
            ],
          },
          {
            id: "notchy-shorted",
            label: "Uneven or notchy drag when shorted - hard spots, or one spot that catches",
            meaning:
              "With the controller unplugged, the drag comes only from the motor and its cable. Notchy or uneven means the fault is inside the hub, not on the board.",
            evidence: [
              { cause: "motor-failed", weight: 4 },
              { cause: "phase-connector", weight: 3 },
              { cause: "controller-failed", weight: -3 },
            ],
          },
          {
            id: "smooth-heavy",
            label: "Smooth, heavy, even drag when shorted, and free cogging when open",
            meaning:
              "The windings and the cable are unbroken. The motor is very likely fine - look at the controller and its inputs.",
            evidence: [
              { cause: "motor-failed", weight: -4 },
              { cause: "phase-connector", weight: -3 },
              { cause: "controller-failed", weight: 3 },
            ],
          },
          {
            id: "pulsing-powered",
            label: "With the battery on and nothing touched, the motor resists in a pulsed, stepping pattern",
            evidence: [
              { cause: "controller-failed", weight: 5 },
              { cause: "motor-failed", weight: 2 },
              { cause: "thermal-cutoff", weight: -2 },
            ],
            recommendService: true,
          },
          {
            id: "melted-pins",
            label: "I found discolored, melted or pushed-back pins in the phase connector",
            evidence: [
              { cause: "phase-connector", weight: 5 },
              { cause: "controller-failed", weight: 2 },
            ],
          },
        ],
      },
      {
        id: "q-cutout-conditions",
        prompt:
          "When it cuts out, what are the conditions - and what is the display doing at the same instant?",
        why: "Heat and low voltage look the same at the wheel but need completely different repairs, and the display tells them apart. A heat trip needs a long rest, gets worse the longer you ride, and is worst on a hot day or a steep climb at full assist: the controller is cutting current to protect its own output stage. A low-voltage trip happens on the first hard pull, is worst when the pack is cold and low, and comes back within seconds as the surface charge recovers - usually with the bars collapsing at the same moment. Bars that drop and recover like that mean a battery that cannot deliver amps, not a motor that will not take them.",
        kind: "spec",
        animation: "voltage-sag",
        steps: [
          "Log three cutouts: assist level, gradient, speed, outside temperature, and minutes into the ride.",
          "Time the recovery. Under two minutes with the bars bouncing back points at voltage. Ten to twenty minutes of cooling points at heat.",
          "Feel the controller case and the hub after a cutout. Warm is normal. Too hot to hold is your answer.",
          "Watch the display at the moment of the cut: bars collapsing, a low-voltage or stall code, or nothing at all. A silent cut with full bars is a controller or input fault.",
          "Check whether it happens cold and not warm, or warm and not cold. Winter-only cutouts are almost always pack sag.",
        ],
        tools: ["A notebook, honestly", "Multimeter across the discharge port if you have one"],
        answers: [
          {
            id: "heat-recovery",
            label: "After a long hard pull, and it needs ten minutes or more of standing before it will help again",
            evidence: [
              { cause: "thermal-cutoff", weight: 5 },
              { cause: "pack-sag", weight: -2 },
            ],
          },
          {
            id: "bars-collapse",
            label: "The bars collapse at the same moment, then most of them come back after a minute of rest",
            meaning:
              "That is voltage sag tripping the controller's undervoltage cut-out. The motor was never the fault.",
            evidence: [
              { cause: "pack-sag", weight: 5 },
              { cause: "thermal-cutoff", weight: -2 },
              { cause: "controller-failed", weight: -1 },
            ],
          },
          {
            id: "cold-only",
            label: "Only in cold weather, or only on the first few minutes of a ride",
            evidence: [
              { cause: "pack-sag", weight: 4 },
              { cause: "thermal-cutoff", weight: -3 },
            ],
          },
          {
            id: "silent-random",
            label: "Total cut with full bars, any time, no pattern, and it returns on its own or after a restart",
            evidence: [
              { cause: "controller-failed", weight: 4 },
              { cause: "phase-connector", weight: 3 },
              { cause: "pack-sag", weight: -2 },
              { cause: "thermal-cutoff", weight: -2 },
            ],
          },
          {
            id: "never-returns",
            label: "It has cut out and not come back at all, and something smells hot or the frame gave a tingling shock",
            stop: true,
            stopMessage:
              "Leave it switched off. A motor or controller that has cut out for good, smells of burnt varnish, is hot enough to hurt your hand, or has made the frame tingle, has lost insulation somewhere. On a 36–52 V system the shock will not kill you, but that is the least of it. The short is now turning your battery into heat inside a frame full of cable ties, plastic guides and, often, a bag. Do not reset it to see if it comes back. Do not charge a pack that has been running hot. Do not ride it home. Get it to a bench where someone can measure insulation resistance between the windings and the shell, and check the controller's output stage. If the pack is warm or swollen, deal with that first - outside, on a non-combustible surface.",
          },
        ],
      },
    ],
    causes: [
      {
        id: "brake-cutoff",
        name: "Brake cut-off switch stuck on right now",
        summary:
          "The controller is being told you are braking, all the time, and it obeys. The motor is fine and this costs nothing to find.",
        prior: 3,
        severity: "minor",
        diyLevel: "zero-tools",
        timeEst: "5–20 min",
        costEstUsd: [0, 35],
        animation: "circuit-flow",
        explanation:
          "The brake input has absolute priority on nearly every hub motor. Pull a lever and the controller stops making torque, whether you asked with the throttle or the pedals. That is a safety feature, and it is also why a shifted magnet, a sticky reed switch, two chafed wires shorting together, or a lever that does not fully return can make a perfect bike feel dead. The two common causes: a small magnet that has rotated or come unglued inside the lever body, so the sensor never sees it move away; and a caliper switch whose plunger is held in by pad wear, a stiff seal, or a lever resting against the grip. There is usually no error code, and the display may not even show a brake symbol if the fault is in the wiring. That is why it gets mistaken for a controller. Unplug the cut-off and the answer arrives in ten seconds.",
        fix: {
          steps: [
            {
              title: "Identify which style you have",
              body: "Look for a two-pin plug running from each brake lever (electronic or reed sensors), or a switch and a magnet at the caliper on hydraulic levers. Trace each to the loom and unplug them one at a time, testing assist after each. If assist returns with one unplugged, you have found the faulty side.",
            },
            {
              title: "Reset the magnet and the gap",
              body: "On a reed-sensor lever, check the magnet is there, faces the right way, and actually moves away from the sensor when the lever is at rest. A gap of about 2 mm with the lever released is typical, but check yours. Refit or re-glue it so it cannot rotate, then check assist comes back with the connector plugged in.",
              caution:
                "Do not flood a lever body with superglue to hold a magnet. It glues the lever's own pivot and ruins the brake. Use a couple of dots of the right adhesive, where it cannot run - or replace the sensor.",
            },
            {
              title: "Make the lever return fully, then fix the wiring",
              body: "Clean and free the lever pivot, ease the cable or check the pad return springs, and make sure the lever sits clear of the grip. If the fault is two chafed cut-off wires shorting together, repair them and re-route. A brake wire worn through to the frame gives the same dead-bike symptom, and leaves you with a brake that grabs.",
              caution:
                "Leave the system with its cut-off connected and working. Permanently defeating it is a safety modification, and it also disables the motor cut that most inspections and warranties expect.",
            },
          ],
          parts: [
            {
              name: "Brake cut-off sensor / reed switch",
              why: "Cheap and quick once you know which side is faulty. The whole repair is usually under a tenner in parts.",
              beforeBuying:
                "Match the lever model and the connector (small two-pin SM and JST-style housings are close enough to force and wreck), and check whether your system uses a magnet in the lever or a wire at the caliper.",
              search: "ebike brake lever cut off sensor reed switch two pin",
              estCostUsd: [5, 25],
            },
            {
              name: "Magnet for the brake sensor",
              why: "Often the only failed part. A loose magnet is the whole fault on a lever that has been dropped.",
              beforeBuying: "Note the size and which way round the old one sat, before you lose it.",
              search: "small neodymium magnet brake sensor reed ebike",
              estCostUsd: [2, 8],
            },
          ],
        },
        relatedSymptoms: ["power-cuts"],
      },
      {
        id: "phase-connector",
        name: "Blown, bent or chafed motor phase wire or connector",
        summary:
          "One of the three thick wires between hub and controller is not making contact, so the controller refuses to fire the phases at all.",
        prior: 3,
        severity: "serious",
        diyLevel: "intermediate",
        timeEst: "30–90 min",
        costEstUsd: [15, 120],
        animation: "circuit-flow",
        explanation:
          "Three fat phase wires carry the full switched current, and they fail at their weakest point - nearly always a connection. A pin inserted slightly crooked sits on insulation instead of copper. It works until the bike heats, flexes and opens. A half-made connector carrying 30 A arcs, and arcing eats the plating and the plastic housing. And where the loom leaves the hub, the strands fatigue at the grommet until one wire goes open. An open phase can do several things, depending on the controller: a hard cogging refusal to start, an error code, total silence with a healthy display, or a motor that drags when powered, because the controller is pushing current into a winding it cannot switch out of. The push test tells a cable break from a dead motor. Short the three phase ends and roll the wheel: smooth, heavy drag means the windings are unbroken, so the break is outside the hub and is a repairable wire.",
        fix: {
          steps: [
            {
              title: "Open and inspect both halves",
              body: "Unplug the phase connector at the controller end and look for discoloration, a pushed-back pin, a spread socket that no longer grips, or soot. Do the same at the hub. Then flex the cable near the hub exit while pulling gently. A break that comes and goes will show as a click, or as a change in how the motor behaves.",
            },
            {
              title: "Measure continuity, all three, under flex",
              body: "With the battery disconnected, set the meter to resistance or continuity. Check each phase end to end at the hub, one at a time, while someone flexes the cable along its route. A good wire reads a fraction of an ohm and stays there. Anything that flickers is breaking and coming back, and that is your fault. Then compare resistance between phase pairs: a big spread means the damage has reached the windings.",
            },
            {
              title: "Re-terminate properly, not provisionally",
              body: "Fit new pins with a real crimp tool sized to the terminal, or solder stranded silicone wire into a connector made for solder. Always use adhesive-lined heat-shrink, starting 30–50 mm back from the joint, so the cable flexes in the wire and not in the crimp. Replace the housing if its plastic is discolored, and route the loom with a service loop so the joint never carries tension.",
              caution:
                "Do not tape a high-current splice and tuck it behind the seat. A 30 A twist joint is a fire and a roadside failure. The correct connector costs a few dollars.",
            },
          ],
          parts: [
            {
              name: "High-current phase connector and pin set",
              why: "A fresh housing and fresh pins is the actual repair, and it removes the doubt about the old one having been overheated.",
              beforeBuying:
                "Match gender, pin size, current rating and the original connector type. Also check the hall connector next to it is the right one - people buy a phase plug and try to fit it to the position sensors.",
              search: "ebike motor phase connector 3 pin high current pins set",
              estCostUsd: [5, 25],
            },
            {
              name: "Silicone-insulated 12 AWG wire",
              why: "Phase runs need to stay flexible at the hub. Stiff PVC cracks at exactly the spot that failed before.",
              beforeBuying: "Match or exceed the original gauge, and buy enough for the whole run rather than a splice in the middle.",
              search: "12 awg silicone wire high current ebike phase lead",
              estCostUsd: [10, 30],
            },
            {
              name: "Crimp tool for the terminal you chose",
              why: "Most repeat failures are a bad crimp. A ratcheting tool sized to the pin is the difference between a repair and a fault.",
              beforeBuying: "Check it matches your terminal series. A general-purpose crimper will not seal a connector pin.",
              search: "ratcheting crimp tool connector pins ebike",
              estCostUsd: [20, 70],
            },
          ],
        },
        escalate:
          "If the resistance between phase pairs is unequal, or a phase reads open right at the hub, the break is inside the motor where the winding tails join the hall board. That means opening the hub, so get a professional quote before you try it.",
        relatedSymptoms: ["hub-noise", "power-cuts"],
      },
      {
        id: "pack-sag",
        name: "Battery voltage collapsing under motor load",
        summary:
          "The pack is not empty - it cannot deliver the amps, so its terminals fall below the controller's cut-off and assist stops.",
        prior: 2,
        severity: "moderate",
        diyLevel: "basic",
        timeEst: "30 min to prove · repair depends on the pack",
        costEstUsd: [120, 600],
        animation: "voltage-sag",
        explanation:
          "The controller protects itself the way the battery does: when the terminals fall below its low-voltage threshold, it stops making torque. That threshold is about voltage, not charge left. Voltage at the terminals is the resting figure minus the pack's internal resistance times the current you ask for. That is why an old pack on a 25-minute climb looks like a dying motor: full bars at rest, assist vanishes on the steep part, the bars collapse, and two minutes later the bike is fine. Three questions pin it down. Does it happen only at full current? Does it recover quickly at rest? Is it worse when the pack is cold or low? A healthy pack should not cut out above its last bar. If it does, the pack has high resistance, one parallel group has dropped out, a connection is adding resistance, or the controller is being asked for more current than the motor will take. That last one is why you should not accept 'the new battery fixed it' until a month has passed.",
        fix: {
          steps: [
            {
              title: "Measure rather than guess",
              body: "Put a meter across the discharge port and watch it while someone loads the motor: rear wheel braced at full assist for ten seconds, or a hill you can repeat. Record the voltage at rest, at the cut, and one minute after. A drop of about 0.25 V or more per series cell that recovers most of the way at rest is internal resistance. That is a pack problem, not a motor problem.",
            },
            {
              title: "Rule out the resistance that is not in the cells",
              body: "A corroded or half-made discharge connector, a bent contact pin, or a worn cradle adds resistance in exactly the place the meter is measuring, and mimics an old pack perfectly. Check and clean those first. They are cheap, and they fail gradually, not suddenly.",
            },
            {
              title: "Reduce the current the bike is asking for",
              body: "Correct the tire pressure and remove brake drag. Use a lower assist level with more pedaling on long climbs, and let the pack warm up before a hard ride in cold weather. Then replace the pack with one whose continuous discharge rating really beats the controller's draw. Packs are not opened and rebuilt - the energy stored inside is too dangerous.",
              caution:
                "Never chase this by fitting a pack with a lower amperage rating, or by defeating the controller's low-voltage cut-off. Both turn a nuisance fault into a damaged or dangerous battery.",
            },
          ],
          parts: [
            {
              name: "Digital multimeter",
              why: "The one tool that settles battery-versus-motor arguments. It pays for itself the first time it stops a wrong purchase.",
              beforeBuying:
                "It must do DC volts reliably and, ideally, current. A meter rated for less than your pack voltage is not a bargain.",
              search: "digital multimeter true rms cat iii",
              estCostUsd: [20, 60],
            },
            {
              name: "Replacement or rebuilt pack",
              why: "If the resistance test is confirmed and the connections are clean, the pack is the fault and no motor work will change that.",
              beforeBuying:
                "Match voltage, the discharge connector, size and mount, and - most importantly - the BMS continuous and peak current ratings against your controller's actual draw. Buy a pack that out-rates the system, not one that merely fits.",
              search: "ebike replacement battery 48V matching discharge connector high current",
              estCostUsd: [150, 600],
            },
          ],
        },
        escalate:
          "A pack driven into repeated deep sag needs replacement, not repair. Opening a lithium pack to find which group has dropped out is dangerous without specialized equipment. A pack that has been deeply discharged also needs a professional eye for swelling or heat damage before anyone charges it again.",
        relatedSymptoms: ["range-collapse", "power-cuts"],
      },
      {
        id: "thermal-cutoff",
        name: "Controller or motor heat cut-out",
        summary:
          "Nothing has failed. The electronics have hit their temperature limit and stopped producing torque to save themselves.",
        prior: 2,
        severity: "minor",
        diyLevel: "zero-tools",
        timeEst: "15–30 min recovery · 30 min to improve the mounting",
        costEstUsd: [0, 80],
        animation: "thermal",
        explanation:
          "A controller's output transistors make heat in proportion to the square of the current, so the difference between cruising and a long climb is huge: double the amps is four times the heat. A thermistor on the heatsink, or a sensor in the motor winding, tells the firmware to cut the current back and then stop output altogether - usually around 90–110 °C at the heatsink. The bike then acts exactly like it has a dead motor for ten minutes, and works perfectly once it has cooled. That is the giveaway. The honest part is that cutting back is a symptom, not a fault. It happens when a hub is working below its efficient speed on a long hill, when a rider uses full assist where a lower level plus gears would do the same job at half the current, when the controller is bolted to plastic instead of the frame, or when a partly shorted phase is making heat with nowhere to go. Find which one, or you will just learn to ride slower.",
        fix: {
          steps: [
            {
              title: "Prove the pattern",
              body: "Log three cutouts: time into the ride, gradient, assist level and recovery time. Heat needs minutes and gets worse as the ride goes on. Voltage sag needs seconds and is worst at the start. If you can, feel the controller case at the moment of the cut with the back of your hand.",
            },
            {
              title: "Give the heat somewhere to go",
              body: "Bolt the controller case directly to the frame, with clean bare metal touching over its whole mounting face. On most units the frame is the heatsink. Take away any cable bundle, bag or sleeve that insulates it, and clear the vent path. Never wrap a controller in foam to stop it rattling.",
              caution:
                "Check the mounting bolts are tight and the case is not already blistered or weeping from a hot internal joint. A controller that has been cooked again and again eventually fails, and it fails shorted.",
            },
            {
              title: "Change how the bike is worked, not how it is wired",
              body: "Use the gears. A lower assist level with a faster pedal stroke in an easier gear draws far fewer amps up the same hill. Short bursts, instead of one long full-power pull, keep the heatsink within its budget. On a bike ridden hard all the time, or on cargo loads, the honest answer is a bigger hub or a mid-drive, not a hacked controller.",
            },
          ],
          parts: [
            {
              name: "Infrared thermometer",
              why: "Turns 'I think it is overheating' into a number, and lets you compare the hub, the controller and the pack on the same climb.",
              beforeBuying: "Get one with a laser sight and a range of at least 150 °C. Body-mode thermometers are useless here.",
              search: "infrared thermometer gun 150C laser bicycle",
              estCostUsd: [15, 45],
            },
            {
              name: "Thermal pad or heatsink compound and mounting hardware",
              why: "Restores the contact between the controller case and the frame that paint, an insulating sleeve or a warped mounting face has stolen.",
              beforeBuying: "Only useful if the case actually clamps to metal. A pad squeezed to nothing does nothing.",
              search: "thermal pad heatsink interface pad high conductivity",
              estCostUsd: [6, 20],
            },
          ],
        },
        relatedSymptoms: ["range-collapse", "hub-noise"],
      },
      {
        id: "input-conflict",
        name: "Throttle and pedal-assist inputs fighting each other",
        summary:
          "Two demand inputs are active at once, so the controller produces neither. Usually a throttle that is not fully releasing.",
        prior: 2,
        severity: "minor",
        diyLevel: "basic",
        timeEst: "15–45 min",
        costEstUsd: [0, 60],
        animation: "signal-trace",
        explanation:
          "A controller has to decide what to do when the throttle and the pedal-assist signal disagree. The safe answer is to output nothing until one input is clearly at rest. On most systems that rule is absolute, so a demand signal that never returns to idle silences the whole bike. And because nothing looks broken, riders blame the motor. The usual causes: a twist grip whose sleeve is squeezed by a tight handlebar-bag clamp or a cable with no slack; a rubber boot that has gone hard and holds the sleeve turned; a cracked throttle tube spinning on the bar; or a hall sensor worn off its zero, sitting a few hundred millivolts above idle. Check the settings too: a throttle switched off in the display's advanced menu, or a walk-assist-only mode, behaves exactly like a fault. The test takes ten seconds - unplug the throttle and see whether the pedals come alive.",
        fix: {
          steps: [
            {
              title: "Separate the inputs",
              body: "Unplug the throttle, then test pedal assist. If assist returns, the throttle is the input in conflict. If it does not, plug the throttle back in, unplug the pedal-assist or torque sensor instead, and repeat. You are looking for the input that, once removed, lets the motor run.",
            },
            {
              title: "Free the grip mechanically before replacing it",
              body: "Slacken or move anything clamped near the grip. Give the cable slack so it pulls the way the grip turns. Check the sleeve snaps back crisply, the tube is not turning on the bar, and the rubber boot has not gone hard and jammed the assembly. Most of these cost nothing but five minutes.",
            },
            {
              title: "Check the electrical idle, then the settings",
              body: "Measure the throttle signal at rest: about 0.8–1.2 V for a 5 V hall unit, rising to about 4 V at full twist. Your maker's figures win. A resting voltage above that window means a worn sensor, and a new throttle. Finally, look in the display's advanced settings for a throttle-enable or walk-assist-only option before you buy anything.",
              caution:
                "Do not bend the throttle body or wedge the lever to force an idle reading. A hall throttle that has drifted is finished and can stick at full output as easily as at none.",
            },
          ],
          parts: [
            {
              name: "Replacement twist or thumb throttle",
              why: "If the idle voltage is out of window or the tube is cracked, no adjustment will hold it for long.",
              beforeBuying:
                "Match hall or potentiometer output, the mount diameter and side, the connector, and whether your display expects the throttle on the left or the right. Some units include the display buttons, which makes the part far more specific than it looks.",
              search: "ebike twist throttle 5V hall connector replacement",
              estCostUsd: [12, 45],
            },
            {
              name: "Throttle disconnect / inline connector",
              why: "A cheap inline plug where the throttle meets the loom makes this fault diagnosable at the roadside for the rest of the bike's life.",
              beforeBuying: "Match the pin count and housing of your existing throttle plug, or you will be cutting a good wire to fit it.",
              search: "ebike throttle inline connector extension two pin",
              estCostUsd: [5, 15],
            },
          ],
        },
        relatedSymptoms: ["power-cuts", "hub-noise"],
      },
      {
        id: "controller-failed",
        name: "Failed controller",
        summary:
          "The board that switches battery current into the phases. Ageing capacitors, a shorted output transistor, or firmware that has locked up.",
        prior: 2,
        severity: "serious",
        diyLevel: "intermediate",
        timeEst: "1–2 hr to prove and swap",
        costEstUsd: [70, 260],
        animation: "circuit-flow",
        premium: true,
        explanation:
          "A controller fails in a short list of ways, and each has a signature. The big capacitors on the DC bus dry out after years of heat, so the board can no longer supply sudden bursts of current - that shows as cut-outs under hard acceleration with a healthy pack. A gate driver or output transistor shorts, and battery voltage lands permanently across one phase pair, so the motor resists you in a pulsed pattern when you coast. That one is dangerous: an uncontrolled brake and a heat source. A loose or corroded sense connection can make the firmware think the motor has stalled, and it shuts down for good. And many units are potted solid in epoxy, so part-level repair is out of reach however good your soldering is. Before you buy, prove the board is the problem. Check the inputs, confirm the pack under load, show the phases and windings are unbroken with the shorted-phase push test, and swap against a known-good controller of the same protocol. Also check the boring answers first: a fuse in-line or inside the case, and a 5V rail that has collapsed and taken every sensor signal with it.",
        fix: {
          steps: [
            {
              title: "Check the unglamorous things",
              body: "Look for an in-line fuse on the battery lead, and a fuse inside the controller case if it has one. Then check the board's 5V sensor rail is there with the key on. A collapsed 5V rail kills the throttle, the pedal sensor and the torque input at once, and looks exactly like a dead controller.",
            },
            {
              title: "Prove the output stage",
              body: "With the battery off, measure resistance across the three phase terminals in pairs. A healthy board reads close to the motor's own winding resistance on all three. A dead short on one pair points at a failed transistor or a shorted half-bridge. Then do the powered push test: pulsing resistance with nothing asked for confirms the same fault.",
              caution:
                "A shorted output transistor will usually have taken the motor's insulation or the phase connector with it. Test both before you install a replacement board, or the new one dies on the first ride.",
            },
            {
              title: "Swap to a matching unit",
              body: "Match system voltage, continuous and peak current rating, display and communication protocol, assist-sensor type, and the connector set. On branded systems the display and controller speak their own language, so a cheap universal unit may run the motor while leaving the original display dead. Either keep the display and use the maker's controller, or plan to replace both.",
            },
            {
              title: "Dry-fit the new board before you bolt it in",
              body: "Put the old and new units side by side and compare labels, connectors and mounting points before unplugging anything. Photograph the phase and hall plugs in place: the order is the one thing a photo protects and a memory does not. Check that the new case fits with the connectors seated and that nothing has to be bent to close it.",
            },
            {
              title: "Power up in the right order",
              body: "Connect halls, phase leads and display first; connect the battery last. With the wheel off the ground, switch on and read the display before touching the throttle - an error on the screen is a wiring problem to fix now, not a ride to attempt. A wheel that turns backward wants two phase leads swapped, or the controller's own learn procedure if it has one. Stop if anything gets warm with the bike switched off.",
              caution: "If the new board shows no display at all, do not keep powering it up to see whether it wakes. Recheck the supply and the plug order first.",
            },
          ],
          parts: [
            {
              name: "Replacement controller",
              why: "For when a failed output stage or the potting makes part-level repair impossible, which is most of the time.",
              beforeBuying:
                "Confirm voltage, amp rating, protocol, sensor types, and every connector and mounting dimension against the old unit. Photograph the labels and both sides of the plug set before ordering - returns on these are slow and expensive.",
              search: "ebike controller replacement matching voltage protocol connector",
              estCostUsd: [45, 200],
            },
            {
              name: "DC clamp meter",
              why: "Lets you confirm the new board's draw, and see a sagging pack for what it is, without cutting anything.",
              beforeBuying: "It must be a DC or true-responding clamp. An AC-only automotive clamp reads nothing useful on a DC e-bike rail.",
              search: "DC clamp meter amperage ebike controller current",
              estCostUsd: [45, 130],
            },
          ],
        },
        escalate:
          "Repairing a controller at part level is a specialist trade, and a potted unit cannot be repaired at all. If the bike is under warranty, an opened or modified controller usually voids it, so prove the fault before you break the seal.",
        relatedSymptoms: ["power-cuts", "hub-noise"],
      },
      {
        id: "motor-failed",
        name: "The hub motor itself has failed",
        summary:
          "Winding insulation broken down, a magnet released, or a winding tail cracked at its joint. The last item on the list, and the expensive one.",
        prior: 1,
        severity: "serious",
        diyLevel: "pro-only",
        timeEst: "Assessment 1–2 hr · repair or replacement days to weeks",
        costEstUsd: [180, 650],
        animation: "thermal",
        explanation:
          "Hub motors are simple and reliable, and the few ways they fail all trace back to heat or shock. Insulation breaks down when a hub is overloaded again and again on long climbs. The enamel on the winding wire softens, then bridges to the steel core or to the next turn, and the motor heats faster with each ride until it stops. A magnet glued with heat-sensitive adhesive, then cooked, lets go and drags - a loud scrape that ruins the stator surface within a few turns. A winding tail soldered to the hall board can also crack where it flexes. From outside that reads as an open phase, and gets mistaken for a cable fault. Watch for the signs that point at the motor, not the wiring: phase-pair resistance that does not match, continuity from any phase to the hub shell, a frame that gives a tingle, and - the decisive one - a hub that still drags unevenly and notchily when you short the phases and turn it by hand with the controller unplugged. Everything before that test has been the cable, the battery or the inputs.",
        fix: {
          steps: [
            {
              title: "Test the windings, and the windings alone",
              body: "Disconnect the motor completely from the controller. Measure resistance between each phase pair, with the shorted-phase push test as a cross-check. Then measure each phase to a bare metal point on the hub shell. Continuity to the shell at a few ohms or less means the insulation has failed, and no outside repair will change that.",
              caution:
                "Do not use a mains-voltage insulation tester on an e-bike motor, and never test with the controller connected - the hall boards and any other electronics go first. A battery-powered meter on its highest resistance range is the right tool here.",
            },
            {
              title: "Listen for a released magnet",
              body: "With the wheel free, spin it and listen for a rhythmic scrape. Feel for the drag of a rotor rubbing a stator. If you find it, stop riding at once. Every turn grinds magnet material and coats the air gap with it, which turns a possible rewind into scrap.",
            },
            {
              title: "Decide between rewind, replacement and salvage",
              body: "A good rewinding shop can rebuild a stator for less than a new hub when the shell and bearings are sound. But it must match the original turns and wire gauge, or the motor's Kv and heat behavior change. Where the hub is proprietary or the shell is damaged, replacement is the honest answer - and the phase cable, hall connector and freewheel can be saved and moved across.",
            },
          ],
          parts: [
            {
              name: "Replacement hub motor",
              why: "Where the stator is cooked or the shell is damaged, the whole wheel is the part.",
              beforeBuying:
                "Match shell width and overall diameter, axle type and length, dropout spacing, rotor and sprocket mounts, power rating, and whether your controller can sensibly drive it. A hub rated 500 W still cannot give 500 W from a pack with a marginal continuous discharge, so check the battery in the same breath.",
              search: "replacement geared hub motor ebike specs axle voltage",
              estCostUsd: [150, 500],
            },
            {
              name: "Multimeter with a high resistance range",
              why: "The insulation test is the whole diagnosis, and a meter that will not read megohms cannot do it.",
              beforeBuying: "Check the top resistance range and the test voltage there. Many budget meters wander badly above 20 MΩ.",
              search: "digital multimeter high resistance insulation test",
              estCostUsd: [25, 90],
            },
          ],
        },
        escalate:
          "This is a pro job, not because the wheel is hard to change but because the decision needs equipment: an insulation measurement, a rewind quote, and a judgement on whether the frame's dropouts were damaged by a hub running hot. If the bike is under warranty, a cooked winding is usually covered where a chafed cable is not. Get the measurement before anyone opens it.",
        relatedSymptoms: ["hub-noise", "range-collapse"],
      },
    ],
  },
];
