import { useState } from 'react';
import { AlertTriangle, ArrowRight, CalendarRange, Plus, Receipt } from 'lucide-react';
import { useBudget } from '../state/BudgetContext';
import { getCategoryTotals, isDateInPeriod } from '../lib/budget';
import { CATEGORIES, getCategory } from '../lib/categories';
import { formatDayLong, formatISODate, formatRange, parseISODate, toISODate } from '../lib/dates';
import { formatMoney, formatPercent, formatWeeks } from '../lib/format';
import { CategoryIcon } from '../components/CategoryIcon';
import { ExpenseForm } from '../components/forms';
import { BudgetFlow, IncomeDistributionBar } from '../components/plan-sections';
import { Button, Card, CardHeader, EmptyState, ProgressBar, cx } from '../components/ui';
import type { Route } from '../App';

export function DashboardPage({ navigate }: { navigate: (r: Route) => void }) {
  const { data, summary: s, today, addExpense } = useBudget();
  const [adding, setAdding] = useState(false);
  const c = data.settings.currency;
  const money = (v: number) => formatMoney(v, c);

  const inPeriod = data.expenses.filter((e) => isDateInPeriod(e.date, s.period));
  const recent = [...inPeriod].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)).slice(0, 5);
  const byCategory = getCategoryTotals(inPeriod);
  const categoryRows = CATEGORIES.map((cat) => ({ cat, total: byCategory.get(cat.id) ?? 0 }))
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total);
  const maxCat = categoryRows[0]?.total ?? 0;

  const spendTone = s.budgetUsagePercent > 100 ? 'rose' : s.budgetUsagePercent > s.timeElapsedPercent + 10 ? 'amber' : 'emerald';

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wider text-zinc-500">{formatDayLong(parseISODate(today) ?? 0)}</p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-zinc-50 sm:text-2xl">Genel bakış</h1>
        </div>
        <Button variant="primary" onClick={() => setAdding(true)}>
          <Plus size={16} /> Harcama ekle
        </Button>
      </header>

      {/* --- Öne çıkan metrik --- */}
      <Card className="relative overflow-hidden">
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-emerald-500/10 blur-3xl" />
        <div className="relative grid gap-6 p-5 sm:p-7 md:grid-cols-[1.3fr_1fr]">
          <div>
            <p className="text-sm text-zinc-400">Güncel haftalık harcama hakkı</p>
            {s.weeklyAllowance === null ? (
              <>
                <p className="mt-2 text-3xl font-semibold tracking-tight text-zinc-100">Dönem tamamlandı</p>
                <p className="mt-2 text-sm text-zinc-500">
                  Bütçe dönemi {formatISODate(toISODate(s.period.endDay))} tarihinde sona erdi. Kalan bütçe: <span className="text-zinc-300">{money(s.remainingBudget)}</span>. Yeni bir dönem için Bütçe Planı’ndan başlangıç tarihini güncelleyin.
                </p>
              </>
            ) : (
              <>
                <p className={cx('mt-2 text-5xl font-semibold tracking-tight tabular-nums sm:text-6xl', s.weeklyAllowance < 0 ? 'text-rose-300' : 'text-emerald-300')}>
                  {money(s.weeklyAllowance)}
                </p>
                <p className="mt-3 text-sm text-zinc-500 tabular-nums">
                  {money(s.remainingBudget)} kalan bütçe ÷ {formatWeeks(s.remainingWeeks)} hafta (bu hafta dahil)
                </p>
                {s.phase === 'not-started' && <p className="mt-2 text-xs text-sky-300/80">Dönem {formatISODate(toISODate(s.period.startDay))} tarihinde başlıyor.</p>}
              </>
            )}
            {s.isOverBudget && (
              <p className="mt-4 flex items-center gap-2 rounded-xl bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
                <AlertTriangle size={15} /> Harcama bütçesi {money(-s.remainingBudget)} aşıldı; aşım birikiminizden düşüyor.
              </p>
            )}
          </div>

          <div className="grid content-start gap-3 rounded-2xl border border-white/[0.06] bg-black/20 p-4">
            {s.currentWeek ? (
              <>
                <div className="flex items-center justify-between text-xs text-zinc-500">
                  <span className="flex items-center gap-1.5">
                    <CalendarRange size={13} /> {s.currentWeek.number}. hafta
                  </span>
                  <span>{formatRange(s.currentWeek.startDay, s.currentWeek.endDay)}</span>
                </div>
                <MiniRow label="Hafta başı hakkı" value={money(s.currentWeek.allowance)} />
                <MiniRow label="Bu hafta harcanan" value={money(s.currentWeek.spent)} />
                <MiniRow
                  label="Bu hafta kalan"
                  value={money(s.currentWeek.remaining)}
                  tone={s.currentWeek.remaining < 0 ? 'rose' : 'emerald'}
                />
              </>
            ) : (
              <p className="text-sm text-zinc-500">Şu an aktif bir bütçe haftası yok.</p>
            )}
            {s.plannedTotal > 0 && s.projectedWeeklyAllowance !== null && (
              <div className="border-t border-white/[0.06] pt-3">
                <MiniRow label="Planlananlar dahil haftalık" value={money(s.projectedWeeklyAllowance)} tone={s.projectedWeeklyAllowance < 0 ? 'rose' : undefined} />
                <p className="mt-1 text-[11px] text-zinc-600">{money(s.plannedTotal)} planlanan harcama henüz düşülmedi.</p>
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* --- Finansal tablo: 8 temel kalem --- */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Beklenen yıllık gelir" value={money(s.income.total)} hint={s.startingBalance > 0 ? `+ ${money(s.startingBalance)} başlangıç bakiyesi` : `${money(data.settings.income.monthlySalary)} × ${data.settings.income.salaryMonths} ay`} />
        <Stat label="Sabit gider + borç yükümlülüğü" value={money(s.obligationsTotal)} hint={`Sabit ${money(s.fixedTotal)} · borç ${money(s.debtTotal)}`} tone="muted" />
        <Stat label="Yükümlülükler sonrası kalan" value={money(s.discretionaryTotal)} hint="Gelir − sabit gider − borç" />
        <Stat label="Birikim hedefi" value={money(s.savingsTarget)} hint={`Şu ana kadar ${money(s.savings.achieved)}`} />
        <Stat label="Değişken harcama bütçesi" value={money(s.variableBudget)} hint="Kalan − birikim hedefi" tone={s.variableBudget < 0 ? 'rose' : undefined} />
        <Stat label="Gerçekleşen harcama" value={money(s.totalSpent)} hint={`${inPeriod.length} işlem`} />
        <Stat label="Kalan harcama bütçesi" value={money(s.remainingBudget)} tone={s.remainingBudget < 0 ? 'rose' : 'emerald'} />
        <Stat
          label="Kredi kartı borcu"
          value={money(s.creditCardOutstanding)}
          hint={s.creditCardCount ? `${s.creditCardCount} taksit planı · ödemeler borçlara dahil` : 'Kayıtlı kart borcu yok'}
          tone="muted"
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <CardHeader title="Maaşınız nereye gidiyor?" subtitle="Tüm tutarlar gelir ve gider kayıtlarınızdan hesaplanır." action={<Button size="sm" variant="ghost" onClick={() => navigate('plan')}>Düzenle <ArrowRight size={13} /></Button>} />
          <div className="space-y-5 p-5">
            <IncomeDistributionBar summary={s} currency={c} />
            <BudgetFlow summary={s} currency={c} />
          </div>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader title="İlerleme" subtitle={`${formatWeeks(s.elapsedWeeks)} / ${formatWeeks(s.totalWeeksExact)} hafta geçti · ${formatWeeks(s.remainingWeeks)} hafta kaldı`} />
            <div className="space-y-5 p-5">
              <div>
                <div className="mb-2 flex items-baseline justify-between text-sm">
                  <span className="text-zinc-300">Harcama bütçesi kullanımı</span>
                  <span className="tabular-nums text-zinc-400">{formatPercent(s.budgetUsagePercent, 1)}</span>
                </div>
                <ProgressBar value={s.budgetUsagePercent} tone={spendTone} marker={s.timeElapsedPercent} label="Harcama bütçesi kullanımı" />
                <p className="mt-2 text-xs text-zinc-500">
                  {money(s.totalSpent)} / {money(s.variableBudget)} · çizgi: geçen süre ({formatPercent(s.timeElapsedPercent)})
                </p>
              </div>
              <div>
                <div className="mb-2 flex items-baseline justify-between text-sm">
                  <span className="text-zinc-300">Birikim ilerlemesi</span>
                  <span className="tabular-nums text-zinc-400">{formatPercent(s.savings.percent, 1)}</span>
                </div>
                <ProgressBar value={s.savings.percent} tone="sky" label="Birikim ilerlemesi" />
                <p className="mt-2 text-xs text-zinc-500">
                  {money(s.savings.achieved)} biriktirildi · yıl sonu tahmini {money(s.savings.projected)}
                </p>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Kategoriler" subtitle="Dönem içi harcamalar" />
            <div className="space-y-3 p-5">
              {categoryRows.length === 0 ? (
                <p className="text-sm text-zinc-500">Henüz harcama yok.</p>
              ) : (
                categoryRows.map(({ cat, total }) => (
                  <div key={cat.id}>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="text-zinc-400">{cat.label}</span>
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
        </div>
      </div>

      <Card>
        <CardHeader title="Son harcamalar" action={<Button size="sm" variant="ghost" onClick={() => navigate('expenses')}>Tümü <ArrowRight size={13} /></Button>} />
        {recent.length === 0 ? (
          <EmptyState icon={<Receipt size={20} />} title="Henüz harcama yok" description="İlk harcamanızı ekleyin; haftalık hakkınız anında güncellenir." />
        ) : (
          <ul className="divide-y divide-white/[0.05] px-2 pb-2 pt-3">
            {recent.map((e) => (
              <li key={e.id} className="flex items-center gap-3 px-3 py-2.5">
                <CategoryIcon category={e.category} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-zinc-100">{e.name}</p>
                  <p className="text-xs text-zinc-500">
                    {formatISODate(e.date)} · {getCategory(e.category).label}
                  </p>
                </div>
                <span className="text-sm tabular-nums text-zinc-100">{formatMoney(e.amount, c, { precision: 'auto' })}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <ExpenseForm
        open={adding}
        onClose={() => setAdding(false)}
        onSubmit={addExpense}
        title="Harcama ekle"
        currency={c}
        today={today}
        periodStart={toISODate(s.period.startDay)}
        periodEnd={toISODate(s.period.endDay)}
        fixed={data.fixed}
        debts={data.debts}
      />
    </div>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'rose' | 'emerald' | 'muted' }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-zinc-500">{label}</p>
      <p className={cx('mt-1.5 truncate text-lg font-semibold tabular-nums sm:text-xl', tone === 'rose' ? 'text-rose-300' : tone === 'emerald' ? 'text-emerald-300' : tone === 'muted' ? 'text-zinc-300' : 'text-zinc-50')}>{value}</p>
      {hint && <p className="mt-0.5 truncate text-[11px] text-zinc-600">{hint}</p>}
    </Card>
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
