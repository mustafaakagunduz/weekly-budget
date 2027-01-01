import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { AppData, DebtInput, ExpenseInput, FixedInput, ISODate, PlannedInput, Settings } from '../types';
import { summarizeBudget } from '../lib/budget';
import type { BudgetSummary } from '../lib/budget';
import { isValidISODate, localTodayISO } from '../lib/dates';
import { round2 } from '../lib/format';
import { createId } from '../lib/id';
import type { ResetScope, ResetSnapshot } from '../lib/reset';
import { applyReset, clearResetSnapshot, loadResetSnapshot, saveResetSnapshot } from '../lib/reset';
import { getBrowserStorage, migrate, sanitizeData } from '../lib/storage';
import type { Session } from '../lib/api';
import { ApiError, fetchBudget, saveBudget } from '../lib/api';
import type { SyncStatus } from '../lib/sync';
import { createSyncer } from '../lib/sync';
import type { Message } from '../lib/messages';
import { msg } from '../lib/messages';

export interface Notice {
  tone: 'info' | 'warning' | 'error';
  /** Gösterim anında etkin dilde çözülür; dil değişince bildirim de çevrilir. */
  messages: Message[];
}

type ListKey = 'expenses' | 'planned' | 'fixed' | 'debts';

interface BudgetStore {
  data: AppData;
  summary: BudgetSummary;
  today: ISODate;
  /** Oturumdaki kullanıcı adı. */
  username: string;
  /** Sunucuya kaydetme durumu. */
  syncStatus: SyncStatus;
  signOut(): void;
  notice: Notice | null;
  setNotice(n: Notice | null): void;

  addExpense(input: ExpenseInput): void;
  updateExpense(id: string, input: ExpenseInput): void;
  deleteExpense(id: string): void;

  addPlanned(input: PlannedInput): void;
  updatePlanned(id: string, input: PlannedInput): void;
  deletePlanned(id: string): void;
  /** Planlanan harcamayı gerçek harcamaya dönüştürür (planlanan listeden kaldırılır). */
  convertPlanned(plannedId: string, input: ExpenseInput): void;
  /** Planlanan harcamayı taksitli alışverişe (borç) dönüştürür (planlanan listeden kaldırılır). */
  convertPlannedToDebt(plannedId: string, input: DebtInput): void;

  addFixed(input: FixedInput): void;
  updateFixed(id: string, input: FixedInput): void;
  deleteFixed(id: string): void;

  addDebt(input: DebtInput): void;
  updateDebt(id: string, input: DebtInput): void;
  deleteDebt(id: string): void;

  updateSettings(patch: Partial<Settings>): void;
  /** Sihirbazdan gelen taslağı tek seferde kaydeder. */
  completeSetup(draft: AppData): void;
  /** Seçilen kapsamı sıfırlar; öncesinde geri alınabilir bir anlık görüntü saklanır. */
  reset(scope: ResetScope): void;
  /** Son sıfırlamayı geri alır (anlık görüntü varsa). */
  undoReset(): void;
  /** Geri alınabilir son sıfırlama; yoksa null. */
  lastReset: ResetSnapshot | null;
  /** Yedeği içe aktarır; kullanıcıya gösterilecek özeti döner. */
  importData(raw: unknown): Message[];
}

const BudgetContext = createContext<BudgetStore | null>(null);

/** Metinleri kırpar, tutarları kuruşa yuvarlar, boş opsiyonel alanları siler. */
function clean<T extends object>(input: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (v === undefined || v === null) continue;
    if (typeof v === 'string') {
      const t = v.trim();
      if (t === '' && (k === 'note' || k === 'endDate' || k === 'targetDate' || k === 'purchaseDate' || k === 'category')) continue;
      out[k] = t;
    } else if (typeof v === 'number' && (k === 'amount' || k === 'installmentAmount')) out[k] = round2(v);
    else out[k] = v;
  }
  return out as T;
}

/**
 * Yalnızca geliştirme modunda: adresteki `?today=YYYY-MM-DD` "bugün" yerine geçer (ör. örnek veriyi
 * belli bir tarihte görmek için). Üretim derlemesinde `import.meta.env.DEV` false olduğundan devre dışıdır.
 */
