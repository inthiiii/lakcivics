"use client";

import { createContext, useCallback, useContext, useEffect, useSyncExternalStore, type ReactNode } from "react";
import type { Lang } from "@/lib/api";
import { featureStrings } from "@/lib/strings-features";
import { landingStrings } from "@/lib/strings-landing";
import { officerStrings } from "@/lib/strings-officer";
import { preflightStrings } from "@/lib/strings-preflight";

// UI strings for the app frame and auth. Sinhala and Tamil need a fluent review by the team
// before the demo (see the master plan, Responsible AI section).
const strings = {
  tagline: {
    en: "Zero confusion. Zero wasted journeys.",
    si: "ව්‍යාකූලත්වයක් නැත. අපතේ යන ගමන් නැත.",
    ta: "குழப்பம் இல்லை. வீண் பயணங்கள் இல்லை.",
  },
  prototype: {
    en: "Prototype · not an official government service",
    si: "මූලාකෘතියකි · නිල රජයේ සේවාවක් නොවේ",
    ta: "முன்மாதிரி · அதிகாரப்பூர்வ அரசு சேவை அல்ல",
  },
  "brand.b1": {
    en: "Check your documents before you travel",
    si: "ගමනට පෙර ඔබේ ලේඛන පරීක්ෂා කරන්න",
    ta: "பயணத்திற்கு முன் உங்கள் ஆவணங்களைச் சரிபார்க்கவும்",
  },
  "brand.b2": {
    en: "See exactly which office to visit, and in what order",
    si: "යා යුතු කාර්යාලය සහ පිළිවෙළ හරියටම බලන්න",
    ta: "எந்த அலுவலகத்திற்கு, எந்த வரிசையில் செல்ல வேண்டும் என்பதைப் பாருங்கள்",
  },
  "brand.b3": {
    en: "Guidance in English, Sinhala and Tamil",
    si: "ඉංග්‍රීසි, සිංහල සහ දෙමළ භාෂාවලින් මඟ පෙන්වීම",
    ta: "ஆங்கிலம், சிங்களம், தமிழில் வழிகாட்டல்",
  },
  "auth.welcome": { en: "Welcome back", si: "නැවත සාදරයෙන් පිළිගනිමු", ta: "மீண்டும் வருக" },
  "auth.welcomeSub": {
    en: "Sign in to continue your application",
    si: "ඔබේ අයදුම්පත දිගටම කරගෙන යාමට පුරනය වන්න",
    ta: "உங்கள் விண்ணப்பத்தைத் தொடர உள்நுழையவும்",
  },
  "auth.google": { en: "Continue with Google", si: "Google සමඟ ඉදිරියට", ta: "Google மூலம் தொடரவும்" },
  "auth.create": { en: "Create your account", si: "ඔබේ ගිණුම සාදන්න", ta: "உங்கள் கணக்கை உருவாக்கவும்" },
  "auth.createSub": {
    en: "One Google sign-in, then two quick choices",
    si: "Google පුරනයකින් පසු ඉක්මන් තේරීම් දෙකක්",
    ta: "ஒரு Google உள்நுழைவு, பிறகு இரண்டு விரைவான தேர்வுகள்",
  },
  "auth.oneMore": { en: "One more step", si: "තවත් එක් පියවරක්", ta: "இன்னும் ஒரு படி" },
  "auth.oneMoreSub": {
    en: "Tell us how you'll use LakCivics",
    si: "ඔබ LakCivics භාවිත කරන ආකාරය අපට කියන්න",
    ta: "LakCivics-ஐ எப்படிப் பயன்படுத்துவீர்கள் என்று சொல்லுங்கள்",
  },
  "auth.toRegister": { en: "New here? Create an account", si: "අලුත්ද? ගිණුමක් සාදන්න", ta: "புதியவரா? கணக்கை உருவாக்கவும்" },
  "auth.toLogin": {
    en: "Already have an account? Sign in",
    si: "දැනටමත් ගිණුමක් තිබේද? පුරනය වන්න",
    ta: "ஏற்கனவே கணக்கு உள்ளதா? உள்நுழையவும்",
  },
  "auth.iam": { en: "I am", si: "මම", ta: "நான்" },
  "auth.citizen": { en: "Applying for a service", si: "සේවාවක් සඳහා අයදුම් කරන්නෙක්", ta: "சேவைக்கு விண்ணப்பிப்பவர்" },
  "auth.officer": { en: "A public officer", si: "රජයේ නිලධාරියෙක්", ta: "அரசு அலுவலர்" },
  "auth.invite": { en: "Officer invite code", si: "නිලධාරී ආරාධනා කේතය", ta: "அலுவலர் அழைப்புக் குறியீடு" },
  "auth.inviteHint": {
    en: "Your office administrator gives you this code",
    si: "ඔබේ කාර්යාල පරිපාලක මෙම කේතය ලබා දෙයි",
    ta: "உங்கள் அலுவலக நிர்வாகி இந்தக் குறியீட்டை வழங்குவார்",
  },
  "auth.language": { en: "Preferred language", si: "කැමති භාෂාව", ta: "விருப்பமான மொழி" },
  "auth.district": { en: "District (optional)", si: "දිස්ත්‍රික්කය (අත්‍යවශ්‍ය නොවේ)", ta: "மாவட்டம் (விருப்பத்தேர்வு)" },
  "auth.districtHint": {
    en: "Helps us show your nearest offices",
    si: "ඔබට ළඟම කාර්යාල පෙන්වීමට උදවු වේ",
    ta: "அருகிலுள்ள அலுவலகங்களைக் காட்ட உதவுகிறது",
  },
  "auth.districtNone": { en: "Choose a district", si: "දිස්ත්‍රික්කයක් තෝරන්න", ta: "மாவட்டத்தைத் தேர்ந்தெடுக்கவும்" },
  "auth.finish": { en: "Create account", si: "ගිණුම සාදන්න", ta: "கணக்கை உருவாக்கு" },
  "auth.demoTitle": { en: "Just looking? Try a demo", si: "බලන්නද? ආදර්ශනයක් බලන්න", ta: "பார்க்க மட்டுமா? டெமோவை முயற்சிக்கவும்" },
  "auth.demoCitizen": { en: "Demo as citizen", si: "පුරවැසියෙකු ලෙස", ta: "குடிமகனாக" },
  "auth.demoOfficer": { en: "Demo as officer", si: "නිලධාරියෙකු ලෙස", ta: "அலுவலராக" },
  "auth.demoNote": {
    en: "Demo sessions use synthetic data only.",
    si: "ආදර්ශන සැසි කෘතිම දත්ත පමණක් භාවිත කරයි.",
    ta: "டெமோ அமர்வுகள் செயற்கைத் தரவை மட்டுமே பயன்படுத்துகின்றன.",
  },
  "auth.or": { en: "or", si: "හෝ", ta: "அல்லது" },
  "nav.home": { en: "Home", si: "මුල් පිටුව", ta: "முகப்பு" },
  "nav.checks": { en: "My checks", si: "මගේ පරීක්ෂා", ta: "எனது சரிபார்ப்புகள்" },
  "nav.dashboard": { en: "Dashboard", si: "උපකරණ පුවරුව", ta: "டாஷ்போர்டு" },
  "nav.mirror": { en: "Policy Mirror", si: "Policy Mirror", ta: "Policy Mirror" },
  "nav.rules": { en: "Rule versions", si: "රීති අනුවාද", ta: "விதி பதிப்புகள்" },
  "nav.traces": { en: "Agent traces", si: "නියෝජිත සටහන්", ta: "முகவர் தடங்கள்" },
  signOut: { en: "Sign out", si: "ඉවත් වන්න", ta: "வெளியேறு" },
  demoSession: { en: "Demo session", si: "ආදර්ශන සැසිය", ta: "டெமோ அமர்வு" },
  officerPortal: { en: "Officer portal", si: "නිලධාරී ද්වාරය", ta: "அலுவலர் தளம்" },
  "home.hello": { en: "Hello", si: "ආයුබෝවන්", ta: "வணக்கம்" },
  "home.startTitle": {
    en: "Check your application before you go",
    si: "යාමට පෙර ඔබේ අයදුම්පත පරීක්ෂා කරන්න",
    ta: "செல்வதற்கு முன் உங்கள் விண்ணப்பத்தைச் சரிபார்க்கவும்",
  },
  "home.startBody": {
    en: "Upload your documents and find out what's missing before you travel.",
    si: "ගමනට පෙර ඔබේ ලේඛන උඩුගත කර අඩුපාඩු දැනගන්න.",
    ta: "பயணத்திற்கு முன் உங்கள் ஆவணங்களைப் பதிவேற்றி, என்ன குறைகிறது என்பதை அறிந்துகொள்ளுங்கள்.",
  },
  "home.startCta": { en: "Start a check", si: "පරීක්ෂාව අරඹන්න", ta: "சரிபார்ப்பைத் தொடங்கு" },
  "home.recent": { en: "Your recent checks", si: "ඔබේ මෑත පරීක්ෂා", ta: "உங்கள் சமீபத்திய சரிபார்ப்புகள்" },
  "home.none": {
    en: "No checks yet. Your reports will appear here.",
    si: "තවම පරීක්ෂා නැත. ඔබේ වාර්තා මෙහි දිස් වේ.",
    ta: "இன்னும் சரிபார்ப்புகள் இல்லை. உங்கள் அறிக்கைகள் இங்கே தோன்றும்.",
  },
  "home.privacy": {
    en: "Your documents are read once and deleted. Only your report is kept, and you can delete it.",
    si: "ඔබේ ලේඛන එක් වරක් කියවා මකා දමයි. ඔබේ වාර්තාව පමණක් තබා ගන්නා අතර ඔබට එය මකා දැමිය හැක.",
    ta: "உங்கள் ஆவணங்கள் ஒருமுறை படிக்கப்பட்டு நீக்கப்படும். உங்கள் அறிக்கை மட்டுமே வைக்கப்படும்; அதை நீக்கலாம்.",
  },
  ...preflightStrings,
  ...officerStrings,
  ...landingStrings,
  ...featureStrings,
} as const;

