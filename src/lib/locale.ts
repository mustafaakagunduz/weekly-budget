/**
 * Etkin dil — UI'dan bağımsız tek kaynak. Sayı, para ve tarih biçimlendiricileri (format.ts, dates.ts,
 * calculator.ts) yerel ayarı buradan okur. i18n katmanı (src/i18n) dil değiştikçe bunu günceller.
 */
export const SUPPORTED_LANGUAGES = ['tr', 'en'] as const;
export type AppLanguage = (typeof SUPPORTED_LANGUAGES)[number];

/** Tarayıcı dili desteklenmiyorsa kullanılan dil. */
export const FALLBACK_LANGUAGE: AppLanguage = 'en';

const INTL_LOCALES: Record<AppLanguage, string> = { tr: 'tr-TR', en: 'en-US' };

let active: AppLanguage = FALLBACK_LANGUAGE;

export function isAppLanguage(value: unknown): value is AppLanguage {
  return typeof value === 'string' && (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}

/** "tr-TR", "TR", "en_GB" gibi bir dil etiketini desteklenen dile çevirir; desteklenmiyorsa null. */
export function toAppLanguage(tag: unknown): AppLanguage | null {
  if (typeof tag !== 'string') return null;
  const base = tag.trim().toLowerCase().split(/[-_]/)[0];
  return isAppLanguage(base) ? base : null;
}

export function getActiveLanguage(): AppLanguage {
  return active;
}

export function setActiveLanguage(lang: AppLanguage): void {
  active = lang;
}

/** Intl API'leri için yerel ayar: "tr-TR" | "en-US". */
export function getIntlLocale(lang: AppLanguage = active): string {
  return INTL_LOCALES[lang];
}
