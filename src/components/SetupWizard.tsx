import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Check, PiggyBank, Plus, Trash2, Wallet, X } from 'lucide-react';
import type { AppData, DebtInput, ExpenseInput, FixedInput, ISODate } from '../types';
import { summarizeBudget } from '../lib/budget';
import { formatISODate, toISODate } from '../lib/dates';
import { formatMoney, formatPercent, formatWeeks, weeksCount } from '../lib/format';
import { T, useI18n } from '../i18n/react';
import { LanguageSelect } from './LanguageSelect';
import { createId } from '../lib/id';
import { CategoryIcon } from './CategoryIcon';
import { Callout, ExpenseForm } from './forms';
import { BudgetFlow, DebtSection, FixedSection, IncomeSection, MoneyField, PeriodFields } from './plan-sections';
import { Button, Card, IconButton, cx } from './ui';

/** Adımlar; başlık ve açıklamalar: wizard.steps.<id>, wizard.stepDescriptions.<id> */
const STEPS = ['income', 'fixed', 'debts', 'savings', 'current', 'summary'] as const;
type StepId = (typeof STEPS)[number];

export function SetupWizard({ initial, today, onComplete, onCancel }: { initial: AppData; today: ISODate; onComplete: (d: AppData) => void; onCancel?: () => void }) {
  const { t } = useI18n();
  const isFirstRun = !onCancel;
  const [step, setStep] = useState(isFirstRun ? -1 : 0);
  const [draft, setDraft] = useState<AppData>(initial);
  const [addingExpense, setAddingExpense] = useState(false);
  const summary = useMemo(() => summarizeBudget(draft, today), [draft, today]);
  const { settings } = draft;
  const currency = settings.currency;
  const periodStartISO = toISODate(summary.period.startDay);
  const periodEndISO = toISODate(summary.period.endDay);

  const now = () => new Date().toISOString();
  const setSettings = (patch: Partial<AppData['settings']>) => setDraft((d) => ({ ...d, settings: { ...d.settings, ...patch } }));
  const addItem = <K extends 'fixed' | 'debts' | 'expenses'>(key: K, input: FixedInput | DebtInput | ExpenseInput) =>
    setDraft((d) => ({ ...d, [key]: [...d[key], { ...input, id: createId(), createdAt: now(), updatedAt: now() }] }));
  const updateItem = <K extends 'fixed' | 'debts'>(key: K, id: string, input: FixedInput | DebtInput) =>
    setDraft((d) => ({ ...d, [key]: (d[key] as Array<{ id: string; createdAt: string }>).map((x) => (x.id === id ? { ...input, id, createdAt: x.createdAt, updatedAt: now() } : x)) }));
  const removeItem = (key: 'fixed' | 'debts' | 'expenses', id: string) =>
    setDraft((d) => ({ ...d, [key]: (d[key] as Array<{ id: string }>).filter((x) => x.id !== id) }));

  const incomeMissing = summary.income.total <= 0;
  const inPeriodExpenses = draft.expenses.filter((e) => e.date >= periodStartISO && e.date <= periodEndISO);

  if (step === -1) {
    return (
      <Shell>
        <div className="mx-auto max-w-xl py-10 text-center sm:py-20">
          <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-300">
            <Wallet size={26} />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-50 sm:text-3xl">{t('wizard.welcomeTitle')}</h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-zinc-400">{t('wizard.welcomeText')}</p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Button variant="primary" onClick={() => setStep(0)}>
              {t('wizard.start')} <ArrowRight size={16} />
            </Button>
          </div>
        </div>
      </Shell>
    );
  }

  const isLast = step === STEPS.length - 1;
  const canNext = step !== 0 || !incomeMissing;

  return (
    <Shell onCancel={onCancel}>
      <div className="mx-auto max-w-3xl">
        <ol className="mb-6 flex gap-1.5" aria-label={t('wizard.stepsLabel')}>
          {STEPS.map((id, i) => (
            <li key={id} className="flex-1">
              <button
                type="button"
                onClick={() => (i <= step || !incomeMissing) && setStep(i)}
                className="group w-full text-left"
                aria-current={i === step ? 'step' : undefined}
              >
                <span className={cx('block h-1 rounded-full transition-colors', i < step ? 'bg-emerald-500/70' : i === step ? 'bg-emerald-400' : 'bg-white/[0.08]')} />
                <span className={cx('mt-2 hidden text-[11px] sm:block', i === step ? 'text-zinc-200' : 'text-zinc-600 group-hover:text-zinc-400')}>
                  {i + 1}. {t(`wizard.steps.${id}`)}
                </span>
              </button>
            </li>
          ))}
        </ol>

        <div className="grid gap-5 lg:grid-cols-[1fr_280px]">
          <Card className="p-5 sm:p-6">
            {step === 0 && (
              <Step id="income">
                <IncomeSection income={settings.income} onChange={(income) => setSettings({ income })} currency={currency} />
                <div className="mt-5 border-t border-white/[0.06] pt-5">
                  <PeriodFields startDate={settings.startDate} endDate={settings.endDate} period={summary.period} onChange={setSettings} />
                </div>
              </Step>
            )}
            {step === 1 && (
              <Step id="fixed">
                <FixedSection
                  items={draft.fixed}
                  period={summary.period}
                  currency={currency}
                  onAdd={(i) => addItem('fixed', i)}
                  onUpdate={(id, i) => updateItem('fixed', id, i)}
                  onDelete={(id) => removeItem('fixed', id)}
                />
              </Step>
            )}
            {step === 2 && (
              <Step id="debts">
                <DebtSection
                  items={draft.debts}
                  period={summary.period}
                  currency={currency}
                  today={today}
                  onAdd={(i) => addItem('debts', i)}
                  onUpdate={(id, i) => updateItem('debts', id, i)}
                  onDelete={(id) => removeItem('debts', id)}
                />
              </Step>
            )}
            {step === 3 && (
              <Step id="savings">
                <div className="space-y-4">
                  <p className="text-sm text-zinc-400">
                    <T k="wizard.available" values={{ amount: formatMoney(summary.discretionaryTotal, currency) }} components={{ hl: <span className="font-medium tabular-nums text-zinc-100" /> }} />
                  </p>
                  <MoneyField id="savings" label={t('plan.savingsTarget')} value={settings.savingsTarget} onChange={(n) => setSettings({ savingsTarget: n })} currency={currency} />
                  <div className="flex flex-wrap gap-2">
                    {[10, 20, 30, 40].map((pct) => (
                      <Button key={pct} size="sm" disabled={summary.discretionaryTotal <= 0} onClick={() => setSettings({ savingsTarget: Math.round((summary.discretionaryTotal * pct) / 100 / 1000) * 1000 })}>
                        {formatPercent(pct)}
                      </Button>
                    ))}
                  </div>
                  {summary.isPlanUnderfunded && <Callout tone="error">{t('wizard.savingsOverLimit')}</Callout>}
                </div>
              </Step>
            )}
            {step === 4 && (
              <Step id="current">
                <div className="space-y-5">
                  <div>
                    <h3 className="mb-1 text-sm font-medium text-zinc-200">{t('wizard.periodExpensesTitle')}</h3>
                    <p className="mb-3 text-xs text-zinc-500">{t('wizard.periodExpensesDescription', { date: formatISODate(periodStartISO) })}</p>
                    {draft.expenses.length > 0 && (
                      <ul className="mb-3 divide-y divide-white/[0.05] rounded-xl border border-white/[0.06]">
                        {draft.expenses.map((e) => (
                          <li key={e.id} className="flex items-center gap-3 px-3 py-2.5">
                            <CategoryIcon category={e.category} size="sm" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm text-zinc-100">{e.name}</p>
                              <p className="text-xs text-zinc-500">
                                {formatISODate(e.date)} · {t(`categories.${e.category}`)}
                              </p>
                            </div>
                            <span className="text-sm tabular-nums text-zinc-100">{formatMoney(e.amount, currency, { precision: 'auto' })}</span>
                            <IconButton label={t('common.remove')} onClick={() => removeItem('expenses', e.id)} className="hover:text-rose-300">
                              <Trash2 size={14} />
                            </IconButton>
                          </li>
                        ))}
                      </ul>
                    )}
                    <Button onClick={() => setAddingExpense(true)}>
                      <Plus size={15} /> {t('common.addExpense')}
                    </Button>
                    {inPeriodExpenses.length > 0 && (
                      <p className="mt-2 text-xs text-zinc-500">
                        <T k="wizard.total" values={{ amount: formatMoney(summary.totalSpent, currency) }} components={{ hl: <span className="tabular-nums text-zinc-300" /> }} />
                      </p>
                    )}
                  </div>

                  <div className="border-t border-white/[0.06] pt-5">
                    <MoneyField
                      id="starting"
                      label={t('wizard.startingBalanceOptional')}
                      hint={t('wizard.startingBalanceHint')}
                      value={settings.startingBalance}
                      onChange={(n) => setSettings({ startingBalance: n })}
                      currency={currency}
                    />
                    {summary.totalSpent > 0 && settings.startingBalance !== summary.totalSpent && (
                      <Button size="sm" variant="ghost" className="mt-2" onClick={() => setSettings({ startingBalance: summary.totalSpent })}>
                        {t('wizard.matchSpent', { amount: formatMoney(summary.totalSpent, currency) })}
                      </Button>
                    )}
                  </div>
                </div>
              </Step>
            )}
            {step === 5 && (
              <Step id="summary">
                <BudgetFlow summary={summary} currency={currency} />
                {summary.isPlanUnderfunded && (
                  <div className="mt-4">
                    <Callout tone="error">{t('wizard.underfunded')}</Callout>
                  </div>
                )}
              </Step>
            )}
          </Card>

          <aside className="space-y-3 lg:sticky lg:top-6 lg:self-start">
            <Card className="p-5">
              <p className="text-xs text-zinc-500">{t('wizard.yourWeeklyAllowance')}</p>
              <p className={cx('mt-1 text-3xl font-semibold tracking-tight tabular-nums', (summary.weeklyAllowance ?? 0) < 0 ? 'text-rose-300' : 'text-emerald-300')}>
                {summary.weeklyAllowance === null ? '—' : formatMoney(summary.weeklyAllowance, currency)}
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                {t('common.allowanceFormula', { remaining: formatMoney(summary.remainingBudget, currency), weeks: formatWeeks(summary.remainingWeeks), count: weeksCount(summary.remainingWeeks) })}
              </p>
            </Card>
            <Card className="p-3">
              <BudgetFlow summary={summary} currency={currency} compact />
            </Card>
          </aside>
        </div>

        <div className="sticky bottom-0 -mx-4 mt-6 flex items-center justify-between gap-3 border-t border-white/[0.06] bg-canvas/90 px-4 py-4 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0">
          <Button variant="ghost" onClick={() => setStep((s) => s - 1)} disabled={step === 0 && !isFirstRun}>
            <ArrowLeft size={16} /> {t('common.back')}
          </Button>
          {step === 0 && incomeMissing && <p className="hidden text-xs text-amber-300/80 sm:block">{t('wizard.enterIncome')}</p>}
          {isLast ? (
            <Button variant="primary" onClick={() => onComplete(draft)} disabled={incomeMissing}>
              <Check size={16} /> {t('wizard.saveBudget')}
            </Button>
          ) : (
            <Button variant="primary" onClick={() => setStep((s) => s + 1)} disabled={!canNext}>
              {t('common.continue')} <ArrowRight size={16} />
            </Button>
          )}
        </div>
      </div>

      <ExpenseForm
        open={addingExpense}
        onClose={() => setAddingExpense(false)}
        onSubmit={(i) => addItem('expenses', i)}
        title={t('wizard.addPeriodExpense')}
        currency={currency}
        today={today}
        periodStart={periodStartISO}
        periodEnd={periodEndISO}
        fixed={draft.fixed}
        debts={draft.debts}
        maxDate={today}
      />
    </Shell>
  );
}

function Shell({ children, onCancel }: { children: ReactNode; onCancel?: () => void }) {
  const { t } = useI18n();
  return (
    <div className="min-h-dvh bg-canvas px-4 pb-6 pt-5 sm:px-8 sm:pt-8">
      <div className="mx-auto mb-6 flex max-w-3xl items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500 text-emerald-950">
            <PiggyBank size={16} />
          </span>
          {t('app.name')}
        </div>
        <div className="flex items-center gap-2">
          <LanguageSelect compact />
          {onCancel && (
            <IconButton label={t('wizard.closeSetup')} onClick={onCancel}>
              <X size={18} />
            </IconButton>
          )}
        </div>
      </div>
      {children}
    </div>
  );
}

function Step({ id, children }: { id: StepId; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div>
      <h2 className="text-lg font-semibold text-zinc-50">{t(`wizard.steps.${id}`)}</h2>
      <p className="mb-5 mt-1 text-sm text-zinc-500">{t(`wizard.stepDescriptions.${id}`)}</p>
      {children}
    </div>
  );
}
