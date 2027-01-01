/**
 * LocalStorage kalıcılığı.
 *
 * Şema (anahtar: STORAGE_KEY):
 *   { "version": 3, "data": { setupCompleted, settings, fixed, debts, expenses, planned } }
 *
 * Kurallar:
 *  - Anahtar hiç yoksa (veya kayıtlı veri hiç yapılandırılmamışsa) → ilk açılış; boş başlangıç
 *    yapılandırması (defaults.ts, tüm değerler sıfır) uygulanır.
 *  - Anahtar varsa → asla varsayılanlarla ezilmez. Bozuk tekil kayıtlar atılır, geçerliler korunur.
 *  - JSON okunamıyorsa veya onarım gerekiyorsa → ham veri yedek anahtara kopyalanır.
 *  - Eski şemalar `migrate` ile güncel sürüme yükseltilir.
 */
import type {
  AppData,
  CategoryId,
  CurrencyCode,
  Debt,
  Expense,
  FixedExpense,
  IncomeSettings,
  ISODate,
  PlannedExpense,
  Settings,
} from '../types';
import { isCategoryId } from './categories.js';
import { isValidISODate, mondayOf, parseISODate, toISODate } from './dates.js';
import { createInitialData, createInitialSettings } from './defaults.js';
import { DEBT_KINDS, FIXED_KINDS, FREQUENCIES, PAY_FREQUENCIES, SURPLUS_MODES, isOneOf } from './finance-labels.js';
import type { Message } from './messages';
import { msg } from './messages.js';
import { CURRENCIES, round2 } from './format.js';

export const STORAGE_KEY = 'kisisel-butce:data';
export const BACKUP_PREFIX = 'kisisel-butce:backup:';
export const SCHEMA_VERSION = 3;
/** Bir bütçe döneminin en uzun süresi (gün). */
export const MAX_PERIOD_DAYS = 5 * 366;
const MAX_TEXT = 200;
const MAX_NOTE = 1000;
const MAX_INSTALLMENTS = 1000;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type LoadStatus = 'fresh' | 'loaded' | 'repaired' | 'corrupted';

export interface LoadResult {
  data: AppData;
  status: LoadStatus;
  /** Kullanıcıya gösterilecek açıklama (çeviri anahtarları; sırayla birleştirilir). */
  messages?: Message[];
}

// ---------------------------------------------------------------- Varsayılanlar

export function createDefaultIncome(): IncomeSettings {
  return { monthlySalary: 0, salaryMonths: 12, payFrequency: 'monthly', extraMonthlyIncome: 0, extraIncomeMonths: 12 };
}

export function createDefaultSettings(): Settings {
  return createInitialSettings();
}

/** Hiç yapılandırma yapılmamış mı? (kurulum tamamlanmamış ve hiçbir kayıt/gelir yok) */
export function isUnconfigured(d: AppData): boolean {
  return (
    !d.setupCompleted &&
    d.fixed.length === 0 &&
    d.debts.length === 0 &&
    d.expenses.length === 0 &&
    d.planned.length === 0 &&
    d.settings.income.monthlySalary === 0 &&
    d.settings.income.extraMonthlyIncome === 0
  );
}

// ---------------------------------------------------------------- Doğrulama

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNonNeg = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isPositive = (v: unknown): v is number => isNonNeg(v) && v > 0;
const isIntInRange = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

function cleanText(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim().slice(0, max);
  return t.length ? t : undefined;
}

function cleanTimestamp(v: unknown, fallback: string): string {
  return typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : fallback;
}

/** Alan alan doğrular; geçersiz alan varsayılana döner ve `repaired` işaretlenir. */
class Repairer {
  repaired = false;
  pick<T>(ok: boolean, value: unknown, fallback: T): T {
    if (!ok) this.repaired = true;
    return ok ? (value as T) : fallback;
  }
}

