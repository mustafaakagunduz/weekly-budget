import type { CurrencyCode } from '../types';
import { CURRENCIES, formatMoney, parseAmount } from '../lib/format';
import { Input } from './ui';

/** Türkçe sayı biçimini (5.791,50) kabul eden tutar alanı; altında yorumlanan değeri gösterir. */
export function AmountInput({
  id,
  value,
  onChange,
  currency,
  invalid,
  placeholder = '0',
  showPreview = true,
}: {
  id?: string;
  value: string;
  onChange: (v: string) => void;
  currency: CurrencyCode;
  invalid?: boolean;
  placeholder?: string;
  showPreview?: boolean;
}) {
  const parsed = parseAmount(value);
  return (
    <div>
      <div className="relative">
        <Input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={value}
          placeholder={placeholder}
          invalid={invalid}
          onChange={(e) => onChange(e.target.value)}
          className="pr-9 tabular-nums"
        />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-zinc-500">{CURRENCIES[currency].symbol}</span>
      </div>
      {showPreview && value.trim() !== '' && parsed !== null && (
        <p className="mt-1 text-xs text-zinc-500 tabular-nums">= {formatMoney(parsed, currency, { precision: 'auto' })}</p>
      )}
    </div>
  );
}
