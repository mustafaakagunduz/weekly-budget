/**
 * Panel kartlarındaki değerlerin nasıl hesaplandığını satır satır gösteren modal içeriği.
 * Tüm rakamlar BudgetSummary ve kayıtlı veriden gelir; burada yeni bir hesap yapılmaz, yalnızca ayrıştırılır.
 */
import type { AppData } from '../types';
import type { BudgetSummary } from '../lib/budget';
import { getCategoryTotals, isDateInPeriod } from '../lib/budget';
import { CATEGORIES } from '../lib/categories';
import { formatMoney, formatPercent, formatWeeks } from '../lib/format';
import { useI18n } from '../i18n/react';
import type { TFn } from '../i18n/react';
import { cx } from './ui';

export type StatId = 'income' | 'obligations' | 'afterObligations' | 'savings' | 'variableBudget' | 'totalSpent' | 'remainingBudget' | 'creditCard';

type Line =
  | { type: 'row'; label: string; detail?: string; value: number; sign?: '+' | '−' }
  | { type: 'group'; label: string }
  | { type: 'subtotal'; label: string; value: number }
  | { type: 'total'; label: string; value: number }
  | { type: 'empty'; text: string };

interface Breakdown {
  lines: Line[];
  notes: string[];
}

function build(id: StatId, s: BudgetSummary, data: AppData, t: TFn, money: (v: number) => string): Breakdown {
  const lines: Line[] = [];
  const notes: string[] = [];
  const inc = data.settings.income;

  switch (id) {
    case 'income':
      lines.push({ type: 'row', label: t('dashboard.breakdown.salary'), detail: t('dashboard.breakdown.monthsDetail', { amount: money(inc.monthlySalary), count: inc.salaryMonths }), value: s.income.salaryTotal });
      if (s.income.extraTotal > 0)
        lines.push({
          type: 'row',
          label: t('dashboard.breakdown.extraIncome'),
          detail: t('dashboard.breakdown.monthsDetail', { amount: money(inc.extraMonthlyIncome), count: inc.extraIncomeMonths }),
          value: s.income.extraTotal,
          sign: '+',
        });
      lines.push({ type: 'total', label: t('dashboard.stats.expectedIncome'), value: s.income.total });
      if (s.startingBalance > 0) notes.push(t('dashboard.breakdown.startingBalanceNote', { amount: money(s.startingBalance) }));
      break;

    case 'obligations': {
      const fixed = data.fixed.map((f, i) => ({ f, x: s.fixedItems[i] })).filter((r) => (r.x?.total ?? 0) > 0);
      const debts = data.debts.map((d, i) => ({ d, x: s.debtItems[i] })).filter((r) => (r.x?.totalInPeriod ?? 0) > 0);
      if (!fixed.length && !debts.length) lines.push({ type: 'empty', text: t('dashboard.breakdown.noObligations') });
      if (fixed.length) {
        lines.push({ type: 'group', label: t('dashboard.breakdown.fixedGroup') });
        for (const { f, x } of fixed)
          lines.push({ type: 'row', label: f.name, detail: t('dashboard.breakdown.paymentsDetail', { count: x?.occurrences ?? 0, amount: money(f.amount) }), value: x?.total ?? 0 });
        lines.push({ type: 'subtotal', label: t('dashboard.breakdown.subtotal'), value: s.fixedTotal });
      }
      if (debts.length) {
        lines.push({ type: 'group', label: t('dashboard.breakdown.debtGroup') });
        for (const { d, x } of debts)
          lines.push({
            type: 'row',
            label: d.name,
            detail: t('dashboard.breakdown.installmentsDetail', { count: x?.installmentsInPeriod ?? 0, amount: money(d.installmentAmount) }),
            value: x?.totalInPeriod ?? 0,
          });
        lines.push({ type: 'subtotal', label: t('dashboard.breakdown.subtotal'), value: s.debtTotal });
      }
      lines.push({ type: 'total', label: t('dashboard.stats.obligations'), value: s.obligationsTotal });
      notes.push(t('dashboard.breakdown.obligationsNote'));
      break;
    }

    case 'afterObligations':
      lines.push({ type: 'row', label: t('dashboard.breakdown.expectedIncome'), value: s.income.total });
      if (s.startingBalance > 0) lines.push({ type: 'row', label: t('dashboard.breakdown.startingBalance'), value: s.startingBalance, sign: '+' });
      lines.push({ type: 'row', label: t('dashboard.breakdown.fixedTotal'), value: s.fixedTotal, sign: '−' });
      lines.push({ type: 'row', label: t('dashboard.breakdown.debtTotal'), value: s.debtTotal, sign: '−' });
      lines.push({ type: 'total', label: t('dashboard.stats.afterObligations'), value: s.discretionaryTotal });
      break;

    case 'savings': {
      const share = s.totalWeeksExact > 0 ? Math.min(1, Math.max(0, s.elapsedWeeks / s.totalWeeksExact)) : 1;
      const percent = formatPercent(share * 100, 1);
      lines.push({ type: 'row', label: t('dashboard.breakdown.savingsTarget'), value: s.savingsTarget });
      lines.push({
        type: 'row',
        label: t('dashboard.breakdown.byTime'),
        detail: `${t('dashboard.breakdown.elapsed')}: ${t('dashboard.breakdown.elapsedDetail', { elapsed: formatWeeks(s.elapsedWeeks), total: formatWeeks(s.totalWeeksExact), percent })} · ${t('dashboard.breakdown.byTimeDetail', { target: money(s.savingsTarget), percent })}`,
        value: s.savingsTarget * share,
      });
      if (s.savings.shortfall > 0) lines.push({ type: 'row', label: t('dashboard.breakdown.overspend'), value: s.savings.shortfall, sign: '−' });
      lines.push({ type: 'total', label: t('dashboard.stats.savingsTarget'), value: s.savings.achieved });
      notes.push(t('dashboard.breakdown.savingsNote'));
      break;
    }

    case 'variableBudget':
      lines.push({ type: 'row', label: t('dashboard.breakdown.afterObligations'), value: s.discretionaryTotal });
      lines.push({ type: 'row', label: t('dashboard.breakdown.savingsTarget'), value: s.savingsTarget, sign: '−' });
      lines.push({ type: 'total', label: t('dashboard.stats.variableBudget'), value: s.variableBudget });
      break;

    case 'totalSpent': {
      const inPeriod = data.expenses.filter((e) => isDateInPeriod(e.date, s.period));
      const totals = getCategoryTotals(inPeriod);
      const rows = CATEGORIES.map((c) => ({ c, total: totals.get(c.id) ?? 0, count: inPeriod.filter((e) => e.category === c.id).length }))
        .filter((r) => r.total > 0)
        .sort((a, b) => b.total - a.total);
      if (!rows.length) lines.push({ type: 'empty', text: t('dashboard.breakdown.noSpending') });
      for (const r of rows) lines.push({ type: 'row', label: t(`categories.${r.c.id}`), detail: t('dashboard.breakdown.transactions', { count: r.count }), value: r.total });
      lines.push({ type: 'total', label: t('dashboard.stats.totalSpent'), value: s.totalSpent });
      if (s.spentOutsidePeriod > 0) notes.push(t('dashboard.breakdown.outsideNote', { amount: money(s.spentOutsidePeriod) }));
      if (data.debts.some((d) => d.purchaseDate)) notes.push(t('dashboard.breakdown.installmentNote'));
      break;
    }

    case 'remainingBudget':
      lines.push({ type: 'row', label: t('dashboard.breakdown.variableBudget'), value: s.variableBudget });
      lines.push({ type: 'row', label: t('dashboard.breakdown.totalSpent'), value: s.totalSpent, sign: '−' });
      lines.push({ type: 'total', label: t('dashboard.stats.remainingBudget'), value: s.remainingBudget });
      break;

    case 'creditCard': {
      const cards = data.debts.map((d, i) => ({ d, x: s.debtItems[i] })).filter((r) => r.d.kind === 'creditCard');
      if (!cards.length) lines.push({ type: 'empty', text: t('dashboard.breakdown.noCreditCard') });
      for (const { d, x } of cards) {
        const left = d.installmentAmount > 0 ? Math.round((x?.remainingTotal ?? 0) / d.installmentAmount) : 0;
        lines.push({ type: 'row', label: d.name, detail: t('dashboard.breakdown.remainingInstallments', { count: left, amount: money(d.installmentAmount) }), value: x?.remainingTotal ?? 0 });
      }
      lines.push({ type: 'total', label: t('dashboard.stats.creditCard'), value: s.creditCardOutstanding });
      if (cards.length) notes.push(t('dashboard.breakdown.creditCardNote'));
      break;
    }
  }
  return { lines, notes };
}

