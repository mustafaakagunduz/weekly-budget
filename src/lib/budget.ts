/**
 * Bütçe hesaplamaları — gelir öncelikli model. UI'dan tamamen bağımsızdır;
 * tüm değerler kayıtlı gelir ve gider verilerinden türetilir.
 *
 *   Yıllık gelir
 * + Başlangıç bakiyesi
 * − Sabit giderler (dönem içi)
 * − Borç / taksit ödemeleri (dönem içi)
 * = Kullanılabilir toplam para
 * − Birikim hedefi
 * = Değişken harcama bütçesi
 * − Gerçekleşen değişken harcamalar (yalnızca dönem içi)
 * = Kalan harcama bütçesi
 * ÷ Kalan hafta (bu hafta dahil)
 * = Güncel haftalık harcama hakkı (genel ortalama)
 *
 * Ana sayfada öne çıkan "bu hafta kalan" değeri ise hafta başı hakkı − bu hafta harcanandır (leftThisWeek);
 * bu haftanın harcaması böylece tüm haftalara yayılmış gibi değil, bu haftanın hakkından düşülmüş görünür.
 *
 * "Artanı sonraki haftaya aktar" (carry) modunda güncel hak, bu haftanın hafta başı hakkıdır:
 * plandaki hak + geçen haftanın artanı − önceki aşımlardan bu haftaya düşen pay (bkz. getWeeklyBreakdown).
 *
 * Dönem: başlangıç ve bitiş tarihi arası (ikisi de dahil). Hafta sınırı Pazartesi – Pazar; ilk ve son hafta kısmi
 * olabilir. Kalan hafta = kalan gün / 7, böylece 365 günlük bir yıl 52,14 hafta sayılır ve kısmi haftalar
 * gün sayısı oranında pay alır.
 */
import type { CategoryId, Debt, Expense, FixedExpense, IncomeSettings, ISODate, PlannedExpense, Settings, SurplusMode } from '../types';
import { mondayOf, parseISODate, toISODate } from './dates';
import { round2 } from './format';
import { nthOccurrence, occurrencesInWindow } from './recurrence';

/** Kuruş altı farkları yok saymak için tolerans. */
const EPSILON = 0.005;

// ---------------------------------------------------------------- Dönem

export interface TrackingPeriod {
  /** Dönemin ilk günü (gün numarası, dahil). */
  startDay: number;
  /** Dönemin son günü (gün numarası, dahil). */
  endDay: number;
  /** İlk haftanın Pazartesi'si; hafta indeksleri buradan sayılır. */
  firstMonday: number;
  totalDays: number;
  /** Döneme değen Pazartesi–Pazar haftası sayısı (kısmi haftalar dahil). */
  totalWeeks: number;
}

export function getTrackingPeriod(settings: Pick<Settings, 'startDate' | 'endDate'>, fallbackDay = 0): TrackingPeriod {
  const startDay = parseISODate(settings.startDate) ?? fallbackDay;
  const endDay = Math.max(startDay, parseISODate(settings.endDate) ?? startDay + 364);
  const firstMonday = mondayOf(startDay);
  return {
    startDay,
    endDay,
    firstMonday,
    totalDays: endDay - startDay + 1,
    totalWeeks: Math.floor((endDay - firstMonday) / 7) + 1,
  };
}

/** Günün hafta indeksi (0 tabanlı, ilk haftanın Pazartesi'sinden). Dönem dışı günler için de bir sayı döner. */
export function getWeekIndex(day: number, period: TrackingPeriod): number {
  return Math.floor((day - period.firstMonday) / 7);
}

/** Bir haftanın dönem içine düşen ilk ve son günü (kısmi haftalarda kırpılır). */
export function getWeekBounds(index: number, period: TrackingPeriod): { start: number; end: number; days: number } {
  const monday = period.firstMonday + index * 7;
  const start = Math.max(period.startDay, monday);
  const end = Math.min(period.endDay, monday + 6);
  return { start, end, days: Math.max(0, end - start + 1) };
}

export function isDayInPeriod(day: number, period: TrackingPeriod): boolean {
  return day >= period.startDay && day <= period.endDay;
}

