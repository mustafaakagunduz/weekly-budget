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
import { DEBT_KINDS, FIXED_KINDS, FREQUENCIES, RECURRING_FREQUENCIES } from '../lib/finance-labels';
import { T, useI18n } from '../i18n/react';
import type { TFn } from '../i18n/react';
import { amountToInput, formatMoney, parseAmount, round2 } from '../lib/format';
import { defaultFirstInstallment, findPossibleDuplicate } from '../lib/budget';
import type { PlannedAllowancePreview } from '../lib/budget';
import { AmountInput } from './AmountInput';
import { Button, Field, Input, Modal, Select, Textarea, cx } from './ui';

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
  const { t } = useI18n();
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
            {t('common.cancel')}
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

const required = (t: TFn, v: string) => (v.trim() ? null : t('forms.required'));
function amountError(t: TFn, v: string): string | null {
  const n = parseAmount(v);
  if (n === null) return t('forms.invalidAmount');
  if (n <= 0) return t('forms.amountPositive');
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
  /** Verilirse (ve yeni kayıtsa) "Taksitli" seçeneği çıkar; taksitli alışveriş borç olarak kaydedilir. */
  onSubmitInstallment?: (input: DebtInput) => void;
  /** Verilirse, `initial` olsa da "Taksitli" seçeneği çıkar; 2+ ise taksitli ve bu taksit sayısıyla açılır. */
  initialInstallments?: number;
}

export function ExpenseForm(props: ExpenseFormProps) {
  return props.open ? <ExpenseFormInner {...props} /> : null;
}

