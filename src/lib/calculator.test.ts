import { afterEach, describe, expect, it } from 'vitest';
import { FALLBACK_LANGUAGE, setActiveLanguage } from './locale';
import type { CalcKey } from './calculator';
import { appendKey, backspace, evaluate, formatExpression, resultToExpression } from './calculator';

const type = (keys: string, start = '') => [...keys].reduce((e, k) => appendKey(e, k as CalcKey), start);
const val = (expr: string) => {
  const r = evaluate(expr);
  return r.ok ? r.value : r.error;
};

describe('hesap makinesi: değerlendirme', () => {
  it('dört işlem ve işlem önceliği', () => {
    expect(val('2+3')).toBe(5);
    expect(val('10−4')).toBe(6);
    expect(val('6×7')).toBe(42);
    expect(val('9÷2')).toBe(4.5);
    expect(val('2+3×4')).toBe(14);
    expect(val('20−10÷4×2')).toBe(15);
  });
  it('ondalık ve kayan nokta temizliği', () => {
    expect(val('0.1+0.2')).toBe(0.3);
    expect(val('1.5×4')).toBe(6);
  });
  it('negatif başlangıç', () => {
    expect(val('−5+2')).toBe(-3);
  });
  it('yüzde kuralları', () => {
    expect(val('200+10%')).toBe(220);
    expect(val('200−25%')).toBe(150);
    expect(val('200×10%')).toBe(20);
    expect(val('50%')).toBe(0.5);
    expect(val('1000÷50%')).toBe(2000);
  });
  it('sıfıra bölme ve eksik ifade', () => {
    expect(val('5÷0')).toBe('divide-by-zero');
    expect(val('')).toBe('empty');
    expect(val('12+')).toBe(12); // sondaki operatör yok sayılır
  });
});

describe('hesap makinesi: tuş girişi', () => {
  it('operatör değiştirilir, çift ondalık engellenir', () => {
    expect(type('5+×3')).toBe('5×3');
    expect(type('1.2.3')).toBe('1.23');
    expect(type('.5')).toBe('0.5');
    expect(type('007')).toBe('7');
  });
  it('yüzde yalnızca sayıdan sonra, ardından rakam gelmez', () => {
    expect(type('%')).toBe('');
    expect(type('10%5')).toBe('10%');
    expect(type('10%+5')).toBe('10%+5');
  });
  it('başta yalnızca eksi kabul edilir', () => {
    expect(type('+5')).toBe('5');
    expect(type('−5')).toBe('−5');
  });
  it('geri silme', () => {
    expect(backspace('12+3')).toBe('12+');
  });
  it('sonuçtan devam', () => {
    expect(resultToExpression(-2.5)).toBe('−2.5');
    expect(type('+1', resultToExpression(4))).toBe('4+1');
  });
});

describe('hesap makinesi: gösterim', () => {
  afterEach(() => setActiveLanguage(FALLBACK_LANGUAGE));
  it('Türkçe biçim', () => {
    setActiveLanguage('tr');
    expect(formatExpression('1250.5+10%')).toBe('1.250,5 + %10');
    expect(formatExpression('5−3')).toBe('5 − 3');
    expect(formatExpression('−5×2')).toBe('−5 × 2');
  });
  it('İngilizce biçim', () => {
    setActiveLanguage('en');
    expect(formatExpression('1250.5+10%')).toBe('1,250.5 + 10%');
    expect(formatExpression('10%−5')).toBe('10% − 5');
    expect(formatExpression('−5×2')).toBe('−5 × 2');
  });
});
