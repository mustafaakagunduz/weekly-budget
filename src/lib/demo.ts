import type { AppData, CategoryId, Debt, DebtKind, Expense, PlannedExpense, Settings } from '../types';
import { mondayOf, parseISODate, toISODate } from './dates';
import { createId } from './id';

/**
 * Testlerde kullanılan kurgusal örnek yapılandırma (gerçek kişiye ait değildir).
 *
 *   Gelir:         50.000 × 12                    = 600.000
 *   Kira:          15.000 × 12                    = 180.000
 *   Borçlar:       48.000 + 12.000 + 7.500         =  67.500
 *   Başl. bakiye:  (önceki harcamaların yapıldığı) =  12.803
 *   Kullanılabilir: 600.000 + 12.803 − 180.000 − 67.500 = 365.303
 *   Değişken bütçe: 365.303 − 100.000              = 265.303
 *   Kalan:          265.303 − 12.803               = 252.500
 */
export function createExampleData(today: string): AppData {
  const now = new Date().toISOString();
  const todayDay = parseISODate(today) ?? 0;
  const startDay = mondayOf(todayDay);
  const start = toISODate(startDay);
  // Önceki harcamalar dönem başı ile bugün arasına yayılır (dönem öncesine düşmez).
  const pastDay = (offset: number) => toISODate(startDay + Math.min(offset, todayDay - startDay));
  // Taksitler dönem içinde, bugünden sonraki ilk ödeme gününden başlar.
  const firstPayment = toISODate(todayDay + 1);

  const settings: Settings = {
    startDate: start,
    endDate: toISODate(startDay + 52 * 7 - 1),
    currency: 'TRY',
    income: { monthlySalary: 50_000, salaryMonths: 12, payFrequency: 'monthly', extraMonthlyIncome: 0, extraIncomeMonths: 12 },
    savingsTarget: 100_000,
    startingBalance: 12_803,
    surplusMode: 'distribute',
  };

  const debt = (name: string, kind: DebtKind, amount: number, total: number, remaining: number): Debt => ({
    id: createId(),
    name,
    kind,
    installmentAmount: amount,
    totalInstallments: total,
    remainingInstallments: remaining,
    nextPaymentDate: firstPayment,
    frequency: 'monthly',
    createdAt: now,
    updatedAt: now,
  });

  const expense = (name: string, amount: number, offset: number, category: CategoryId): Expense => ({
    id: createId(),
    name,
    amount,
    date: pastDay(offset),
    category,
    createdAt: now,
    updatedAt: now,
  });

  const planned = (name: string, amount: number, category: CategoryId): PlannedExpense => ({
    id: createId(),
    name,
    amount,
    category,
    createdAt: now,
    updatedAt: now,
  });

  return {
    setupCompleted: true,
    settings,
    fixed: [{ id: createId(), name: 'Rent', kind: 'rent', amount: 15_000, frequency: 'monthly', startDate: start, createdAt: now, updatedAt: now }],
    debts: [
      debt('Consumer loan', 'loan', 4_000, 24, 12),
      debt('Credit card instalments', 'creditCard', 2_000, 9, 6),
      debt('Vehicle instalment', 'vehicle', 1_500, 12, 5),
    ],
    expenses: [
      expense('Groceries', 2_450, 0, 'groceries'),
      expense('Restaurant', 1_280, 1, 'restaurants'),
      expense('Transport', 650, 1, 'transport'),
      expense('New Year gifts', 5_200, 2, 'shopping'),
      expense('Headphones', 3_223, 3, 'tech'),
    ],
    planned: [planned('Holiday', 25_000, 'travel'), planned('New phone', 40_000, 'tech'), planned('Electronics', 15_000, 'tech')],
  };
}
