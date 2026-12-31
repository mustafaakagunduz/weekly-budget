import type { ISODate } from '../types';

/**
 * Tüm tarih hesapları "gün numarası" (1970-01-01'den bu yana geçen gün, UTC) üzerinden yapılır.
 * Böylece saat dilimi ve yaz saati kaymaları hesapları bozmaz.
 */
const MS_PER_DAY = 86_400_000;

const pad = (n: number) => String(n).padStart(2, '0');

export function parseISODate(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const t = Date.UTC(y, mo - 1, d);
  const dt = new Date(t);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return Math.round(t / MS_PER_DAY);
}

export function isValidISODate(value: unknown): value is ISODate {
  return parseISODate(value) !== null;
}

export function toISODate(day: number): ISODate {
  const dt = new Date(day * MS_PER_DAY);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

/** Kullanıcının yerel saatine göre bugünün tarihi. */
export function localTodayISO(now: Date = new Date()): ISODate {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** 0 = Pazartesi … 6 = Pazar. (1970-01-01 bir Perşembe'dir.) */
export function dayOfWeek(day: number): number {
  return (((day + 3) % 7) + 7) % 7;
}

/** Verilen günün içinde bulunduğu haftanın Pazartesi'si. */
export function mondayOf(day: number): number {
  return day - dayOfWeek(day);
}

export function addDays(iso: ISODate, days: number): ISODate {
  const d = parseISODate(iso);
  if (d === null) return iso;
  return toISODate(d + days);
}

function dayToDate(day: number): Date {
  return new Date(day * MS_PER_DAY);
}

const longFmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const shortFmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const shortYearFmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const weekdayFmt = new Intl.DateTimeFormat('tr-TR', { weekday: 'long', timeZone: 'UTC' });

export function formatDayLong(day: number): string {
  return longFmt.format(dayToDate(day));
}

export function formatDayShort(day: number, withYear = false): string {
  return (withYear ? shortYearFmt : shortFmt).format(dayToDate(day));
}

export function formatWeekday(day: number): string {
  return weekdayFmt.format(dayToDate(day));
}

export function formatISODate(iso: ISODate, withYear = true): string {
  const d = parseISODate(iso);
  if (d === null) return iso;
  return formatDayShort(d, withYear);
}

const monthFmt = new Intl.DateTimeFormat('tr-TR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** "Ocak 2027" */
export function formatMonth(day: number): string {
  return monthFmt.format(dayToDate(day));
}

/** Ay anahtarı: "2027-01" (gruplama için). */
export function monthKey(day: number): string {
  return toISODate(day).slice(0, 7);
}

export function formatRange(startDay: number, endDay: number): string {
  const sameYear = dayToDate(startDay).getUTCFullYear() === dayToDate(endDay).getUTCFullYear();
  return `${formatDayShort(startDay, !sameYear)} – ${formatDayShort(endDay, true)}`;
}
