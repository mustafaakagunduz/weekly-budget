import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { CalendarClock, CreditCard, Home, Pencil, Plus, Trash2 } from 'lucide-react';
import type { CurrencyCode, Debt, DebtInput, FixedExpense, FixedInput, IncomeSettings, ISODate, PayFrequency } from '../types';
import type { BudgetSummary, TrackingPeriod } from '../lib/budget';
import { findDuplicateDebts, getDebtInPeriod, getExpectedIncome, getFixedExpenseInPeriod } from '../lib/budget';
import { formatDayShort, formatISODate, formatMonth, monthKey, toISODate } from '../lib/dates';
import { FIXED_KINDS, PAY_FREQUENCIES } from '../lib/finance-labels';
import { amountToInput, formatMoney, formatPercent, formatWeeks, parseAmount } from '../lib/format';
import { getIntlLocale } from '../lib/locale';
import type { TranslationKey } from '../i18n/keys';
import { useI18n } from '../i18n/react';
import { AmountInput } from './AmountInput';
import { Callout, DebtForm, FixedForm } from './forms';
import { Badge, Button, ConfirmDialog, Field, IconButton, Input, Select, cx } from './ui';

/** Sayısal değeri tutan, yazarken Türkçe biçimi kabul eden alan. Boş = 0. */
export function MoneyField({
  id,
  label,
  hint,
  value,
  onChange,
  currency,
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  value: number;
  onChange: (n: number) => void;
  currency: CurrencyCode;
}) {
  const { t, lang } = useI18n();
  const [text, setText] = useState(value ? amountToInput(value) : '');
  // Dışarıdan değişirse (ör. örnek yükleme) metni eşitle.
  useEffect(() => {
    const parsed = parseAmount(text) ?? 0;
    if (parsed !== value) setText(value ? amountToInput(value) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  // Dil değişince sayı biçimi (ondalık/binlik ayracı) de değişir: metni yeni biçimde yeniden yaz.
  const prevLang = useRef(lang);
  useEffect(() => {
    if (prevLang.current === lang) return;
    prevLang.current = lang;
    setText(value ? amountToInput(value) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);
  const parsed = text.trim() === '' ? 0 : parseAmount(text);
  return (
    <Field label={label} htmlFor={id} hint={hint} error={parsed === null ? t('planSections.invalidAmount') : null}>
      <AmountInput
        id={id}
        value={text}
        currency={currency}
        invalid={parsed === null}
        showPreview={false}
        onChange={(v) => {
          setText(v);
          const n = v.trim() === '' ? 0 : parseAmount(v);
          if (n !== null) onChange(n);
        }}
      />
    </Field>
  );
}

function IntField({ id, label, value, onChange, min, max, hint }: { id: string; label: string; value: number; onChange: (n: number) => void; min: number; max: number; hint?: ReactNode }) {
  const { t } = useI18n();
  const [text, setText] = useState(String(value));
  useEffect(() => {
    if (Number(text) !== value) setText(String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const n = Number(text);
  const valid = text !== '' && Number.isInteger(n) && n >= min && n <= max;
  return (
    <Field label={label} htmlFor={id} hint={hint} error={valid ? null : t('planSections.integerRange', { min, max })}>
      <Input
        id={id}
        inputMode="numeric"
        value={text}
        invalid={!valid}
        onChange={(e) => {
          const v = e.target.value.replace(/\D/g, '');
          setText(v);
          const num = Number(v);
          if (v !== '' && num >= min && num <= max) onChange(num);
        }}
      />
    </Field>
  );
}

// ---------------------------------------------------------------- Dönem

export function PeriodFields({
  startDate,
  endDate,
  onChange,
  period,
}: {
  startDate: ISODate;
  endDate: ISODate;
  onChange: (patch: { startDate?: ISODate; endDate?: ISODate }) => void;
  period: TrackingPeriod;
}) {
  const { t } = useI18n();
  const invalidEnd = endDate < startDate;
  return (
    <div className="space-y-2">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('planSections.periodStart')} htmlFor="period-start">
          <Input id="period-start" type="date" value={startDate} max={endDate} onChange={(e) => e.target.value && onChange({ startDate: e.target.value })} />
        </Field>
        <Field label={t('planSections.periodEnd')} htmlFor="period-end" error={invalidEnd ? t('forms.endBeforeStart') : null}>
          <Input id="period-end" type="date" value={endDate} min={startDate} onChange={(e) => e.target.value && e.target.value >= startDate && onChange({ endDate: e.target.value })} />
        </Field>
      </div>
      <p className="text-xs text-zinc-500">
        {t('planSections.periodInfo', { days: period.totalDays, weeks: formatWeeks(period.totalDays / 7), calendarWeeks: period.totalWeeks })}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- Gelir

export function IncomeSection({ income, onChange, currency }: { income: IncomeSettings; onChange: (i: IncomeSettings) => void; currency: CurrencyCode }) {
  const { t } = useI18n();
  const set = (patch: Partial<IncomeSettings>) => onChange({ ...income, ...patch });
  const calc = getExpectedIncome(income);
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField id="inc-salary" label={t('planSections.netSalary')} hint={t('planSections.netSalaryHint')} value={income.monthlySalary} onChange={(n) => set({ monthlySalary: n })} currency={currency} />
        <Field label={t('planSections.payFrequency')} htmlFor="inc-freq" hint={income.payFrequency !== 'monthly' && calc.perPayment > 0 ? t('planSections.perPayment', { amount: formatMoney(calc.perPayment, currency) }) : undefined}>
          <Select id="inc-freq" value={income.payFrequency} onChange={(e) => set({ payFrequency: e.target.value as PayFrequency })}>
            {PAY_FREQUENCIES.map((f) => (
              <option key={f} value={f}>
                {t(`payFrequency.${f}`)}
              </option>
            ))}
          </Select>
        </Field>
        <IntField id="inc-months" label={t('planSections.salaryMonths')} value={income.salaryMonths} min={0} max={60} onChange={(n) => set({ salaryMonths: n })} hint={t('planSections.salaryMonthsHint')} />
      </div>
      <div className="grid gap-4 border-t border-white/[0.06] pt-4 sm:grid-cols-2">
        <MoneyField id="inc-extra" label={t('planSections.extraIncome')} hint={t('planSections.extraIncomeHint')} value={income.extraMonthlyIncome} onChange={(n) => set({ extraMonthlyIncome: n })} currency={currency} />
        <IntField id="inc-extra-months" label={t('planSections.extraIncomeMonths')} value={income.extraIncomeMonths} min={0} max={60} onChange={(n) => set({ extraIncomeMonths: n })} />
      </div>
      <TotalLine label={t('planSections.expectedIncome')} value={calc.total} currency={currency}>
        {formatMoney(income.monthlySalary, currency)} × {income.salaryMonths}
        {calc.extraTotal > 0 && ` + ${formatMoney(income.extraMonthlyIncome, currency)} × ${income.extraIncomeMonths}`}
      </TotalLine>
    </div>
  );
}

function TotalLine({ label, value, currency, children, tone = 'emerald' }: { label: string; value: number; currency: CurrencyCode; children?: ReactNode; tone?: 'emerald' | 'rose' }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl bg-white/[0.03] px-4 py-3">
      <div>
        <p className="text-xs text-zinc-500">{label}</p>
        {children && <p className="mt-0.5 text-xs text-zinc-600 tabular-nums">{children}</p>}
      </div>
      <p className={cx('text-lg font-semibold tabular-nums', tone === 'emerald' ? 'text-emerald-300' : 'text-rose-300')}>{formatMoney(value, currency)}</p>
    </div>
  );
}

// ---------------------------------------------------------------- Sabit giderler


interface ListCallbacks<I> {
  onAdd: (input: I) => void;
  onUpdate: (id: string, input: I) => void;
  onDelete: (id: string) => void;
}

export function FixedSection({ items, period, currency, onAdd, onUpdate, onDelete }: { items: readonly FixedExpense[]; period: TrackingPeriod; currency: CurrencyCode } & ListCallbacks<FixedInput>) {
  const { t } = useI18n();
  const [editing, setEditing] = useState<{ mode: 'add'; initial?: Partial<FixedInput> } | { mode: 'edit'; item: FixedExpense } | null>(null);
  const [deleting, setDeleting] = useState<FixedExpense | null>(null);
  const totals = items.map((f) => getFixedExpenseInPeriod(f, period));
  const total = totals.reduce((s, t) => s + t.total, 0);
  const defaultStart = toISODate(period.startDay);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {FIXED_KINDS.map((kind) => (
          <Button key={kind} size="sm" onClick={() => setEditing({ mode: 'add', initial: { kind, name: t(`fixedKind.${kind}`) } })}>
            <Plus size={13} /> {t(`fixedQuick.${kind}`)}
          </Button>
        ))}
      </div>

      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-white/[0.08] px-4 py-6 text-center text-sm text-zinc-500">{t('planSections.noFixed')}</p>
      ) : (
        <ul className="divide-y divide-white/[0.05] rounded-xl border border-white/[0.06]">
          {items.map((f, i) => {
            const tot = totals[i];
            return (
              <li key={f.id} className="flex items-center gap-3 px-4 py-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-400/10 text-sky-300">
                  <Home size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-zinc-100">{f.name}</p>
                  <p className="text-xs text-zinc-500">
                    {formatMoney(f.amount, currency, { precision: 'auto' })} · {t(`frequency.${f.frequency}`).toLocaleLowerCase(getIntlLocale())}
                    {f.frequency !== 'once' && ` · ${t('planSections.fromDate', { date: formatISODate(f.startDate) })}`}
                    {f.endDate && ` · ${t('planSections.untilDate', { date: formatISODate(f.endDate) })}`}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-medium tabular-nums text-zinc-100">{formatMoney(tot?.total ?? 0, currency)}</p>
                  <p className="text-[11px] text-zinc-500">{t('planSections.payments', { count: tot?.occurrences ?? 0 })}</p>
                </div>
                <div className="flex">
                  <IconButton label={t('common.edit')} onClick={() => setEditing({ mode: 'edit', item: f })}>
                    <Pencil size={14} />
                  </IconButton>
                  <IconButton label={t('common.delete')} onClick={() => setDeleting(f)} className="hover:text-rose-300">
                    <Trash2 size={14} />
                  </IconButton>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <TotalLine label={t('planSections.fixedTotal')} value={total} currency={currency} tone="rose" />

      <FixedForm
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.mode === 'edit' ? t('planSections.editFixed') : t('planSections.addFixed')}
        initial={editing?.mode === 'edit' ? editing.item : editing?.initial}
        currency={currency}
        defaultStart={defaultStart}
        onSubmit={(input) => (editing?.mode === 'edit' ? onUpdate(editing.item.id, input) : onAdd(input))}
      />
      <ConfirmDialog
        open={deleting !== null}
        title={t('planSections.deleteFixed')}
        message={t('planSections.deleteMessage', { name: deleting?.name ?? '' })}
        confirmLabel={t('common.delete')}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) onDelete(deleting.id);
          setDeleting(null);
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------- Borçlar

export function DebtSection({ items, period, currency, today, onAdd, onUpdate, onDelete }: { items: readonly Debt[]; period: TrackingPeriod; currency: CurrencyCode; today: ISODate } & ListCallbacks<DebtInput>) {
  const { t } = useI18n();
  const [editing, setEditing] = useState<{ mode: 'add' } | { mode: 'edit'; item: Debt } | null>(null);
  const [deleting, setDeleting] = useState<Debt | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const totals = items.map((d) => getDebtInPeriod(d, period));
  const total = totals.reduce((s, t) => s + t.totalInPeriod, 0);
  const remainingAll = totals.reduce((s, t) => s + t.remainingTotal, 0);
  const duplicates = findDuplicateDebts(items);

  // Kredi kartı toplam borcu: taksit planlarının kalan tutarlarının toplamı (ayrı bir harcama değildir).
  const cards = items.map((d, i) => ({ d, t: totals[i] })).filter((x) => x.d.kind === 'creditCard');
  const cardOutstanding = cards.reduce((s, x) => s + (x.t?.remainingTotal ?? 0), 0);

  // Aylık ödeme takvimi: dönem içindeki tüm taksitler aya göre toplanır.
  const schedule = new Map<string, { day: number; total: number }>();
  items.forEach((d, i) => {
    for (const day of totals[i]?.days ?? []) {
      const key = monthKey(day);
      const cur = schedule.get(key);
      schedule.set(key, { day: cur?.day ?? day, total: (cur?.total ?? 0) + d.installmentAmount });
    }
  });
  const months = [...schedule.entries()].sort(([a], [b]) => a.localeCompare(b));
  const maxMonth = Math.max(0, ...months.map(([, m]) => m.total));

  return (
    <div className="space-y-4">
      <Callout tone="info">{t('planSections.debtInfo')}</Callout>

      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-white/[0.08] px-4 py-6 text-center text-sm text-zinc-500">{t('planSections.noDebts')}</p>
      ) : (
        <ul className="divide-y divide-white/[0.05] rounded-xl border border-white/[0.06]">
          {items.map((d, i) => {
            const tot = totals[i];
            const isOpen = expanded === d.id;
            return (
              <li key={d.id} className="px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/10 text-amber-300">
                    <CreditCard size={16} />
                  </span>
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setExpanded(isOpen ? null : d.id)} aria-expanded={isOpen}>
                    <p className="flex flex-wrap items-center gap-2 truncate text-sm text-zinc-100">
                      {d.name}
                      <span className="text-xs text-zinc-500">{t(`debtKind.${d.kind}`)}</span>
                      {duplicates.has(d.id) && <Badge className="bg-amber-500/15 text-amber-300">{t('planSections.possibleDuplicate')}</Badge>}
                    </p>
                    <p className="text-xs text-zinc-500 tabular-nums">
                      {t('planSections.debtLine', {
                        amount: formatMoney(d.installmentAmount, currency, { precision: 'auto' }),
                        remaining: d.remainingInstallments,
                        total: d.totalInstallments,
                        date: formatISODate(d.nextPaymentDate),
                      })}
                    </p>
                  </button>
                  <div className="text-right">
                    <p className="text-sm font-medium tabular-nums text-zinc-100">{formatMoney(tot?.totalInPeriod ?? 0, currency)}</p>
                    <p className="text-[11px] text-zinc-500">{t('planSections.installmentsInPeriod', { count: tot?.installmentsInPeriod ?? 0 })}</p>
                  </div>
                  <div className="flex">
                    <IconButton label={t('common.edit')} onClick={() => setEditing({ mode: 'edit', item: d })}>
                      <Pencil size={14} />
                    </IconButton>
                    <IconButton label={t('common.delete')} onClick={() => setDeleting(d)} className="hover:text-rose-300">
                      <Trash2 size={14} />
                    </IconButton>
                  </div>
                </div>
                {isOpen && tot && (
                  <div className="mt-3 rounded-lg bg-black/20 p-3 text-xs text-zinc-400">
                    <p className="mb-2 flex items-center gap-1.5 text-zinc-300">
                      <CalendarClock size={13} /> {t('planSections.paymentDates')}
                    </p>
                    {tot.days.length ? (
                      <div className="flex flex-wrap gap-1.5">
                        {tot.days.map((day) => (
                          <span key={day} className="rounded-md bg-white/[0.05] px-2 py-0.5 tabular-nums">
                            {formatDayShort(day, true)}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p>{t('planSections.noPaymentsInPeriod')}</p>
                    )}
                    {tot.installmentsAfterPeriod > 0 && (
                      <p className="mt-2">
                        {t('planSections.afterPeriod', { count: tot.installmentsAfterPeriod, amount: formatMoney(tot.remainingTotal - tot.totalInPeriod, currency) })}
                      </p>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Button onClick={() => setEditing({ mode: 'add' })}>
        <Plus size={15} /> {t('planSections.addDebt')}
      </Button>

      {cards.length > 0 && (
        <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl border border-amber-500/15 bg-amber-500/[0.05] px-4 py-3">
          <div>
            <p className="text-xs text-amber-200/80">{t('planSections.creditCardTotal')}</p>
            <p className="mt-0.5 text-xs text-zinc-500">{t('planSections.creditCardTotalHint', { count: cards.length })}</p>
          </div>
          <p className="text-lg font-semibold tabular-nums text-amber-200">{formatMoney(cardOutstanding, currency)}</p>
        </div>
      )}

      {months.length > 0 && (
        <div className="rounded-xl border border-white/[0.06] p-4">
          <p className="mb-3 flex items-center gap-1.5 text-xs font-medium text-zinc-300">
            <CalendarClock size={13} /> {t('planSections.monthlySchedule')}
          </p>
          <ul className="space-y-2">
            {months.map(([key, m]) => (
              <li key={key} className="grid grid-cols-[7.5rem_1fr_auto] items-center gap-3 text-xs">
                <span className="capitalize text-zinc-400">{formatMonth(m.day)}</span>
                <span className="h-1.5 rounded-full bg-white/[0.05]">
                  <span className="block h-full rounded-full bg-amber-400/70" style={{ width: `${maxMonth ? (m.total / maxMonth) * 100 : 0}%` }} />
                </span>
                <span className="tabular-nums text-zinc-200">{formatMoney(m.total, currency)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <TotalLine label={t('planSections.debtTotal')} value={total} currency={currency} tone="rose">
        {remainingAll > total ? t('planSections.remainingDebt', { amount: formatMoney(remainingAll, currency) }) : undefined}
      </TotalLine>

      <DebtForm
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.mode === 'edit' ? t('planSections.editDebt') : t('planSections.addDebt')}
        initial={editing?.mode === 'edit' ? editing.item : undefined}
        currency={currency}
        defaultDate={today}
        onSubmit={(input) => (editing?.mode === 'edit' ? onUpdate(editing.item.id, input) : onAdd(input))}
      />
      <ConfirmDialog
        open={deleting !== null}
        title={t('planSections.deleteDebt')}
        message={t('planSections.deleteMessage', { name: deleting?.name ?? '' })}
        confirmLabel={t('common.delete')}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) onDelete(deleting.id);
          setDeleting(null);
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------- Gelirin dağılımı

/** Maaşın nereye gittiğini adım adım gösteren hesap tablosu. */
export function BudgetFlow({ summary, currency, compact = false }: { summary: BudgetSummary; currency: CurrencyCode; compact?: boolean }) {
  const { t } = useI18n();
  const rows: Array<{ label: TranslationKey; value: number; sign: '+' | '−' | '=' | '·'; strong?: boolean; hidden?: boolean; muted?: boolean }> = [
    { label: 'planSections.flow.income', value: summary.income.total, sign: '+' },
    { label: 'planSections.flow.startingBalance', value: summary.startingBalance, sign: '+', hidden: summary.startingBalance === 0 },
    { label: 'planSections.flow.fixed', value: summary.fixedTotal, sign: '−' },
    { label: 'planSections.flow.debts', value: summary.debtTotal, sign: '−' },
    { label: 'planSections.flow.obligations', value: summary.obligationsTotal, sign: '·', muted: true, hidden: compact },
    { label: 'planSections.flow.afterObligations', value: summary.discretionaryTotal, sign: '=', strong: true },
    { label: 'planSections.flow.savings', value: summary.savingsTarget, sign: '−' },
    { label: 'planSections.flow.variable', value: summary.variableBudget, sign: '=', strong: true },
    { label: 'planSections.flow.spent', value: summary.totalSpent, sign: '−', hidden: compact },
    { label: 'planSections.flow.remaining', value: summary.remainingBudget, sign: '=', strong: true, hidden: compact },
  ];
  return (
    <dl className="space-y-0.5 text-sm">
      {rows
        .filter((r) => !r.hidden)
        .map((r) => (
          <div key={r.label} className={cx('flex items-center justify-between gap-3 rounded-lg px-3 py-2', r.strong && 'bg-white/[0.04]')}>
            <dt className={cx('flex items-center gap-2', r.strong ? 'font-medium text-zinc-100' : r.muted ? 'text-xs italic text-zinc-500' : 'text-zinc-400')}>
              <span className={cx('w-3 text-center tabular-nums', r.sign === '−' ? 'text-rose-400' : r.sign === '+' ? 'text-emerald-400' : 'text-zinc-500')}>{r.sign}</span>
              {t(r.label)}
            </dt>
            <dd className={cx('tabular-nums', r.strong ? 'font-semibold text-zinc-50' : r.muted ? 'text-xs text-zinc-500' : 'text-zinc-300', r.strong && r.value < 0 && 'text-rose-300')}>{formatMoney(r.value, currency)}</dd>
          </div>
        ))}
    </dl>
  );
}

/** Gelirin dağılımını tek yatay çubukta gösterir. */
export function IncomeDistributionBar({ summary, currency }: { summary: BudgetSummary; currency: CurrencyCode }) {
  const { t } = useI18n();
  const base = summary.income.total + summary.startingBalance;
  if (base <= 0) return null;
  const remaining = Math.max(0, summary.remainingBudget);
  const segments = [
    { id: 'fixed', label: t('planSections.distribution.fixed'), value: summary.fixedTotal, color: 'bg-sky-400' },
    { id: 'debts', label: t('planSections.distribution.debts'), value: summary.debtTotal, color: 'bg-amber-400' },
    { id: 'savings', label: t('planSections.distribution.savings'), value: summary.savingsTarget, color: 'bg-emerald-400' },
    { id: 'spent', label: t('planSections.distribution.spent'), value: summary.totalSpent, color: 'bg-rose-400' },
    { id: 'remaining', label: t('planSections.distribution.remaining'), value: remaining, color: 'bg-zinc-500' },
  ].filter((s) => s.value > 0);
  const sum = segments.reduce((s, x) => s + x.value, 0);
  const scale = Math.max(base, sum);
  return (
    <div>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-white/[0.05]" role="img" aria-label={t('planSections.distribution.label')}>
        {segments.map((s) => (
          <div key={s.id} className={cx('h-full first:rounded-l-full last:rounded-r-full', s.color)} style={{ width: `${(s.value / scale) * 100}%` }} title={`${s.label}: ${formatMoney(s.value, currency)}`} />
        ))}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-3 lg:grid-cols-5">
        {segments.map((s) => (
          <li key={s.id} className="flex items-center gap-2 text-zinc-400">
            <span className={cx('h-2 w-2 shrink-0 rounded-full', s.color)} />
            <span className="truncate">{s.label}</span>
            <span className="ml-auto tabular-nums text-zinc-500">{formatPercent(Math.round((s.value / base) * 100))}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
