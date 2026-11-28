const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

export function normalizeDevanagariDigits(input: string): string {
  return input.replace(/[०-९]/g, (ch) => DEVANAGARI_DIGITS[ch] ?? ch);
}

// Comprehensive 0-99 dictionary in Roman Hinglish, English, and Devanagari
const NUMBER_WORDS: Record<string, number> = {
  // 0-10
  shunya: 0, zero: 0, 'शून्य': 0, 'जीरो': 0,
  ek: 1, one: 1, 'एक': 1,
  do: 2, two: 2, 'दो': 2,
  teen: 3, tin: 3, three: 3, 'तीन': 3,
  chaar: 4, char: 4, four: 4, 'चार': 4,
  paanch: 5, panch: 5, five: 5, 'पांच': 5, 'पाँच': 5,
  chhe: 6, che: 6, chhah: 6, six: 6, 'छह': 6, 'छे': 6,
  saat: 7, sat: 7, seven: 7, 'सात': 7,
  aath: 8, ath: 8, eight: 8, 'आठ': 8,
  nau: 9, no: 9, nine: 9, 'नौ': 9,
  das: 10, dus: 10, ten: 10, 'दस': 10,

  // 11-20
  gyaarah: 11, gyarah: 11, eleven: 11, 'ग्यारह': 11,
  baarah: 12, barah: 12, twelve: 12, 'बारह': 12,
  terah: 13, thirteen: 13, 'तेरह': 13,
  chaudah: 14, chaudahva: 14, fourteen: 14, 'चौदह': 14,
  pandrah: 15, pandra: 15, fifteen: 15, 'पंद्रह': 15, 'पन्द्रह': 15,
  solah: 16, sixteen: 16, 'सोलह': 16,
  satrah: 17, seventeen: 17, 'सत्रह': 17,
  atharah: 18, attharah: 18, eighteen: 18, 'अठारह': 18, 'अट्ठारह': 18,
  unnees: 19, unnis: 19, nineteen: 19, 'उन्नीस': 19,
  bees: 20, bis: 20, twenty: 20, 'बीस': 20,

  // 21-30
  ikkees: 21, ikkis: 21, ikis: 21, 'इक्कीस': 21,
  baees: 22, bais: 22, 'बाईस': 22,
  teees: 23, teis: 23, 'तेईस': 23,
  chaubees: 24, chaubis: 24, 'चौबीस': 24,
  pachchees: 25, pachchis: 25, pachis: 25, 'पच्चीस': 25,
  chhabbees: 26, chhabbis: 26, chhabis: 26, 'छब्बीस': 26,
  sattaees: 27, sattais: 27, 'सत्ताईस': 27,
  atthaees: 28, atthais: 28, 'अट्ठाईस': 28,
  untees: 29, untis: 29, 'उनतीस': 29,
  tees: 30, tis: 30, thirty: 30, 'तीस': 30,

  // 31-40
  ikattees: 31, ikattis: 31, iktis: 31, 'इकतीस': 31,
  battees: 32, battis: 32, 'बत्तीस': 32,
  taintees: 33, tentis: 33, 'तैंतीस': 33,
  chauntees: 34, chauntis: 34, 'चौंतीस': 34,
  paintees: 35, paintis: 35, pentis: 35, 'पैंतीस': 35,
  chhattees: 36, chhattis: 36, 'छत्तीस': 36,
  saintees: 37, saintis: 37, 'सैंतीस': 37,
  adtees: 38, adtis: 38, 'अड़तीस': 38,
  untaalees: 39, untalis: 39, 'उनतालीस': 39,
  chaalees: 40, chalis: 40, forty: 40, 'चालीस': 40,

  // 41-50
  iktaalees: 41, iktalis: 41, 'इकतालीस': 41,
  bayaalees: 42, bayalis: 42, 'बयालीस': 42,
  taintaalees: 43, taintalis: 43, 'तैंतालीस': 43,
  chavaalees: 44, chawalis: 44, 'चवालीस': 44,
  paintaalees: 45, paintalis: 45, 'पैंतालीस': 45,
  chhiyaalees: 46, chhiyalis: 46, 'छियालीस': 46,
  saintaalees: 47, saintalis: 47, 'सैंतालीस': 47,
  adtaalees: 48, adtalis: 48, 'अड़तालीस': 48,
  unchaas: 49, unchas: 49, 'उनचास': 49,
  pachaas: 50, pachas: 50, fifty: 50, 'पचास': 50,

  // 51-60
  ikyaavan: 51, ikyavan: 51, ikavan: 51, ikyawan: 51, 'इक्यावन': 51, 'इक्याबन': 51,
  baavan: 52, bawan: 52, 'बावन': 52,
  tirepan: 53, tirpan: 53, 'तिरेपन': 53, 'तिरपन': 53,
  chauvan: 54, chauwan: 54, 'चौवन': 54,
  pachpan: 55, 'पचपन': 55,
  chhappan: 56, chhapan: 56, 'छप्पन': 56,
  sattaavan: 57, sattavan: 57, 'सत्तावन': 57,
  atthaavan: 58, atthavan: 58, 'अट्ठावन': 58,
  unsath: 59, 'उनसठ': 59,
  saath: 60, sath: 60, sixty: 60, 'साठ': 60,

  // 61-70
  iksath: 61, 'इकसठ': 61,
  baasath: 62, basath: 62, 'बासठ': 62,
  tirsath: 63, tiresath: 63, 'तिरसठ': 63,
  chaunsath: 64, chausath: 64, 'चौंसठ': 64,
  painsath: 65, pensath: 65, 'पैंसठ': 65,
  chhiyaasath: 66, chhiyasath: 66, 'छियासठ': 66,
  sadsath: 67, sarsath: 67, 'सड़सठ': 67,
  adsath: 68, arsath: 68, 'अड़सठ': 68,
  unhattar: 69, 'उनहत्तर': 69,
  sattar: 70, seventy: 70, 'सत्तर': 70,

  // 71-80
  ikhattar: 71, 'इकहत्तर': 71,
  bahattar: 72, 'बहत्तर': 72,
  tihattar: 73, 'तिहत्तर': 73,
  chauhattar: 74, 'चौहत्तर': 74,
  pachhattar: 75, 'पचहत्तर': 75,
  chhihattar: 76, 'छिहत्तर': 76,
  sathattar: 77, satattar: 77, 'सतहत्तर': 77,
  athhattar: 78, atthattar: 78, 'अठहत्तर': 78,
  unnaasi: 79, unasi: 79, 'उनासी': 79,
  assi: 80, eighty: 80, 'अस्सी': 80,

  // 81-90
  ikyaasi: 81, ikyasi: 81, 'इक्यासी': 81,
  bayaasi: 82, bayasi: 82, 'बयासी': 82,
  tiraasi: 83, tirasi: 83, 'तिरासी': 83,
  chauraasi: 84, chaurasi: 84, 'चौरासी': 84,
  pachaasi: 85, pachasi: 85, 'पचासी': 85,
  chhiyaasi: 86, chhiyasi: 86, 'छियासी': 86,
  sattaasi: 87, sattasi: 87, 'सत्तासी': 87,
  atthaasi: 88, atthasi: 88, 'अट्ठासी': 88,
  navaasi: 89, navasi: 89, 'नवासी': 89,
  nabbe: 90, ninety: 90, 'नब्बे': 90,

  // 91-99
  ikyaanve: 91, ikyanve: 91, 'इक्यानवे': 91,
  baanve: 92, banve: 92, 'बानवे': 92,
  tiraanve: 93, tiranve: 93, 'तिरानवे': 93,
  chauraanve: 94, chauranve: 94, 'चौरानवे': 94,
  pachaanve: 95, pachanve: 95, 'पचानवे': 95,
  chhiyaanve: 96, chhiyanve: 96, 'छियानवे': 96,
  sattaanve: 97, sattanve: 97, 'सत्तानवे': 97,
  atthaanve: 98, atthanve: 98, 'अट्ठानवे': 98,
  ninyaanve: 99, ninyanve: 99, ninanve: 99, 'निन्यानवे': 99,
};

