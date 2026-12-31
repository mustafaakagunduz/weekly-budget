/**
 * İlk açılış yapılandırması — boş başlangıç.
 *
 * Hiçbir parasal değer önceden doldurulmaz: gelir, birikim hedefi, başlangıç bakiyesi sıfırdır;
 * sabit gider, borç, harcama ve plan listeleri boştur. `setupCompleted: false` olduğu için uygulama
 * ilk açılışta kurulum sihirbazını gösterir ve kullanıcı tüm değerleri kendisi girer.
 *
 * Yalnızca depoda hiç yapılandırma yokken uygulanır (bkz. storage.loadData). Mevcut veriyi asla ezmez.
 */
import type { AppData, Settings } from '../types';

export const DEFAULT_BUDGET_YEAR = 2027;
const YEAR_START = `${DEFAULT_BUDGET_YEAR}-01-01`;
const YEAR_END = `${DEFAULT_BUDGET_YEAR}-12-31`;

export function createInitialSettings(): Settings {
  return {
    startDate: YEAR_START,
    endDate: YEAR_END,
    currency: 'TRY',
    income: { monthlySalary: 0, salaryMonths: 12, payFrequency: 'monthly', extraMonthlyIncome: 0, extraIncomeMonths: 12 },
    savingsTarget: 0,
    startingBalance: 0,
    surplusMode: 'distribute',
  };
}

export function createInitialData(): AppData {
  return {
    setupCompleted: false,
    settings: createInitialSettings(),
    fixed: [],
    debts: [],
    expenses: [],
    planned: [],
  };
}
