/**
 * What a sentence is about before any fault is looked for: something dangerous, or a question
 * for the shop. The fault search only ever answers with faults, so without this "do you come to
 * San Jose" gets a part name and "no brakes" gets an easy fix. `npm run diagnosis:check` scores it.
 */
export type Danger = "battery" | "ride";

const PACK = String.raw`(?:battery|batteries|pack|cells?|charger)`;
const near = (a: string, b: string) => new RegExp(String.raw`\b${a}\b[^.!?]{0,40}\b${b}|\b${b}\w*\b[^.!?]{0,30}\b${a}\b`);

const BATTERY_DANGER = [
  near(PACK, String.raw`(?:swell|swollen|puff|bulg|bloat|expand|hiss|leak|smok|smell|burn|fire|melt|spark|popp|explo|crush|punctur|crack|dent|sizzl)`),
  near(PACK, String.raw`(?:(?:too|very|really|super|getting|gets|got|so|is|extremely) (?:\w+ )?hot|hot to touch|overheat)`),
  near(PACK, String.raw`(?:fell in|under ?water|submerged|soaked|got wet|flooded)`),
];

const PARTS = String.raw`(?:frame|fork|handle ?bars?|stem|axle|wheel|rim|swing ?arm|steerer|crank)`;
const RIDE_DANGER = [
  /\b(?:no|zero|lost(?: my| the| all)?|without|have no) (?:\w+ )?(?:brakes?|braking)\b(?! (?:light|noise|squeal|squeak|rub|issue|problem|sensor|cut))/,
  /\bbrakes? (?:\w+ ){0,2}(?:fail\w*|gave out|went out|(?:dont|do not|doesnt|not|isnt|arent|stopped|quit) (?:work\w*|stop\w*|grab\w*)|snapped|broke)\b/,
  /\b(?:cant|cannot|wont|doesnt|does not|will not) (?:stop|brake|slow down)\b(?=\s*(?:$|[.,!?]|(?:the |my )?bike|it\b|when|fast|quick|in\b|at\b|on\b|down|accel|mov|going|roll|well|proper|safe|i\b|me\b|anymore|and))/,
  /\bbrake (?:cable|line|hose|lever) (?:\w+ )?(?:snapped|broke\w*|cut|fell|came off)\b/,
  /\bmotor\b.{0,20}\b(?:wont stop|doesnt stop|keeps (?:going|running|spinning)|stuck on)\b/,
  /\bthrottle\b.{0,20}\b(?:stuck|stays on|wont (?:let go|release|shut off|turn off|stop))|\bstuck\b.{0,10}\bthrottle\b/,
  /^(?!.*\b(?:alarm|display|screen|lights?|headlight|horn|power|range|battery)\b).*\b(?:accelerat\w*|takes? off|took off|goes|moves|runs|speeds up)\b.{0,15}\b(?:by itself|on its own|alone)\b|\brunaway\b/,
  new RegExp(String.raw`\b${PARTS}\b.{0,14}\b(?:cracks?|cracked|snapp\w*|broke in half|split)\b|\b(?:cracks?|cracked|snapped|split) (?:in (?:the |my )?)?(?:\w+ )?${PARTS}\b`),
  /\b(?:front wheel|back wheel|rear wheel|wheel|axle|handle ?bars?|stem|fork|axle nut)\b.{0,14}\b(?:is|are|got|came|feels?|fell|falling|almost)\b.{0,14}\b(?:loose|off)\b|\bloose (?:front |rear |back )?(?:wheel|axle|handle ?bars?|stem|fork)\b/,
];

/** Words only a machine on fire earns, whatever part they sit beside. */
const BURNING = /\b(?:burnt?|burning) smell|smells? (?:like )?(?:burn\w*|smoke|nail polish)|\b(?:smok(?:e|ing)|on fire|flames|caught fire)\b/;

