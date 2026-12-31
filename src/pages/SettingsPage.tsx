import { useRef, useState } from 'react';
import { Download, RotateCcw, Undo2, Upload, Wand2 } from 'lucide-react';
import type { CurrencyCode } from '../types';
import { useBudget } from '../state/BudgetContext';
import { CURRENCY_CODES } from '../lib/format';
import { formatDateTime, localTodayISO } from '../lib/dates';
import { serializeData } from '../lib/storage';
import type { ResetScope } from '../lib/reset';
import { RESET_SCOPES, describeResetImpact } from '../lib/reset';
import { PeriodFields } from '../components/plan-sections';
import { Button, Card, CardHeader, ConfirmDialog, Field, PageHeader, Select, cx } from '../components/ui';
import { SURPLUS_MODES } from '../lib/finance-labels';
import { msg } from '../lib/messages';
import { LanguageSelect } from '../components/LanguageSelect';
import { translateMessage, useI18n } from '../i18n/react';

export function SettingsPage({ onOpenWizard }: { onOpenWizard: () => void }) {
  const { data, summary, persistent, updateSettings, reset, undoReset, lastReset, importData, setNotice } = useBudget();
  const [confirm, setConfirm] = useState<ResetScope | null>(null);
  const [pendingImport, setPendingImport] = useState<unknown>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { t } = useI18n();

  const exportJson = () => {
    const blob = new Blob([serializeData(data)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = t('settings.backupFileName', { date: localTodayISO() });
    a.click();
    URL.revokeObjectURL(url);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      setPendingImport(JSON.parse(await file.text()));
    } catch {
      setNotice({ tone: 'error', messages: [msg('notices.invalidBackupFile')] });
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  return (
    <div className="max-w-3xl">
      <PageHeader title={t('settings.title')} description={t('settings.description')} />

      <div className="space-y-5">
        <Card>
          <CardHeader title={t('settings.languageTitle')} />
          <div className="p-5">
            <Field label={t('language.label')} htmlFor="language" hint={t('language.hint')}>
              <LanguageSelect id="language" />
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader title={t('settings.periodTitle')} />
          <div className="space-y-4 p-5">
            <PeriodFields startDate={data.settings.startDate} endDate={data.settings.endDate} period={summary.period} onChange={updateSettings} />
            <Field label={t('settings.currency')} htmlFor="currency">
              <Select id="currency" value={data.settings.currency} onChange={(e) => updateSettings({ currency: e.target.value as CurrencyCode })}>
                {CURRENCY_CODES.map((code) => (
                  <option key={code} value={code}>
                    {t(`currencies.${code}`)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader title={t('settings.surplusTitle')} subtitle={t('settings.surplusSubtitle')} />
          <div role="radiogroup" aria-label={t('settings.surplusTitle')} className="grid gap-3 p-5 sm:grid-cols-2">
            {SURPLUS_MODES.map((mode) => {
              const active = data.settings.surplusMode === mode;
              return (
                <label
                  key={mode}
                  className={cx(
                    'cursor-pointer rounded-xl border p-4 transition-colors',
                    active ? 'border-emerald-400/40 bg-emerald-500/[0.07]' : 'border-white/[0.08] hover:border-white/[0.16]',
                  )}
                >
                  <span className="flex items-center gap-2 text-sm text-zinc-100">
                    <input
                      type="radio"
                      name="surplusMode"
                      value={mode}
                      checked={active}
                      onChange={() => updateSettings({ surplusMode: mode })}
                      className="accent-emerald-500"
                    />
                    {t(`surplusMode.${mode}`)}
                  </span>
                  <span className="mt-1.5 block text-xs leading-relaxed text-zinc-500">{t(`settings.surplusDescriptions.${mode}`)}</span>
                </label>
              );
            })}
          </div>
        </Card>

        <Card>
          <CardHeader title={t('settings.setupTitle')} subtitle={t('settings.setupSubtitle')} />
          <div className="p-5">
            <Button onClick={onOpenWizard}>
              <Wand2 size={15} /> {t('settings.openWizard')}
            </Button>
          </div>
        </Card>

        <Card>
          <CardHeader title={t('settings.dataTitle')} subtitle={persistent ? t('settings.dataPersistent') : t('settings.dataNotPersistent')} />
          <div className="flex flex-wrap gap-2 p-5">
            <Button onClick={exportJson}>
              <Download size={15} /> {t('settings.downloadBackup')}
            </Button>
            <Button onClick={() => fileRef.current?.click()}>
              <Upload size={15} /> {t('settings.restoreBackup')}
            </Button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
          </div>
        </Card>

        <Card className="border-rose-500/15">
          <CardHeader title={t('settings.resetTitle')} subtitle={t('settings.resetSubtitle')} />
          {lastReset && (
            <div className="mx-5 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-500/20 bg-sky-500/[0.07] px-4 py-3">
              <p className="text-sm text-sky-100/90">
                {t('settings.lastReset')} <span className="font-medium">{t(`reset.scopes.${lastReset.scope}.label`)}</span>
                <span className="text-sky-200/60"> · {formatDateTime(lastReset.savedAt)}</span>
              </p>
              <Button size="sm" onClick={undoReset}>
                <Undo2 size={14} /> {t('settings.undo')}
              </Button>
            </div>
          )}
          <ul className="divide-y divide-white/[0.05] p-2">
            {RESET_SCOPES.map((scope) => (
              <li key={scope} className="flex flex-wrap items-center justify-between gap-3 px-3 py-3.5">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="text-sm text-zinc-100">{t(`reset.scopes.${scope}.label`)}</p>
                  <p className="mt-0.5 text-xs text-zinc-500">{t(`reset.scopes.${scope}.description`)}</p>
                </div>
                <Button
                  size="sm"
                  variant={scope === 'all' ? 'danger' : 'secondary'}
                  onClick={() => setConfirm(scope)}
                  disabled={(scope === 'expenses' && data.expenses.length === 0) || (scope === 'planned' && data.planned.length === 0)}
                >
                  <RotateCcw size={13} /> {t('settings.resetButton')}
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <ConfirmDialog
        open={confirm !== null}
        title={confirm ? t('settings.resetConfirmTitle', { label: t(`reset.scopes.${confirm}.label`) }) : ''}
        message={confirm && `${translateMessage(t, describeResetImpact(data, confirm))} ${t('settings.resetConfirmNote')}`}
        confirmLabel={confirm ? t(`reset.scopes.${confirm}.confirm`) : t('settings.resetButton')}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm) reset(confirm);
          setConfirm(null);
        }}
      />
      <ConfirmDialog
        open={pendingImport !== null}
        title={t('settings.importTitle')}
        message={t('settings.importMessage')}
        confirmLabel={t('settings.importConfirm')}
        tone="primary"
        onCancel={() => setPendingImport(null)}
        onConfirm={() => {
          setNotice({ tone: 'info', messages: importData(pendingImport) });
          setPendingImport(null);
        }}
      />
    </div>
  );
}
