export type CategoryId =
  | 'daily'
  | 'groceries'
  | 'restaurants'
  | 'transport'
  | 'social'
  | 'shopping'
  | 'tech'
  | 'travel'
  | 'other';

export type CurrencyCode = 'TRY' | 'USD' | 'EUR';

/** ISO takvim tarihi: YYYY-MM-DD (yerel gün, saat dilimi içermez). */
export type ISODate = string;

/** Tekrar sıklığı. 'once' tek seferlik ödemedir. */
export type Frequency = 'once' | 'weekly' | 'monthly' | 'yearly';
export type RecurringFrequency = Exclude<Frequency, 'once'>;

export type PayFrequency = 'monthly' | 'biweekly' | 'weekly';

/**
 * Haftalık artan/aşım nasıl dağıtılır?
 *  - 'distribute': artan da aşım da kalan tüm haftalara gün oranında yayılır.
 *  - 'carry': biten haftanın artanı tamamen bir sonraki haftaya aktarılır; aşım ise kalan haftalara yayılır.
 */
export type SurplusMode = 'distribute' | 'carry';

export interface IncomeSettings {
  /** Net (ele geçen) aylık maaş. */
  monthlySalary: number;
  /** Dönem içinde beklenen maaş ayı sayısı. */
  salaryMonths: number;
  payFrequency: PayFrequency;
  /** Ek aylık gelir (opsiyonel, 0 olabilir). */
  extraMonthlyIncome: number;
  extraIncomeMonths: number;
}

export interface Settings {
  /** Bütçe dönemi başlangıcı (dahil). */
  startDate: ISODate;
  /** Bütçe dönemi bitişi (dahil). Haftalar Pazartesi–Pazar'dır; ilk ve son hafta kısmi olabilir. */
  endDate: ISODate;
  currency: CurrencyCode;
  income: IncomeSettings;
  /** Dönem içinde biriktirilecek tutar. */
  savingsTarget: number;
  /** Dönem başında gelir dışında elde bulunan para (ör. önceki harcamaların yapıldığı bakiye). */
  startingBalance: number;
  /** Haftalık artan/aşımın dağıtım biçimi. */
  surplusMode: SurplusMode;
}

export type FixedKind = 'rent' | 'phone' | 'internet' | 'subscription' | 'utilities' | 'other';

export interface FixedExpense {
  id: string;
  name: string;
  kind: FixedKind;
  amount: number;
  frequency: Frequency;
  startDate: ISODate;
  endDate?: ISODate;
  createdAt: string;
  updatedAt: string;
}

export type DebtKind = 'creditCard' | 'loan' | 'personal' | 'vehicle' | 'other';

export interface Debt {
  id: string;
  name: string;
  kind: DebtKind;
  /** Taksit başına tutar. */
  installmentAmount: number;
  /** Toplam taksit sayısı. */
  totalInstallments: number;
  /** Kalan taksit sayısı (sıradaki ödeme dahil). */
  remainingInstallments: number;
  /** Sıradaki taksit tarihi; sonraki ödemeler sıklığa göre bu tarihten türetilir. */
  nextPaymentDate: ISODate;
  frequency: RecurringFrequency;
  endDate?: ISODate;
  /** Taksitli alışverişin harcama kategorisi; dönem içinde ödenen taksitler bu kategoriye sayılır. */
  category?: CategoryId;
  /** Taksitli alışverişin yapıldığı gün (son harcamalar listesinde gösterilir). */
  purchaseDate?: ISODate;
  createdAt: string;
  updatedAt: string;
}

export interface Expense {
  id: string;
  name: string;
  amount: number;
  date: ISODate;
  category: CategoryId;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PlannedExpense {
  id: string;
  name: string;
  amount: number;
  category: CategoryId;
  /** Planlanan tarih (opsiyonel; taksitli planda alış tarihi olarak zorunlu). */
  targetDate?: ISODate;
  /**
   * Taksit sayısı (2+). Verilirse `amount` toplam tutardır; taksitler planlanan tarihten bir ay sonra başlar
   * ve aylık ödenir. Tahmini hesapta yalnızca dönem içine düşen taksitler sayılır.
   */
  installments?: number;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppData {
  /** Kurulum sihirbazı tamamlandı mı? */
  setupCompleted: boolean;
  settings: Settings;
  fixed: FixedExpense[];
  debts: Debt[];
  /** Gerçekleşen değişken harcamalar. */
  expenses: Expense[];
  planned: PlannedExpense[];
}

export type ExpenseInput = Pick<Expense, 'name' | 'amount' | 'date' | 'category' | 'note'>;
export type PlannedInput = Pick<PlannedExpense, 'name' | 'amount' | 'category' | 'targetDate' | 'installments' | 'note'>;
export type FixedInput = Pick<FixedExpense, 'name' | 'kind' | 'amount' | 'frequency' | 'startDate' | 'endDate'>;
export type DebtInput = Pick<
  Debt,
  'name' | 'kind' | 'installmentAmount' | 'totalInstallments' | 'remainingInstallments' | 'nextPaymentDate' | 'frequency' | 'endDate' | 'category' | 'purchaseDate'
>;