const plain = (text: string) => text.toLowerCase().replace(/['’]/g, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export function dangerIn(typed: string): Danger | null {
  const t = toEnglish(typed);
  if (BATTERY_DANGER.some((r) => r.test(t)) || BURNING.test(t)) return "battery";
  return RIDE_DANGER.some((r) => r.test(t)) ? "ride" : null;
}

export type ShopTopic = "codes" | "price" | "area" | "hours" | "book" | "battery" | "tuneup" | "parts" | "vehicles" | "brand" | "upgrade" | "ask";

/** First match wins, so the narrow questions come before the wide ones. */
const SHOP: [ShopTopic, RegExp][] = [
  ["codes", /\b(?:error|fault|code|err)(?: code)? ?(?:number |no )?e?-?\d{1,3}\b|\be-?\d{2}\b/],
  ["ask", /\b(?:assembl(?:e|ing)\b|(?:bike|bicycle) assembly|(?:put|build)(?:ing)? (?:my |a |the |together )?(?:\w+ ){0,3}(?:from|out of) (?:the |a )?box|put(?:ting)? (?:\w+ ){0,3}together|(?:inspect\w*|check(?: out)?|look at) (?:a |the )?(?:used|second ?hand)[\w ]*|before i buy(?: it)?|pre ?purchase[\w ]*|(?:fleet|company|business|rental|delivery) (?:of )?(?:e ?)?bikes?(?: repairs?)?|fleet|convert (?:my |a )?(?:\w+ )?bike[\w ]*|conversion kit)\b/],
  ["battery", /\b(?:(?:install|replace|fit|swap|buy|sell)(?:ing)? (?:me )?(?:a |an |my |the )?(?:new |replacement |spare )?battery|new battery|battery (?:replacement|swap)|replacement battery)\b/],
  ["upgrade", /\b(?:upgrad(?:e|es|ing))\b(?: (?:my |the )?(?:e ?)?bike)?(?: to \d+ ?[vw]\w*)?/],
  ["tuneup", /\b(?:tune ?-?up|tuneup|(?:yearly|annual|regular|general|routine|basic|pre ?season) (?:safety )?(?:service|servicing|maintenance|check(?: ?up)?)|safety check|winteri[sz]e|full service|check ?up|maintenance)\b/],
  ["parts", /\b(?:can you |do you |need someone to |will you |i need |need )?(?:install|installing|fit|swap|replace)(?: (?:my|a|an|the|new))* (?:controller|display|motor|brakes?|brake pads|rotors?|tires?|tubes?|chain|throttle|headlight|lights?|fork|shock|handle ?bars?)\b/],
  ["price", /\b(?:how much (?:do you charge|does it cost|would it cost|is it|to|for|will it cost)|prices?|pricing|your rates?|hourly rate|quotes?|estimates?|cost(?:s)? (?:of|to|for)|whats it cost|free quote)\b/],
  ["area", /\b(?:do you (?:come|go|travel|ride|service|cover|drive)\b(?: (?:out|to|in|over))*(?: [a-z ]+)?|(?:where are you|your (?:address|location)|near me|service area|come to me|house call|pick ?up|drop ?off)[\w ]*)/],
  ["hours", /\b(?:are you open[\w ]*|(?:your|opening|business) hours|what time[\w ]*|open (?:today|tomorrow|now|on [\w]+)|weekends?|same day)\b/],
  ["book", /\b(?:book(?:ing)?(?: a| an)?(?: (?:repair|visit|appointment|service|job))?|appointment|schedule(?: a)?(?: (?:repair|visit|service))?|contact you|phone number|talk to (?:you|someone))\b/],
  ["vehicles", /\b(?:do you |can you |will you )?(?:(?:fix|repair|work on|service)(?:ing)? )?(?:my |a |an )?(?:e ?-?)?(?:scooters?|one ?-?wheels?|motorcycles?|motorbikes?|mountain bikes?|regular bikes?)\b/],
  ["brand", /\b(?:do you|can you|will you) (?:fix|repair|work on|service|know|handle|do) (?!it\b|this\b|that\b|my\b|flat|brake)[\w -]+/],
];

export interface ShopAsk {
  topic: ShopTopic;
  /** The sentence without the question, so "how much to fix a flat tire" still opens the flat guide. */
  rest: string;
}

/** Names that carry no fault, left over once the question is taken out. */
const FILLER = /\b(?:do|can|will|you|i|me|my|a|an|the|to|for|it|is|of|on|in|fix|fixed|repair|repairs|repaired|please|need|want|get|my|bike|ebike|e|electric|much|how|cost|new|and|hi|hello|hey|with|someone|help|service)\b/g;

export function shopAsk(typed: string): ShopAsk | null {
  if (dangerIn(typed)) return null;
  const t = toEnglish(typed).replace(/[^a-z0-9 -]/g, " ").replace(/ +/g, " ").trim();
  for (const [topic, re] of SHOP) {
    const hit = re.exec(t);
    if (!hit) continue;
    const left = `${t.slice(0, hit.index)} ${t.slice(hit.index + hit[0].length)}`.trim();
    /* A repair that is asked for by name is the answer itself, and a brand or a town left over is not a fault. */
    const rest = topic === "price" || topic === "book" || topic === "hours" || topic === "vehicles" || topic === "upgrade" ? left : topic === "codes" ? t : "";
    return { topic, rest: rest.replace(FILLER, " ").replace(/[^a-z]/g, "").length > 2 ? rest : "" };
  }
  return null;
}

/**
 * The common complaints in Spanish and Chinese, turned into the words the guides use. A short list
 * on purpose: anything it misses still goes to the model, or to the contact buttons.
 */
const WORDS: [RegExp, string][] = [
  [/\bno (?:prende|enciende|arranca)\b/g, " wont turn on "],
  [/\bno (?:se )?carga(?: (?:la|mi))?(?: bateria)?\b|\bbateria no (?:se )?carga\b/g, " battery wont charge "],
  [/\b(?:llanta|rueda|goma|neumatico)s? (?:ponchada|pinchada|desinflada|baja)s?\b|\bponchadura\b/g, " flat tire "],
  [/\b(?:sin frenos|no frena|no tengo frenos|(?:los )?frenos no (?:sirven|funcionan|frenan))\b/g, " brakes dont work "],
  [/\bfrenos? (?:\w+ )?(?:rechinan?|chillan?|hacen? ruido)\b/g, " brakes squeal "],
  [/\bbateria (?:esta )?(?:hinchada|inflada)\b/g, " battery is swollen "],
  [/\bbateria (?:esta |se pone )?(?:muy )?caliente\b/g, " battery is very hot "],
  [/\bbateria (?:dura poco|se acaba rapido|se descarga rapido)\b/g, " battery dies fast "],
  [/\bmotor (?:no (?:funciona|sirve|jala|anda))\b/g, " motor not working "],
  [/\bmotor hace ruido\b/g, " motor making noise "],
  [/\bacelerador no (?:funciona|sirve)\b/g, " throttle not working "],
  [/\bacelerador (?:\w+ )?(?:pegado|atorado|trabado)\b/g, " throttle stuck "],
  [/\bpantalla (?:no (?:prende|enciende|funciona)|negra|apagada)\b/g, " display blank "],
  [/\b(?:se (?:salio|cayo) la cadena|cadena (?:suelta|salida))\b/g, " chain fell off "],
  [/\b(?:sale humo|echa humo|humo)\b/g, " smoke "],
  [/\bhuele a quemado\b/g, " smells burnt "],
  [/\b(?:cuanto (?:cobran?|cuesta|vale)|precios?)\b/g, " how much do you charge "],
  [/电池.{0,4}(?:充不进|不充电|充不了|无法充)电?|充不进电|充不上电|不能充电/g, " battery wont charge "],
  [/电池.{0,4}(?:鼓包|膨胀|鼓起)/g, " battery is swollen "],
  [/电池.{0,4}(?:很烫|发烫|过热)/g, " battery is very hot "],
  [/冒烟|着火/g, " smoke "],
  [/刹车.{0,3}(?:异响|响|噪音|尖叫)/g, " brakes squeal "],
  [/刹车.{0,3}(?:失灵|不灵|没用|坏)|没有刹车/g, " brakes dont work "],
  [/(?:开不了机|不能开机|没反应|打不开)/g, " wont turn on "],
  [/(?:爆胎|轮胎没气|漏气|扎胎)/g, " flat tire "],
  [/(?:电机|马达).{0,3}(?:不转|不工作|没反应|坏)/g, " motor not working "],
  [/(?:掉链子|链条掉)/g, " chain fell off "],
  [/多少钱|价格|收费/g, " how much do you charge "],
];

export function toEnglish(typed: string): string {
  const t = plain(typed);
  const out = WORDS.reduce((s, [re, to]) => s.replace(re, to), t);
  return out === t ? t : out.replace(/ +/g, " ").trim();
}