const MULTIPLIERS: Record<string, number> = {
  sau: 100, so: 100, hundred: 100, 'सौ': 100,
  hazaar: 1000, hazar: 1000, hajar: 1000, thousand: 1000, 'हज़ार': 1000, 'हजार': 1000,
  lakh: 100000, lac: 100000, lakhs: 100000, 'लाख': 100000,
  crore: 10000000, karod: 10000000, 'करोड़': 10000000,
};

const FRACTIONS: Record<string, { type: 'fixed' | 'add' | 'sub'; value: number }> = {
  dedh: { type: 'fixed', value: 1.5 },
  'डेढ़': { type: 'fixed', value: 1.5 },
  'डेढ': { type: 'fixed', value: 1.5 },
  dhai: { type: 'fixed', value: 2.5 },
  dhaai: { type: 'fixed', value: 2.5 },
  'ढाई': { type: 'fixed', value: 2.5 },
  saadhe: { type: 'add', value: 0.5 },
  sadhe: { type: 'add', value: 0.5 },
  'साढ़े': { type: 'add', value: 0.5 },
  'साढे': { type: 'add', value: 0.5 },
  paune: { type: 'sub', value: 0.25 },
  pone: { type: 'sub', value: 0.25 },
  'पौने': { type: 'sub', value: 0.25 },
  sava: { type: 'add', value: 0.25 },
  sawa: { type: 'add', value: 0.25 },
  'सवा': { type: 'add', value: 0.25 },
};