function devTodayOverride(): ISODate | null {
  if (!import.meta.env.DEV) return null;
  const v = new URLSearchParams(window.location.search).get('today');
  return v && isValidISODate(v) ? v : null;
}

/**
 * Örnek veri hesapları için sabit "bugün" (canlıda da geçerli). `developer` hesabı, seed betiğindeki
 * (scripts/seed-developer.ts) verinin ortasında, Mayıs ayında bir haftadaymış gibi görünür.
 */
export const SIMULATED_TODAY: Readonly<Record<string, ISODate>> = { developer: '2027-05-19' };

/** Gün değiştiğinde (gece yarısı, sekmeye dönüldüğünde) "bugün"ü günceller. */
function useToday(username: string): ISODate {
  const override = devTodayOverride() ?? SIMULATED_TODAY[username] ?? null;
  const [today, setToday] = useState(localTodayISO);
  useEffect(() => {
    const tick = () => setToday((prev) => (localTodayISO() === prev ? prev : localTodayISO()));
    const id = window.setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
    };
  }, []);
  return override ?? today;
}

export function BudgetProvider({
  session,
  initialData,
  initialNotice = null,
  onSignOut,
  children,
}: {
  session: Session;
  initialData: AppData;
  initialNotice?: Notice | null;
  onSignOut(): void;
  children: ReactNode;
}) {
  const today = useToday(session.username);
  // Tarayıcı depolaması yalnızca cihaza özel "sıfırlamayı geri al" anlık görüntüsü için kullanılır.
  const [{ storage }] = useState(getBrowserStorage);
  const [data, setData] = useState<AppData>(initialData);
  const dataRef = useRef(data);
  dataRef.current = data;
  const [lastReset, setLastReset] = useState<ResetSnapshot | null>(() => loadResetSnapshot(storage));
  const lastResetRef = useRef(lastReset);
  lastResetRef.current = lastReset;
  const [notice, setNotice] = useState<Notice | null>(initialNotice);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('saved');
  const onSignOutRef = useRef(onSignOut);
  onSignOutRef.current = onSignOut;

  const [syncer] = useState(() =>
    createSyncer<AppData>({
      save: (d, opts) => saveBudget(session.token, d, opts),
      onStatus: setSyncStatus,
      onUnauthorized: () => onSignOutRef.current(),
      isUnauthorized: (e) => e instanceof ApiError && e.status === 401,
    }),
  );
  useEffect(() => () => syncer.dispose(), [syncer]);

  // Her değişiklik sunucuya kaydedilir (ilk yüklenen veri ve sunucudan gelen tazelemeler hariç).
  const lastRemote = useRef<AppData | null>(initialData);
  useEffect(() => {
    if (data === lastRemote.current) return;
    syncer.schedule(data);
  }, [data, syncer]);

  // Sayfa kapanırken bekleyen kaydı gönder; sekmeye dönülünce (başka cihazdaki değişiklikler için) tazele.
  useEffect(() => {
    const onHide = () => syncer.flushOnExit();
    const onVisible = async () => {
      if (document.visibilityState !== 'visible' || !syncer.idle()) return;
      try {
        const remote = await fetchBudget(session.token);
        if (!syncer.idle() || JSON.stringify(remote) === JSON.stringify(dataRef.current)) return;
        lastRemote.current = remote;
        setData(remote);
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) onSignOutRef.current();
      }
    };
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [session.token, syncer]);

  const signOut = useCallback(() => {
    void syncer.flush().finally(() => onSignOutRef.current());
  }, [syncer]);

  const actions = useMemo(() => {
    const stamp = () => new Date().toISOString();

    function add<K extends ListKey>(key: K, input: object) {
      const now = stamp();
      const item = { ...clean(input), id: createId(), createdAt: now, updatedAt: now };
      setData((d) => ({ ...d, [key]: [...d[key], item] }));
    }

    function update<K extends ListKey>(key: K, id: string, input: object) {
      setData((d) => ({
        ...d,
        [key]: (d[key] as Array<{ id: string; createdAt: string }>).map((x) =>
          // Opsiyonel alanlar (not, bitiş tarihi) temizlenebilsin diye eski kayıt üzerine yayılmaz.
          x.id === id ? { ...clean(input), id: x.id, createdAt: x.createdAt, updatedAt: stamp() } : x,
        ),
      }));
    }

    function remove<K extends ListKey>(key: K, id: string) {
      setData((d) => ({ ...d, [key]: (d[key] as Array<{ id: string }>).filter((x) => x.id !== id) }));
    }

    return {
      addExpense: (i: ExpenseInput) => add('expenses', i),
      updateExpense: (id: string, i: ExpenseInput) => update('expenses', id, i),
      deleteExpense: (id: string) => remove('expenses', id),
      addPlanned: (i: PlannedInput) => add('planned', i),
      updatePlanned: (id: string, i: PlannedInput) => update('planned', id, i),
      deletePlanned: (id: string) => remove('planned', id),
      addFixed: (i: FixedInput) => add('fixed', i),
      updateFixed: (id: string, i: FixedInput) => update('fixed', id, i),
      deleteFixed: (id: string) => remove('fixed', id),
      addDebt: (i: DebtInput) => add('debts', i),
      updateDebt: (id: string, i: DebtInput) => update('debts', id, i),
      deleteDebt: (id: string) => remove('debts', id),
      convertPlanned: (plannedId: string, input: ExpenseInput) => {
        const now = stamp();
        const expense = { ...clean(input), id: createId(), createdAt: now, updatedAt: now };
        setData((d) => ({ ...d, planned: d.planned.filter((p) => p.id !== plannedId), expenses: [...d.expenses, expense] }));
      },
      convertPlannedToDebt: (plannedId: string, input: DebtInput) => {
        const now = stamp();
        const debt = { ...clean(input), id: createId(), createdAt: now, updatedAt: now };
        setData((d) => ({ ...d, planned: d.planned.filter((p) => p.id !== plannedId), debts: [...d.debts, debt] }));
      },
      updateSettings: (patch: Partial<Settings>) => setData((d) => ({ ...d, settings: { ...d.settings, ...patch } })),
      completeSetup: (draft: AppData) => {
        setData({ ...draft, setupCompleted: true });
        setNotice({ tone: 'info', messages: [msg('notices.setupComplete')] });
      },
      reset: (scope: ResetScope) => {
        const current = dataRef.current;
        const snapshot = saveResetSnapshot(storage, current, scope) ?? { scope, savedAt: new Date().toISOString(), data: current };
        setLastReset(snapshot);
        setData(applyReset(current, scope));
        setNotice({ tone: 'info', messages: [msg('notices.resetApplied', { scope: msg(`reset.scopes.${scope}.label`) })] });
      },
      undoReset: () => {
        const snapshot = lastResetRef.current;
        if (!snapshot) return;
        setData(snapshot.data);
        clearResetSnapshot(storage);
        setLastReset(null);
        setNotice({ tone: 'info', messages: [msg('notices.resetUndone')] });
      },
      importData: (raw: unknown) => {
        const envelope = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
        const res = sanitizeData(migrate(envelope).data);
        setData({ ...res.data, setupCompleted: true });
        const summary = msg('notices.imported', {
          expenses: res.data.expenses.length,
          fixed: res.data.fixed.length,
          debts: res.data.debts.length,
          planned: res.data.planned.length,
        });
        return res.droppedItems ? [summary, msg('notices.importDropped', { count: res.droppedItems })] : [summary];
      },
    };
  }, [storage]);

  const summary = useMemo(() => summarizeBudget(data, today), [data, today]);

  const value = useMemo<BudgetStore>(
    () => ({ data, summary, today, username: session.username, syncStatus, signOut, notice, setNotice, lastReset, ...actions }),
    [data, summary, today, session.username, syncStatus, signOut, notice, lastReset, actions],
  );

  return <BudgetContext.Provider value={value}>{children}</BudgetContext.Provider>;
}

export function useBudget(): BudgetStore {
  const ctx = useContext(BudgetContext);
  if (!ctx) throw new Error('useBudget must be used within a BudgetProvider.');
  return ctx;
}
