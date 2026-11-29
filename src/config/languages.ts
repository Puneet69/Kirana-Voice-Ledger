import type { LanguageCode } from '../types/ledger';

export interface LanguageConfig {
  code: LanguageCode;
  name: string;
  nativeName: string;
  speechLocale: string;
  ttsLocale: string;
  currencyPrefix: string;
}

export const SUPPORTED_LANGUAGES: Record<LanguageCode, LanguageConfig> = {
  hi: {
    code: 'hi',
    name: 'Hindi / Hinglish',
    nativeName: 'हिन्दी',
    speechLocale: 'hi-IN',
    ttsLocale: 'hi-IN',
    currencyPrefix: '₹',
  },
  en: {
    code: 'en',
    name: 'English (India)',
    nativeName: 'English',
    speechLocale: 'en-IN',
    ttsLocale: 'en-IN',
    currencyPrefix: '₹',
  },
  mr: {
    code: 'mr',
    name: 'Marathi',
    nativeName: 'मराठी',
    speechLocale: 'mr-IN',
    ttsLocale: 'mr-IN',
    currencyPrefix: '₹',
  },
  gu: {
    code: 'gu',
    name: 'Gujarati',
    nativeName: 'ગુજરાતી',
    speechLocale: 'gu-IN',
    ttsLocale: 'gu-IN',
    currencyPrefix: '₹',
  },
  ta: {
    code: 'ta',
    name: 'Tamil',
    nativeName: 'தமிழ்',
    speechLocale: 'ta-IN',
    ttsLocale: 'ta-IN',
    currencyPrefix: '₹',
  },
};

export interface UIStrings {
  appName: string;
  tagline: string;
  navHome: string;
  navCustomers: string;
  navOverdue: string;
  navReports: string;
  totalOutstanding: string;
  todayUdhaar: string;
  todayJama: string;
  activeDebtors: string;
  udhaarLabel: string;
  jamaLabel: string;
  advanceLabel: string;
  settledLabel: string;
  tapToSpeak: string;
  holdToSpeak: string;
  listening: string;
  typeCommandPlaceholder: string;
  parseButton: string;
  quickActions: string;
  qaVoice: string;
  qaAddCustomer: string;
  qaManualEntry: string;
  qaDailyReport: string;
  topOverdue: string;
  latestTransactions: string;
  undoLast: string;
  viewAll: string;
  confirmEntry: string;
  edit: string;
  cancel: string;
  save: string;
  searchCustomers: string;
  addCustomer: string;
  sendReminder: string;
  overdueAgeing: string;
  noCustomersYet: string;
  noTransactionsYet: string;
  speechPrivacyNotice: string;
  dpdpNotice: string;
}

const HI_STRINGS: UIStrings = {
  appName: 'किराना वॉइस लेजर',
  tagline: 'बोलकर लिखो, उधार संभालो।',
  navHome: 'होम',
  navCustomers: 'ग्राहक',
  navOverdue: 'बकाया',
  navReports: 'रिपोर्ट',
  totalOutstanding: 'कुल बकाया लेना है',
  todayUdhaar: 'आज का उधार',
  todayJama: 'आज की जमा',
  activeDebtors: 'बाकी ग्राहक',
  udhaarLabel: '↑ उधार',
  jamaLabel: '↓ जमा',
  advanceLabel: 'एडवांस जमा',
  settledLabel: 'हिसाब बराबर',
  tapToSpeak: 'बोलने के लिए दबाएँ',
  holdToSpeak: 'बोलते समय दबाकर रखें',
  listening: 'सुन रहे हैं… बोलिए',
  typeCommandPlaceholder: 'जैसे: शर्मा जी को 500 उधार लिखो / गुप्ता जी से 200 आए',
  parseButton: 'समझें',
  quickActions: 'तुरंत काम',
  qaVoice: 'बोलकर लिखें',
  qaAddCustomer: 'नया ग्राहक',
  qaManualEntry: 'हाथ से लिखें',
  qaDailyReport: 'आज का हिसाब',
  topOverdue: 'पुराने बकायादार',
  latestTransactions: 'आखिरी 5 एंट्री',
  undoLast: 'आखिरी एंट्री पलटें',
  viewAll: 'सभी देखें',
  confirmEntry: 'पक्का करें (सेव)',
  edit: 'बदलें',
  cancel: 'रद्द करें',
  save: 'सेव करें',
  searchCustomers: 'नाम, फोन या उपनाम खोजें…',
  addCustomer: 'ग्राहक जोड़ें',
  sendReminder: 'WhatsApp रिमाइंडर',
  overdueAgeing: 'बकाया उम्र (दिन)',
  noCustomersYet: 'अभी कोई ग्राहक नहीं है। नया ग्राहक जोड़ें या बोलकर शुरू करें।',
  noTransactionsYet: 'अभी कोई लेन-देन दर्ज नहीं है।',
  speechPrivacyNotice:
    'ब्राउज़र वॉइस पहचान (Web Speech API) के लिए Chrome/Android और HTTPS ज़रूरी है; यह ऑडियो प्रोसेसिंग के लिए बाहरी सर्वर उपयोग कर सकती है और ऑफलाइन काम नहीं करती। नीचे टाइप करने का विकल्प हमेशा काम करता है।',
  dpdpNotice:
    'ग्राहक के फोन नंबर जोड़ने, क्लाउड खाते से लिंक करने और रिमाइंडर भेजने से पहले ग्राहक की सहमति ज़रूरी है (DPDP Act, 2023)। आपका डेटा एन्क्रिप्टेड Firebase क्लाउड और आपके डिवाइस में सुरक्षित रहता है; ग्राहक कभी भी सहमति वापस ले सकते हैं या खाता मिटा सकते हैं।',
};

