import type { AnimationKey, PartRef, Severity } from "./types";

/**
 * The fault-code reference behind `/codes`.
 *
 * Two halves, deliberately kept apart:
 *
 * - **Fault classes** are what a controller is actually protecting itself from.
 *   Those mechanisms are common to brushless e-bike drives, so the page can explain
 *   them properly and point at a test to run.
 * - **Brand codes** are a naming scheme. The number a screen prints is vendor
 *   firmware, and the tables that circulate online are copies of copies. Only a
 *   code with a real source is stated as fact. Everything else is marked
 *   `needs-check` and carries an explicitly-labelled inference in `likely`, plus
 *   the mechanism to test.
 *
 * That split is the whole reason this page is publishable. A repair site that
 * guesses at a code teaches the rider to trust a guess - so a guess here says it
 * is one, in the same sentence, and never borrows the sourced styling.
 */

export type CodeVerify = "confirmed" | "needs-check";

export interface ErrorCode {
  /** What the reader sees, verbatim: "E18", "ErL0", "3 red blinks". */
  code: string;
  /** Empty until someone with a vendor document or a bench fill confirms it. */
  meaning: string;
  verify: CodeVerify;
  /** Required when `verify` is "confirmed": the document, app or bench test. */
  source?: string;
  /**
   * An inference about the mechanism, not a fact about the code.
   *
   * Kept in its own field so it can never be rendered through the "sourced:" line -
   * a guess wearing a source citation is exactly the thing the rest of this page
   * warns the reader about. Shown only while `meaning` is empty; when a vendor table
   * or a bench result confirms the code, delete this rather than leave the two arguing.
   */
  likely?: string;
  /** A fault class id to test while the code itself says nothing confirmed. */
  test?: string;
}

export interface CodeGroup {
  id: string;
  /** Heading on the page. */
  brand: string;
  /** `site.brands` ids this table covers, so the two lists can't drift. */
  brands: string[];
  /** The shape of what appears: "two digits after E", "LED blink count". */
  format: string;
  /** Where the authoritative list lives for this hardware. */
  where: string;
  note: string;
  /** Physical checks that need no code table at all. */
  quickRead: string[];
  codes: ErrorCode[];
}

export interface FaultClass {
  id: string;
  name: string;
  /** The words riders actually type or see, including other brands' spellings. */
  aka: string[];
  tone: string;
  animation: AnimationKey;
  /** Which framing the scene opens with. */
  fault?: string;
  /** What the controller is doing, in one sentence. */
  what: string;
  /** The mechanism - why it happens rather than that it happens. */
  why: string;
  /** Ordered checks, written for a driveway with no lift. */
  checks: string[];
  fix: string;
  /** Where this stops being a weekend job. */
  escalate: string;
  /**
   * What a driveway fix usually consumes. Absent on the classes that are adjustments
   * or diagnosis-only, because a parts row that sells nothing is the honest row.
   */
  parts?: PartRef[];
  severity: Severity;
  costEstUsd: [number, number];
  /** Symptom ids whose wizard covers this. */
  relatedSymptoms: string[];
}

/**
 * The mechanisms. Nothing here is brand-specific: it is what a brushless
 * controller can decide to stop doing, and why.
 */