export function isDateInPeriod(date: ISODate, period: TrackingPeriod): boolean {
  const day = parseISODate(date);
  return day !== null && isDayInPeriod(day, period);
}

/** İçinde bulunulan hafta dönem içindeyse indeksi, değilse null. */
export function getCurrentWeekIndex(period: TrackingPeriod, todayDay: number): number | null {
  return isDayInPeriod(todayDay, period) ? getWeekIndex(todayDay, period) : null;
}

/**
 * Kalan gün sayısı — içinde bulunulan hafta TAMAMEN dahil (haftanın Pazartesi'sinden, dönem başı ile kırpılarak).
 * Dönem başlamadıysa tüm günler, bittiyse 0.
 */
export function getRemainingDays(period: TrackingPeriod, todayDay: number): number {
  if (todayDay < period.startDay) return period.totalDays;
  if (todayDay > period.endDay) return 0;
  return period.endDay - Math.max(period.startDay, mondayOf(todayDay)) + 1;
}

/** Kalan hafta = kalan gün / 7 (bu hafta dahil). Kısmi haftalar nedeniyle küsuratlı olabilir (ör. 52,14). */
export function getRemainingWeeks(period: TrackingPeriod, todayDay: number): number {
  return getRemainingDays(period, todayDay) / 7;
}

// ---------------------------------------------------------------- Gelir

export interface IncomeBreakdown {
  salaryTotal: number;
  extraTotal: number;
  total: number;
  /** Maaş ödeme sıklığına göre ödeme başına düşen ortalama tutar. */
  perPayment: number;
  paymentsPerYear: number;
}

const PAYMENTS_PER_YEAR = { monthly: 12, biweekly: 26, weekly: 52 } as const;

/** Beklenen gelir = (net aylık maaş × maaş ayı) + (ek aylık gelir × ek gelir ayı) */
export function getExpectedIncome(income: IncomeSettings): IncomeBreakdown {
  const salaryTotal = round2(income.monthlySalary * income.salaryMonths);
  const extraTotal = round2(income.extraMonthlyIncome * income.extraIncomeMonths);
  const paymentsPerYear = PAYMENTS_PER_YEAR[income.payFrequency];
  return {
    salaryTotal,
    extraTotal,
    total: round2(salaryTotal + extraTotal),
    perPayment: round2((income.monthlySalary * 12) / paymentsPerYear),
    paymentsPerYear,
  };
}

// ---------------------------------------------------------------- Sabit giderler

export interface FixedItemTotal {
  id: string;
  occurrences: number;
  total: number;
  /** Dönem içindeki ödeme günleri. */
  days: number[];
}

export function getFixedExpenseInPeriod(item: FixedExpense, period: TrackingPeriod): FixedItemTotal {
  const start = parseISODate(item.startDate);
  const days =
    start === null || period.totalWeeks === 0
      ? []
      : occurrencesInWindow({
          start,
          frequency: item.frequency,
          until: item.endDate ? parseISODate(item.endDate) : null,
          windowStart: period.startDay,
          windowEnd: period.endDay,
        });
  return { id: item.id, occurrences: days.length, total: round2(days.length * item.amount), days };
}

// ---------------------------------------------------------------- Borçlar

export interface DebtItemTotal {
  id: string;
  /** Dönem içinde ödenecek taksit sayısı. */
  installmentsInPeriod: number;
  /** Dönem içinde ödenecek tutar. */
  totalInPeriod: number;
  /** Toplam kalan borç (dönem dışı taksitler dahil). */
  remainingTotal: number;
  /** Dönem bittikten sonra kalacak taksit sayısı. */
  installmentsAfterPeriod: number;
  days: number[];
  lastPaymentDay: number | null;
}

