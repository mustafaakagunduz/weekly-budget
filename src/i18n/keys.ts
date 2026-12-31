import type { tr } from './locales/tr';

/** Türkçe kaynakla aynı şekle sahip, tüm yaprakları metin olan çeviri ağacı. */
export type TranslationTree<T = typeof tr> = { [K in keyof T]: T[K] extends string ? string : TranslationTree<T[K]> };

type Leaves<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];

type StripPlural<S extends string> = S extends `${infer B}_${'one' | 'other'}` ? B : S;

/** Geçerli tüm çeviri anahtarları ("dashboard.title", "app.weeksLeft" …). Çoğul ekleri çıkarılmıştır. */
export type TranslationKey = StripPlural<Leaves<typeof tr>>;
