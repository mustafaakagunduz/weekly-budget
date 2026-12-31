import { useId, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import type {
  CategoryId,
  CurrencyCode,
  Debt,
  DebtInput,
  DebtKind,
  ExpenseInput,
  FixedExpense,
  FixedInput,
  FixedKind,
  Frequency,
  ISODate,
  PlannedInput,
  RecurringFrequency,
} from '../types';
import { CATEGORIES } from '../lib/categories';
import { formatISODate, isValidISODate } from '../lib/dates';
import { DEBT_KIND_LABELS, FIXED_KIND_LABELS, FREQUENCY_LABELS } from '../lib/finance-labels';
import { amountToInput, formatMoney, parseAmount, round2 } from '../lib/format';
import { findPossibleDuplicate } from '../lib/budget';
import { AmountInput } from './AmountInput';
import { Button, Field, Input, Modal, Select, Textarea } from './ui';

export function Callout({ tone = 'warning', children }: { tone?: 'warning' | 'info' | 'error'; children: ReactNode }) {
  const styles = {
    warning: 'border-amber-500/20 bg-amber-500/[0.07] text-amber-200/90',
    info: 'border-sky-500/20 bg-sky-500/[0.07] text-sky-200/90',
    error: 'border-rose-500/25 bg-rose-500/[0.08] text-rose-200/90',
  };
  return (
    <div className={`flex gap-2.5 rounded-xl border px-3 py-2.5 text-xs leading-relaxed ${styles[tone]}`}>
      <AlertTriangle size={14} className="mt-0.5 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

interface FormShellProps {
  open: boolean;
  title: string;
  submitLabel: string;
  onClose: () => void;
  onSubmit: () => boolean;
  children: ReactNode;
}

/** Ortak modal form iskeleti: Enter ile gönderir, doğrulama başarılıysa kapanır. */
function FormShell({ open, title, submitLabel, onClose, onSubmit, children }: FormShellProps) {
  const formId = useId();
  const handle = (e: FormEvent) => {
    e.preventDefault();
    if (onSubmit()) onClose();
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Vazgeç
          </Button>
          <Button variant="primary" type="submit" form={formId}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handle} className="space-y-4" noValidate>
        {children}
      </form>
    </Modal>
  );
}

const required = (v: string) => (v.trim() ? null : 'Bu alan zorunlu.');
function amountError(v: string): string | null {
  const n = parseAmount(v);
  if (n === null) return 'Geçerli bir tutar girin (ör. 1.250,50).';
  if (n <= 0) return 'Tutar sıfırdan büyük olmalı.';
  return null;
}

// ---------------------------------------------------------------- Gerçek harcama

export interface ExpenseFormProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (input: ExpenseInput) => void;
  title: string;
  submitLabel?: string;
  initial?: Partial<ExpenseInput>;
  currency: CurrencyCode;
  today: ISODate;
  /** Dönem sınırları: dışındaki tarihler hesaba katılmaz, kullanıcı uyarılır. */
  periodStart: ISODate;
  periodEnd: ISODate;
  /** Sabit gider ve borçlarla çift sayım uyarısı için. */
  fixed?: readonly FixedExpense[];
  debts?: readonly Debt[];
  maxDate?: ISODate;
  /** true ise kategori ve tarih önceden seçilmez; kullanıcı kaydetmeden önce kendisi seçmelidir. */
  requireChoice?: boolean;
}

export function ExpenseForm(props: ExpenseFormProps) {
  return props.open ? <ExpenseFormInner {...props} /> : null;
}

function ExpenseFormInner({ open, onClose, onSubmit, title, submitLabel = 'Kaydet', initial, currency, today, periodStart, periodEnd, fixed = [], debts = [], maxDate, requireChoice = false }: ExpenseFormProps) {
  const [name, setName] = useState(initial?.name ?? '');
  const [amount, setAmount] = useState(initial?.amount ? amountToInput(initial.amount) : '');
  const [date, setDate] = useState(initial?.date ?? (requireChoice ? '' : today));
  const [category, setCategory] = useState<CategoryId | ''>(initial?.category ?? (requireChoice ? '' : 'daily'));
  const [note, setNote] = useState(initial?.note ?? '');
  const [submitted, setSubmitted] = useState(false);

  const errors = {
    name: required(name),
    amount: amountError(amount),
    category: category ? null : 'Bir kategori seçin.',
    date: !isValidISODate(date) ? 'Geçerli bir tarih seçin.' : maxDate && date > maxDate ? 'Bu adımda yalnızca bugüne kadarki harcamalar girilir.' : null,
  };
  const outside = isValidISODate(date) && (date < periodStart || date > periodEnd);
  const dup = findPossibleDuplicate(parseAmount(amount) ?? 0, fixed, debts);

  const submit = () => {
    setSubmitted(true);
    if (errors.name || errors.amount || errors.date || errors.category || !category) return false;
    onSubmit({ name, amount: parseAmount(amount) as number, date, category, note });
    return true;
  };

  return (
    <FormShell open={open} title={title} submitLabel={submitLabel} onClose={onClose} onSubmit={submit}>
      <Field label="Harcama adı" htmlFor="e-name" error={submitted ? errors.name : null}>
        <Input id="e-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="ör. Market alışverişi" maxLength={200} invalid={submitted && !!errors.name} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tutar" htmlFor="e-amount" error={submitted ? errors.amount : null}>
          <AmountInput id="e-amount" value={amount} onChange={setAmount} currency={currency} invalid={submitted && !!errors.amount} />
        </Field>
        <Field label="Tarih" htmlFor="e-date" error={submitted ? errors.date : null}>
          <Input id="e-date" type="date" value={date} max={maxDate} onChange={(e) => setDate(e.target.value)} invalid={submitted && !!errors.date} />
        </Field>
      </div>
      <Field label="Kategori" htmlFor="e-cat" error={submitted ? errors.category : null}>
        <Select id="e-cat" value={category} onChange={(e) => setCategory(e.target.value as CategoryId)} className={submitted && errors.category ? 'border-rose-500/60' : undefined}>
          {category === '' && (
            <option value="" disabled>
              Kategori seçin…
            </option>
          )}
          {CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Not (opsiyonel)" htmlFor="e-note">
        <Textarea id="e-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={2} />
      </Field>
      {outside && (
        <Callout>
          Bu tarih bütçe dönemi ({formatISODate(periodStart)} – {formatISODate(periodEnd)}) dışında. Kayıt tutulur ancak bütçe hesabına <strong>dahil edilmez</strong>.
        </Callout>
      )}
      {dup && (
        <Callout tone="info">
          Bu tutar “{dup.name}” {dup.kind === 'fixed' ? 'sabit giderinizle' : 'taksidinizle'} aynı. O ödeme zaten bütçeden düşülüyor; tekrar girerseniz çift sayılır.
        </Callout>
      )}
    </FormShell>
  );
}

// ---------------------------------------------------------------- Planlanan harcama

export interface PlannedFormProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (input: PlannedInput) => void;
  title: string;
  initial?: Partial<PlannedInput>;
  currency: CurrencyCode;
}

export function PlannedForm(props: PlannedFormProps) {
  return props.open ? <PlannedFormInner {...props} /> : null;
}

function PlannedFormInner({ open, onClose, onSubmit, title, initial, currency }: PlannedFormProps) {
  const [name, setName] = useState(initial?.name ?? '');
  const [amount, setAmount] = useState(initial?.amount ? amountToInput(initial.amount) : '');
  const [targetDate, setTargetDate] = useState(initial?.targetDate ?? '');
  const [category, setCategory] = useState<CategoryId>(initial?.category ?? 'other');
  const [note, setNote] = useState(initial?.note ?? '');
  const [submitted, setSubmitted] = useState(false);
  const errors = { name: required(name), amount: amountError(amount), date: targetDate && !isValidISODate(targetDate) ? 'Geçerli bir tarih seçin.' : null };

  const submit = () => {
    setSubmitted(true);
    if (errors.name || errors.amount || errors.date) return false;
    onSubmit({ name, amount: parseAmount(amount) as number, targetDate: targetDate || undefined, category, note });
    return true;
  };

  return (
    <FormShell open={open} title={title} submitLabel="Kaydet" onClose={onClose} onSubmit={submit}>
      <Field label="Ne planlıyorsunuz?" htmlFor="p-name" error={submitted ? errors.name : null}>
        <Input id="p-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="ör. Tatil, yeni telefon" maxLength={200} invalid={submitted && !!errors.name} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tahmini tutar" htmlFor="p-amount" error={submitted ? errors.amount : null}>
          <AmountInput id="p-amount" value={amount} onChange={setAmount} currency={currency} invalid={submitted && !!errors.amount} />
        </Field>
        <Field label="Planlanan tarih (opsiyonel)" htmlFor="p-date" error={submitted ? errors.date : null}>
          <Input id="p-date" type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
        </Field>
      </div>
      <Field label="Kategori" htmlFor="p-cat">
        <Select id="p-cat" value={category} onChange={(e) => setCategory(e.target.value as CategoryId)}>
          {CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Not (opsiyonel)" htmlFor="p-note">
        <Textarea id="p-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={2} />
      </Field>
    </FormShell>
  );
}

// ---------------------------------------------------------------- Sabit gider

export interface FixedFormProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (input: FixedInput) => void;
  title: string;
  initial?: Partial<FixedInput>;
  currency: CurrencyCode;
  defaultStart: ISODate;
}

export function FixedForm(props: FixedFormProps) {
  return props.open ? <FixedFormInner {...props} /> : null;
}

function FixedFormInner({ open, onClose, onSubmit, title, initial, currency, defaultStart }: FixedFormProps) {
  const [kind, setKind] = useState<FixedKind>(initial?.kind ?? 'rent');
  const [name, setName] = useState(initial?.name ?? FIXED_KIND_LABELS[initial?.kind ?? 'rent']);
  const [amount, setAmount] = useState(initial?.amount ? amountToInput(initial.amount) : '');
  const [frequency, setFrequency] = useState<Frequency>(initial?.frequency ?? 'monthly');
  const [startDate, setStartDate] = useState(initial?.startDate ?? defaultStart);
  const [endDate, setEndDate] = useState(initial?.endDate ?? '');
  const [submitted, setSubmitted] = useState(false);

  const errors = {
    name: required(name),
    amount: amountError(amount),
    start: isValidISODate(startDate) ? null : 'Geçerli bir tarih seçin.',
    end: endDate && (!isValidISODate(endDate) || endDate < startDate) ? 'Bitiş, başlangıçtan önce olamaz.' : null,
  };

  const changeKind = (k: FixedKind) => {
    // Ad, türün varsayılan adıysa türle birlikte güncellenir.
    if (!name.trim() || name === FIXED_KIND_LABELS[kind]) setName(FIXED_KIND_LABELS[k]);
    setKind(k);
  };

  const submit = () => {
    setSubmitted(true);
    if (Object.values(errors).some(Boolean)) return false;
    onSubmit({ name, kind, amount: parseAmount(amount) as number, frequency, startDate, endDate: endDate || undefined });
    return true;
  };

  const parsed = parseAmount(amount);
  const yearly = parsed === null ? null : frequency === 'weekly' ? parsed * 52 : frequency === 'monthly' ? parsed * 12 : parsed;

  return (
    <FormShell open={open} title={title} submitLabel="Kaydet" onClose={onClose} onSubmit={submit}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tür" htmlFor="f-kind">
          <Select id="f-kind" value={kind} onChange={(e) => changeKind(e.target.value as FixedKind)}>
            {Object.entries(FIXED_KIND_LABELS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Ad" htmlFor="f-name" error={submitted ? errors.name : null}>
          <Input id="f-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} invalid={submitted && !!errors.name} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tutar" htmlFor="f-amount" error={submitted ? errors.amount : null}>
          <AmountInput id="f-amount" value={amount} onChange={setAmount} currency={currency} invalid={submitted && !!errors.amount} showPreview={false} />
        </Field>
        <Field label="Sıklık" htmlFor="f-freq">
          <Select id="f-freq" value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>
            {Object.entries(FREQUENCY_LABELS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={frequency === 'once' ? 'Ödeme tarihi' : 'Başlangıç (ilk ödeme)'} htmlFor="f-start" error={submitted ? errors.start : null}>
          <Input id="f-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </Field>
        {frequency !== 'once' && (
          <Field label="Bitiş (opsiyonel)" htmlFor="f-end" error={submitted ? errors.end : null}>
            <Input id="f-end" type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />
          </Field>
        )}
      </div>
      {yearly !== null && yearly > 0 && frequency !== 'once' && (
        <p className="text-xs text-zinc-500">
          Yaklaşık yıllık karşılığı: <span className="tabular-nums text-zinc-300">{formatMoney(yearly, currency)}</span>. Kesin tutar, ödeme tarihlerinin bütçe dönemine düşen kısmına göre hesaplanır.
        </p>
      )}
    </FormShell>
  );
}

// ---------------------------------------------------------------- Borç / taksit

export interface DebtFormProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (input: DebtInput) => void;
  title: string;
  initial?: Partial<DebtInput>;
  currency: CurrencyCode;
  defaultDate: ISODate;
}

export function DebtForm(props: DebtFormProps) {
  return props.open ? <DebtFormInner {...props} /> : null;
}

function DebtFormInner({ open, onClose, onSubmit, title, initial, currency, defaultDate }: DebtFormProps) {
  const [kind, setKind] = useState<DebtKind>(initial?.kind ?? 'creditCard');
  const [name, setName] = useState(initial?.name ?? DEBT_KIND_LABELS[initial?.kind ?? 'creditCard']);
  const [mode, setMode] = useState<'installment' | 'total'>('installment');
  const [amount, setAmount] = useState(initial?.installmentAmount ? amountToInput(initial.installmentAmount) : '');
  const [total, setTotal] = useState(initial?.totalInstallments ? String(initial.totalInstallments) : '');
  const [remaining, setRemaining] = useState(initial?.remainingInstallments !== undefined ? String(initial.remainingInstallments) : '');
  const [nextDate, setNextDate] = useState(initial?.nextPaymentDate ?? defaultDate);
  const [frequency, setFrequency] = useState<RecurringFrequency>(initial?.frequency ?? 'monthly');
  const [endDate, setEndDate] = useState(initial?.endDate ?? '');
  const [submitted, setSubmitted] = useState(false);

  const totalN = Number(total);
  const remainingN = remaining.trim() === '' ? totalN : Number(remaining);
  const parsedAmount = parseAmount(amount);
  const installment = parsedAmount === null ? null : mode === 'installment' ? parsedAmount : totalN > 0 ? round2(parsedAmount / totalN) : null;

  const errors = {
    name: required(name),
    amount: amountError(amount),
    total: Number.isInteger(totalN) && totalN >= 1 && totalN <= 1000 ? null : 'Toplam taksit 1–1000 arasında bir tam sayı olmalı.',
    remaining: Number.isInteger(remainingN) && remainingN >= 0 && remainingN <= totalN ? null : 'Kalan taksit 0 ile toplam taksit arasında olmalı.',
    date: isValidISODate(nextDate) ? null : 'Geçerli bir tarih seçin.',
    end: endDate && (!isValidISODate(endDate) || endDate < nextDate) ? 'Bitiş, sıradaki ödemeden önce olamaz.' : null,
  };

  const changeKind = (k: DebtKind) => {
    if (!name.trim() || name === DEBT_KIND_LABELS[kind]) setName(DEBT_KIND_LABELS[k]);
    setKind(k);
  };

  const submit = () => {
    setSubmitted(true);
    if (Object.values(errors).some(Boolean) || installment === null) return false;
    onSubmit({
      name,
      kind,
      installmentAmount: installment,
      totalInstallments: totalN,
      remainingInstallments: remainingN,
      nextPaymentDate: nextDate,
      frequency,
      endDate: endDate || undefined,
    });
    return true;
  };

  return (
    <FormShell open={open} title={title} submitLabel="Kaydet" onClose={onClose} onSubmit={submit}>
      {kind === 'creditCard' && (
        <Callout tone="info">
          Kredi kartı borcunu <strong>toplam bakiye olarak değil</strong>, her taksitli alışverişi ayrı bir plan olarak ekleyin. Aynı borcu hem bakiye hem taksit olarak girmek çift sayıma yol açar.
        </Callout>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tür" htmlFor="d-kind">
          <Select id="d-kind" value={kind} onChange={(e) => changeKind(e.target.value as DebtKind)}>
            {Object.entries(DEBT_KIND_LABELS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Ad" htmlFor="d-name" error={submitted ? errors.name : null}>
          <Input id="d-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} invalid={submitted && !!errors.name} />
        </Field>
      </div>

      <div className="inline-flex rounded-xl border border-white/[0.08] bg-black/30 p-1 text-xs" role="radiogroup" aria-label="Tutar türü">
        {(['installment', 'total'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            onClick={() => setMode(m)}
            className={`rounded-lg px-3 py-1.5 transition-colors ${mode === m ? 'bg-white/[0.1] text-zinc-50' : 'text-zinc-500 hover:text-zinc-300'}`}
          >
            {m === 'installment' ? 'Taksit tutarı' : 'Toplam borç'}
          </button>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={mode === 'installment' ? 'Taksit tutarı' : 'Toplam tutar'} htmlFor="d-amount" error={submitted ? errors.amount : null}>
          <AmountInput id="d-amount" value={amount} onChange={setAmount} currency={currency} invalid={submitted && !!errors.amount} showPreview={false} />
        </Field>
        <Field label="Toplam taksit" htmlFor="d-total" error={submitted ? errors.total : null}>
          <Input
            id="d-total"
            inputMode="numeric"
            value={total}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, '');
              // Kalan taksit toplamla aynıysa (ödenmemiş plan) birlikte güncellenir; ör. tek ödemeyi 3'e bölmek.
              if (remaining === total) setRemaining(v);
              setTotal(v);
            }} placeholder="12" invalid={submitted && !!errors.total} />
        </Field>
        <Field label="Kalan taksit" htmlFor="d-rem" error={submitted ? errors.remaining : null}>
          <Input id="d-rem" inputMode="numeric" value={remaining} onChange={(e) => setRemaining(e.target.value.replace(/\D/g, ''))} placeholder={total || '12'} invalid={submitted && !!errors.remaining} />
        </Field>
      </div>
      {mode === 'total' && installment !== null && totalN > 0 && (
        <p className="-mt-2 text-xs text-zinc-500">
          Taksit başına: <span className="tabular-nums text-zinc-300">{formatMoney(installment, currency, { precision: 'auto' })}</span>
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Sıradaki ödeme" htmlFor="d-next" error={submitted ? errors.date : null}>
          <Input id="d-next" type="date" value={nextDate} onChange={(e) => setNextDate(e.target.value)} />
        </Field>
        <Field label="Ödeme sıklığı" htmlFor="d-freq">
          <Select id="d-freq" value={frequency} onChange={(e) => setFrequency(e.target.value as RecurringFrequency)}>
            <option value="monthly">Aylık</option>
            <option value="weekly">Haftalık</option>
            <option value="yearly">Yıllık</option>
          </Select>
        </Field>
        <Field label="Bitiş (opsiyonel)" htmlFor="d-end" error={submitted ? errors.end : null}>
          <Input id="d-end" type="date" value={endDate} min={nextDate} onChange={(e) => setEndDate(e.target.value)} />
        </Field>
      </div>
      {installment !== null && remainingN > 0 && (
        <p className="text-xs text-zinc-500">
          Kalan toplam borç: <span className="tabular-nums text-zinc-300">{formatMoney(installment * remainingN, currency)}</span>. Bütçeye yalnızca dönem içine düşen taksitler yansır.
        </p>
      )}
    </FormShell>
  );
}