export function getDebtInPeriod(debt: Debt, period: TrackingPeriod): DebtItemTotal {
  const start = parseISODate(debt.nextPaymentDate);
  const until = debt.endDate ? parseISODate(debt.endDate) : null;
  const remaining = Math.max(0, Math.floor(debt.remainingInstallments));
  const days =
    start === null || period.totalWeeks === 0
      ? []
      : occurrencesInWindow({ start, frequency: debt.frequency, maxCount: remaining, until, windowStart: period.startDay, windowEnd: period.endDay });
  // Tüm kalan taksitler (bitiş tarihi sınırıyla) — kalan toplam borcu bulmak için.
  const all =
    start === null
      ? []
      : occurrencesInWindow({ start, frequency: debt.frequency, maxCount: remaining, until, windowStart: start, windowEnd: Number.MAX_SAFE_INTEGER });
  const afterPeriod = all.filter((d) => d > period.endDay).length;
  return {
    id: debt.id,
    installmentsInPeriod: days.length,
    totalInPeriod: round2(days.length * debt.installmentAmount),
    remainingTotal: round2(all.length * debt.installmentAmount),
    installmentsAfterPeriod: afterPeriod,
    days,
    lastPaymentDay: all.length ? (all[all.length - 1] ?? null) : null,
  };
}

// ---------------------------------------------------------------- Temel formüller

export function calculateTotal(items: readonly { amount: number }[]): number {
  let sum = 0;
  for (const item of items) sum += item.amount;
  return round2(sum);
}

/** Yalnızca dönem içinde tarihlenmiş harcamaların toplamı. Dönem öncesi/sonrası harcamalar sayılmaz. */
export function getSpentInPeriod(expenses: readonly Pick<Expense, 'amount' | 'date'>[], period: TrackingPeriod): number {
  let sum = 0;
  for (const e of expenses) if (isDateInPeriod(e.date, period)) sum += e.amount;
  return round2(sum);
}

/** Kalan bütçe = Değişken harcama bütçesi − Gerçekleşen harcamalar (negatif olabilir). */
export function getRemainingBudget(variableBudget: number, totalSpent: number): number {
  return round2(variableBudget - totalSpent);
}

/** Haftalık hak = Kalan bütçe / Kalan hafta. Kalan hafta 0 ise null (sıfıra bölme yapılmaz). */
export function getWeeklyAllowance(remainingBudget: number, remainingWeeks: number): number | null {
  if (!(remainingWeeks > 0)) return null;
  return remainingBudget / remainingWeeks;
}

/** Bütçenin yüzde kaçı kullanıldı. 100'ü aşabilir. */
export function getBudgetUsagePercent(budget: number, spent: number): number {
  if (budget <= 0) return spent > 0 ? 100 : 0;
  return (spent / budget) * 100;
}

export interface SavingsProgress {
  achieved: number;
  projected: number;
  percent: number;
  shortfall: number;
}

/**
 * Birikimin dönem boyunca eşit hızda biriktiği varsayılır: biriken = hedef × (geçen hafta / toplam hafta).
 * Harcama bütçesi aşılırsa aşan kısım birikimden düşülür (birikim negatif olamaz).
 */
export function getSavingsProgress(params: { savingsTarget: number; elapsedWeeks: number; totalWeeks: number; remainingBudget: number }): SavingsProgress {
  const { savingsTarget, elapsedWeeks, totalWeeks, remainingBudget } = params;
  const shortfall = remainingBudget < 0 ? -remainingBudget : 0;
  const timeShare = totalWeeks > 0 ? Math.min(1, Math.max(0, elapsedWeeks / totalWeeks)) : 1;
  const achieved = round2(Math.max(0, savingsTarget * timeShare - shortfall));
  const projected = round2(Math.max(0, savingsTarget - shortfall));
  const percent = savingsTarget > 0 ? Math.min(100, (achieved / savingsTarget) * 100) : 0;
  return { achieved, projected, percent, shortfall: round2(shortfall) };
}

// ---------------------------------------------------------------- Haftalık analiz

export type WeekStatus = 'within' | 'over' | 'upcoming';

