import type { CurrencyCode } from '../types';

export const CURRENCIES: Record<CurrencyCode, { symbol: string; label: string }> = {
  TRY: { symbol: '₺', label: 'Türk Lirası (₺)' },
  USD: { symbol: '$', label: 'ABD Doları ($)' },
  EUR: { symbol: '€', label: 'Euro (€)' },
};

export const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

const formatters = new Map<string, Intl.NumberFormat>();
function nf(min: number, max: number): Intl.NumberFormat {
  const key = `${min}-${max}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: min, maximumFractionDigits: max });
    formatters.set(key, f);
  }
  return f;
}

export interface MoneyFormatOptions {
  /** 'auto': kuruş varsa 2 hane, yoksa 0. 'whole': her zaman tam sayıya yuvarla. */
  precision?: 'auto' | 'whole' | 'exact';
  signed?: boolean;
}

/** tr-TR biçiminde tutar: "5.791 ₺" */
export function formatMoney(value: number, currency: CurrencyCode = 'TRY', opts: MoneyFormatOptions = {}): string {
  const { precision = 'whole', signed = false } = opts;
  const safe = Number.isFinite(value) ? value : 0;
  let v = precision === 'whole' ? Math.round(safe) : round2(safe);
  if (Object.is(v, -0)) v = 0;
  const hasFraction = !Number.isInteger(v);
  const digits = precision === 'exact' ? 2 : precision === 'auto' && hasFraction ? 2 : 0;
  const body = nf(digits, digits).format(v);
  const sign = signed && v > 0 ? '+' : '';
  return `${sign}${body} ${CURRENCIES[currency].symbol}`;
}

export function formatPercent(value: number, digits = 0): string {
  const v = Number.isFinite(value) ? value : 0;
  return `%${nf(0, digits).format(v)}`;
}

/** Hafta sayısı: tam sayıysa "52", küsuratlıysa "52,1". */
export function formatWeeks(weeks: number): string {
  return nf(0, 1).format(Math.round(weeks * 10) / 10);
}

export function formatNumber(value: number): string {
  return nf(0, 2).format(value);
}

/**
 * Kullanıcının yazdığı tutarı sayıya çevirir. Türkçe biçimleri destekler:
 * "5791", "5.791", "5.791,50", "5791,5", "25 000 ₺", "12.5"
 */
export function parseAmount(input: string): number | null {
  let s = input.trim().replace(/\s|₺|\$|€|TL/gi, '');
  if (!s) return null;
  if (s.includes(',')) {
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

/** Bir sayıyı form alanında düzenlemek için tr-TR biçimine çevirir: 5791.5 → "5.791,5" */
export function amountToInput(value: number): string {
  return nf(0, 2).format(value);
}
