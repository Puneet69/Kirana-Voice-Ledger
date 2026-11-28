import type { Customer, CustomerMatchResult, MatchCandidate } from '../types/ledger';

const HONORIFICS = new Set([
  'ji', 'jee', 'जी',
  'bhai', 'bhaiya', 'भाई', 'भैया',
  'aunty', 'anti', 'आंटी',
  'uncle', 'ankal', 'अंकल',
  'sahab', 'saheb', 'साहब', 'साहेब',
  'didi', 'दीदी',
  'chacha', 'चाचा', 'kaka', 'काका', 'mama', 'मामा', 'babu', 'बाबू',
  'sir', 'madam', 'maam', 'ben', 'behen', 'भाभी', 'bhabhi',
  'shri', 'sri', 'श्री', 'mr', 'mrs', 'ms',
]);

// Common Indian kirana customer surname/name Devanagari -> Roman overrides for high accuracy
const DEVANAGARI_LEXICON: Record<string, string> = {
  'शर्मा': 'sharma',
  'गुप्ता': 'gupta',
  'वर्मा': 'verma',
  'पटेल': 'patel',
  'यादव': 'yadav',
  'सिंह': 'singh',
  'कुमार': 'kumar',
  'मिश्रा': 'mishra',
  'तिवारी': 'tiwari',
  'पांडे': 'pandey',
  'पाण्डेय': 'pandey',
  'अग्रवाल': 'agrawal',
  'जैन': 'jain',
  'खान': 'khan',
  'रमेश': 'ramesh',
  'सुरेश': 'suresh',
  'महेश': 'mahesh',
  'राजेश': 'rajesh',
  'दिनेश': 'dinesh',
  'सुनीता': 'sunita',
  'सुनील': 'sunil',
  'अनिल': 'anil',
  'अमित': 'amit',
  'मीना': 'meena',
  'गीता': 'geeta',
  'सीता': 'sita',
  'राहुल': 'rahul',
  'विकास': 'vikas',
  'दीपक': 'deepak',
  'प्रदीप': 'pradeep',
  'संजय': 'sanjay',
  'मनोज': 'manoj',
  'पंकज': 'pankaj',
  'विजय': 'vijay',
  'अजय': 'ajay',
  'रोहित': 'rohit',
  'मोहित': 'mohit',
  'गोपाल': 'gopal',
  'मोहन': 'mohan',
  'राम': 'ram',
  'श्याम': 'shyam',
  'लक्ष्मी': 'laxmi',
  'पूजा': 'pooja',
  'रेखा': 'rekha',
  'किरण': 'kiran',
  // Common ledger & voice keywords
  'बैलेंस': 'balance',
  'हिसाब': 'hisab',
  'खाता': 'khata',
  'बताओ': 'batao',
  'बताइए': 'bataiye',
  'दिखाओ': 'dikhao',
  'लिखो': 'likho',
  'उधार': 'udhaar',
  'जमा': 'jama',
  'बाकी': 'baki',
  'रुपये': 'rupaye',
  'रुपए': 'rupaye',
  'आए': 'aaye',
  'आये': 'aaye',
  'दिए': 'diye',
  'दिया': 'diya',
  'मिले': 'mile',
  'आज': 'aaj',
  'कल': 'kal',
  'परसों': 'parso',
  'दो': 'do',
  'तीन': 'teen',
  'चार': 'chaar',
  'पांच': 'paanch',
  'पाँच': 'paanch',
  'सौ': 'sau',
  'हज़ार': 'hazaar',
  'हजार': 'hazaar',
  'लाख': 'lakh',
  'साढ़े': 'saadhe',
  'साढे': 'saadhe',
  'पौने': 'paune',
  'सवा': 'sava',
  'डेढ़': 'dedh',
  'ढाई': 'dhai',
};

const CONSONANTS: Record<string, string> = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n',
  'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh',
  'ष': 'sh', 'स': 's', 'ह': 'h',
  'क़': 'q', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'ड़': 'r', 'ढ़': 'rh', 'फ़': 'f',
};

const INDEP_VOWELS: Record<string, string> = {
  'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo',
  'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au',
};

const MATRAS: Record<string, string> = {
  'ा': 'a', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo',
  'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
};

const HALANT = '्';
const ANUSVARA = 'ं';
const CHANDRABINDU = 'ँ';
const VISARGA = 'ः';
const NUKTA = '़';

export function transliterateDevanagariWord(word: string): string {
  if (DEVANAGARI_LEXICON[word]) return DEVANAGARI_LEXICON[word];
  if (!/[\u0900-\u097F]/.test(word)) return word;

  let out = '';
  const chars = Array.from(word);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch in INDEP_VOWELS) {
      out += INDEP_VOWELS[ch];
      continue;
    }
    if (ch in CONSONANTS) {
      let base = CONSONANTS[ch];
      // Handle nukta
      if (chars[i + 1] === NUKTA) {
        if (ch === 'ज') base = 'z';
        else if (ch === 'फ') base = 'f';
        i++;
      }
      const next = chars[i + 1];
      if (next === HALANT) {
        out += base;
        i++;
      } else if (next && next in MATRAS) {
        out += base + MATRAS[next];
        i++;
      } else {
        // Inherent 'a' unless final consonant
        const isLast = i === chars.length - 1;
        out += isLast ? base : `${base}a`;
      }
      continue;
    }
    if (ch === ANUSVARA || ch === CHANDRABINDU) {
      out += 'n';
    } else if (ch === VISARGA) {
      out += 'h';
    } else if (!/[\u0900-\u097F]/.test(ch)) {
      out += ch;
    }
  }
  return out;
}

