import { useState } from 'react';
import { CalendarCheck, CheckCircle2, Pencil, Plus, Trash2 } from 'lucide-react';
import type { PlannedExpense } from '../types';
import { useBudget } from '../state/BudgetContext';
import { getPlannedImpact, plannedFirstInstallment, previewPlannedAllowance } from '../lib/budget';
import { formatISODate, toISODate } from '../lib/dates';
import { formatMoney } from '../lib/format';
import { useI18n } from '../i18n/react';
import { CategoryIcon } from '../components/CategoryIcon';
import { ExpenseForm, PlannedForm } from '../components/forms';
import { Button, Card, ConfirmDialog, EmptyState, IconButton, PageHeader, cx } from '../components/ui';

export function PlannedPage() {
  const { data, summary: s, today, addPlanned, updatePlanned, deletePlanned, convertPlanned, convertPlannedToDebt } = useBudget();
  const { t } = useI18n();
  const c = data.settings.currency;
  const money = (v: number) => formatMoney(v, c);
  const [editing, setEditing] = useState<PlannedExpense | 'new' | null>(null);
  const [deleting, setDeleting] = useState<PlannedExpense | null>(null);
  const [converting, setConverting] = useState<PlannedExpense | null>(null);

  const list = [...data.planned].sort((a, b) => (a.targetDate ?? '9999').localeCompare(b.targetDate ?? '9999') || b.amount - a.amount);
  const diff = s.weeklyAllowance !== null && s.projectedWeeklyAllowance !== null ? s.projectedWeeklyAllowance - s.weeklyAllowance : null;

  return (
    <div>
      <PageHeader
        title={t('planned.title')}
        description={t('planned.description')}
        action={
          <Button variant="primary" onClick={() => setEditing('new')}>
            <Plus size={16} /> {t('planned.add')}
          </Button>
        }
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-zinc-500">{t('planned.total')}</p>
          <p className="mt-1.5 text-xl font-semibold tabular-nums text-zinc-50">{money(s.plannedTotal)}</p>
          <p className="mt-0.5 text-[11px] text-zinc-600">
            {t('planned.count', { count: data.planned.length })}
            {Math.abs(s.plannedInPeriod - s.plannedTotal) > 0.005 && ` · ${t('planned.inPeriod', { amount: money(s.plannedInPeriod) })}`}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-zinc-500">{t('planned.currentWeekly')}</p>
          <p className="mt-1.5 text-xl font-semibold tabular-nums text-emerald-300">{s.weeklyAllowance === null ? '—' : money(s.weeklyAllowance)}</p>
          <p className="mt-0.5 text-[11px] text-zinc-600">{t('planned.onlyRealExpenses')}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-zinc-500">{t('planned.projected')}</p>
          <p className={cx('mt-1.5 text-xl font-semibold tabular-nums', (s.projectedWeeklyAllowance ?? 0) < 0 ? 'text-rose-300' : 'text-zinc-50')}>
            {s.projectedWeeklyAllowance === null ? '—' : money(s.projectedWeeklyAllowance)}
          </p>
          <p className="mt-0.5 text-[11px] text-zinc-600">{diff !== null && diff !== 0 ? t('planned.lessPerWeek', { amount: money(-diff) }) : t('planned.noDifference')}</p>
        </Card>
      </div>

      <Card>
        {list.length === 0 ? (
          <EmptyState
            icon={<CalendarCheck size={20} />}
            title={t('planned.emptyTitle')}
            description={t('planned.emptyDescription')}
            action={
              <Button variant="primary" onClick={() => setEditing('new')}>
                <Plus size={16} /> {t('planned.add')}
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-white/[0.05]">
            {list.map((p) => {
              const impact = p.installments ? getPlannedImpact(p, s.period) : null;
              const first = p.installments ? plannedFirstInstallment(p) : null;
              return (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap">
                <CategoryIcon category={p.category} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-zinc-100">{p.name}</p>
                  <p className="truncate text-xs text-zinc-500">
                    {p.targetDate ? formatISODate(p.targetDate) : t('planned.noDate')} · {t(`categories.${p.category}`)}
                    {p.note && ` · ${p.note}`}
                  </p>
                  {impact && p.installments && (
                    <p className="truncate text-xs text-zinc-500">
                      <span className="mr-1.5 rounded bg-white/[0.06] px-1.5 py-px text-[10px] font-medium text-zinc-300">{t('planned.installmentBadge')}</span>
                      {t('planned.installmentLine', { count: p.installments, amount: formatMoney(impact.perInstallment, c, { precision: 'auto' }) })}
                      {first && ` · ${t('planned.firstInstallment', { date: formatISODate(first) })}`}
                      {impact.installmentsInPeriod < p.installments && ` · ${t('planned.installmentsInPeriod', { count: impact.installmentsInPeriod, total: p.installments })}`}
                    </p>
                  )}
                </div>
                <span className="text-sm font-medium tabular-nums text-zinc-100">{formatMoney(p.amount, c, { precision: 'auto' })}</span>
                <div className="flex w-full items-center justify-end gap-1 sm:w-auto">
                  <Button size="sm" onClick={() => setConverting(p)}>
                    <CheckCircle2 size={13} /> {t('planned.markDone')}
                  </Button>
                  <IconButton label={t('common.edit')} onClick={() => setEditing(p)}>
                    <Pencil size={14} />
                  </IconButton>
                  <IconButton label={t('common.delete')} onClick={() => setDeleting(p)} className="hover:text-rose-300">
                    <Trash2 size={14} />
                  </IconButton>
                </div>
              </li>
              );
            })}
          </ul>
        )}
      </Card>

      <PlannedForm
        open={editing !== null}
        onClose={() => setEditing(null)}
        onSubmit={(input) => (editing && editing !== 'new' ? updatePlanned(editing.id, input) : addPlanned(input))}
        title={editing && editing !== 'new' ? t('planned.editTitle') : t('planned.addTitle')}
        initial={editing && editing !== 'new' ? editing : undefined}
        currency={c}
        previewAllowance={(input) => previewPlannedAllowance(data, today, input, editing && editing !== 'new' ? editing.id : undefined)}
      />
      <ExpenseForm
        open={converting !== null}
        onClose={() => setConverting(null)}
        onSubmit={(input) => converting && convertPlanned(converting.id, input)}
        onSubmitInstallment={(input) => converting && convertPlannedToDebt(converting.id, input)}
        initialInstallments={converting?.installments ?? 0}
        title={t('planned.convertTitle')}
        submitLabel={t('planned.convertSubmit')}
        initial={converting ? { name: converting.name, amount: converting.amount, category: converting.category, note: converting.note, date: converting.targetDate && converting.targetDate <= today ? converting.targetDate : today } : undefined}
        currency={c}
        today={today}
        periodStart={toISODate(s.period.startDay)}
        periodEnd={toISODate(s.period.endDay)}
        fixed={data.fixed}
        debts={data.debts}
      />
      <ConfirmDialog
        open={deleting !== null}
        title={t('planned.deleteTitle')}
        message={t('planned.deleteMessage', { name: deleting?.name ?? '' })}
        confirmLabel={t('common.delete')}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) deletePlanned(deleting.id);
          setDeleting(null);
        }}
      />
    </div>
  );
}
