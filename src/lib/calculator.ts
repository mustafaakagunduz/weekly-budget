/**
 * Hesap makinesi mantığı — bütçe hesaplarından tamamen bağımsızdır, hiçbir kaydı değiştirmez.
 *
 * İfade, iç biçimde tutulan bir metindir: rakamlar, '.', ve operatörler + − × ÷ %.
 * `eval` kullanılmaz; ifade token'lara ayrılıp öncelik kurallarıyla hesaplanır.
 *
 * Yüzde kuralları (standart hesap makinesi davranışı):
 *   200 + %10 → 200 + 20 = 220   (toplama/çıkarmada soldaki değerin yüzdesi)
 *   200 × %10 → 200 × 0,1 = 20   (çarpma/bölmede yüzde = sayı / 100)
 *   %50       → 0,5
 */

import { getActiveLanguage, getIntlLocale } from './locale';
import { decimalSeparator } from './format';

export const OPERATORS = ['+', '−', '×', '÷'] as const;
export type Operator = (typeof OPERATORS)[number];

const isOperator = (c: string | undefined): c is Operator => c !== undefined && (OPERATORS as readonly string[]).includes(c);
const isDigit = (c: string | undefined) => c !== undefined && c >= '0' && c <= '9';

interface NumToken {
  type: 'num';
  value: number;
  percent: boolean;
}
type Token = NumToken | { type: 'op'; op: Operator };

/** İfadeyi token'lara ayırır. Baştaki '−' negatif sayı kabul edilir. Geçersizse null. */
export function tokenize(expr: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const c = expr[i];
    const prev = tokens[tokens.length - 1];
    if (isDigit(c) || c === '.' || (c === '−' && (!prev || prev.type === 'op') && (isDigit(expr[i + 1]) || expr[i + 1] === '.'))) {
      let j = i + (c === '−' ? 1 : 0);
      while (j < expr.length && (isDigit(expr[j]) || expr[j] === '.')) j++;
      const raw = expr.slice(i, j).replace('−', '-');
      if ((raw.match(/\./g) ?? []).length > 1 || raw === '.' || raw === '-.') return null;
      const value = Number(raw);
      if (!Number.isFinite(value)) return null;
      const percent = expr[j] === '%';
      tokens.push({ type: 'num', value, percent });
      i = j + (percent ? 1 : 0);
    } else if (isOperator(c)) {
      if (!prev || prev.type === 'op') return null;
      tokens.push({ type: 'op', op: c });
      i++;
    } else return null;
  }
  return tokens;
}

export type EvalResult = { ok: true; value: number } | { ok: false; error: 'empty' | 'incomplete' | 'divide-by-zero' | 'invalid' };

/** İfadeyi hesaplar. Sondaki operatör yok sayılır (yazarken canlı sonuç göstermek için). */
export function evaluate(expr: string): EvalResult {
  let trimmed = expr;
  while (isOperator(trimmed[trimmed.length - 1])) trimmed = trimmed.slice(0, -1);
  if (trimmed === '' || trimmed === '−') return { ok: false, error: 'empty' };

  const tokens = tokenize(trimmed);
  if (!tokens || tokens.length === 0) return { ok: false, error: 'invalid' };
  if (tokens[tokens.length - 1]?.type !== 'num') return { ok: false, error: 'incomplete' };

  // Çarpma/bölme grupları (terimler) ve aralarındaki toplama/çıkarma operatörleri.
  const groups: NumToken[][] = [[]];
  const groupOps: Array<Operator | null> = [];
  const factorOps: Operator[][] = [[]];
  let pendingAdd: Operator | null = null;
  for (const t of tokens) {
    if (t.type === 'num') {
      groups[groups.length - 1]?.push(t);
      if (groupOps.length < groups.length) groupOps.push(pendingAdd);
    } else if (t.op === '+' || t.op === '−') {
      groups.push([]);
      factorOps.push([]);
      pendingAdd = t.op;
    } else factorOps[factorOps.length - 1]?.push(t.op);
  }

  let total = 0;
  for (let g = 0; g < groups.length; g++) {
    const group = groups[g] as NumToken[];
    const ops = factorOps[g] as Operator[];
    const addOp = groupOps[g];
    let term: number;

    if (group.length === 1 && group[0]?.percent && g > 0) {
      // "a + b%" → a'nın b yüzdesi
      term = (total * group[0].value) / 100;
    } else {
      const factor = (t: NumToken) => (t.percent ? t.value / 100 : t.value);
      term = factor(group[0] as NumToken);
      for (let k = 1; k < group.length; k++) {
        const v = factor(group[k] as NumToken);
        if (ops[k - 1] === '÷') {
          if (v === 0) return { ok: false, error: 'divide-by-zero' };
          term /= v;
        } else term *= v;
      }
    }
    total = g === 0 ? term : addOp === '−' ? total - term : total + term;
  }

  if (!Number.isFinite(total)) return { ok: false, error: 'invalid' };
  // Kayan nokta gürültüsünü temizle (0,1 + 0,2 = 0,3).
  return { ok: true, value: Number(total.toPrecision(12)) };
}