function ExpenseFormInner({ open, onClose, onSubmit, title, submitLabel, initial, currency, today, periodStart, periodEnd, fixed = [], debts = [], maxDate, requireChoice = false, onSubmitInstallment, initialInstallments }: ExpenseFormProps) {
  const [name, setName] = useState(initial?.name ?? '');
  const [amount, setAmount] = useState(initial?.amount ? amountToInput(initial.amount) : '');
  const [date, setDate] = useState(initial?.date ?? (requireChoice ? '' : today));
  const { t } = useI18n();
  const [category, setCategory] = useState<CategoryId | ''>(initial?.category ?? (requireChoice ? '' : 'daily'));
  const [note, setNote] = useState(initial?.note ?? '');
  const [submitted, setSubmitted] = useState(false);
  const canInstall = !!onSubmitInstallment && (!initial || initialInstallments !== undefined);
  const [installment, setInstallment] = useState((initialInstallments ?? 0) >= 2);
  const [count, setCount] = useState((initialInstallments ?? 0) >= 2 ? String(initialInstallments) : '');
  // Kullanıcı ilk taksit tarihini değiştirmedikçe alışveriş tarihinden bir ay sonrası önerilir.
  const [firstDate, setFirstDate] = useState('');
  const effectiveFirst = firstDate || (isValidISODate(date) ? (defaultFirstInstallment(date) ?? '') : '');
  const [kind, setKind] = useState<DebtKind>('creditCard');

  const countN = Number(count);
  const parsedTotal = parseAmount(amount);
  const perInstallment = parsedTotal !== null && Number.isInteger(countN) && countN >= 2 ? round2(parsedTotal / countN) : null;

  const errors = {
    name: required(t, name),
    amount: amountError(t, amount),
    category: category ? null : t('forms.chooseCategory'),
    date: !isValidISODate(date) ? t('forms.invalidDate') : maxDate && date > maxDate ? t('forms.onlyPastExpenses') : null,
    count: !installment || (Number.isInteger(countN) && countN >= 2 && countN <= 1000) ? null : t('forms.installmentCountRange'),
    first: !installment || (isValidISODate(effectiveFirst) && effectiveFirst >= date) ? null : t('forms.firstInstallmentInvalid'),
  };
  const outside = !installment && isValidISODate(date) && (date < periodStart || date > periodEnd);
  const dup = installment ? null : findPossibleDuplicate(parseAmount(amount) ?? 0, fixed, debts);

  const submit = () => {
    setSubmitted(true);
    if (Object.values(errors).some(Boolean) || !category) return false;
    if (installment && onSubmitInstallment && perInstallment !== null) {
      onSubmitInstallment({
        name,
        kind,
        installmentAmount: perInstallment,
        totalInstallments: countN,
        remainingInstallments: countN,
        nextPaymentDate: effectiveFirst,
        frequency: 'monthly',
        category,
        purchaseDate: date,
      });
      return true;
    }
    onSubmit({ name, amount: parseAmount(amount) as number, date, category, note });
    return true;
  };

  return (
    <FormShell open={open} title={title} submitLabel={submitLabel ?? t('common.save')} onClose={onClose} onSubmit={submit}>
      <Field label={t('forms.expenseName')} htmlFor="e-name" error={submitted ? errors.name : null}>
        <Input id="e-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('forms.expenseNamePlaceholder')} maxLength={200} invalid={submitted && !!errors.name} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={installment ? t('forms.totalAmount') : t('forms.amount')} htmlFor="e-amount" error={submitted ? errors.amount : null}>
          <AmountInput id="e-amount" value={amount} onChange={setAmount} currency={currency} invalid={submitted && !!errors.amount} />
        </Field>
        <Field label={installment ? t('forms.purchaseDate') : t('forms.date')} htmlFor="e-date" error={submitted ? errors.date : null}>
          <Input id="e-date" type="date" value={date} max={maxDate} onChange={(e) => setDate(e.target.value)} invalid={submitted && !!errors.date} />
        </Field>
      </div>
      <Field label={t('forms.category')} htmlFor="e-cat" error={submitted ? errors.category : null}>
        <Select id="e-cat" value={category} onChange={(e) => setCategory(e.target.value as CategoryId)} className={submitted && errors.category ? 'border-rose-500/60' : undefined}>
          {category === '' && (
            <option value="" disabled>
              {t('forms.categoryPlaceholder')}
            </option>
          )}
          {CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {t(`categories.${c.id}`)}
            </option>
          ))}
        </Select>
      </Field>
      {canInstall && (
        <label className="flex cursor-pointer items-center gap-2.5 text-sm text-zinc-300">
          <input type="checkbox" checked={installment} onChange={(e) => setInstallment(e.target.checked)} className="h-4 w-4 accent-emerald-400" />
          {t('forms.installmentToggle')}
        </label>
      )}
      {installment ? (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t('forms.installmentCount')} htmlFor="e-count" error={submitted ? errors.count : null}>
              <Input id="e-count" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, ''))} placeholder="6" invalid={submitted && !!errors.count} />
            </Field>
            <Field label={t('forms.firstInstallment')} htmlFor="e-first" error={submitted ? errors.first : null}>
              <Input id="e-first" type="date" value={effectiveFirst} min={date || undefined} onChange={(e) => setFirstDate(e.target.value)} invalid={submitted && !!errors.first} />
            </Field>
            <Field label={t('forms.paymentMethod')} htmlFor="e-kind">
              <Select id="e-kind" value={kind} onChange={(e) => setKind(e.target.value as DebtKind)}>
                {DEBT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {t(`debtKind.${k}`)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          {perInstallment !== null && (
            <p className="-mt-2 text-xs text-zinc-500">
              <T
                k="forms.installmentPreview"
                values={{ count: countN, amount: formatMoney(perInstallment, currency, { precision: 'auto' }) }}
                components={{ hl: <span className="tabular-nums text-zinc-300" /> }}
              />
            </p>
          )}
          <Callout tone="info">{t('forms.installmentInfo')}</Callout>
        </>
      ) : (
        <Field label={t('forms.noteOptional')} htmlFor="e-note">
          <Textarea id="e-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={2} />
        </Field>
      )}
      {outside && (
        <Callout>
          <T k="forms.outsidePeriod" values={{ start: formatISODate(periodStart), end: formatISODate(periodEnd) }} components={{ strong: <strong /> }} />
        </Callout>
      )}
      {dup && (
        <Callout tone="info">{t(dup.kind === 'fixed' ? 'forms.duplicateFixed' : 'forms.duplicateDebt', { name: dup.name })}</Callout>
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
  /** Girilen tutarın tahmini haftalık hakka etkisi (not alanının altında gösterilir). */
  previewAllowance?: (input: Pick<PlannedInput, 'amount' | 'targetDate' | 'installments'>) => PlannedAllowancePreview | null;
}

export function PlannedForm(props: PlannedFormProps) {
  return props.open ? <PlannedFormInner {...props} /> : null;
}

function PlannedFormInner({ open, onClose, onSubmit, title, initial, currency, previewAllowance }: PlannedFormProps) {
  const [name, setName] = useState(initial?.name ?? '');
  const [amount, setAmount] = useState(initial?.amount ? amountToInput(initial.amount) : '');
  const [targetDate, setTargetDate] = useState(initial?.targetDate ?? '');
  const { t } = useI18n();
  const [category, setCategory] = useState<CategoryId>(initial?.category ?? 'other');
  const [note, setNote] = useState(initial?.note ?? '');
  const [installment, setInstallment] = useState((initial?.installments ?? 0) >= 2);
  const [count, setCount] = useState(initial?.installments ? String(initial.installments) : '');
  const [submitted, setSubmitted] = useState(false);

  const countN = Number(count);
  const parsedTotal = parseAmount(amount);
  const perInstallment = installment && parsedTotal !== null && Number.isInteger(countN) && countN >= 2 ? round2(parsedTotal / countN) : null;
  const firstInstallment = installment && isValidISODate(targetDate) ? defaultFirstInstallment(targetDate) : null;

  const errors = {
    name: required(t, name),
    amount: amountError(t, amount),
    date: targetDate && !isValidISODate(targetDate) ? t('forms.invalidDate') : installment && !targetDate ? t('forms.plannedInstallmentDateRequired') : null,
    count: !installment || (Number.isInteger(countN) && countN >= 2 && countN <= 1000) ? null : t('forms.installmentCountRange'),
  };

  const validForPreview = parsedTotal !== null && parsedTotal > 0 && !errors.date && !errors.count;
  const preview =
    previewAllowance && validForPreview
      ? previewAllowance({ amount: parsedTotal, targetDate: isValidISODate(targetDate) ? targetDate : undefined, installments: installment ? countN : undefined })
      : null;

  const submit = () => {
    setSubmitted(true);
    if (Object.values(errors).some(Boolean)) return false;
    onSubmit({ name, amount: parseAmount(amount) as number, targetDate: targetDate || undefined, installments: installment ? countN : undefined, category, note });
    return true;
  };

  return (
    <FormShell open={open} title={title} submitLabel={t('common.save')} onClose={onClose} onSubmit={submit}>
      <Field label={t('forms.plannedName')} htmlFor="p-name" error={submitted ? errors.name : null}>
        <Input id="p-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('forms.plannedNamePlaceholder')} maxLength={200} invalid={submitted && !!errors.name} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={installment ? t('forms.estimatedTotal') : t('forms.estimatedAmount')} htmlFor="p-amount" error={submitted ? errors.amount : null}>
          <AmountInput id="p-amount" value={amount} onChange={setAmount} currency={currency} invalid={submitted && !!errors.amount} />
        </Field>
        <Field label={installment ? t('forms.plannedDate') : t('forms.plannedDateOptional')} htmlFor="p-date" error={submitted ? errors.date : null}>
          <Input id="p-date" type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} invalid={submitted && !!errors.date} />
        </Field>
      </div>
      <Field label={t('forms.category')} htmlFor="p-cat">
        <Select id="p-cat" value={category} onChange={(e) => setCategory(e.target.value as CategoryId)}>
          {CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {t(`categories.${c.id}`)}
            </option>
          ))}
        </Select>
      </Field>
      <label className="flex cursor-pointer items-center gap-2.5 text-sm text-zinc-300">
        <input type="checkbox" checked={installment} onChange={(e) => setInstallment(e.target.checked)} className="h-4 w-4 accent-emerald-400" />
        {t('forms.installmentToggle')}
      </label>
      {installment && (
        <>
          <Field label={t('forms.installmentCount')} htmlFor="p-count" error={submitted ? errors.count : null}>
            <Input id="p-count" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, ''))} placeholder="3" invalid={submitted && !!errors.count} />
          </Field>
          {perInstallment !== null && (
            <p className="-mt-2 text-xs text-zinc-500">
              <T
                k="forms.installmentPreview"
                values={{ count: countN, amount: formatMoney(perInstallment, currency, { precision: 'auto' }) }}
                components={{ hl: <span className="tabular-nums text-zinc-300" /> }}
              />
              {firstInstallment && ` · ${t('forms.plannedFirstInstallment', { date: formatISODate(firstInstallment) })}`}
            </p>
          )}
          <Callout tone="info">{t('forms.plannedInstallmentInfo')}</Callout>
        </>
      )}
      <Field label={t('forms.noteOptional')} htmlFor="p-note">
        <Textarea id="p-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={2} />
      </Field>
      {preview && (
        <div className="grid grid-cols-2 gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3.5 py-3">
          <div>
            <p className="text-[11px] text-zinc-500">{t('forms.plannedAllowanceReduction')}</p>
            <p className={cx('mt-0.5 text-sm font-semibold tabular-nums', preview.reduction > 0.005 ? 'text-amber-300' : 'text-zinc-300')}>
              {preview.reduction > 0.005 ? `−${formatMoney(preview.reduction, currency)}` : t('forms.plannedAllowanceNoEffect')}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-zinc-500">{t('forms.plannedAllowanceNew')}</p>
            <p className={cx('mt-0.5 text-sm font-semibold tabular-nums', preview.after < 0 ? 'text-rose-300' : 'text-emerald-300')}>
              {formatMoney(preview.after, currency)}
              <span className="ml-1.5 text-[11px] font-normal text-zinc-600 line-through">{formatMoney(preview.before, currency)}</span>
            </p>
          </div>
          <p className="col-span-2 text-[11px] text-zinc-600">{t('forms.plannedAllowanceHint')}</p>
        </div>
      )}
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
  const { t } = useI18n();
  const kindLabel = (k: FixedKind) => t(`fixedKind.${k}`);
  const [kind, setKind] = useState<FixedKind>(initial?.kind ?? 'rent');
  const [name, setName] = useState(initial?.name ?? kindLabel(initial?.kind ?? 'rent'));
  const [amount, setAmount] = useState(initial?.amount ? amountToInput(initial.amount) : '');
  const [frequency, setFrequency] = useState<Frequency>(initial?.frequency ?? 'monthly');
  const [startDate, setStartDate] = useState(initial?.startDate ?? defaultStart);
  const [endDate, setEndDate] = useState(initial?.endDate ?? '');
  const [submitted, setSubmitted] = useState(false);

  const errors = {
    name: required(t, name),
    amount: amountError(t, amount),
    start: isValidISODate(startDate) ? null : t('forms.invalidDate'),
    end: endDate && (!isValidISODate(endDate) || endDate < startDate) ? t('forms.endBeforeStart') : null,
  };

  const changeKind = (k: FixedKind) => {
    // Ad, türün varsayılan adıysa türle birlikte güncellenir.
    if (!name.trim() || name === kindLabel(kind)) setName(kindLabel(k));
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
    <FormShell open={open} title={title} submitLabel={t('common.save')} onClose={onClose} onSubmit={submit}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('forms.kind')} htmlFor="f-kind">
          <Select id="f-kind" value={kind} onChange={(e) => changeKind(e.target.value as FixedKind)}>
            {FIXED_KINDS.map((k) => (
              <option key={k} value={k}>
                {kindLabel(k)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('forms.name')} htmlFor="f-name" error={submitted ? errors.name : null}>
          <Input id="f-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} invalid={submitted && !!errors.name} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('forms.amount')} htmlFor="f-amount" error={submitted ? errors.amount : null}>
          <AmountInput id="f-amount" value={amount} onChange={setAmount} currency={currency} invalid={submitted && !!errors.amount} showPreview={false} />
        </Field>
        <Field label={t('forms.frequency')} htmlFor="f-freq">
          <Select id="f-freq" value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>
            {FREQUENCIES.map((f) => (
              <option key={f} value={f}>
                {t(`frequency.${f}`)}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={frequency === 'once' ? t('forms.paymentDate') : t('forms.startFirstPayment')} htmlFor="f-start" error={submitted ? errors.start : null}>
          <Input id="f-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </Field>
        {frequency !== 'once' && (
          <Field label={t('forms.endOptional')} htmlFor="f-end" error={submitted ? errors.end : null}>
            <Input id="f-end" type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />
          </Field>
        )}
      </div>
      {yearly !== null && yearly > 0 && frequency !== 'once' && (
        <p className="text-xs text-zinc-500">
          <T k="forms.yearlyApprox" values={{ amount: formatMoney(yearly, currency) }} components={{ hl: <span className="tabular-nums text-zinc-300" /> }} />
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
  const { t } = useI18n();
  const kindLabel = (k: DebtKind) => t(`debtKind.${k}`);
  const [kind, setKind] = useState<DebtKind>(initial?.kind ?? 'creditCard');
  const [name, setName] = useState(initial?.name ?? kindLabel(initial?.kind ?? 'creditCard'));
  const [mode, setMode] = useState<'installment' | 'total'>('installment');
  const [amount, setAmount] = useState(initial?.installmentAmount ? amountToInput(initial.installmentAmount) : '');
  const [total, setTotal] = useState(initial?.totalInstallments ? String(initial.totalInstallments) : '');
  const [remaining, setRemaining] = useState(initial?.remainingInstallments !== undefined ? String(initial.remainingInstallments) : '');
  const [nextDate, setNextDate] = useState(initial?.nextPaymentDate ?? defaultDate);
  const [frequency, setFrequency] = useState<RecurringFrequency>(initial?.frequency ?? 'monthly');
  const [endDate, setEndDate] = useState(initial?.endDate ?? '');
  const [category, setCategory] = useState<CategoryId | ''>(initial?.category ?? '');
  const [submitted, setSubmitted] = useState(false);

  const totalN = Number(total);
  const remainingN = remaining.trim() === '' ? totalN : Number(remaining);
  const parsedAmount = parseAmount(amount);
  const installment = parsedAmount === null ? null : mode === 'installment' ? parsedAmount : totalN > 0 ? round2(parsedAmount / totalN) : null;

  const errors = {
    name: required(t, name),
    amount: amountError(t, amount),
    total: Number.isInteger(totalN) && totalN >= 1 && totalN <= 1000 ? null : t('forms.totalInstallmentsRange'),
    remaining: Number.isInteger(remainingN) && remainingN >= 0 && remainingN <= totalN ? null : t('forms.remainingInstallmentsRange'),
    date: isValidISODate(nextDate) ? null : t('forms.invalidDate'),
    end: endDate && (!isValidISODate(endDate) || endDate < nextDate) ? t('forms.endBeforeNextPayment') : null,
  };

  const changeKind = (k: DebtKind) => {
    if (!name.trim() || name === kindLabel(kind)) setName(kindLabel(k));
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
      category: category || undefined,
      purchaseDate: initial?.purchaseDate,
    });
    return true;
  };

  return (
    <FormShell open={open} title={title} submitLabel={t('common.save')} onClose={onClose} onSubmit={submit}>
      {kind === 'creditCard' && (
        <Callout tone="info">
          <T k="forms.creditCardInfo" components={{ strong: <strong /> }} />
        </Callout>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('forms.kind')} htmlFor="d-kind">
          <Select id="d-kind" value={kind} onChange={(e) => changeKind(e.target.value as DebtKind)}>
            {DEBT_KINDS.map((k) => (
              <option key={k} value={k}>
                {kindLabel(k)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('forms.name')} htmlFor="d-name" error={submitted ? errors.name : null}>
          <Input id="d-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} invalid={submitted && !!errors.name} />
        </Field>
      </div>
      <Field label={t('forms.spendingCategoryOptional')} htmlFor="d-cat" hint={t('forms.spendingCategoryHint')}>
        <Select id="d-cat" value={category} onChange={(e) => setCategory(e.target.value as CategoryId | '')}>
          <option value="">{t('forms.noCategory')}</option>
          {CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {t(`categories.${c.id}`)}
            </option>
          ))}
        </Select>
      </Field>

      <div className="inline-flex rounded-xl border border-white/[0.08] bg-black/30 p-1 text-xs" role="radiogroup" aria-label={t('forms.amountType')}>
        {(['installment', 'total'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            onClick={() => setMode(m)}
            className={`rounded-lg px-3 py-1.5 transition-colors ${mode === m ? 'bg-white/[0.1] text-zinc-50' : 'text-zinc-500 hover:text-zinc-300'}`}
          >
            {m === 'installment' ? t('forms.installmentAmount') : t('forms.totalDebt')}
          </button>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={mode === 'installment' ? t('forms.installmentAmount') : t('forms.totalAmount')} htmlFor="d-amount" error={submitted ? errors.amount : null}>
          <AmountInput id="d-amount" value={amount} onChange={setAmount} currency={currency} invalid={submitted && !!errors.amount} showPreview={false} />
        </Field>
        <Field label={t('forms.totalInstallments')} htmlFor="d-total" error={submitted ? errors.total : null}>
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
        <Field label={t('forms.remainingInstallments')} htmlFor="d-rem" error={submitted ? errors.remaining : null}>
          <Input id="d-rem" inputMode="numeric" value={remaining} onChange={(e) => setRemaining(e.target.value.replace(/\D/g, ''))} placeholder={total || '12'} invalid={submitted && !!errors.remaining} />
        </Field>
      </div>
      {mode === 'total' && installment !== null && totalN > 0 && (
        <p className="-mt-2 text-xs text-zinc-500">
          <T k="forms.perInstallment" values={{ amount: formatMoney(installment, currency, { precision: 'auto' }) }} components={{ hl: <span className="tabular-nums text-zinc-300" /> }} />
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t('forms.nextPayment')} htmlFor="d-next" error={submitted ? errors.date : null}>
          <Input id="d-next" type="date" value={nextDate} onChange={(e) => setNextDate(e.target.value)} />
        </Field>
        <Field label={t('forms.paymentFrequency')} htmlFor="d-freq">
          <Select id="d-freq" value={frequency} onChange={(e) => setFrequency(e.target.value as RecurringFrequency)}>
            {RECURRING_FREQUENCIES.map((f) => (
              <option key={f} value={f}>
                {t(`frequency.${f}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('forms.endOptional')} htmlFor="d-end" error={submitted ? errors.end : null}>
          <Input id="d-end" type="date" value={endDate} min={nextDate} onChange={(e) => setEndDate(e.target.value)} />
        </Field>
      </div>
      {installment !== null && remainingN > 0 && (
        <p className="text-xs text-zinc-500">
          <T k="forms.remainingDebtTotal" values={{ amount: formatMoney(installment * remainingN, currency) }} components={{ hl: <span className="tabular-nums text-zinc-300" /> }} />
        </p>
      )}
    </FormShell>
  );
}
