import { describe, expect, it } from 'vitest';
import { createInitialData } from './defaults';
import { RESET_SNAPSHOT_KEY, applyReset, clearResetSnapshot, loadResetSnapshot, saveResetSnapshot } from './reset';
import { createMemoryStorage } from './storage';
import type { AppData } from '../types';

function sample(): AppData {
  const d = { ...createInitialData(), setupCompleted: true };
  d.settings.savingsTarget = 150_000;
  d.fixed = d.fixed.slice(0, 1);
  d.expenses = [{ id: 'e1', name: 'Kahve', amount: 120, date: '2027-01-05', category: 'restaurants', createdAt: '2027-01-05T10:00:00.000Z', updatedAt: '2027-01-05T10:00:00.000Z' }];
  d.planned = [{ id: 'p1', name: 'Tatil', amount: 25_000, category: 'travel', createdAt: '2027-01-05T10:00:00.000Z', updatedAt: '2027-01-05T10:00:00.000Z' }];
  return d;
}

describe('sıfırlama', () => {
  it('harcamalar: yalnızca gerçek harcamalar silinir', () => {
    const r = applyReset(sample(), 'expenses');
    expect(r.expenses).toEqual([]);
    expect(r.planned).toHaveLength(1);
    expect(r.settings.savingsTarget).toBe(150_000);
  });
  it('planlananlar: yalnızca planlar silinir', () => {
    const r = applyReset(sample(), 'planned');
    expect(r.planned).toEqual([]);
    expect(r.expenses).toHaveLength(1);
  });
  it('bütçe planı: ayar, sabit gider ve borçlar başlangıca döner; harcama ve planlar korunur', () => {
    const r = applyReset(sample(), 'plan');
    const init = createInitialData();
    expect(r.settings).toEqual(init.settings);
    expect(r.fixed).toEqual(init.fixed);
    expect(r.debts).toEqual(init.debts);
    expect(r.expenses).toHaveLength(1);
    expect(r.planned).toHaveLength(1);
  });
  it('her şey: başlangıç yapılandırması', () => {
    expect(applyReset(sample(), 'all')).toEqual(createInitialData());
  });
  it('orijinal veri değiştirilmez', () => {
    const d = sample();
    applyReset(d, 'all');
    expect(d.expenses).toHaveLength(1);
  });
});

describe('geri alma anlık görüntüsü', () => {
  it('kaydet → oku verinin aynısını döndürür', () => {
    const s = createMemoryStorage();
    const d = sample();
    saveResetSnapshot(s, d, 'all');
    const snap = loadResetSnapshot(s);
    expect(snap?.scope).toBe('all');
    expect(snap?.data).toEqual(d);
  });
  it('bozuk veya eksik anlık görüntü yok sayılır', () => {
    expect(loadResetSnapshot(createMemoryStorage())).toBeNull();
    expect(loadResetSnapshot(createMemoryStorage({ [RESET_SNAPSHOT_KEY]: '{bozuk' }))).toBeNull();
    expect(loadResetSnapshot(createMemoryStorage({ [RESET_SNAPSHOT_KEY]: JSON.stringify({ scope: 'x', savedAt: 'y', envelope: {} }) }))).toBeNull();
  });
  it('temizlenince kaybolur', () => {
    const s = createMemoryStorage();
    saveResetSnapshot(s, sample(), 'expenses');
    clearResetSnapshot(s);
    expect(loadResetSnapshot(s)).toBeNull();
  });
});
