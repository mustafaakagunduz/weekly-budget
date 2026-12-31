import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import type { WeekSummary } from '../lib/budget';
import { useBudget } from '../state/BudgetContext';
import { formatRange } from '../lib/dates';
import { formatMoney } from '../lib/format';
import { Badge, Card, PageHeader, ProgressBar, cx } from '../components/ui';

function StatusBadge({ w }: { w: WeekSummary }) {
  if (w.status === 'upcoming')
    return (
      <Badge className="bg-white/[0.05] text-zinc-400">
        <Clock size={11} /> Gelecek
      </Badge>
    );
  if (w.status === 'over')
    return (
      <Badge className="bg-rose-500/15 text-rose-300">
        <XCircle size={11} /> {w.isCurrent ? 'Aşıldı' : 'Bütçe aşıldı'}
      </Badge>
    );
  return (
    <Badge className="bg-emerald-500/15 text-emerald-300">
      <CheckCircle2 size={11} /> {w.isCurrent ? 'Şimdilik bütçede' : 'Bütçede kaldı'}
    </Badge>
  );
}

export function WeeklyPage() {
  const { data, summary: s } = useBudget();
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
        title="Haftalık görünüm"
        description="Her haftanın hakkı, o haftanın başındaki kalan bütçenin kalan günlere oranlanmasıyla bulunur (kısmi haftalar gün sayısı kadar pay alır). Kullanılmayan tutar sonraki haftalara aktarılır; aşım kalan haftaları azaltır."
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs text-zinc-500">Bu haftanın hakkı</p>
          <p className="mt-1.5 text-xl font-semibold tabular-nums text-zinc-50">{s.currentWeek ? money(s.currentWeek.allowance) : '—'}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-zinc-500">Bu hafta harcanan</p>
          <p className="mt-1.5 text-xl font-semibold tabular-nums text-zinc-50">{s.currentWeek ? money(s.currentWeek.spent) : '—'}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-zinc-500">Bu hafta kalan</p>
          <p className={cx('mt-1.5 text-xl font-semibold tabular-nums', (s.currentWeek?.remaining ?? 0) < 0 ? 'text-rose-300' : 'text-emerald-300')}>
            {s.currentWeek ? money(s.currentWeek.remaining) : '—'}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-zinc-500">Bütçede kalınan hafta</p>
          <p className="mt-1.5 text-xl font-semibold tabular-nums text-zinc-50">
            {within} <span className="text-sm font-normal text-zinc-500">/ {past.length}</span>
          </p>
        </Card>
      </div>

      <Card>
        <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
          <p className="text-sm text-zinc-400">{s.period.totalWeeks} haftalık dönem</p>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-400">
            <input type="checkbox" checked={showFuture} onChange={(e) => setShowFuture(e.target.checked)} className="accent-emerald-500" />
            Tüm gelecek haftaları göster
          </label>
        </div>

        {/* Masaüstü tablo */}
        <div className="hidden max-h-[65vh] overflow-auto md:block">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface text-left text-xs text-zinc-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Hafta</th>
                <th className="px-4 py-2.5 font-medium">Tarih</th>
                <th className="px-4 py-2.5 text-right font-medium">Hak</th>
                <th className="px-4 py-2.5 text-right font-medium">Harcanan</th>
                <th className="px-4 py-2.5 text-right font-medium">Kalan</th>
                <th className="w-32 px-4 py-2.5 font-medium">Kullanım</th>
                <th className="px-4 py-2.5 font-medium">Durum</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {visible.map((w) => (
                <tr key={w.index} ref={w.isCurrent ? currentRef : undefined} className={cx(w.isCurrent && 'bg-emerald-500/[0.05]', w.status === 'upcoming' && 'text-zinc-500')}>
                  <td className="px-4 py-2.5 tabular-nums">
                    {w.number}
                    {w.isCurrent && <span className="ml-2 text-[11px] text-emerald-300">bu hafta</span>}
                  </td>
                  <td className="px-4 py-2.5 text-zinc-400">
                    {formatRange(w.startDay, w.endDay)}
                    {w.days < 7 && <span className="ml-1.5 text-[11px] text-zinc-600">({w.days} gün)</span>}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{money(w.allowance)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{money(w.spent)}</td>
                  <td className={cx('px-4 py-2.5 text-right tabular-nums', w.remaining < 0 ? 'text-rose-300' : w.status !== 'upcoming' && 'text-emerald-300')}>{money(w.remaining)}</td>
                  <td className="px-4 py-2.5">
                    <ProgressBar value={w.allowance > 0 ? (w.spent / w.allowance) * 100 : w.spent > 0 ? 100 : 0} tone={w.remaining < 0 ? 'rose' : 'emerald'} label={`${w.number}. hafta kullanımı`} />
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
                  {w.number}. hafta <span className="text-xs text-zinc-500">· {formatRange(w.startDay, w.endDay)}{w.days < 7 && ` (${w.days} gün)`}</span>
                </p>
                <StatusBadge w={w} />
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div>
                  <p className="text-zinc-500">Hak</p>
                  <p className="tabular-nums text-zinc-200">{money(w.allowance)}</p>
                </div>
                <div>
                  <p className="text-zinc-500">Harcanan</p>
                  <p className="tabular-nums text-zinc-200">{money(w.spent)}</p>
                </div>
                <div>
                  <p className="text-zinc-500">Kalan</p>
                  <p className={cx('tabular-nums', w.remaining < 0 ? 'text-rose-300' : 'text-emerald-300')}>{money(w.remaining)}</p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
