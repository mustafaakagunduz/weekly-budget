import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AppData, Debt, Expense, FixedExpense, PlannedExpense } from '../types';
import {
  defaultFirstInstallment,
  findDuplicateDebts,
  getInstallmentSpending,
  findPossibleDuplicate,
  getDebtInPeriod,
  getExpectedIncome,
  getFixedExpenseInPeriod,
  getPlannedImpact,
  getRemainingWeeks,
  getTrackingPeriod,
  getWeeklyAllowance,
  getWeeklyBreakdown,
  planForWeeklyTarget,
  previewPlannedAllowance,
  summarizeBudget,
} from './budget';
import { dayOfWeek, parseISODate, toISODate } from './dates';
import { createExampleData } from './demo';
import { formatMoney, formatPercent, parseAmount } from './format';
import { FALLBACK_LANGUAGE, setActiveLanguage } from './locale';
import { occurrencesInWindow } from './recurrence';
import { createInitialData } from './defaults';
import { sanitizePlanned } from './storage';

const day = (iso: string) => parseISODate(iso) as number;
const NOW = '2026-01-01T00:00:00.000Z';

function exp(amount: number, date: string, id = `${amount}-${date}`): Expense {
  return { id, name: 'x', amount, date, category: 'other', createdAt: NOW, updatedAt: NOW };
}

function fixed(p: Partial<FixedExpense>): FixedExpense {
  return { id: 'f', name: 'Kira', kind: 'rent', amount: 15_000, frequency: 'monthly', startDate: '2026-12-28', createdAt: NOW, updatedAt: NOW, ...p };
}

function debt(p: Partial<Debt>): Debt {
  return {
    id: 'd',
    name: 'Kredi',
    kind: 'loan',
    installmentAmount: 1000,
    totalInstallments: 12,
    remainingInstallments: 12,
    nextPaymentDate: '2027-01-05',
    frequency: 'monthly',
    createdAt: NOW,
    updatedAt: NOW,
    ...p,
  };
}

/** Basit bir plan: 50.000 × 12 gelir, 100.000 birikim, başka gider yok. */
function plan(overrides: Partial<AppData> = {}, settings: Partial<AppData['settings']> = {}): AppData {
  return {
    setupCompleted: true,
    fixed: [],
    debts: [],
    expenses: [],
    planned: [],
    ...overrides,
    settings: {
      startDate: '2026-12-28',
      endDate: '2027-12-26', // tam 52 hafta
      currency: 'TRY',
      income: { monthlySalary: 50_000, salaryMonths: 12, payFrequency: 'monthly', extraMonthlyIncome: 0, extraIncomeMonths: 12 },
      savingsTarget: 100_000,
      startingBalance: 0,
      surplusMode: 'distribute',
      ...settings,
    },
  };
}

describe('tarihler', () => {
  it('Pazartesi = 0, Pazar = 6', () => {
    expect(dayOfWeek(day('2026-12-28'))).toBe(0);
    expect(dayOfWeek(day('2027-01-03'))).toBe(6);
  });
  it('geçersiz tarihleri reddeder', () => {
    expect(parseISODate('2026-02-30')).toBeNull();
    expect(parseISODate('abc')).toBeNull();
    expect(toISODate(day('2028-02-29'))).toBe('2028-02-29');
  });
});

