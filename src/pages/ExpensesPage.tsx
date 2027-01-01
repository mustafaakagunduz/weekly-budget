import { useMemo, useState } from 'react';
import { Pencil, Plus, Receipt, Search, Trash2 } from 'lucide-react';
import type { CategoryId, Debt, Expense } from '../types';
import { useBudget } from '../state/BudgetContext';
import { calculateTotal, isDateInPeriod } from '../lib/budget';
import { CATEGORIES } from '../lib/categories';
import { formatISODate, toISODate } from '../lib/dates';
import { formatMoney } from '../lib/format';
import { getIntlLocale } from '../lib/locale';
import { T, useI18n } from '../i18n/react';
import { CategoryIcon } from '../components/CategoryIcon';
import { DebtForm, ExpenseForm } from '../components/forms';
import { Badge, Button, Card, ConfirmDialog, EmptyState, IconButton, Input, PageHeader, Select } from '../components/ui';

type SortKey = 'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc';

/** Listedeki satır: normal harcama ya da taksitli alışveriş (kategorili, alış tarihli borç). */
type Row =
  | { type: 'expense'; id: string; name: string; note?: string; date: string; category: CategoryId; amount: number; createdAt: string; item: Expense }
  | { type: 'installment'; id: string; name: string; note?: undefined; date: string; category: CategoryId; amount: number; createdAt: string; item: Debt };

/** Sıralama seçenekleri. Etiketler: expenses.sort.<anahtar> */
const SORTS: Record<SortKey, { cmp: (a: Row, b: Row) => number }> = {
  'date-desc': { cmp: (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt) },
  'date-asc': { cmp: (a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt) },
  'amount-desc': { cmp: (a, b) => b.amount - a.amount },
  'amount-asc': { cmp: (a, b) => a.amount - b.amount },
};