export interface WeekSummary {
  index: number;
  number: number;
  /** Haftanın dönem içindeki ilk/son günü (kısmi haftalarda kırpılmış). */
  startDay: number;
  endDay: number;
  /** Haftanın dönem içindeki gün sayısı (1–7). */
  days: number;
  /** Plandaki hak: değişken bütçe × (haftanın gün sayısı / dönemin gün sayısı). Harcamalardan bağımsızdır. */
  base: number;
  /**
   * Hafta başındaki hak.
   *  - distribute: (bütçe − bu haftadan önceki harcamalar) × (haftanın gün sayısı / bu hafta dahil kalan gün).
   *  - carry: plandaki hak + önceki haftadan aktarılan artan − bu haftaya düşen aşım payı.
   */
  allowance: number;
  /** carry: önceki (biten) haftadan aktarılan artan. distribute'ta her zaman 0. */
  carriedIn: number;
  /** carry: önceki haftaların aşımından bu haftaya düşen pay. distribute'ta her zaman 0. */
  overrunShare: number;
  spent: number;
  remaining: number;
  /** Dönem başından bu haftanın sonuna kadar plana göre fark: Σ(plandaki hak − harcanan). Pozitif = plandan öndesin. */
  cumulativeDiff: number;
  expenseCount: number;
  isCurrent: boolean;
  isPast: boolean;
  status: WeekStatus;
}

/**
 * Hiçbir haftanın hakkı sabitlenmez; iki dağıtım biçimi vardır:
 *
 *  - 'distribute' (varsayılan): her hafta, o haftanın başındaki kalan bütçenin kalan günlere oranlanmasıyla
 *    bulunur. Artan da aşım da kalan tüm haftalara yayılır.
 *  - 'carry' (karma): biten bir haftanın artanı TAMAMEN bir sonraki haftaya aktarılır; aşım ise sonraki
 *    haftalara gün oranında yayılır, böylece tek bir hafta sıfıra düşmez. Henüz bitmemiş (bu hafta ve
 *    gelecek) haftaların artanı kesinleşmediğinden aktarılmaz; aşımları ise hemen yayılır.
 *
 * Her iki biçimde de hakların toplamı + dönem sonunda kalan = değişken bütçedir.
 * Dönem dışındaki harcamalar hesaba katılmaz.
 */
export function getWeeklyBreakdown(
  variableBudget: number,
  expenses: readonly Pick<Expense, 'amount' | 'date'>[],
  period: TrackingPeriod,
  todayDay: number,
  mode: SurplusMode = 'distribute',
): WeekSummary[] {
  const n = period.totalWeeks;
  const buckets = new Array<number>(n).fill(0);
  const counts = new Array<number>(n).fill(0);
  for (const e of expenses) {
    const day = parseISODate(e.date);
    if (day === null || !isDayInPeriod(day, period)) continue;
    const idx = getWeekIndex(day, period);
    buckets[idx] = (buckets[idx] ?? 0) + e.amount;
    counts[idx] = (counts[idx] ?? 0) + 1;
  }

  const todayIdx = todayDay < period.startDay ? -1 : todayDay > period.endDay ? n : getWeekIndex(todayDay, period);
  const weeks: WeekSummary[] = [];
  let spentBefore = 0;
  let cumulativeDiff = 0;
  // carry: bir sonraki haftaya aktarılacak artan ve henüz dağıtılmamış aşım.
  let carry = 0;
  let overrun = 0;
  for (let i = 0; i < n; i++) {
    const { start, end, days } = getWeekBounds(i, period);
    const daysLeft = period.endDay - start + 1;
    const base = (variableBudget * days) / period.totalDays;
    const spent = round2(buckets[i] ?? 0);
    const isCurrent = i === todayIdx;
    const isPast = i < todayIdx;

    let allowance: number;
    let carriedIn = 0;
    let overrunShare = 0;
    if (mode === 'carry') {
      carriedIn = carry;
      overrunShare = (overrun * days) / daysLeft;
      overrun -= overrunShare;
      allowance = base + carriedIn - overrunShare;
    } else {
      allowance = ((variableBudget - spentBefore) * days) / daysLeft;
    }

    const remaining = allowance - spent;
    if (mode === 'carry') {
      if (remaining < 0) {
        overrun += -remaining;
        carry = 0;
      } else {
        carry = isPast ? remaining : 0;
      }
    }
    cumulativeDiff += base - spent;

    weeks.push({
      index: i,
      number: i + 1,
      startDay: start,
      endDay: end,
      days,
      base,
      allowance,
      carriedIn,
      overrunShare,
      spent,
      remaining,
      cumulativeDiff,
      expenseCount: counts[i] ?? 0,
      isCurrent,
      isPast,
      status: remaining < -EPSILON ? 'over' : isPast || isCurrent ? 'within' : 'upcoming',
    });
    spentBefore += spent;
  }
  return weeks;
}