describe('biçimlendirme (tr)', () => {
  beforeEach(() => setActiveLanguage('tr'));
  afterEach(() => setActiveLanguage(FALLBACK_LANGUAGE));
  it('tr-TR para biçimi', () => {
    expect(formatMoney(5791.15)).toBe('5.791 ₺');
    expect(formatMoney(5791.5, 'TRY', { precision: 'auto' })).toBe('5.791,50 ₺');
    expect(formatMoney(-0.2)).toBe('0 ₺');
  });
  it('Türkçe tutar girişi', () => {
    expect(parseAmount('5.791')).toBe(5791);
    expect(parseAmount('5.791,50')).toBe(5791.5);
    expect(parseAmount('25 000 ₺')).toBe(25000);
    expect(parseAmount('12.5')).toBe(12.5);
    expect(parseAmount('1,2,3')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
  });
  it('yüzde', () => {
    expect(formatPercent(12.5, 1)).toBe('%12,5');
  });
});

describe('biçimlendirme (en)', () => {
  beforeEach(() => setActiveLanguage('en'));
  afterEach(() => setActiveLanguage(FALLBACK_LANGUAGE));
  it('en-US para biçimi', () => {
    expect(formatMoney(5791.15)).toBe('₺5,791');
    expect(formatMoney(5791.5, 'TRY', { precision: 'auto' })).toBe('₺5,791.50');
    expect(formatMoney(-1250, 'USD')).toBe('-$1,250');
    expect(formatMoney(300, 'EUR', { signed: true })).toBe('+€300');
    expect(formatMoney(-0.2)).toBe('₺0');
  });
  it('İngilizce tutar girişi', () => {
    expect(parseAmount('5,791')).toBe(5791);
    expect(parseAmount('5,791.50')).toBe(5791.5);
    expect(parseAmount('1,250,000')).toBe(1_250_000);
    expect(parseAmount('25 000 $')).toBe(25000);
    expect(parseAmount('12.5')).toBe(12.5);
    expect(parseAmount('12,5')).toBe(12.5);
    expect(parseAmount('5.791')).toBe(5.79);
    expect(parseAmount('1.2.3')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
  });
  it('yüzde', () => {
    expect(formatPercent(12.5, 1)).toBe('12.5%');
  });
});

describe('tekrarlama', () => {
  it('aylık ödemede ay sonuna kaydırır', () => {
    const days = occurrencesInWindow({ start: day('2027-01-31'), frequency: 'monthly', windowStart: day('2027-01-01'), windowEnd: day('2027-04-30') });
    expect(days.map(toISODate)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  });
  it('taksit sayısı pencere dışında da tüketilir', () => {
    const days = occurrencesInWindow({ start: day('2026-10-01'), frequency: 'monthly', maxCount: 5, windowStart: day('2026-12-28'), windowEnd: day('2027-12-26') });
    // Eki, Kas, Ara(1 Ara < 28 Ara), Oca, Şub → dönem içinde yalnızca Oca + Şub
    expect(days.map(toISODate)).toEqual(['2027-01-01', '2027-02-01']);
  });
  it('haftalık ve tek seferlik', () => {
    expect(occurrencesInWindow({ start: day('2026-12-01'), frequency: 'weekly', windowStart: day('2026-12-28'), windowEnd: day('2027-01-10') }).length).toBe(2);
    expect(occurrencesInWindow({ start: day('2027-03-03'), frequency: 'once', windowStart: day('2026-12-28'), windowEnd: day('2027-12-26') }).length).toBe(1);
  });
});

describe('gelir ve gider kalemleri', () => {
  const period = getTrackingPeriod({ startDate: '2026-12-28', endDate: '2027-12-26' });

  it('Pazartesi başlayan 364 günlük dönem tam 52 haftadır', () => {
    expect(period.totalDays).toBe(364);
    expect(period.totalWeeks).toBe(52);
  });

  it('yıllık gelir = 50.000 × 12', () => {
    const inc = getExpectedIncome({ monthlySalary: 50_000, salaryMonths: 12, payFrequency: 'monthly', extraMonthlyIncome: 5_000, extraIncomeMonths: 6 });
    expect(inc.salaryTotal).toBe(600_000);
    expect(inc.extraTotal).toBe(30_000);
    expect(inc.total).toBe(630_000);
  });

  it('aylık kira 52 haftada 12 kez → 180.000', () => {
    expect(getFixedExpenseInPeriod(fixed({}), period).total).toBe(180_000);
  });

  it('bitiş tarihli ve yıllık sabit giderler', () => {
    expect(getFixedExpenseInPeriod(fixed({ amount: 500, endDate: '2027-03-31' }), period).occurrences).toBe(4); // 28 Ara, 28 Oca, 28 Şub, 28 Mar
    expect(getFixedExpenseInPeriod(fixed({ amount: 1200, frequency: 'yearly', startDate: '2026-06-01' }), period).occurrences).toBe(1);
    expect(getFixedExpenseInPeriod(fixed({ startDate: '2028-01-01' }), period).total).toBe(0);
  });

  it('borç: yalnızca dönem içindeki taksitler sayılır', () => {
    const r = getDebtInPeriod(debt({ remainingInstallments: 18 }), period);
    expect(r.installmentsInPeriod).toBe(12); // 5 Oca … 5 Ara
    expect(r.totalInPeriod).toBe(12_000);
    expect(r.remainingTotal).toBe(18_000);
    expect(r.installmentsAfterPeriod).toBe(6);
  });

  it('borç: kalan taksit ve bitiş tarihi sınırlar', () => {
    expect(getDebtInPeriod(debt({ remainingInstallments: 3 }), period).totalInPeriod).toBe(3_000);
    expect(getDebtInPeriod(debt({ endDate: '2027-02-28' }), period).installmentsInPeriod).toBe(2);
    expect(getDebtInPeriod(debt({ remainingInstallments: 0 }), period).totalInPeriod).toBe(0);
  });
});

describe('örnek yapılandırma (spesifikasyondaki hesap)', () => {
  const data = createExampleData('2026-12-31');
  const s = summarizeBudget(data, '2026-12-31');

  it('her adım spesifikasyonla birebir tutar', () => {
    expect(s.income.total).toBe(600_000);
    expect(s.fixedTotal).toBe(180_000);
    expect(s.debtTotal).toBe(67_500);
    expect(s.income.total - s.fixedTotal - s.debtTotal).toBe(352_500);
    expect(s.discretionaryTotal).toBe(365_303);
    expect(s.variableBudget).toBe(265_303);
    expect(s.totalSpent).toBe(12_803);
    expect(s.remainingBudget).toBe(252_500);
  });

  it('haftalık hak = kalan / kalan hafta', () => {
    expect(s.remainingWeeks).toBe(52);
    expect(s.weeklyAllowance).toBeCloseTo(252_500 / 52, 6);
    expect(s.projectedWeeklyAllowance).toBeCloseTo((252_500 - 80_000) / 52, 6);
  });
});

describe('dinamik haftalık hak', () => {
  it('başlangıç: haftalık hak = kalan / 52', () => {
    const s = summarizeBudget(plan({}, { startingBalance: 12_803, income: { ...plan().settings.income, monthlySalary: 50_000 } }), '2026-12-31');
    // 600.000 + 12.803 − 100.000 = 512.803 (gider yok); burada sadece formülü doğrula
    expect(s.weeklyAllowance).toBeCloseTo(s.remainingBudget / 52, 6);
  });

  it('25.000 tatil → (bütçe − 25.000) / 52', () => {
    const base = plan({ fixed: [fixed({})] }); // 600.000 − 180.000 − 100.000 = 320.000
    const before = summarizeBudget(base, '2026-12-31');
    const after = summarizeBudget({ ...base, expenses: [exp(25_000, '2026-12-30')] }, '2026-12-31');
    expect(before.variableBudget).toBe(320_000);
    expect(after.remainingBudget).toBe(295_000);
    expect(after.weeklyAllowance).toBeCloseTo(295_000 / 52, 6);
  });

  it('düzenleme ve silme anında yansır', () => {
    const base = plan();
    const a = summarizeBudget({ ...base, expenses: [exp(1000, '2026-12-29', 'a')] }, '2026-12-31');
    const b = summarizeBudget({ ...base, expenses: [exp(3000, '2026-12-29', 'a')] }, '2026-12-31');
    const c = summarizeBudget({ ...base, expenses: [] }, '2026-12-31');
    expect(a.remainingBudget - b.remainingBudget).toBe(2000);
    expect(c.remainingBudget).toBe(c.variableBudget);
  });

  it('dönem öncesi ve sonrası harcamalar sayılmaz', () => {
    const s = summarizeBudget({ ...plan(), expenses: [exp(5000, '2026-12-27'), exp(7000, '2027-12-27'), exp(100, '2027-06-01')] }, '2026-12-31');
    expect(s.totalSpent).toBe(100);
    expect(s.spentOutsidePeriod).toBe(12_000);
  });

  it('gerçek kalan hafta sayısını kullanır', () => {
    const p = getTrackingPeriod({ startDate: '2026-12-28', endDate: '2027-12-26' });
    expect(getRemainingWeeks(p, day('2026-12-27'))).toBe(52); // başlamadı
    expect(getRemainingWeeks(p, day('2027-01-03'))).toBe(52); // ilk haftanın Pazar'ı
    expect(getRemainingWeeks(p, day('2027-01-04'))).toBe(51); // ikinci haftanın Pazartesi'si
    expect(getRemainingWeeks(p, day('2027-12-26'))).toBe(1);
    expect(getRemainingWeeks(p, day('2027-12-27'))).toBe(0);
  });

  it('kalan hafta 0 → sıfıra bölme yok', () => {
    expect(getWeeklyAllowance(1000, 0)).toBeNull();
    const s = summarizeBudget(plan(), '2028-01-10');
    expect(s.phase).toBe('ended');
    expect(s.weeklyAllowance).toBeNull();
  });

  it('negatif kalan bütçe ve yetersiz plan', () => {
    const s = summarizeBudget(plan({}, { savingsTarget: 2_000_000 }), '2026-12-31');
    expect(s.isPlanUnderfunded).toBe(true);
    expect(s.isOverBudget).toBe(true);
    expect(s.weeklyAllowance).toBeLessThan(0);
    expect(s.savings.projected).toBeLessThan(2_000_000);
  });
});

describe('haftalık analiz ve devretme', () => {
  const p = getTrackingPeriod({ startDate: '2026-12-28', endDate: '2027-01-24' });
  it('kullanılmayan tutar devreder, aşım sonraki haftaları azaltır', () => {
    const weeks = getWeeklyBreakdown(4000, [exp(500, '2026-12-29'), exp(2000, '2027-01-05')], p, day('2027-01-12'));
    expect(weeks[0]?.allowance).toBe(1000);
    expect(weeks[0]?.status).toBe('within');
    expect(weeks[1]?.allowance).toBeCloseTo(3500 / 3, 6); // 500 devretti
    expect(weeks[1]?.status).toBe('over');
    expect(weeks[2]?.allowance).toBe(750); // (4000 − 2500) / 2
    expect(weeks[2]?.isCurrent).toBe(true);
    expect(weeks[3]?.status).toBe('upcoming');
  });
  it('gelecek tarihli harcama kendi haftasına düşer', () => {
    const weeks = getWeeklyBreakdown(4000, [exp(300, '2027-01-20')], p, day('2026-12-30'));
    expect(weeks[3]?.spent).toBe(300);
    expect(weeks[0]?.spent).toBe(0);
  });
});

describe('karma mod: artan sonraki haftaya, aşım kalan haftalara', () => {
  const p = getTrackingPeriod({ startDate: '2026-12-28', endDate: '2027-01-24' }); // 4 tam hafta, plan 1.000/hafta

  it('artan tamamen sonraki haftaya geçer, aşım kalan haftalara yayılır', () => {
    const weeks = getWeeklyBreakdown(4000, [exp(500, '2026-12-29'), exp(2000, '2027-01-05')], p, day('2027-01-12'), 'carry');
    expect(weeks.map((w) => w.base)).toEqual([1000, 1000, 1000, 1000]);
    expect(weeks[0]?.allowance).toBe(1000);
    expect(weeks[1]?.carriedIn).toBe(500);
    expect(weeks[1]?.allowance).toBe(1500);
    expect(weeks[1]?.status).toBe('over'); // 2.000 harcandı → 500 aşım
    expect(weeks[2]?.overrunShare).toBe(250);
    expect(weeks[2]?.allowance).toBe(750);
    expect(weeks[3]?.allowance).toBe(750);
    // Haklar toplamı bütçeye eşittir
    expect(weeks.reduce((a, w) => a + w.allowance, 0)).toBeCloseTo(4000, 6);
  });

  it('bitmemiş haftanın artanı aktarılmaz', () => {
    const weeks = getWeeklyBreakdown(4000, [exp(200, '2026-12-29')], p, day('2026-12-30'), 'carry');
    expect(weeks[0]?.isCurrent).toBe(true);
    expect(weeks[1]?.carriedIn).toBe(0);
    expect(weeks[1]?.allowance).toBe(1000);
  });

  it('kullanıcı örneği: 6.000 hak, 3.000 harcanınca sonraki hafta 9.000; 12.000 harcanınca aşım 50 haftaya yayılır', () => {
    const year = getTrackingPeriod({ startDate: '2026-12-28', endDate: '2027-12-26' }); // 52 hafta
    const budget = 6000 * 52;
    const weekOne = [exp(3000, '2026-12-30')];
    const dist = getWeeklyBreakdown(budget, weekOne, year, day('2027-01-05'), 'distribute');
    expect(dist[1]?.allowance).toBeCloseTo((budget - 3000) / 51, 6); // ≈ 6.058,82
    const carry = getWeeklyBreakdown(budget, weekOne, year, day('2027-01-05'), 'carry');
    expect(carry[1]?.allowance).toBeCloseTo(9000, 6);
    const over = getWeeklyBreakdown(budget, [...weekOne, exp(12_000, '2027-01-06')], year, day('2027-01-12'), 'carry');
    expect(over[1]?.status).toBe('over');
    expect(over[2]?.allowance).toBeCloseTo(6000 - 3000 / 50, 6); // 5.940 — sıfıra düşmez
    expect(over[51]?.allowance).toBeCloseTo(5940, 6);
  });

  it('özet: güncel hak bu haftanın hafta başı hakkıdır', () => {
    const data = plan({ expenses: [exp(1000, '2026-12-29')] }, { savingsTarget: 600_000 - 6000 * 52, surplusMode: 'carry' });
    const s = summarizeBudget(data, '2027-01-05');
    expect(s.surplusMode).toBe('carry');
    expect(s.currentWeek?.carriedIn).toBeCloseTo(5000, 6);
    expect(s.weeklyAllowance).toBeCloseTo(11_000, 6);
  });
});

describe('bu hafta kalan hak', () => {
  // 52 haftalık dönem, haftalık plan 6.500; bu hafta 1.000 harcanıyor.
  const settings = { startDate: '2026-12-28', endDate: '2027-12-26', savingsTarget: 600_000 - 6500 * 52 } as const;

  it('distribute: harcama bu haftanın hakkından birebir düşer, genel ortalama ayrıca yayılır', () => {
    const s = summarizeBudget(plan({ expenses: [exp(1000, '2026-12-29')] }, { ...settings, surplusMode: 'distribute' }), '2026-12-30');
    expect(s.currentWeek?.allowance).toBeCloseTo(6500, 6);
    expect(s.leftThisWeek).toBeCloseTo(5500, 6);
    expect(s.weeklyAllowance).toBeCloseTo((6500 * 52 - 1000) / 52, 6); // genel hesap değişmedi
  });

  it('carry: hafta başı hakkı sabit kalır, kalan hak harcamayla düşer', () => {
    const s = summarizeBudget(plan({ expenses: [exp(1000, '2026-12-29')] }, { ...settings, surplusMode: 'carry' }), '2026-12-30');
    expect(s.weeklyAllowance).toBeCloseTo(6500, 6);
    expect(s.leftThisWeek).toBeCloseTo(5500, 6);
  });

  it('aşımda eksiye düşer; aktif hafta yoksa null', () => {
    const over = summarizeBudget(plan({ expenses: [exp(7000, '2026-12-29')] }, settings), '2026-12-30');
    expect(over.leftThisWeek).toBeCloseTo(-500, 6);
    expect(summarizeBudget(plan({}, settings), '2026-12-01').leftThisWeek).toBeNull();
    expect(summarizeBudget(plan({}, settings), '2028-01-10').leftThisWeek).toBeNull();
  });
});

describe('plana göre fark', () => {
  const p = getTrackingPeriod({ startDate: '2026-12-28', endDate: '2027-01-24' });
  it('biten haftalarda plandaki hak − harcanan birikir; mod fark etmez', () => {
    for (const mode of ['distribute', 'carry'] as const) {
      const weeks = getWeeklyBreakdown(4000, [exp(500, '2026-12-29'), exp(2000, '2027-01-05')], p, day('2027-01-12'), mode);
      expect(weeks[0]?.cumulativeDiff).toBe(500);
      expect(weeks[1]?.cumulativeDiff).toBe(-500);
    }
  });
  it('özet yalnızca biten haftaları sayar', () => {
    const data = plan({ expenses: [exp(3000, '2026-12-30'), exp(500, '2027-01-05')] }, { savingsTarget: 600_000 - 6000 * 52 });
    const s = summarizeBudget(data, '2027-01-06');
    expect(s.planDiff.completedWeeks).toBe(1);
    expect(s.planDiff.completed).toBeCloseTo(3000, 6);
  });
});

describe('hedef haftalık hak hesabı', () => {
  const current = { days: 7 };
  it('bu hafta ne kadar harcanabileceğini bulur', () => {
    const r = planForWeeklyTarget({ remainingBudget: 1500, remainingDays: 14, currentWeek: current }, 700);
    expect(r?.neededAfter).toBe(700);
    expect(r?.canSpendThisWeek).toBe(800);
    expect(r?.feasible).toBe(true);
    expect(r?.maxWeeklyTarget).toBe(1500);
  });
  it('tutmayan hedefi işaretler', () => {
    const r = planForWeeklyTarget({ remainingBudget: 1500, remainingDays: 14, currentWeek: current }, 2000);
    expect(r?.feasible).toBe(false);
    expect(r?.canSpendThisWeek).toBe(-500);
  });
  it('son hafta ya da aktif hafta yoksa hesap yok', () => {
    expect(planForWeeklyTarget({ remainingBudget: 1500, remainingDays: 7, currentWeek: current }, 700)).toBeNull();
    expect(planForWeeklyTarget({ remainingBudget: 1500, remainingDays: 14, currentWeek: null }, 700)).toBeNull();
  });
});

describe('mükerrer kayıt kontrolü', () => {
  it('sabit gider / taksit tutarıyla aynı harcamayı yakalar', () => {
    expect(findPossibleDuplicate(15_000, [fixed({})], [])?.kind).toBe('fixed');
    expect(findPossibleDuplicate(1000, [], [debt({})])?.kind).toBe('debt');
    expect(findPossibleDuplicate(999, [fixed({})], [debt({})])).toBeNull();
  });
  it('aynı taksit planı iki kez girilirse işaretler', () => {
    const dups = findDuplicateDebts([debt({ id: 'a' }), debt({ id: 'b' }), debt({ id: 'c', installmentAmount: 50 })]);
    expect([...dups].sort()).toEqual(['a', 'b']);
  });
});

describe('takvim yılı dönemi (kısmi haftalar)', () => {
  const p = getTrackingPeriod({ startDate: '2027-01-01', endDate: '2027-12-31' });

  it('2027: 365 gün, 53 takvim haftası, ilk hafta 3 gün, son hafta 5 gün', () => {
    expect(p.totalDays).toBe(365);
    expect(p.totalWeeks).toBe(53);
    const weeks = getWeeklyBreakdown(365_000, [], p, day('2026-12-31'));
    expect(weeks[0]?.days).toBe(3);
    expect(toISODate(weeks[0]?.startDay ?? 0)).toBe('2027-01-01');
    expect(weeks[52]?.days).toBe(5);
    expect(toISODate(weeks[52]?.endDay ?? 0)).toBe('2027-12-31');
    // Kısmi ilk hafta gün sayısı kadar pay alır (günde 1.000 ₺ → 3 gün = 3.000 ₺)
    expect(weeks[0]?.allowance).toBeCloseTo(3_000, 6);
    // Hiç harcanmadığı için ilk haftanın 3.000 ₺'si kalan 362 güne yayılır
    expect(weeks[1]?.allowance).toBeCloseTo((365_000 * 7) / 362, 6);
    // Bütçe tam harcanırsa her tam hafta 7.000 ₺, son 5 günlük hafta 5.000 ₺ alır
    const exact = getWeeklyBreakdown(
      365_000,
      Array.from({ length: 365 }, (_, i) => exp(1_000, toISODate(day('2027-01-01') + i), `d${i}`)),
      p,
      day('2028-01-05'),
    );
    expect(exact[1]?.allowance).toBeCloseTo(7_000, 6);
    expect(exact[52]?.allowance).toBeCloseTo(5_000, 6);
    expect(exact.every((w) => w.status === 'within')).toBe(true);
  });

  it('kalan hafta gerçek gün sayısından hesaplanır', () => {
    expect(getRemainingWeeks(p, day('2026-12-31'))).toBeCloseTo(365 / 7, 9); // başlamadı → 52,14
    expect(getRemainingWeeks(p, day('2027-01-02'))).toBeCloseTo(365 / 7, 9); // ilk (kısmi) hafta
    expect(getRemainingWeeks(p, day('2027-01-04'))).toBeCloseTo(362 / 7, 9); // ikinci haftanın Pazartesi'si
    expect(getRemainingWeeks(p, day('2027-12-31'))).toBeCloseTo(5 / 7, 9);
    expect(getRemainingWeeks(p, day('2028-01-01'))).toBe(0);
  });

  it('dönem öncesi (31 Aralık 2026) harcama sayılmaz', () => {
    const data = { ...createInitialData(), expenses: [exp(1_000, '2026-12-31'), exp(500, '2027-01-02')] };
    const s = summarizeBudget(data, '2027-01-02');
    expect(s.totalSpent).toBe(500);
    expect(s.spentOutsidePeriod).toBe(1_000);
  });
});

describe('boş başlangıç yapılandırması', () => {
  it('hiçbir parasal değer önceden doldurulmaz', () => {
    const data = createInitialData();
    expect(data.setupCompleted).toBe(false);
    expect(data.fixed).toEqual([]);
    expect(data.debts).toEqual([]);
    expect(data.expenses).toEqual([]);
    expect(data.planned).toEqual([]);
    const s = summarizeBudget(data, '2026-12-31');
    expect(s.income.total).toBe(0);
    expect(s.savingsTarget).toBe(0);
    expect(s.obligationsTotal).toBe(0);
    expect(createInitialData()).toEqual(data);
  });
});

describe('taksitli alışveriş', () => {
  const period = getTrackingPeriod({ startDate: '2026-01-01', endDate: '2026-12-31' });

  it('ilk taksit varsayılanı bir ay sonrası, ay sonu kırpılır', () => {
    expect(defaultFirstInstallment('2026-03-15')).toBe('2026-04-15');
    expect(defaultFirstInstallment('2026-01-31')).toBe('2026-02-28');
    expect(defaultFirstInstallment('bozuk')).toBeNull();
  });

  it('yalnızca kategorili borçların bugüne kadar ödenen taksitlerini sayar', () => {
    const phone = debt({ id: 'p', category: 'tech', installmentAmount: 2000, totalInstallments: 6, remainingInstallments: 6, nextPaymentDate: '2026-02-10', frequency: 'monthly' });
    const loan = debt({ id: 'l', nextPaymentDate: '2026-01-05' });
    // 10 Şubat, 10 Mart, 10 Nisan ödendi; 10 Mayıs henüz gelmedi.
    expect(getInstallmentSpending([phone, loan], period, day('2026-05-01'))).toEqual([{ category: 'tech', amount: 6000 }]);
    expect(getInstallmentSpending([phone], period, day('2026-01-20'))).toEqual([]);
  });
});

describe('taksitli planlanan harcama', () => {
  const planned = (p: Partial<PlannedExpense>): PlannedExpense => ({ id: 'p', name: 'Tatil', amount: 12_000, category: 'travel', createdAt: NOW, updatedAt: NOW, ...p });
  const period = getTrackingPeriod({ startDate: '2026-12-28', endDate: '2027-12-26' });

  it('dönem içindeki taksitlerin tamamı sayılır', () => {
    const i = getPlannedImpact(planned({ targetDate: '2027-02-10', installments: 3 }), period);
    expect(i).toEqual({ perInstallment: 4000, installmentsInPeriod: 3, inPeriod: 12_000 });
  });

  it('dönem sonrasına taşan taksitler sayılmaz', () => {
    // İlk taksit 2027-11-20, ikincisi 2027-12-20, üçüncüsü dönem sonrası (2028-01-20).
    const i = getPlannedImpact(planned({ targetDate: '2027-10-20', installments: 3 }), period);
    expect(i.installmentsInPeriod).toBe(2);
    expect(i.inPeriod).toBe(8000);
  });

  it('taksitsiz plan ve tarihsiz taksitli plan tamamen sayılır', () => {
    expect(getPlannedImpact(planned({}), period).inPeriod).toBe(12_000);
    expect(getPlannedImpact(planned({ installments: 3 }), period).inPeriod).toBe(12_000);
  });

  it('tahmini haftalık hak yalnızca döneme düşen kısmı düşer; güncel hak değişmez', () => {
    const base = summarizeBudget(plan(), '2026-12-28');
    const s = summarizeBudget(plan({ planned: [planned({ targetDate: '2027-10-20', installments: 3 })] }), '2026-12-28');
    expect(s.weeklyAllowance).toBeCloseTo(base.weeklyAllowance as number, 6);
    expect(s.plannedTotal).toBe(12_000);
    expect(s.plannedInPeriod).toBe(8000);
    expect(s.projectedWeeklyAllowance).toBeCloseTo((base.remainingBudget - 8000) / 52, 6);
  });

  it('form önizlemesi: yeni plan diğer planların üstüne düşülür, düzenlenen plan iki kez sayılmaz', () => {
    const other = planned({ id: 'o', amount: 5200 });
    const data = plan({ planned: [other] });
    const base = summarizeBudget(data, '2026-12-28');
    const add = previewPlannedAllowance(data, '2026-12-28', { amount: 10_400 });
    expect(add?.before).toBeCloseTo(base.projectedWeeklyAllowance as number, 2);
    expect(add?.reduction).toBeCloseTo(200, 2);
    expect(add?.after).toBeCloseTo((base.projectedWeeklyAllowance as number) - 200, 2);
    const edit = previewPlannedAllowance(data, '2026-12-28', { amount: 10_400 }, 'o');
    expect(edit?.reduction).toBeCloseTo(200, 2);
    expect(edit?.before).toBeCloseTo(base.weeklyAllowance as number, 2);
  });

  it('genel haftalık hak kısa ilk haftadan ve dağıtım biçiminden etkilenmez', () => {
    // Dönem Cuma başlıyor: ilk hafta 3 gün.
    for (const surplusMode of ['distribute', 'carry'] as const) {
      const s = summarizeBudget(plan({}, { startDate: '2027-01-01', endDate: '2027-12-31', surplusMode }), '2027-01-02');
      expect(s.currentWeek?.days).toBe(3);
      expect(s.fullWeekAllowance).toBeCloseTo((s.remainingBudget * 7) / s.remainingDays, 6);
      expect(s.currentWeek?.allowance).toBeCloseTo(((s.fullWeekAllowance as number) * 3) / 7, 2);
    }
  });

  it('taksit sayısı doğrulanır', () => {
    expect(sanitizePlanned(planned({ installments: 3 }))?.installments).toBe(3);
    expect(sanitizePlanned(planned({ installments: 1 }))).not.toHaveProperty('installments');
    expect(sanitizePlanned({ ...planned({}), installments: 2.5 })).not.toHaveProperty('installments');
  });
});
