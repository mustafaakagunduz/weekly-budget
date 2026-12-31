/**
 * Seçenek listeleri (sıralı). Görünen adlar çeviri dosyalarındadır:
 * frequency.*, payFrequency.*, surplusMode.*, fixedKind.*, debtKind.*
 */
import type { DebtKind, FixedKind, Frequency, PayFrequency, RecurringFrequency, SurplusMode } from '../types';

export const FREQUENCIES: readonly Frequency[] = ['once', 'weekly', 'monthly', 'yearly'];
/** Borç formunda gösterim sırası. */
export const RECURRING_FREQUENCIES: readonly RecurringFrequency[] = ['monthly', 'weekly', 'yearly'];
export const PAY_FREQUENCIES: readonly PayFrequency[] = ['monthly', 'biweekly', 'weekly'];
export const SURPLUS_MODES: readonly SurplusMode[] = ['distribute', 'carry'];
export const FIXED_KINDS: readonly FixedKind[] = ['rent', 'phone', 'internet', 'subscription', 'utilities', 'other'];
export const DEBT_KINDS: readonly DebtKind[] = ['creditCard', 'loan', 'personal', 'vehicle', 'other'];

export const isOneOf = <T extends string>(options: readonly T[], v: unknown): v is T =>
  typeof v === 'string' && (options as readonly string[]).includes(v);
