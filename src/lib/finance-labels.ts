import type { DebtKind, FixedKind, Frequency, PayFrequency } from '../types';

export const FREQUENCY_LABELS: Record<Frequency, string> = {
  once: 'Tek seferlik',
  weekly: 'Haftalık',
  monthly: 'Aylık',
  yearly: 'Yıllık',
};

export const PAY_FREQUENCY_LABELS: Record<PayFrequency, string> = {
  monthly: 'Ayda bir',
  biweekly: 'İki haftada bir',
  weekly: 'Haftada bir',
};

export const FIXED_KIND_LABELS: Record<FixedKind, string> = {
  rent: 'Kira',
  phone: 'Telefon faturası',
  internet: 'İnternet',
  subscription: 'Abonelik',
  utilities: 'Faturalar (elektrik, su, doğalgaz)',
  other: 'Diğer düzenli gider',
};

export const DEBT_KIND_LABELS: Record<DebtKind, string> = {
  creditCard: 'Kredi kartı taksiti',
  loan: 'İhtiyaç kredisi',
  personal: 'Kişisel borç',
  vehicle: 'Scooter / araç taksiti',
  other: 'Diğer ödeme',
};

export const isOneOf = <T extends string>(labels: Record<T, string>, v: unknown): v is T =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(labels, v);
