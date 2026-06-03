import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import en from './locales/en.json';
import es from './locales/es.json';
import fr from './locales/fr.json';
import it from './locales/it.json';

export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español' },
  { code: 'fr', label: 'Français' },
  { code: 'it', label: 'Italiano' },
] as const;

export const SUPPORTED_LANGUAGES = LANGUAGES.map((l) => l.code);
export type SupportedLanguage = (typeof LANGUAGES)[number]['code'];

const STORAGE_KEY = 'yachtly.language';

const resources = {
  en: { translation: en },
  es: { translation: es },
  fr: { translation: fr },
  it: { translation: it },
};

const deviceLanguage = getLocales()[0]?.languageCode ?? 'en';
const initialLanguage = SUPPORTED_LANGUAGES.includes(deviceLanguage as SupportedLanguage)
  ? deviceLanguage
  : 'en';

i18n.use(initReactI18next).init({
  resources,
  lng: initialLanguage,
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

// Apply a saved preference (overrides device locale) after init.
AsyncStorage.getItem(STORAGE_KEY)
  .then((saved) => {
    if (saved && SUPPORTED_LANGUAGES.includes(saved as SupportedLanguage) && saved !== i18n.language) {
      i18n.changeLanguage(saved);
    }
  })
  .catch(() => {});

/** Change the app language and persist the choice. */
export async function setLanguage(code: SupportedLanguage) {
  await i18n.changeLanguage(code);
  try {
    await AsyncStorage.setItem(STORAGE_KEY, code);
  } catch {
    // ignore storage errors; language still changes for the session
  }
}

export default i18n;