export interface ParsedAmountResult {
  amount: number | null;
  matchedSpan: string;
}

function isNumberToken(tok: string): boolean {
  if (/^\d+(?:\.\d+)?k?$/.test(tok)) return true;
  if (tok in NUMBER_WORDS) return true;
  if (tok in MULTIPLIERS) return true;
  if (tok in FRACTIONS) return true;
  return false;
}

/**
 * Parses a contiguous sequence of Hindi/Devanagari/English/mixed number tokens.
 * Supports:
 *  - "paanch sau", "दो सौ", "2 hazaar paanch sau", "1.5 lakh"
 *  - "dedh sau" (150), "dhai hazaar" (2500), "saadhe teen sau" (350)
 *  - "paune do sau" (175), "paune sau" (75), "sava sau" (125), "sava do hazaar" (2250)
 *  - "500", "₹1,250", "5k", "५००"
 */
export function evaluateNumberTokens(tokens: string[]): number | null {
  if (tokens.length === 0) return null;

  let total = 0;
  let current = 0;
  let hasAny = false;
  let pendingFraction: { type: 'fixed' | 'add' | 'sub'; value: number } | null = null;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];

    // Numeric literal e.g. "500", "1.5", "5k"
    const kMatch = tok.match(/^(\d+(?:\.\d+)?)k$/);
    if (kMatch) {
      const val = parseFloat(kMatch[1]) * 1000;
      current += val;
      hasAny = true;
      continue;
    }

    if (/^\d+(?:\.\d+)?$/.test(tok)) {
      let num = parseFloat(tok);
      if (pendingFraction) {
        if (pendingFraction.type === 'add') num = num + pendingFraction.value;
        else if (pendingFraction.type === 'sub') num = Math.max(0, num - pendingFraction.value);
        pendingFraction = null;
      }
      current += num;
      hasAny = true;
      continue;
    }

    if (tok in FRACTIONS) {
      const frac = FRACTIONS[tok];
      if (frac.type === 'fixed') {
        current = frac.value;
        hasAny = true;
      } else {
        pendingFraction = frac;
        hasAny = true;
      }
      continue;
    }

    if (tok in NUMBER_WORDS) {
      let num = NUMBER_WORDS[tok];
      if (pendingFraction) {
        if (pendingFraction.type === 'add') num = num + pendingFraction.value;
        else if (pendingFraction.type === 'sub') num = Math.max(0, num - pendingFraction.value);
        pendingFraction = null;
      }
      current += num;
      hasAny = true;
      continue;
    }

    if (tok in MULTIPLIERS) {
      const mult = MULTIPLIERS[tok];
      let base = current;
      if (pendingFraction) {
        // Handle "paune sau" (0.75 * 100), "sava sau" (1.25 * 100), "saadhe sau" (1.5 * 100)
        if (pendingFraction.type === 'add') base = 1 + pendingFraction.value;
        else if (pendingFraction.type === 'sub') base = 1 - pendingFraction.value;
        pendingFraction = null;
      } else if (base === 0) {
        base = 1;
      }
      if (mult >= 1000) {
        total += base * mult;
        current = 0;
      } else {
        // sau (100)
        current = base * mult;
      }
      hasAny = true;
      continue;
    }
  }

  // Edge case: standalone "dedh" / "dhai" without multiplier
  if (pendingFraction) {
    if (pendingFraction.type === 'add') current += pendingFraction.value;
    else if (pendingFraction.type === 'sub') current += 1 - pendingFraction.value;
  }

  if (!hasAny) return null;
  const result = Math.round((total + current) * 100) / 100;
  return result > 0 ? result : null;
}

