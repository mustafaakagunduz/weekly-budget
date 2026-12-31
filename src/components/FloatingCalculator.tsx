import { useCallback, useEffect, useRef, useState } from 'react';
import { Calculator, Check, Copy, Delete, ReceiptText, X } from 'lucide-react';
import type { CalcKey } from '../lib/calculator';
import { appendKey, backspace, evaluate, formatExpression, formatResult, resultToExpression } from '../lib/calculator';
import { toISODate } from '../lib/dates';
import { decimalSeparator, round2 } from '../lib/format';
import type { TranslationKey } from '../i18n/keys';
import { useI18n } from '../i18n/react';
import { msg } from '../lib/messages';
import { useBudget } from '../state/BudgetContext';
import { ExpenseForm } from './forms';
import { cx } from './ui';

const ERRORS: Record<'divide-by-zero' | 'invalid' | 'incomplete' | 'empty', TranslationKey | null> = {
  'divide-by-zero': 'calculator.divideByZero',
  invalid: 'calculator.invalid',
  incomplete: null,
  empty: null,
};

const KEY_MAP: Record<string, CalcKey | 'equals' | 'back' | 'clear'> = {
  '+': '+',
  '-': '−',
  '*': '×',
  x: '×',
  '/': '÷',
  '%': '%',
  '.': '.',
  ',': '.',
  Enter: 'equals',
  '=': 'equals',
  Backspace: 'back',
  Delete: 'clear',
  c: 'clear',
  C: 'clear',
};

/**
 * Sağ altta yüzen hesap makinesi. Bütçe hesaplarından bağımsızdır; yalnızca kullanıcı
 * "Harcama olarak ekle" deyip formu kaydederse bir harcama kaydı oluşur.
 * Bileşen sürekli bağlı kaldığı için panel kapatılıp açıldığında ifade korunur.
 */