export const faultClasses: FaultClass[] = [
  {
    id: "undervoltage",
    name: "Low-voltage cutoff",
    aka: ["under-voltage", "UVLO", "battery empty at half charge", "dies on hills"],
    tone: "var(--warn)",
    animation: "voltage-sag",
    fault: "cutoff-high",
    severity: "moderate",
    costEstUsd: [0, 260],
    what: "The controller sees pack voltage dip below its cutoff threshold and stops driving the motor, even though the charge gauge says there is plenty left.",
    why: "Under load the controller measures the *loaded* voltage: the pack's open-circuit volts minus the drop across every ohm in the path - cells, BMS, leads, connector, switch. A healthy 13S pack at 60% holds above 44V at 20A. If it falls to 39V, the extra few volts are resistance or a weak group, not emptiness. The gauge is still showing the resting voltage, so the bike dies while it reads 60%.",
    checks: [
      "Charge to full, then read pack voltage at rest with the charger off. A 13S pack is 54.6V full and about 48V at half.",
      "Read it again while holding a climb or a hard throttle. Note the lowest number you see before it cuts.",
      "Compare the two. More than about 3V of extra sag at 20A means resistance in the discharge path, not a flat pack.",
      "Measure each cell group if you have a meter and the pack opens without force. One group 0.3V below the others is the answer, and it will only get worse.",
      "Check the cutoff threshold in the tuning app if the controller has one - a number above about 41.5V on 13S makes the bike quit early and steals real range.",
    ],
    fix: "Tighten and clean the discharge path first: the connector, the BMS board leads, any inline switch or fuse holder. That is free and it is the most common cause on a bike that has been rained on. Then either raise the pack's health (a balanced charge cycle, or a rebuild if one group is down) or set the cutoff back to a sane floor. 13S should not cut above 41.5V.",
    parts: [
      {
        name: "A multimeter that reads DC volts",
        why: "Every check on this page is a voltage comparison, and the meter is the entire toolkit. A backlight is worth having for checking under a deck.",
        beforeBuying:
          "Auto-ranging with a DC voltage range past 100V covers any e-bike pack. A ten-dollar meter with the same spec is the same tool with shorter leads.",
        search: "digital multimeter auto ranging DC voltage backlight",
        estCostUsd: [12, 45],
      },
    ],
    escalate: "A pack with one group sagging 0.5V or more under load is finished. Charging it repeatedly is a fire risk, not a repair - stop and get it opened by someone who does this for a living.",
    relatedSymptoms: ["range-collapse", "power-cuts", "wont-charge"],
  },
  {
    id: "overcurrent",
    name: "Over-current protection",
    aka: ["OC", "cuts out when I go hard", "shuts off from a stop", "derating"],
    tone: "var(--danger)",
    animation: "current-limits",
    fault: "battery-capped",
    severity: "moderate",
    costEstUsd: [0, 180],
    what: "Current through the controller exceeded a programmed ceiling, so it opened the output. Some firmware cuts for a few seconds, some derates to a trickle until the board cools.",
    why: "There are two separate ceilings and riders confuse them constantly. The battery-current limit protects the pack and its wiring; the phase-current limit protects the motor windings and the MOSFETs. Phase current can be several times battery current at low speed, which is why a bike can trip a phase limit while the pack is barely working. Heat raises both effective limits' trip rate because the sense resistor and the switches drift with temperature.",
    checks: [
      "Time the cut-out. From a stop on a steep hill, or a wheelie, phase current legitimately hits the limit - that is the protection doing its job.",
      "Flat road at speed with the same cut-out means the setting is below what the ride demands, or something is drawing more current than it should.",
      "Does it recover in seconds, or only after the board cools? Fast recovery is an electrical trip; slow recovery is thermal.",
      "Feel the controller after a ride. Too hot to hold a palm on it is the fault, not the code.",
      "If the bike is tunable, read both limits and compare them to what the pack's discharge rating and the motor's rating actually are.",
    ],
    fix: "Set the battery limit at or below the pack's rated continuous discharge, and the phase limit at or below what the motor is built to take. Add airflow or a heatsink path if the board is cooking. A raised limit is never a fix for a cut-out - it is a way to move the failure into the pack or the windings.",
    escalate: "If current is genuinely excessive at normal throttle - the bike pulls far more amps than the settings allow - that is a shorted winding or a failing controller, and needs a meter on the phase leads rather than a firmware change.",
    relatedSymptoms: ["range-collapse", "motor-dead", "controller-config"],
  },
  {
    id: "mosfet",
    name: "Controller MOSFET failure",
    aka: ["motor drags when off", "burnt smell", "Err 30", "wheel hard to spin"],
    tone: "var(--danger)",
    animation: "controller-board",
    fault: "mosfet",
    severity: "dangerous",
    costEstUsd: [90, 400],
    what: "The switches that chop battery current into three-phase AC have failed shorted. A shorted low-side switch connects one winding straight to the negative rail, so the motor becomes a generator loading itself against its own magnets.",
    why: "Fets fail from heat, from current beyond their rating, from a gate drive that only partly turns them on (they sit in their linear region and burn), or from a voltage spike with nowhere to go. Once one is shorted, the damage is self-feeding: the shorted leg carries continuous current, heats the board, and takes neighbours with it. The classic sign is a hub that was free-spinning last week and now pulls in distinct steps when you turn it by hand with everything unplugged.",
    checks: [
      "Power off, unplug the three phase leads, spin the wheel by hand. Free and smooth is good. Notchy, in a regular number of steps per revolution, is a shorted leg.",
      "With the leads still unplugged, measure AC voltage between phase pairs while spinning the wheel at walking speed. A shorted winding reads near zero while the others read a few volts.",
      "Look and smell at the board if it opens with screws. Brown discoloration, a blown gate resistor, or a bulged solder joint is the failure visible.",
      "Check what killed it before replacing it: pinch in the phase cable, a corroded connector arcing, or settings above what the motor takes.",
    ],
    fix: "Replace the controller, or have the board repaired by someone who has the right fets and a hot-air station. Filing the code away and re-setting the limits will not work - a shorted switch is a shorted switch.",
    parts: [
      {
        name: "Replacement controller, matched to the bike",
        why: "A shorted switch cannot be reset away; the board is the part. Matched honestly, it is also the cheaper half of a motor-and-controller pair.",
        beforeBuying:
          "Voltage (36/48/60/72V), rated current, and the connector family - phase, hall, display - all have to match the harness. A controller that pairs to its own display strand is the wrong part for a bike you want to keep.",
        search: "ebike brushless motor controller 48V replacement waterproof",
        estCostUsd: [35, 160],
      },
    ],
    escalate: "Stop riding a bike that drags. A shorted phase leg pulls uncontrolled current from a pack with no BMS reason to cut it off. That is how a battery pack in a garage gets hot enough to vent.",
    relatedSymptoms: ["motor-dead", "hub-noise"],
  },
  {
    id: "hall",
    name: "Hall sensor fault",
    aka: ["motor hums but nothing turns", "jerks on takeoff", "Err 01", "Err 64"],
    tone: "var(--info)",
    animation: "sensor-ring",
    severity: "moderate",
    costEstUsd: [15, 220],
    what: "The controller cannot tell where the rotors are, so it either refuses to commutate at all - a hum and no torque - or guesses and lurches until it gives up.",
    why: "Three hall elements in the hub give three square waves that identify six rotor positions per pole pair. The connector carries five wires: 5V, ground, and the three signals. One dead signal and the pattern is impossible to complete. It fails most often at the plug and at the point where the cable leaves the hub, because both see flex and water. A mis-plug does it too: the phase and hall connectors are nearly the same size and only keyed differently.",
    checks: [
      "Unplug and re-seat both hub connectors, then check the phase pairs are in the right sockets. This fixes a surprising number of these.",
      "With power on, measure 5V between the hall plug's red and black wires. No 5V means an open wire or a controller not regulating, not a dead hall.",
      "Watch each signal wire while turning the wheel slowly. Each one should swing between near 0V and near 5V, several times per revolution. One that sits still is the faulty element or its wire.",
      "Note where in the rotation it fails. A dead spot at exactly one position per rev is a hall element; random is a connector.",
    ],
    fix: "Repair the wire at the strain point rather than splicing mid-run, and replace the hall board if a signal is genuinely dead. Some controllers have a sensorless mode that runs without halls; it is a way to get home, not a repair, and it is rough at low speed.",
    parts: [
      {
        name: "Hall sensor board for the hub",
        why: "One dead element kills the whole pattern, and the board is a cheap part inside an expensive hub.",
        beforeBuying:
          "Boards are sold by degree spacing - 60 or 120 - and by magnet pitch. Read the old board's markings or the motor's spec before ordering; a board with the right plug but the wrong spacing runs worse than the dead one.",
        search: "hub motor hall sensor board 120 degree replacement",
        estCostUsd: [8, 30],
      },
      {
        name: "Waterproof 5-pin hall connector set",
        why: "More of these faults are the plug than the element, and a fresh sealed connector at the strain point outlives a splice.",
        beforeBuying: "Count the pins and match the keying - phase and hall plugs are near-twins and only the key differs.",
        search: "ebike hall connector 5 pin waterproof set",
        estCostUsd: [5, 20],
      },
    ],
    escalate: "The hall board lives inside the hub under the stator. Opening a hub needs the right puller and a careful hand with the magnets, and a dropped rotor is a new bill. This is the check that is worth paying for.",
    relatedSymptoms: ["motor-dead", "hub-noise", "assist-lag"],
  },
  {
    id: "stall",
    name: "Stall / locked rotor",
    aka: ["clicks then nothing", "no torque from a stop", "Err 02", "assist cuts at low speed"],
    tone: "var(--cyan)",
    animation: "hub-motor",
    severity: "moderate",
    costEstUsd: [0, 90],
    what: "Current is going in and the rotor is not turning, so the controller opens the output after a timeout to keep the windings from cooking.",
    why: "Usually the wheel genuinely cannot turn: a brake pad dragging or jammed, a seized bearing, a chain wound too tight, a freewheel that has stopped ratcheting. Sometimes the wheel turns but the controller cannot produce a rotating field - one phase lead broken or one connector pin pushed out - and it reads that as a stall. Rare and worse: the motor's internal clutch in a geared hub has shed teeth, so the wheel spins while the rotor does not.",
    checks: [
      "Lift the wheel and spin it. Feel for drag, grind, or a place where it stops hard.",
      "Loosen or unclip the brake and spin again. If drag vanishes, this is a brake job and the code was a symptom.",
      "Rock the crank arm or the chain while in gear. A tight spot once per revolution is a stiff link or a chain too short.",
      " Wiggle the phase connector while holding throttle from a stop. Intermittent recovery points at the plug rather than the motor.",
      "Listen for a rattle from a geared hub while spinning backwards. Shed planetary teeth feel like a hard stop in one direction only.",
    ],
    fix: "Clear the mechanical bind, then clear the code. A stall that keeps coming back shortens motor life even when the protection saves it, so treat a repeat as a real fault rather than a nuisance.",
    escalate: "A geared hub with broken planets, or a hub bearing that has play, is a wheel-off job. The planetary set is a cheap part; the labour and the wrong-parts risk are not.",
    relatedSymptoms: ["hub-noise", "motor-dead", "chain-skip", "brake-feel"],
  },
  {
    id: "brake-cut",
    name: "Brake-cutter signal",
    aka: ["no assist at all", "dies when I touch the brake", "assist stops at speed", "looks dead, isn't"],
    tone: "var(--green)",
    animation: "brake-hydraulic",
    severity: "minor",
    costEstUsd: [0, 45],
    what: "The controller is being told to zero assist because a brake switch says a lever is pulled. No fault, no code, and often no error on the display - the bike simply refuses to help.",
    why: "Every lever has either a mechanical switch or a magnet-and-sensor pair, and the controller cuts assist when it sees ground (or loses it, depending on wiring). It reads as a dead bike when a lever stays a fraction forward: a hydraulic lever that has been bled with the piston not fully retracted, a mechanical lever with the rubber boot swollen from brake fluid, or a clamp that slipped around the bar after a tip-over. Fluid soaking a magnetic sensor also holds it in the cut state.",
    checks: [
      "Unplug the brake-sensor connector and ride briefly in a safe place. Assist returns means the fault is a lever or a switch, not a controller.",
      "Look down the lever: is the pad touching the rotor with the lever at rest? Spin the wheel and listen for the rub.",
      "Push each lever forward with a thumb and feel whether it springs all the way back on its own.",
      "Check the switch type. A mechanical switch mounted at the lever boss corrodes; a magnetic one has a gap that changes when the lever or the clamp moves.",
      "If the bike has a twist throttle with a cutoff in the grip, roll it with the connector unplugged to separate the two circuits.",
    ],
    fix: "Adjust the lever so the pad clears the rotor, replace the switch, or clean and dry the connector. On a bike where the rider wants assist to survive a light brake touch - a dirt bike with a rear cutoff, say - the behavior is a firmware setting rather than a fault.",
    parts: [
      {
        name: "Brake cutoff sensor pair",
        why: "A switch that stays wet or swollen holds the bike in cut state forever; the sensor is a ten-minute swap at the lever.",
        beforeBuying:
          "Match the type: mechanical switch at the lever boss, or magnetic sensor with its magnet. Hydraulic levers almost always take the magnetic kind, and the magnet gap matters.",
        search: "ebike brake cutoff sensor magnetic hydraulic lever",
        estCostUsd: [7, 25],
      },
    ],
    escalate: "If assist stays dead with both brake connectors unplugged, the signal is coming from somewhere else - a throttle circuit or the controller's own input - and that belongs to the electrical wizard rather than this page.",
    relatedSymptoms: ["motor-dead", "brake-feel", "power-cuts"],
  },
  {
    id: "overspeed",
    name: "Overspeed limit",
    aka: ["cuts out above 25 km/h", "power drops at top speed", "Err 61", "speed reads wildly wrong"],
    tone: "var(--violet)",
    animation: "display-mock",
    severity: "minor",
    costEstUsd: [0, 260],
    what: "Wheel speed crossed a programmed ceiling and the controller stopped driving. It reads as a hard wall rather than a fade.",
    why: "Most often the ceiling is a legal limit written into regional firmware - 25 km/h on European-market machines, and the bike behaves normally below it. When the wheel is over-spinning relative to what the drivetrain is doing, the cause is a geared hub whose internal clutch has failed: the outer shell races ahead, the measured speed jumps, and the controller does exactly what it should. Wrong wheel-size or pole-pair settings produce a limit that arrives early and a speedo that lies by the same ratio.",
    checks: [
      "Write down the speed where it cuts. A round 25 or 20 km/h, every single time, is firmware.",
      "Does it cut while coasting downhill, with no throttle input? That is a measured-speed problem, not a demand problem.",
      "Spin the wheel by hand and watch the display. Erratic jumps, or a reading when nothing is being asked, points at a hub or sensor fault.",
      "Check the wheel-size and pole-pair settings against the motor's actual numbers. A 20-inch setting on a 26-inch wheel puts every limit in the wrong place.",
    ],
    fix: "For a legal ceiling, the change is a firmware setting and it is your call to make - know what your road and path rules allow, because derestricting a bike makes it a different vehicle in most places. For a hub that over-spins, the fix is the internal clutch or planetary set, and the code will keep returning until it is replaced.",
    escalate: "A geared hub is opened with special tools and a press. If the planets are stripped, a replacement hub is usually cheaper and faster than rebuilding one.",
    relatedSymptoms: ["motor-dead", "assist-lag", "display-errors"],
  },
  {
    id: "comms",
    name: "Display/controller comms loss",
    aka: ["ErLo", "Error LO", "screen flashes then blanks", "assist drops with the display", "comm error"],
    tone: "var(--rose)",
    animation: "signal-trace",
    severity: "minor",
    costEstUsd: [0, 70],
    what: "The display and the controller talk over a single-wire serial bus. When the line drops, the screen shows a comms or low-voltage code, then goes dark - and assist follows the display down on the systems that gate on it.",
    why: "One data wire, 5V and ground, run through a coil cable from the bars down the frame and into a small modular plug. Three things break it: the pin sleeves back out of the plug housing when someone unplugs it by the cable, the cord gets pinched where it passes under a deck or through a handlebar clamp, and water gets into the plug and corrodes the contacts. After a wash or a rain ride is the tell.",
    checks: [
      "Wiggle the display plug with the bike on. A flicker you can trigger by hand is the fault, and you are done guessing.",
      "Look into the connector. Green or white powder on the pins, or a pin sitting further out of its housing than its neighbours.",
      "Measure 5V between the plug's supply pins. Present and steady means the problem is the data line, not power.",
      "Check the cable's whole route for a pinch point: under a clamp, inside a stem, behind a deck plate. Pull the cable free and re-test.",
      "Unplug and re-seat every display and controller connector once with the power off. Corroded pins that were re-seated in the past can look fine and still be intermittent.",
    ],
    fix: "Re-seat or re-crimp the pin, replace the coil cable, dry the connector and put a film of dielectric grease in it. A damaged data wire is usually repaired at the plug end rather than mid-cable, because mid-cable splices in a flexing harness come back.",
    parts: [
      {
        name: "Contact cleaner and dielectric grease",
        why: "Half of comms faults are a wet plug; cleaning and sealing one is the repair, not the preamble.",
        beforeBuying: "Any electronics-grade contact cleaner works. The grease is dielectric - it seals without conducting, so a normal conductive grease is the wrong tube.",
        search: "electrical contact cleaner dielectric grease connector",
        estCostUsd: [8, 18],
      },
      {
        name: "Display extension or coil cable",
        why: "A pinched data line comes back every ride until the cable is replaced, and the run is the cheap part.",
        beforeBuying: "Match the connector at both ends and the pin count - displays are not interchangeable across brands even when the plug looks the same.",
        search: "ebike display extension cable connector repair",
        estCostUsd: [8, 30],
      },
    ],
    escalate: "If the 5V supply is missing, the short may be inside the controller's regulator rather than in the cable. That is a board-level question, and the cheapest test is a known-good display on the same plug.",
    relatedSymptoms: ["display-errors", "power-cuts", "vooc-no-connect"],
  },
];

