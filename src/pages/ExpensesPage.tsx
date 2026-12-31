import { useMemo, useState } from 'react';
import { Pencil, Plus, Receipt, Search, Trash2 } from 'lucide-react';
import type { CategoryId, Expense } from '../types';
import { useBudget } from '../state/BudgetContext';
import { calculateTotal, isDateInPeriod } from '../lib/budget';
import { CATEGORIES, getCategory } from '../lib/categories';
import { formatISODate, toISODate } from '../lib/dates';
import { formatMoney } from '../lib/format';
import { CategoryIcon } from '../components/CategoryIcon';
import { ExpenseForm } from '../components/forms';
import { Badge, Button, Card, ConfirmDialog, EmptyState, IconButton, Input, PageHeader, Select } from '../components/ui';

type SortKey = 'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc';

const SORTS: Record<SortKey, { label: string; cmp: (a: Expense, b: Expense) => number }> = {
  'date-desc': { label: 'Tarih (yeni → eski)', cmp: (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt) },
  'date-asc': { label: 'Tarih (eski → yeni)', cmp: (a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt) },
  'amount-desc': { label: 'Tutar (yüksek → düşük)', cmp: (a, b) => b.amount - a.amount },
  'amount-asc': { label: 'Tutar (düşük → yüksek)', cmp: (a, b) => a.amount - b.amount },
};

export function ExpensesPage() {
  const { data, summary, today, addExpense, updateExpense, deleteExpense } = useBudget();
  const c = data.settings.currency;
  const [category, setCategory] = useState<CategoryId | 'all'>('all');
  const [sort, setSort] = useState<SortKey>('date-desc');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Expense | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Expense | null>(null);

  const list = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('tr-TR');
    return data.expenses
      .filter((e) => category === 'all' || e.category === category)
      .filter((e) => !q || e.name.toLocaleLowerCase('tr-TR').includes(q) || e.note?.toLocaleLowerCase('tr-TR').includes(q))
      .sort(SORTS[sort].cmp);
  }, [data.expenses, category, sort, query]);

  const filteredTotal = calculateTotal(list.filter((e) => isDateInPeriod(e.date, summary.period)));
  const periodStart = toISODate(summary.period.startDay);
  const periodEnd = toISODate(summary.period.endDay);

  return (
    <div>
      <PageHeader
        title="Harcamalar"
        description="Gerçekleşen değişken harcamalar. Kira, fatura ve taksitler Bütçe Planı’nda ayrıca hesaplanır."
        action={
          <Button variant="primary" onClick={() => setEditing('new')}>
            <Plus size={16} /> Harcama ekle
          </Button>
        }
      />

      <Card>
        <div className="grid gap-3 border-b border-white/[0.06] p-4 sm:grid-cols-[1fr_200px_210px]">
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-600" />
            <Input placeholder="Ara…" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" aria-label="Harcama ara" />
          </div>
          <Select value={category} onChange={(e) => setCategory(e.target.value as CategoryId | 'all')} aria-label="Kategori filtresi">
            <option value="all">Tüm kategoriler</option>
            {CATEGORIES.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.label}
              </option>
            ))}
          </Select>
          <Select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sıralama">
            {Object.entries(SORTS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </Select>
        </div>

        {list.length === 0 ? (
          <EmptyState
            icon={<Receipt size={20} />}
            title={data.expenses.length ? 'Filtreye uyan harcama yok' : 'Henüz harcama yok'}
            description={data.expenses.length ? 'Filtreleri değiştirmeyi deneyin.' : 'Eklediğiniz her harcama kalan bütçeyi ve haftalık hakkınızı anında günceller.'}
            action={!data.expenses.length && <Button variant="primary" onClick={() => setEditing('new')}><Plus size={16} /> İlk harcamayı ekle</Button>}
          />
        ) : (
          <ul className="divide-y divide-white/[0.05]">
            {list.map((e) => {
              const outside = !isDateInPeriod(e.date, summary.period);
              const future = e.date > today;
              return (
                <li key={e.id} className="group flex items-center gap-3 px-4 py-3">
                  <CategoryIcon category={e.category} />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm text-zinc-100">
                      <span className="truncate">{e.name}</span>
                      {outside && <Badge className="bg-zinc-500/15 text-zinc-400">Dönem dışı · sayılmaz</Badge>}
                      {!outside && future && <Badge className="bg-sky-500/15 text-sky-300">İleri tarihli</Badge>}
                    </p>
                    <p className="truncate text-xs text-zinc-500">
                      {formatISODate(e.date)} · {getCategory(e.category).label}
                      {e.note && ` · ${e.note}`}
                    </p>
                  </div>
                  <span className={`text-sm font-medium tabular-nums ${outside ? 'text-zinc-500 line-through' : 'text-zinc-100'}`}>{formatMoney(e.amount, c, { precision: 'auto' })}</span>
                  <div className="flex sm:opacity-60 sm:group-hover:opacity-100">
                    <IconButton label="Düzenle" onClick={() => setEditing(e)}>
                      <Pencil size={14} />
                    </IconButton>
                    <IconButton label="Sil" onClick={() => setDeleting(e)} className="hover:text-rose-300">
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
            <span className="text-zinc-500">{list.length} kayıt</span>
            <span className="text-zinc-400">
              Dönem içi toplam: <span className="font-medium tabular-nums text-zinc-100">{formatMoney(filteredTotal, c, { precision: 'auto' })}</span>
            </span>
          </div>
        )}
      </Card>

      <ExpenseForm
        open={editing !== null}
        onClose={() => setEditing(null)}
        onSubmit={(input) => (editing && editing !== 'new' ? updateExpense(editing.id, input) : addExpense(input))}
        title={editing && editing !== 'new' ? 'Harcamayı düzenle' : 'Harcama ekle'}
        initial={editing && editing !== 'new' ? editing : undefined}
        currency={c}
        today={today}
        periodStart={periodStart}
        periodEnd={periodEnd}
        fixed={data.fixed}
        debts={data.debts}
      />
      <ConfirmDialog
        open={deleting !== null}
        title="Harcamayı sil"
        message={deleting && <>“{deleting.name}” ({formatMoney(deleting.amount, c, { precision: 'auto' })}) silinecek. Kalan bütçe ve haftalık hak yeniden hesaplanacak.</>}
        confirmLabel="Sil"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) deleteExpense(deleting.id);
          setDeleting(null);
        }}
      />
    </div>
  );
}
