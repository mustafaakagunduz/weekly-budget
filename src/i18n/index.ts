/**
 * i18next kurulumu ve dil yönetimi.
 *
 * Dil seçimi önceliği:
 *  1. Kullanıcının Ayarlar'dan açıkça seçtiği dil (LocalStorage'da saklanır).
 *  2. Tarayıcının birincil dili (navigator.languages[0] / navigator.language) — Türkçe veya İngilizce ise.
 *  3. Aksi hâlde İngilizce.
 *
 * "Otomatik" seçiliyken tarayıcı dili değişirse uygulama da anında değişir.
 */
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { FALLBACK_LANGUAGE, SUPPORTED_LANGUAGES, isAppLanguage, setActiveLanguage, toAppLanguage } from '../lib/locale';
import type { AppLanguage } from '../lib/locale';
import { en } from './locales/en';
import { tr } from './locales/tr';

export const LANGUAGE_STORAGE_KEY = 'kisisel-butce:language';

/** 'auto' = tarayıcı dilini izle. */
export type LanguagePreference = AppLanguage | 'auto';

/** Tarayıcının birincil dilini desteklenen dile çevirir; desteklenmiyorsa İngilizce. */
export function detectBrowserLanguage(nav: Pick<Navigator, 'language' | 'languages'> | undefined = globalThis.navigator): AppLanguage {
  const primary = nav?.languages?.[0] ?? nav?.language;
  return toAppLanguage(primary) ?? FALLBACK_LANGUAGE;
}

export function getLanguagePreference(): LanguagePreference {
  try {
    const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isAppLanguage(stored) ? stored : 'auto';
  } catch {
    return 'auto';
  }
}

function resolve(pref: LanguagePreference): AppLanguage {
  return pref === 'auto' ? detectBrowserLanguage() : pref;
}

function applyLanguage(lang: AppLanguage): void {
  setActiveLanguage(lang);
  if (i18n.language !== lang) void i18n.changeLanguage(lang);
}

export function setLanguagePreference(pref: LanguagePreference): void {
  try {
    if (pref === 'auto') window.localStorage.removeItem(LANGUAGE_STORAGE_KEY);
    else window.localStorage.setItem(LANGUAGE_STORAGE_KEY, pref);
  } catch {
    /* depolama yoksa seçim yalnızca bu oturum için geçerlidir */
  }
  applyLanguage(resolve(pref));
}

function syncDocument(lang: AppLanguage): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang;
  document.title = i18n.t('app.documentTitle');
}

const initial = resolve(getLanguagePreference());
setActiveLanguage(initial);

i18n.on('languageChanged', (lng) => {
  const lang = toAppLanguage(lng) ?? FALLBACK_LANGUAGE;
  setActiveLanguage(lang);
  syncDocument(lang);
});

void i18n.use(initReactI18next).init({
  resources: { tr: { translation: tr }, en: { translation: en } },
  lng: initial,
  fallbackLng: FALLBACK_LANGUAGE,
  supportedLngs: SUPPORTED_LANGUAGES,
  // Kaynaklar pakete gömülü: ilk render'dan önce eşzamanlı hazır olsun.
  initAsync: false,
  // React metinleri zaten kaçışlar.
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});
syncDocument(initial);

// "Otomatik" modda tarayıcı dili değişirse izle.
if (typeof window !== 'undefined') {
  window.addEventListener('languagechange', () => {
    if (getLanguagePreference() === 'auto') applyLanguage(detectBrowserLanguage());
  });
}

export default i18n;
