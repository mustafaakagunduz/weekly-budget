/**
 * Tekrarlayan ödemelerin (sabit giderler, taksitler) tarihlerini üretir.
 * Aylık ödemelerde ayın günü korunur; ay daha kısaysa ayın son gününe kaydırılır (31 Ocak → 28/29 Şubat).
 */
import type { Frequency } from '../types';

const MS_PER_DAY = 86_400_000;
const SAFETY_LIMIT = 5000;

function parts(day: number): [number, number, number] {
  const d = new Date(day * MS_PER_DAY);
  return [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()];
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
}

function addMonthsClamped(day: number, months: number): number {
  const [y, m, d] = parts(day);
  const total = m + months;
  const yy = y + Math.floor(total / 12);
  const mm = ((total % 12) + 12) % 12;
  return Math.round(Date.UTC(yy, mm, Math.min(d, daysInMonth(yy, mm))) / MS_PER_DAY);
}

/** Başlangıçtan itibaren k. ödemenin günü (k = 0 ilk ödeme). */
export function nthOccurrence(start: number, frequency: Frequency, k: number): number {
  switch (frequency) {
    case 'once':
      return k === 0 ? start : Number.POSITIVE_INFINITY;
    case 'weekly':
      return start + 7 * k;
    case 'monthly':
      return addMonthsClamped(start, k);
    case 'yearly':
      return addMonthsClamped(start, 12 * k);
  }
}

export interface OccurrenceQuery {
  start: number;
  frequency: Frequency;
  /** En fazla kaç ödeme yapılacak (taksit sayısı). Pencere dışındaki ödemeler de sayılır. */
  maxCount?: number;
  /** Bu günden sonra ödeme olmaz (dahil). */
  until?: number | null;
  windowStart: number;
  windowEnd: number;
}

/** Pencere [windowStart, windowEnd] (dahil) içine düşen ödeme günleri. */
export function occurrencesInWindow(q: OccurrenceQuery): number[] {
  const out: number[] = [];
  const max = q.maxCount ?? Number.POSITIVE_INFINITY;
  if (max <= 0) return out;
  const limit = Math.min(q.windowEnd, q.until ?? Number.POSITIVE_INFINITY);

  // Haftalıkta pencere başına doğrudan atla (sayaç k yine tüketilen ödeme sayısıdır).
  let k = q.frequency === 'weekly' && q.windowStart > q.start ? Math.floor((q.windowStart - q.start) / 7) : 0;

  for (let guard = 0; guard < SAFETY_LIMIT && k < max; guard++, k++) {
    const day = nthOccurrence(q.start, q.frequency, k);
    if (!Number.isFinite(day) || day > limit) break;
    if (day >= q.windowStart) out.push(day);
  }
  return out;
}