export function transliterateText(text: string): string {
  return text
    .split(/\s+/)
    .map((w) => transliterateDevanagariWord(w))
    .join(' ');
}

export function normalizeNameForMatching(name: string): string {
  const transliterated = transliterateText(name.toLowerCase());
  const tokens = transliterated
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter((t) => t && !HONORIFICS.has(t));
  return tokens.join(' ');
}

export function phoneticKey(str: string): string {
  return str
    .toLowerCase()
    .replace(/aa/g, 'a')
    .replace(/ee|ii/g, 'i')
    .replace(/oo|uu/g, 'u')
    .replace(/ph/g, 'f')
    .replace(/sh/g, 's')
    .replace(/bh/g, 'b')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/dh/g, 'd')
    .replace(/th/g, 't')
    .replace(/w/g, 'v')
    .replace(/(.)\1+/g, '$1');
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

function scoreStrings(queryNorm: string, targetNorm: string): number {
  if (!queryNorm || !targetNorm) return 0;
  if (queryNorm === targetNorm) return 1.0;

  const qTokens = queryNorm.split(' ').filter(Boolean);
  const tTokens = targetNorm.split(' ').filter(Boolean);

  // Full token match inside multi-word name (e.g. "sharma" in "ramesh sharma")
  if (qTokens.every((qt) => tTokens.includes(qt))) {
    return 0.92;
  }

  // Phonetic equality on whole string or any token
  const qPhon = phoneticKey(queryNorm);
  const tPhon = phoneticKey(targetNorm);
  if (qPhon === tPhon) return 0.9;
  if (qTokens.every((qt) => tTokens.some((tt) => phoneticKey(tt) === phoneticKey(qt)))) {
    return 0.87;
  }

  // Prefix match
  if (tTokens.some((tt) => tt.startsWith(queryNorm)) && queryNorm.length >= 3) {
    return 0.82;
  }

  // Token-level Levenshtein similarity
  let bestSim = 0;
  for (const qt of qTokens) {
    for (const tt of tTokens) {
      const maxLen = Math.max(qt.length, tt.length);
      if (maxLen === 0) continue;
      const d = levenshtein(qt, tt);
      const sim = 1 - d / maxLen;
      if (sim > bestSim) bestSim = sim;

      const dp = levenshtein(phoneticKey(qt), phoneticKey(tt));
      const pSim = 1 - dp / Math.max(phoneticKey(qt).length, phoneticKey(tt).length, 1);
      if (pSim > bestSim) bestSim = pSim * 0.95;
    }
  }

  const wholeDist = levenshtein(queryNorm, targetNorm);
  const wholeSim = 1 - wholeDist / Math.max(queryNorm.length, targetNorm.length);
  return Math.max(bestSim * 0.9, wholeSim);
}

export function matchCustomerByName(
  queryName: string,
  customers: Customer[],
  includeArchived = false,
): CustomerMatchResult {
  const queryNorm = normalizeNameForMatching(queryName);
  if (!queryNorm) {
    return { status: 'not_found', bestMatch: null, candidates: [], queryName };
  }

  const pool = includeArchived ? customers : customers.filter((c) => !c.archived);
  const scored: MatchCandidate[] = [];

  for (const customer of pool) {
    const nameNorm = normalizeNameForMatching(customer.name);
    let best = scoreStrings(queryNorm, nameNorm);
    let matchedOn = customer.name;

    for (const alias of customer.aliases) {
      const aliasNorm = normalizeNameForMatching(alias);
      const aliasScore = scoreStrings(queryNorm, aliasNorm);
      if (aliasScore > best) {
        best = aliasScore;
        matchedOn = alias;
      }
    }

    if (best >= 0.62) {
      scored.push({ customer, score: Number(best.toFixed(3)), matchedOn });
    }
  }

  scored.sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return { status: 'not_found', bestMatch: null, candidates: [], queryName };
  }

  const top = scored[0];
  const second = scored[1];

  // If top two are very close and both plausible, flag ambiguous
  if (second && top.score < 0.99 && Math.abs(top.score - second.score) <= 0.08 && second.score >= 0.72) {
    return {
      status: 'ambiguous',
      bestMatch: top.customer,
      candidates: scored.slice(0, 4),
      queryName,
    };
  }

  if (top.score >= 0.72) {
    return {
      status: 'matched',
      bestMatch: top.customer,
      candidates: scored.slice(0, 4),
      queryName,
    };
  }

  return {
    status: 'not_found',
    bestMatch: null,
    candidates: scored.slice(0, 3),
    queryName,
  };
}