export function FloatingCalculator() {
  const { data, summary, today, addExpense, setNotice } = useBudget();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [expr, setExpr] = useState('');
  const [history, setHistory] = useState<string | null>(null);
  const [justEvaluated, setJustEvaluated] = useState(false);
  const [copied, setCopied] = useState(false);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [expenseAmount, setExpenseAmount] = useState(0);
  const toggleRef = useRef<HTMLButtonElement>(null);

  const result = evaluate(expr);
  const value = result.ok ? result.value : null;
  const canUseAsExpense = value !== null && round2(value) > 0;

  const press = useCallback(
    (key: CalcKey | 'equals' | 'back' | 'clear') => {
      setCopied(false);
      if (key === 'clear') {
        setExpr('');
        setHistory(null);
        setJustEvaluated(false);
        return;
      }
      if (key === 'back') {
        setJustEvaluated(false);
        setExpr((e) => backspace(e));
        return;
      }
      if (key === 'equals') {
        const r = evaluate(expr);
        if (!r.ok) return;
        const next = resultToExpression(r.value);
        setHistory(`${formatExpression(expr)} =`);
        setExpr(next);
        setJustEvaluated(true);
        return;
      }
      // Sonuçtan sonra rakam yeni hesap başlatır; operatör sonuçla devam eder.
      const startFresh = justEvaluated && (/\d/.test(key) || key === '.');
      setJustEvaluated(false);
      if (startFresh) setHistory(null);
      setExpr((e) => appendKey(startFresh ? '' : e, key));
    },
    [expr, justEvaluated],
  );

  // Klavye desteği: yalnızca panel açıkken ve başka bir alan/pencere odakta değilken.
  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      // Açık bir modal varsa tuşlar ona aittir.
      if (document.querySelector('[role="dialog"]')) return;
      if (ev.key === 'Escape') {
        ev.preventDefault();
        setOpen(false);
        toggleRef.current?.focus();
        return;
      }
      const target = ev.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const mapped = /^\d$/.test(ev.key) ? (ev.key as CalcKey) : KEY_MAP[ev.key];
      if (!mapped) return;
      ev.preventDefault();
      press(mapped);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, press]);

  const copy = async () => {
    if (value === null) return;
    const text = formatResult(value);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setNotice({ tone: 'error', messages: [msg('notices.clipboardFailed')] });
    }
  };

  const addAsExpense = () => {
    if (!canUseAsExpense || value === null) return;
    setExpenseAmount(round2(value));
    setOpen(false); // durum korunur; form ile çakışmasın diye panel gizlenir
    setExpenseOpen(true);
  };

  const keys: Array<{ label: string; key: CalcKey | 'equals' | 'back' | 'clear'; kind: 'num' | 'op' | 'fn' | 'eq'; wide?: boolean; aria?: TranslationKey }> = [
    { label: 'C', key: 'clear', kind: 'fn', aria: 'calculator.keys.clear' },
    { label: '⌫', key: 'back', kind: 'fn', aria: 'calculator.keys.back' },
    { label: '%', key: '%', kind: 'fn', aria: 'calculator.keys.percent' },
    { label: '÷', key: '÷', kind: 'op', aria: 'calculator.keys.divide' },
    { label: '7', key: '7', kind: 'num' },
    { label: '8', key: '8', kind: 'num' },
    { label: '9', key: '9', kind: 'num' },
    { label: '×', key: '×', kind: 'op', aria: 'calculator.keys.multiply' },
    { label: '4', key: '4', kind: 'num' },
    { label: '5', key: '5', kind: 'num' },
    { label: '6', key: '6', kind: 'num' },
    { label: '−', key: '−', kind: 'op', aria: 'calculator.keys.subtract' },
    { label: '1', key: '1', kind: 'num' },
    { label: '2', key: '2', kind: 'num' },
    { label: '3', key: '3', kind: 'num' },
    { label: '+', key: '+', kind: 'op', aria: 'calculator.keys.add' },
    { label: '0', key: '0', kind: 'num', wide: true },
    { label: decimalSeparator(), key: '.', kind: 'num', aria: 'calculator.keys.decimal' },
    { label: '=', key: 'equals', kind: 'eq', aria: 'calculator.keys.equals' },
  ];

  const errorKey = result.ok ? null : ERRORS[result.error];
  const errorText = errorKey ? t(errorKey) : '';

  return (
    <>
      {open && (
        <section
          role="region"
          aria-label={t('calculator.title')}
          className="fixed bottom-36 right-4 z-40 w-[17.5rem] rounded-2xl border border-white/[0.08] bg-surface-raised p-3 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.8)] lg:bottom-24 lg:right-6"
        >
          <div className="mb-2 flex items-center justify-between px-1">
            <p className="text-xs font-medium text-zinc-400">{t('calculator.title')}</p>
            <button type="button" onClick={() => setOpen(false)} aria-label={t('calculator.close')} className="rounded-md p-1 text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200">
              <X size={14} />
            </button>
          </div>

          <div className="mb-3 rounded-xl bg-black/40 px-3 py-2.5 text-right" aria-live="polite">
            <p className="h-4 truncate text-[11px] text-zinc-600 tabular-nums">{history ?? (justEvaluated ? '' : '\u00a0')}</p>
            <p className="mt-0.5 truncate text-sm text-zinc-400 tabular-nums" title={formatExpression(expr)}>
              {expr ? formatExpression(expr) : '0'}
            </p>
            <p className={cx('mt-0.5 truncate text-2xl font-semibold tabular-nums', errorText ? 'text-base text-rose-300' : 'text-zinc-50')}>
              {errorText || (value !== null ? formatResult(value) : '0')}
            </p>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {keys.map((k) => (
              <button
                key={k.label}
                type="button"
                aria-label={k.aria ? t(k.aria) : k.label}
                onClick={() => press(k.key)}
                className={cx(
                  'h-10 rounded-xl text-sm font-medium tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-emerald-400',
                  k.wide && 'col-span-2',
                  k.kind === 'num' && 'bg-white/[0.05] text-zinc-100 hover:bg-white/[0.09]',
                  k.kind === 'op' && 'bg-white/[0.08] text-emerald-300 hover:bg-white/[0.12]',
                  k.kind === 'fn' && 'bg-white/[0.03] text-zinc-400 hover:bg-white/[0.07] hover:text-zinc-200',
                  k.kind === 'eq' && 'bg-emerald-500 text-emerald-950 hover:bg-emerald-400',
                )}
              >
                {k.key === 'back' ? <Delete size={15} className="mx-auto" /> : k.label}
              </button>
            ))}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => void copy()}
              disabled={value === null}
              className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] text-xs text-zinc-300 hover:bg-white/[0.06] disabled:opacity-40"
            >
              {copied ? <Check size={13} className="text-emerald-300" /> : <Copy size={13} />}
              {copied ? t('calculator.copied') : t('calculator.copy')}
            </button>
            <button
              type="button"
              onClick={addAsExpense}
              disabled={!canUseAsExpense}
              title={canUseAsExpense ? undefined : t('calculator.mustBePositive')}
              className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-xs text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-40"
            >
              <ReceiptText size={13} /> {t('common.addExpense')}
            </button>
          </div>
          <p className="mt-2 px-1 text-[10px] text-zinc-600">{t('calculator.keyboardHint')}</p>
        </section>
      )}

      <button
        ref={toggleRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? t('calculator.close') : t('calculator.open')}
        aria-expanded={open}
        className={cx(
          'fixed bottom-20 right-4 z-40 flex h-12 w-12 items-center justify-center rounded-2xl border shadow-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 lg:bottom-6 lg:right-6',
          open ? 'border-emerald-400/40 bg-emerald-500 text-emerald-950' : 'border-white/[0.1] bg-surface-raised text-zinc-300 hover:text-zinc-50',
          expr && !open && 'ring-2 ring-emerald-400/30',
        )}
      >
        <Calculator size={20} />
      </button>

      <ExpenseForm
        open={expenseOpen}
        onClose={() => setExpenseOpen(false)}
        onSubmit={(input) => {
          addExpense(input);
          setNotice({ tone: 'info', messages: [msg('notices.calculatorExpenseAdded')] });
        }}
        title={t('calculator.addAsExpense')}
        submitLabel={t('calculator.saveExpense')}
        initial={{ amount: expenseAmount }}
        requireChoice
        currency={data.settings.currency}
        today={today}
        periodStart={toISODate(summary.period.startDay)}
        periodEnd={toISODate(summary.period.endDay)}
        fixed={data.fixed}
        debts={data.debts}
      />
    </>
  );
}
