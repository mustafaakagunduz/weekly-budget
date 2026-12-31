import { describe, expect, it } from 'vitest';
import { createExampleData } from './demo';
import { createInitialData } from './defaults';
import { BACKUP_PREFIX, STORAGE_KEY, createMemoryStorage, loadData, saveData, serializeData } from './storage';

const TODAY = '2026-12-31';

describe('LocalStorage kalıcılığı', () => {
  it('ilk açılışta boş başlangıç yapılandırması döner', () => {
    const s = createMemoryStorage();
    const r = loadData(s);
    expect(r.status).toBe('fresh');
    expect(r.data).toEqual(createInitialData());
    expect(r.data.settings.startDate).toBe('2027-01-01');
    expect(r.data.settings.endDate).toBe('2027-12-31');
  });

  it('kayıtlı ama hiç yapılandırılmamış veri de ilk açılış sayılır', () => {
    const empty = { ...createInitialData(), setupCompleted: false, fixed: [], debts: [], settings: { ...createInitialData().settings, income: { ...createInitialData().settings.income, monthlySalary: 0 } } };
    const s = createMemoryStorage({ [STORAGE_KEY]: serializeData(empty) });
    expect(loadData(s).data).toEqual(createInitialData());
  });

  it('varsayılanlar mevcut yapılandırmanın üzerine uygulanmaz', () => {
    const mine = { ...createInitialData(), setupCompleted: true };
    mine.settings.savingsTarget = 150_000;
    mine.fixed = [{ id: 'f1', name: 'Kira', kind: 'rent', amount: 10_000, frequency: 'monthly', startDate: '2027-01-01', createdAt: 'x', updatedAt: 'x' }];
    mine.fixed = mine.fixed.slice(0, 1);
    mine.expenses = [{ id: 'e1', name: 'Kahve', amount: 120, date: '2027-01-05', category: 'restaurants', createdAt: 'x', updatedAt: 'x' }];
    const s = createMemoryStorage();
    saveData(s, mine);
    const r = loadData(s);
    expect(r.status).toBe('loaded');
    expect(r.data.settings.savingsTarget).toBe(150_000);
    expect(r.data.fixed).toHaveLength(1);
    expect(r.data.expenses).toHaveLength(1);
  });

  it('surplusMode alanı olmayan eski kayıt onarılmış sayılmaz, varsayılan dağıtım kullanılır', () => {
    const mine = { ...createInitialData(), setupCompleted: true };
    const { surplusMode: _drop, ...oldSettings } = mine.settings;
    const s = createMemoryStorage({ [STORAGE_KEY]: serializeData({ ...mine, settings: oldSettings } as never) });
    const r = loadData(s);
    expect(r.status).toBe('loaded');
    expect(r.data.settings.surplusMode).toBe('distribute');
  });

  it('aktarma modu kaydedilir; geçersiz değer varsayılana döner', () => {
    const mine = { ...createInitialData(), setupCompleted: true };
    mine.settings.surplusMode = 'carry';
    const s = createMemoryStorage();
    saveData(s, mine);
    expect(loadData(s).data.settings.surplusMode).toBe('carry');
    const bad = createMemoryStorage({ [STORAGE_KEY]: serializeData({ ...mine, settings: { ...mine.settings, surplusMode: 'xyz' } } as never) });
    const r = loadData(bad);
    expect(r.status).toBe('repaired');
    expect(r.data.settings.surplusMode).toBe('distribute');
  });

  it('kaydet → oku döngüsü veriyi aynen korur', () => {
    const s = createMemoryStorage();
    const data = createExampleData(TODAY);
    expect(saveData(s, data).ok).toBe(true);
    const r = loadData(s);
    expect(r.status).toBe('loaded');
    expect(r.data).toEqual(data);
  });

  it('mevcut veri varsayılanlarla ezilmez (farklı günde açılsa bile)', () => {
    const s = createMemoryStorage();
    const data = createExampleData(TODAY);
    saveData(s, data);
    const r = loadData(s);
    expect(r.data.settings.startDate).toBe(data.settings.startDate);
    expect(r.data.expenses.length).toBe(5);
  });

  it('bozuk JSON yedeklenir', () => {
    const s = createMemoryStorage({ [STORAGE_KEY]: '{bozuk' });
    const r = loadData(s);
    expect(r.status).toBe('corrupted');
    const backups = Object.keys(s.dump()).filter((k) => k.startsWith(BACKUP_PREFIX));
    expect(backups.length).toBe(1);
    expect(s.dump()[backups[0] as string]).toBe('{bozuk');
  });

  it('bozuk tekil kayıtlar atılır, geçerliler korunur', () => {
    const data = createExampleData(TODAY);
    const raw = JSON.parse(serializeData(data));
    raw.data.expenses.push({ id: 'x', name: '', amount: -5, date: 'dün' }, null, data.expenses[0]); // geçersiz + mükerrer id
    raw.data.debts.push({ id: 'y', name: 'Eksik' });
    raw.data.settings.endDate = 'çok';
    const s = createMemoryStorage({ [STORAGE_KEY]: JSON.stringify(raw) });
    const r = loadData(s);
    expect(r.status).toBe('repaired');
    expect(r.data.expenses.length).toBe(5);
    expect(r.data.debts.length).toBe(3);
    expect(r.data.settings.endDate).toBe('2027-12-27'); // geçersiz bitiş → başlangıç + 364 gün
    expect(r.data.settings.income.monthlySalary).toBe(50_000);
  });

  it('v1 şemasından geçiş: toplam para kaybolmaz', () => {
    const v1 = {
      version: 1,
      data: {
        settings: { totalMoney: 365_303, savingsTarget: 100_000, startDate: '2026-12-28', totalWeeks: 52, currency: 'TRY' },
        expenses: [{ id: 'e1', name: 'Tatil', amount: 25_000, date: '2027-01-10', category: 'travel', createdAt: 'x', updatedAt: 'x' }],
        planned: [],
      },
    };
    const s = createMemoryStorage({ [STORAGE_KEY]: JSON.stringify(v1) });
    const r = loadData(s);
    expect(r.data.setupCompleted).toBe(true);
    expect(r.data.settings.startingBalance).toBe(365_303);
    expect(r.data.settings.savingsTarget).toBe(100_000);
    expect(r.data.expenses.length).toBe(1);
    expect(r.data.fixed).toEqual([]);
    expect(r.data.settings.startDate).toBe('2026-12-28');
    expect(r.data.settings.endDate).toBe('2027-12-26');
  });

  it('v2 şemasından geçiş: 52 haftalık dönem birebir korunur', () => {
    const v3 = createExampleData(TODAY);
    const { endDate: _e, ...settingsV2 } = v3.settings;
    const v2 = { version: 2, data: { ...v3, settings: { ...settingsV2, startDate: '2026-12-31', totalWeeks: 52 } } };
    const s = createMemoryStorage({ [STORAGE_KEY]: JSON.stringify(v2) });
    const r = loadData(s);
    expect(r.status).toBe('repaired');
    expect(r.data.settings.startDate).toBe('2026-12-28');
    expect(r.data.settings.endDate).toBe('2027-12-26');
    expect(r.data.expenses).toEqual(v3.expenses);
    expect(r.data.debts).toEqual(v3.debts);
  });
});
