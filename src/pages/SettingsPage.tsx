import { useRef, useState } from 'react';
import { Download, RotateCcw, Undo2, Upload, Wand2 } from 'lucide-react';
import type { CurrencyCode } from '../types';
import { useBudget } from '../state/BudgetContext';
import { CURRENCIES } from '../lib/format';
import { localTodayISO } from '../lib/dates';
import { serializeData } from '../lib/storage';
import type { ResetScope } from '../lib/reset';
import { RESET_SCOPES, describeResetImpact } from '../lib/reset';
import { PeriodFields } from '../components/plan-sections';
import { Button, Card, CardHeader, ConfirmDialog, Field, PageHeader, Select } from '../components/ui';

export function SettingsPage({ onOpenWizard }: { onOpenWizard: () => void }) {
  const { data, summary, persistent, updateSettings, reset, undoReset, lastReset, importData, setNotice } = useBudget();
  const [confirm, setConfirm] = useState<ResetScope | null>(null);
  const [pendingImport, setPendingImport] = useState<unknown>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const exportJson = () => {
    const blob = new Blob([serializeData(data)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `butce-yedek-${localTodayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      setPendingImport(JSON.parse(await file.text()));
    } catch {
      setNotice({ tone: 'error', text: 'Dosya okunamadı: geçerli bir JSON yedeği değil.' });
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  return (
    <div className="max-w-3xl">
      <PageHeader title="Ayarlar" description="Dönem, para birimi ve veri yönetimi. Gelir ve giderler için Bütçe Planı sayfasını kullanın." />

      <div className="space-y-5">
        <Card>
          <CardHeader title="Bütçe dönemi" />
          <div className="space-y-4 p-5">
            <PeriodFields startDate={data.settings.startDate} endDate={data.settings.endDate} period={summary.period} onChange={updateSettings} />
            <Field label="Para birimi" htmlFor="currency">
              <Select id="currency" value={data.settings.currency} onChange={(e) => updateSettings({ currency: e.target.value as CurrencyCode })}>
                {Object.entries(CURRENCIES).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader title="Kurulum" subtitle="Tüm finansal bilgileri adım adım yeniden gözden geçirin." />
          <div className="p-5">
            <Button onClick={onOpenWizard}>
              <Wand2 size={15} /> Kurulum sihirbazını aç
            </Button>
          </div>
        </Card>

        <Card>
          <CardHeader title="Veriler" subtitle={persistent ? 'Tüm veriler yalnızca bu tarayıcıda (LocalStorage) saklanır.' : 'Tarayıcı depolaması kullanılamıyor; veriler kalıcı değil.'} />
          <div className="flex flex-wrap gap-2 p-5">
            <Button onClick={exportJson}>
              <Download size={15} /> Yedeği indir (JSON)
            </Button>
            <Button onClick={() => fileRef.current?.click()}>
              <Upload size={15} /> Yedekten geri yükle
            </Button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
          </div>
        </Card>

        <Card className="border-rose-500/15">
          <CardHeader title="Sıfırlama" subtitle="Her sıfırlamadan önce verilerin otomatik olarak saklanır; son sıfırlamayı geri alabilirsin." />
          {lastReset && (
            <div className="mx-5 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-500/20 bg-sky-500/[0.07] px-4 py-3">
              <p className="text-sm text-sky-100/90">
                Son sıfırlama: <span className="font-medium">{RESET_SCOPES[lastReset.scope].label}</span>
                <span className="text-sky-200/60"> · {new Date(lastReset.savedAt).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })}</span>
              </p>
              <Button size="sm" onClick={undoReset}>
                <Undo2 size={14} /> Geri al
              </Button>
            </div>
          )}
          <ul className="divide-y divide-white/[0.05] p-2">
            {(Object.keys(RESET_SCOPES) as ResetScope[]).map((scope) => (
              <li key={scope} className="flex flex-wrap items-center justify-between gap-3 px-3 py-3.5">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="text-sm text-zinc-100">{RESET_SCOPES[scope].label}</p>
                  <p className="mt-0.5 text-xs text-zinc-500">{RESET_SCOPES[scope].description}</p>
                </div>
                <Button
                  size="sm"
                  variant={scope === 'all' ? 'danger' : 'secondary'}
                  onClick={() => setConfirm(scope)}
                  disabled={(scope === 'expenses' && data.expenses.length === 0) || (scope === 'planned' && data.planned.length === 0)}
                >
                  <RotateCcw size={13} /> Sıfırla
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <ConfirmDialog
        open={confirm !== null}
        title={confirm ? `${RESET_SCOPES[confirm].label}?` : ''}
        message={
          confirm && (
            <>
              {describeResetImpact(data, confirm)} Bu işlemi bu sayfadaki “Geri al” ile hemen geri alabilirsin; yine de bir sonraki sıfırlama bu anlık görüntünün yerini alır. Kalıcı bir kopya için önce yedek indir.
            </>
          )
        }
        confirmLabel={confirm ? RESET_SCOPES[confirm].confirm : 'Sıfırla'}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm) reset(confirm);
          setConfirm(null);
        }}
      />
      <ConfirmDialog
        open={pendingImport !== null}
        title="Yedek geri yüklensin mi?"
        message="Mevcut tüm veriler, seçtiğiniz yedek dosyasındakilerle değiştirilecek. Geçersiz kayıtlar atlanır."
        confirmLabel="Geri yükle"
        tone="primary"
        onCancel={() => setPendingImport(null)}
        onConfirm={() => {
          setNotice({ tone: 'info', text: importData(pendingImport) });
          setPendingImport(null);
        }}
      />
    </div>
  );
}