/** Son sayı (yüzde işaretiyle birlikte) — ondalık ve yüzde kurallarını uygulamak için. */
function lastNumber(expr: string): string {
  const m = /−?[\d.]*%?$/.exec(expr);
  return m ? m[0] : '';
}

export type CalcKey = Operator | '.' | '%' | `${number}`;

/** Bir tuşu ifadeye kurallara uygun şekilde ekler; uygun değilse ifadeyi değiştirmez. */
export function appendKey(expr: string, key: CalcKey): string {
  const last = expr[expr.length - 1];
  const num = lastNumber(expr);

  if (isOperator(key)) {
    if (expr === '') return key === '−' ? '−' : expr; // yalnızca negatif başlangıç
    if (expr === '−') return expr;
    if (isOperator(last)) {
      // Operatörü değiştir; "×−" gibi negatif çarpanlara izin verme (sade tutuyoruz).
      const base = expr.slice(0, -1);
      return base === '' ? expr : base + key;
    }
    if (last === '.') return expr.slice(0, -1) + key;
    return expr + key;
  }

  if (key === '.') {
    if (num.includes('.') || num.endsWith('%')) return expr;
    return expr + (isDigit(last) ? '.' : '0.');
  }

  if (key === '%') {
    if (!isDigit(last) && last !== '.') return expr;
    return (last === '.' ? expr.slice(0, -1) : expr) + '%';
  }

  // Rakam
  if (last === '%') return expr; // yüzdeden sonra doğrudan rakam gelmez
  const digits = num.replace('−', '');
  if (digits === '0') return expr.slice(0, -1) + key; // baştaki sıfırı değiştir
  if (digits.replace('.', '').length >= 15) return expr; // aşırı uzun sayıları engelle
  return expr + key;
}

export function backspace(expr: string): string {
  return expr.slice(0, -1);
}

/** Bir sonucu iç ifade biçimine çevirir (eşittir sonrası hesaba devam edebilmek için). */
export function resultToExpression(value: number): string {
  const s = Number.isInteger(value) ? String(value) : String(Number(value.toPrecision(12)));
  if (s.includes('e')) return ''; // bilimsel gösterim — devam ettirilemez
  return s.replace('-', '−');
}

const resultFormatters = new Map<string, Intl.NumberFormat>();
const intFormatters = new Map<string, Intl.NumberFormat>();
function cached(map: Map<string, Intl.NumberFormat>, opts: Intl.NumberFormatOptions): Intl.NumberFormat {
  const locale = getIntlLocale();
  let f = map.get(locale);
  if (!f) {
    f = new Intl.NumberFormat(locale, opts);
    map.set(locale, f);
  }
  return f;
}

export function formatResult(value: number): string {
  return cached(resultFormatters, { maximumFractionDigits: 8 }).format(value);
}

/**
 * İfadeyi etkin dilin biçiminde gösterir:
 *   tr: "1250.5+10%" → "1.250,5 + %10"
 *   en: "1250.5+10%" → "1,250.5 + 10%"
 */
export function formatExpression(expr: string): string {
  const lang = getActiveLanguage();
  const sep = decimalSeparator(lang);
  const intFmt = cached(intFormatters, {});
  return expr
    .replace(/(−?)(\d*\.?\d*)(%?)/g, (match, sign: string, n: string, pct: string) => {
      if (!n) return match;
      const [int = '', frac] = n.split('.');
      const intPart = int ? intFmt.format(Number(int)) : '0';
      const body = frac !== undefined ? `${intPart}${sep}${frac}` : intPart;
      if (!pct) return `${sign}${body}`;
      return lang === 'tr' ? `${sign}%${body}` : `${sign}${body}%`;
    })
    .replace(/([+×÷])|(?<=[\d,.%])−/g, (op) => ` ${op} `);
}