export interface PlanDiff {
  /** Biten haftalar sonunda plana göre fark (pozitif = plandan öndesin). */
  completed: number;
  completedWeeks: number;
}

/**
 * Plana göre birikmiş fark: Σ(plandaki hak − harcanan), yalnızca biten haftalar.
 * Süren hafta sayılmaz; hafta ortasında harcanmamış günler "artı" gibi görünürdü.
 */
export function getPlanDiff(weeks: readonly WeekSummary[]): PlanDiff {
  let completed = 0;
  let completedWeeks = 0;
  for (const w of weeks) {
    if (!w.isPast) break;
    completed = w.cumulativeDiff;
    completedWeeks++;
  }
  return { completed, completedWeeks };
}

export interface WeeklyTargetPlan {
  /** Bu haftadan sonra kalan gün sayısı. */
  daysAfter: number;
  /** Hedefi tutturmak için bu haftadan sonrasına ayrılması gereken tutar. */
  neededAfter: number;
  /** Bu hafta (bugüne kadarki harcamalardan sonra) en fazla ne kadar daha harcanabilir. Negatifse hedef tutmaz. */
  canSpendThisWeek: number;
  feasible: boolean;
  /** Bu hafta hiç harcamazsan kalan haftalarda ulaşılabilecek en yüksek ortalama haftalık hak. */
  maxWeeklyTarget: number;
}

/**
 * "Bu haftadan sonra her hafta ortalama `target` harcamak istiyorum" hedefi için bu haftanın sınırı.
 *   gereken     = hedef × (bu haftadan sonraki gün / 7)
 *   bu hafta    = kalan bütçe − gereken   (kalan bütçe, bu haftanın harcamalarını zaten içerir)
 * Aktif hafta yoksa ya da bu son haftaysa null.
 */
export function planForWeeklyTarget(
  params: { remainingBudget: number; remainingDays: number; currentWeek: Pick<WeekSummary, 'days'> | null },
  target: number,
): WeeklyTargetPlan | null {
  const { remainingBudget, remainingDays, currentWeek } = params;
  if (!currentWeek || !(target >= 0)) return null;
  const daysAfter = remainingDays - currentWeek.days;
  if (daysAfter <= 0) return null;
  const neededAfter = round2((target * daysAfter) / 7);
  const canSpendThisWeek = round2(remainingBudget - neededAfter);
  return {
    daysAfter,
    neededAfter,
    canSpendThisWeek,
    feasible: canSpendThisWeek >= -EPSILON,
    maxWeeklyTarget: round2((Math.max(0, remainingBudget) * 7) / daysAfter),
  };
}

export function getCategoryTotals(expenses: readonly Pick<Expense, 'amount' | 'category'>[]): Map<CategoryId, number> {
  const map = new Map<CategoryId, number>();
  for (const e of expenses) map.set(e.category, round2((map.get(e.category) ?? 0) + e.amount));
  return map;
}

/**
 * Kategorili (taksitli alışveriş) borçların dönem içinde bugüne kadar ödenen taksitleri, kategori başına tek kayıt.
 * getCategoryTotals'a harcamalarla birlikte verilebilir.
 */
export function getInstallmentSpending(debts: readonly Debt[], period: TrackingPeriod, todayDay: number): { amount: number; category: CategoryId }[] {
  const out: { amount: number; category: CategoryId }[] = [];
  for (const d of debts) {
    if (!d.category) continue;
    const paid = getDebtInPeriod(d, period).days.filter((day) => day <= todayDay).length;
    if (paid > 0) out.push({ category: d.category, amount: round2(paid * d.installmentAmount) });
  }
  return out;
}

/** Taksitli planın ilk taksit günü: planlanan tarihten bir ay sonra. Tarih yoksa null. */
export function plannedFirstInstallment(p: Pick<PlannedExpense, 'targetDate'>): ISODate | null {
  return p.targetDate ? defaultFirstInstallment(p.targetDate) : null;
}

