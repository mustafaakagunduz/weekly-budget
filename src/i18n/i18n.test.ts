import { afterEach, describe, expect, it } from 'vitest';
import i18n, { detectBrowserLanguage } from './index';
import { en } from './locales/en';
import { tr } from './locales/tr';
import { getActiveLanguage, toAppLanguage } from '../lib/locale';

type Tree = { [k: string]: string | Tree };

function leaves(tree: Tree, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(tree)) {
    if (typeof v === 'string') out.set(prefix + k, v);
    else for (const [kk, vv] of leaves(v, `${prefix}${k}.`)) out.set(kk, vv);
  }
  return out;
}

const placeholders = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
const tags = (s: string) => [...s.matchAll(/<\/?(\w+)>/g)].map((m) => m[0]).sort();

describe('dil algılama', () => {
  const nav = (languages: string[], language = languages[0] ?? '') => ({ languages, language });

  it('tarayıcı Türkçe ise Türkçe', () => {
    expect(detectBrowserLanguage(nav(['tr-TR', 'en-US']))).toBe('tr');
    expect(detectBrowserLanguage(nav(['tr']))).toBe('tr');
  });
  it('tarayıcı İngilizce ise İngilizce', () => {
    expect(detectBrowserLanguage(nav(['en-GB', 'tr-TR']))).toBe('en');
  });
  it('desteklenmeyen birincil dil → İngilizce (ikincil dile bakılmaz)', () => {
    expect(detectBrowserLanguage(nav(['de-DE', 'tr-TR']))).toBe('en');
    expect(detectBrowserLanguage(nav(['fr']))).toBe('en');
  });
  it('dil bilgisi yoksa İngilizce', () => {
    expect(detectBrowserLanguage(nav([], ''))).toBe('en');
    expect(detectBrowserLanguage(undefined)).toBe('en');
  });
  it('etiket dönüştürme', () => {
    expect(toAppLanguage('TR')).toBe('tr');
    expect(toAppLanguage('en_US')).toBe('en');
    expect(toAppLanguage('az')).toBeNull();
  });
});

describe('çeviri dosyaları', () => {
  const trLeaves = leaves(tr as Tree);
  const enLeaves = leaves(en as Tree);

  it('aynı anahtarlara sahip', () => {
    expect([...enLeaves.keys()].sort()).toEqual([...trLeaves.keys()].sort());
  });
  it('boş metin yok', () => {
    for (const [k, v] of [...trLeaves, ...enLeaves]) expect(v.trim(), k).not.toBe('');
  });
  it('değişkenler ve etiketler iki dilde aynı', () => {
    for (const [k, v] of trLeaves) {
      const other = enLeaves.get(k) ?? '';
      expect(placeholders(other), k).toEqual(placeholders(v));
      expect(tags(other), k).toEqual(tags(v));
    }
  });
});

describe('i18next', () => {
  afterEach(() => void i18n.changeLanguage('en'));

  it('dil değişince etkin yerel ayar da değişir', async () => {
    await i18n.changeLanguage('tr');
    expect(getActiveLanguage()).toBe('tr');
    expect(i18n.t('nav.settings.label')).toBe('Ayarlar');
    await i18n.changeLanguage('en');
    expect(getActiveLanguage()).toBe('en');
    expect(i18n.t('nav.settings.label')).toBe('Settings');
  });
  it('İngilizcede tekil/çoğul', async () => {
    await i18n.changeLanguage('en');
    expect(i18n.t('expenses.records', { count: 1 })).toBe('1 record');
    expect(i18n.t('expenses.records', { count: 3 })).toBe('3 records');
  });
  it('Türkçede çoğul eki yok', async () => {
    await i18n.changeLanguage('tr');
    expect(i18n.t('expenses.records', { count: 3 })).toBe('3 kayıt');
  });
});
