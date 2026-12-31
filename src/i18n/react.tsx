/**
 * Tip güvenli React yardımcıları. Uygulama kodu doğrudan react-i18next yerine bunları kullanır:
 * anahtar yazım hataları derleme anında yakalanır.
 */
import { useCallback, useEffect, useState } from 'react';
import type { ComponentType, ReactElement } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { FALLBACK_LANGUAGE, toAppLanguage } from '../lib/locale';
import type { AppLanguage } from '../lib/locale';
import type { Message, MessageValues } from '../lib/messages';
import { LANGUAGE_STORAGE_KEY, getLanguagePreference, setLanguagePreference } from './index';
import type { LanguagePreference } from './index';
import type { TranslationKey } from './keys';

/** `count` verilirse tekil/çoğul biçim seçilir. */
export type TValues = Record<string, string | number>;
export type TFn = (key: TranslationKey, values?: TValues) => string;

// Anahtar denetimi TranslationKey ile yapılır; i18next'in kendi (çok büyük) tip çıkarımını devre dışı bırakırız.
type LooseT = (key: string, options?: TValues) => string;
type LooseTransProps = { t: LooseT; i18nKey: string; values?: TValues; components?: Record<string, ReactElement> };
const LooseTrans = Trans as unknown as ComponentType<LooseTransProps>;

export function useI18n(): { t: TFn; lang: AppLanguage } {
  const { t: rawT, i18n } = useTranslation();
  const raw = rawT as unknown as LooseT;
  const t = useCallback<TFn>((key, values) => raw(key, values), [raw]);
  return { t, lang: toAppLanguage(i18n.resolvedLanguage ?? i18n.language) ?? FALLBACK_LANGUAGE };
}

/** Katmanlardan gelen mesajı etkin dilde metne çevirir; değer olarak iç içe mesaj olabilir. */
export function translateMessage(t: TFn, m: Message): string {
  const values: TValues = {};
  for (const [k, v] of Object.entries(m.values ?? ({} as MessageValues))) values[k] = typeof v === 'object' ? translateMessage(t, v) : v;
  return t(m.key, values);
}

/** Etiketli metin: <hl>…</hl>, <strong>…</strong> gibi etiketleri verilen öğelerle değiştirir. */
export function T({ k, values, components }: { k: TranslationKey; values?: TValues; components?: Record<string, ReactElement> }) {
  const { t } = useTranslation();
  return <LooseTrans t={t as unknown as LooseT} i18nKey={k} values={values} components={components} />;
}

/** Ayarlardaki dil seçimi (otomatik / tr / en). */
export function useLanguagePreference(): [LanguagePreference, (p: LanguagePreference) => void] {
  const [pref, setPref] = useState<LanguagePreference>(getLanguagePreference);
  // Başka sekmede değişirse eşitle.
  useEffect(() => {
    const on = (ev: StorageEvent) => {
      if (ev.key !== LANGUAGE_STORAGE_KEY) return;
      const next = getLanguagePreference();
      setPref(next);
      setLanguagePreference(next);
    };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, []);
  const update = useCallback((p: LanguagePreference) => {
    setPref(p);
    setLanguagePreference(p);
  }, []);
  return [pref, update];
}