function sanitizeIncome(raw: unknown, r: Repairer): IncomeSettings {
  const d = createDefaultIncome();
  if (!isRecord(raw)) {
    r.repaired = true;
    return d;
  }
  return {
    monthlySalary: r.pick(isNonNeg(raw.monthlySalary), raw.monthlySalary, d.monthlySalary),
    salaryMonths: r.pick(isIntInRange(raw.salaryMonths, 0, 60), raw.salaryMonths, d.salaryMonths),
    payFrequency: r.pick(isOneOf(PAY_FREQUENCIES, raw.payFrequency), raw.payFrequency, d.payFrequency),
    extraMonthlyIncome: r.pick(isNonNeg(raw.extraMonthlyIncome), raw.extraMonthlyIncome, d.extraMonthlyIncome),
    extraIncomeMonths: r.pick(isIntInRange(raw.extraIncomeMonths, 0, 60), raw.extraIncomeMonths, d.extraIncomeMonths),
  };
}

export function sanitizeSettings(raw: unknown): { value: Settings; repaired: boolean } {
  const d = createDefaultSettings();
  if (!isRecord(raw)) return { value: d, repaired: true };
  const r = new Repairer();
  const startDate = r.pick(isValidISODate(raw.startDate), raw.startDate, d.startDate);
  const startDay = parseISODate(startDate) as number;
  const endDay = parseISODate(raw.endDate);
  const endOk = endDay !== null && endDay >= startDay && endDay - startDay < MAX_PERIOD_DAYS;
  const value: Settings = {
    startDate,
    endDate: r.pick(endOk, raw.endDate, startDate === d.startDate ? d.endDate : toISODate(startDay + 364)),
    currency: r.pick(typeof raw.currency === 'string' && raw.currency in CURRENCIES, raw.currency, d.currency as CurrencyCode),
    income: sanitizeIncome(raw.income, r),
    savingsTarget: r.pick(isNonNeg(raw.savingsTarget), raw.savingsTarget, d.savingsTarget),
    startingBalance: r.pick(isNonNeg(raw.startingBalance), raw.startingBalance, d.startingBalance),
    // Bu alan sonradan eklendi: hiç yoksa varsayılan kullanılır, kayıt "onarılmış" sayılmaz.
    surplusMode: raw.surplusMode === undefined ? d.surplusMode : r.pick(isOneOf(SURPLUS_MODES, raw.surplusMode), raw.surplusMode, d.surplusMode),
  };
  return { value, repaired: r.repaired };
}

function sanitizeMeta(raw: Record<string, unknown>): { id: string; name: string; createdAt: string; updatedAt: string } | null {
  const id = cleanText(raw.id, 100);
  const name = cleanText(raw.name, MAX_TEXT);
  if (!id || !name) return null;
  const createdAt = cleanTimestamp(raw.createdAt, new Date().toISOString());
  return { id, name, createdAt, updatedAt: cleanTimestamp(raw.updatedAt, createdAt) };
}

function sanitizeSpending(raw: Record<string, unknown>) {
  const meta = sanitizeMeta(raw);
  if (!meta || !isPositive(raw.amount)) return null;
  const category: CategoryId = isCategoryId(raw.category) ? raw.category : 'other';
  const note = cleanText(raw.note, MAX_NOTE);
  return { ...meta, amount: round2(raw.amount), category, ...(note ? { note } : {}) };
}

export function sanitizeExpense(raw: unknown): Expense | null {
  if (!isRecord(raw) || !isValidISODate(raw.date)) return null;
  const base = sanitizeSpending(raw);
  return base ? { ...base, date: raw.date } : null;
}

export function sanitizePlanned(raw: unknown): PlannedExpense | null {
  if (!isRecord(raw)) return null;
  const base = sanitizeSpending(raw);
  if (!base) return null;
  return {
    ...base,
    ...(isValidISODate(raw.targetDate) ? { targetDate: raw.targetDate } : {}),
    ...(isIntInRange(raw.installments, 2, MAX_INSTALLMENTS) ? { installments: raw.installments } : {}),
  };
}

export function sanitizeFixed(raw: unknown): FixedExpense | null {
  if (!isRecord(raw)) return null;
  const meta = sanitizeMeta(raw);
  if (!meta || !isPositive(raw.amount) || !isValidISODate(raw.startDate)) return null;
  const endOk = isValidISODate(raw.endDate) && raw.endDate >= raw.startDate;
  return {
    ...meta,
    kind: isOneOf(FIXED_KINDS, raw.kind) ? raw.kind : 'other',
    amount: round2(raw.amount),
    frequency: isOneOf(FREQUENCIES, raw.frequency) ? raw.frequency : 'monthly',
    startDate: raw.startDate,
    ...(endOk ? { endDate: raw.endDate as ISODate } : {}),
  };
}

