import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import type { BudgetSummary, WeekSummary } from '../lib/budget';
import { planForWeeklyTarget } from '../lib/budget';
import type { CurrencyCode } from '../types';
import { useBudget } from '../state/BudgetContext';
import { formatRange } from '../lib/dates';
import { formatMoney, formatWeeks, parseAmount, weeksCount } from '../lib/format';
import { T, useI18n } from '../i18n/react';
import { AmountInput } from '../components/AmountInput';
import { Badge, Card, CardHeader, Field, PageHeader, ProgressBar, cx } from '../components/ui';

const EPS = 0.005;

/** carry modunda hakkın altına "+aktarılan / −aşım payı" notu. */
function AllowanceNote({ w, money }: { w: WeekSummary; money: (v: number) => string }) {
  const { t } = useI18n();
  const parts: string[] = [];
  if (w.carriedIn > EPS) parts.push(t('weekly.carriedIn', { amount: money(w.carriedIn) }));
  if (w.overrunShare > EPS) parts.push(t('weekly.overrunShare', { amount: money(w.overrunShare) }));
  if (!parts.length) return null;
  return <span className="block text-[11px] text-zinc-500">{parts.join(' · ')}</span>;
}

/** Birikimli fark yalnızca biten haftalar için kesindir. */
function DiffCell({ w, money }: { w: WeekSummary; money: (v: number) => string }) {
  const { t } = useI18n();
  if (!w.isPast) return <span className="text-zinc-600">{w.isCurrent ? t('weekly.whenWeekEnds') : '—'}</span>;
  return (
    <span className={w.cumulativeDiff < -EPS ? 'text-rose-300' : 'text-emerald-300'}>
      {money(w.cumulativeDiff)}
    </span>
  );
}

function signedMoney(v: number, c: CurrencyCode) {
  return formatMoney(v, c, { signed: true });
}

function TargetCalculator({ s, currency }: { s: BudgetSummary; currency: CurrencyCode }) {
  const { t } = useI18n();
  const [text, setText] = useState('');
  const money = (v: number) => formatMoney(v, currency);
  const target = text.trim() === '' ? null : parseAmount(text);
  const result = target === null ? null : planForWeeklyTarget(s, target);
  const unavailable = !s.currentWeek || s.remainingDays - s.currentWeek.days <= 0;

  return (
    <Card>
      <CardHeader
        title={t('weekly.target.title')}
        subtitle={t('weekly.target.subtitle')}
      />
      <div className="grid gap-5 p-5 sm:grid-cols-[minmax(0,14rem)_1fr]">
        <Field label={t('weekly.target.label')} htmlFor="weekly-target">
          <AmountInput id="weekly-target" value={text} onChange={setText} currency={currency} placeholder={t('weekly.target.placeholder')} invalid={text.trim() !== '' && target === null} />
        </Field>
        <div className="text-sm" aria-live="polite">
          {unavailable ? (
            <p className="text-zinc-500">{t('weekly.target.unavailable')}</p>
          ) : !result ? (
            <p className="text-zinc-500">
              <T
                k="weekly.target.maxHint"
                values={{ amount: money(planForWeeklyTarget(s, 0)?.maxWeeklyTarget ?? 0) }}
                components={{ hl: <span className="tabular-nums text-zinc-300" /> }}
              />
            </p>
          ) : result.feasible ? (
            <div className="space-y-1.5">
              <p className="text-zinc-300">
                <T
                  k="weekly.target.canSpend"
                  values={{ amount: money(result.canSpendThisWeek) }}
                  components={{ hl: <span className="font-semibold tabular-nums text-emerald-300" /> }}
                />
              </p>
              <p className="text-xs text-zinc-500 tabular-nums">
                {t('weekly.target.canSpendDetail', {
                  remaining: money(s.remainingBudget),
                  needed: money(result.neededAfter),
                  weeks: formatWeeks(result.daysAfter / 7),
                  count: weeksCount(result.daysAfter / 7),
                  target: money(target ?? 0),
                })}
                {s.currentWeek && t('weekly.target.thisWeekLeft', { amount: money(s.currentWeek.remaining) })}
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <p className="text-rose-200">{t('weekly.target.infeasible', { amount: money(-result.canSpendThisWeek) })}</p>
              <p className="text-xs text-zinc-500 tabular-nums">{t('weekly.target.infeasibleDetail', { amount: money(result.maxWeeklyTarget) })}</p>
            </div>
          )}
          {s.surplusMode === 'carry' && !unavailable && (
            <p className="mt-3 text-[11px] text-zinc-600">{t('weekly.target.carryNote')}</p>
          )}
        </div>
      </div>
    </Card>
  );
}

