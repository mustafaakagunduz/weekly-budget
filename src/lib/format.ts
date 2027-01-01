import type { CurrencyCode } from '../types';
import { getActiveLanguage, getIntlLocale } from './locale.js';
import type { AppLanguage } from './locale';

/** Para birimi sembolleri. Görünen ad çeviri dosyalarında: currencies.<kod> */
export const CURRENCIES: Record<CurrencyCode, { symbol: string }> = {
  TRY: { symbol: '₺' },
  USD: { symbol: '$' },
  EUR: { symbol: '€' },
};

export const CURRENCY_CODES = Object.keys(CURRENCIES) as CurrencyCode[];

export const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

const formatters = new Map<string, Intl.NumberFormat>();
function nf(min: number, max: number, lang: AppLanguage = getActiveLanguage()): Intl.NumberFormat {
  const key = `${lang}-${min}-${max}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat(getIntlLocale(lang), { minimumFractionDigits: min, maximumFractionDigits: max });
    formatters.set(key, f);
  }
  return f;
}

/** Etkin dilin ondalık ayracı: tr → ",", en → ".". */
export function decimalSeparator(lang: AppLanguage = getActiveLanguage()): string {
  return nf(1, 1, lang).formatToParts(1.5).find((p) => p.type === 'decimal')?.value ?? '.';
}

export interface MoneyFormatOptions {
  /** 'auto': kuruş varsa 2 hane, yoksa 0. 'whole': her zaman tam sayıya yuvarla. */
  precision?: 'auto' | 'whole' | 'exact';
  signed?: boolean;
}

/** Etkin dilde tutar — tr: "5.791 ₺", en: "₺5,791". */
export function formatMoney(value: number, currency: CurrencyCode = 'TRY', opts: MoneyFormatOptions = {}): string {
  const { precision = 'whole', signed = false } = opts;
  const lang = getActiveLanguage();
  const safe = Number.isFinite(value) ? value : 0;
  let v = precision === 'whole' ? Math.round(safe) : round2(safe);
  if (Object.is(v, -0)) v = 0;
  const hasFraction = !Number.isInteger(v);
  const digits = precision === 'exact' ? 2 : precision === 'auto' && hasFraction ? 2 : 0;
  const symbol = CURRENCIES[currency].symbol;
  if (lang === 'en') {
    const sign = v < 0 ? '-' : signed && v > 0 ? '+' : '';
    return `${sign}${symbol}${nf(digits, digits, lang).format(Math.abs(v))}`;
  }
  const body = nf(digits, digits, lang).format(v);
  const sign = signed && v > 0 ? '+' : '';
  return `${sign}${body} ${symbol}`;
}

const percentFormatters = new Map<string, Intl.NumberFormat>();

/** Yüzde (değer 0–100) — tr: "%12,5", en: "12.5%". */
export function formatPercent(value: number, digits = 0): string {
  const v = Number.isFinite(value) ? value : 0;
  const lang = getActiveLanguage();
  const key = `${lang}-${digits}`;
  let f = percentFormatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat(getIntlLocale(lang), { style: 'percent', minimumFractionDigits: 0, maximumFractionDigits: digits });
    percentFormatters.set(key, f);
  }
  return f.format(v / 100);
}

/** Hafta sayısı: tam sayıysa "52", küsuratlıysa "52,1" (en: "52.1"). */
export function formatWeeks(weeks: number): string {
  return nf(0, 1).format(Math.round(weeks * 10) / 10);
}

/** Çoğul seçimi için hafta sayısının gösterilen (yuvarlanmış) değeri. */
export function weeksCount(weeks: number): number {
  return Math.round(weeks * 10) / 10;
}

export function formatNumber(value: number): string {
  return nf(0, 2).format(value);
}

/**
 * Kullanıcının yazdığı tutarı sayıya çevirir.
 *  - tr: "5791", "5.791", "5.791,50", "5791,5", "25 000 ₺", "12.5"  (virgül ondalık, nokta binlik)
 *  - en: "5791", "5,791", "5,791.50", "5791.5", "25 000 ₺", "12,5" (nokta ondalık, virgül binlik)
 */
export function parseAmount(input: string, lang: AppLanguage = getActiveLanguage()): number | null {
  let s = input.trim().replace(/\s|₺|\$|€|TL/gi, '');
  if (!s) return null;
  if (lang === 'en') {
    if (s.includes('.')) {
      // Nokta ondalık ayracıdır; virgüller binlik ayracıdır.
      if (s.indexOf('.') !== s.lastIndexOf('.')) return null;
      s = s.replace(/,/g, '');
    } else if (/^\d{1,3}(,\d{3})+$/.test(s)) {
      // "5,791" veya "1,250,000" → binlik ayraçlı tam sayı
      s = s.replace(/,/g, '');
    } else if (s.includes(',')) {
      // "12,5" → tek virgül ondalık kabul edilir
      if (s.indexOf(',') !== s.lastIndexOf(',')) return null;
      s = s.replace(',', '.');
    }
  } else if (s.includes(',')) {
    // Virgül ondalık ayracıdır; noktalar binlik ayracıdır.
    if (s.indexOf(',') !== s.lastIndexOf(',')) return null;
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    // "5.791" veya "1.250.000" → binlik ayraçlı tam sayı
    s = s.replace(/\./g, '');
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? round2(n) : null;
}

/** Bir sayıyı form alanında düzenlemek için etkin dilin biçimine çevirir: 5791.5 → "5.791,5" / "5,791.5" */
export function amountToInput(value: number): string {
  return nf(0, 2).format(value);
}