const EN_STRINGS: UIStrings = {
  appName: 'Kirana Voice Ledger',
  tagline: 'Bolkar Likho, Udhar Sambhalo.',
  navHome: 'Home',
  navCustomers: 'Customers',
  navOverdue: 'Overdue',
  navReports: 'Reports',
  totalOutstanding: 'Total Outstanding',
  todayUdhaar: "Today's Udhaar",
  todayJama: "Today's Jama",
  activeDebtors: 'Active Debtors',
  udhaarLabel: '↑ Udhaar',
  jamaLabel: '↓ Jama',
  advanceLabel: 'Advance Credit',
  settledLabel: 'Settled',
  tapToSpeak: 'Tap to Speak',
  holdToSpeak: 'Hold to Speak',
  listening: 'Listening… Speak now',
  typeCommandPlaceholder: 'e.g. Sharma ji ko 500 udhaar likho / Gupta ji se 200 aaye',
  parseButton: 'Parse',
  quickActions: 'Quick Actions',
  qaVoice: 'Voice Entry',
  qaAddCustomer: 'Add Customer',
  qaManualEntry: 'Manual Entry',
  qaDailyReport: 'Daily Report',
  topOverdue: 'Top Overdue Customers',
  latestTransactions: 'Latest 5 Transactions',
  undoLast: 'Undo Latest',
  viewAll: 'View All',
  confirmEntry: 'Confirm & Save',
  edit: 'Edit',
  cancel: 'Cancel',
  save: 'Save',
  searchCustomers: 'Search name, phone, or alias…',
  addCustomer: 'Add Customer',
  sendReminder: 'WhatsApp Reminder',
  overdueAgeing: 'Overdue Ageing (Days)',
  noCustomersYet: 'No customers yet. Add a customer or use voice entry to begin.',
  noTransactionsYet: 'No transactions recorded yet.',
  speechPrivacyNotice:
    'Browser speech recognition (Web Speech API) works best on Chrome/Android over HTTPS, may send audio to external browser servers, and can fail offline. iOS/Firefox support is limited. Permanent text entry below always works offline.',
  dpdpNotice:
    'Obtain customer consent before storing phone numbers, linking customer accounts, or sending WhatsApp reminders (DPDP Act, 2023). Ledger data syncs over HTTPS to isolated cloud storage with local offline caching; customers may unlink or erase their account anytime.',
};

const REGIONAL_OVERRIDES: Partial<Record<LanguageCode, Partial<UIStrings>>> = {
  mr: {
    appName: 'किराणा व्हॉइस खाते',
    tagline: 'बोलून लिहा, उधार सांभाळा.',
    navHome: 'होम',
    navCustomers: 'ग्राहक',
    navOverdue: 'थकीत',
    navReports: 'अहवाल',
    totalOutstanding: 'एकूण येणे बाकी',
    todayUdhaar: 'आजचे उधार',
    todayJama: 'आजची जमा',
    activeDebtors: 'बाकीदार ग्राहक',
    tapToSpeak: 'बोलण्यासाठी दाबा',
    holdToSpeak: 'बोलताना दाबून ठेवा',
    confirmEntry: 'पक्के करा (जतन)',
  },
  gu: {
    appName: 'કિરાણા વોઇસ ખાતા',
    tagline: 'બોલીને લખો, ઉધાર સંભાળો.',
    navHome: 'હોમ',
    navCustomers: 'ગ્રાહક',
    navOverdue: 'બાકી',
    navReports: 'રિપોર્ટ',
    totalOutstanding: 'કુલ લેવાના બાકી',
    todayUdhaar: 'આજનું ઉધાર',
    todayJama: 'આજની જમા',
    activeDebtors: 'બાકી ગ્રાહકો',
    tapToSpeak: 'બોલવા માટે દબાવો',
    holdToSpeak: 'બોલતી વખતે દબાવી રાખો',
    confirmEntry: 'પાક્કું કરો (સેવ)',
  },
  ta: {
    appName: 'கிரானா வாய்ஸ் கணக்கு',
    tagline: 'பேசி எழுதுங்கள், கடன் நிர்வகிக்கவும்.',
    navHome: 'முகப்பு',
    navCustomers: 'வாடிக்கையாளர்',
    navOverdue: 'நிலுவை',
    navReports: 'அறிக்கை',
    totalOutstanding: 'மொத்த நிலுவை',
    todayUdhaar: 'இன்றைய கடன்',
    todayJama: 'இன்றைய வரவு',
    activeDebtors: 'நிலுவை நபர்கள்',
    tapToSpeak: 'பேச தட்டவும்',
    holdToSpeak: 'பேசும்போது அழுத்திப் பிடிக்கவும்',
    confirmEntry: 'உறுதி செய் (சேமி)',
  },
};

export function getUIStrings(lang: LanguageCode): UIStrings {
  if (lang === 'en') return EN_STRINGS;
  if (lang === 'hi') return HI_STRINGS;
  return { ...HI_STRINGS, ...(REGIONAL_OVERRIDES[lang] ?? {}) };
}
