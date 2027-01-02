import { useState } from 'react';
import type { ReactNode } from 'react';
import { AlertTriangle, ArrowRight, CalendarRange, ChevronRight, Plus, Receipt } from 'lucide-react';
import { useBudget } from '../state/BudgetContext';
import { getCategoryTotals, getInstallmentSpending, isDateInPeriod } from '../lib/budget';
import { CATEGORIES } from '../lib/categories';
import { formatDayLong, formatISODate, formatRange, parseISODate, toISODate } from '../lib/dates';
import { formatMoney, formatPercent, formatWeeks } from '../lib/format';
import { T, useI18n } from '../i18n/react';
import { CategoryIcon } from '../components/CategoryIcon';
import { ExpenseForm } from '../components/forms';
import { IncomeDistributionDonut } from '../components/plan-sections';
import { Button, Card, CardHeader, EmptyState, Modal, ProgressBar, cx } from '../components/ui';
import { StatBreakdown } from '../components/StatBreakdown';
import type { StatId } from '../components/StatBreakdown';
import type { TranslationKey } from '../i18n/keys';
import type { Route } from '../App';

export function DashboardPage({ navigate }: { navigate: (r: Route) => void }) {
  const { data, summary: s, today, addExpense, addDebt } = useBudget();
  const { t } = useI18n();
  const [adding, setAdding] = useState(false);
  const [breakdown, setBreakdown] = useState<StatId | null>(null);
  const c = data.settings.currency;
  const money = (v: number) => formatMoney(v, c);

  const inPeriod = data.expenses.filter((e) => isDateInPeriod(e.date, s.period));
  const todayDay = parseISODate(today) ?? 0;
  // Son harcamalar: normal harcamalar + dönem içinde yapılmış taksitli alışverişler (toplam tutarıyla).
  const recent = [
    ...inPeriod.map((e) => ({ id: e.id, name: e.name, date: e.date, category: e.category, amount: e.amount, createdAt: e.createdAt, installments: null as null | { count: number; each: number } })),
    ...data.debts
      .filter((d) => d.purchaseDate && d.category && isDateInPeriod(d.purchaseDate, s.period))
      .map((d) => ({
        id: d.id,
        name: d.name,
        date: d.purchaseDate as string,
        category: d.category ?? 'other',
        amount: d.installmentAmount * d.totalInstallments,
        createdAt: d.createdAt,
        installments: { count: d.totalInstallments, each: d.installmentAmount },
      })),
  ]
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
    .slice(0, 5);
  const byCategory = getCategoryTotals([...inPeriod, ...getInstallmentSpending(data.debts, s.period, todayDay)]);
  const categoryRows = CATEGORIES.map((cat) => ({ cat, total: byCategory.get(cat.id) ?? 0 }))
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total);
  const maxCat = categoryRows[0]?.total ?? 0;

  // Bu haftanın kullanım oranı ve kalan günü (bugün dahil); işaret, haftada geçen zamanı gösterir.
  const cw = s.currentWeek;
  const weekUsagePercent = cw ? (cw.allowance > 0.005 ? (cw.spent / cw.allowance) * 100 : cw.spent > 0.005 ? 100 : 0) : 0;
  const daysLeftInWeek = cw ? Math.max(0, cw.endDay - todayDay + 1) : 0;
  const weekElapsedPercent = cw ? ((cw.days - daysLeftInWeek) / cw.days) * 100 : 0;

  const spendTone = s.budgetUsagePercent > 100 ? 'rose' : s.budgetUsagePercent > s.timeElapsedPercent + 10 ? 'amber' : 'emerald';

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wider text-zinc-500">{formatDayLong(parseISODate(today) ?? 0)}</p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-zinc-50 sm:text-2xl">{t('dashboard.title')}</h1>
        </div>
        <Button variant="primary" onClick={() => setAdding(true)}>
          <Plus size={16} /> {t('common.addExpense')}
        </Button>
      </header>

      {/* --- Öne çıkan metrik --- */}
      <Card className="relative overflow-hidden">
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-emerald-500/10 blur-3xl" />
        <div className="relative grid gap-6 p-5 sm:p-7 md:grid-cols-[1.3fr_1fr]">
          <div>
            {s.currentWeek && s.leftThisWeek !== null ? (
              <>
                <p className="text-sm text-zinc-400">{t('dashboard.leftThisWeekTitle')}</p>
                <p className="mt-2 flex flex-wrap items-baseline gap-x-2 tabular-nums">
                  <span className={cx('text-5xl font-semibold tracking-tight sm:text-6xl', s.leftThisWeek < 0 ? 'text-rose-300' : 'text-emerald-300')}>
                    {money(s.leftThisWeek)}
                  </span>
                  <span className="text-2xl font-medium tracking-tight text-zinc-500 sm:text-3xl">
                    / {money(s.currentWeek.allowance)}
                  </span>
                </p>
                <p className="mt-3 text-sm text-zinc-400 tabular-nums">
                  {t('dashboard.weekSpent', { spent: money(s.currentWeek.spent) })}
                </p>
                {s.fullWeekAllowance !== null && (
                  <p className="mt-1 text-xs text-zinc-500 tabular-nums">
                    <T k="dashboard.fullWeekAllowance" values={{ amount: money(s.fullWeekAllowance) }} components={{ hl: <span className="text-zinc-300" /> }} />
                  </p>
                )}
              </>
            ) : s.weeklyAllowance === null ? (
              <>
                <p className="text-sm text-zinc-400">{t('common.currentWeeklyAllowance')}</p>
                <p className="mt-2 text-3xl font-semibold tracking-tight text-zinc-100">{t('dashboard.periodEnded')}</p>
                <p className="mt-2 text-sm text-zinc-500">
                  <T
                    k="dashboard.periodEndedText"
                    values={{ date: formatISODate(toISODate(s.period.endDay)), amount: money(s.remainingBudget) }}
                    components={{ hl: <span className="text-zinc-300" /> }}
                  />
                </p>
              </>
            ) : (
              <>
                <p className="text-sm text-zinc-400">{t('common.currentWeeklyAllowance')}</p>
                <p className={cx('mt-2 text-5xl font-semibold tracking-tight tabular-nums sm:text-6xl', s.weeklyAllowance < 0 ? 'text-rose-300' : 'text-emerald-300')}>
                  {money(s.weeklyAllowance)}
                </p>
                {s.phase === 'not-started' && <p className="mt-2 text-xs text-sky-300/80">{t('dashboard.startsOn', { date: formatISODate(toISODate(s.period.startDay)) })}</p>}
              </>
            )}
            {s.isOverBudget && (
              <p className="mt-4 flex items-center gap-2 rounded-xl bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
                <AlertTriangle size={15} /> {t('dashboard.overBudget', { amount: money(-s.remainingBudget) })}
              </p>
            )}
          </div>

          <div className="grid content-start gap-3 rounded-2xl border border-white/[0.06] bg-black/20 p-4">
            {s.currentWeek ? (
              <>
                <div className="flex items-center justify-between text-xs text-zinc-500">
                  <span className="flex items-center gap-1.5">
                    <CalendarRange size={13} /> {t('common.weekNumber', { n: s.currentWeek.number })}
                  </span>
                  <span>{formatRange(s.currentWeek.startDay, s.currentWeek.endDay)}</span>
                </div>
                <ProgressBar
                  value={weekUsagePercent}
                  tone={s.currentWeek.remaining < 0 ? 'rose' : weekUsagePercent > weekElapsedPercent + 10 ? 'amber' : 'emerald'}
                  marker={weekElapsedPercent}
                  label={t('dashboard.weekUsage', { percent: formatPercent(weekUsagePercent) })}
                />
                <div className="flex items-center justify-between text-xs text-zinc-500 tabular-nums">
                  <span>{t('dashboard.weekUsage', { percent: formatPercent(weekUsagePercent) })}</span>
                  <span>{t('dashboard.daysLeftInWeek', { count: daysLeftInWeek })}</span>
                </div>
              </>
            ) : (
              <p className="text-sm text-zinc-500">{t('dashboard.noActiveWeek')}</p>
            )}
            {s.planDiff.completedWeeks > 0 && (
              <div className="border-t border-white/[0.06] pt-3">
                <MiniRow
                  label={t('dashboard.planDiff')}
                  value={formatMoney(s.planDiff.completed, c, { signed: true })}
                  tone={s.planDiff.completed < -0.005 ? 'rose' : 'emerald'}
                />
                <p className="mt-1 text-[11px] text-zinc-600">
                  {t(s.planDiff.completed < -0.005 ? 'dashboard.planDiffOver' : s.planDiff.completed > 0.005 ? 'dashboard.planDiffUnder' : 'dashboard.planDiffExact', {
                    count: s.planDiff.completedWeeks,
                  })}
                </p>
              </div>
            )}
            {s.plannedTotal > 0 && s.projectedWeeklyAllowance !== null && (
              <div className="border-t border-white/[0.06] pt-3">
                <MiniRow label={t('dashboard.projectedWeekly')} value={money(s.projectedWeeklyAllowance)} tone={s.projectedWeeklyAllowance < 0 ? 'rose' : undefined} />
                <p className="mt-1 text-[11px] text-zinc-600">{t('dashboard.plannedNotDeducted', { amount: money(s.plannedTotal) })}</p>
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* --- Finansal tablo: 8 temel kalem; tıklanınca hesap dökümü açılır --- */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat id="income" onOpen={setBreakdown} label={t('dashboard.stats.expectedIncome')} value={money(s.income.total)} />
        <Stat id="obligations" onOpen={setBreakdown} label={t('dashboard.stats.obligations')} value={money(s.obligationsTotal)} tone="muted" />
        <Stat id="afterObligations" onOpen={setBreakdown} label={t('dashboard.stats.afterObligations')} value={money(s.discretionaryTotal)} />
        <Stat
          id="savings"
          onOpen={setBreakdown}
          label={t('dashboard.stats.savingsTarget')}
          value={
            <>
              {money(s.savings.achieved)}
              <span className="text-sm font-normal text-zinc-500 sm:text-base"> / {money(s.savingsTarget)}</span>
            </>
          }
          title={`${money(s.savings.achieved)} / ${money(s.savingsTarget)}`}
        />
        <Stat id="variableBudget" onOpen={setBreakdown} label={t('dashboard.stats.variableBudget')} value={money(s.variableBudget)} tone={s.variableBudget < 0 ? 'rose' : undefined} />
        <Stat id="totalSpent" onOpen={setBreakdown} label={t('dashboard.stats.totalSpent')} value={money(s.totalSpent)} />
        <Stat id="remainingBudget" onOpen={setBreakdown} label={t('dashboard.stats.remainingBudget')} value={money(s.remainingBudget)} tone={s.remainingBudget < 0 ? 'rose' : 'emerald'} />
        <Stat id="creditCard" onOpen={setBreakdown} label={t('dashboard.stats.creditCard')} value={money(s.creditCardOutstanding)} tone="muted" />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="flex flex-col">
          <CardHeader
            title={t('dashboard.whereMoney')}
            subtitle={t('dashboard.whereMoneySubtitle')}
            action={
              <Button size="sm" variant="ghost" onClick={() => navigate('plan')}>
                {t('common.edit')} <ArrowRight size={13} />
              </Button>
            }
          />
          <div className="flex flex-1 flex-col justify-center p-5">
            <IncomeDistributionDonut summary={s} currency={c} />
          </div>
        </Card>
        <Card>
          <CardHeader
            title={t('dashboard.progress')}
            subtitle={t('dashboard.progressSubtitle', { elapsed: formatWeeks(s.elapsedWeeks), total: formatWeeks(s.totalWeeksExact), remaining: formatWeeks(s.remainingWeeks) })}
          />
          <div className="space-y-5 p-5">
            <div>
              <div className="mb-2 flex items-baseline justify-between text-sm">
                <span className="text-zinc-300">{t('dashboard.budgetUsage')}</span>
                <span className="tabular-nums text-zinc-400">{formatPercent(s.budgetUsagePercent, 1)}</span>
              </div>
              <ProgressBar value={s.budgetUsagePercent} tone={spendTone} marker={s.timeElapsedPercent} label={t('dashboard.budgetUsage')} />
              <p className="mt-2 text-xs text-zinc-500">
                {t('dashboard.budgetUsageDetail', { percent: formatPercent(s.timeElapsedPercent) })}
              </p>
            </div>
            <div>
              <div className="mb-2 flex items-baseline justify-between text-sm">
                <span className="text-zinc-300">{t('dashboard.savingsProgress')}</span>
                <span className="tabular-nums text-zinc-400">{formatPercent(s.savings.percent, 1)}</span>
              </div>
              <ProgressBar value={s.savings.percent} tone="sky" label={t('dashboard.savingsProgress')} />
              <p className="mt-2 text-xs text-zinc-500">
                {t('dashboard.savingsProgressDetail', { projected: money(s.savings.projected) })}
              </p>
            </div>
          </div>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title={t('dashboard.categories')} subtitle={t('dashboard.categoriesSubtitle')} />
          <div className="space-y-3 p-5">
            {categoryRows.length === 0 ? (
              <p className="text-sm text-zinc-500">{t('dashboard.noExpensesShort')}</p>
            ) : (
              categoryRows.map(({ cat, total }) => (
                <div key={cat.id}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-zinc-400">{t(`categories.${cat.id}`)}</span>
                    <span className="tabular-nums text-zinc-300">{money(total)}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/[0.05]">
                    <div className={cx('h-full rounded-full', cat.bar)} style={{ width: `${maxCat ? (total / maxCat) * 100 : 0}%` }} />
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
        <Card>
          <CardHeader
            title={t('dashboard.recent')}
            action={
              <Button size="sm" variant="ghost" onClick={() => navigate('expenses')}>
                {t('dashboard.seeAll')} <ArrowRight size={13} />
              </Button>
            }
          />
          {recent.length === 0 ? (
            <EmptyState icon={<Receipt size={20} />} title={t('dashboard.emptyTitle')} description={t('dashboard.emptyDescription')} />
          ) : (
            <ul className="divide-y divide-white/[0.05] px-2 pb-2 pt-3">
              {recent.map((e) => (
                <li key={e.id} className="flex items-center gap-3 px-3 py-2.5">
                  <CategoryIcon category={e.category} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-zinc-100">{e.name}</p>
                    <p className="text-xs text-zinc-500">
                      {formatISODate(e.date)} · {t(`categories.${e.category}`)}
                      {e.installments && ` · ${t('expenses.installmentBadge')}`}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm tabular-nums text-zinc-100">{formatMoney(e.amount, c, { precision: 'auto' })}</p>
                    {e.installments && (
                      <p className="text-[11px] tabular-nums text-zinc-500">
                        {t('expenses.installmentLine', { count: e.installments.count, amount: formatMoney(e.installments.each, c, { precision: 'auto' }) })}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Modal open={breakdown !== null} onClose={() => setBreakdown(null)} title={breakdown ? t(STAT_LABELS[breakdown]) : ''}>
        {breakdown && <StatBreakdown id={breakdown} summary={s} data={data} />}
      </Modal>

      <ExpenseForm
        open={adding}
        onClose={() => setAdding(false)}
        onSubmit={addExpense}
        title={t('common.addExpense')}
        currency={c}
        today={today}
        periodStart={toISODate(s.period.startDay)}
        periodEnd={toISODate(s.period.endDay)}
        fixed={data.fixed}
        debts={data.debts}
        onSubmitInstallment={addDebt}
      />
    </div>
  );
}

const STAT_LABELS = {
  income: 'dashboard.stats.expectedIncome',
  obligations: 'dashboard.stats.obligations',
  afterObligations: 'dashboard.stats.afterObligations',
  savings: 'dashboard.stats.savingsTarget',
  variableBudget: 'dashboard.stats.variableBudget',
  totalSpent: 'dashboard.stats.totalSpent',
  remainingBudget: 'dashboard.stats.remainingBudget',
  creditCard: 'dashboard.stats.creditCard',
} as const satisfies Record<StatId, TranslationKey>;

function Stat({ id, onOpen, label, value, tone, title }: { id: StatId; onOpen: (id: StatId) => void; label: string; value: ReactNode; tone?: 'rose' | 'emerald' | 'muted'; title?: string }) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      onClick={() => onOpen(id)}
      aria-label={t('dashboard.stats.showBreakdown', { label })}
      className="group rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60"
    >
      <Card className="h-full p-4 transition-colors group-hover:border-white/[0.14] group-hover:bg-white/[0.02]">
        <p className="flex items-center justify-between gap-2 text-xs text-zinc-500">
          {label}
          <ChevronRight size={13} className="shrink-0 text-zinc-600 transition-colors group-hover:text-zinc-400" />
        </p>
        <p title={title} className={cx('mt-1.5 truncate text-lg font-semibold tabular-nums sm:text-xl', tone === 'rose' ? 'text-rose-300' : tone === 'emerald' ? 'text-emerald-300' : tone === 'muted' ? 'text-zinc-300' : 'text-zinc-50')}>{value}</p>
      </Card>
    </button>
  );
}

function MiniRow({ label, value, tone }: { label: string; value: string; tone?: 'rose' | 'emerald' }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <span className="text-zinc-400">{label}</span>
      <span className={cx('font-medium tabular-nums', tone === 'rose' ? 'text-rose-300' : tone === 'emerald' ? 'text-emerald-300' : 'text-zinc-100')}>{value}</span>
    </div>
  );
}