export function ExpensesPage() {
  const { data, summary, today, addExpense, updateExpense, deleteExpense, addDebt, updateDebt, deleteDebt } = useBudget();
  const { t, lang } = useI18n();
  const c = data.settings.currency;
  const [category, setCategory] = useState<CategoryId | 'all'>('all');
  const [sort, setSort] = useState<SortKey>('date-desc');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Expense | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [editingDebt, setEditingDebt] = useState<Debt | null>(null);

  const list = useMemo(() => {
    const locale = getIntlLocale(lang);
    const q = query.trim().toLocaleLowerCase(locale);
    const rows: Row[] = [
      ...data.expenses.map((e): Row => ({ type: 'expense', id: e.id, name: e.name, note: e.note, date: e.date, category: e.category, amount: e.amount, createdAt: e.createdAt, item: e })),
      ...data.debts
        .filter((d) => d.purchaseDate && d.category)
        .map((d): Row => ({
          type: 'installment',
          id: d.id,
          name: d.name,
          date: d.purchaseDate as string,
          category: d.category ?? 'other',
          amount: d.installmentAmount * d.totalInstallments,
          createdAt: d.createdAt,
          item: d,
        })),
    ];
    return rows
      .filter((e) => category === 'all' || e.category === category)
      .filter((e) => !q || e.name.toLocaleLowerCase(locale).includes(q) || e.note?.toLocaleLowerCase(locale).includes(q))
      .sort(SORTS[sort].cmp);
  }, [data.expenses, data.debts, category, sort, query, lang]);

  // Taksitler bütçeye borç olarak yansır; dönem toplamı yalnızca normal harcamaları sayar.
  const filteredTotal = calculateTotal(list.filter((e) => e.type === 'expense' && isDateInPeriod(e.date, summary.period)));
  const hasAny = data.expenses.length > 0 || data.debts.some((d) => d.purchaseDate && d.category);
  const periodStart = toISODate(summary.period.startDay);
  const periodEnd = toISODate(summary.period.endDay);

  return (
    <div>
      <PageHeader
        title={t('expenses.title')}
        description={t('expenses.description')}
        action={
          <Button variant="primary" onClick={() => setEditing('new')}>
            <Plus size={16} /> {t('common.addExpense')}
          </Button>
        }
      />

      <Card>
        <div className="grid gap-3 border-b border-white/[0.06] p-4 sm:grid-cols-[1fr_200px_210px]">
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-600" />
            <Input placeholder={t('expenses.searchPlaceholder')} value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" aria-label={t('expenses.searchLabel')} />
          </div>
          <Select value={category} onChange={(e) => setCategory(e.target.value as CategoryId | 'all')} aria-label={t('expenses.categoryFilter')}>
            <option value="all">{t('expenses.allCategories')}</option>
            {CATEGORIES.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {t(`categories.${cat.id}`)}
              </option>
            ))}
          </Select>
          <Select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label={t('expenses.sortLabel')}>
            {(Object.keys(SORTS) as SortKey[]).map((k) => (
              <option key={k} value={k}>
                {t(`expenses.sort.${k}`)}
              </option>
            ))}
          </Select>
        </div>

        {list.length === 0 ? (
          <EmptyState
            icon={<Receipt size={20} />}
            title={hasAny ? t('expenses.noMatchTitle') : t('expenses.emptyTitle')}
            description={hasAny ? t('expenses.noMatchDescription') : t('expenses.emptyDescription')}
            action={
              !hasAny && (
                <Button variant="primary" onClick={() => setEditing('new')}>
                  <Plus size={16} /> {t('expenses.addFirst')}
                </Button>
              )
            }
          />
        ) : (
          <ul className="divide-y divide-white/[0.05]">
            {list.map((e) => {
              const inst = e.type === 'installment';
              const outside = !inst && !isDateInPeriod(e.date, summary.period);
              const future = !inst && e.date > today;
              return (
                <li key={`${e.type}:${e.id}`} className="group flex items-center gap-3 px-4 py-3">
                  <CategoryIcon category={e.category} />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm text-zinc-100">
                      <span className="truncate">{e.name}</span>
                      {outside && <Badge className="bg-zinc-500/15 text-zinc-400">{t('expenses.outsidePeriod')}</Badge>}
                      {!outside && future && <Badge className="bg-sky-500/15 text-sky-300">{t('expenses.future')}</Badge>}
                      {inst && <Badge className="bg-amber-500/15 text-amber-300">{t('expenses.installmentBadge')}</Badge>}
                    </p>
                    <p className="truncate text-xs text-zinc-500">
                      {formatISODate(e.date)} · {t(`categories.${e.category}`)}
                      {e.note && ` · ${e.note}`}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className={`text-sm font-medium tabular-nums ${outside ? 'text-zinc-500 line-through' : 'text-zinc-100'}`}>{formatMoney(e.amount, c, { precision: 'auto' })}</p>
                    {inst && (
                      <p className="text-[11px] tabular-nums text-zinc-500">
                        {t('expenses.installmentLine', { count: e.item.totalInstallments, amount: formatMoney(e.item.installmentAmount, c, { precision: 'auto' }) })}
                      </p>
                    )}
                  </div>
                  <div className="flex sm:opacity-60 sm:group-hover:opacity-100">
                    <IconButton label={t('common.edit')} onClick={() => (e.type === 'installment' ? setEditingDebt(e.item) : setEditing(e.item))}>
                      <Pencil size={14} />
                    </IconButton>
                    <IconButton label={t('common.delete')} onClick={() => setDeleting(e)} className="hover:text-rose-300">
                      <Trash2 size={14} />
                    </IconButton>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {list.length > 0 && (
          <div className="flex justify-between border-t border-white/[0.06] px-4 py-3 text-sm">
            <span className="text-zinc-500">{t('expenses.records', { count: list.length })}</span>
            <span className="text-zinc-400">
              <T
                k="expenses.periodTotal"
                values={{ amount: formatMoney(filteredTotal, c, { precision: 'auto' }) }}
                components={{ hl: <span className="font-medium tabular-nums text-zinc-100" /> }}
              />
            </span>
          </div>
        )}
      </Card>

      <ExpenseForm
        open={editing !== null}
        onClose={() => setEditing(null)}
        onSubmit={(input) => (editing && editing !== 'new' ? updateExpense(editing.id, input) : addExpense(input))}
        title={editing && editing !== 'new' ? t('expenses.editTitle') : t('common.addExpense')}
        initial={editing && editing !== 'new' ? editing : undefined}
        currency={c}
        today={today}
        periodStart={periodStart}
        periodEnd={periodEnd}
        fixed={data.fixed}
        debts={data.debts}
        onSubmitInstallment={addDebt}
      />
      <DebtForm
        open={editingDebt !== null}
        onClose={() => setEditingDebt(null)}
        onSubmit={(input) => editingDebt && updateDebt(editingDebt.id, input)}
        title={t('expenses.installmentEditTitle')}
        initial={editingDebt ?? undefined}
        currency={c}
        defaultDate={today}
      />
      <ConfirmDialog
        open={deleting !== null}
        title={deleting?.type === 'installment' ? t('expenses.installmentDeleteTitle') : t('expenses.deleteTitle')}
        message={
          deleting &&
          (deleting.type === 'installment'
            ? t('expenses.installmentDeleteMessage', { name: deleting.name })
            : t('expenses.deleteMessage', { name: deleting.name, amount: formatMoney(deleting.amount, c, { precision: 'auto' }) }))
        }
        confirmLabel={t('common.delete')}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) (deleting.type === 'installment' ? deleteDebt : deleteExpense)(deleting.id);
          setDeleting(null);
        }}
      />
    </div>
  );
}