export function StatBreakdown({ id, summary, data }: { id: StatId; summary: BudgetSummary; data: AppData }) {
  const { t } = useI18n();
  const c = data.settings.currency;
  const money = (v: number) => formatMoney(v, c, { precision: 'auto' });
  const { lines, notes } = build(id, summary, data, t, money);

  return (
    <div className="space-y-4">
      <ul className="space-y-1">
        {lines.map((l, i) => {
          if (l.type === 'group')
            return (
              <li key={i} className="pt-3 text-[11px] font-medium uppercase tracking-wider text-zinc-500 first:pt-0">
                {l.label}
              </li>
            );
          if (l.type === 'empty')
            return (
              <li key={i} className="rounded-xl border border-dashed border-white/[0.08] px-4 py-4 text-center text-sm text-zinc-500">
                {l.text}
              </li>
            );
          if (l.type === 'subtotal')
            return (
              <li key={i} className="flex items-baseline justify-between gap-3 border-t border-white/[0.05] pt-1.5 text-xs text-zinc-400">
                <span>{l.label}</span>
                <span className="tabular-nums">{money(l.value)}</span>
              </li>
            );
          if (l.type === 'total')
            return (
              <li key={i} className="mt-2 flex items-baseline justify-between gap-3 border-t border-white/[0.1] pt-3 text-sm font-semibold text-zinc-50">
                <span>= {l.label}</span>
                <span className={cx('tabular-nums', l.value < 0 && 'text-rose-300')}>{money(l.value)}</span>
              </li>
            );
          return (
            <li key={i} className="flex items-baseline justify-between gap-3 py-1 text-sm">
              <span className="min-w-0">
                <span className="text-zinc-200">
                  {l.sign && <span className="mr-1.5 inline-block w-3 text-zinc-500">{l.sign}</span>}
                  {l.label}
                </span>
                {l.detail && <span className={cx('block text-xs text-zinc-500 tabular-nums', l.sign && 'pl-[1.125rem]')}>{l.detail}</span>}
              </span>
              <span className="shrink-0 tabular-nums text-zinc-100">{money(l.value)}</span>
            </li>
          );
        })}
      </ul>
      {notes.map((n, i) => (
        <p key={i} className="text-xs leading-relaxed text-zinc-500">
          {n}
        </p>
      ))}
    </div>
  );
}