/**
 * Extracts the primary monetary amount from a voice/text phrase.
 * Handles Devanagari digits, commas in numbers, ₹/rs prefixes, and mixed Hindi/English words.
 */
export function parseHindiAmount(input: string): ParsedAmountResult {
  // Normalize Devanagari digits, remove currency symbols and commas inside numbers
  const withDigits = normalizeDevanagariDigits(input)
    .replace(/₹/g, ' ')
    .replace(/(\d),(\d)/g, '$1$2')
    .replace(/(\d),(\d)/g, '$1$2')
    .toLowerCase();

  // Split preserving word/number tokens (Devanagari + combining matras \p{M} + Latin + digits + decimal)
  const rawTokens = withDigits
    .replace(/[^\p{L}\p{M}\p{N}.]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  // Find longest/best contiguous run of number tokens
  let bestTokens: string[] = [];
  let currentRun: string[] = [];

  for (let i = 0; i < rawTokens.length; i++) {
    const tok = rawTokens[i];
    // Disambiguate "no" / "nau" when used as English "no" vs Hindi 9: only treat "no" as 9 if followed by multiplier
    const isAmbiguousNo = tok === 'no' && !(rawTokens[i + 1] && rawTokens[i + 1] in MULTIPLIERS);
    if (!isAmbiguousNo && isNumberToken(tok)) {
      currentRun.push(tok);
    } else {
      if (currentRun.length > bestTokens.length) {
        bestTokens = currentRun;
      }
      currentRun = [];
    }
  }
  if (currentRun.length > bestTokens.length) {
    bestTokens = currentRun;
  }

  // If multiple runs exist, prefer a run containing a digit or multiplier over an isolated small word
  const runs: string[][] = [];
  let buf: string[] = [];
  for (let i = 0; i < rawTokens.length; i++) {
    const tok = rawTokens[i];
    const isAmbiguousNo = tok === 'no' && !(rawTokens[i + 1] && rawTokens[i + 1] in MULTIPLIERS);
    if (!isAmbiguousNo && isNumberToken(tok)) {
      buf.push(tok);
    } else if (buf.length > 0) {
      runs.push(buf);
      buf = [];
    }
  }
  if (buf.length > 0) runs.push(buf);

  if (runs.length === 0) {
    return { amount: null, matchedSpan: '' };
  }

  // Score runs: prefer runs with >= 10 evaluated value or containing digits/multipliers
  let chosen = runs[0];
  let bestScore = -1;
  for (const r of runs) {
    const val = evaluateNumberTokens(r) ?? 0;
    const hasDigitOrMult = r.some((t) => /\d/.test(t) || t in MULTIPLIERS || t in FRACTIONS);
    const score = (hasDigitOrMult ? 1000 : 0) + r.length * 10 + (val >= 10 ? 50 : 0);
    if (score > bestScore) {
      bestScore = score;
      chosen = r;
    }
  }

  const amount = evaluateNumberTokens(chosen);
  return {
    amount,
    matchedSpan: chosen.join(' '),
  };
}