export interface PlannedImpact {
  /** Taksit başına tutar (taksitsizse toplam tutar). */
  perInstallment: number;
  /** Dönem içine düşen taksit sayısı (taksitsizse 1). */
  installmentsInPeriod: number;
  /** Tahmini haftalık hakka yansıyan tutar. */
  inPeriod: number;
}

/**
 * Planlanan bir harcamanın dönem bütçesine etkisi. Taksitsiz planın tamamı sayılır; taksitli planda
 * (gerçekleşince oluşacak borç gibi) yalnızca dönem içine düşen taksitler. Tarihsiz taksitli plan tamamen sayılır.
 */
export function getPlannedImpact(p: Pick<PlannedExpense, 'amount' | 'targetDate' | 'installments'>, period: TrackingPeriod): PlannedImpact {
  const n = p.installments ?? 0;
  const first = n >= 2 ? plannedFirstInstallment(p) : null;
  const firstDay = first ? parseISODate(first) : null;
  if (firstDay === null) return { perInstallment: p.amount, installmentsInPeriod: 1, inPeriod: round2(p.amount) };
  const perInstallment = round2(p.amount / n);
  const count = occurrencesInWindow({ start: firstDay, frequency: 'monthly', maxCount: n, windowStart: period.startDay, windowEnd: period.endDay }).length;
  return { perInstallment, installmentsInPeriod: count, inPeriod: round2(perInstallment * count) };
}

/** Bir aylık taksit planının ilk ödeme günü için varsayılan: alışverişten bir ay sonra (ay sonu kırpılır). */
export function defaultFirstInstallment(purchaseDate: ISODate): ISODate | null {
  const day = parseISODate(purchaseDate);
  return day === null ? null : toISODate(nthOccurrence(day, 'monthly', 1));
}

// ---------------------------------------------------------------- Mükerrer kayıt kontrolü

export interface DuplicateHint {
  kind: 'fixed' | 'debt';
  name: string;
}

/**
 * Değişken harcama olarak girilen bir tutar, sabit gider ya da taksit tutarıyla aynıysa uyarı verir.
 * Bu ödemeler zaten hesaba dahil olduğundan tekrar girilmeleri çift sayıma yol açar.
 */
export function findPossibleDuplicate(amount: number, fixed: readonly FixedExpense[], debts: readonly Debt[]): DuplicateHint | null {
  if (!(amount > 0)) return null;
  const same = (a: number) => Math.abs(a - amount) < EPSILON;
  const f = fixed.find((x) => same(x.amount));
  if (f) return { kind: 'fixed', name: f.name };
  const d = debts.find((x) => same(x.installmentAmount));
  if (d) return { kind: 'debt', name: d.name };
  return null;
}

/** Aynı türde, aynı taksit tutarı ve aynı tarihle girilmiş iki borç büyük olasılıkla mükerrerdir. */
export function findDuplicateDebts(debts: readonly Debt[]): Set<string> {
  const seen = new Map<string, string>();
  const dup = new Set<string>();
  for (const d of debts) {
    const key = `${d.kind}|${round2(d.installmentAmount)}|${d.nextPaymentDate}`;
    const prev = seen.get(key);
    if (prev) {
      dup.add(prev);
      dup.add(d.id);
    } else seen.set(key, d.id);
  }
  return dup;
}

// ---------------------------------------------------------------- Özet

export type PeriodPhase = 'not-started' | 'active' | 'ended';

