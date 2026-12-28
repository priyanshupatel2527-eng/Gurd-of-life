export type LanguageCode = 'en' | 'hi';

export interface LanguageOption {
  code: LanguageCode;
  label: string;
  nativeLabel: string;
  ready: boolean;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'en', label: 'English', nativeLabel: 'English', ready: true },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', ready: true },
];

export const EXTENSIBLE_LANGUAGES = ['Marathi', 'Tamil', 'Telugu', 'Bengali', 'Gujarati', 'Kannada', 'Malayalam'];

type TranslationDict = Record<string, string>;

const EN: TranslationDict = {
  tagline: 'Your Safety. Your Support. Your Companion.',
  heroTitle: 'Verified protection and personal support across India',
  heroSubtitle:
    'Book PSARA-verified bodyguards, male and female personal assistants, and strictly professional companions by the hour, day, week, or month.',
  discover: 'Discover',
  bookings: 'Bookings',
  saved: 'Saved',
  messages: 'Support',
  profile: 'Profile',
  sos: 'SOS',
  customerApp: 'Customer App',
  providerApp: 'Provider App',
  adminPanel: 'Admin Dashboard',
  searchPlaceholder: 'Search bodyguard, travel assistant, city, or language...',
  allCategories: 'All Services',
  securityGroup: 'Personal Security',
  maleAssistantGroup: 'Male Assistant',
  femaleAssistantGroup: 'Female Assistant',
  companionGroup: 'Companion Services',
  nearbyProviders: 'Nearby Verified Providers',
  useMyGps: 'Use GPS',
  onlineOnly: 'Online Only',
  listView: 'List',
  mapView: 'Map',
  bookNow: 'Book Now',
  viewProfile: 'View Profile',
  signIn: 'Sign In',
  signOut: 'Sign Out',
  wallet: 'Wallet',
  earnings: 'Earnings',
  requests: 'Requests',
  verification: 'Verification',
};

const HI: TranslationDict = {
  tagline: 'आपकी सुरक्षा। आपका सहारा। आपका साथी।',
  heroTitle: 'भारत भर में सत्यापित सुरक्षा और व्यक्तिगत सहायता',
  heroSubtitle:
    'घंटे, दिन, सप्ताह या महीने के लिए PSARA-सत्यापित बॉडीगार्ड, महिला व पुरुष पर्सनल असिस्टेंट और पेशेवर साथी बुक करें।',
  discover: 'खोजें',
  bookings: 'बुकिंग',
  saved: 'सहेजे गए',
  messages: 'सहायता',
  profile: 'प्रोफ़ाइल',
  sos: 'SOS',
  customerApp: 'ग्राहक ऐप',
  providerApp: 'सेवा प्रदाता ऐप',
  adminPanel: 'एडमिन डैशबोर्ड',
  searchPlaceholder: 'बॉडीगार्ड, ट्रैवल असिस्टेंट, शहर या भाषा खोजें...',
  allCategories: 'सभी सेवाएँ',
  securityGroup: 'व्यक्तिगत सुरक्षा',
  maleAssistantGroup: 'पुरुष सहायक',
  femaleAssistantGroup: 'महिला सहायक',
  companionGroup: 'साथी सेवाएँ',
  nearbyProviders: 'नज़दीकी सत्यापित प्रदाता',
  useMyGps: 'GPS उपयोग करें',
  onlineOnly: 'केवल ऑनलाइन',
  listView: 'सूची',
  mapView: 'मानचित्र',
  bookNow: 'बुक करें',
  viewProfile: 'प्रोफ़ाइल देखें',
  signIn: 'साइन इन',
  signOut: 'साइन आउट',
  wallet: 'वॉलेट',
  earnings: 'कमाई',
  requests: 'अनुरोध',
  verification: 'सत्यापन',
};

const DICTS: Record<LanguageCode, TranslationDict> = { en: EN, hi: HI };

export function t(lang: LanguageCode, key: string): string {
  return DICTS[lang]?.[key] ?? EN[key] ?? key;
}