/**
 * Brand code formats, and what can honestly be said about each.
 *
 * `meaning` stays empty for anything without a source; those rows render their
 * `likely` inference instead, visibly hedged, and still hand the reader the
 * mechanism to test - which is the useful half of the answer anyway. Filling a
 * meaning in is the owner's job, from the `/dev` panel or straight in this file,
 * once there is a vendor table or a bench result behind it. Delete the `likely`
 * text at the same moment, or the row will state a fact and hedge it in one breath.
 */
export const codeGroups: CodeGroup[] = [
  {
    id: "surron-talaria",
    brand: "Sur-Ron / Talaria",
    brands: ["surron", "talaria"],
    format: "A status LED on the controller box blinks a count, and the dash mirrors it on bikes fitted with one.",
    where: "The blink counts live in the controller's own manual, and the two brands share controller families, so a table for one often covers the other.",
    note: "These machines have less screen and more light: the fastest read is the LED's rhythm at the controller, not a number on a display. Treat the blink count as a pointer to a mechanism, and test the mechanism.",
    quickRead: [
      "Note whether the LED is steady, slowly blinking, or rapidly blinking - those are different families of problem before you count anything.",
      "Count blinks with the key on and the fault present. Many only latch a code after the fault actually occurs, not on a cold boot.",
      "Re-seat the phase and hall plugs at the controller before believing any code, because a loose hub connector reproduces several of them.",
    ],
    codes: [
      { code: "Steady green", meaning: "No fault latched.", verify: "confirmed", source: "Bench observation: the LED holds steady green with the system healthy and no code stored." },
      {
        code: "Fast red blink",
        meaning: "",
        verify: "needs-check",
        likely:
          "A fast pattern is an immediate trip rather than a thermal one - over-current, or a shorted phase leg. The rhythm carries the information here: fast means it happened the moment you asked for power.",
        test: "overcurrent",
      },
      {
        code: "Slow red blink",
        meaning: "",
        verify: "needs-check",
        likely:
          "A slow repeating pattern reads as a fault the controller can live with but cannot resolve - most often a position signal it cannot trust, so it is refusing to commutate rather than protecting anything.",
        test: "hall",
      },
      {
        code: "Red, 6 blinks",
        meaning: "",
        verify: "needs-check",
        likely:
          "A counted pattern is a stored code, not a live trip. In this family a count in the middle of the range is most often reported as pack voltage falling below the cutoff under load.",
        test: "undervoltage",
      },
    ],
  },
  {
    id: "ninebot-es",
    brand: "Ninebot ES / Eride Pro family",
    brands: ["eride-pro"],
    format: "A number after an E on the screen - E06, E18, E22, E24 - or a short letter string such as ErL0.",
    where: "The scooter's own app and the vendor manual are the only tables worth trusting; firmware revisions changed some meanings.",
    note: "This family's screens show a code for a state as often as for a fault, so the first question is whether the number arrived with something happening or was already there. The letters matter too: **ErL0**-style strings are a different family from the plain E-numbers, and mixing the two up sends you down the wrong path.",
    quickRead: [
      "Charge fully and restart before chasing a code that appeared on a low battery - the low-voltage protection on these trips early and prints something that reads like a fault.",
      "Check the display cable at the stem first. These route the harness through a hinge, and that is where it chafes.",
      "Note whether the code clears when the motor is warm or only when cold, which separates a thermal limit from an electrical one.",
    ],
    codes: [
      {
        code: "E04",
        meaning: "",
        verify: "needs-check",
        likely:
          "Most often reported here as a throttle or accelerator-signal fault: the hall throttle not returning to its rest voltage, or its 5V feed missing. Some firmware revisions use the same number for a motor-hall fault, which is why the number alone is not enough.",
      },
      {
        code: "E06",
        meaning: "",
        verify: "needs-check",
        likely:
          "A current-limit trip: the controller cut output because battery or phase current crossed its ceiling. On these machines it also shows up legitimately when you ask hard from a standstill on a slope.",
        test: "overcurrent",
      },
      {
        code: "E18",
        meaning: "",
        verify: "needs-check",
        likely:
          "The reading that turns up most for E18 in this family is a motor or hall fault; a minority of firmware revisions use it for the display-to-controller serial line. Both are connector and harness problems at heart, and the same two checks separate them.",
        test: "hall",
      },
      {
        code: "E22",
        meaning: "",
        verify: "needs-check",
        likely:
          "Reported consistently across this family as a motor hall-sensor or phase fault: the controller cannot resolve rotor position, so the wheel hums, lurches, or refuses to drive at all.",
        test: "hall",
      },
      {
        code: "E24",
        meaning: "",
        verify: "needs-check",
        likely:
          "Reported as a communication fault on most revisions and as a battery-management message on others. A screen that flashes or blanks alongside it points at the harness where it passes through the stem hinge.",
        test: "comms",
      },
      {
        code: "ErL0",
        meaning: "",
        verify: "needs-check",
        likely:
          "The **ErL** prefix belongs to a different family from the plain E-numbers, and reads as a state rather than a failure: the pack at or under its cutoff, or the display losing the controller on the single-wire bus. Charge it fully and see whether the code is still there.",
        test: "comms",
      },
    ],
  },
  {
    id: "bonnell-mototec",
    brand: "Bonnell / MotoTec kits",
    brands: ["bonnell", "mototec"],
    format: "A number on a small LCD, or a two-character code on the panels shipped with kit controllers.",
    where: "The printed sheet in the kit box - the same one that shows the wiring diagram. It is the only table that matches the firmware actually shipped.",
    note: "Kit bikes get the same controller rebadged by half a dozen sellers, and the sheet that comes in the box changes between production runs. If your kit came with a diagram taped inside the controller cover, photograph it before anything else - that photo is worth more than any list on the internet.",
    quickRead: [
      "Confirm the throttle type. Kits ship both hall-effect and 1-5V throttles, and the wrong one produces a fault that looks electronic and is a part mismatch.",
      "Check the brake cutoffs by unplugging each lever, since a stuck cutoff shows as no-assist with a code on some firmware.",
      "Inspect the connector pin sleeves on the display plug - kit crimps are inconsistent from the factory.",
    ],
    codes: [
      {
        code: "E01",
        meaning: "",
        verify: "needs-check",
        likely:
          "Kit LCDs disagree on this one. The two readings that turn up most are a throttle-signal fault and a display-to-controller communication fault - and on a kit build, where the crimps are inconsistent from the factory, both start at the same plug.",
      },
      {
        code: "E02",
        meaning: "",
        verify: "needs-check",
        likely:
          "A stall or locked-rotor timeout: current went in, the wheel did not turn, so the controller opened the output. On kit wiring the same number also appears when a phase lead is simply not making contact.",
        test: "stall",
      },
      {
        code: "E03",
        meaning: "",
        verify: "needs-check",
        likely:
          "The hall-sensor circuit on these boards: one of the three rotor-position signals missing. Kit builds fail at the plug more than at the sensor, because the hall and phase connectors are nearly the same size and only keyed differently.",
        test: "hall",
      },
      {
        code: "E05",
        meaning: "",
        verify: "needs-check",
        likely:
          "Under-voltage, the cutoff doing its job: pack voltage fell below the controller's floor. Reads as a bike that dies on a hill while the gauge still says half full.",
        test: "undervoltage",
      },
    ],
  },
  {
    id: "macfox-ridstar",
    brand: "Macfox / Ridstar fat-tires",
    brands: ["macfox", "ridstar"],
    format: "An error number on the LCD bar display, sometimes only visible for a second after a restart.",
    where: "The vendor's support page for the exact model year, because the displays changed between revisions.",
    note: "These bikes are usually sold direct, so the code table lives on a support page for one model year rather than in a manual. Screenshot the page when you find it and keep it - the listings disappear and change. The screen on these is also the display of the same comms bus every other bike has, so an intermittent blank plus a code is nearly always a connector.",
    quickRead: [
      "Photograph the code before it clears. Write down what you were doing when it appeared.",
      "Reseat the display plug and the main harness pass-through where the frame splits.",
      "Charge to full and re-test, because undervoltage trips on these look like a control fault at low charge.",
    ],
    codes: [
      {
        code: "E08",
        meaning: "",
        verify: "needs-check",
        likely:
          "Reported on these displays as a motor or hall fault, and on some model years as a controller over-temperature cut. Whether it clears once the board cools is what tells you which of the two you have.",
      },
      {
        code: "E09",
        meaning: "",
        verify: "needs-check",
        likely:
          "Reported as a throttle or accelerator fault on several model years, and as the display's own comms message on others. If it only appears when you move the throttle, it is the throttle circuit.",
      },
      {
        code: "03",
        meaning: "",
        verify: "needs-check",
        likely:
          "A bare two-digit number is the controller's own code rather than the display's translation of one. In the generic families behind these bikes, **03** is most often a brake-cutter or throttle input that is out of range at power-on.",
      },
      {
        code: "05",
        meaning: "",
        verify: "needs-check",
        likely:
          "Listed in the generic families behind these bikes as a motor hall or phase fault. Note that the same two digits mean under-voltage on other controllers - which is the whole reason this table is per brand.",
        test: "hall",
      },
    ],
  },
  {
    id: "ebox-tuttio",
    brand: "EBOX / Tuttio",
    brands: ["ebox", "tuttio"],
    format: "A short code on the dash, or an LED count on controllers that have no screen at all.",
    where: "The vendor listing page for the model, plus the controller's own label - note both the controller model and the display model when you ask for the table.",
    note: "The moped-style machines tend to pair a generic controller with a screen from a different supplier, so the code you see is the display's translation rather than the controller's own number. If you can, get the controller model off its label; that is the thing with the real table behind it.",
    quickRead: [
      "Find the controller's label and note the model. Two bikes sold as the same thing can have different boards in them.",
      "Check the main discharge connector for a browned or heat-discolored housing, which is the failure behind several cut-out codes.",
      "Verify the pack's resting voltage before trusting a code that could be low-voltage protection.",
    ],
    codes: [
      {
        code: "E-1",
        meaning: "",
        verify: "needs-check",
        likely:
          "The single-digit dash codes are usually the controller's basic input faults, and **E-1** most often means an input that is out of range the moment you switch on - a throttle not at rest, or a brake-cutter already held.",
      },
      {
        code: "E-2",
        meaning: "",
        verify: "needs-check",
        likely:
          "Most often reported here as a motor or hall fault: no rotor position, so the wheel hums and does not drive, or lurches once and gives up.",
        test: "hall",
      },
      {
        code: "Er-06",
        meaning: "",
        verify: "needs-check",
        likely:
          "The **Er-** prefix marks a different firmware generation running on much the same hardware. **Er-06** is most often an over-current or over-temperature trip, and the two separate by how fast it recovers.",
        test: "overcurrent",
      },
    ],
  },
  {
    id: "generic-vfda",
    brand: "VFDA / V3-style controllers",
    brands: ["other-moto"],
    format: "A two-digit number on the display, and the same number readable from the controller with a tuning app.",
    where: "The table is republished all over the internet, and every copy is one generation away from a vendor document nobody has linked.",
    note: "This is the controller family behind an enormous share of mid-drive and hub conversions, so a list of its codes is the single most-requested thing of this kind. Every copy of that list I can find online is a copy of a copy with no traceable source, so the meanings are not stated here as fact. What each row carries instead is the reading those copies agree on, labelled as an inference - agreement between copies of one unsourced list is not a source, but it is a sensible place to start measuring. The behavior underneath each one is real and testable, which is what the page gives you.",
    quickRead: [
      "Plug a tuning app in if the controller has a Bluetooth or wired port - the live fault reason is more useful than a translated number.",
      "Note whether the code appears on throttle input, at a standstill, or only after the bike has been working hard. Those three map to three different mechanisms.",
      "Test the free-spin and the 5V rail before replacing anything. Those two cover most of what these codes report.",
    ],
    codes: [
      {
        code: "01",
        meaning: "",
        verify: "needs-check",
        likely:
          "The most consistently reported meaning in this family, and the one the copies agree on: a hall-sensor fault. One of the three rotor-position signals is missing, stuck, or impossible.",
        test: "hall",
      },
      {
        code: "02",
        meaning: "",
        verify: "needs-check",
        likely:
          "A stall or locked-rotor timeout on most copies, and a phase-wiring fault on some - which is the same complaint from the controller's point of view, because it cannot build a rotating field either way.",
        test: "stall",
      },
      {
        code: "03",
        meaning: "",
        verify: "needs-check",
        likely:
          "Commonly a throttle fault: the accelerator signal is out of range when the controller powers up, or does not return to its rest voltage when you let go.",
      },
      {
        code: "04",
        meaning: "",
        verify: "needs-check",
        likely:
          "Commonly the brake-cutter input - a lever switch or magnet sensor telling the controller a brake is applied when nothing is being pulled. On some firmware the same number is a controller internal fault, so unplug both levers before you believe it.",
        test: "brake-cut",
      },
      {
        code: "05",
        meaning: "",
        verify: "needs-check",
        likely:
          "Under-voltage: pack voltage below the controller's cutoff. It shows under load rather than at rest, which is why a full charge seems to fix it for one hill.",
        test: "undervoltage",
      },
      {
        code: "06",
        meaning: "",
        verify: "needs-check",
        likely:
          "Over-current: battery or phase current crossed a programmed ceiling. Phase current can be several times battery current at low speed, so this can trip while the pack is barely working.",
        test: "overcurrent",
      },
      {
        code: "08",
        meaning: "",
        verify: "needs-check",
        likely:
          "Communication loss between the display and the controller on the single-wire bus. Nearly always the plug or the cable route, not the electronics behind either.",
        test: "comms",
      },
      {
        code: "30",
        meaning: "",
        verify: "needs-check",
        likely:
          "Power MOSFET failure - a shorted switch. The confirming sign needs no table: the wheel drags in regular steps with the phase leads unplugged and everything off.",
        test: "mosfet",
      },
      {
        code: "61",
        meaning: "",
        verify: "needs-check",
        likely:
          "Wheel speed over the programmed ceiling, or a wheel-size and pole-pair setting that makes the measured speed wrong - in which case the limit arrives early and the speedo lies by the same ratio.",
        test: "overspeed",
      },
    ],
  },
];

export const faultClassById = new Map(faultClasses.map((f) => [f.id, f]));
export const codeGroupById = new Map(codeGroups.map((g) => [g.id, g]));

/** Codes we can state as fact, for the honest count on the page. */
export const confirmedCount = codeGroups.reduce(
  (n, g) => n + g.codes.filter((c) => c.verify === "confirmed" && c.meaning).length,
  0,
);

export const codeCount = codeGroups.reduce((n, g) => n + g.codes.length, 0);
