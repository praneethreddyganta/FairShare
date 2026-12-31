// Egg banter. Off by default; each person picks a language for what they see. Written in English letters.
export type Meme = "off" | "te" | "en" | "hi";
export type Moment = "few" | "some" | "many" | "missing" | "weekMore" | "weekLess";

export const MEME_CHOICES: { key: Meme; name: string; sample: string }[] = [
  { key: "off", name: "No dialogues", sample: "Just the facts." },
  { key: "te", name: "Telugu", sample: "Telugu in English letters, with swear words." },
  { key: "en", name: "English", sample: "English roasts, with some swearing." },
  { key: "hi", name: "Hindi", sample: "Hindi in English letters, with swear words." },
];

// {n} = eggs just logged, or eggs in the last 7 days for the weekly ones
const LINES: Record<Exclude<Meme, "off">, Record<Moment, string[]>> = {
  te: {
    few: ["{n} eggs mathramena ra?", "{n} eggs eh na? Diet aa, erripuka?", "Intha takkuva? Kadupu nindinda ra nee?"],
    some: ["{n} eggs. Parledu ra, manishi laga thinnav.", "{n} eggs lepesav mama, kaani inka saripovu."],
    many: ["{n} gudlu dhengi thinnav ga!", "{n} eggs aa? Kodi ni kuda vadalava ra?", "{n} eggs okkadive! Nee kadupa, godown aa ra?"],
    missing: ["Eggs log chey ra erripuka!", "Thinnadi gurthu ledha? Log chey ra bey.", "Dongatanam ga thini log cheyava ra?"],
    weekMore: ["Ee week {n} eggs. Eggulu dhengi thini penchesav ga!", "Ee week {n}. Capacity baaga perigindi ra mama."],
    weekLess: ["Ee week {n} eggs eh. Capacity madichi pettava ra?", "Ee week {n} matrame. Aakali chachipoyinda, erripuka?"],
  },
  en: {
    few: ["Only {n}? Are you on a damn diet?", "{n}. That's a snack for an ant.", "Just {n}? Weak."],
    some: ["{n} eggs. Respectable, I guess.", "{n} down. The hens noticed."],
    many: ["{n} eggs? You greedy beast!", "{n} eggs. Save some for the others, damn it.", "{n}! Are you hatching something in there?"],
    missing: ["Log your damn eggs!", "Ate them in secret, did you? Log it.", "No eggs logged. Suspicious as hell."],
    weekMore: ["{n} eggs this week. Somebody's bulking like crazy.", "{n} this week. Your stomach got a damn upgrade."],
    weekLess: ["Only {n} this week. Lost your mojo?", "{n} this week. The hens think you quit."],
  },
  hi: {
    few: ["Bas {n} ande? Diet pe hai kya be?", "{n} hi? Chidiya hai kya saale?"],
    some: ["{n} ande. Theek hai, insaan jaisa khaya.", "{n} thoos liye. Chalega."],
    many: ["{n} ande pel diye saale!", "{n} ande? Pet hai ya godown be?", "{n}! Murgi ko bhi nahi chhodega kya?"],
    missing: ["Ande log kar na be, kamine!", "Chupke se kha gaya kya? Log kar saale."],
    weekMore: ["Is hafte {n} ande. Pehelwan ban raha hai kya be?", "Is hafte {n}. Bhookh badh gayi saale ki."],
    weekLess: ["Is hafte sirf {n} ande. Dum nikal gaya kya?", "Is hafte {n} hi. Kanjoosi chal rahi hai?"],
  },
};

export const momentFor = (qty: number): Moment => (qty <= 2 ? "few" : qty >= 6 ? "many" : "some");

/** `seed` picks the variant, so the same entry always gets the same line */
export function memeLine(meme: Meme | undefined, moment: Moment, n: number, seed: string): string | null {
  if (!meme || meme === "off" || !LINES[meme]) return null;
  const lines = LINES[meme][moment];
  const h = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 0);
  return lines[h % lines.length].replace("{n}", String(n));
}

const DAY = 86_400_000;

/** the last 7 days against the 7 before; null when there is nothing to compare or no change */
export function weekMoment(logs: { memberId: string; qty: number; at: string }[], memberId: string, now = Date.now()) {
  let week = 0;
  let before = 0;
  for (const l of logs) {
    if (l.memberId !== memberId) continue;
    const age = now - new Date(l.at).getTime();
    if (age < 7 * DAY) week += l.qty;
    else if (age < 14 * DAY) before += l.qty;
  }
  if (!before || week === before) return null;
  return { moment: (week > before ? "weekMore" : "weekLess") as Moment, week };
}
