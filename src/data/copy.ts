/**
 * The words the site wears, as content rather than as markup.
 *
 * Until now everything below the data layer was hardcoded inside JSX: nav labels,
 * page titles, card headings, button text, the service bands, the tier table. Those
 * strings render, so the owner can see them - but the editor finds leaves by walking
 * `ContentGraph`, and a string that lives in a `.tsx` file is not a leaf. Tapping one
 * did nothing, which is what "not the entire website is editable" actually meant.
 *
 * So the page copy lives here and the pages read it. Three rules keep that honest:
 *
 * 1. **Nothing here computes.** Where a sentence carries a real figure - the radius,
 *    the hourly rate, a count - the string is split around it so each part is still a
 *    plain leaf. A `{token}` template would not match the text on screen, and an owner
 *    could delete a placeholder without noticing.
 * 2. **Route targets and colors stay out of reach.** `to`, `tone`, `severity` and the
 *    rest are in `STRUCTURAL_KEYS`, so the editor refuses them and says why. A typo in
 *    a link destination breaks a page in a way no proofreading pass catches.
 * 3. **The wording is unchanged.** Moving text is not the same as rewriting it; every
 *    string below is what the page already rendered.
 *
 * The array order matters for anything keyed by index in a published overlay, so add
 * entries rather than reordering them.
 */

import type { AnimationKey } from "./types";
import type { CategoryId } from "./types";