export type StringKey = keyof typeof strings;

export const LANGS: { code: Lang; label: string; short: string }[] = [
  { code: "en", label: "English", short: "EN" },
  { code: "si", label: "සිංහල", short: "සිං" },
  { code: "ta", label: "தமிழ்", short: "தமிழ்" },
];

type I18n = { lang: Lang; setLang: (l: Lang) => void; t: (k: StringKey) => string };

const I18nContext = createContext<I18n | null>(null);
const STORAGE_KEY = "lakcivics-lang";

// A tiny external store: the language is remembered per browser (a convenience only),
// with an in-memory fallback when storage is blocked.
const listeners = new Set<() => void>();
let memoryLang: Lang = "en";
const isLang = (v: unknown): v is Lang => v === "en" || v === "si" || v === "ta";

function readLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isLang(saved)) return saved;
  } catch {}
  return memoryLang;
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const lang = useSyncExternalStore(subscribe, readLang, () => "en" as Lang);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((l: Lang) => {
    memoryLang = l;
    try {
      localStorage.setItem(STORAGE_KEY, l);
    } catch {}
    listeners.forEach((fn) => fn());
  }, []);

  const t = useCallback((k: StringKey) => strings[k][lang], [lang]);

  return <I18nContext.Provider value={{ lang, setLang, t }}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside I18nProvider");
  return ctx;
}