export function sanitizeDebt(raw: unknown): Debt | null {
  if (!isRecord(raw)) return null;
  const meta = sanitizeMeta(raw);
  if (!meta || !isPositive(raw.installmentAmount) || !isValidISODate(raw.nextPaymentDate)) return null;
  if (!isIntInRange(raw.remainingInstallments, 0, MAX_INSTALLMENTS)) return null;
  const total = isIntInRange(raw.totalInstallments, 1, MAX_INSTALLMENTS) ? Math.max(raw.totalInstallments, raw.remainingInstallments) : Math.max(1, raw.remainingInstallments);
  const freq = raw.frequency === 'weekly' || raw.frequency === 'monthly' || raw.frequency === 'yearly' ? raw.frequency : 'monthly';
  return {
    ...meta,
    kind: isOneOf(DEBT_KINDS, raw.kind) ? raw.kind : 'other',
    installmentAmount: round2(raw.installmentAmount),
    totalInstallments: total,
    remainingInstallments: raw.remainingInstallments,
    nextPaymentDate: raw.nextPaymentDate,
    frequency: freq,
    ...(isValidISODate(raw.endDate) ? { endDate: raw.endDate } : {}),
    ...(isCategoryId(raw.category) ? { category: raw.category } : {}),
    ...(isValidISODate(raw.purchaseDate) ? { purchaseDate: raw.purchaseDate } : {}),
  };
}

function sanitizeList<T extends { id: string }>(raw: unknown, fn: (x: unknown) => T | null): { items: T[]; dropped: number } {
  if (!Array.isArray(raw)) return { items: [], dropped: raw === undefined ? 0 : 1 };
  const seen = new Set<string>();
  const items: T[] = [];
  let dropped = 0;
  for (const entry of raw) {
    const item = fn(entry);
    if (!item || seen.has(item.id)) {
      dropped++;
      continue;
    }
    seen.add(item.id);
    items.push(item);
  }
  return { items, dropped };
}

/** Ham bir nesneyi (depodan ya da içe aktarılan dosyadan) geçerli, güncel şemalı AppData'ya dönüştürür. */
export function sanitizeData(raw: unknown): { data: AppData; repaired: boolean; droppedItems: number } {
  const rec = isRecord(raw) ? raw : {};
  const settings = sanitizeSettings(rec.settings);
  const fixed = sanitizeList(rec.fixed, sanitizeFixed);
  const debts = sanitizeList(rec.debts, sanitizeDebt);
  const expenses = sanitizeList(rec.expenses, sanitizeExpense);
  const planned = sanitizeList(rec.planned, sanitizePlanned);
  const droppedItems = fixed.dropped + debts.dropped + expenses.dropped + planned.dropped;
  return {
    data: {
      setupCompleted: rec.setupCompleted === true,
      settings: settings.value,
      fixed: fixed.items,
      debts: debts.items,
      expenses: expenses.items,
      planned: planned.items,
    },
    repaired: settings.repaired || droppedItems > 0,
    droppedItems,
  };
}

// ---------------------------------------------------------------- Sürüm geçişleri

/**
 * Zarfı ({version, data}) güncel şemaya taşır.
 * v1: settings.totalMoney (elle girilmiş toplam para) vardı; gelir/sabit gider/borç yoktu.
 *     Değer kaybolmasın diye totalMoney başlangıç bakiyesine taşınır; kullanıcı gelirini sonra girer.
 */
