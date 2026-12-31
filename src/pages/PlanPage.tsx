import { useBudget } from '../state/BudgetContext';
import { BudgetFlow, DebtSection, FixedSection, IncomeSection, MoneyField, IncomeDistributionBar } from '../components/plan-sections';
import { Callout } from '../components/forms';
import { Card, CardHeader, PageHeader } from '../components/ui';
import { formatMoney, formatWeeks } from '../lib/format';

export function PlanPage() {
  const { data, summary: s, today, updateSettings, addFixed, updateFixed, deleteFixed, addDebt, updateDebt, deleteDebt } = useBudget();
  const { settings } = data;
  const c = settings.currency;

  return (
    <div>
      <PageHeader title="Bütçe planı" description="Gelir, sabit giderler, borçlar ve birikim hedefi. Her değişiklik haftalık hakkınızı anında yeniden hesaplar." />

      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <Card>
            <CardHeader title="1. Gelir" subtitle="Net (ele geçen) gelir esas alınır." />
            <div className="p-5">
              <IncomeSection income={settings.income} onChange={(income) => updateSettings({ income })} currency={c} />
            </div>
          </Card>

          <Card>
            <CardHeader title="2. Sabit giderler" subtitle="Kira, faturalar, abonelikler — tekrarlayan veya tek seferlik." />
            <div className="p-5">
              <FixedSection items={data.fixed} period={s.period} currency={c} onAdd={addFixed} onUpdate={updateFixed} onDelete={deleteFixed} />
            </div>
          </Card>

          <Card>
            <CardHeader title="3. Borç ve taksitler" subtitle="Yalnızca bütçe dönemine düşen taksitler hesaba katılır." />
            <div className="p-5">
              <DebtSection items={data.debts} period={s.period} currency={c} today={today} onAdd={addDebt} onUpdate={updateDebt} onDelete={deleteDebt} />
            </div>
          </Card>

          <Card>
            <CardHeader title="4. Birikim ve başlangıç bakiyesi" />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <MoneyField
                id="plan-savings"
                label="Yıllık birikim hedefi"
                hint={`Kullanılabilir paranızın %${s.discretionaryTotal > 0 ? Math.round((settings.savingsTarget / s.discretionaryTotal) * 100) : 0}’i`}
                value={settings.savingsTarget}
                onChange={(n) => updateSettings({ savingsTarget: n })}
                currency={c}
              />
              <MoneyField
                id="plan-starting"
                label="Başlangıç bakiyesi"
                hint="Dönem başında gelir dışında elinizde olan para."
                value={settings.startingBalance}
                onChange={(n) => updateSettings({ startingBalance: n })}
                currency={c}
              />
            </div>
            {s.isPlanUnderfunded && (
              <div className="px-5 pb-5">
                <Callout tone="error">Geliriniz sabit giderleri, borçları ve birikim hedefini karşılamıyor ({formatMoney(s.variableBudget, c)}).</Callout>
              </div>
            )}
          </Card>
        </div>

        <aside className="space-y-5 xl:sticky xl:top-6 xl:self-start">
          <Card>
            <CardHeader title="Hesap özeti" />
            <div className="space-y-4 p-3 pt-4">
              <div className="px-2">
                <IncomeDistributionBar summary={s} currency={c} />
              </div>
              <BudgetFlow summary={s} currency={c} />
              <div className="mx-2 rounded-xl bg-emerald-500/[0.08] px-4 py-3">
                <p className="text-xs text-emerald-200/70">Güncel haftalık harcama hakkı</p>
                <p className="mt-0.5 text-2xl font-semibold tabular-nums text-emerald-300">{s.weeklyAllowance === null ? '—' : formatMoney(s.weeklyAllowance, c)}</p>
                <p className="text-xs text-zinc-500 tabular-nums">
                  {formatMoney(s.remainingBudget, c)} ÷ {formatWeeks(s.remainingWeeks)} hafta
                </p>
              </div>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
