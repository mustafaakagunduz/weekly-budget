/**
 * `developer` hesabını örnek veriyle doldurur (hesap yoksa açar, varsa verisinin TAMAMINI değiştirir).
 * Ayarlar, sabit giderler ve borçlar "mustafa" hesabındaki gerçek yapı örnek alınarak hazırlandı;
 * harcamalar 1 Ocak – 19 Mayıs 2027 arası için sabit tohumlu rastgele üretilir (her çalıştırmada aynı).
 * Uygulama bu hesabı 19 Mayıs 2027'deymiş gibi gösterir (SIMULATED_TODAY, src/state/BudgetContext.tsx).
 *
 *   node scripts/seed-developer.ts [taban-url]     (varsayılan: canlı site)
 *   node scripts/seed-developer.ts --dry           (yüklemeden veriyi JSON olarak yazdırır)
 */

const DRY = process.argv.includes('--dry');
const BASE = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'https://weekly-budget-five-iota.vercel.app';
const USERNAME = 'developer';
const TODAY = '2027-05-19';

type Category = 'daily' | 'groceries' | 'restaurants' | 'transport' | 'social' | 'shopping' | 'tech' | 'travel' | 'other';

// ---------------------------------------------------------------- yardımcılar

const DAY = 86_400_000;
const toDay = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY;
const toISO = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);
const stamp = (iso: string, hour = 12) => `${iso}T${String(hour).padStart(2, '0')}:00:00.000Z`;

/** Sabit tohumlu rastgele sayı üreteci (mulberry32). */
let seed = 20270519;
function rand(): number {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (min: number, max: number, step = 5) => Math.round((min + rand() * (max - min)) / step) * step;
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)] as T;

// ---------------------------------------------------------------- veri

const created = stamp('2027-01-01', 9);
let n = 0;
const id = (prefix: string) => `${prefix}-${String(++n).padStart(4, '0')}`;

const settings = {
  startDate: '2027-01-01',
  endDate: '2027-12-31',
  currency: 'TRY',
  income: { monthlySalary: 80_000, salaryMonths: 12, payFrequency: 'monthly', extraMonthlyIncome: 3_000, extraIncomeMonths: 12 },
  savingsTarget: 200_000,
  startingBalance: 30_000,
  surplusMode: 'carry',
};

const fixed = [
  { name: 'Kira', kind: 'rent', amount: 31_000, startDate: '2027-01-24' },
  { name: 'Telefon faturası', kind: 'phone', amount: 777, startDate: '2027-01-16' },
  { name: 'Spoti + YT', kind: 'subscription', amount: 250, startDate: '2027-01-15' },
  { name: 'İnternet', kind: 'internet', amount: 650, startDate: '2027-01-20' },
  { name: 'Elektrik + su + doğalgaz', kind: 'utilities', amount: 2_400, startDate: '2027-01-10' },
].map((f) => ({ ...f, id: id('fixed'), frequency: 'monthly', createdAt: created, updatedAt: created }));

const debt = (name: string, kind: string, installmentAmount: number, total: number, next: string, extra: Record<string, string> = {}) => ({
  id: id('debt'),
  name,
  kind,
  installmentAmount,
  totalInstallments: total,
  remainingInstallments: total,
  nextPaymentDate: next,
  frequency: 'monthly',
  createdAt: extra.purchaseDate ? stamp(extra.purchaseDate, 18) : created,
  updatedAt: extra.purchaseDate ? stamp(extra.purchaseDate, 18) : created,
  ...extra,
});

const debts = [
  // "mustafa" hesabındaki kart taksitleri
  debt('Kredi kartı taksiti', 'creditCard', 5_000, 3, '2027-01-19'),
  debt('Kredi kartı taksiti', 'creditCard', 2_700, 6, '2027-01-19'),
  debt('AKBANK', 'creditCard', 3_750, 3, '2027-01-15'),
  debt('QNB', 'creditCard', 10_199, 4, '2027-01-15'),
  debt('Kredi kartı taksiti', 'creditCard', 16_437, 1, '2027-01-19'),
  // Dönem içinde yapılmış taksitli alışverişler (kategorili)
  debt('Telefon', 'creditCard', 4_000, 6, '2027-03-15', { category: 'tech', purchaseDate: '2027-02-14' }),
  debt('Çamaşır makinesi', 'creditCard', 2_250, 9, '2027-05-15', { category: 'shopping', purchaseDate: '2027-04-12' }),
  debt('Bayram tatili uçak bileti', 'creditCard', 3_100, 3, '2027-06-15', { category: 'travel', purchaseDate: '2027-05-08' }),
];

const planned = [
  { name: 'Yaz tatili', amount: 45_000, category: 'travel', targetDate: '2027-08-10' },
  { name: 'Yeni laptop', amount: 60_000, category: 'tech', targetDate: '2027-09-15' },
  { name: 'Kışlık mont', amount: 7_500, category: 'shopping', targetDate: '2027-11-01' },
].map((p) => ({ ...p, id: id('plan'), createdAt: stamp('2027-04-20', 20), updatedAt: stamp('2027-04-20', 20) }));

