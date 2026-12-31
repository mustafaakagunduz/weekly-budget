import { useBudget } from '../state/BudgetContext';
import { BudgetFlow, DebtSection, FixedSection, IncomeSection, MoneyField, IncomeDistributionBar } from '../components/plan-sections';
import { Callout } from '../components/forms';
import { Card, CardHeader, PageHeader } from '../components/ui';
import { formatMoney, formatPercent, formatWeeks, weeksCount } from '../lib/format';
import { useI18n } from '../i18n/react';

export function PlanPage() {
  const { data, summary: s, today, updateSettings, addFixed, updateFixed, deleteFixed, addDebt, updateDebt, deleteDebt } = useBudget();
  const { t } = useI18n();
  const { settings } = data;
  const c = settings.currency;

  return (
    <div>
      <PageHeader title={t('plan.title')} description={t('plan.description')} />

      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <Card>
            <CardHeader title={t('plan.incomeTitle')} subtitle={t('plan.incomeSubtitle')} />
            <div className="p-5">
              <IncomeSection income={settings.income} onChange={(income) => updateSettings({ income })} currency={c} />
            </div>
          </Card>

          <Card>
            <CardHeader title={t('plan.fixedTitle')} subtitle={t('plan.fixedSubtitle')} />
            <div className="p-5">
              <FixedSection items={data.fixed} period={s.period} currency={c} onAdd={addFixed} onUpdate={updateFixed} onDelete={deleteFixed} />
            </div>
          </Card>

          <Card>
            <CardHeader title={t('plan.debtsTitle')} subtitle={t('plan.debtsSubtitle')} />
            <div className="p-5">
              <DebtSection items={data.debts} period={s.period} currency={c} today={today} onAdd={addDebt} onUpdate={updateDebt} onDelete={deleteDebt} />
            </div>
          </Card>

          <Card>
            <CardHeader title={t('plan.savingsTitle')} />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <MoneyField
                id="plan-savings"
                label={t('plan.savingsTarget')}
                hint={t('plan.savingsShare', {
                  percent: formatPercent(s.discretionaryTotal > 0 ? Math.round((settings.savingsTarget / s.discretionaryTotal) * 100) : 0),
                })}
                value={settings.savingsTarget}
                onChange={(n) => updateSettings({ savingsTarget: n })}
                currency={c}
              />
              <MoneyField
                id="plan-starting"
                label={t('plan.startingBalance')}
                hint={t('plan.startingBalanceHint')}
                value={settings.startingBalance}
                onChange={(n) => updateSettings({ startingBalance: n })}
                currency={c}
              />
            </div>
            {s.isPlanUnderfunded && (
              <div className="px-5 pb-5">
                <Callout tone="error">{t('plan.underfunded', { amount: formatMoney(s.variableBudget, c) })}</Callout>
              </div>
            )}
          </Card>
        </div>

        <aside className="space-y-5 xl:sticky xl:top-6 xl:self-start">
          <Card>
            <CardHeader title={t('plan.summaryTitle')} />
            <div className="space-y-4 p-3 pt-4">
              <div className="px-2">
                <IncomeDistributionBar summary={s} currency={c} />
              </div>
              <BudgetFlow summary={s} currency={c} />
              <div className="mx-2 rounded-xl bg-emerald-500/[0.08] px-4 py-3">
                <p className="text-xs text-emerald-200/70">{t('common.currentWeeklyAllowance')}</p>
                <p className="mt-0.5 text-2xl font-semibold tabular-nums text-emerald-300">{s.weeklyAllowance === null ? '—' : formatMoney(s.weeklyAllowance, c)}</p>
                <p className="text-xs text-zinc-500 tabular-nums">
                  {t('common.allowanceFormula', { remaining: formatMoney(s.remainingBudget, c), weeks: formatWeeks(s.remainingWeeks), count: weeksCount(s.remainingWeeks) })}
                </p>
              </div>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