export const copy = {
  nav: {
    /** The header's primary action, rendered as a button rather than a tab. */
    cta: "Start diagnosis",
    /** The strip above the footer. */
    book: { title: "Bike acting up?", body: "Book a visit and get it fixed at your door, or find the fault first for free." },
    items: [
      { to: "/library", label: "Symptoms", tone: "var(--cyan)" },
      { to: "/service", label: "Repairs", tone: "var(--volt)" },
      { to: "/requests", label: "Requests", tone: "var(--orange, var(--warn))" },
      { to: "/labs", label: "Arcade", tone: "var(--violet)" },
      { to: "/passes", label: "Membership", tone: "var(--rose)" },
    ],
    /*
     * The member's page, kept out of `items` on purpose: it renders as its own icon
     * badge set apart from the tab strip rather than as another tab. The label is the
     * accessible name and the hover tooltip, so it is still wording the owner edits.
     */
    account: { to: "/account", label: "Account", tone: "var(--info)" },
    /** Net worth, beside the account button. */
    ranking: { to: "/ranking", label: "Leaderboard, your net worth" },
    /** Two menus: one under the account button, one under net worth. They are also the tabs on those pages. */
    corner: {
      label: "Your pages",
      account: {
        title: "Your account",
        items: [
          { to: "/account", label: "Account" },
          { to: "/passes", label: "Membership" },
          { to: "/stamps", label: "Stamp card" },
        ],
      },
      game: {
        title: "Your game",
        items: [
          { to: "/rider", label: "Rider card" },
          { to: "/inventory", label: "Inventory" },
          { to: "/friends", label: "Friends" },
          { to: "/achievements", label: "Achievements" },
          { to: "/ranking", label: "Leaderboard" },
        ],
      },
    },
  },

  footer: {
    /** Follows `site.tagline`, which is why it starts mid-sentence. */
    note: "Written from real repairs, added to one problem at a time.",
    safeTitle: "Use it safely",
    /* Both sources of a ranking are named: a typed sentence can now be placed by a model,
       so "your answers" alone would no longer cover what the page put on screen. */
    safeBody: [
      "The rankings are a best guess based on your answers and the words you type, not a certified diagnosis.",
      "If you're not confident about the brakes or the steering, bring it to me or a local shop. Batteries are tested externally and replaced, never opened.",
      "ALWAYS check bolt tightness and tire clearance before riding.",
    ],
    affiliateTitle: "Affiliate links",
    affiliateBody:
      "Affiliate links are marked on every page that uses them. No one pays for a part to be recommended. The picks come from what works on the bench.",
    reportTitle: "Report a mistake.",
    reportBody:
      "A wrong price, a missing bike, a step that read badly: tell me and I'll fix it.",
    suggestCta: "Suggest a change →",
  },

  home: {
    /** The front page's own words. The older keys below still feed other places. */
    hero: {
      title: "Don't walk it home",
      ledeBefore: "I'm a student with a bike and a toolbag, and I fix e-bikes at your door within",
      ledeAfter: ". You get the price before I start.",
      ask: "What's it doing?",
      tip: "Tap a number on the bike, or type it.",
      close: "Close",
      diagnose: "Find the fault, free",
      book: "Book a visit",
    },
    sections: {
      faults: "Start with what's wrong",
      faultsNote: "The three I see most. Each one opens the likely causes and what they cost to fix.",
      faultsMore: "See more options",
      reach: "Get a quote",
      reachNote: "Tap where you are for the visit fee.",
      play: "Then try it in the garage",
      playNote: "Build a bike in 3D, see what the parts change, and take it for a ride.",
      ways: "Not a repair?",
      waysCta: "See requests",
      honest: "What I won't do",
      fix: "See something wrong here?",
      fixNote: "I write every page myself. Tell me what's off and I'll correct it.",
    },
    badge: "A single person shop",
    /** Derived from the owner's Facebook table: (17 x 5 + 1 x 4) / 18 = 4.9. */
    ratingStar: "★",
    ratingValue: "4.9",
    reviewCount: "18 reviews",
    h1: "E-bike repair that comes to you",
    /** Split around the radius and the town, both of which come from `site.service`. */
    ledeBefore: "One mechanic, at your door. Within",
    ledeMiddle: "miles of",
    ledeAfter:
      ". Not sure what's wrong? Start with a free diagnosis.",
    heroCtaDiagnose: "Diagnose my bike",
    heroCtaBook: "Book a visit",
    visitTitle: "The visit",
    /**
     * The wider bench. The vehicles themselves are `site.otherVehicles`, so adding a
     * kind is one data edit rather than a hunt for the four sentences that name them.
     *
     * `alsoNote` exists because the list is honest about the workshop and dishonest
     * about this website if it stands alone: the troubleshooter below it only covers
     * e-bikes, so the line has to say how to ask about the rest.
     */
    alsoKicker: "Also on the table",
    alsoLead: "I specialize in e-bikes and electric dirt bikes, but I also work on:",
    alsoNote:
      "The diagnosis paths on this site are written for e-bikes. For anything else on that list, send the bike model, the problem and your ZIP the same way as any other job.",
    /** The one-line version, for the footer and the facts strip. */
    alsoShortBefore: "Also on the bench: ",
    alsoShortAfter: ".",
    /** Travels with `alsoNote`: the list is only useful if it ends on a way to ask. */
    alsoNoteCta: "Ask about yours",
    /** Bullet 1: `site.founded` sits between these two. */
    visitSinceBefore: "Running since",
    visitSinceAfter: ". No shopfront. I ride to you, or you drop it at a curb.",
    /** Bullet 2: the figures and the drop-off town all come from `site.service`. */
    visitRateMiddle: "/hr +",
    visitRateFee:
      "visit fee (the greater of $15 or the trip cost) - and no visit fee at all, and $40/hr labor, for a",
    visitRateAfter: "drop-off. Paid by",
    visitRateEnd: ".",
    /** Bullet 3: availability and the reply promise are settings, not prose. */
    visitReplyMiddle: ", and a",
    visitReplyAfter: "either way.",
    visitCta: "What a visit covers",
    troubleshootTitle: "The troubleshooter",
    troubleshootPoints: [
      "Say what the bike does, then run the checks: look, listen, feel, measure.",
      "Likely causes ranked, with what each fix costs.",
    ],
    troubleshootPassBefore: "Free to find out. The teardowns that need pinouts sit behind a",
    troubleshootPassLink: "pass",
    troubleshootPassAfter: ".",
    troubleshootCta: "Diagnose my bike",
    /** The hero's window: the field is the rider's own words, so the label says so. */
    signLabel: "What's your bike doing?",
    signPlaceholder: "It cuts out on hills",
    signCta: "Run this path",
    emptySuspects: "No match yet. Try describing what you hear or feel.",
    emptySuspectsNote:
      "Say what it does the way you'd say it out loud. Those are the words this knows.",
    /** Shown only when `site.certifications` is filled in. */
    trainingLabel: "Training:",
    facts: {
      rate: "Labor",
      from: "from",
      rating: "Rating",
      clients: "Clients",
      models: "models worked on",
      radius: "Range",
      perVisit: "visit fee, or trip cost if higher",
      problems: "problems written up",
      checks: "checks to run",
      kinds: "other kinds I take on",
    },
    areasKicker: "Do I reach you?",
    problemsKicker: "What's acting up?",
    garage: {
      title: "Build it before you buy it",
      body: "Swap motors, batteries and brakes on a 3D bike, then ride it through the city.",
      cta: "Enter the garage",
    },
    wont: [
      { title: "Guess from a code", body: "An error code points at an area. I test the part before replacing it." },
      { title: "Open a battery pack", body: "I check wiring, connectors and Bluetooth settings. Work inside a pack goes to a battery specialist." },
      { title: "Hide a paid link", body: "Parts links can earn me a commission, and every one is labeled." },
    ],
    pathsSingular: "path",
    pathsPlural: "paths",
    codesCard: {
      title: "Error codes",
      listed: "listed",
      body: "What the number means, and how to check it",
      points: [
        "Low-voltage cutoff that trips at half charge",
        "A code left in memory from last week",
        "Shorted controller, when the wheel is hard to spin",
      ],
    },
    labsKicker: "Try it before you read about it",
    /** Split around the two inline links. */
    labsNoteBefore: "One setting of many.",
    labsNoteLabs: "The Arcade",
    labsNoteMiddle: "goes deeper;",
    labsNoteWizard: "the troubleshooter",
    labsNoteAfter: "ranks causes.",
    wontTitle: "Three things I won't do",
    wontOneTitle: "Treat an error code as an answer.",
    wontOneBefore: "A code points at an area. The",
    wontOneLink: "code page",
    wontOneAfter: "says which part I check.",
    wontTwoTitle: "Build or open battery packs.",
    wontTwoAfter:
      "I don't cut through silicone or work on cells inside a pack. For internal battery issues, take it to a shop. I can check external wiring and do Bluetooth BMS tuning, and I'm happy to answer questions.",
    wontThreeTitle: "Hide who pays me.",
    wontThreeAfter: "Parts links are affiliate links, and every list says so.",
    sceneConnection: "Where a connection fails",
    /**
     * The hero shows the whole drawing rather than the cropped band a card strip uses,
     * so it gets its own words instead of borrowing the label that describes only what
     * survives the crop.
     */
    artHero:
      "An electric dirt bike in side view: the front wheel lifts into a wheelie, the bike surges away, and the wheel comes back down.",
    /**
     * What each card's art strip shows, for someone hearing the page instead of
     * looking at it. Keyed by card, because those are the cards that carry art; the
     * drawing itself is chosen by `animation` in `categories.ts`.
     */
    artLabel: {
      battery: "A pack of cell groups, and the current leaving them",
      motor: "A hub motor's magnets and windings, seen from the side",
      electrical: "Current travelling a wire and the plug it stumbles at",
      controller: "The controller board from above, with its stages",
      display: "A head unit reporting speed, charge and assist level",
      suspension: "A fork going down into a bump and coming back",
      brakes: "Lever, line and caliper, with fluid between them",
      drivetrain: "A magnet ring passing a sensor, one pulse at a time",
      wheels: "A wheel losing air through a small hole",
      codes: "A screen throwing a code, and the wiring behind it",
    } satisfies Record<CategoryId | "codes", string>,
    correctionsTitle: "Spotted a mistake?",
    correctionsBody: "One person wrote all of this. Tell me what's wrong and I'll fix it.",
    correctionsItems: [
      "A fact that's out of date",
      "A bike or symptom nobody has written up",
      "A step that read like nonsense, or something that needs clarification",
    ],
  },

  library: {
    h1: "Symptoms library",
    lead: "Tap the part that's acting up.",
    searchPlaceholder: "Or type it: squeaky brakes",
    searchLabel: "Search symptoms",
    bikeLabel: "3D bike with a marker on every area that can break",
    areasLabel: "Bike areas",
    areaAll: "All",
    areas: {
      battery: "Battery",
      motor: "Motor",
      electrical: "Wiring",
      controller: "Controller",
      display: "Display",
      suspension: "Suspension",
      brakes: "Brakes",
      drivetrain: "Drivetrain",
      wheels: "Wheels",
    } as Record<string, string>,
    likely: "Most likely:",
    codesBanner: {
      h: "Got an error code?",
      cta: "Look it up",
    },
    walkCta: "Walk me through it",
    readCta: "Read the guide",
    footerNote: "Not listed here?",
  },

  notFound: {
    h1: "Nothing at that address",
    body: "The guide you wanted may not be written yet.",
    cta: "Back to the library",
  },

  codes: {
    h1: "E-bike error codes",
    lead: "What the screen is reporting, and the test that tells you whether it is real.",
    /**
     * The way out for someone who came looking for a code they do not actually have. The
     * only other link back to the symptom library is a ghost button under the last section,
     * past every mechanism and every brand table on the page - a rider would have to read
     * the whole reference to find the door. Kept as two leaves so the question and the
     * action can be reworded apart.
     */
    noCodeLead: "Nothing on the screen to type in?",
    noCodeCta: "Go by symptom instead",
    /** Chips: the counts come from `codes.ts`, the words are here. */
    mechanismsChip: "fault mechanisms explained",
    sourcedMiddle: "of",
    sourcedEnd: "brand codes sourced",
    formatsChip: "code formats",
    beforeTitle: "Before you search the number",
    beforeBody:
      "Three different situations print the same characters, and only one of them means a part has failed. Work out which one you are in first. It's free, and it takes two minutes.",
    sceneLabel: "What an error code on an e-bike display actually means",
    situations: [
      {
        h: "It's happening now",
        p: "The fault is present while you ride. Only here is the code a live description of a problem.",
      },
      {
        h: "It's left from earlier",
        p: "Controllers store faults. Clear it, ride, and see whether it returns. A code you can't reproduce is history and doesn't mean a broken part.",
      },
      {
        h: "It's a state, not a fault",
        p: "A limit doing its job, a mode you switched into, or a low battery. Nothing is broken and no repair will make the number go away.",
      },
    ],
    searchLabel: "Search",
    searchPlaceholder: "E18, ErL0, 6 blinks, hall, undervoltage…",
    matchMiddle: "mechanisms and",
    matchAfter: "codes match",
    mechTitle: "The mechanisms",
    mechBody:
      "Every controller on every bike in the list protects itself from roughly these eight things. A brand's number is a label for one of them, so reading the mechanism gets you a test even where the label is unknown.",
    noMechanisms: "No mechanism matches that.",
    brandTitle: "Codes by brand",
    /** Split around the unconfirmed/total counts. */
    honestBefore: "The honest part.",
    honestMiddle: "of the",
    honestAfter:
      "codes below have no confirmed meaning, because I could not trace the table they come from to a vendor document or a bench result. Each one carries the reading I think most likely, marked as a guess, and what to test. It is still a guess, but it tells you what to measure. Fill in a confirmed meaning and it replaces the guess here as fact.",
    noBrands: "No brand code matches that.",
    severityDangerous: "Stop and read this first",
    typicalCost: "typical",
    whyTitle: "Why it happens",
    checksTitle: "Check these, in this order",
    fixTitle: "The fix",
    /** Above the parts rows on a fault mechanism; absent classes show nothing. */
    partsTitle: "Parts this fault usually needs",
    stopTitle: "When to stop",
    groupWhereTitle: "Where the real list is:",
    groupQuickTitle: "Read it without the table",
    tableCode: "Code",
    tableMeaning: "Meaning",
    tableTest: "Test while it's unconfirmed",
    sourcedWord: "sourced:",
    sourcedFallback: "vendor table",
    /**
     * The inference row. Worded so it can never be mistaken for the sourced line
     * above it: the hedge is in the label, not only in the styling.
     */
    likelyWord: "Likely (based on research):",
    likelyTail: "An inference from how this code family behaves. Test it; do not trust it.",
    unconfirmedText: "Not confirmed, and nothing here will guess at it.",
    showWord: "Show",
    hideWord: "Hide",
    checksWord: "checks",
    wizardCta: "Run the wizard instead",
    gotTitle: "Got the table for yours?",
    gotBody:
      "If your bike came with a printed fault list (taped inside the controller cover counts), send a photo and the code goes on this page with its source named. Brands the bench works on:",
    gotCta: "Send it over",
    gotCtaGhost: "Or start from the symptom",
  },

  labs: {
    /** The ride's map picker and the timed obstacle course. */
    ride: {
      /** The brake temperature gauge. */
      brakes: {
        front: { name: "Front brake", warm: "Warm", hot: "Stops take longer", fading: "Long stops, weak stoppies" },
        rear: { name: "Rear brake", warm: "Warm", hot: "Wheelies harder to catch", fading: "Can't catch a wheelie" },
      },
      /** The first ride in the city, one small task at a time. */
      guide: {
        skip: "Skip",
        steps: {
          go: { title: "Get rolling", keys: "Hold W or the up arrow until you pass 14 mph.", touch: "Hold Throttle until you pass 14 mph." },
          stop: { title: "Now stop", keys: "Hold S or Space to brake.", touch: "Hold Brake until you stop." },
          lift: { title: "Lift the front wheel", keys: "Tap W twice and hold the second tap.", touch: "Tap Throttle twice and hold the second tap." },
          peg: { title: "Drag a peg", keys: "Above 15 mph, tap A or D twice and hold until it sparks. Let go before it falls.", touch: "Above 15 mph, tap a steer arrow twice and hold until it sparks. Let go before it falls." },
          coins: { title: "Earn some coins", keys: "Ride through the gold coins in the lane.", touch: "Ride through the gold coins in the lane." },
          yard: { title: "Find a part", keys: "Follow the green arrow to a loose part. Bring three to the junkyard for a spin.", touch: "Follow the green arrow to a loose part. Bring three to the junkyard for a spin." },
        },
      },
      battery: {
        label: "Battery",
        cta: "Recharge",
        done: "Battery full",
        short: "Not enough coins. The battery also refills by itself while you're away.",
        failed: "The recharge didn't go through. Try again in a minute.",
      },
      code: {
        label: "Sandbox code",
        cta: "Unlock",
        busy: "Checking…",
        done: "Unlimited coins and membership are on for this device for 12 hours.",
        failed: "That code didn't work.",
      },
      console: {
        label: "Console command",
        open: "Open console",
        note: "Or press / while you ride.",
        send: "Run",
        close: "Close",
        hello: "Type a command. /help lists them all.",
        list: [
          "MOVE  /fly  /jump 4  /run 3",
          "SPAWN  /spawn traffic 6  /spawn animals 4  /spawn bikes 2",
          "GIVE  /gift Name coins 500",
          "SPEED  /debug",
          "For more on one: /help gift",
        ],
        help: {
          fly: "/fly starts and stops flying. Look where you want to go, hold Space to rise, double tap W to go faster.",
          jump: "/jump 4 jumps 4 times as high. /jump puts it back.",
          run: "/run 3 runs 3 times as fast. /run puts it back.",
          spawn: "/spawn traffic 6, /spawn animals 4 or /spawn bikes 2. Bikes ride along behind you. /spawn bikes 0 sends them home.",
          gift: "/gift Name, then coins 500, loot 3, blueprints 5, member 30, motor, controller, battery, skin or frame. Member 30 is 30 days of membership. The name can be me or everyone. /gift motor lists every motor. /gift shows who is here.",
          debug: "/debug times each part of the picture, slowest first. Type it again to hide it.",
          help: "/help lists every command. /help gift tells you about one.",
        },
        unknown: "No such command. Try /help.",
        flyOn: "Flying.",
        flyWait: "You will take off as soon as the bike can be left.",
        flyOff: "Coming down.",
        jump: "Jumps go {n} times as high.",
        run: "You run {n} times as fast.",
        normal: "Back to normal.",
        came: { traffic: "{n} cars brought over.", animals: "{n} animals brought over.", bikes: "{n} bikes riding along." },
        none: { traffic: "No cars could come. In a friends room, only the host can bring them.", animals: "No open ground for animals here.", bikes: "The bikes went home." },
        who: "Here now: {names}",
        me: "you",
        noOne: "Nobody here is called {name}.",
        gave: "Sent {what} to {name}.",
        coins: "{n} coins",
        loot: "{n} loot",
        blueprints: "{n} blueprints",
        member: "{n} days of membership",
        memberMe: "You already have a membership. Give it to someone in your room.",
        memberOut: "{name} has to sign in with Google and come back in first.",
        memberWait: "It can take a minute to show.",
        frame: "{name} frame",
        got: "You got a gift: {what}",
        giftFailed: "The gift didn't go through. Sign in again under Sandbox and try once more.",
        timing: "Timing each part. Hold still for a few seconds.",
        hidden: "Report hidden.",
        cost: {
          top: "{draw} ms to draw + {think} ms to think = {fps} FPS at most",
          size: "{calls} draw calls, {triangles} triangles",
          row: "{ms} ms",
          parts: {
            shadows: "Shadows", effects: "Effects", sharpness: "Full sharpness", bike: "Your bike", riders: "Other bikes", traffic: "Traffic",
            animals: "Animals", sky: "Sky", water: "Water", trees: "Trees", map: "Roads and buildings",
          },
        },
      },
      luck: {
        done: "Loot bars unlocked.",
        drops: "Drops per roll",
        rare: "Rare drop chance",
        note: "For the junkyard, race wins and finished runs. Sandbox rides still don't count for records.",
      },
      city: {
        /** The screens on the towers. Short words: they are read at speed. */
        ads: {
          name: "AMP WORKSHOP",
          site: "ampworkshop.org",
          list: [
            { title: "Don't walk it home", sub: "Mobile e-bike repair" },
            { title: "Free diagnosis", sub: "Tap what's wrong" },
            { title: "Build it before you buy it", sub: "Open the garage" },
            { title: "I come to you", sub: "Book a visit" },
            { title: "Dead battery?", sub: "Get it checked" },
            { title: "Ride like a member", sub: "See the perks" },
            { title: "Learn the volts", sub: "Step into the Lab" },
            { title: "Custom jobs", sub: "Send a request" },
          ],
        },
        goalsTitle: "Goals",
        goalDone: "Goal done: ",
        coinsTail: " coins",
        purseCoins: "Purse",
        purseWorth: "Net worth",
        goals: {
          dist: "Ride",
          coins: "Pick up coins",
          wheelie: "Hold a wheelie",
          jobs: "Deliver parts",
          tunnels: "Ride different tunnels",
          air: "Get air",
          stoppie: "Hold a stoppie",
          slide: "Slide the rear",
          scrap: "Bring parts to the junkyard",
        },
        units: { dist: " m", coins: "", wheelie: " ft", jobs: "", tunnels: "", air: " s", stoppie: " ft", slide: " s", scrap: "" },
        jobLabel: "Delivery job",
        pickAt: "Pick up parts at ",
        dropAt: "Deliver to ",
        picked: "Parts on board. Get to ",
        delivered: "Delivered to ",
        late: "Too late. That job went to someone else.",
        scrapFound: "Part found: ",
        scrapHint: "Take it to the junkyard, or keep looking",
        scrapSandbox: "Sandbox is on, so parts and the junkyard don't count. Set it back to normal to use them.",
        scrapFull: "Your bag is full. Drop the parts at the junkyard first.",
        junked: "Parts turned in",
        bag: "Parts",
        bagNext: "Nearest part",
        bagFull: "Junkyard",
        smashed: "Gold smashed",
      },
      flow: {
        banked: "Style paid: +",
        lost: "Lost the pot: ",
        moves: {
          wheelie: "Wheelie",
          stoppie: "Stoppie",
          slide: "Slide",
          scrape: "Tail scrape",
          peg: "Peg drag",
          pass: "Close pass",
          tow: "Slipstream",
          landing: "Big landing",
        },
      },
      powers: {
        coins: { name: "Coins", got: "Coin boost" },
        speed: { name: "Speed", got: "Speed boost" },
        torque: { name: "Torque", got: "Torque boost" },
        gold: { name: "Gold rush", got: "Gold rush: smash the cars" },
      },
      daily: {
        title: "Daily",
        streakBefore: "Streak: ",
        streakOne: " day",
        streakMany: " days",
        bonusBefore: "Finish all three for ",
        bonusTail: " bonus coins.",
        done: "Daily done: ",
        allDone: "All three dailies done",
        kinds: {
          coinRush: "Pick up 20 coins in one minute",
          deliver: "Finish 2 delivery jobs",
          scrap: "Bring 3 parts to the junkyard",
          camera: "Trip the speed camera at 25 mph",
          gold: "Smash 6 gold cars",
          misses: "8 close passes without a crash",
          clean: "Ride 3 km without a crash",
          deep: "Stay underground for a minute",
          combo: "Wheelie, stoppie and slide within 20 seconds",
          hidden: "Find the golden wrench",
          wheelieFar: "Hold a wheelie for 800 feet",
          stoppie60: "Start a stoppie at {goal} mph",
          air: "Stay in the air for 1.5 seconds",
          slide: "Slide for 4 seconds",
        },
        cameraAt: "The blue arch by ",
        hiddenAt: "Somewhere near ",
      },
      junk: {
        title: "Junkyard spin",
        raceTitle: "Race loot",
        lootCta: "Open your race loot",
        lootBefore: "One roll, at the odds for ",
        lootAfter: " place.",
        lootLaps: " Raised for ",
        lootLapsAfter: " laps.",
        lootDrag: "One roll. Winning gets you better odds.",
        skip: "Skip",
        hurry: "Tap anywhere to speed it up",
        keep: "Keep it",
        keepNote: "Keep it to use in your builds, or salvage it for coins.",
        salvage: "Salvage",
        all: "Collect all",
        collect: "Collect",
        owned: "You already have this one, so it goes for salvage.",
        chanceTail: " chance.",
        leftOne: "Last spin",
        leftMany: " spins left",
        odds: "Every prize and its chance",
        oddsNote: "These are the exact chances used. Spins come from parts you find and races you finish, and can't be bought.",
        tiers: { common: "Common", uncommon: "Uncommon", rare: "Rare", epic: "Epic", legendary: "Legendary", mythic: "Mythic" },
      },
      beachTrail: { name: "Old Fish Trail", hint: "follow the gulls" },
      /** Painted on the shops at both ends of the coast. All made up. */
      coastTown: {
        shops: ["Coast Roadhouse", "Cash Store", "Bluff Bakery", "Whale Watch Inn", "Surf and Feed", "Sea Glass Studio", "Fish Tacos", "Highway Garage"],
        village: ["Pelican Motel", "Boat Yard", "Artichokes", "Whistle Stop", "Old Kelp Barn"],
      },
      /** Names on the trailhead signs along the coast road. */
      coastTrails: ["Ocean View Trail", "Cypress Trail", "Whale Lookout", "Coyote Trail"],
      overlook: { plaque: "PACIFIC OVERLOOK", sign: "OVERLOOK", park: "P" },
      dragTitle: "Coast drag strip",
      dragBody: "A coast road with gentle curves and rolling hills, sandbox wide open to 500 mph. Race a computer bike.",
      dragCta: "Race",
      dragClock: "Race time",
      dragDistance: "Race distance",
      dragDistances: { eighth: "1/8 mile", quarter: "1/4 mile", half: "1/2 mile" },
      dragOpponent: "Computer opponent",
      dragGear: "Gear score",
      /** Read out with the stars under each map. */
      difficulty: "Difficulty",
      dragOpponentNote: "Picked at random. A lower gear score than yours means a slower bike than yours, and a higher one can beat you.",
      dragFoe: "Opponent",
      dragAhead: " m ahead of you",
      dragBehind: " m behind you",
      dragRivalDown: "Your opponent went down",
      dragEnd: "End of the strip. Back to the line",
      dragWon: "You won",
      dragLost: "Beaten to the line",
      dragTrapBefore: "Over the line at ",
      dragFoeBefore: "The other bike: ",
      dragFoeOut: "and had not finished when you did.",
      dragFoeTime: "and ran ",
      dragAgain: "Race again",
      dragFree: "Free ride",
      pickTitle: "Where do you want to ride?",
      banner: { label: "Maps", prev: "Last map", next: "Next map", stop: "Stop the slideshow", play: "Play the slideshow", show: "Show " },
      rainOn: "It's raining: harder ride. Brake early, lean less.",
      rainOff: "Dry road: full grip.",
      cityWeather: "Starts in the rain: harder, with less grip",
      raceWeather: "Starts dry: full grip",
      cityTitle: "Neon City",
      cityBody: "Avenues, tunnels and traffic. Find parts, run jobs and finish the dailies.",
      bossCard: {
        top: "Top speed",
        pull: "Pull",
        corner: "Corners",
        brakes: "Braking",
        same: "Same as you",
        edge: "Best at: ",
        soft: "Weakest at: ",
        note: "Never crashes or misses a corner.",
        dragNote: "Rides your bike with 2% more speed and pull.",
      },
      bigMap: "Open the full map",
      mapYou: "You",
      mapOn: "Highway entrance",
      mapOff: "Highway exit",
      mapPart: "Lost part",
      mapJob: "Next stop",
      mapTunnel: "Tunnel",
      mapClose: "Back to the ride",
      trickRecord: "New best",
      mountain: {
        title: "Big Basin Way",
        body: "The real road into the redwoods, bend for bend. Ride off into the trees if you like. One crash and it's back to 0%.",
        go: "Ride the twisties",
        creditBefore: "Big Basin Way road line ©",
        creditLink: "OpenStreetMap contributors",
        creditAfter: ". Hills from public USGS elevation data via AWS Terrain Tiles. The road is drawn wider than the real one. Trees, signs, viewpoints, lakes, creeks and sand are my own guess. The town is based on Boulder Creek, which is really at the other end of the highway.",
        clock: "Run time",
        levelLabel: "Level",
        levels: {
          gap: "1. Waterman Gap",
          switchbacks: "2. The switchbacks",
          china: "3. China Grade",
          drop: "4. The drop",
          full: "5. The whole road, 8 miles",
          free: "Free roam",
        },
        roam: {
          note: "No clock, no lanes, no starting over. Coins and loot come from the levels.",
          goTo: "Go to",
          pick: "Pick a spot",
          start: "Boulder Creek, the start",
          end: "Big Basin, the end",
          ahead: " mi ahead",
          behind: " mi behind",
          feet: " ft up",
          restartKey: "back on the road",
        },
        /** Painted on the shops and the road work signs. The shops are made up. */
        town: {
          shops: ["Mountain Hardware", "Creekside Books", "Redwood Cafe", "The Old Hotel", "Big Tree Bakery", "Fern & Feather", "Snacks", "Valley Market", "Bear Creek Music", "Mill Street Antiques", "Mountain Dry Goods", "Hose House No. 1", "Post Office", "Wood Fired Pizza", "Creek Laundry", "Trading Post", "Feed and Seed", "Bike Repair", "Saw Shop"],
          gas: "Redwood Gas",
          work: "Road work ahead",
          slow: "Slow",
          ends: "End road work",
          stop: "STOP",
        },
        /** Names on the trailhead signs, in the order `src/ride/mountain/trails.ts` counts them. */
        trails: ["Creek Loop", "Ridge Trail", "Fern Loop", "Summit Trail", "Lookout Trail", "Redwood Loop", "Long Ridge Trail", "Lake Trail"],
        views: {
          sign: "Viewpoint",
          left: "on the left",
          right: "on the right",
          names: ["Valley view", "Via Paloma lake view", "Morning mist view", "Ridge view", "China Grade view", "Deep forest view", "Last view"],
        },
        progress: "Progress along the level",
        attempt: "Attempt ",
        bestMark: "Best ",
        where: {
          out: { title: "Wrong lane", note: "Keep right. The clock runs at double speed." },
          off: { title: "Off the road", note: "Get back on. The clock runs at double speed." },
          skipped: { title: "You skipped some road", note: "Go back to where you left it." },
        },
        turnBack: "That's as far as the map goes. Turn back",
        brief: "Stay in the right lane to be fast. Every 10% pays coins, and you keep them if you crash. Finish for loot.",
        done: "Level complete",
        accuracy: "Accuracy",
        laneBefore: "Accuracy ",
        slipsBefore: "Times out of your lane: ",
        topBefore: "Top speed ",
        nextLevel: "Next level",
        noBest: "Sandbox power was on, so this run isn't saved.",
        pack: "Computer riders",
        packNote: "Two riders with a gear score close to yours. They only cross the yellow line when nothing is coming.",
        packPlace: "You finished ",
        packOf: " of ",
        again: "Back to 0%",
        paidBefore: "This run paid ",
        lootNote: "One roll. The whole road, ridden clean, has the best odds.",
        restartKey: "restart the level",
      },
      courseTitle: "Dirt race",
      courseBody: "Four computer racers and big jumps. Race 1 to 5 laps, about 2 minutes each. More laps, better loot.",
      courseCta: "Race",
      circuitTitle: "Race circuit",
      serpentTitle: "Serpent circuit",
      needleTitle: "Needle circuit",
      tracksTitle: "Race tracks",
      tracksBody: "Three asphalt circuits against four computer racers. Pick one, then race 1 to 5 laps. Harder tracks have better loot.",
      starsUpTo: " to 5",
      choose: {
        track: "Pick a track",
        road: "Pick a part of Big Basin Way",
        circuit: "Wide, with a long straight. Start here. The daily boss waits on this one.",
        serpent: "Narrower, and most turns go past a right angle. Better loot.",
        needle: "One turn after another. The best loot of any lap race.",
        turns: " turns, ",
        lap: " mile lap",
        miles: " miles",
        best: "Your best: ",
        back: "Back",
        levels: {
          gap: "Fast bends through the trees. Start here.",
          switchbacks: "Hairpin after hairpin.",
          china: "Tight turns with little room between them.",
          drop: "The sharpest turns of all four parts.",
          full: "All of it in one go. The best loot.",
          free: "Ride the whole road at your own pace, stop at six viewpoints, and never start over.",
        },
      },
      circuitTip: "Brakes overheat fast here and stop working well. Let off early and lean instead. Slicks lean furthest, and you can fit them in the garage.",
      bestBefore: "Your best: ",
      checking: "Checking your account…",
      lockNote: "This one needs a free account. Your build will be here when you get back.",
      signInCta: "Sign in with Google",
      unavailable: "Sign-in can't be reached right now, so the dirt race is closed. Every other map is open.",
      backCta: "Back to the build",
      mapsCta: "Change map",
      burnout: {
        cta: "Hold for a burnout",
        live: "Burnout",
        how: "Let go in the green. It cleans your tires too.",
        keys: "Keys: hold W and S.",
        starts: { ok: "OK start", good: "GOOD start", perfect: "PERFECT start", bad: "BAD start" },
        means: { ok: "No burnout.", good: "Brown. Warm tires.", perfect: "Green. Best grip and speed.", bad: "Red. Too hot and sticky." },
        told: { ok: "Cold tires. Hold a burnout next time.", good: "Warm tires. More grip off the line.", perfect: "Best grip. The front wheel stays down.", bad: "Tires too hot and too sticky." },
      },
      settings: {
        picture: { label: "Picture sharpness", options: { full: "Full", medium: "Medium (faster)", low: "Low (fastest)" } },
        shadows: { label: "Shadow quality", options: { sharp: "Sharp", soft: "Soft", fast: "Simple (faster)", off: "Off (fastest)" } },
        shake: { label: "Camera shake", options: { on: "On", off: "Off" } },
        distance: { label: "Camera distance", options: { close: "Close", normal: "Normal", far: "Far" } },
        view: { label: "Field of view", options: { narrow: "Narrow", normal: "Normal", wide: "Wide" } },
        steering: { label: "Steering", options: { calm: "Calm", normal: "Normal", quick: "Quick" } },
        touch: { label: "Touch buttons", options: { normal: "Normal", large: "Large" } },
        motor: { label: "Motor volume", options: { off: "Off", low: "Low", normal: "Normal", high: "High" } },
        music: { label: "Music", options: { off: "Off", low: "Low", normal: "Normal", high: "High" } },
        ambience: { label: "Background sounds", options: { off: "Off", low: "Low", normal: "Normal", high: "High" } },
        wind: { label: "Wind noise", options: { off: "Off", low: "Low", normal: "Normal", high: "High" } },
        blur: { label: "Motion blur", options: { auto: "Automatic", on: "On", off: "Off" } },
        texture: { label: "Texture detail", options: { auto: "Automatic", off: "Off", soft: "Light", normal: "Normal", strong: "Strong" } },
        launch: { label: "0-30, 0-60 and 0-100 timer", options: { on: "On", off: "Off" } },
        finish: { label: "Shading, fog and color", options: { on: "On", off: "Off (faster)" } },
      },
      options: { graphics: "Graphics and FPS", ride: "Camera and controls", world: "World", time: "Time of day", times: { sunrise: "Sunrise", day: "Noon", sunset: "Sunset", night: "Night" }, weather: "Weather", rain: "Rain (harder)", clear: "Dry", fpsLimit: "FPS limit", fpsNoLimit: "No limit", fpsLimitNote: "A limit saves battery and heat. To run faster, set Detail to low.", speed: "Drawn by {card}. One picture took {ms} ms at the start.", speedHeld: "Your browser is holding this page to {n} FPS. Turn off battery saver or Low Power Mode to go faster.", speedSoft: "Your browser is not using your graphics card. Turn on hardware acceleration in its settings.", rainNote: "Rain makes every map harder: less grip, longer stops and easier slides. Tread matters more in the wet.", feel: "Sound and effects", close: "Close", fps: "Show FPS", detail: "Detail", detailAuto: { low: "Automatic (low)", high: "Automatic (high)" }, details: { low: "Low", medium: "Medium", high: "High", ultra: "Ultra high (strong computers only)" }, detailNote: "Used the next time a map loads." },
      /** The opening screen for each map, and the steps under its bar. */
      opening: {
        city: { title: "Neon city", body: "Rain on the road and the whole city awake. Go find something to do." },
        mountain: { title: "Big Basin Way", body: "Tight turns under the redwoods, with leaves drifting down. Follow the lines. One crash and you start over." },
        drag: { title: "Coast drag strip", body: "Gentle curves over rolling hills, the ocean on your right, and one bike to beat." },
        course: { title: "Dirt race", body: "Four racers, big jumps and loose sand. Get to the first turn first." },
        circuit: { title: "Race circuit", body: "Five bikes, one grid. Brake late, lean hard and stay off the gravel." },
        serpent: { title: "Serpent circuit", body: "Seventeen turns that keep folding back. Pick a line early and hold it." },
        needle: { title: "Needle circuit", body: "Twenty-two turns, no time to breathe. Smooth beats fast here." },
        turn: { title: "Turn your phone sideways", body: "You get more road and more room for the buttons.", go: "Turn it for me", stay: "Play upright" },
        steps: ["Loading the game", "Building the map", "Getting the bikes ready", "Setting the lights and shadows", "Making it run smoothly", "Ready to ride"],
      },
      zeroTo: { names: { 30: "0-30 mph", 60: "0-60 mph", 100: "0-100 mph" }, unit: " s", best: "Best", record: "New best", hide: "Hide the launch times" },
      bar: { sandbox: "Sandbox", options: "Options", pause: "Pause", resume: "Resume", exit: "Exit ride", changed: "changed" },
      take: {
        short: "Record",
        start: "Record a video",
        stop: "Stop and save the video",
        begun: "Recording. Computer riders are hidden. It stops at 1 minute.",
        saved: "Video saved to your downloads.",
        failed: "The video didn't work this time. Try again.",
      },
      live: {
        button: "Friends",
        title: "Race friends",
        tabs: { race: "Race", friends: "Friends list" },
        body: "Open a room, send the link, and ride or race with up to 4 friends on this map. Leave to change your bike and you come back to the same room, until you press Leave room. No chat: they only see your rider name, gear score and bike.",
        open: "Open a room",
        joining: "Joining…",
        close: "Not now",
        haveCode: "Got a room code?",
        codeHint: "6 letters or numbers",
        joinCta: "Join room",
        backTo: "Back to room ",
        beside: "You're next to ",
        kept: "Your prizes are kept. Race on!",
        hostSky: "The host picks the weather, time of day and traffic for the whole room.",
        code: "Room",
        invite: "Invite",
        inviteText: "Race me on Amp Workshop",
        copied: "Link copied",
        copyFailed: "Couldn't copy the link. Read them the room code instead.",
        here: " riders here",
        you: "you",
        host: "host",
        bots: "Fill empty spots with computer riders",
        start: "Start race",
        waiting: "Waiting for the host to start.",
        racing: "A race is on. You're in the next one.",
        practice: "Ride around",
        leave: "Leave room",
        riding: "Riding",
        blocked: "Race on. The host starts the next one.",
        errors: {
          code: "Room codes are 6 letters or numbers. Check it and try again.",
          gone: "That room has closed. Open a new one or ask for a new link.",
          full: "That room is full. Five riders is the most.",
          lost: "The connection dropped. Join again with the code.",
          off: "Live rooms aren't available right now. Try again later.",
          busy: "Too many tries. Wait a few minutes and try again.",
        },
        won: "You won!",
        lost: "They got you this time.",
        doneTitle: "Finished",
        again: "Race again",
        challenge: "Challenge a friend",
        challengeText: "Beat my run on Amp Workshop",
        sending: "Making the link…",
        sendFailed: "Couldn't send this run. Try again in a while.",
        linkLabel: "Challenge link",
        vsBefore: "Beat ",
        vsAfter: "'s time: ",
        vsGone: "That challenge has run out. They last 30 days.",
        yours: "Your time",
        theirs: "'s time",
        noPay: "Friend races are for bragging rights: no loot and no wins counted.",
        rider: "Computer rider ",
      },
      safe: { label: "Can't crash", note: "You slide off walls and cars instead of falling. Coins and records don't count while it's on." },
      grime: { mud: "Muddy tires. Less grip until they roll clean.", dirt: "Dirt on your tires. Less grip until they roll clean or you do a burnout." },
      street: {
        cta: "Street race",
        hint: "Follow the neon walls",
        length: "1.1 miles, 12 turns",
        gateBefore: "Corner ",
        bestBefore: "Your best: ",
      },
      go: "Go!",
      launch: "Perfect start!",
      apex: "Corner hit",
      gateBefore: "Gate ",
      clockLabel: "Race time",
      vsBest: "against your best",
      missed: "You missed a gate!",
      missedNote: "Turn back and ride through it.",
      missedFeet: " ft",
      replay: {
        title: "Replay",
        watch: "Watch highlights",
        exit: "Exit replay",
        pick: "Pick a highlight",
        kinds: { wheelie: "Wheelie", stoppie: "Stoppie", scrape: "Tail scrape", peg: "Peg drag", jump: "Jump", finish: "Your finish" },
        speed: "Playback speed",
        views: { facing: "Facing you", trackside: "Trackside", free: "Look around" },
        turnMouse: "Right-click for the next view. Hold it and drag to look around.",
        turnTouch: "Drag to look around.",
        save: "Download video",
        saving: "Making video",
        again: "Download again",
        saved: "Your video is ready. If it didn't download, tap the button again.",
        failed: "The video didn't work this time. Try again.",
        cannot: "This browser can't make videos. You can still watch.",
        brand: "ampworkshop.org",
        record: "Record highlights",
        recordNote: "Saves your best moments in the dirt race and on Big Basin Way to replay. Turn it off if the game runs slowly.",
      },
      tipping: { going: "Losing grip: ease off the turn", risk: "Falling: let go of the turn" },
      peg: { going: "Leaning in", down: "Peg down: tap to hold it", risk: "Too low: let go" },
      wheelieHigh: "Too high: let go or tap the brake",
      wheelieBalanced: "Balanced: tap the throttle to stay here",
      wheelieRising: "Coming up",
      wheelieFalling: "Dropping: tap the throttle",
      placeLabel: "Place",
      finishedBefore: "You finished ",
      finishedAfter: " of 5.",
      lapsLabel: "Laps",
      lapsOdds: "Win it for rare or better loot: ",
      lapBefore: "Lap ",
      lapMiddle: " of ",
      lapLast: "Last one ",
      recordLap: "New best lap",
      places: ["1st", "2nd", "3rd", "4th", "5th", "6th"],
      /** The computer riders, by how they ride. Same order as RIDERS. */
      riders: ["Blocker", "Late braker", "Smooth", "Corner rider", "Drag racer", "All or nothing"],
      boardTitle: "Dirt race times",
      boardCircuit: "Circuit times",
      boardSerpent: "Serpent times",
      boardNeedle: "Needle times",
      boardYou: "You",
      boardEmpty: "Finish a lap to get on the board, and to race your own ghost next time.",
      respawn: "Back to the last gate. The clock is still running…",
      resultTitle: "Finished",
      recordTitle: "New best time",
      againCta: "Ride again",
      restartCta: "Restart",
      foot: {
        off: "Get off",
        bail: "Jump off",
        lift: "Pick it up",
        on: "Get on",
        sit: "Sit down",
        stand: "Stand up",
        fresh: "New bike",
        road: "Back to road",
        over: "Start over",
        run: "Run",
        jump: "Jump",
        keyMount: "get off or on the bike, or jump off while it rolls",
        keyJump: "jump on foot, leap a wall ahead, or let go of one",
        keyRoad: "a fresh bike on the nearest road",
        keyLook: "On foot: mouse looks around, A and D step sideways, double-tap W to sprint, hold Space to keep hopping and swing the mouse the way you step to go faster, walk into a wall to climb it, look down to dive. Put the dot on a bike or a bench and click to use it",
      },
      restartKey: "restart the lap",
      topSpeedTail: " mph top speed",
      detailsCta: "Build details",
    },
    h1: "Arcade",
    lead:
      "Every model here is one you can push around. Change the numbers and each one shows the fault, the range or the bill that follows.",
    meta:
      "Rough teaching models: the relationships are the point, the figures are not, and none of them replaces your maker's ratings.",
    chooseTitle: "Which one do you want?",
    openCta: "Open the lab",
    /** Above the shop strip a lab shows when it argues about real parts. */
    shopTitle: "Bench tools for what you just modeled",
    /** The summary of the list every lab opens, so a reader inside one can jump to another. */
    listCta: "Every experiment on this page",
    chooseNote:
      "Each preview is the same drawing the lab uses, running only while it is on your screen and holding still if you have motion switched off. Nothing is calculated until you open one, and each lab keeps its own numbers on this device afterwards.",
    /** Screen-reader prefix for a chooser preview; the rest of the label is the lab's own. */
    thumbBefore: "Preview: ",
    /**
     * The brand filter every lab that argues about real parts puts above its part picker.
     * Shared rather than copied per lab: the same control should read the same four times,
     * and one leaf means the owner corrects the wording once.
     */
    brandPick: {
      motorLabel: "Motor brand",
      controllerLabel: "Controller brand",
      batteryLabel: "Battery brand",
      all: "All brands",
      /** The part word is appended by the caller, so one leaf serves every lab. */
      showingBefore: "Showing ",
      allBefore: "All ",
      hintBefore: "Filter ",
      hintAfter: " by manufacturer",
      motors: "motors",
      controllers: "controllers",
      batteries: "batteries",
      /**
       * The "do not name a part" option, shared because the build lab and the tuning lab both
       * un-pin a pick the same way. Kept out of one lab's panel so the two cannot drift.
       */
      batteryNone: "Size it myself (the ladder)",
      /**
       * The part row's own label, for the two labs without a panel copy of their own. The build
       * lab and the tuning lab keep theirs beside their other controls, so this is the shared
       * home only for the speed lab and the mods lab.
       */
      packLabel: "Battery pack",
      speedNote:
        "Naming a pack moves the cell count and the internal resistance to its numbers. The charge state below stays yours, because how full the pack gets is the question this lab asks.",
      /**
       * Says what the picker does and does not change, because in this lab it changes less than the
       * name implies: every pack on the shelf is 16S or more and this bike's box is a stock 13S
       * BBS02 rated to 55V, so the pack's volts cannot land on it. Better to admit that in one
       * sentence than to warn on all 44 rows or quietly raise a voltage nobody asked for.
       */
      modsNote:
        "The pack these mods sit on. Naming one sets the capacity the model runs on, so a bigger pack and a lighter frame are the same conversation. This lab keeps the stock 48V box, so the volts a pack was sold at stay the build lab's question.",
    },
    /**
     * The floating twist-grip every lab shows. One set of words serves all four because the
     * control is identical in each; only the speed it quotes changes.
     */
    throttle: {
      title: "Throttle",
      /**
       * Says which number is which, because the sticker's figure and the lab's figure are not the
       * same claim: the lab describes the bike, the sticker describes where the grip is right now.
       * Kept to one short line - the card is 200px wide and the hint wraps in front of the reader.
       */
      hint: "Drag up for more twist. The grip turns with your finger.",
      gripWord: "grip",
      atFull: "at full twist",
      /** The X does not delete the sticker, it stops it following the page, so it must not read as "close". */
      dockTip: "Leave it in the page",
      pinTip: "Let it follow the page",
      /** Screen-reader label, with the percent appended by the control. */
      sliderBefore: "Throttle twist, ",
      sliderAfter: " percent",
    },
    /** The two ways into the Arcade page. */
    /** The sums behind each lab, one worked example per line. The arithmetic is exact; the inputs are examples. */
    room: {
      stage: "The Lab in 3D: a {pack} battery at {v} volts on the bench, and three monitors. Top speed {top} mph.",
      viewsLabel: "Camera",
      views: { room: "Whole lab", pack: "Battery", one: "Monitor 1", two: "Monitor 2", big: "Big display" },
      reset: "Reset the lab",
      bays: {
        cell: "Cell type", size: "Size", packs: "Packs", use: "Ride and charge", numbers: "Numbers", about: "About",
        controller: "Controller", motor: "Motor", tires: "Tires, weight", road: "Air and road", why: "What limits it",
        limits: "Limits", load: "Load", health: "Condition", result: "Result",
      },
      vitals: { volts: "Pack voltage", energy: "Energy", under: "Under load" },
      screens: {
        one: "1  Hypothetical speed",
        two: "2  Current speed",
        mph: "mph",
        in5: "After 5 s:",
        to30: "0–30 mph:",
        never30: "Doesn't reach 30",
        battery: "Battery current",
        phase: "Phase current",
        pack: "Pack",
        volts: "Voltage",
        size: "Capacity",
        energy: "Energy",
        graphs: {
          ride: "Pack voltage over a ride",
          charge: "Charging, empty to full",
          run: "Speed over time, full throttle",
          push: "Push you have, push you need",
          sag: "Voltage when the load hits",
        },
        /** Beside the line where the load lets go on the voltage graph. */
        cuts: "Battery cuts out",
        eases: "Load off",
        keys: { volts: "typical shape for this cell", charge: "charge", speed: "speed", phase: "phase limit", power: "battery limit", voltage: "voltage left", resist: "air, tires and hill", sag: "pack voltage" },
      },
      cellType: "Cell type",
      cells: {
        liion: { name: "Li-ion 18650", sub: "18 mm wide, 65 mm tall", tail: "Li-ion stores the most energy for its weight. The protection board decides where full and empty really are." },
        liion21: { name: "Li-ion 21700", sub: "21 mm wide, 70 mm tall", tail: "A bigger Li-ion cell. Each one holds more, so the pack needs fewer of them." },
        lifepo4: { name: "LiFePO4", sub: "Heavier, holds a flatter voltage", tail: "The flat voltage is why a LiFePO4 battery gauge is so often wrong." },
        sla: { name: "Lead-acid", sub: "12 V blocks, charge after every ride", tail: "Left empty, the plates sulfate and the capacity doesn't come back." },
      },
      sold: "Sold as",
      series: "Cells in series",
      blocks: "Blocks in series",
      seriesHint: "Each one adds its voltage. Voltage sets top speed.",
      parallel: "Rows in parallel",
      parallelHint: "Same voltage, more capacity. The current splits across the rows.",
      cellAh: "Capacity per cell",
      blockAh: "Capacity per block",
      cellAhHint: "Read it off the cell's label.",
      packs: "Number of packs",
      packsHint: "Joined in parallel: the voltage stays the same and the capacity adds up.",
      packsWarn: "On a real bike, never join packs at different voltages. The full one dumps current into the empty one. Use matched packs or a dual-battery module.",
      draw: "Average power you use",
      drawHint: "Think of a normal ride, not the steepest hill.",
      charger: "Charger output",
      chargerHint: "It's on the charger's label. Only use a charger made for that battery.",
      charge: "Battery level",
      charges: { full: "Full", mid: "Mid-ride", low: "Low" },
      chargeHint: "The same bike is slower on a half-empty battery.",
      readBack: "{s} in series makes **{v} V**. {p} in parallel makes **{ah} Ah**. Multiply them for **{wh} Wh**, the number that sets your range.",
      batteryAmps: "Battery current limit",
      batteryAmpsHint: "Times the voltage, this is your total power. Most commuter kits sit under 40 A.",
      phaseAmps: "Phase current limit",
      phaseAmpsHint: "What the motor windings see. Sets the pull from a stop, and the motor's heat.",
      limiter: "Speed limit setting",
      limiterHint: "Where the controller is told to stop.",
      off: "Off",
      layout: "Motor type",
      layouts: { dd: "Direct-drive hub", geared: "Geared hub", mid: "Mid-drive" },
      kvHint: "Motor speed per volt. Higher spins faster and pulls softer.",
      ratio: "Gear ratio",
      ratioHint: "Motor turns for each wheel turn.",
      winding: "Winding resistance",
      windingHint: "Why a loaded motor is slower than a free-spinning one.",
      tire: "Tire diameter",
      tireHint: "Measure the inflated tire. A 26-inch wheel is usually near 26.5.",
      tread: "Tread",
      tires: { road: "Road slick", city: "City", gravel: "Gravel", knobby: "Knobby", fat: "Fat" },
      weight: "Bike, rider and gear",
      weightHint: "Matters most on hills and off the line.",
      grade: "Road grade",
      gradeHint: "0 is flat. Below 0 is downhill.",
      position: "Riding position",
      positions: { upright: "Upright", lean: "Leaning in", tuck: "Tucked" },
      load: "What the bike is doing",
      health: "Battery condition",
      healths: {
        healthy: { name: "Healthy", sub: "Good cells, clean plugs" },
        worn: { name: "Worn or cold", sub: "About three times the resistance" },
        damaged: { name: "Corroded plug", sub: "About eight times the resistance" },
      },
      never: "never",
      tiles: {
        in5: "after 5 seconds", to30: "0–30 mph", launch: "launch", atTop: "power at top speed", sagTop: "sag at top speed", unladen: "no-load speed",
        asked: "current asked for", given: "current allowed", under: "volts under load", spare: "room above cutoff", heat: "heat in the battery", launchNm: "launch torque",
        full: "full", empty: "empty", draw: "current you use", perRow: "per row", time: "ride time", charge: "charge time",
      },
      why: {
        stalled: { title: "It won't move.", body: "The hill and weight need about {need} N. This setup makes {have} N." },
        limiter: { title: "The speed limit setting is holding it.", body: "With it off, these parts would reach about {free} mph. Check your local rules before you change it." },
        voltage: { title: "Voltage is the ceiling.", body: "At {top} mph the motor's own voltage uses up what the battery has. More current only adds heat. A higher-voltage pack or a faster motor adds speed." },
        power: { title: "The battery current limit is the ceiling.", body: "At {top} mph the air and tires want more watts than the limit allows. The battery, its board, the plugs and the wires all have to handle any increase." },
        torque: { title: "The phase current limit is the ceiling.", body: "It runs out of push at {top} mph before it runs out of voltage." },
        floor: "It was still speeding up when the model stopped at 90 seconds, so read that as a minimum.",
      },
      limit: {
        ok: { title: "Within its limits", body: "This load takes {asked} A. The battery holds {under} V, which is {spare} V above the cutoff, so the motor keeps pulling." },
        capped: { title: "Held by the battery limit", body: "{watts} W needs about {asked} A, and the limit allows {limit} A. The bike feels soft, with no error code. It's a setting, not a fault." },
        trips: { title: "The bike cuts out", body: "The battery drops {lost} V to {under} V, under the {cutoff} V cutoff. The controller stops while there's still charge left. People buy a new battery for this fault. Check the plugs and the pack's resistance first." },
        starved: { title: "The battery can't supply it", body: "This pack can't give {watts} W at any setting. That points to the cells, the leads or a plug, not a number to tune." },
      },
      notes: {
        packs: "This can't tell you if a pack is safe to build, charge or ride. Cell matching, board limits, fuses and wire sizes come from the maker. Range in miles depends on you and the weather.",
        speed: "A hypothetical model: full throttle from a stop, no pedaling, one 85% efficiency, no wind, heat or field weakening. Use it to see how the numbers relate, never as a promise for your bike or a reason to raise a limit.",
      },
    },
    math: {
      title: "The math",
      packs: [
        { what: "Voltage: cells in series x 3.6 V", sum: "13 x 3.6 = 46.8 V", note: "Sold as a 48 V pack." },
        { what: "Capacity: cells in parallel x cell Ah", sum: "4 x 3.5 = 14 Ah", note: "More rows means less strain on each cell." },
        { what: "Energy: volts x amp-hours", sum: "46.8 x 14 = 655 Wh", note: "This number sets range." },
        { what: "Range: watt-hours / watt-hours per mile", sum: "655 / 20 = 33 mi", note: "Hard riding can use twice as much per mile." },
      ],
      speed: [
        { what: "Wheel rpm: volts x KV (hub motor)", sum: "48 x 8 = 384 rpm", note: "With no load. A rider and wind bring it down." },
        { what: "Speed: rpm x tire inches x 3.14 / 1,056", sum: "384 x 26 x 3.14 / 1,056 = 30 mph", note: "A smaller tire is slower at the same rpm." },
        { what: "Power: volts x battery amps", sum: "48 x 20 = 960 W", note: "What leaves the pack, before losses." },
      ],
      limits: [
        { what: "Power: volts x battery amps", sum: "52 x 20 = 1,040 W", note: "The battery limit caps this." },
        { what: "Phase amps: power / motor volts", sum: "1,040 / 20 = 52 A", note: "At low speed the motor sees more amps than the pack." },
        { what: "Heat: amps x amps x resistance", sum: "2x the amps = 4x the heat", note: "Why a small bump in amps can cook a motor." },
        { what: "Sag: amps x pack resistance", sum: "20 x 0.1 = 2 V lost", note: "A tired pack has more resistance and sags more." },
      ],
    },
    doors: {
      garage: {
        title: "Garage",
        body: "Build your e-bike in 3D. Swap parts, tune it, then ride it.",
        cta: "Enter the garage",
      },
      lab: {
        title: "Lab",
        body: "See how volts, amps and packs really work, with live graphs.",
        cta: "Open the lab",
      },
      rideTitle: "Ride your build",
      rideBody: "Pick a map. Your saved bike loads with it.",
      look: "Live 3D view. Drag sideways to look around.",
      rideCta: "Ride now",
      friendsCta: "Multiplayer",
      savedTitle: "Saved builds",
    },
    builder: {
      tab: "Builder",
      title: "Mythic builder",
      doorBody: "Ride well, earn blueprints and build the biggest parts in the game.",
      doorCta: "Open the builder",
      leave: "Leave builder",
      kinds: { motor: "motor", controller: "controller", battery: "battery" },
      groups: { motor: "Motors", controller: "Controllers", battery: "Batteries" },
      specs: { power: "Power", weight: "Weight", phase: "Phase", battery: "Battery", rated: "Rated to", volts: "Voltage", capacity: "Capacity", cells: "Cells" },
      prints: "Blueprints",
      coins: "Coins",
      pick: "Pick a part",
      build: "Build it",
      building: "Building it now.",
      yours: "Mythic built",
      built: "Built. It's in your garage now.",
      owned: "You own this one.",
      ownedShort: "Owned",
      toGarage: "Fit it in the garage",
      shortBefore: "You still need ",
      shortPrints: " more blueprints",
      shortAnd: " and ",
      shortCoins: " more coins",
      ready: "You have everything. Build it when you're ready.",
      earnTitle: "Earn blueprints",
      earn: {
        boss: "Beat today's boss",
        road: "Finish all of Big Basin Way without leaving your lane",
        laps: "Win a 5-lap race",
        drag: "Beat a drag opponent with a gear score of 2,600 or more",
        streak: "Finish every daily goal 7 days in a row",
        badge: "Turn a game badge red (Mythic), once per badge",
      },
      capBefore: "Road, race and drag blueprints today: ",
      note: "The boss, streaks and badges come on top of the daily limit. Blueprints are never sold and don't come with membership. These parts only exist in the game.",
      boss: {
        title: "Today's boss",
        names: ["Eclipse", "Havoc", "Glacier", "Voltage", "Midas", "Phantom", "Inferno"],
        bodyBefore: "Waiting at the ",
        bodyAfter: ", or pick a harder track. The first win today pays 3 to 5 blueprints, and a win rolls better loot.",
        prints: " blueprints",
        pick: "Harder tracks pay more blueprints and better loot.",
        cta: "Race the boss",
        beaten: "Beaten. A new boss shows up tomorrow.",
        toggle: "Race today's boss",
        here: " vs you. Finish first to win blueprints.",
        hereDrag: " is in the other lane. Win to get 3 blueprints.",
        won: "Boss beaten! ",
        beat: "You beat the boss, one on one.",
        lost: "The boss got you this time.",
      },
      toast: " blueprints",
      toastOne: " blueprint",
    },
    garage: {
      press: "Press the suspension",
      exit: "Leave garage",
      leaveLab: "Leave lab",
      soundOn: "Sound on",
      soundOff: "Sound off",
      tabsLabel: "Garage tabs",
      tabs: { build: "Build", tuning: "Tune", mods: "Mods" },
      toLab: "Lab",
      ride: "Ride it",
      vitals: "Live numbers",
      top: "Top speed",
      range: "Range",
      time: "Ride time",
      peak: "Peak power",
      price: "Parts, estimated",
      torque: "Launch torque",
      launch: "Launch time",
      fitted: "Fitted",
      wontFit: "Controller can't take this voltage",
      badgeTail: " to check",
      railBuild: "Bike parts",
      railTune: "Tuning areas",
      railMods: "Mods",
      alertTail: "See why",
      priceNote:
        "Estimates only. The low end covers second-hand parts, sales and private suppliers. The high end is close to public listings from ",
      bays: {
        frame: "Frame",
        motor: "Motor",
        controller: "Controller",
        battery: "Battery",
        wheels: "Wheels",
        brakes: "Brakes",
        suspension: "Suspension",
        looks: "Looks",
        skins: "Skins",
        rider: "Rider",
        saves: "Saves",
        numbers: "Numbers",
        about: "About",
        chain: "Chain",
        tires: "Tires",
        bars: "Handlebar",
        safety: "Safety",
      },
      same: "same",
      modLevel: "Level",
      modIncludes: "Included",
      modCost: "Cost",
      stock: "Stock",
      safetyEmpty: "No mods fitted. Pick one to see what it risks.",
      settingTitle: "Setting",
    },
    /** Keyed by lab id, which is why these are objects rather than an array. */
    items: {
      limits: {
        label: "Current limits",
        name: "Why the bike quits early",
        blurb: "Two current ceilings and a cutoff, and which symptom each one causes.",
      },
      speed: {
        label: "Hypothetical speed",
        name: "Top speed your parts allow",
        blurb: "Top speed, the speed after five seconds, and the limit you actually hit.",
      },
      packs: {
        label: "Pack numbers",
        name: "What 13S4P and 48V mean",
        blurb:
          "Series and parallel, the volts and watt-hours they add up to, and what each one is for.",
      },
      build: {
        label: "Build a bike",
        name: "Kit, pack and legs",
        blurb:
          "Range in miles, hours in the saddle, top speed and a rough parts bill, from a kit list and how you actually ride.",
      },
      tuning: {
        label: "Tune",
        name: "Dial in the bike you have",
        blurb: "Suspension, chain, tire pressure, handlebar height, controller and battery settings. Nothing to buy.",
      },
      mods: {
        label: "Mods and safety",
        name: "Bolt-ons for speed and power",
        blurb: "Fairings, wheel discs, a front motor and more, each with its safety warning.",
      },
    },
    limits: {
      h2: "Turn a knob into a symptom",
      body:
        "Each setting above is one of the causes the troubleshooter looks for. If the lab showed what your bike does, you've already narrowed it down. The two flows below start from there.",
      ctaPrimary: "Diagnose a tuning fault",
      ctaGhost: "Diagnose a connection fault",
      sceneLabel: "Two ceilings, one shared pack",
      disclaimer: [
        "This covers programmable controllers like FarDriver and similar units, set up from a phone app or a cable.",
        "They all work the same way; only the menu names differ.",
        "Nothing here replaces your maker's ratings. Wire, fuse and connector sizes come from those ratings, never from a model like this.",
      ],
      /**
       * The panel's own wording. Figures stay out of these strings and are put back
       * by the component, because a leaf containing `{watts}` would never match the
       * text a rider actually taps on.
       */
      panel: {
        chip: "teaching model",
        body:
          "Move the limits and watch which problem you get. Real settings, simple physics. This helps you understand how the numbers relate. Don't use it to choose a fuse. The pack sizes run **10S to 32S** - **36V to 120V** - with up to **200A** from the battery and **300A** at the phases. A commuter bike and a 120V drive use the same model.",
        loads: {
          flat: "Flat, max assist",
          hill: "Steady climb",
          grade: "Steep climb from a stop",
          moto: "E-moto launch",
          hyper: "Wide open",
        },
        packs: {
          tight: "Big pack, short leads",
          healthy: "Healthy commuter",
          worn: "Worn / cold",
          damaged: "Corroded / damaged",
        },
        sizeLabel: "Pack size",
        sizeHint:
          "The sizes riders actually call a pack by, not every cell count. 48V is 13S, 52V is 14S, 72V is 20S, 120V is 32S.",
        battLabel: "Battery current limit",
        battHint:
          "How much the battery may give. Sets total power, connector heat and range. Most commuter bikes sit under 40A; an e-moto or a 120V build is the reason this goes to 200.",
        phaseLabel: "Phase current limit",
        phaseHint:
          "How much the motor windings see. Sets how hard it pulls from a stop, and motor heat. It never adds watts the battery can't give.",
        cutoffLabel: "Cutoff per cell",
        /** The readout beside the slider: `V · 36.4` + this. */
        cutoffUnitTail: "V pack",
        cutoffHint:
          "Go below the safe floor for your cells and you're damaging the battery, not protecting it.",
        chartAria: "Pack voltage under load against the configured cutoff",
        chartCutoff: "cutoff",
        chartStops: "controller stops pulling here",
        chartBattery: "battery limit",
        chartPhase: "phase limit",
        chartCapMiddle: "A cap · ",
        chartCapTail: "A asked",
        chartTorqueTail: "A torque ceiling",
        chartBarsLead: "bars 0–",
        chartBarsTail: "A",
        chartStarvedTail: "A · the pack can't supply that power",
        cutoffWord: "at the cutoff",
        cutoffTripped: "TRIPPED",
        cutoffSpare: "spare voltage",
        cutoffAssist: "assist stops here",
        lostWord: "lost in the battery",
        lostNoteTail: "W of heat, inside the battery",
        ceilingWord: "pack ceiling",
        ceilingNoteBefore: "volts × ",
        ceilingNoteMiddle: "A, vs ",
        ceilingNoteAfter: "W asked",
        pullWord: "pull",
        pullViolent: "violent",
        pullStrong: "strong",
        pullGentle: "gentle",
        pullNote: "set by the phase limit",
        usableWord: "room above cutoff",
        usableNote: "on a full charge, under this load",
        /** One-line verdict shown at the top of the outputs. */
        verdictTripped: "This load pulls the pack down to {sag} V, under the {cutoff} V cutoff. The bike shuts off.",
        verdictOk: "On a full charge, this load pulls the pack down to {sag} V. That leaves {margin} V before the {cutoff} V cutoff.",
        verdictStarved: "The pack can't supply enough power for this load.",
        /** Bike presets: quick-start configurations for common bikes. */
        presetsLabel: "Start from an example",
        presetsNote: "Pick one to load its typical settings, then adjust.",
        presets: {
          surron: "48V e-moto",
          talaria: "52V e-moto",
          commuter48: "48V commuter",
          commuter52: "52V commuter",
          custom72: "72V custom build",
        },
        usableLocked: "locked out, not empty",
        tripsLead: "People buy a battery for this fault. ",
        tripsF1: "W off a ",
        tripsF2: "V pack wants about ",
        tripsF3: "A. The battery gives ",
        tripsF4: "A and the voltage drops ",
        tripsF5: "V - down to ",
        tripsF6: "V, under the ",
        tripsF7: "V cutoff. The controller stops pulling while the cells still hold most of their charge. Switch off, wait two minutes, and the voltage climbs back toward ",
        tripsF8: "V: the \"empty\" reading was never about charge.",
        starvedF1: "And at ",
        starvedF2: "milliohms this pack can't hand over ",
        starvedF3: "W at ",
        starvedF4: "V at all - the most any setting can pull is about ",
        starvedF5: "A, because past that point the pack loses more volts than it gains amps. That is the battery, the leads or a connection, not a number to tune.",
        /** The branch shown when the pack *can* supply the watts and only the cutoff is the problem. */
        tripsAlt:
          "Two fixes: lower the cutoff only if the cells and the protection board allow it, or cut the current that causes the drop. If neither is possible, the resistance is the problem, not the controller's setting.",
        cappedLead: "This is a setting, not a fault. ",
        cappedF1: "W at ",
        cappedF2: "S wants about ",
        cappedF3: "A, and the battery limit allows ",
        cappedF4: "A, so the output just stops there: no code, no warning, no bar dropping - a ceiling. The bike feels soft on this hill and fine on the flat. Raising the number is a whole-system decision: the battery, its protection board, the connectors, the wire size, the motor and the controller's cooling all have to cope with it, and the weakest one sets the limit.",
        okLead: "Nothing is wrong here. ",
        okF1: "The battery holds ",
        okF2: "V against a ",
        okF3: "V floor while it gives the ",
        okF4: "A this load wants, so the assist stays on. That's what a setup within its limits looks like. If a real bike does otherwise, the difference is resistance or settings, and both can be measured.",
        footnoteLead: "Left out on purpose:",
        footnote: [
          "Each request is a rough power figure, and the current comes from it and the pack voltage, so a real hill that slows the wheel changes the numbers again.",
          "The resistance is one lumped figure standing in for the cells, the leads and the connectors, fixed for the whole ride with no change for temperature or charge level.",
          "There's no protection-board current limit and no cell imbalance, and the heat figures are proportional, not measured.",
          "Fuse and wire sizes come from the maker's ratings and the battery's own protection board, never from a slider.",
        ],
      },
    },
    speed: {
      h2: "When the model isn't the bike",
      body:
        "If a real bike is slower than its parts suggest, something is holding it back that this model doesn't include: voltage dropping under load, a limit set lower than you think, a connector adding resistance, or a motor easing off to protect itself. Those are faults, and the flows below start from there.",
      ctaPrimary: "Diagnose a tuning fault",
      ctaGhost: "Diagnose a range collapse",
      /** The speed lab's own drawing: the grip, not a gauge. */
      sceneLabel: "A twist grip rolled open, and the rush that follows",
      factorsTitle: "What moves the number most",
      factors: [
        "Pack voltage and KV - together they set the top speed on flat ground.",
        "Battery current limit - the watt ceiling, and what a hill actually runs into.",
        "Phase current limit - how hard it pulls away from a stop.",
        "Tire size - a taller tire covers more ground per turn of the motor.",
        "Weight and how you sit - what the air and the hill charge you for.",
      ],
      disclaimer: [
        "Nothing here replaces your maker's ratings.",
        "Wire, fuse and connector sizes come from those ratings.",
        "The battery's own protection board decides what it will give, and a model like this can't see either one.",
      ],
      panel: {
        h2: "What this setup would do",
        chip: "hypothetical model",
        body:
          "Enter the parts and it works out the top speed, the speed after five seconds, and the time to 30 mph, then shows which limit you hit. It shows why one change helps and another does nothing.",
        groups: {
          controller: "Controller",
          motor: "Motor",
          battery: "Battery",
          rolling: "Tires and weight",
          road: "Air and road",
        },
        layouts: { dd: "Direct-drive hub", geared: "Geared hub", mid: "Mid-drive" },
        tires: { road: "Road slick", city: "City", gravel: "Gravel", knobby: "Knobby", fat: "Fat" },
        positions: { upright: "Upright", lean: "Leaning in", tuck: "Tucked" },
        packStates: { full: "Full", mid: "Mid-ride", low: "Low" },
        limiters: { "0": "Off", "20": "20 mph", "25": "25 mph", "28": "28 mph" },
        topWord: "top speed",
        topStalled: "0",
        cantLaunch: "can't launch",
        onFlat: "on the flat",
        after5Word: "speed after 5 s",
        fromStandstill: "from a standstill",
        zero30Word: "0–30 mph",
        neverReaches: "never",
        noTime: "-",
        topsOutBefore: "tops out at ",
        topsOutAfter: " mph",
        batteryLabel: "Battery current limit",
        batteryHint:
          "Sets total power. With the pack voltage, this is your watt limit. Most commuter kits sit under 40A; the slider reaches 200A because e-moto and 120V builds do.",
        phaseLabel: "Phase current limit",
        phaseHint:
          "How much the motor windings see. Sets how hard it pulls from a stop, and how much heat they carry. Reaches 300A for e-moto controllers; a hub motor never needs that.",
        limiterHint: "What the controller is told to stop at. Off means no limit is set.",
        layoutHint: "A typical shape for that layout on a 48V pack. Edit it to match yours.",
        kvLabel: "KV",
        kvHint: "No-load motor speed per volt. Higher KV spins faster and pulls softer; lower KV is the opposite.",
        ratioLabel: "Gear ratio",
        ratioHint: "Motor turns per wheel turn. A direct-drive hub is 1:1; geared hubs and mid-drives step it down.",
        windingLabel: "Winding resistance",
        windingHint: "Per phase. It makes loaded speed lower than no-load speed.",
        seriesLabel: "Cells in series",
        seriesHint: "The size a pack is sold as: 36V is 10S, 48V is 13S, 52V is 14S, 120V is 32S. Voltage is what top speed is made of.",
        packStateHint: "How full the pack is. The same bike is slower on a half-empty pack.",
        packOhmLabel: "Pack internal resistance",
        packOhmHint:
          "A healthy pack is a few hundredths of an ohm, and a pack built for 200A is lower still. A cold, worn or badly connected one gives up volts under load.",
        tireLabel: "Tire outer diameter",
        tireHint:
          "Measure the inflated tire, not the wheel's name. A 26-inch wheel is usually nearer 26.5 with the tire on.",
        tirePickHint: "Rolling resistance. Knobby and fat tires cost real speed.",
        weightLabel: "Bike + rider + gear",
        weightHint: "Everything the motor has to move. Matters most on hills and off the line.",
        positionHint: "How much of you the wind gets to push on.",
        gradeLabel: "Road grade",
        gradeHint: "0 is flat. Negative is downhill, where gravity does the work.",
        resetCta: "Reset to a 48V hub build",
        timeTitle: "Speed against time",
        timeAriaBefore: "Speed against time, reaching ",
        timeAriaAfter: " mph",
        mphWord: "mph",
        mark5Before: "5 s · ",
        mark5After: " mph",
        sWord: "s",
        zeroWord: "0 s",
        stalledPlot: "no motion to plot",
        forceTitle: "Push available against push required",
        forceAriaBefore: "Push available against push required, by speed. Top speed ",
        forceAriaAfter: " mph.",
        nWord: "N",
        zeroAxis: "0",
        legend: {
          phase: "phase limit",
          battery: "battery limit",
          voltage: "voltage headroom",
          road: "what the road asks for",
        },
        peakWord: "peak launch",
        peakNote: "ignores wheel and motor spin-up",
        powerWord: "power at top speed",
        powerNote: "mechanical, at the wheel",
        sagWord: "pack sag at top speed",
        sagNoteBefore: "of ",
        sagNoteAfter: " V at rest",
        unladenWord: "no-load speed",
        unladenNote: "what KV and voltage give with no load",
        stalledLead: "This combination won't move. ",
        stalledF1: "The hill and the weight ask for about ",
        stalledF2: " N before the bike has moved at all, and this setup can only make ",
        stalledF3: " N. Lower the hill or the weight, or accept that a bike this heavy needs a bigger motor and a battery that can feed it.",
        limiterLead: "The controller's speed limit is what's holding this. ",
        limiterF1: "With the limiter off, the same parts would run about ",
        limiterF2: " mph. A limit is only a setting, but whether you may ride at that speed depends on your local rules.",
        voltageLead: "The motor's own voltage is the ceiling. ",
        voltageF1: "At about ",
        voltageF2: " mph the motor's own voltage has used up everything the battery can add, so more current won't push it faster. This is the usual limit on flat ground: a higher pack voltage or a faster-winding motor buys speed, and a bigger current number mostly buys heat.",
        powerLead: "The battery current limit is the ceiling. ",
        powerF1: "The battery can give about ",
        powerF2: " V at the limit you set, and the air and tires are asking for more than that at this speed. More phase current won't fix it. The watts have to come from the battery, and the battery, its board, the connectors and the cables all have to cope with whatever you ask for.",
        phaseLead: "The phase current limit is the ceiling. ",
        phaseBody:
          "There isn't enough current in the windings to push past what the air and the tires are asking for at this speed. It still pulls hard from a standstill, but it runs out of push before it runs out of voltage.",
        neverLead: "It never reaches 30 mph",
        neverBody: " - it settles at ",
        neverTail: ", so there is no 0–30 time to give.",
        openBody:
          "It was still accelerating when the model stopped at 90 seconds, so treat ",
        openTail: " as a floor.",
        footnote:
          "What's left out, on purpose: full throttle from a stop with no pedaling, one overall 85% efficiency, no wheel or motor spin-up, no wind, no temperature, no field weakening (the extra push some controllers add at speed), no heat-based power cut, and a controller that fades the assist over the last mile per hour before its limit. The voltage line is pack voltage minus the motor's own voltage and the winding's drop. Treat the numbers as a rough shape. Don't use them as a prediction for your bike or a reason to raise a limit. Sizes come from the maker's ratings and the battery's own protection board.",
      },
    },
    packs: {
      h2: "Why the same watts behave differently",
      body:
        "A 48V pack and a 52V pack can hold the same energy and still ride differently. The one with more volts needs less current for the same power, so less of it is lost as heat on the way. That difference is what the current-limits lab shows as sag, and what a worn pack turns into a cutoff that trips too early.",
      ctaPrimary: "Diagnose a range collapse",
      ctaGhost: "Diagnose a charging fault",
      sceneLabel: "A pack taken down too far",
      disclaimer: [
        "Nothing on this page is a build plan.",
        "If a pack has failed cells or a faulty board, it is replaced or recycled, never opened and repaired.",
      ],
      panel: {
        h2: "Reading the numbers on a pack label",
        chip: "label arithmetic",
        body:
          "13S4P means 13 cells in series and 4 in parallel. Series stacks volts, parallel stacks capacity. Build the pack the label describes and the numbers come out of the drawing, not out of a guess.",
        chems: { liion: "Li-ion", lifepo4: "LiFePO4", sla: "Lead-acid" },
        units: { liion: "cell", lifepo4: "cell", sla: "12V block" },
        unitsPlural: { liion: "cells", lifepo4: "cells", sla: "12V blocks" },
        tails: {
          liion:
            "Li-ion stores the most energy for the weight, and its protection board is what decides where the top and bottom actually are.",
          lifepo4:
            "LiFePO4 is heavier for the same watt-hours and holds a flatter voltage line, so its state-of-charge estimate is often wrong.",
          sla: "Lead-acid wants charging after every ride. Left discharged, the plates sulfate and the capacity does not come back.",
        },
        seriesLabel: "Units in series",
        seriesHintBefore: "Each ",
        seriesHintAfter:
          " in a chain adds its voltage. This number sets the bike's \"48V\" or \"52V\", and the ladder ends at the 32S pack sold as 120V.",
        parallelLabel: "Rows in parallel",
        parallelHint:
          "Same cells side by side: voltage stays put, capacity grows and the current splits across the rows.",
        ahLabelBefore: "Capacity per ",
        ahHint: "Read it off the cell or block label. It's yours to fill in, and I'm not recommending a value.",
        drawLabel: "Average draw on your rides",
        drawHint:
          "Assist level, wind, tires, hills and your weight all move this. Use a typical ride, not the steepest one.",
        chargerLabel: "Charger output",
        chargerHint:
          "From the charger's own label. A charger that isn't matched to the pack is a fire problem, not a speed problem.",
        ariaBefore: "A ",
        ariaMiddle: "by ",
        ariaGrid: "grid of ",
        ariaUnits: "units at ",
        ariaVolts: "volts and ",
        ariaAh: "amp hours",
        chartSeriesLead: "series → ",
        chartSeriesEq: "=",
        chartSeriesUnit: "S",
        chartParallelLead: "↓ parallel:",
        chartRow: "row",
        chartRows: "rows",
        chartShare: "share",
        chartEach: "each",
        markers: { cutoff: "cutoff", nominal: "nominal", full: "full" },
        nameWord: "pack name",
        nameLabel: "what the label says",
        nominalWord: "nominal",
        nominalNote: "the \"48V\" or \"52V\" name",
        capacityWord: "capacity",
        capacityNote: "amp-hours at nominal volts",
        energyWord: "energy",
        energyNote: "volts × amp-hours",
        drawWord: "at your draw",
        drawNote: "watt-hours ÷ your average watts",
        chargeWord: "charge time",
        chargeNote: "the last stretch slows down",
        readbackLead: "Reading it back. ",
        readbackF1: "in series is ",
        readbackF2: "nominal, and ",
        readbackF3: "of",
        readbackF4: "is",
        readbackF5: ", so the pack is",
        readbackF6: "- the figure that decides how far you get. Volts set what the motor can do with them; amp-hours set how long it can keep doing it. Your",
        readbackF7: "average draw is",
        readbackF8: "out of that pack, split",
        readbackF9: "per row.",
        footnote:
          "This can't tell you whether a pack is safe to build, charge or keep riding. Cell matching, the protection board's current limit, fuse and wire sizes, connector ratings and balance leads are a builder's job and the maker's numbers, not arithmetic. Range in miles is missing too, because it depends on the rider and the weather more than the label. The build lab turns those watt-hours into miles.",
      },
    },
    build: {
      h2: "Where the miles come from",
      body:
        "The pack lab stops at watt-hours. Here they become distance, on the throttle and with your legs resting: the same 500Wh is about 15 miles above 25 mph. Cost is here too, because a build that gets you 12 miles and one that gets you 40 are not the same purchase.",
      ctaPrimary: "Diagnose a range collapse",
      ctaGhost: "See what the parts would do",
      sceneLabel: "A pack emptying itself along a ride",
      /**
       * The chooser card shows the wrench, not the pack: a build is assembled with
       * tools, and this is the one drawing on the site that says so.
       */
      workLabel: "Both hands on a socket on the axle nut, one stroke and back",
      disclaimer: [
        "Every number is an estimate from a teaching model, and the prices are typical street prices, not quotes.",
        "The shop's own rates are on the service page.",
        "No build on this page is a recommendation to skip a fuse, a connector rating or your maker's numbers.",
      ],
      panel: {
        h2: "Build a bike, get the numbers",
        chip: "estimate, not a quote",
        retiredFrameBefore: "This saved build used the ",
        retiredFrameAfter:
          " frame. That frame is no longer offered, so the bike now uses the Dirt / e-moto frame. Your other saved parts are kept, and your saved build is not overwritten until you save.",
        frameColorLockLabel: "Frame color",
        frameColorLocked: "More finishes for the frame, fork and body.",
        frameColorLockedCta: "See membership",
        looks: {
          title: "Looks",
          note: "These change how the bike looks, never its numbers.",
          /** Read out after a locked finish, where the eye sees a gold lock. */
          memberTail: "members only",
          unlockOne: "Unlock with membership",
          codeLabel: "Membership code",
          codeCta: "Unlock",
          codeBusy: "Checking…",
          codeWrong: "That code doesn't work. Check it against your email or account page.",
          codeFailed: "I couldn't check that code. Try again in a minute.",
          unlockTitle: "Looks and skins come with a gold membership",
          unlockNote: "You get a code when you join. It opens every color, finish and skin.",
          unlockCta: "See membership",
          labels: {
            lightId: "Headlight",
            lensId: "Lens color",
            plateId: "Front fork plate",
            plateDesignId: "Plate design",
            seatId: "Seat cover",
            caseId: "Battery case",
            brakeId: "Brakes",
            valvingId: "Suspension setup",
            frameFinishId: "Frame finish",
            wheelFinishId: "Rim and spoke finish",
            rimColorId: "Rim color",
            spokeColorId: "Spoke color",
            rearShockId: "Rear shock",
            sprocketColorId: "Sprocket color",
            chainColorId: "Chain color",
            barColorId: "Handlebar color",
            gripColorId: "Grip color",
            frontFenderColorId: "Front fender color",
            rearFenderColorId: "Rear fender color",
            panelColorId: "Side panel color",
            pegColorId: "Peg and pedal color",
          },
          setups: "One-tap setups",
          /** Shown when the finishes on the bike match no one-tap setup. */
          custom: "Your own mix",
          setupsHint: "Sets the frame, rims and spokes together.",
          hints: {
            lightId: "The ride lights the road with the light you pick here. With no headlight, night rides get very dark.",
            lensId: "The lens color is also the color of the beam in the ride.",
            plateId: "The plate bolts to the fork, around the light.",
            plateDesignId: "Printed designs go on whichever plate you picked.",
            seatId: "A slip-on cover over the stock seat.",
            caseId: "Black or carbon fiber.",
            brakeId: "Stronger brakes stop the bike harder in the ride. That is a game setting, not a measured stopping distance, and brakes are not in the parts cost yet.",
            valvingId: "Plush soaks up hard landings. Race firms the bike up and holds a tighter line on dirt. These are game settings, not measured figures.",
            frameFinishId: "Chrome, matte black and carbon fiber replace the frame color.",
            wheelFinishId: "Goes on the rims and spokes of both wheels.",
            rimColorId: "",
            spokeColorId: "",
            rearShockId: "Changes how the back end takes landings in the ride. A game setting, not a measured figure.",
            sprocketColorId: "",
            chainColorId: "",
            barColorId: "",
            gripColorId: "",
            frontFenderColorId: "",
            rearFenderColorId: "",
            pegColorId: "",
            panelColorId: "The plastics that come off for weight: side panels, tank cover and fork guards.",
          },
        },
        /** Bigger motors, controllers and batteries: earned by playing, never sold for money. Goals are in `src/config/parts.ts`. */
        unlock: {
          note: "You can plan with this part for free. To ride it in the game, earn it: win it at the junkyard or finish enough city goals.",
          mythic: "This is a mythic part. You can plan with it for free, but the only way to own one is to build it from blueprints.",
          mythicCta: "Open the builder",
          progress: "City goals finished",
          goals: "city goals. Jobs, parts brought to the junkyard and daily challenges all count.",
          rideNote: "Locked parts ride as starter parts: up to 1,000 W and 48 V.",
        },
        /** Trying something on without owning it. */
        preview: {
          cta: "Preview",
          on: "Previewing",
          barBefore: "Previewing ",
          and: " and ",
          more: " more",
          barAfter: ". It won't be on your ride.",
          stop: "Stop preview",
          tip: "Double-tap or hold a part to change it.",
        },
        packRows: {
          volts: "Voltage",
          ampHours: "Capacity",
          energy: "Energy",
          hint: "Grayed-out sizes charge higher than the controller you picked is rated for.",
        },
        /** Frame skins, coins and coin packs. Prices are in `src/config/coins.ts`. */
        chassis: {
          label: "Frame",
          good: "Good at",
          weak: "Gives up",
          hint: "What a frame does is a game setting, not a measured figure. It changes the ride, not the numbers on this page.",
          locked: "Try it on here for free. To ride it, unlock it with coins you pick up in the ride. Bought coins don't count.",
          unlockBefore: "Unlock for ",
          unlockAfter: " coins",
          haveBefore: "You have ",
          haveAfter: " earned coins.",
          shortBefore: "You need ",
          shortAfter: " more earned coins.",
        },
        skins: {
          title: "Skins and coins",
          balance: "Your coins",
          note: "Skins change how the bike looks, never how it rides. Win them in loot spins, or open them all with a membership code. Coins don't buy them.",
          coinsWord: "coins",
          owned: "Yours",
          wear: "Use this skin",
          wearing: "On your bike",
          unlockBefore: "Unlock for ",
          shortBefore: "You need ",
          shortAfter: " more coins.",
          failed: "That didn't go through. Try again in a minute.",
          packsTitle: "Buy coins",
          packsNote: "One-time payment through Stripe. Bought coins stay with your Google account. They have no cash value, and all they buy is battery recharges in this game. They don't unlock skins or frames.",
          signIn: "Sign in with Google to buy coins",
          closed: "Coin packs aren't on sale yet. You can still earn coins in the city.",
          opening: "Opening checkout…",
          thanks: "Thanks! Your coins are in.",
          pending: "Your payment went through but the coins aren't showing yet. Reload in a minute.",
          unlimited: "Unlimited",
        },
        /** Printed as `prices as of <date>`, with the date from `src/data/builds.ts`. */
        asOfBefore: "prices as of ",
        body:
          "Pick a motor, a controller, a pack, a tire and a fork, then say how you ride. It works out how far one charge takes you at the speed you actually hold, how long that is in the saddle, how fast the build would go, and roughly what the parts cost.",
        rigTitle: "The bike those parts make",
        deck: {
          label: "Build summary",
          pack: "pack",
          motor: "motor rating",
          controller: "controller",
          peak: "peak power",
          peakNote: "what the limits allow",
          mid: "mid drive",
          hub: "hub motor",
          phase: "phase",
        },
        share: {
          cta: "Share this build",
          title: "Share this build",
          note: "Anyone who opens this link gets this exact build: the same parts, pack and settings.",
          linkLabel: "Build link",
          copyCta: "Copy link",
          copied: "Link copied.",
          failed: "Copy failed. Select the link and copy it.",
          nativeCta: "Share…",
          closeCta: "Close share dialog",
          loaded: "Shared build loaded",
        },
        rigLabel:
          "Side view of the build: the wheel is the tire you picked, the pack is the battery, the motor carries the motor finish, the controller sits under the seat, and the fork carries the travel you picked.",
        garage: {
          bikeLoading: "Loading…",
          bikeFailed: "The bike didn't load. Refresh the page to try again.",
          steps: { loosen: "Loosening", remove: "Removing", scan: "Scanning", fit: "Fitting", lock: "Locked in" },
          parts: {
            motor: "Motor",
            controller: "Controller",
            battery: "Battery",
            sprocket: "Rear sprocket",
            tires: "Tires",
            light: "Headlight",
            bars: "Handlebar",
            plate: "Front plate",
            seat: "Seat cover",
            brakes: "Brakes",
            suspension: "Suspension",
            shock: "Rear shock",
            frame: "Frame",
            paint: "Finish",
          },
        },
        legend: {
          frame: "frame",
          motor: "motor",
          pack: "pack",
          suspension: "suspension",
          controller: "controller",
          tire: "tire",
        },
        groups: {
          motor: "Motor",
          power: "Controller and battery",
          rolling: "Wheels and brakes",
          battery: "Pack capacity",
          ride: "How you ride it",
          money: "Budget",
        },
        pickers: {
          motor: "Motor",
          controller: "Controller",
          pack: "Pack voltage",
          battery: "Battery pack",
          tire: "Wheel and tire",
          suspension: "Suspension",
          sprocket: "Rear sprocket",
        },
        gearRatioBefore: "total reduction ",
        sprocketStockNote:
          "The pairing the maker advertises the top speed against. Nothing here is changed until you move off it.",
        sprocketHint:
          "A bigger rear sprocket is a lower gear: the same motor revs buy more pull at the wheel and less speed, and the range figure moves because the bike is holding a different cruise. A smaller one does the opposite. It changes no power, no current and no volts, only where the motor sits in its own rev band.",
        sprocketNoChain:
          "A hub motor turns the wheel with the motor itself, so there is no rear sprocket here to re-size. Even a geared hub keeps its reduction sealed inside the shell, where it is not a part you choose. This picker appears on mid-drives, which are the builds with a chain you can actually change.",
        motorWoundBefore: "wound for ",
        motorWoundTail: "V",
        ctrlBattBefore: "controller ",
        ctrlBattMiddle: "A from the pack, ",
        ctrlBattTail: "A at the windings",
        ctrlVoltBefore: "rated to ",
        ctrlVoltTail: "V",
        ctrlApp: "programmable from an app",
        ctrlHint:
          "The box sets what the motor is allowed to draw, so it decides the current limits and the top the pack can be charged to. Hub kits are priced bare; a mid-drive is listed with the controller it arrives bolted to.",
        packUsableBefore: "usable ",
        packUsableTail: "Wh",
        tireDiaBefore: "measured ",
        tireWide: " wide",
        tireCrrBefore: " · rolling drag ",
        suspTravelBefore: "travel ",
        suspTravelTail: " mm",
        suspHint:
          "Travel moves the picture, the weight and the price. It is not in the range model. Extra suspension on a commuting bike costs watts, and nobody has measured yours.",
        partsWeighBefore: "The parts on this list weigh about ",
        partsWeighTail: " lb before you stand on it, so a lower number here is a lighter rider than the bike.",
        kitHint:
          "Common motors and the generics the bench sees most, priced bare. A mid-drive is listed with its own stock box, because that is how it is sold and what most people end up programming.",
        kitLimiterBefore: " · speed limit set to ",
        kitLimiterTail: " mph",
        kitNoLimiter: "no speed limit set",
        tread: {
          label: "Tire tread",
          hint: "Tread changes grip in the ride. The smoother the tire, the further you can lean and the tighter you turn on dry road.",
          title: "Grip in the ride",
          dry: "Dry road",
          wet: "Wet road",
          loose: "Dirt and sand",
          leanBefore: "Leans up to ",
          leanMiddle: "° dry, ",
          leanAfter: "° in the rain.",
          note: "Game settings, next to the best tread on each surface.",
        },
        wheelHint:
          "The wheel's name, not the tire's measured diameter. A taller tire covers more ground per motor turn, so the same motor is faster on 29-inch wheels than on a fat 20.",
        seriesHint:
          "Nominal volts, the same 3.6V cells the pack lab counts. A motor wound for 48V does not become a 96V build because the picker moved. The warning says so when that happens.",
        batteryListedTail: ", the price off the listing",
        batteryQuoteTail: ", quoted by the builder, so this is the per-watt-hour estimate",
        batteryHint:
          "The packs shops actually sell for these frames. Naming one sets the cell count and the capacity to what is printed on the case. Move either drag afterwards and it becomes a ladder pack again, because a listing price only applies to the pack as sold.",

        ahLabel: "Pack capacity",
        ahUnit: "Ah",
        ahHint:
          "Amp-hours decide how far; volts decide how fast. Watt-hours are the product of the two, and the usable part of them is what the range is made of.",
        whWord: "usable",
        cruiseLabel: "Cruising speed",
        cruiseHint:
          "The speed you hold on your route, not the top the bike can reach. Above about 20 mph most extra watts go into pushing air, and the range falls off a cliff.",
        weightLabel: "Rider + bike + gear",
        weightHint: "Everything the motor has to move. Matters most on hills and stop-start streets.",
        budgetLabel: "Your budget",
        budgetHint:
          "The parts list gets compared against it. Going over is fine. It tells you which part to buy second.",
        resetCta: "Reset to a 48V commuter",
        tiles: {
          range: "range",
          rangeNote: "one charge, at your cruise",
          /**
           * The range figure used to be one of four, chosen by how hard you pedaled. It is a
           * single worst-case number now, so the tile carries a short tag rather than a
           * paragraph, and the full sentence lives in the assumptions list below.
           */
          throttleOnlyNote: "throttle only, legs resting",
          top: "top speed",
          topNote: "flat ground, mid-ride volts",
          time: "ride time",
          timeNoteBefore: "at about ",
          timeNoteAfter: " mph",
          cost: "parts",
          costNote: "typical street prices",
        },
        milesUnit: "mi",
        speedUnit: "mph",
        hoursUnit: "h",
        dollarsUnit: "$",
        whMiUnit: "Wh/mi",
        wattsWord: "cruise watts",
        wattsAll: "all from the pack",
        ampsWord: "current at cruise",
        ampsSag: "V sag",
        energyWord: "pack energy",
        costTitle: "The parts list",
        costTotal: "total",
        costBudgetBefore: "budget ",
        costOver: "over budget by ",
        costUnder: "under budget by ",
        costEven: "exactly your budget",
        verdictLead: "Here is what that adds up to. ",
        verdictF1: "spends about ",
        verdictF2: "holding ",
        verdictF3: " mph, so the ",
        verdictF4: "you can reach on one charge is roughly ",
        verdictF5: "miles - about ",
        verdictF6:
          "hours in the saddle. Top speed on the flat comes out near ",
        verdictTail: " mph.",
        reasonLimiterBefore: " The controller's own ",
        reasonLimiterTail: " mph limit is what stops it there.",
        reasonVoltage: " It runs out of voltage before it runs out of current, which is the usual ceiling on flat ground: more amps will not make it faster.",
        reasonPower: " The pack's current limit is the ceiling, so the watts have to come from volts or a bigger battery.",
        reasonTorque: " The windings run out of push first, so it is the phase limit rather than the battery holding it.",
        issues: {
          voltageLead: "Wrong pack for this kit. ",
          voltageBody:
            "Those windings are matched to a narrower voltage range than the pack you picked, so the figures above describe a different bike than the one you would order. Change the pack or the kit, then read them again.",
          voltageFig: "kit is wound for",
          voltageFig2: "you picked",
          overvoltageLead: "That pack charges past this controller. ",
          overvoltageBody:
            "A controller's voltage rating is tested against a full charge, not the name printed on the pack. Past that ceiling the parts inside are beyond what anyone rated them for, and controllers die that way.",
          overvoltageFig: "controller rated to",
          overvoltageFig2: "full charge reaches",
          lightLead: "That weight is the machine, not the machine and the rider. ",
          lightBody:
            "The figure is used exactly as typed, so the range and the ride time below are optimistic. A bike has to move itself and you, and this was fed less than the parts alone weigh.",
          lightFig: "parts alone weigh",
          lightFig2: "you typed",
          tireLead: "That tire is too big for this frame. ",
          tireBody: "It would rub the frame or fork. Pick a smaller wheel.",
          tireFig: "tire is",
          tireFig2: "frame clears",
          hotLead: "This controller can overheat that motor. ",
          hotBody: "It can feed the motor several times its continuous rating. Turn the current limit down, or pick a bigger motor.",
          hotFig: "controller can send",
          hotFig2: "motor is rated for",
          roughLead: "Past this the model stops being a good guess. ",
          roughBody:
            "Everything here assumes an upright commuter: seated, a modest frontal area, tires meant for roads. A machine that genuinely holds 30 mph and above is ridden differently, on different tires, with the air doing most of the work. Read the numbers as the shape of the trade-off, not a prediction of your speedometer.",
          roughFig: "modeled as a commuter to about",
          starvedLead: "The current limit says no. ",
          starvedBody:
            "Holding that speed asks for more out of the pack than the controller is set to give. In real life the bike reaches it slowly or not at all, and the last stretch of every hill is where you find out.",
          starvedFig: "cruise wants",
          starvedFig2: "controller set to",
          clampedLead: "That cruise is past this build. ",
          clampedBody:
            "The figures are plotted at the speed it can actually hold. Cruising at top speed is also the most expensive way to spend a charge. The wind takes almost everything above 20 mph.",
          clampedFig: "asked for",
          clampedFig2: "plotted at",
          footnoteLead: "What is left out, on purpose:",
          footnote: [
            "Wind, hills, stop-start traffic, tire pressure, a cold pack giving up capacity, and the last 15% of a charge the board will not let you have.",
            "Prices are rounded street prices from the date on the chip and move with sales and shipping.",
            "Every range figure here is throttle-only with your legs resting, which is the worst case a maker's claim usually leaves out. Add assist and the real number is higher.",
            "Treat every figure as a range, never as a reason to size a fuse or a cable from a slider.",
          ],
        },
      },
    },
    tuning: {
      h2: "Free speed, before you buy a part",
      body: "Everything here is a setting: suspension clicks, chain, tire pressure, handlebar height, the controller and the battery. It changes the bike you built, so you feel it in the ride.",
      ctaPrimary: "Diagnose a controller fault",
      ctaGhost: "See how the limits are set",
      disclaimer: [
        "The sizes of these gains are game figures. The direction of each one is real.",
        "On a real bike, use the numbers in your own manual and the pressure printed on your tire.",
      ],
      panel: {
        presets: "Quick setups",
        custom: "Your own setup",
        clicks: "clicks",
        feelTitle: "In the ride",
        gainTitle: "Against stock",
        feel: { landing: "Survives hard landings", soak: "Soaks up bumps", hold: "Turns on dirt", chain: "Power through the chain", loose: "Grip on dirt and wet", lean: "How far it leans", turn: "How fast it turns" },
        lube: "Chain oil",
        noChainShort: "No chain",
        noChain: "This motor sits inside the wheel, so there is no drive chain to tune. Pick a mid drive in Build to use these.",
        limited: "Limited to",
        unlimited: "No speed limit",
        off: "Off",
        chargedTo: "Charged to",
        ratingNote: "Nothing here goes past the current your controller is rated for.",
        reset: "Back to stock",
        applies: "Your tune is on the bike. Build and the ride use it.",
        appliesStock: "Changes save to your bike. Build and the ride use them.",
      },
    },
    mods: {
      h2: "Bolt-ons for speed and power",
      body: "Extra hardware on top of the parts you picked. It goes on the bike you built, so the numbers, the 3D bike and the ride all change with it.",
      ctaPrimary: "Diagnose a controller fault",
      ctaGhost: "See how the limits are set",
      sceneLabel: "Your bike in the garage with its mods fitted",
      disclaimer: [
        "What each mod gives is a game figure, not a dyno test.",
        "Prices show only where there was a listing to go by. The rest have none yet.",
        "The warnings are real. Check your maker's ratings and your local rules before you build any of this.",
      ],
      applies: "Your mods are on the bike. Build and the ride use them.",
      appliesNone: "Mods save to your bike. Build and the ride use them.",
      worth: "What it adds",
      allTitle: "All your mods together",
      cost: "Mods, estimated",
      noPrice: "No price yet",
      gearBefore: "Rides from gear score ",
      gearNote: "You can fit it here now. The ride uses it from gear score ",
      gearHave: "You have ",
      fittedTail: "fitted",
      reset: "Take all mods off",
      cautionPrefix: "Careful:",
      dangerPrefix: "Danger:",
      safetyBody: "Every mod has a downside. Read these before you copy one on a real bike.",
    },
    /** The contextual booking CTA at the bottom of each lab. */
    bookingCta: {
      title: "Now you know what you need",
      body: "You've explored the {lab} simulation and seen what your setup can do. If you want the same on your real bike, book a repair and I'll set it up.",
      bookBtn: "Book a repair",
      moreLabsBtn: "See more simulations",
    },
    /** The shareable result card that appears inside a lab after interaction. */
    resultCard: {
      screenshotHint: "Screenshot to share",
    },
  },
  passes: {
    h1: "Membership",
    lead: "Finding out what's wrong is always free. Membership shows you how to fix it: teardowns, test readings, and a mechanic to ask.",
    noticeLead: "Cancel anytime.",
    noticeBody:
      "Billed by Stripe. 10% off the visit fee on a monthly plan and 15% on a yearly plan, plus email replies on your own diagnosis.",
    /** Shown only when the deployment has no Stripe keys, so no button is dead. */
    notReadyLead: "Checkout isn't open yet.",
    notReadyBody:
      "No card can be charged right now. The free diagnosis works as usual.",
    successTitle: "Welcome aboard. Your membership is active.",
    successBody:
      "Every paid guide on this browser just unlocked. **Thank you for backing the bench.** You can manage or cancel any time from your account.",
    canceledTitle: "Checkout canceled.",
    canceledBody: "Nothing was charged. You can start again whenever you want.",
    confirming: "Confirming the payment with Stripe…",
    opening: "Opening checkout…",
    failedTitle: "That did not complete.",
    failedBody:
      "Stripe did not confirm a payment, so nothing has been charged. Try again, or email me and I'll look at it.",
    memberTitle: "Thank you for being a member.",
    /** Used instead of `memberTitle` when Google has told us a first name. */
    memberHello: "Thank you, {name}.",
    memberPlan: "{plan} member",
    memberBody:
      "I run this alone, so every member counts. **Your support keeps the bench running** and the new guides coming. Everything below is yours.",
    /** `{off}` is 10% or 15%, by plan. */
    memberPerks: [
      { title: "Every paid guide", body: "Teardowns, test readings and pinouts, all open.", to: "/library" },
      { title: "{off} off the visit fee", body: "Taken off when I come to you.", to: "/service" },
      { title: "A mechanic to ask", body: "Email replies on your own diagnosis.", to: "/diagnose" },
      { title: "Your stamp card", body: "Every repair moves you closer to a reward.", to: "/stamps" },
      { title: "Every look and skin", body: "Your code is on your account page.", to: "/account" },
      { title: "A head start in the game", body: "Free recharges and stronger power-ups.", to: "/labs" },
    ],
    memberOffAny: "Money",
    yourPlan: "Your plan",
    plansTitle: "Pick a plan",
    plansTitleMember: "The plans",
    manageCta: "Manage membership",
    tiers: [
      {
        name: "Free",
        price: "$0",
        tone: "var(--cyan)",
        line: "Everything that tells you what is wrong.",
        includes: [
          "Every problem and every check",
          "Ranked causes, with the reason",
          "Parts lists and what to check before ordering",
          "A printable checklist",
          "One five-stamp trial card",
        ],
        exclude: [
          "Connector pinouts and test points",
          "Teardown order and bolt sequence",
        ],
        cta: "Diagnose for free",
      },
      {
        name: "Monthly",
        price: "$12 / month",
        tone: "var(--volt)",
        line: "The guides, the visit-fee discount, and a person to ask.",
        includes: [
          "Every paid teardown, now and later",
          "A code for every look and skin in the garage",
          "Test readings and connector pinouts",
          "10% off the visit fee on any mobile repair",
          "Fresh five-stamp card every six months",
          "Email replies on your own diagnosis",
        ],
        exclude: [],
        cta: "Start monthly",
      },
      {
        name: "Yearly",
        price: "$99 / year",
        tone: "var(--violet)",
        line: "Saves $45 a year over paying monthly.",
        includes: [
          "Everything in the monthly plan",
          "3.75 months free over the year",
          "15% off the visit fee on any mobile repair",
          "Two six-month cards; card 2 starts with a free stamp",
          "Email replies on your own diagnosis",
        ],
        exclude: [],
        cta: "Start yearly",
      },
    ],
    /** Rendered before an excluded line. */
    notWord: "Not:",
    premiumTitle: "Procedures that need a membership",
    premiumEmpty:
      "None written yet. The first ones come with the teardown guides that need real measurements to be worth following.",
    whyTitle: "Why some guides cost money",
    whyBody:
      "The free half is what makes the paid half worth trusting. The paid ones are the jobs where one wrong step ruins a part, so the numbers and the order have to be right.",
    /** Kept so an older published overlay still has a home for this leaf. */
    clearUnlockCta: "Clear the dev unlock on this device",
    sceneLabel: "Planetary gear stage",
    /** Under the tier cards, where the price is last seen. */
    smallPrint:
      "Stripe handles the card and the receipt. Cancel from Account; access runs to the end of the period you paid for.",
  },

  stamps: {
    title: "Your stamp card",
    lead: "Every repair moves you around the card. The shop adds each stamp, and the rewards unlock at 2, 4 and 5.",
    previewKicker: "Collect stamps. Unlock bench rewards.",
    previewTitle: "A stamp card that lives on your phone",
    previewBody:
      "Save a bike or sign in to open your card. Free accounts get one five-stamp trial; monthly and yearly members get fresh cards while their membership runs.",
    previewCta: "Open my stamp card",
    previewNote: "No app, no QR scanner and no Apple Wallet. Your code works on the website.",
    accountCta: "Back to account",
    /** /stamps is a detour off both pages that link it, so the pair both read as a way back. */
    membershipCta: "Back to membership",
    /*
     * The membership page's copy of the card. `cardNotes` restate, in buying terms, the card
     * counts `passes.tiers[].includes` already lists beside each price: change a plan's card
     * length there and these lines go stale on the page that explains what the card pays out.
     */
    previewLadderTitle: "Which card each plan gets",
    previewLadderLead: "Same three unlocks, different amounts. The plan picks the ladder, not the card.",
    /** Nothing to open yet, so the button promises a start rather than a card. Both go to /stamps. */
    previewCtaNew: "Get a stamp card",
    /** The interactive preview card on /passes. */
    previewTabsLabel: "Preview each plan's card",
    previewStampHint: "Tap the card to stamp it",
    previewStampBtn: "Add a stamp",
    previewCardDone: "Card complete. Every reward unlocked.",
    previewCardReset: "Fresh card. Tap to stamp again.",
    previewLocked: "Locked",
    previewUnlocked: "Unlocked",
    previewSavedNote: "This browser has a code, or a sign-in that carries one, so the card opens straight away.",
    previewNewNote: "No code here yet. The card page opens with the ways to get one.",
    cardNotes: {
      free: "One five-stamp trial card.",
      monthly: "A fresh five-stamp card every six months.",
      yearly: "Two six-month cards; card 2 starts with a free stamp.",
    },
    /*
     * /stamps is reached from the membership page and from the account page, and now from
     * nowhere else - the nav tab is gone. These two lines say which of the two the reader is
     * standing on, and that the page they came from is one tap behind them.
     */
    fromPassesBody:
      "You came from the membership page. Your plan sets this card's ladder. The card itself is open to everyone, free plan included.",
    arrivedBody: "The card lives on this page and your code opens it. Back out to your account or to the membership plans.",
    /** The card block's own heading: the page h1 is already `title`, and repeating it read as a bug. */
    currentCardTitle: "The card the bench stamps",
    tryTitle: "Try one",
    tryBody: "A sample card. Tap it to see what each repair unlocks.",
    tiers: {
      free: "Free card",
      monthly: "Monthly card",
      yearly: "Yearly card",
    },
    statuses: {
      active: "In progress",
      frozen: "Frozen",
      completed: "Complete",
      expired: "Expired",
    },
    cardLabel: "Card",
    codeLabel: "Stamp-card code",
    copyCode: "Copy code",
    copiedCode: "Code copied",
    copyFailed: "Could not copy. Select the code instead.",
    stamp: "Stamp",
    boost: "Free boost",
    reward: "Reward",
    progress: "{stamps} of {max} stamps",
    nextReward: "Next unlock: {reward}",
    activeBody: "Show this code at the bench. The shop stamps it after each repair.",
    frozenBody: "Your membership has lapsed, so the card and its expiry clock are paused. Renew to pick up where you left off.",
    completedBody: "Every slot is stamped. Your earned rewards stay available until this card expires.",
    expiredBody: "This card has expired. An active membership opens the next card automatically.",
    freeExpiredBody: "This free trial has ended. It does not renew.",
    freeCompletedBody: "Your free trial is complete. Earned rewards stay available until the trial expires.",
    expiresOn: "Card expires",
    paidThrough: "Membership paid through",
    boostNote: "Yearly card 2 starts with one free stamp.",
    rewardsTitle: "Reward wallet",
    rewardsLead: "Rewards are confirmed by the shop at the bench. Parts are extra on free labor.",
    noRewards: "No rewards yet. Stamp 2 unlocks the first one.",
    rewardStatuses: {
      available: "Ready",
      used: "Used",
      expired: "Expired",
    },
    earnedOn: "Earned {date}",
    usedOn: "Used {date}",
    rewardExpiresOn: "Expires {date}",
    ladderTitle: "Fixed reward ladder",
    ladderLead: "Each card earns the same three rewards for its tier. There is nothing to choose and no reward expires early.",
    rulesTitle: "Good to know",
    rules: [
      "Parts are extra on free-labor rewards.",
      "A stamp reward cancels labor. The membership discount lowers the visit fee. A job can use both.",
      "The shop adds stamps and confirms rewards from its private panel.",
    ],
    historyTitle: "Card history",
    historyEmpty: "No card activity yet.",
    events: {
      stamp: "Stamp added",
      boost: "Free boost stamp",
      reward: "Reward confirmed",
      freeze: "Card frozen",
      resume: "Card resumed",
      card: "Card completed",
      expired: "Card expired",
    },
    loading: "Loading your stamp card…",
    retry: "Try again",
    emptyTitle: "Open a stamp card",
    emptyBody:
      "A card starts when you save a bike or sign in with Google. Either way you end up with a six-character code, and that code is what the bench stamps.",
    saveBikeCta: "Save a bike",
    signInCta: "Sign in with Google",
    /*
     * Someone can arrive here with a code written on a job slip and no saved bike on this
     * phone. The box hands that code to the same lookup the message dock uses, so there is
     * one way in rather than a second half-remembered one.
     */
    useCodeTitle: "Already have a code?",
    useCodeBody: "Type the six characters from the bench and this page loads that card.",
    useCodeCta: "Open that card",
    useCodeBusy: "Opening…",
    /** Kept beside the free card's own ladder so the page cannot imply a plan is needed. */
    emptyFreeNote: "No membership needed for a card. A plan changes the ladder, not whether you have one.",
    /*
     * Two programs on two different bill lines, which is the thing a reader cannot infer from
     * either page alone: the ladder cancels labour and the membership lowers the visit fee, so
     * neither one cancels the other. This sentence has to keep agreeing with the second entry of
     * `rules` above, because `/passes` is where someone decides what the card is worth.
     */
    previewStackNote: "Stamp rewards cancel labor and the membership discount lowers the visit fee, so one job can use both.",
    rewards: {
      free: {
        two: "5% off labor",
        four: "20 minutes free labor",
        five: "$5 off the visit fee",
      },
      monthly: {
        two: "8% off labor",
        four: "30 minutes free labor",
        five: "Visit fee waived up to $10",
      },
      yearly: {
        two: "10% off labor",
        four: "45 minutes free labor",
        five: "Visit fee waived up to $10",
      },
    },
    ownerTab: "Stamp cards",
    owner: {
      title: "Stamp cards",
      lead: "Enter the customer's six-character code. Add a stamp after the repair, then confirm the reward they are using.",
      codeLabel: "Customer code",
      codePlaceholder: "ABC123",
      loadCta: "Load card",
      loading: "Loading…",
      reloadCta: "Reload",
      noCardTitle: "No card loaded",
      noCardBody: "A customer code opens their card here. The customer sees the same stamps and rewards on the Stamp card page.",
      emailLabel: "Customer email",
      noEmail: "No email on this card",
      revLabel: "Revision",
      addStampCta: "Add one stamp",
      adding: "Adding stamp…",
      stampDone: "Stamp added.",
      rewardCta: "Confirm reward",
      rewarding: "Confirming…",
      rewardDone: "Reward confirmed.",
      confirmReward: "Confirm {reward} for {code}? This marks the reward used.",
      rewardsTitle: "Available rewards",
      noRewards: "No rewards are ready to confirm.",
      historyTitle: "Recent activity",
      inactiveNote: "This card cannot take a stamp right now.",
      fullNote: "This card is full.",
      loadError: "Could not load that card.",
    },
  },

  inventory: {
    title: "Inventory",
    garage: "Back to garage",
    lead: "Pick an item to see it up close. Keep it or cash it in.",
    stage: "Picked item",
    slots: "Your items",
    coins: "Coins",
    worth: "Items worth",
    count: "Items",
    empty: "Nothing here yet. Win a race or bring a lost part to the junkyard, and what you keep shows up here.",
    ride: "Go ride",
    kinds: { all: "All", motor: "Motors", controller: "Controllers", battery: "Batteries", frame: "Frames", skin: "Skins" },
    battery: " V battery",
    controller: " A controller",
    frame: " frame",
    skin: " skin",
    inUse: "On your bike",
    worthEach: "Worth ",
    sellsFor: "Sells for ",
    noSale: "Can't be sold",
    sellOne: "Sell for ",
    worthRow: "Worth",
    sellRow: "Sells for",
    noSaleWhy: "Built from blueprints or bought with paid coins",
    quick: "Quick sell",
    quickHint: "Tap the items you want to sell.",
    pickLow: "Pick low rarity",
    cancel: "Cancel",
    sell: "Sell",
    items: { one: " item", many: " items" },
    forCoins: " for ",
    sold: "Sold for ",
    note: "Selling pays a fifth of what an item is worth, the same as salvage. Your EXP stays, but gear score and net worth go down.",
    synced: "Kept with your Google account, on every device.",
    local: "Kept on this device only.",
    signIn: "Sign in with Google to keep it",
  },

  friends: {
    title: "Friends",
    lead: "Add riders you know, compare gear scores and invite them to a race.",
    loading: "Loading your friends…",
    signedOut: "Your friends list is saved to your free Google account.",
    signIn: "Sign in with Google",
    share: "Share my friend link",
    shareText: "Add me on Amp Workshop",
    linkNote: "Anyone you send it to can add you.",
    renew: "New link",
    renewed: "Done. Your old link no longer works.",
    copied: "Link copied. Send it to a friend.",
    copyFailed: "Couldn't copy the link. Try again.",
    empty: "No friends yet. Send your link to someone you ride with.",
    top: "top speed",
    noRides: "No rides yet",
    remove: "Remove",
    removeSure: "Remove for good?",
    invite: "Invite",
    invited: "Invited",
    inviteNote: "They'll see it when they open Friends. It lasts 15 minutes.",
    invitesYou: "wants to race on",
    join: "Join",
    maps: { city: "Neon City", course: "the dirt race", drag: "the coast drag strip", mountain: "Big Basin Way", circuit: "the race circuit", serpent: "the Serpent circuit", needle: "the Needle circuit" },
    addBefore: "Add ",
    addAfter: " as a friend? You'll see each other's rider cards.",
    addSignIn: "Sign in to add this rider as a friend.",
    add: "Add friend",
    notNow: "Not now",
    close: "Close",
    errors: {
      gone: "That friend link no longer works. Ask them for a new one.",
      self: "That's your own link. Send it to a friend.",
      full: "One of you already has 50 friends, which is the most.",
      slow: "Too many changes. Try again in a while.",
      off: "Friends aren't available right now. Try again later.",
    },
  },

  ranking: {
    h1: "Leaderboard",
    lead: "Coins earned, plus what your parts and skins are worth.",
    yours: "Your net worth",
    nextTail: " coins to the next rank",
    top: "Top rank reached",
    cta: "Go earn more",
    board: "Standings",
    you: "You",
    how: "How it adds up",
    earned: "Coins earned, not spent",
    owned: "Parts and skins you've unlocked",
    howBody: "Coins you bought don't count.",
    levels: ["Starter", "Rider", "Builder", "Tuner", "Pro", "Legend", "Icon"],
    under: "Under ",
    up: "+",
    ladder: "Net worth ranks",
    rank: "Your rank",
    of: " of ",
    topSpeed: "Top speed",
    wheelie: "Longest wheelie",
    air: "Longest jump",
    lap: "Best race lap",
    dailies: "Daily goals done",
    none: "Not yet",
    showMore: "Show 20 more",
    showLess: "Show fewer",
    boardEmpty: "You're not on this one yet.",
    badgesTitle: "Badges",
    pickBoard: "Pick a leaderboard",
    groups: { all: "Overall", tricks: "Tricks", races: "Races" } as Record<string, string>,
    /** Button names for the boards. */
    boards: {
      worth: "Net worth",
      level: "Level",
      gear: "Gear score",
      topMph: "Top speed",
      wheelieFt: "Wheelie",
      stoppieFt: "Stoppie",
      scrapeFt: "Fender scrape",
      pegS: "Peg scrape",
      airS: "Air time",
      lapS: "Dirt race lap",
      circuitS: "Circuit lap",
      serpentS: "Serpent lap",
      needleS: "Needle lap",
      dragS: "Quarter mile",
      climbPct: "Big Basin Way",
      climbS: "Big Basin Way time",
      wins: "Races won",
      miles: "Miles ridden",
      races: "Races finished",
      dailies: "Daily goals",
      jobs: "Deliveries",
      parts: "Parts turned in",
    } as Record<string, string>,
    hub: {
      title: "Your rider",
      showCard: "Show your card",
      badges: "Badges",
      badgesAll: "See every achievement",
      howShort: "How levels work",
      edit: "Change your card",
      levelUp: "Level up!",
      rules: [
        "Unlocking parts, skins and frames gives EXP. So do collecting hardware, badges, races, deliveries, daily goals and miles.",
        "Gear score adds up the parts on the bike you ride. Parts you're only trying on don't count. ",
        "Levels, gear score, ranks and badges share seven colors. Red is extremely hard to reach. Black with a rainbow is as far as it goes.",
        "Gear score counts the motors, controllers, batteries and frames you've collected, not what's on the bike. Your best of each kind counts most. Looks, skins and colors never count.",
        "Gear score is your bike as it stands: top speed, pull, torque, brakes, tires and weight. Racers are matched to it, so a quicker bike gets quicker racers.",
      ],
      rollBefore: "Each level adds a 1% chance of a second loot roll, up to 50%. Yours is ",
      rollAfter: "% right now.",
    },
    profile: {
      level: "Level",
      exp: "EXP",
      maxed: "Top level",
      rides: "Rides at ",
      gear: "Gear score",
      rank: "Rank",
      worth: "Net worth",
      member: "Member",
      none: "Not yet",
      locked: "Not earned yet",
      noBadges: "No badges yet. Go for a ride to earn one.",
      badgeDone: "Every tier earned.",
      lockedShort: "Locked",
      done: "Done",
      toNext: " so far. Next: ",
      firstNext: "First one at ",
      nextColor: "Next color at ",
      color: "Color",
      top: "Top ",
      show: { all: "All", open: "Unlocked", locked: "Locked" },
      bestSoFar: "So far:",
      theirBest: "Their best:",
      tiers: ["Common", "Uncommon", "Rare", "Epic", "Legendary", "Mythic", "Maxed"],
      stats: { topMph: "Top speed", wheelieFt: "Longest wheelie", wins: "Races won", miles: "Miles" } as Record<string, string>,
      badges: {
        wheelie: { name: "One wheel", what: "Longest wheelie in one go." },
        stoppie: { name: "Nose stand", what: "Longest stoppie in one go." },
        peg: { name: "Peg dragger", what: "Longest peg scrape in one corner." },
        sparks: { name: "Spark plug", what: "Longest rear fender scrape in one go." },
        air: { name: "Hang time", what: "Longest jump." },
        speed: { name: "Flat out", what: "Highest speed. The drag strip and sandbox don't count." },
        dirt: { name: "Mud runner", what: "Quickest dirt race lap." },
        circuit: { name: "Apex hunter", what: "Quickest circuit lap." },
        strip: { name: "Quarter king", what: "Quickest quarter mile on the drag strip. Half mile runs count too." },
        climb: { name: "Redwood", what: "How much of Big Basin Way you ride in one go. The last two tiers are for finishing it fast." },
        wins: { name: "Front runner", what: "Races won." },
        miles: { name: "Long hauler", what: "Miles ridden, all together." },
        daily: { name: "Every day", what: "Daily goals finished." },
        courier: { name: "Courier", what: "Deliveries made in the city." },
        scrap: { name: "Scrapper", what: "Found parts turned in at the junkyard." },
        gear: { name: "Full build", what: "Points for the hardware you've collected." },
      } as Record<string, { name: string; what: string }>,
    },
    /** Earned around the site, outside the game. */
    deeds: {
      h1: "Achievements",
      lead: "Medals from the ride game, one-off challenges, and things to do around the site. Point at a game medal, or tap it, to see all seven tiers.",
      game: "In the game",
      feats: "Challenges",
      site: "Around the site",
      tiers: "tiers reached",
      all: "All",
      total: "badges collected",
      rare: "red or black",
      unlocked: "Achievement unlocked",
      more: " more",
      done: "Unlocked",
      note: "Challenges and site achievements are kept on this device. Each one gives EXP, except membership.",
      list: {
        map: { name: "On the map", what: "Tap the quote map to get a price for your spot." },
        card: { name: "That's me", what: "Give your rider card a name and a picture." },
        build: { name: "First build", what: "Change a part on your bike in the garage." },
        tour: { name: "Shop tour", what: "Visit 8 different pages." },
        faults: { name: "Fault finder", what: "Open 5 different faults in the symptoms library." },
        days3: { name: "Back again", what: "Visit on 3 different days." },
        labs: { name: "Lab coat", what: "Open all 6 tools in the garage and the lab." },
        night: { name: "Night shift", what: "Visit between midnight and 5 am." },
        days7: { name: "Regular", what: "Visit on 7 different days." },
        skins: { name: "Collector", what: "Put 5 different skins on your bike." },
        egg: { name: "Easter egg", what: "Find a joke hidden somewhere on the site." },
        days30: { name: "Part of the crew", what: "Visit on 30 different days." },
        member: { name: "Club member", what: "Join the membership. Thank you!" },
        days100: { name: "Hundred days", what: "Visit on 100 different days." },
        days365: { name: "Whole year", what: "Visit on 365 different days." },
        cooked: { name: "Overcooked", what: "Burn out on the start line until the tire is too hot." },
        empty: { name: "Running on empty", what: "Ride the battery flat in the city." },
        stock: { name: "Stock hero", what: "Win a race on the motor every bike starts with." },
        rain: { name: "Rain master", what: "Win on the race circuit in the rain." },
        redhot: { name: "Red hot", what: "Finish a lap race with the brakes fading." },
        warm: { name: "Warmed up", what: "Get a burnout into the green, then win that drag race." },
        eyes: { name: "Rider's view", what: "Win a race without leaving the first person camera." },
        onewheel: { name: "Show off", what: "Cross the drag strip finish on the back wheel." },
        photo: { name: "Photo finish", what: "Win a drag race by less than a tenth of a second." },
        streak: { name: "Hat trick", what: "Win three races in a row without leaving the map." },
        comeback: { name: "Last to first", what: "Be last when the final lap starts, and win." },
        coast: { name: "No brakes", what: "Finish a circuit race without touching the brakes." },
        clean: { name: "Untouchable", what: "Win a 5-lap race without crashing." },
        dark: { name: "Lights out", what: "Get halfway up Big Basin Way at night with no headlight." },
        blind: { name: "Pure memory", what: "Ride all of Big Basin Way at night with no headlight." },
      } as Record<string, { name: string; what: string }>,
    },
    editor: {
      title: "Your rider card",
      lead: "Pick a name, a picture, a background and the badges you wear. Point at a badge to see what it's for.",
      name: "Name",
      pic: "Profile picture",
      initial: "Use my initial",
      upload: "Upload a photo",
      uploadBad: "That file couldn't be opened as a photo. Try a JPG or PNG.",
      pics: { racer: "Red racer", carbon: "Carbon frame", sunny: "Yellow frame", stunt: "Stunt bike", rotor: "Brake rotor", sprocket: "Sprocket", swingarm: "Swingarm", city: "City at night", circuit: "Circuit", mountain: "Mountain road", coast: "Coast road", dirt: "Dirt track" } as Record<string, string>,
      theme: "Background",
      themes: { steel: "Steel", volt: "Volt", ocean: "Ocean", ember: "Ember", aurora: "Aurora", sunset: "Sunset", neon: "Neon", gold: "Gold" } as Record<string, string>,
      memberNote: "The last four come with membership, with a moving outline.",
      worn: "Badges by your name (up to 3)",
      note: "Your name, picture and card stay on this device. Nobody else can see them.",
    },
    ride: { bonus: "Bonus roll! Your level paid off.", levelUp: "Level up! You're level ", boardClimb: "Leaderboard: Big Basin Way", boardStrip: "Leaderboard: quarter mile" },
  },
  account: {
    looksCodeLead: "Looks and skins code:",
    kicker: "Member area",
    h1: "Your account",
    lead:
      "Your membership, your saved bike and your stamp card. The status below is read live from Stripe each time you open this page.",
    stampJump: "Open my stamp card",
    /* ------------------------------------------------------------ the ride game */
    ride: {
      title: "Your ride stats",
      lead: "Your bests from the ride game. Sandbox speeds and the drag strip don't count.",
      topSpeed: "Top speed",
      wheelie: "Longest wheelie",
      air: "Longest jump",
      coins: "Coins earned",
      coinsNote: "Coins you picked up and haven't spent, on this device. Coins you bought aren't in this number.",
      none: "Nothing yet",
      cta: "See the leaderboard",
    },

    /* ------------------------------------------------------------ the state */
    statusKicker: "Membership",
    planMonthly: "Monthly",
    planYearly: "Yearly",
    /** What we can honestly call a subscription whose price is not one of ours. */
    planUnknown: "Membership",
    statusActive: "Active",
    statusTrialing: "Trialing",
    statusPastDue: "Payment needs attention",
    statusCanceled: "Canceled",
    statusUnpaid: "Unpaid",
    statusIncomplete: "Not finished",
    statusNone: "No membership",
    statusGift: "A gift from me",
    statusUnverified: "Active, last checked earlier",
    renewsOn: "Renews on",
    endsOn: "Access ends on",
    /**
     * Two leaves instead of one so "1 day left" is still English. The number beside them is
     * counted from the subscription's own period end, never from these strings.
     */
    daysLeftOne: "day left in this period",
    daysLeftMany: "days left in this period",
    renewsUnknown:
      "Stripe has not sent a renewal date for this subscription. Nothing changed on your account. Press Check again in a moment.",
    unverifiedNote:
      "Stripe could not be reached for this read, so what you see is what the site last confirmed. Your access stands, and the next check re-reads it.",
    cancelsBody: "You keep access until then. Nothing else is charged.",
    notConfiguredTitle: "Billing is not set up yet.",
    notConfiguredBody:
      "The Stripe keys have not been added to this deployment, so there is nothing to manage here.",

    /* ---------------------------------------------------------- running it */
    cancelCta: "Cancel at period end",
    /** Sits between the tap and the call, so the consequence is read before it happens. */
    cancelAsk:
      "This only stops the next payment. You keep everything above until it runs out, and one tap here puts it back.",
    cancelConfirmCta: "Yes, stop renewals",
    cancelKeepCta: "Never mind",
    resumeCta: "Restart renewals",
    resumeNote: "Renewals start again from the date above. This does not charge you today.",
    changeToMonthly: "Switch to monthly",
    changeToYearly: "Switch to yearly",
    changeNote: "A plan change is prorated on the next invoice, not charged today.",
    /** The recovery for a subscription the site cannot price-match - see `visitFeeDiscount`. */
    switchUnknownNote:
      "This subscription did not start at the join button, so the site cannot tell monthly from yearly. Picking one sets it to a known price; the change is prorated on the next invoice.",
    busy: "Working…",
    errorLead: "That did not work.",
    emailLead: "Receipts go to",
    stripeNote: "Card details and receipts are handled by Stripe. This page never sees a card number.",
    refreshCta: "Check again",
    savedNote: "Saved. Stripe has the change.",
    pastDueNote:
      "Stripe will retry the card. If it keeps failing, update the card from the receipt email or write to me.",

    /* -------------------------------------------------------- what it buys */
    welcomeTitle: "Welcome to the bench.",
    welcomeBody:
      "Every paid teardown, connector pinout and test reading on the site is open on this browser, and you can write to me about your own diagnosis and get an answer.",
    /**
     * These restate the two rates in `VISIT_FEE_DISCOUNT` (`src/config/benefits.ts`) in
     * words. Which line is shown is still decided by `visitFeeDiscount(plan)`, so a stale
     * number here misreports the size of the discount but cannot promise one the code
     * would not honour.
     */
    discountMonthly: "The visit fee is 10% lower on the monthly plan.",
    discountYearly: "The visit fee is 15% lower on the yearly plan.",
    discountUnknown:
      "No visit-fee discount is applied yet, because the site cannot match this subscription to one of its two plan prices. The paid guides are open either way.",

    /* ---------------------------------------------------- not a member here */
    signedOutTitle: "This browser is not a member browser yet.",
    signedOutBody:
      "The free half of the site works either way: the diagnosis, the labs, the stamp card. Paid on your phone or another computer? Sign in below and this page picks the membership back up.",
    signedInTitle: "Signed in, nothing running.",
    signedInBody:
      "Nothing is being billed and nothing is owed. Your saved bike, your stamp card and the free diagnosis are all still here.",
    endedTitle: "This membership has ended.",
    endedBody: "The paid guides are closed on this browser. The free diagnosis is unchanged.",
    joinCta: "See the membership",

    /* ------------------------------------------------- sign in from anywhere */
    googleCta: "Sign in with Google",
    googleNote:
      "The site asks Stripe whether that email has a running membership. Coins you buy and your ride stats are saved for your account, without storing the email itself beside them.",
    googleUnconfigured: "Sign-in with Google is not wired up on this deployment yet.",
    googleSignedInNote: "Signed in. This browser now has your membership.",
    googleNoMember:
      "There is no running membership for that account. Either the subscription lapsed, or the purchase was made with a different email.",
    googleRefused: "Google did not vouch for that sign-in, so nothing was opened.",
    googleBadState: "That sign-in link was stale. Try again.",
    googleError: "Sign-in is not configured on this deployment.",
    /** Rendered before the identity email - split so the address stays its own leaf. */
    signedInAsLead: "Signed in as",
    /** The buy-now block for a signed-in visitor without a running plan. */
    plansLead: "Start a membership on this browser:",
    plansNote:
      "Stripe opens in this tab and returns you to the membership page. Come back here to manage it after that.",
    signOutCta: "Sign out on this device",
    signOutNote:
      "Signing out only clears this browser. The membership itself lives with Stripe and can be signed back in from any device.",
    /** Opens Google's account picker: pick another account and the site re-checks Stripe for it. */
    switchAccountCta: "Switch account",
    browserKicker: "This browser",

    /* --------------------------------------------------------- your things */
    threadTitle: "Your bike, your card, your messages",
    rowBike: "Saved bike",
    bikeOn: "Saved on this device. The code is inside the messages button, and typing it on another computer brings the bike back.",
    bikeOff: "Nothing saved on this device yet. The labs keep your settings until you save them.",
    bikeCta: "Open the labs",
    rowCard: "Stamp card",
    stampNote: "The card has its own page and opens with the same code, on any device.",
    rowThread: "Messages with me",
    threadDockNote: "The thread is the button at the bottom of every page.",
    /** Only the noun lives here; the count comes from what this device actually holds. */
    replyNounOne: "unread reply",
    replyNounMany: "unread replies",
    threadChecking: "Looking for the saved bike that belongs to your email…",
    threadRestored: "Found it. Your saved bike and the thread are on this device now.",
    threadMissing: "No saved bike is linked to your email yet. Save one in the labs and it follows your sign-in.",
    threadStart: "Start a saved bike",
    threadLinkCta: "Link this device's saved bike to my email",
    threadLinked: "Linked. Your saved bike now follows your sign-in.",
    threadLinkError: "That link did not save. Your bike is still on this device. Try once more.",
    /** A lookup that never answered is not the same as a bike that was never linked. */
    threadLookupError:
      "That search did not finish. Nothing is wrong with your saved bike. Press Check again to look once more.",
    threadNote:
      "A saved bike belongs to a six-character code, not to a login. Linking it to your email is what lets a new device find it.",
    /* ------------------------------------------------------- loading, broken */
    loadingTitle: "Checking this browser.",
    loadingBody: "Asking Stripe what this browser is entitled to, and reading what is saved here.",
    brokenTitle: "This page could not read your membership.",
    brokenBody:
      "That is my server or Stripe being unreachable, not anything you did. Nothing on your account changed. The receipt email from Stripe has the same dates if you need them now.",
    retryCta: "Try again",

    /* ---------------------------------------------------- the two hand-drawn */
    welcomeTourCta: "Show me around",
    sceneMember: "The ride you're keeping on the road",
    sceneGuest: "Every pack starts with a free diagnosis",
  },

  /** The one-time walk-around after a purchase or a first sign-in. */
  tour: {
    /** `rich()` renders the *emphasis* markers. */
    step1Title: "The paid steps are open",
    step1Body: "Every teardown, connector pinout and test reading on the site is included now. Start from any symptom you're chasing.",
    step2Title: "This page runs the membership",
    step2Body: "Plan, renewal date, cancel at the end of a paid period, or switch monthly and yearly. It reads live from Stripe, so a change made anywhere shows up here.",
    step3Title: "You can write back",
    step3Body: "Reply to the welcome email with what you measured on your own bike and I'll answer. The visit fee is 10% lower on the monthly plan, 15% on yearly.",
    nextCta: "Next",
    doneCta: "Done",
    dismiss: "Skip the tour",
  },

  /** Video calls, custom jobs and sponsorships. Replies carry the price; none is printed here. */
  requests: {
    h1: "Work with the shop",
    lede: "Pick one and send the details. You get a price before you pay.",
    nextTitle: "What happens next",
    steps: ["You send the details. Asking is free.", "I read it myself and reply with a price.", "You say yes, and only then pay."],
    repairTitle: "Bike needs a repair visit?",
    repairCta: "Book one here",
    meta: "Book a video diagnosis call, ask for a custom e-bike build or modification, or propose a sponsorship with Amp Workshop. Send the details and get a price before you pay.",
    linkCta: "Video call, custom job or sponsorship",
    pickLabel: "What do you need?",
    logBefore: "Request: ",
    contactLabel: "Email or phone",
    contactPlaceholder: "Where I should reply",
    contactError: "Add an email address or a phone number I can reply to.",
    messageError: "Add a sentence or two about what you need.",
    sending: "Sending…",
    failed: "That didn't send. Check your connection and try again.",
    tooMany: "That's a lot of messages in an hour. Try again later.",
    sentTitle: "Sent. I've got it",
    perHour: " an hour",
    quoted: "Free quote",
    sceneBrand: "Your brand here",
    pay: {
      title: "Pay for your video call",
      body: "Use this once we've agreed on a time. Choose the number of hours on the next page.",
      cta: "Pay with Stripe",
      sending: "Opening Stripe…",
      doneTitle: "Your call is paid for",
      doneBody: "Thanks. I'll call you at the time we agreed.",
    },
    kinds: {
      video: {
        title: "Video diagnosis call",
        body: "Show me the bike on a call and I'll work through the fault with you, wherever you are.",
        next: "I'll reply with a time. You pay once we've agreed on it.",
        subjectLabel: "Bike or scooter",
        subjectPlaceholder: "Brand and model, if you know it",
        whenLabel: "Times that suit you",
        whenPlaceholder: "Weekday evenings, Pacific time",
        messageLabel: "What's it doing?",
        messagePlaceholder: "Cuts out on hills, error code on the display…",
        cta: "Request a call",
      },
      custom: {
        title: "Custom job",
        body: "A build, a conversion, a tune or a part that needs making to fit.",
        next: "I'll reply with whether it can be done safely, and a quote for parts and labor.",
        subjectLabel: "Starting point",
        subjectPlaceholder: "The bike or parts you already have",
        whenLabel: "Budget and deadline",
        whenPlaceholder: "Rough numbers are fine",
        messageLabel: "What do you want built?",
        messagePlaceholder: "Top speed, range, looks, how you'll ride it…",
        cta: "Ask for a quote",
      },
      sponsor: {
        title: "Sponsorship",
        body: "Put a product in front of riders on the site, in the game or in a video.",
        next: "I'll reply with what fits and what it costs. Sponsored spots are always labeled as sponsored.",
        subjectLabel: "Brand and website",
        subjectPlaceholder: "Who you are and where to look",
        whenLabel: "Budget and dates",
        whenPlaceholder: "Rough numbers are fine",
        messageLabel: "What do you have in mind?",
        messagePlaceholder: "The product, and what you'd like riders to see…",
        cta: "Send the proposal",
      },
    },
  },
  service: {
    h1: "I come to you",
    ledeBefore: "Within 30 miles of",
    ledeAfter:
      ". You get the price before I start, and I'll tell you if it isn't worth fixing.",
    brandsKicker: "Brands I work on",
    moreBrands: "+10 others",
    stats: {
      clients: "clients served",
      models: "models worked on",
      radius: "radius from",
      days: "7 days",
      daysNote: "a week",
    },
    costsTitle: "What it costs",
    rateUnit: "/hr",
    /** The drop-off town is interpolated between these two by the page. */
    calloutBefore: "+",
    calloutDrop: "visit fee, or the trip cost if higher. A",
    calloutAfter: "drop-off has no visit fee.",
    costsBody:
      "$15, or the cost of the trip if that's more. Charged once per visit. Bring the bike to the drop-off point and there's no visit fee. It can stay overnight at no charge. I send an hours estimate and stop if I'd go past it.",
    memberDiscount: "Members save 10% on the visit fee, 15% on the yearly plan.",
    memberDiscountCta: "See the membership",
    memberPricesShown: "The visit-fee amounts above already include your active membership discount.",
    /** The person behind the invoices - the missing half of the trust story. */
    whoTitle: "Who you're booking",
    /** Named `whoStory` because an old phone edit of `whoBody` still sits in the live overlay and would cover it. */
    whoStory:
      "I'm a student and I run Amp Workshop on my own. I ride to you on my bike with a toolbag, so whoever answers your message is also the one fixing your bike. I'm based in Cupertino, and I'm often in Santa Cruz and Redwood City.",
    /** The image comes from the owner's own Marketplace listing - never invented. */
    whoPhotoAlt: "Amp Workshop's mobile bench, from the Marketplace listing",
    marketplaceCta: "See the Marketplace listing",
    /** The worked examples are a table now, not two sentences around a sum. */
    exampleNear: "90-minute wiring repair near the base",
    exampleFar: "Same job at the edge of the radius",
    exampleDropoff: "Same job as a drop-off",
    exampleTail: "plus parts, which you usually buy yourself",
    pastRadiusBefore: "Just past the",
    pastRadiusAfter: "miles? Send your ZIP anyway. The",
    pastRadiusMap: "coverage map",
    pastRadiusEnd: "shows the line.",
    /**
     * `id` is not editable prose - it is the hook the page uses to hang a drawing on the
     * right band, because `name` is a string the owner rewords from a phone.
     */
    bands: [
      {
        id: "finding",
        name: "Bench diagnosis",
        note: "Billed as diagnosis time, part of the repair.",
        items: [
          "Full electrical check: voltages, connectors, cut-offs",
          "Throttle and pedal-assist signals, measured",
          "Error codes read against your bike's own protocol",
          "What failed, what it costs, what waiting costs",
        ],
      },
      {
        id: "electrical",
        name: "Electrical and soldering",
        note: "The work other shops turn away.",
        items: [
          "Connectors re-pinned, replaced and waterproofed",
          "Soldered and sealed joints, not crimped and taped",
          "Worn wires, display and signal cables",
          "Throttle, PAS and brake cut-off sensors",
        ],
      },
      {
        id: "mechanical",
        name: "Mechanical",
        note: "Adjustments fix half of what people call a fault.",
        items: [
          "Pads, discs, bleeding and caliper service",
          "Chain and cassette, wear measured first",
          "Tires, tubes, bearings and spoke tension",
          "Torque-arm and axle checks on conversions",
        ],
      },
      {
        id: "cosmetic",
        name: "Cosmetic",
        note: "Usually done while the bike is apart.",
        items: ["Scratch and scuff buffing, paint touch-up", "Case, fender and display-face polish", "Full repaints quoted separately"],
      },
      {
        id: "maintenance",
        name: "Maintenance",
        note: "The cheapest way to avoid the big jobs.",
        items: ["Lube, tension, torque, pressure, brake wear", "Cleaning and greasing the connectors", "Pre-season check, or post-crash all-clear"],
      },
      {
        id: "battery",
        name: "Battery questions and BMS tuning",
        note: "I don't build or open packs, but I can help with Bluetooth BMS tuning and check charging wires outside the cells. For internal pack issues, take it to a battery shop.",
        items: [
          "Bluetooth BMS configuration and tuning",
          "Charging wire and connector inspection (outside the pack)",
          "Replacement pack sourcing and fitting",
          "Upgrade recommendations",
        ],
      },
    ],
    bookCta: "Book a visit",
    bookTitle: "Book a visit",
    coverTitle: "What I work on",
    townsTitle: "Visit fee by town",
    townsNote: "Worked out from the ZIP shown. Your own address can come out a little higher or lower, and you get the exact fee before I ride out.",
    coverMore: "What's covered",
    whoKicker: "Who turns up",
    rowVisit: "Visit fee",
    rowDrop: "Drop-off",
    rowBefore: "Before I start",
    howTitle: "How a job runs",
    /**
     * The panel edits a step by its position, so a step is reworded in place rather
     * than inserted - a new item in the middle would repoint every phone edit below it.
     */
    howSteps: [
      "Send your bike, the problem and your ZIP.",
      "I reply with the likely cause and a price.",
      "I come to you, or you drop it off.",
      "The clock runs only while I'm working on it.",
      "It's fixed, or I tell you why it isn't worth it.",
    ],
    /** The cropped strips, each naming what the drawing actually shows. */
    stripSignal: "A signal trace down a cable",
    stripAxle: "Both hands on a socket on the axle nut",
    faqTitle: "Common questions",
    faq: [
      {
        q: "Do you take conversion kits and DIY builds?",
        a: "Yes. If the wiring has no sealed plugs or the wrong gauge, the first job is making it safe. Say it's a DIY build when you write.",
      },
      {
        q: "How long does a diagnosis take?",
        a: "An hour to a day for faults that come and go, because the only way to catch one is to catch it in the act. Tell me up front if it needs a certain road, temperature or battery level to appear.",
      },
      {
        q: "My battery won't charge. Can you help?",
        a: "I can check charging wires and connectors outside the pack, and I do Bluetooth BMS tuning. But I don't build batteries or cut through silicone to work on cells. For internal pack issues, take it to a battery shop. Feel free to message me with questions. I can usually point you in the right direction.",
      },
      {
        q: "Is it worth repairing my bike at all?",
        a: "Ask me, with the make, the age and any quote you were given. Some bikes aren't worth $300 of labor and I'll say so in the first email.",
      },
      {
        q: "Can I drop the bike off instead of having you come out?",
        a: "Yes. There's a curbside drop-off point, and the exact spot goes in the reply once we book a time. Drop it off and no visit fee applies, because I'm not riding out to you. The fee pays for the trip, so a visit to any town still carries it, the drop-off town included. The bike can stay overnight or longer with no storage charge: you're billed for the hours I spend on it and nothing else. You get an hours estimate before I start, and I stop and tell you if I go past it.",
      },
      {
        q: "How much does a repair cost?",
        a: "Mobile visits are $60/hour labor plus the greater of $15 or the actual drive cost to reach you. Drop-offs are $40/hour with no visit fee. Parts are usually bought by you, so you choose them and see the cost. If I know a mobile visit will take over 1.5 hours, I ask for a small Zelle deposit that comes off your final bill. Small jobs and emergencies don't need one. You get an hours estimate before I start, and I stop and tell you if I go past it. The visit fee is charged once per visit and pays for the trip only. It never applies to a drop-off and it does not include labor.",
      },
      {
        q: "What's your service area?",
        a: "I'm based in Cupertino and cover about 30 miles around it, including Los Gatos, Mountain View, Sunnyvale and Saratoga. I'm often in Santa Cruz and Redwood City. Ask me if you're further out. The visit fee pays for gas and riding time, so it goes up with distance.",
      },
      {
        q: "How soon can you come out?",
        a: "I work 7 days a week and fit repairs around my classes, so weekends are fine when I have the time free. I usually reply within a few hours during the day. Email is the fastest way to reach me.",
      },
    ],
    notNearBefore: "Not near me? The",
    notNearLibrary: "symptom library",
    notNearMiddle:
      "has the same knowledge without the labor, and the",
    notNearWizard: "troubleshooter",
    notNearAfter:
      "gives you the words to explain it to a local shop.",
  },

  /**
   * `/guide/:slug`. The prose itself is content (`guideTitle`, `questions`, `causes`);
   * this is the scaffolding around it - the section names and the lead-ins.
   */
  guide: {
    causeMore: "Why it happens and how to fix it",
    notTitle: "Guide not written yet",
    notBody: "Try the troubleshooter instead. It covers the same ground faster.",
    notCta: "Diagnose my bike",
    backLibrary: "← Library",
    /** Split around the check count, which the authored flow decides. */
    runChecksBefore: "Run the",
    runChecksAfter: "-check diagnosis",
    runChecksNote:
      "Faster than reading, and it ranks the causes from what your bike actually does.",
    checksTitle: "The checks, in order",
    checksNote:
      "Order matters. Each check either points at a suspect or rules a whole group of them out.",
    /** One-time affordance hint for newcomers, shown on the first guide visit. */
    glossHint:
      "New to e-bikes? Words with a dotted line under them have an explanation. Tap or hover one.",
    glossHintClose: "Got it",
    backTopLabel: "Back to top of guide",
    /** The hand-off at the top of a guide for riders who don't want the bench job. */
    helpCta: "Rather I did it?",
    helpBody: "Tell me the bike and the symptom and I'll say whether it's worth the trip.",
    helpCtaLink: "Ask the bench",
    rankedTitle: "Ranked causes",
    fixTitle: "The fix, in order",
    carefulLead: "Careful:",
    escalateLead: "Take it to a shop when:",
    gateBlurb:
      "Pinouts, test readings, tightening order, and the exact parts for this repair.",
    /** Split around the category name. */
    otherBefore: "Other",
    otherAfter: "faults",

    /*
     * The quick-reference block at the top of every guide, and the labels the suspect
     * table and the check cards are built from. Nothing here carries a figure: the
     * counts, prices and times on that block are read off the symptom at render time,
     * so a rewording here cannot desync the page from the corpus.
     */
    /** The `urgent` flag the author sets on a symptom, shown as a warning flag. */
    flagUrgent: "Don't ignore this one",
    startTitle: "Start here",
    topSuspectLead: "Most likely:",
    firstCheckLead: "Check this first:",
    /** The disclaimer the ranking earns: the order comes from `prior`, not from a test. */
    startNote:
      "Ordered by how often each fault shows up at my bench, before a single test on your bike. A best guess, not a diagnosis.",
    /**
     * The `prior` buckets, from the content schema: 3 = common, 2 = plausible,
     * 1 = long shot. There is no count of jobs anywhere in the corpus, so the table
     * gets words and never a percentage.
     */
    priorCommon: "Common",
    priorPlausible: "Possible",
    priorLongShot: "Long shot",
    suspectsTitle: "Suspects, likely to unlikely",
    /** `timeEst` is authored prose, so the label says where the money stops. */
    timeLabel: "Time",
    partsLabel: "Parts",
    suspectsNote:
      "Money is parts only, no labor. This order is where the troubleshooter starts, not where it ends.",
    /** Split around the check count, which the resolved flow decides. */
    handoffTitle: "Have the troubleshooter ask",
    handoffBefore: "This page holds the write-up. The troubleshooter asks the",
    handoffMid: "checks one at a time, then re-ranks this list from what you saw.",
    /** Rendered only for symptoms whose answers actually carry a safety stop. */
    handoffStops: "It also holds the stop-riding answers for this fault, which a page can't enforce.",
    handoffCta: "Start the checks",
    /** `Question.tools` and `Cause.fix.steps` are authored lists, printed as written. */
    toolsLead: "Tools:",
    whyLead: "Why I ask",
    stepsLead: "Steps",
    /** Split around a repair's step count, from `fix.steps`. */
    stepWord: "steps",
    /** `FixStep.torque` - one string in the corpus today, and it carries its own units. */
    torqueLead: "Torque:",
    partsTitle: "Parts for this repair",
    /** `Cause.relatedSymptoms` - the rider may simply be on the wrong page. */
    relatedLead: "Also reads like:",
    libraryCta: "Every fault guide",
  },

  /** `/diagnose`, including the wizard chrome around each question. */
  /** One line under each 3D fault picture: what the reader is looking at. */
  scenes: {
    hint: "Drag to look around",
    "battery-pack": "The cells inside the pack. Green is charged, red is nearly empty.",
    "voltage-sag": "Open the throttle and the whole pack sags, then recovers when you let go.",
    "hub-motor": "Inside the hub: the small gears carry all the power.",
    "sensor-ring": "The sensor blinks for every magnet it sees. The bike uses it to know you're pedaling.",
    "circuit-flow": "Power runs from the battery to the controller to the motor. A break anywhere stops it.",
    "connector-corrosion": "A plug pulled apart. Heat, crust or a loose pin here cuts the power.",
    "brake-hydraulic": "Pull the lever and fluid pushes the pads onto the rotor.",
    "rotor-rub": "The rotor touches the pad once every turn. You hear that as the tick.",
    "signal-trace": "The throttle signal on its way to the controller, dropping out part way.",
    "display-mock": "The screen loses its connection for a moment and flickers.",
    thermal: "The motor and controller heat up under load, then cut back to cool down.",
    "controller-board": "Inside the controller. The row of black chips does the heavy work.",
    "current-limits": "The controller decides how much power gets through.",
    "config-params": "Settings inside the controller. One set too far changes how the bike rides.",
    "bluetooth-link": "The phone calls the controller and gets no answer.",
    "fork-damping": "Brake hard and the fork takes the weight.",
    "rear-shock": "The rear shock using all of its travel.",
    "steering-load": "Play in the steering shows up as a shake at the bars.",
    "bearing-play": "The wheel rocks on its axle. It should not move at all.",
    "error-code": "The screen is reporting a fault. The code says where to look first.",
    "throttle-twist": "The throttle sends a small voltage. Too little or too much and the controller ignores it.",
    "chain-drive": "Worn teeth let the chain ride up and jump.",
    "tire-air": "Air leaving through a small hole. The tire flattens at the bottom.",
    "wheel-true": "A wheel out of true, swinging side to side.",
    headlight: "A light on a bad connection flickers before it dies.",
    "frame-bolt": "The frame and its joints. A loose bolt here creaks every time weight moves.",
  } satisfies Record<AnimationKey | "hint", string>,

  diagnose: {
    h1: "Diagnose my e-bike",
    /** Accessible name for the search field; the placeholder is too long to be one. */
    searchLabel: "Describe the symptom",
    searchPlaceholder:
      "Describe your bike problem…",
    /**
     * The empty picker. The page used to open with the whole symptom grid; now it opens
     * with a box, one sentence on what the answer looks like, and real queries to try.
     */
    startLead:
      "Type it the way you'd say it. Typos are fine. You get the likely faults and one question to narrow it down.",
    /** Plain-language limit shown next to the search box and on results. */
    possibleNote:
      "Describe what your bike is doing. You'll get possible causes, not a confirmed diagnosis.",
    /** The card beside every answer that points to the shop. The level comes from the fault itself. */
    /** The banner when the words name a danger that has its own first step. Same advice as the battery guide. */
    danger: {
      battery: {
        title: "Stop using this battery",
        body: "Don't charge it or ride it. If it is smoking, hissing or too hot to touch, get everyone away from it and call 911. If it's calm, move it outside onto concrete, away from anything that burns. I don't open or repair packs, but I can help you find a replacement.",
        guide: "What to do now",
      },
      ride: {
        title: "Don't ride it",
        body: "What you typed can make you crash. Turn the bike off and leave it parked until it has been looked at. I can come to you, so you don't have to ride it anywhere.",
        guide: "",
      },
    },
    /** A question for the shop instead of a fault. Prices, towns and brands come from `site`. */
    shop: {
      label: "Your answer",
      bookCta: "Book a visit",
      price: { title: "What it costs", body: "I charge by the hour, plus a visit fee if I come to you. Send me the bike and the problem and you get a price before I start.", cta: "See prices", to: "/service" },
      area: { title: "Yes, I come to you", body: "", cta: "Visit fee by town", to: "/service" },
      areaBefore: "I ride out up to",
      areaMiddle: "miles from",
      areaVisits: "I'm often in",
      areaAfter: "Type your ZIP in the booking form to see your visit fee.",
      hours: { title: "When I work", body: "", cta: "Book a visit", to: "/service#service-book" },
      book: { title: "Book a repair", body: "Send your bike, the problem and your ZIP. You can also text or call me.", cta: "Book a visit", to: "/service#service-book" },
      battery: { title: "A new battery", body: "I can find a replacement pack that fits your bike and install it. I don't open or repair packs. Send me the make and model and I'll tell you what it costs.", cta: "Ask for a price", to: "/service#service-book" },
      tuneup: { title: "Tune-ups and checks", body: "I do that at your place. Lube, chain tension, bolt torque, tire pressure, brake wear, and cleaned and greased connectors.", cta: "Book a check", to: "/service#service-book" },
      parts: { title: "Getting a part installed", body: "Tell me the bike and the part and I'll say if I can install it and what it costs. If you already have the part, mention that too.", cta: "Ask for a price", to: "/service#service-book" },
      vehicles: { title: "Not only e-bikes", body: "I specialize in e-bikes and electric dirt bikes. I also work on:", cta: "Ask about yours", to: "/service#service-book" },
      brand: { title: "Ask me about your bike", body: "I specialize in e-bikes and electric dirt bikes. Send me the make and model and I'll tell you if I can work on it.", cta: "Ask about yours", to: "/service#service-book" },
      upgrade: { title: "Upgrades", body: "Tell me what you want the bike to do. The battery, controller and motor have to match, so I check all three before you buy anything.", cta: "Ask about an upgrade", to: "/requests" },
      codes: { title: "Error codes", body: "Look your code up by brand to see what it means and what to check first.", cta: "Open error codes", to: "/codes" },
      ask: { title: "Ask me about that", body: "Send me the details and I'll tell you if I can do it and what it costs.", cta: "Send me the details", to: "/service#service-book" },
    },
    pitch: {
      label: "Get it fixed",
      title: {
        battery: "Need a replacement pack?",
        ride: "I'll come to the bike",
        shop: "Let me do this one",
        "try-then-shop": "Try the first check, then send it to me",
        diy: "You can do this. If not, I will",
        unsure: "Not sure? Ask me",
      },
      body: {
        battery: "Text or call me once everyone is safe. Don't bring me the pack.",
        ride: "Book a visit and I'll ride over, find what's wrong and tell you what it costs before I start.",
        shop: "This isn't a safe one to guess at. Book a visit and I'll ride over, test it, and tell you what's wrong and what it costs before I start.",
        "try-then-shop": "If the first check doesn't settle it, book a visit. I'll ride over with my toolbag and find it.",
        diy: "It's an easy fix with basic tools. Short on time, or it didn't work? I come to you.",
        unsure: "Send a photo or a short video of what it's doing. I'll tell you if it needs a visit.",
      },
      book: "Book a visit",
      text: "Text a photo",
      call: "Call",
      email: "Email",
      hour: "an hour",
      visitBefore: "Visits from",
      free: "No visit fee",
      dropoff: "if you drop it off in",
      video: "Far away? Video call,",
      videoAfter: "an hour",
    },
    /** Over the phrases offered while someone is still typing. */
    typingLead: "Did you mean",
    examplesLead: "Try one of these",
    examples: [
      "won't turn on",
      "power cuts out over bumps",
      "tire keeps going flat",
      "stopped working after rain",
      "brakes squeak",
      "motor grinding",
      "charger stays red",
      "battery dies really fast",
      "chain keeps skipping",
      "handlebars wobble",
      "display is blank",
    ],
    browseLead: "Want to look instead?",
    browseCta: "Browse every fault guide",
    /** The matching guide cards sit under the five faults, never in front of them. */
    libTitle: "Symptom library",
    libNote: "The guides your words landed on. Run the checks on one to narrow it down.",
    /** Split around the contact address, which comes from `site`. */
    noMatchBefore: "No match? Search doesn't catch everything. Write to",
    noMatchAfter: "and I'll take a look.",
    noResults:
      "Nothing written for that yet. I add problems one at a time. Start with the closest one, or send yours in from the service page.",
    chipCommon: "Common",
    chipUrgent: "Don't ignore",
    /** "7 checks · 5 suspects" - both counts come from the data. */
    checksWord: "checks",
    suspectsWord: "suspects",
    whyTitle: "Why this question",
    moreLabel: "More",
    fullStepLabel: "Full step",
    carefulLead: "Careful:",
    /** "How to do it (3 steps)" - the count is the authored step list. */
    howToBefore: "How to do it",
    howToSteps: "steps",
    toolsLead: "Tools:",
    skipCta: "Can't do this check → skip it",
    beforeLead: "Before you go further:",
    tellsLead: "What that tells you:",
    happeningTitle: "What's happening",
    fixTitle: "Fix",
    dontLead: "Don't:",
    torqueLead: "torque:",
    /** "≈$40 in parts" - the range is computed from the part list. */
    inParts: "in parts",
    partsTitle: "Parts that fit this repair",
    escalateLead: "Take it to a shop when:",
    /** Split around the step count from the repair. */
    gateBlurbBefore:
      "The free part above tells you what's wrong and whether it's a job for you or a shop. The paid guide has the",
    gateBlurbAfter:
      "-step teardown, the connector pinout, the test readings, and the exact parts.",
    relatedLead: "Also reads like:",
    /** "ranked from 6 observations" - count plus the plural, which code decides. */
    rankedBefore: "ranked from",
    rankedOne: "observation",
    rankedMany: "observations",
    /** Split around the top cause name. */
    mostLikelyBefore: "Most likely:",
    bestGuess:
      "It's a best guess, and the checks you did are what make it worth trusting. Try the top one first.",
    trailTitle: "Your trail",
    printCta: "Print this checklist",
    restartCta: "Start over",
    suspectsTitle: "Leading suspects",
    suspectsNote:
      "Re-ranks as you answer. Nothing is hidden. A low score just means the evidence points away from it.",
    backCta: "← change symptom",
    stopChip: "Stop before you ride",
    stopTitle: "What you just described is the dangerous fault",
    stopCta: "Go back through the checks",
    orderTitle: "The checks come in order, not as a list",
    orderBody: [
      "A flat checklist makes you decide what matters.",
      "Order matters a lot here. The cheap test that rules out half the list should come first.",
      "Each answer shifts the ranking, so the flow you're on fits what you've already seen.",
      "It also stops when the evidence says stop, instead of making you read about brake pads to fix a battery.",
    ],

    /**
     * The live reading of a typed sentence, shown above the picker's own results.
     *
     * The engine behind it scores words, not tests the rider has done, so every string
     * below has to hold that line: a match says where to start, never what is wrong.
     * Turning `chanceNote` or `advice` into a verdict is the one edit that makes a
     * 3-millisecond word count a promise about somebody's bike, which is exactly what the
     * guided checks one click away exist to replace.
     *
     * When the score finds nothing, this card may now ask a model to choose the guide from
     * the same authored corpus instead. That changes who did the matching, not what the card
     * owes the rider: a model's pick still says where to start, never what is wrong - and it
     * has to look different while it does, which is what `modelLabel` and `modelNote` carry.
     */
    guess: {
      kicker: "Reading your words",
      /** Split around the sentence the rider typed, echoed back so they can see what was used. */
      youBefore: "You wrote:",
      /** Under the headline bar. The number is sentence fit x authored prior, never a tested probability. */
      chanceNote:
        "The number is how much of your sentence lands on this fault, before anything has been tested. The checks are what turn it into a ranking worth trusting.",
      /**
       * Stands in for the percentage when one thin hit is all the sentence gave the engine.
       * A number here would imply a measurement; this is the honest version of the same bar.
       */
      weakLabel: "possible",
      chanceTitle: "How this score works",
      /** Shown before the typos the search put right. */
      fixedLead: "Read as:",
      /** Over two or three guide titles, when the words fit more than one. */
      closerTitle: "Which one sounds closer?",
      /** Over the first check of the best guide, answered right here. */
      askKicker: "Answer this to narrow it down",
      vagueTitle: "That could be a few things. Is it one of these?",
      /** The rider has to be able to tell a model's pick from the site's own word score. */
      modelLabel: "picked by a model",
      /**
       * Said once, plainly: the model chose the pages, the checks decide the fault.
       * Number-neutral on purpose - the endpoint may return one guide or three.
       */
      modelNote:
        "Your words didn't land on a guide, so these came from a model choosing among the pages I wrote. The checks are what settle it.",
      /** Only ever shown for ~4 seconds, while a request a rider cannot see is outstanding. */
      modelWaiting: "Nothing the bench wrote matches that. Asking which guide you meant…",
      /** Split around the guide the sentence landed on, which is the path the reading put first. */
      pathBefore: "Closest guide:",
      /** Split around the authored question count. The wizard is how a guess becomes a ranking. */
      checksBefore: "Run the",
      checksAfter: "checks on this",
      guideCta: "Read the written guide",
      /** Split around the authored question count on each fault row. */
      altChecksBefore: "Run the",
      altChecksAfter: "checks",
      /** Who holds the wrench, per `advise()` in the engine. The tints stay in the component. */
      adviceTitle: "Your call or mine?",
      advice: {
        diy: "Yours. Start with the cheapest check in this guide. It either proves this fault or clears it, and it needs no parts.",
        "try-then-shop":
          "Try the first check today. If what you find doesn't match this fault, come back: the reading re-sorts, and that is the useful half.",
        shop: "Mine. Don't ride it until this is checked. Proving it takes a meter and a stand, and a wrong guess can turn a small fault into an expensive one.",
      },
      /**
       * The shop verdict for a reading the bar already labels "possible". Without it the card
       * hedges in one line and issues a command in the next, and the rider keeps whichever of
       * the two they liked. Same route, same reason to book, one honest grade of certainty.
       */
      adviceShopWeak:
        "Mine, on a thin match, so run the checks before you park the bike. If they land here, proving it wants a meter and a stand, and guessing is how a small fault becomes an expensive one.",
      resultsTitle: "Faults that fit your words",
      partsTitle: "Parts for the top one",
      /** Split around how many part rows the guide carries that aren't printed here. */
      partsMoreBefore: "Plus",
      partsMoreAfter: "more, in the guide:",
      /**
       * The billing rule, split around three live figures: the hourly rate, the visit fee
       * and the drop-off town, all read from `site.service`. The authored time estimate is
       * quoted as prose and never multiplied by the rate, so no line here states a labour
       * total the corpus cannot back.
       */
      benchBefore: "At the bench that's $",
      benchRate: "/hr labor plus a $",
      benchFee: "visit fee. A",
      benchDrop: "drop-off pays no visit fee at all, and you usually buy the parts.",
      benchHours:
        "The time on the chip is what the job usually takes, not a quote: I send an hours estimate before I start and stop if I go past it.",
      /**
       * The engine's urgent flag: the sentence used a stop-riding word, whatever it matched.
       * Which words is `URGENT` in `src/engine/nlMatch.ts`, so none of them are named here -
       * the block answers the flag, and the list can grow without this going stale.
       */
      urgentTitle: "First, the safe read",
      urgentBody:
        "What you typed touches the signs I never guess at over text. Park the bike and send it in. Being wrong about this one costs more than the trip.",
      bookTitle: "Book a look",
      bookNote: "Send the bike and your ZIP and I'll say whether the trip is worth it.",
      /** The brand chips print `name` and `kind` from `site.brands`; this is what they don't mean. */
      brandKicker: "You named",
      brandNote:
        "The bench works on those, but nothing above is brand-specific: the library is written by fault, not by model.",
      brandAskCta: "Ask about your bike",
      /** Inbox labels, so the note reads as the rider's own words rather than as a form. */
      ctxYou: "You wrote:",
      ctxPath: "Closest guide:",
      ctxSuspect: "Top suspect:",
    },
  },

  /**
   * The small vocabulary the badges and chips print.
   *
   * The colors stay in the components: a severity's tint is part of how the ranking
   * reads at a glance, and a mis-typed `var(--…)` renders as nothing at all.
   */
  labels: {
    severity: {
      cosmetic: "Not urgent",
      minor: "Minor",
      moderate: "Fix soon",
      serious: "Fix now",
      dangerous: "Safety issue",
    },
    diy: {
      "zero-tools": "No tools",
      basic: "Basic tools",
      intermediate: "Intermediate tools",
      "pro-only": "Shop job",
    },
    kind: {
      look: "Look",
      listen: "Listen",
      feel: "Feel",
      measure: "Measure",
      swap: "Swap a part",
      spec: "Check the spec",
    },
    /** The collapse control every clamped paragraph shares. */
    showLess: "Show less",
    readMore: "Read more",
  },

  photo: {
    kinds: {
      photo: "From the bench",
      screenshot: "App screenshot",
      diagram: "Diagram",
      illustrative: "Illustration, not a real part",
      logo: "Brand mark",
    },
    slotTitle: "Image slot open",
    /** Screen-reader text, so it never appears as page text the editor can match. */
    zoomLabel: "Enlarge:",
  },

  /** `/fleet`, the page for rental shops. Repairs bill at `site.service.hourlyRateUsd`. */
  fleet: {
    perBikeUsd: 25,
    minBikes: 3,
    linkCta: "Fleet care for businesses",
    /** The row on `/requests`. */
    shortTitle: "Fleet care",
    shortPrice: "a bike, monthly",
    shortBody: "Monthly checks for rental shops and businesses. See the fleet page.",
    metaTitle: "E-bike fleet maintenance for rental shops",
    metaBefore: "Monthly on-site checks for every e-bike in your fleet,",
    metaAfter: "a bike, with priority repairs. First visit free. Mobile, within",
    kicker: "Fleet care for rental shops and businesses",
    titleBefore: "Keep every rental",
    titleMark: "e‑bike",
    titleAfter: "earning.",
    lede: "Once a month I come to you and check every e-bike in your fleet. When one breaks between visits, it goes to the front of my queue.",
    bookCta: "Book a free first visit",
    priceCta: "a bike, monthly",
    proof: { rating: "Rating", clients: "Clients", models: "Models", range: "Range", from: "from" },
    sheet: {
      label: "Example inspection sheet: eight bikes checked, one flagged for brake pads",
      title: "Monthly check",
      size: "Example fleet of 8",
      bike: "Bike",
      checks: ["Brakes", "Tires", "Chain", "Wiring", "Bolts"],
      passed: "passed",
      flagged: "needs attention",
      done: "8 of 8 checked",
      note: "#04 brake pads worn, flagged for you",
    },
    coversTitle: "What every visit covers",
    coversNote: "The same checks on every bike, every month, so I catch small problems early.",
    covers: [
      { t: "Brakes", d: "Pads, rotors, lever feel and cable or hydraulic bite." },
      { t: "Tires", d: "Pressure, wear, cuts and sidewall damage." },
      { t: "Chain and drivetrain", d: "Stretch, lube, shifting and pedal-assist sensors." },
      { t: "Wiring and connectors", d: "Loose plugs, chafed cables, water in the display." },
      { t: "Bolts and torque", d: "Stem, bars, axles, racks and kickstands." },
      { t: "Test ride", d: "Every bike gets ridden before it goes back on the floor." },
    ],
    priceTitle: "One price per bike",
    sliderLabel: "Bikes in your fleet",
    perMonth: "a month",
    dayNote: "Less than a dollar a day per bike.",
    moreBefore: "More than",
    moreAfter: "bikes? Ask me for a quote.",
    includedLabel: "Included",
    included: "A monthly check of every bike, on site, plus priority booking for breakdowns.",
    repairsLabel: "Repairs",
    repairsBefore: "Billed at",
    repairsAfter: "with an estimate first. You buy the parts, so you always see what they cost.",
    paymentLabel: "Payment",
    payment: "Zelle, monthly. Month to month.",
    minimumLabel: "Minimum",
    minimum: "bikes. I check them all in one visit.",
    why: "One lost rental day can cost you more than a month of checks for that bike.",
    stepsTitle: "How it starts",
    steps: [
      { t: "Tell me about your fleet", d: "How many e-bikes, which models, and where they live." },
      { t: "First visit is free", d: "I check every bike on site and tell you what each one needs." },
      { t: "Then once a month", d: "Same day each month, billed by Zelle. Broken bikes jump my queue." },
    ],
    quoteTitle: "Book your free first visit",
    aboutBefore: "I'm a student mechanic based in",
    aboutMiddle: "covering",
    aboutAfter: "miles around it, including San Jose and Santa Cruz.",
    talk: "Rather talk?",
    or: "or",
    oneBike: "Just one bike?",
    oneBikeLink: "See regular repairs",
    form: {
      business: "Business name",
      name: "Your name",
      contact: "Email or phone",
      count: "How many bikes",
      zip: "Town or ZIP",
      notes: "Models, or anything I should know",
      send: "Request my free visit",
      sending: "Sending…",
      sentTitle: "Got it",
      sent: "I'll reply with a time for your free first visit.",
      needBusiness: "Add your business name.",
      needContact: "Add an email address or a phone number I can reply to.",
      failed: "That didn't go through. Try again, or email me instead.",
      offline: "You look offline. Try again, or email me instead.",
    },
  },

  /** `/electric-dirt-bike-repair`. Facts only: what the owner says they do, at the same rate as `service`. */
  dirt: {
    linkCta: "Electric dirt bike repair",
    meta: "Sur-Ron, Talaria and other electric dirt bikes repaired at your door in Cupertino, San Jose and nearby. Electrical faults, controller setup, brakes, chain and suspension.",
    h1: "Electric dirt bike repair, at your door",
    ledeBefore: "I specialize in e-bikes and electric dirt bikes. I ride out to you within",
    ledeAfter: "You get the price before I start.",
    bookCta: "Book a visit",
    priceCta: "See prices",
    brandsTitle: "Bikes I work on",
    jobsTitle: "What goes wrong, and what to check",
    jobsNote: "Each one opens a free guide. If you'd rather not do it yourself, book a visit.",
    jobs: [
      { title: "Cuts out under power", slug: "ebike-dies-under-load" },
      { title: "Cuts out over bumps", slug: "ebike-power-cuts-out-over-bumps" },
      { title: "Won't turn on", slug: "ebike-wont-turn-on-no-power" },
      { title: "Controller set up wrong", slug: "ebike-controller-settings-wrong" },
      { title: "Tuning app won't connect", slug: "fardriver-vooc-wont-connect" },
      { title: "Throttle sticks or runs on", slug: "ebike-throttle-stuck-bike-takes-off" },
      { title: "Chain skips or comes off", slug: "ebike-chain-falls-off-or-snapped" },
      { title: "Weak or spongy brakes", slug: "ebike-brake-lever-spongy-weak" },
      { title: "Fork dives when braking", slug: "ebike-front-fork-dives-under-braking" },
      { title: "Rear shock bottoms out", slug: "ebike-rear-suspension-bottoming-out" },
      { title: "Bent after a crash", slug: "ebike-checks-after-a-crash" },
      { title: "Stopped after rain or a wash", slug: "ebike-stopped-working-after-rain" },
    ],
    costTitle: "What it costs",
    costRate: "an hour for labor, plus parts you usually buy yourself.",
    costVisitBefore: "Visit fee from",
    costVisitAfter: "by distance. No visit fee if you drop the bike off.",
    batteryTitle: "Batteries",
    batteryBody: "I check charging wires and connectors outside the pack, set up a Bluetooth BMS, and source and fit replacement packs. I don't open packs. A swollen, hot or smoking battery is an emergency: move away from it and call 911.",
    bookTitle: "Tell me what it's doing",
  },

  parts: {
    disclosure:
      "As an Amazon Associate I earn from qualifying purchases. The parts below are picked for the repair. Where a cheaper part will do, the list says so.",
    /** `rangeText` extremes: a zero-cost fault and a free part. */
    noPartsNeeded: "No parts needed",
    free: "free",
    emptyNote: "No parts for this one. It's an adjustment or a riding habit.",
    beforeOrderLead: "Before you order:",
    searchCta: "Search parts",
    /** The hover preview's last line: exactly what the link runs. */
    popSearch: "Opens an Amazon search for:",
  },

  /** Real reviews from the owner's Facebook page, as a scrolling banner. Each entry
   *  is one quoted line. Only the owner's actual words go here - never invented ones. */
  reviews: {
    kicker: "From the people I've worked on bikes for",
    /** Counted from the owner's Facebook page - the ratings-only rows count too. */
    summary: "18 reviews · 17 five-star, 1 four-star · 9 with written quotes",
    /**
     * The hero's rating chip opens this instead of leaving the page. `countLead`/`countTail`
     * wrap the number of quotes actually stored below, so the panel cannot claim a total it
     * does not show - the eighteen is a rating count, and nine of them have words.
     */
    panelTitle: "Every review with words",
    panelLead: "Nine of the eighteen left a sentence. The other nine were a star rating with nothing written.",
    panelCount: "quotes shown",
    panelMarketplace: "See the whole set on the listing",
    panelService: "What the visit is like",
    panelClose: "Close",

    /**
     * The `/reviews` page. Its own heading and lede, because the page is a destination
     * and not a strip inside the home page - the lede has to say what the page is and,
     * just as importantly, what it is not.
     */
    pageH1: "Reviews",
    pageLede:
      "These are the reviews that have words attached. Star ratings without a sentence are counted in the total above but not printed here, because a rating on its own is not something I can quote.",
    /** The home teaser's link out. Wraps the number of quotes the page actually holds. */
    seeAllBefore: "See all ",
    seeAllAfter: " reviews",
    /** Said under the capped home list, so the teaser cannot read as the whole set. */
    teaserNoteBefore: "Showing ",
    teaserNoteMiddle: " of the ",
    teaserNoteAfter: " reviews that have words.",

    /** The leave-a-review form. Held for approval - nothing here publishes itself. */
    formTitle: "Leave a review",
    formBody:
      "If I worked on your bike, tell me how it went. It goes to me privately and I read every one. Nothing appears on this page until I choose to publish it, so say what actually happened, good or bad.",
    namePlaceholder: "Your name or initials",
    nameAria: "Your name or initials",
    nameMissing: "Add a name or initials. A review with nobody on it can't be published.",
    ratingLegend: "How many stars?",
    ratingMissing: "Pick how many stars, between 1 and 5.",
    bothMissing: "Pick your stars and add a name or initials.",
    /** `{n} star` / `{n} stars` - the accessible name for each button. */
    starOne: "1 star",
    starMany: "stars",
    textPlaceholder: "What did I do, and how was it?",
    textAria: "Your review",
    subjectPlaceholder: "The bike or the job (optional)",
    subjectAria: "The bike or job, optional",
    emailPlaceholder: "Email, only if you want a reply",
    emailAria: "Your email address, optional",
    tooShort: "Say a bit more. A sentence is plenty.",
    failed: "That didn't send.",
    /** Split around the contact address. */
    errorBefore: "You can also email",
    errorAfter: "directly.",
    submitCta: "Send the review",
    sending: "Sending…",
    privacyNote: "Kept privately so I can decide whether to publish it.",
    sentTitle: "Thanks - it's with me.",
    sentBody:
      "I read every review that comes in. If I publish it, it joins the list above with your name on it. If you left an email I'll write back either way.",
    againCta: "Write another",
    /** Falls back to the listing's own claim until real quotes are pasted in. */
    fallback: "Positive customer reviews. See the Marketplace listing for the full set",
    /** Verbatim quotes from the owner's Facebook page. Names as given, spelling untouched. */
    items: [
      "★★★★★ “Very professional and respectful person” — Doorhinge",
      "★★★★★ “Awesome dude” — Ali",
      "★★★★★ “amazing comunicate” — Ethan",
      "★★★★★ “super nice guy, worked out a quick and easy deal. 100% recommend” — Rohan",
      "★★★★★ “He did a good job on my son's ebike. He upgraded the brakes to hydraulics. I would recommend.” — Bong",
      "★★★★★ “He was so nice” — Donovan",
      "★★★★★ “Chill dude he fixed my ridstar so I didn't have to buy a whole new motor saved me 200 dollars” — Lincoln",
      "★★★★★ “Very flexible and answers fast. Good seller” — Isaiah",
      "★★★★★ “Chill seller” — MetaWorld",
    ],
  },

  gate: {
    /** Split around the price, which `priceUsd` carries. */
    passChipBefore: "Membership · $",
    passChipAfter: "/mo",
    /** Callers render `${cause.name} - ${this}`, so the cause name stays a data leaf. */
    titleAfter: "full procedure",
    openCta: "Open the membership",
    memberNote:
      "The monthly plan includes every paid procedure, a 10% visit-fee discount, and email replies on your own diagnosis.",
    checkingNote: "Checking the membership on this browser…",
    /**
     * Kept for an older published overlay. The access-code path is gone: charging
     * money behind a code compiled into the bundle would be worse than no gate.
     */
    codeCta: "I have an access code",
    codePlaceholder: "Access code",
    checkCta: "Check code",
    badCode: "That code did not work.",
    offlineNote: "Checkout is handled by Stripe. This browser opens the paid guides once it has a membership.",
  },

  /**
   * The booking form - where every diagnosis on this site is meant to end.
   *
   * Four boxes only: the bike, the ZIP, a way to reply, and a line of the rider's own
   * words. The fault itself rides along with the check the rider already did (`context`
   * in `LeadForm`), so it is never typed twice, and the raw symptom/cause ids stay out of
   * the prose because the owner reads titles, not table keys.
   *
   * The money lines are the shop's own rule with every figure split out: `calloutUsd` and
   * `radiusMiles` from `site.service`, `TRAVEL_MILES_PER_USD` and the drop-off place from
   * `geo.ts`. No string here may name a job total - the hours are not knowable until the
   * bike is on the stand, and a total the bench has to walk back is worse than no total.
   * The radius is never written into a sentence either, which is the only reason changing
   * `site.service.radiusMiles` cannot leave a stale figure in the form.
   */
  lead: {
    title: "Not your thing? Send it to Amp!",
    /** Follows `site.serviceArea`, which supplies the town, the radius and the named areas. */
    bodyBefore: ". A few boxes and I can tell you yes or no. I ride out ",
    /** Wraps `site.service.availability`. */
    bodyAfter: ", so say which days suit you in the note.",
    sentTitle: "Inquiry sent.",
    /** Follows `site.service.replyPromise`. */
    sentBody:
      ". If you remember a detail afterwards, answer my reply. No need to send the form twice.",
    /** What was actually filed, so the rider can see the form didn't invent anything. */
    sentBike: "Filed as:",
    notGiven: "not given",
    /* Labels stay visible: a placeholder vanishes the moment a field has content, and not
       every screen reader announces one, so the label is the accessible name and the
       placeholder is only an example. */
    bikeLabel: "Your bike",
    bikePlaceholder: "Make and model, e.g. Sur-Ron Light Bee X",
    bikeHint: "The badge on the frame or the battery says it. Rough is fine.",
    zipLabel: "ZIP code",
    zipPlaceholder: "95032",
    zipAria: "ZIP code, to check the service radius and price the drive",
    zipChecking: "Working out the drive…",
    zipError: "Five numbers, like 95032. The ZIP is what prices the drive.",
    zipUnknown:
      "I couldn't look that ZIP up from here. Send it anyway and I'll work the distance out myself.",
    emailLabel: "Email",
    emailPlaceholder: "name@email.com",
    phoneLabel: "Mobile (optional)",
    phonePlaceholder: "(669) 555-0123",
    phoneHint: "Only if you'd rather text. A photo of the fault tells me more than a sentence.",
    photoLabel: "Photo of the problem (optional)",
    photoAdd: "Add a photo",
    photoRemove: "Remove photo",
    photoAlt: "The photo you are sending",
    photoBad: "That photo didn't open. Try another one, or text it to me.",
    /** Either one satisfies the reply field, so the complaint sits on the pair. */
    replyError: "An email or a number. I need one of them to answer you.",
    emailError: "That email's a piece short. Check the @ and how it ends.",
    phoneError: "That number is short of digits.",
    contactLabel: "How to reach you",
    messageLabel: "What's it doing?",
    /** After a check the fault is already carried, so this asks only for what it missed. */
    messageLabelCheck: "Anything my check missed?",
    messagePlaceholder:
      "What happens, roughly when it started, anything you've already tried. Photos can go in my reply.",
    messagePlaceholderCheck:
      "Sounds, dates, what you've already tried. If you need the bike back by a certain day, say it here.",
    notesError: "One line on what the bike does and I can work with it.",
    /* The check the rider already did, shown on the card and carried into the message. */
    checkTitle: "From your check",
    checkNote: "This comes with the message, so you don't type it again.",
    checkLabel: "What the check found:",
    /** When the rider typed nothing because the check carried the fault. */
    noNotes: "(Nothing added - the check below is the whole story.)",
    notesCut: "(Description cut short by the length limit - the check below still arrived.)",
    textBefore: "Best by text: ",
    measuredBefore: "What the page measured: ",
    /** The inbox version of the fee: a fact for the owner, not a sentence for the rider. */
    msgFeeBefore: ", visit fee $",
    msgFeeAfter: ".",
    /* Price fragments. `rateLine()` is the rule, which holds whatever the rider types; the
       rest of them are that rule measured against one ZIP. A figure typed into a string
       here is a figure `/service` can contradict, so none of them carry one. */
    rateBefore: "Work bills by the hour at $",
    rateMiddle: "/hr. The visit fee is the greater of the flat $",
    rateDrive: " or the drive, at $1 per ",
    rateTail: " road miles counted round trip, so it covers the trip instead of adding to it.",
    /** Only until the ZIP resolves; after that the measured fee takes the sentence. */
    rateAsk: " Type your ZIP and I'll price the drive for it.",
    verdictInside: "In the area",
    verdictEdge: "Just past the line",
    verdictOutside: "Too far to ride to",
    feeNearBefore: "About ",
    feeFrom: " miles from ",
    feeVisitBefore: ", visit fee $",
    feeVisitAfter: " at that distance.",
    /** Wraps the percentage from `VISIT_FEE_DISCOUNT`, after the fee it was applied to. */
    feeMemberBefore: "Your ",
    feeMemberAfter: "% member discount is already off that fee. It never touches the hours.",
    edgeBefore: " That's roughly ",
    edgeMiddle: " miles past the ",
    edgeTail: "-mile line, which I weigh against the job instead of refusing on sight.",
    farBefore: "That's about ",
    farMiddle: " miles from ",
    farAfter: ", further than I ride for a house call. Drop the bike in ",
    farDrop:
      " instead. No trip means no visit fee, and nothing to pay while it sits here. Send it anyway if you want a straight answer about whether I'd take it.",
    /** Only shown where `dropoffMode()` says the curb genuinely beats the ride. */
    curbBefore: " You're close enough to bring it to ",
    curbAfter: " yourself. No trip, so no visit fee.",
    /* Send failures, one per way the endpoint can refuse, plus the fallback address. */
    failThrottleBefore: "This address has sent a few already, so the form is resting for about ",
    failThrottleAfter: " minutes.",
    failBot: "The bot check didn't clear. Tick the box and send it once more.",
    failFields:
      "I couldn't file that. The email or number above is the usual reason. Check it and send again.",
    failServer: "That didn't reach the shop, and it isn't something you did. Try once more.",
    failOff: "Nothing got through. The form couldn't reach my server. Try again, or write to me below.",
    failMailBefore: "Or email me at ",
    failMailAfter: ". It lands in the same place.",
    submitCta: "Request a quote",
    submitCtaCompact: "Ask the bench",
    /** Past the line the only honest ask is the drop-off, so the button says so. */
    submitCtaFar: "Ask about a drop-off",
    sending: "Sending…",
    privacyNote: "No newsletter or spam, I promise.",
    /** Wraps `site.service.payment`. */
    payBefore: "Paid by ",
    payAfter: " when the job's done.",
  },

  suggest: {
    title: "Tell me what to change",
    body:
      "A wrong price, a broken link, a bike I never covered, a step that needs clarification, etc",
    legend: "What kind of change?",
    /** `id` is structural, so the codes the endpoint expects can't be retyped here. */
    kinds: [
      { id: "wording", label: "Wording is confusing" },
      { id: "wrong-fact", label: "A fact looks wrong" },
      { id: "broken", label: "Something is broken" },
      { id: "missing-problem", label: "A bike or symptom is missing" },
      { id: "other", label: "Something else" },
    ],
    textPlaceholder: "What's wrong, and what should it say instead?",
    textAria: "Your suggestion",
    emailPlaceholder: "Email, only if you want a reply",
    emailAria: "Your email address, optional",
    tooShort: "Say a bit more. A sentence is plenty.",
    failed: "That didn't send.",
    /** Split around the contact address. */
    errorBefore: "You can also email",
    errorAfter: "directly.",
    submitCta: "Send it",
    sending: "Sending…",
    privacyNote: "Kept so I can review and act on it.",
    sentTitle: "Got it. It's in the queue.",
    sentBody:
      "I read every one of these. A wrong fact gets corrected before the next publish. The rest join the same list as everything else I'm changing.",
    againCta: "Send another",
  },


  /**
   * The home service-area panel: the map, the ZIP and location lookups, and the
   * drive-cost card. Every string splits around a number the page computes rather than
   * stores, so a radius or rate change cannot leave a stale figure behind in prose.
   */
  coverage: {
    driveTitle: "What the visit costs",
    memberDriveTitle: "What your member visit fee costs",
    memberStandardBefore: "Standard fee $",
    memberSaves: " · member saves $",
    driveMilesBefore: "for",
    driveMilesAfter: "round-trip road miles",
    driveBodyBefore: "Worked at $1 per",
    driveBodyMiddle: "miles driven, with the straight line on the map stretched",
    driveBodyAfter: "x to allow for the road.",
    driveFlatBefore: "The trip works out to $",
    driveFlatMiddle: ", which is under the flat visit fee - so the usual fee stays $",
    driveFlatAfter: ". The trip is covered by that fee, not added to it.",
    drivePastBefore: "The trip works out to $",
    drivePastMiddle: ", which is over the flat $",
    drivePastTail: " visit fee - so the usual visit fee becomes $",
    drivePastAfter: ". It replaces the flat rate.",
    /**
     * The alternative to the whole calculation, so it sits under it. The town is the
     * heading because it is the thing a reader scanning the panel is looking for.
     */
    dropoffTitle: "Or drop it in",
    dropoffBody:
      "No visit fee applies, since I'm not riding out to you, and the bike can stay overnight or longer with no storage charge. Only the hours on the bike bill.",
    /**
     * The push, for the two cases where the curb genuinely beats a visit. Split around
     * each figure the panel computes, so a radius or fee change cannot leave a stale
     * number in the prose - and no town is named inside a sentence, because the town is
     * a setting and this copy has to survive the owner changing it.
     */
    dropoffWhyNearBefore: "You're within ",
    dropoffWhyNearMiddle: " miles of the curb, and a visit to you still carries the $",
    dropoffWhyNearAfter:
      " callout. That fee pays for the trip I make. Drop it at the curb and there is no trip, so there is no callout.",
    dropoffWhyPastBefore: "You're ",
    dropoffWhyPastMiddle:
      " miles outside the line I ride from, but the curb still takes the bike: about ",
    dropoffWhyPastAfter: " miles of driving for you, and no callout to pay.",
    dropoffPushBody:
      "The bike can stay overnight or longer with no storage charge. Only the hours on it bill, and you get an hours estimate before I start.",
    /** The drop-off offer beside the quote. {town} and {fee} are filled in by the panel. */
    drop: {
      near: "You're in the drop-off circle",
      past: "Bring it to me instead",
      free: "$0",
      freeLabel: "visit fee at the {town} curb",
      nearBody: "Drop the bike off and skip the ${fee} visit fee. It can stay overnight at no charge.",
      pastBody: "The curb is about {miles} miles from you. No visit fee, and the bike can stay overnight at no charge.",
    },
    legendDropoff: "Drop-off curb",
    map: {
      label: "3D map of California with highways, lakes and rivers, opened on the Bay Area. Tap a spot to see the visit fee there, or use the ZIP code box.",
      hint: "Tap anywhere for a quote",
      here: "You",
      zoomIn: "Zoom in",
      zoomOut: "Zoom out",
      all: "All of California",
      near: "Back to my area",
      keyRadius: "-mile service area",
      keyRoad: "Highway",
      keyWater: "Lakes and rivers",
    },
    mapCurbNote: "The tighter circle is how near the curb you have to be to drop the bike off instead.",
    dropoffBookTitle: "Book a curb drop-off",
    mapCreditBefore: "Distances are straight-line from",
    mapCreditAfter:
      "; the road will be longer. Map: US Census Bureau (public domain). ZIP centroids: GeoNames via zippopotam.us.",
    milesLead: "miles from",
    sideNoteTail: ", straight-line. Enter a ZIP, use your location, or tap the map.",
    zipLabel: "Your ZIP code",
    quoteCta: "Get my quote",
    quoteFee: "visit fee",
    quoteMemberFee: "member visit fee",
    quoteFrom: "Visit fee, from",
    quoteHow: "Enter a ZIP or tap the map. The route lights up with your price on it.",
    quoteFlat: "That covers the trip.",
    quoteDrive: "That's the cost of the drive, and it replaces the flat fee.",
    quoteLabor: "Labor is ${rate} an hour on top.",
    checkCta: "Check",
    checking: "Checking…",
    gpsCta: "Use my current location",
    gpsNote:
      "Location uses your phone, which is not always where the bike is. The ZIP is what I quote from.",
    verdict: {
      inside: "Inside the service area",
      edge: "Just past the line",
      outside: "Outside the service area"
    },
    limitWord: "mile limit",
    nearestLead: "nearest anchor",
    milesShort: "mi",
    insideBefore:
      "Yes, I can come to you. Send the bike model, what's wrong and your ZIP, and you'll get a",
    edgeBefore: "About",
    edgeAfter:
      "miles past the line. Still worth asking. I weigh a longer trip against the job before I say no.",
    outsideBefore: "Too far for a house call. The",
    outsideLink: "symptom library",
    outsideAfter:
      "has the same faults and the same fixes, and it helps you explain the problem to a local shop.",
    pickTitle: "Pick a point",
    pickBody:
      "A ZIP, your location, or a tap on the map. Nothing leaves the page until you send the booking form.",
    bookTitle: "Book the visit",
    askTitle: "Ask about this address",
    zipInvalid: "Five digits, like 95032.",
    zipNotFound: "Couldn't look that ZIP up.",
    zipMissing: "That ZIP isn't in the database. Check the digits.",
    zipOffline: "The ZIP service didn't answer. Tap the map instead.",
    zipNoCoords: "No coordinates for that ZIP.",
    gpsUnavailable: "This browser has no location service. Your ZIP works just as well.",
    gpsBlocked: "Location was blocked or timed out. Your ZIP gives the same answer.",
    mapNear: "near",
    mapPoint: "your point",
    youLead: "you",
    onTheMap: "on the map"
  },

  /**
   * The three policy pages, as data rather than markup.
   *
   * Every sentence here has to be something the code actually does, because a policy
   * that overstates the shop is worse than no policy: it is the document a dispute is
   * read against. So the retention numbers come from the TTLs in `functions/lib.ts`,
   * the third-party list from the outbound calls in `src`, and the refund page says how
   * to ask rather than promising a window nobody has chosen. Nothing here is legal
   * advice, and none of it computes - figures are split out into their own leaves.
   */
  legal: {
    updated: "December 22, 2026",
    updatedLead: "Last changed",
    footerLead: "The small print, in plain words:",
    termsLink: "Terms",
    privacyLink: "Privacy",
    refundLink: "Refunds",
    openLead: "Questions about this page? Email",
    backToShop: "Back to the repair service",
    backToPasses: "See the membership",
    terms: {
      h1: "Terms of use",
      lead:
        "Amp Workshop is one person: a technician who repairs e-bikes around Cupertino and writes the guides on this site. These are the terms for reading the site, asking for a repair, and buying a membership.",
      sections: [
        {
          h: "What this site is for",
          p: [
            "It is a teaching tool and a shop front. The troubleshooter walks you through checks and ranks the likely causes, and the labs show what your parts would add up to.",
            "The rankings are a best guess based on your answers and the words you type, not a certified diagnosis. Every figure on the site is an estimate - the prices are typical street prices, not quotes, and the labs are rough models rather than predictions for your bike.",
          ],
        },
        {
          h: "Safety comes before anything here",
          p: [
            "You are responsible for the bike that leaves your hands. Check bolt tightness and tire clearance before riding, and if you are not confident about the brakes or the steering, take it to a shop. Batteries are tested externally and replaced when faulty - never opened or repaired internally.",
            "Nothing on this site authorizes a modification. Whether you may ride at a given speed is a question for your local rules, and a bike changed past its limits stops being an ordinary bicycle in most places.",
          ],
        },
        {
          h: "Booking a repair",
          p: [
            "Send the model, the problem and your ZIP. I say what it is and what confirming it costs, then we choose the handoff: I come to you, or you drop it at the curb.",
            "Time starts on the bike, not on the trip or the nights it sits. I send an hours estimate before I start and stop if I go past it.",
          ],
          list: [
            "The rate is $60 an hour for a visit, plus a visit fee (the greater of $15 or the trip cost). A curbside drop-off is $40 an hour with no visit fee.",
            "A curbside drop-off close to home carries no visit fee.",
            "Payment is Zelle, cash or Apple Pay in person. A mobile visit I know will take over 1.5 hours needs a small Zelle deposit, which comes off the final bill. Small jobs and emergencies don't need one.",
            "Work runs seven days a week around a class schedule. Email is the fastest way to reach me. I usually reply within a few hours during the day.",
          ],
        },
        {
          h: "The membership",
          p: [
            "The membership renews automatically - monthly or yearly - and keeps renewing until you cancel. Charging happens through Stripe; this site never sees a card number.",
            "Cancel from your account page and the plan stops at the end of the period you already paid for. You keep access until then, and nothing else is charged.",
            "The visit-fee discount applies while a membership is running: 10% on monthly and 15% on yearly. It reduces the visit fee only - never labor, never parts. Stamp-card rewards cancel labor minutes instead, which is why one job can use both.",
          ],
        },
        {
          h: "Video calls and custom work",
          p: [
            "A video diagnosis call is $30 an hour, billed in whole hours and paid through Stripe after we agree on a time. It is advice from what I can see and hear on a call, not a hands-on inspection.",
            "Custom jobs and sponsorships start with a request. Nothing is agreed or charged until we have both said yes to a price in writing. Sponsored content is labeled as sponsored.",
          ],
        },
        {
          h: "The ride game and coins",
          p: [
            "Coins are a license to refill your battery inside this game. Coins you earn by riding also unlock frames. Looks and skins open with a code from a membership and stay open while it is active. Skins you win in the game, or unlocked with coins before, stay yours. Coins no longer buy skins. Motors, batteries and controllers are never sold for money or with a membership: you earn them by playing. Mythic parts are built from blueprints you earn by riding, plus coins you picked up in the game, never coins you bought. Coins are not money: they have no cash value, and they can't be traded, transferred or cashed out. Everything that changes how the bike rides can be reached by playing.",
            "Junkyard spins and race loot are earned by bringing in parts and finishing races. They are never sold, and the exact chance of every prize is shown on the spin screen.",
            "The other racers, including the daily boss, are computer players, and mythic parts exist only in the game.",
            "You need to be 13 or older to sign in, and 18 or older, or have a parent's permission, to buy anything. The stunts, speeds and crashes are fiction. Don't copy them on a real bike.",
          ],
        },
        {
          h: "Refunds and disputes",
          p: [
            "They are handled one at a time, by email. The refund page says what to expect and how to ask.",
          ],
        },
        {
          h: "Affiliate links",
          p: [
            "Some parts links earn a commission from qualifying purchases. The picks come from what works on the bench, and no one pays for a part to be recommended.",
          ],
        },
        {
          h: "What you send me",
          p: [
            "Your enquiry stays yours. Sending it tells me you have the right to send it and that you want a reply about that bike. Please do not send anything that is not yours to send.",
            "Corrections are welcome. One person wrote all of this, and there may be errors.",
          ],
        },
        {
          h: "The limits of what I can promise",
          p: [
            "The site is provided as it is. I do not promise that a figure is exactly right, that a page is always up, or that a diagnosis from an email is the same as one with the bike on a stand.",
            "This is not legal, tax or insurance advice, and it is not a substitute for the maker's own ratings and manuals.",
          ],
        },
        {
          h: "Where this applies",
          p: [
            "The shop runs out of Cupertino, California, in Santa Clara County. If something goes wrong, the first step is an email rather than a filing - most problems here are a misunderstanding about a part.",
          ],
        },
      ],
    },
    privacy: {
      h1: "Privacy",
      lead:
        "This site is built to need very little about you. It has no advertising pixels, and what it counts cannot be traced back to a person. Here is everything it does hold.",
      sections: [
        {
          h: "What is collected, and why",
          list: [
            "Booking form: your email or phone, the bike, your ZIP, your message, which page you sent it from, and a photo if you add one. It is what I need to reply, price the drive, and know which fault you mean.",
            "Suggestion box: what you think is wrong or missing, the page it is on, and an optional email so I can answer you.",
            "Requests page: your email or phone, your bike or project, times that suit you, and your message, so I can reply with a price.",
            "Signing in with Google: your name and email, so I can see who joined.",
            "Membership: the email on the payment, so the account page knows it is yours on a new device.",
            "The ride game: your best rides, coins and unlocks. They stay in your browser. If you sign in, a copy is stored under a one-way hash of your email, so they follow you to a new device.",
            "Racing friends: riders in your room see your rider name, gear score, bike and where you are on the map. None of it is kept after the race. If you send a run as a challenge link, that run is stored for 30 days and anyone with the link can open it.",
            "Friends list: if you open it while signed in, your rider name, level, gear score, net worth, card style, picked picture and best rides are stored under a one-way hash of your email. Riders you share your link with can add you and see them. They never see your email or your own photo.",
            "Your preferences: theme, accent color, language, sound. These stay in your own browser and are never sent anywhere.",
          ],
        },
        {
          h: "What is not collected",
          p: [
            "There are no marketing pixels and no social embeds on the pages. Viewing counts are one number per page per day, stored as a daily total.",
            "While a page is open I can see that someone is on it, whether it is a phone or a computer, the nearest city, the site they came from, and if they are filling in the booking form or riding a map. The open tab gets a random number that is never saved on your device and stops working when you close it. The last 30 page changes are kept for up to a day. I never see names, addresses or what you type this way, and a browser set to not be tracked is left out.",
            "The rate limiter needs to tell callers apart for an hour, and it does that with ten bytes of a one-way hash of your address. The stored key is not your address and cannot be turned back into one.",
          ],
        },
        {
          h: "Cookies",
          list: [
            "ampmember - 90 days - remembers that this browser holds a membership.",
            "ampguser - 30 days - the sign-in for your account page.",
            "ampdev - 12 hours - set only when the owner's code is entered.",
            "ampgstate - 10 minutes - a one-use guard on the sign-in redirect.",
          ],
        },
        {
          h: "Who else sees something",
          p: [
            "A handful of services are load-bearing. None of them get more than the piece they need.",
          ],
          list: [
            "Stripe: the card, the receipt and the renewal invoices. The payment happens on Stripe's page, so this site never handles a card number.",
            "Cloudflare: hosts the site, and Turnstile checks that a form was sent by a person. That check receives your IP address.",
            "Google: the optional sign-in for your account page, and the mail relay that sends the shop's own emails. The fonts on this site are served from this site itself.",
            "The ZIP lookup: when you type a ZIP on the coverage page, your browser asks zippopotam.us for that town. It is the five digits you typed and nothing about who typed them.",
            "Amazon: only if you click a parts link. Your browser goes to amazon.com carrying the part you searched for.",
            "The free diagnosis: when a sentence you type lands on nothing in this site's own word-matching, that one sentence goes to Cloudflare's Workers AI, which answers with the name of a guide page. Nothing the model writes is ever shown, and the request carries no id, no cookie and no page address. Cloudflare states it does not train on that content and keeps no copy of it once the answer is delivered.",
          ],
        },
        {
          h: "Location",
          p: [
            "The map can ask your browser where you are. That is optional, the coordinates stay in your browser, and typing a ZIP gives the same answer.",
            "One thing to know: if you use it and then send the booking form, the place name it produced can end up inside the message I store. Do not turn it on if you would rather I did not have that.",
          ],
        },
        {
          h: "How long anything is kept",
          p: [
            "Most records expire on their own. Payment records outlive the subscription they describe so that a charge stays traceable, and coins stay as long as your account does, because you may have paid for them.",
          ],
          list: [
            "A note that you joined, wrote, paid or left a review, with your name or email: 180 days.",
            "A repair enquiry: 180 days. Two seasons of riding is long enough.",
            "A saved bike and its notes: 90 days of not being opened.",
            "A suggestion: 180 days at most, and only the newest 300 are kept at any moment.",
            "A review you leave: 180 days at most, and only the newest 300 are kept. Nothing you write is shown to anyone unless I choose to publish it.",
            "Payment records: 400 days, alongside what Stripe keeps on its side.",
            "Coins, unlocks, ride stats and your friends list saved to an account: until you ask me to delete them. Removing a friend works right away on both sides, and an invite to a race lasts 15 minutes.",
            "Daily view counts: 400 days, as totals.",
            "An instant guess: 14 days, kept as a one-way hash of the sentence and the guide names it picked - never the sentence itself.",
          ],
        },
        {
          h: "Your choices",
          p: [
            "A saved bike on this browser can be deleted by you, from the account page, without asking me. Anything else - an enquiry, a suggestion, a review you left, a wrong detail - send me the email or the page and I will remove it.",
            "You can refuse the ZIP, refuse the location, and clear your own browser storage at any time. None of it locks the free diagnosis away.",
          ],
        },
        {
          h: "Children",
          p: [
            "This is a repair shop with a technical library and a riding game. It is not aimed at children under 13, and they should not sign in or buy anything. I do not knowingly collect information from anyone who is not old enough to book their own bike repair.",
          ],
        },
      ],
    },
    refund: {
      h1: "Refunds and cancellations",
      lead:
        "There is no refund form and no automated process, because there is no support queue - there is one person with an inbox. Every one of these starts with an email, and most are settled the same day.",
      sections: [
        {
          h: "Stopping a membership",
          p: [
            "Cancel from your account page and that is the whole process: the plan ends at the close of the period you already paid for, you keep access until then, and nothing further is charged.",
            "You do not need to explain why, and there is no offer you have to click past. Changing between monthly and yearly is on the same page, and Stripe prorates the change on the next invoice.",
          ],
        },
        {
          h: "A partial period",
          p: [
            "A paid period is not normally refunded part-way through, because the guides opened the moment it cleared and the discount is yours to use any time in it.",
            "That has exceptions. If you were charged after cancelling, charged twice, or charged for a plan you did not agree to, say so and I will reverse it.",
          ],
        },
        {
          h: "Coins and video calls",
          p: [
            "Unspent coins can be refunded within 14 days of buying them. Coins you have already spent can't, unless something went wrong or the law where you live says otherwise. If a child bought them without permission, email me and I will sort it out.",
            "Cancel a video call any time before it starts for a full refund. If I miss it, you get your money back or a new time, your choice.",
          ],
        },
        {
          h: "A repair that did not hold",
          p: [
            "Write before booking anything else. Tell me the bike, roughly when the job was, and what it is doing now.",
            "I will look at it again before either of us spends more money, and say plainly if the fault was mine.",
            "If a job was never started, you are not billed for it. Time starts on the bike.",
          ],
        },
        {
          h: "A checkout you walked away from",
          p: [
            "Nothing was charged. Closing the payment page before it finishes leaves no record of a sale and no recurring plan.",
          ],
        },
        {
          h: "If you would rather go through your bank",
          p: [
            "You can dispute a charge with your card issuer, and Stripe's receipt is the paper trail for it. Please email me first. A dispute costs both of us more than the twelve dollars usually involved, and I would rather fix it.",
          ],
        },
      ],
    },
  },

  /**
   * The renewal consent, which is a separate agreement rather than a clause buried in
   * the terms. California's automatic renewal rules ask for consent to the renewal
   * itself, given on its own, before the billing information is confirmed - so this
   * sits next to the buy buttons and gates them, on both surfaces that sell a plan.
   *
   * `version` is the fingerprint of what a buyer was shown. The server stores it with
   * the attempt so that a charge a year later can be answered with the wording that
   * covered it. Bump it whenever the lines below change.
   */
  consent: {
    version: "2026-12-06",
    heading: "Before you pay",
    box: "I agree that this membership renews automatically until I cancel.",
    chargedBefore: "You'll be charged ",
    /** Joins the two tier prices, which are read from the cards themselves rather than retyped. */
    priceJoin: " or ",
    chargedAfter: " today, then the same amount on the same schedule until you cancel.",
    cancelLine: "Cancel from your account at any time before the renewal date, and nothing further is charged.",
    docsBefore: "Reading it first: ",
    error: "Tick the renewal box to open checkout.",
  },

  /** Shown after a failed form or checkout: the two direct ways to reach the shop. */
  contactFallback: {
    mailBefore: "Or email me at ",
    orCall: " or call ",
    after: ".",
  },

}