export interface BudgetSummary {
  period: TrackingPeriod;
  phase: PeriodPhase;
  income: IncomeBreakdown;
  startingBalance: number;
  fixedItems: FixedItemTotal[];
  fixedTotal: number;
  debtItems: DebtItemTotal[];
  debtTotal: number;
  /** Sabit giderler + borç ödemeleri (dönem içi). */
  obligationsTotal: number;
  /** Kredi kartı taksitlerinin toplam kalan borcu (ödeme takviminden ayrı gösterilir). */
  creditCardOutstanding: number;
  creditCardCount: number;
  /** Gelir + başlangıç bakiyesi − sabit giderler − borçlar */
  discretionaryTotal: number;
  savingsTarget: number;
  /** Kullanılabilir para − birikim hedefi */
  variableBudget: number;
  totalSpent: number;
  /** Dönem dışında tarihlenmiş (hesaba katılmayan) harcamaların toplamı. */
  spentOutsidePeriod: number;
  remainingBudget: number;
  /** Bu hafta dahil kalan gün. */
  remainingDays: number;
  /** remainingDays / 7 — küsuratlı olabilir. */
  remainingWeeks: number;
  elapsedWeeks: number;
  totalWeeksExact: number;
  /** Kalan bütçenin kalan haftalara ortalaması (distribute) ya da bu haftanın hafta başı hakkı (carry). */
  weeklyAllowance: number | null;
  /**
   * Bu hafta kalan hak: hafta başı hakkı − bu hafta harcanan. Harcama yapıldıkça birebir düşer.
   * Aktif hafta yoksa (dönem başlamadı / bitti) null.
   */
  leftThisWeek: number | null;
  projectedWeeklyAllowance: number | null;
  /**
   * Genel haftalık hak: kalan bütçe ÷ kalan hafta, 7 günlük tam hafta karşılığı. Dağıtım biçiminden ve
   * kısa (dönem başı/sonu) haftalardan etkilenmez; bu haftanın hakkı gün sayısına göre bunun orantılısıdır.
   */
  fullWeekAllowance: number | null;
  /** Planlananlar dahil genel haftalık hak. */
  projectedFullWeekAllowance: number | null;
  /** Planlanan harcamaların toplam tutarı (taksitli planlar dönem dışı taksitleriyle birlikte). */
  plannedTotal: number;
  /** Planlananların dönem içine düşen kısmı; tahmini haftalık hak bununla hesaplanır. */
  plannedInPeriod: number;
  budgetUsagePercent: number;
  timeElapsedPercent: number;
  savings: SavingsProgress;
  surplusMode: SurplusMode;
  /** Plana göre birikmiş fark. */
  planDiff: PlanDiff;
  weeks: WeekSummary[];
  currentWeek: WeekSummary | null;
  isOverBudget: boolean;
  /** Gelir; sabit gider + borç + birikim hedefini karşılamıyor. */
  isPlanUnderfunded: boolean;
}

export interface BudgetInput {
  settings: Settings;
  fixed: readonly FixedExpense[];
  debts: readonly Debt[];
  expenses: readonly Expense[];
  planned: readonly PlannedExpense[];
}