/** Tekrarlayan harcama tipleri: [kategori, adlar, min, max, gün başına olasılık] */
const PATTERNS: [Category, readonly string[], number, number, number][] = [
  ['daily', ['Kahve', 'Simit + çay', 'Su', 'Atıştırmalık', 'Fırın'], 35, 160, 0.6],
  ['groceries', ['Market', 'Migros', 'Pazar', 'Şok', 'A101', 'Manav'], 200, 1_200, 0.22],
  ['restaurants', ['Öğle yemeği', 'Akşam yemeği', 'Döner', 'Pizza siparişi', 'Burger'], 180, 850, 0.15],
  ['transport', ['İstanbulkart dolum', 'Taksi', 'Benzin', 'Otopark'], 100, 900, 0.13],
  ['social', ['Sinema', 'Konser', 'Arkadaşlarla bira', 'Doğum günü hediyesi', 'Bowling'], 250, 1_200, 0.04],
  ['shopping', ['Giyim', 'Ayakkabı', 'Ev eşyası', 'Kozmetik', 'Kitap'], 300, 2_000, 0.035],
  ['tech', ['Uygulama aboneliği', 'Kablo + şarj aleti', 'Kulaklık', 'Oyun'], 150, 1_500, 0.015],
  ['other', ['Eczane', 'Kuaför', 'Kuru temizleme', 'Kırtasiye', 'Bağış'], 100, 700, 0.04],
];

/** Olasılık ve tutar çarpanları: haftalık hakkın biraz altında/üstünde dalgalanan bir tablo verecek şekilde ayarlandı. */
const P = 1.05;
const A = 1.1;
const expenses: object[] = [];
const addExpense = (date: string, category: Category, name: string, amount: number, note?: string) => {
  const hour = 8 + Math.floor(rand() * 14);
  expenses.push({ id: id('exp'), name, amount, date, category, ...(note ? { note } : {}), createdAt: stamp(date, hour), updatedAt: stamp(date, hour) });
};

for (let day = toDay('2027-01-01'); day <= toDay(TODAY); day++) {
  const date = toISO(day);
  const weekend = [0, 6].includes(new Date(day * DAY).getUTCDay());
  for (const [category, names, min, max, p] of PATTERNS) {
    const chance = weekend && (category === 'restaurants' || category === 'social') ? p * 1.8 : p;
    if (rand() < chance * P) addExpense(date, category, pick(names), between(min * A, max * A, category === 'daily' ? 5 : 10));
  }
}

// Birkaç belirgin olay: bazı haftalar aşılsın, bazıları tasarruflu geçsin.
addExpense('2027-02-14', 'restaurants', 'Sevgililer Günü yemeği', 3_400);
addExpense('2027-03-06', 'travel', 'Bursa hafta sonu oteli', 5_800, 'İki gece');
addExpense('2027-03-07', 'travel', 'Bursa yol + yemek', 2_150);
addExpense('2027-04-03', 'shopping', 'Bahar alışverişi', 4_600);
addExpense('2027-04-24', 'social', 'Düğün hediyesi', 3_000);
addExpense('2027-05-16', 'restaurants', 'Anneler Günü brunch', 2_700);
addExpense('2027-05-17', 'groceries', 'Haftalık market', 1_450);

// ---------------------------------------------------------------- yükleme

async function call<T>(path: string, init: RequestInit & { token?: string } = {}): Promise<{ status: number; body: T }> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init.token ? { authorization: `Bearer ${init.token}` } : {}) },
  });
  return { status: res.status, body: (await res.json()) as T };
}

async function main() {
  if (DRY) {
    console.log(JSON.stringify({ setupCompleted: true, settings, fixed, debts, expenses, planned }));
    return;
  }
  let auth = await call<{ token?: string; error?: string }>('/api/auth', { method: 'POST', body: JSON.stringify({ action: 'login', username: USERNAME }) });
  if (auth.status === 404) auth = await call('/api/auth', { method: 'POST', body: JSON.stringify({ action: 'register', username: USERNAME }) });
  const token = auth.body.token;
  if (!token) throw new Error(`Giriş başarısız: ${auth.status} ${JSON.stringify(auth.body)}`);

  const data = { setupCompleted: true, settings, fixed, debts, expenses, planned };
  const put = await call<{ ok?: boolean; droppedItems?: number; error?: string }>('/api/budget', { method: 'PUT', token, body: JSON.stringify({ data }) });
  if (!put.body.ok) throw new Error(`Kayıt başarısız: ${put.status} ${JSON.stringify(put.body)}`);

  await call('/api/auth', { method: 'DELETE', token });
  console.log(`${BASE} → "${USERNAME}": ${expenses.length} harcama, ${fixed.length} sabit gider, ${debts.length} borç, ${planned.length} plan (atılan: ${put.body.droppedItems}).`);
}

await main();