function StatusBadge({ w }: { w: WeekSummary }) {
  const { t } = useI18n();
  if (w.status === 'upcoming')
    return (
      <Badge className="bg-white/[0.05] text-zinc-400">
        <Clock size={11} /> {t('weekly.status.upcoming')}
      </Badge>
    );
  if (w.status === 'over')
    return (
      <Badge className="bg-rose-500/15 text-rose-300">
        <XCircle size={11} /> {w.isCurrent ? t('weekly.status.overCurrent') : t('weekly.status.over')}
      </Badge>
    );
  return (
    <Badge className="bg-emerald-500/15 text-emerald-300">
      <CheckCircle2 size={11} /> {w.isCurrent ? t('weekly.status.withinCurrent') : t('weekly.status.within')}
    </Badge>
  );
}

export function WeeklyPage() {
  const { data, summary: s } = useBudget();
  const { t } = useI18n();
  const c = data.settings.currency;
  const money = (v: number) => formatMoney(v, c);
  const [showFuture, setShowFuture] = useState(false);
  const currentRef = useRef<HTMLTableRowElement>(null);

  const past = s.weeks.filter((w) => w.isPast);
  const within = past.filter((w) => w.status === 'within').length;
  const visible = s.weeks.filter((w) => showFuture || !(w.status === 'upcoming' && w.expenseCount === 0) || w.isCurrent);

  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: 'nearest' });
  }, []);

  return (
    <div>
      <PageHeader
        title={t('weekly.title')}
        description={s.surplusMode === 'carry' ? t('weekly.descriptionCarry') : t('weekly.descriptionDistribute')}
        action={<Badge className="bg-white/[0.05] text-zinc-300">{t(`surplusMode.${s.surplusMode}`)}</Badge>}
      />

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Card className="p-4">
          <p className="text-xs text-zinc-500">{t('weekly.thisWeekAllowance')}</p>
          <p className="mt-1.5 text-xl font-semibold tabular-nums text-zinc-50">{s.currentWeek ? money(s.currentWeek.allowance) : '—'}</p>
          {s.currentWeek && <AllowanceNote w={s.currentWeek} money={money} />}
        </Card>
        <Card className="p-4">
          <p className="text-xs text-zinc-500">{t('weekly.spentThisWeek')}</p>
          <p className="mt-1.5 text-xl font-semibold tabular-nums text-zinc-50">{s.currentWeek ? money(s.currentWeek.spent) : '—'}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-zinc-500">{t('weekly.leftThisWeek')}</p>
          <p className={cx('mt-1.5 text-xl font-semibold tabular-nums', (s.currentWeek?.remaining ?? 0) < 0 ? 'text-rose-300' : 'text-emerald-300')}>
            {s.currentWeek ? money(s.currentWeek.remaining) : '—'}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-zinc-500">{t('weekly.planDiff')}</p>
          <p className={cx('mt-1.5 text-xl font-semibold tabular-nums', s.planDiff.completed < -EPS ? 'text-rose-300' : 'text-emerald-300')}>
            {s.planDiff.completedWeeks ? signedMoney(s.planDiff.completed, c) : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-zinc-600">{s.planDiff.completedWeeks ? t('weekly.completedWeeks', { count: s.planDiff.completedWeeks }) : t('weekly.noCompletedWeeks')}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-zinc-500">{t('weekly.weeksWithinBudget')}</p>
          <p className="mt-1.5 text-xl font-semibold tabular-nums text-zinc-50">
            {within} <span className="text-sm font-normal text-zinc-500">/ {past.length}</span>
          </p>
        </Card>
      </div>

      <div className="mb-5">
        <TargetCalculator s={s} currency={c} />
      </div>

      <Card>
        <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
          <p className="text-sm text-zinc-400">{t('weekly.periodWeeks', { count: s.period.totalWeeks })}</p>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-400">
            <input type="checkbox" checked={showFuture} onChange={(e) => setShowFuture(e.target.checked)} className="accent-emerald-500" />
            {t('weekly.showFuture')}
          </label>
        </div>

        {/* Masaüstü tablo */}
        <div className="hidden max-h-[65vh] overflow-auto md:block">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface text-left text-xs text-zinc-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">{t('weekly.columns.week')}</th>
                <th className="px-4 py-2.5 font-medium">{t('weekly.columns.date')}</th>
                <th className="px-4 py-2.5 text-right font-medium">{t('weekly.columns.allowance')}</th>
                <th className="px-4 py-2.5 text-right font-medium">{t('weekly.columns.spent')}</th>
                <th className="px-4 py-2.5 text-right font-medium">{t('weekly.columns.remaining')}</th>
                <th className="px-4 py-2.5 text-right font-medium" title={t('weekly.columns.cumulativeTitle')}>
                  {t('weekly.columns.cumulative')}
                </th>
                <th className="w-32 px-4 py-2.5 font-medium">{t('weekly.columns.usage')}</th>
                <th className="px-4 py-2.5 font-medium">{t('weekly.columns.status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {visible.map((w) => (
                <tr key={w.index} ref={w.isCurrent ? currentRef : undefined} className={cx(w.isCurrent && 'bg-emerald-500/[0.05]', w.status === 'upcoming' && 'text-zinc-500')}>
                  <td className="px-4 py-2.5 tabular-nums">
                    {w.number}
                    {w.isCurrent && <span className="ml-2 text-[11px] text-emerald-300">{t('weekly.thisWeek')}</span>}
                  </td>
                  <td className="px-4 py-2.5 text-zinc-400">
                    {formatRange(w.startDay, w.endDay)}
                    {w.days < 7 && <span className="ml-1.5 text-[11px] text-zinc-600">{t('weekly.days', { count: w.days })}</span>}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {money(w.allowance)}
                    <AllowanceNote w={w} money={money} />
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{money(w.spent)}</td>
                  <td className={cx('px-4 py-2.5 text-right tabular-nums', w.remaining < 0 ? 'text-rose-300' : w.status !== 'upcoming' && 'text-emerald-300')}>{money(w.remaining)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    <DiffCell w={w} money={(v) => signedMoney(v, c)} />
                  </td>
                  <td className="px-4 py-2.5">
                    <ProgressBar value={w.allowance > 0 ? (w.spent / w.allowance) * 100 : w.spent > 0 ? 100 : 0} tone={w.remaining < 0 ? 'rose' : 'emerald'} label={t('weekly.weekUsage', { n: w.number })} />
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge w={w} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobil kartlar */}
        <ul className="divide-y divide-white/[0.05] md:hidden">
          {visible.map((w) => (
            <li key={w.index} className={cx('px-4 py-3', w.isCurrent && 'bg-emerald-500/[0.05]')}>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm text-zinc-200">
                  {t('common.weekNumber', { n: w.number })}{' '}
                  <span className="text-xs text-zinc-500">
                    · {formatRange(w.startDay, w.endDay)}
                    {w.days < 7 && ` ${t('weekly.days', { count: w.days })}`}
                  </span>
                </p>
                <StatusBadge w={w} />
              </div>
              <div className="grid grid-cols-4 gap-2 text-xs">
                <div>
                  <p className="text-zinc-500">{t('weekly.columns.allowance')}</p>
                  <p className="tabular-nums text-zinc-200">{money(w.allowance)}</p>
                  <AllowanceNote w={w} money={money} />
                </div>
                <div>
                  <p className="text-zinc-500">{t('weekly.columns.spent')}</p>
                  <p className="tabular-nums text-zinc-200">{money(w.spent)}</p>
                </div>
                <div>
                  <p className="text-zinc-500">{t('weekly.columns.remaining')}</p>
                  <p className={cx('tabular-nums', w.remaining < 0 ? 'text-rose-300' : 'text-emerald-300')}>{money(w.remaining)}</p>
                </div>
                <div>
                  <p className="text-zinc-500">{t('weekly.columns.cumulativeShort')}</p>
                  <p className="tabular-nums">
                    <DiffCell w={w} money={(v) => signedMoney(v, c)} />
                  </p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