export function migrate(envelope: Record<string, unknown>): { data: unknown; fromVersion: number } {
  const fromVersion = typeof envelope.version === 'number' ? envelope.version : 1;
  let data: unknown = isRecord(envelope.data) ? envelope.data : envelope;

  if (fromVersion < 2 && isRecord(data)) {
    const s = isRecord(data.settings) ? data.settings : {};
    data = {
      ...data,
      setupCompleted: true,
      fixed: [],
      debts: [],
      settings: {
        ...s,
        income: createDefaultIncome(),
        startingBalance: isNonNeg(s.totalMoney) ? s.totalMoney : 0,
      },
    };
  }
  // v2 → v3: "Pazartesi'ye hizalı başlangıç + totalWeeks hafta" → açık başlangıç/bitiş tarihi.
  // Eski dönem birebir korunur: başlangıç o haftanın Pazartesi'si, bitiş son haftanın Pazar'ı olur.
  if (fromVersion < 3 && isRecord(data) && isRecord(data.settings)) {
    const s = data.settings;
    const start = parseISODate(s.startDate);
    if (start !== null && !isValidISODate(s.endDate)) {
      const weeks = isIntInRange(s.totalWeeks, 1, 260) ? s.totalWeeks : 52;
      const monday = mondayOf(start);
      const { totalWeeks: _drop, ...rest } = s;
      data = { ...data, settings: { ...rest, startDate: toISODate(monday), endDate: toISODate(monday + weeks * 7 - 1) } };
    }
  }
  return { data, fromVersion };
}

// ---------------------------------------------------------------- Okuma / yazma

export function loadData(storage: StorageLike): LoadResult {
  let raw: string | null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return { data: createInitialData(), status: 'corrupted', messages: [msg('storage.accessFailed')] };
  }
  if (raw === null) return { data: createInitialData(), status: 'fresh' };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = undefined;
  }

  if (!isRecord(parsed)) {
    const backupKey = backupRaw(storage, raw);
    return {
      data: createInitialData(),
      status: 'corrupted',
      messages: [backupKey ? msg('storage.unreadableBackedUp', { key: backupKey }) : msg('storage.unreadable')],
    };
  }

  const { data: migrated, fromVersion } = migrate(parsed);
  const result = sanitizeData(migrated);
  // Depoda yalnızca hiç yapılandırılmamış boş veri varsa, ilk açılış gibi davran.
  if (!result.repaired && isUnconfigured(result.data)) return { data: createInitialData(), status: 'fresh' };
  const futureVersion = fromVersion > SCHEMA_VERSION;
  const migratedOld = fromVersion < SCHEMA_VERSION;

  if (result.repaired || futureVersion || migratedOld) {
    const backupKey = backupRaw(storage, raw);
    const messages: Message[] = [];
    if (fromVersion < 2) messages.push(msg('storage.migratedIncomeModel'));
    else if (migratedOld) messages.push(msg('storage.migratedPeriod'));
    if (futureVersion) messages.push(msg('storage.futureVersion'));
    if (result.droppedItems > 0) messages.push(msg('storage.droppedItems', { count: result.droppedItems }));
    else if (result.repaired && !migratedOld) messages.push(msg('storage.settingsRepaired'));
    if (backupKey) messages.push(msg('storage.backedUp', { key: backupKey }));
    return { data: result.data, status: 'repaired', messages };
  }
  return { data: result.data, status: 'loaded' };
}

function backupRaw(storage: StorageLike, raw: string): string | null {
  const key = `${BACKUP_PREFIX}${Date.now()}`;
  try {
    storage.setItem(key, raw);
    return key;
  } catch {
    return null;
  }
}

export function serializeData(data: AppData): string {
  return JSON.stringify({ version: SCHEMA_VERSION, data });
}

export function saveData(storage: StorageLike, data: AppData): { ok: true } | { ok: false; error: Message } {
  try {
    storage.setItem(STORAGE_KEY, serializeData(data));
    return { ok: true };
  } catch (err) {
    const quota = err instanceof DOMException && (err.name === 'QuotaExceededError' || err.code === 22);
    return { ok: false, error: msg(quota ? 'storage.quotaExceeded' : 'storage.saveFailed') };
  }
}

/** localStorage kullanılamıyorsa (gizli mod vb.) bellek içi yedek depo döner. */
export function getBrowserStorage(): { storage: StorageLike; persistent: boolean } {
  try {
    const ls = window.localStorage;
    const probe = '__kisisel-butce-probe__';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return { storage: ls, persistent: true };
  } catch {
    return { storage: createMemoryStorage(), persistent: false };
  }
}

export function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & { dump(): Record<string, string> } {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
    dump: () => Object.fromEntries(map),
  };
}