/** Tüm gösterge paneli değerlerini kayıtlı veriden tek seferde hesaplar. */
export function summarizeBudget(data: BudgetInput, today: ISODate): BudgetSummary {
  const { settings } = data;
  const todayDay = parseISODate(today) ?? 0;
  const period = getTrackingPeriod(settings, todayDay);

  const income = getExpectedIncome(settings.income);
  const fixedItems = data.fixed.map((f) => getFixedExpenseInPeriod(f, period));
  const fixedTotal = calculateTotal(fixedItems.map((x) => ({ amount: x.total })));
  const debtItems = data.debts.map((d) => getDebtInPeriod(d, period));
  const debtTotal = calculateTotal(debtItems.map((x) => ({ amount: x.totalInPeriod })));

  const discretionaryTotal = round2(income.total + settings.startingBalance - fixedTotal - debtTotal);
  const variableBudget = round2(discretionaryTotal - settings.savingsTarget);

  const totalSpent = getSpentInPeriod(data.expenses, period);
  const spentOutsidePeriod = round2(calculateTotal(data.expenses) - totalSpent);
  const plannedTotal = calculateTotal(data.planned);
  const plannedInPeriod = calculateTotal(data.planned.map((p) => ({ amount: getPlannedImpact(p, period).inPeriod })));
  const remainingBudget = getRemainingBudget(variableBudget, totalSpent);
  const remainingDays = getRemainingDays(period, todayDay);
  const remainingWeeks = remainingDays / 7;
  const totalWeeksExact = period.totalDays / 7;
  const elapsedWeeks = totalWeeksExact - remainingWeeks;
  const phase: PeriodPhase = todayDay < period.startDay ? 'not-started' : todayDay > period.endDay ? 'ended' : 'active';
  const creditCards = data.debts.map((d, i) => ({ d, t: debtItems[i] })).filter((x) => x.d.kind === 'creditCard');

  const surplusMode = settings.surplusMode ?? 'distribute';
  const weeks = getWeeklyBreakdown(variableBudget, data.expenses, period, todayDay, surplusMode);
  const currentIdx = getCurrentWeekIndex(period, todayDay);
  const currentWeek = currentIdx === null ? null : (weeks[currentIdx] ?? null);

  // distribute: kalan bütçe ÷ kalan hafta (bu haftanın harcamaları dahil, anlık değişir).
  // carry: bu haftanın hafta başı hakkı (plandaki hak + aktarılan − aşım payı). Aktif hafta yoksa distribute gibi.
  const fullWeekAllowance = getWeeklyAllowance(remainingBudget, remainingWeeks);
  const projectedFullWeekAllowance = getWeeklyAllowance(round2(remainingBudget - plannedInPeriod), remainingWeeks);
  let weeklyAllowance = fullWeekAllowance;
  let projectedWeeklyAllowance = projectedFullWeekAllowance;
  if (surplusMode === 'carry' && currentWeek && remainingDays > 0) {
    weeklyAllowance = currentWeek.allowance;
    projectedWeeklyAllowance = currentWeek.allowance - (plannedInPeriod * currentWeek.days) / remainingDays;
  }

  return {
    period,
    phase,
    income,
    startingBalance: settings.startingBalance,
    fixedItems,
    fixedTotal,
    debtItems,
    debtTotal,
    obligationsTotal: round2(fixedTotal + debtTotal),
    creditCardOutstanding: calculateTotal(creditCards.map((x) => ({ amount: x.t?.remainingTotal ?? 0 }))),
    creditCardCount: creditCards.length,
    discretionaryTotal,
    savingsTarget: settings.savingsTarget,
    variableBudget,
    totalSpent,
    spentOutsidePeriod,
    remainingBudget,
    remainingDays,
    remainingWeeks,
    elapsedWeeks,
    totalWeeksExact,
    weeklyAllowance,
    leftThisWeek: currentWeek ? currentWeek.remaining : null,
    projectedWeeklyAllowance,
    fullWeekAllowance,
    projectedFullWeekAllowance,
    plannedTotal,
    plannedInPeriod,
    budgetUsagePercent: getBudgetUsagePercent(variableBudget, totalSpent),
    timeElapsedPercent: ((period.totalDays - remainingDays) / period.totalDays) * 100,
    savings: getSavingsProgress({ savingsTarget: settings.savingsTarget, elapsedWeeks, totalWeeks: totalWeeksExact, remainingBudget }),
    surplusMode,
    planDiff: getPlanDiff(weeks),
    weeks,
    currentWeek,
    isOverBudget: remainingBudget < -EPSILON,
    isPlanUnderfunded: variableBudget < -EPSILON,
  };
}

// ---------------------------------------------------------------- Planlanan harcama önizlemesi

export interface PlannedAllowancePreview {
  /** Bu plan olmadan (diğer planlar dahil) genel haftalık hak. */
  before: number;
  /** Bu plan eklendiğinde genel haftalık hak. */
  after: number;
  /** Haftalık haktan düşecek tutar (before − after). */
  reduction: number;
}

/**
 * Formdaki planın genel (tam hafta) haftalık hakka etkisi. Düzenlenen plan `excludeId` ile hesaptan çıkarılır,
 * böylece kendi eski tutarı iki kez sayılmaz. Hak hesaplanamıyorsa (dönem bitti vb.) null.
 */
export function previewPlannedAllowance(
  data: BudgetInput,
  today: ISODate,
  candidate: Pick<PlannedExpense, 'amount' | 'targetDate' | 'installments'>,
  excludeId?: string,
): PlannedAllowancePreview | null {
  const others = data.planned.filter((p) => p.id !== excludeId);
  const before = summarizeBudget({ ...data, planned: others }, today).projectedFullWeekAllowance;
  const draft: PlannedExpense = { id: '__preview__', name: '', category: 'other', createdAt: '', updatedAt: '', ...candidate };
  const after = summarizeBudget({ ...data, planned: [...others, draft] }, today).projectedFullWeekAllowance;
  if (before === null || after === null) return null;
  return { before: round2(before), after: round2(after), reduction: round2(before - after) };
}
