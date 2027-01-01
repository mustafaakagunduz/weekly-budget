import { useCallback, useEffect, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { CalendarCheck, CalendarRange, CircleUserRound, Landmark, LayoutDashboard, Loader2, LogOut, Menu, PiggyBank, Receipt, Settings as SettingsIcon, X } from 'lucide-react';
import type { AppData } from './types';
import { BudgetProvider, useBudget } from './state/BudgetContext';
import type { Notice } from './state/BudgetContext';
import { AuthPage } from './pages/AuthPage';
import type { Session } from './lib/api';
import { ApiError, fetchBudget, loadSession, logout, saveBudget, storeSession } from './lib/api';
import { BACKUP_PREFIX, STORAGE_KEY, getBrowserStorage, isUnconfigured, loadData } from './lib/storage';
import { clearResetSnapshot } from './lib/reset';
import { msg } from './lib/messages';
import { SetupWizard } from './components/SetupWizard';
import { FloatingCalculator } from './components/FloatingCalculator';
import { DashboardPage } from './pages/DashboardPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { PlannedPage } from './pages/PlannedPage';
import { WeeklyPage } from './pages/WeeklyPage';
import { PlanPage } from './pages/PlanPage';
import { SettingsPage } from './pages/SettingsPage';
import { formatMoney, formatWeeks, weeksCount } from './lib/format';
import { translateMessage, useI18n } from './i18n/react';
import { Button, IconButton, cx } from './components/ui';

export type Route = 'dashboard' | 'expenses' | 'planned' | 'weekly' | 'plan' | 'settings';

/** Menü öğeleri. Etiketler: nav.<id>.label (uzun) ve nav.<id>.short (mobil alt menü). */
const NAV: Array<{ id: Route; icon: LucideIcon }> = [
  { id: 'dashboard', icon: LayoutDashboard },
  { id: 'expenses', icon: Receipt },
  { id: 'planned', icon: CalendarCheck },
  { id: 'weekly', icon: CalendarRange },
  { id: 'plan', icon: Landmark },
  { id: 'settings', icon: SettingsIcon },
];

function readRoute(): Route {
  const h = window.location.hash.replace(/^#\/?/, '');
  return NAV.some((n) => n.id === h) ? (h as Route) : 'dashboard';
}

function useHashRoute(): [Route, (r: Route) => void] {
  const [route, setRoute] = useState<Route>(readRoute);
  useEffect(() => {
    const on = () => setRoute(readRoute());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const navigate = (r: Route) => {
    if (r !== route) window.location.hash = `/${r}`;
    window.scrollTo({ top: 0 });
  };
  return [route, navigate];
}

/** Kenar çubuğu içeriği: masaüstünde sabit, mobilde çekmece içinde kullanılır. */
function SidebarContent({ route, onNavigate }: { route: Route; onNavigate: (r: Route) => void }) {
  const { data, summary, username, syncStatus, signOut } = useBudget();
  const headline = summary.leftThisWeek ?? summary.weeklyAllowance;
  const { t } = useI18n();
  return (
    <>
      <div className="mb-8 flex items-center gap-2.5 px-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500 text-emerald-950">
          <PiggyBank size={17} />
        </span>
        <span className="text-[15px] font-semibold tracking-tight text-zinc-50">{t('app.name')}</span>
      </div>
      <nav className="space-y-1" aria-label={t('app.mainMenu')}>
        {NAV.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => onNavigate(n.id)}
            aria-current={route === n.id ? 'page' : undefined}
            className={cx(
              'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors',
              route === n.id ? 'bg-white/[0.07] text-zinc-50' : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200',
            )}
          >
            <n.icon size={17} strokeWidth={1.8} />
            {t(`nav.${n.id}.label`)}
          </button>
        ))}
      </nav>
      <div className="mt-auto rounded-2xl border border-white/[0.06] bg-black/20 p-4">
        <p className="text-xs text-zinc-500">{t(summary.leftThisWeek !== null ? 'app.leftThisWeek' : 'app.weeklyAllowance')}</p>
        <p className={cx('mt-1 text-xl font-semibold tabular-nums', (headline ?? 0) < 0 ? 'text-rose-300' : 'text-emerald-300')}>
          {headline === null ? '—' : formatMoney(headline, data.settings.currency)}
        </p>
        <p className="mt-0.5 text-[11px] text-zinc-600">{t('app.weeksLeft', { weeks: formatWeeks(summary.remainingWeeks), count: weeksCount(summary.remainingWeeks) })}</p>
      </div>
      <div className="mt-3 flex items-center gap-2.5 px-2">
        <CircleUserRound size={18} className="shrink-0 text-zinc-500" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-zinc-200" title={`${t('auth.signedInAs')}: ${username}`}>
            {username}
          </p>
          <p role="status" className={cx('flex items-center gap-1.5 text-[11px]', syncStatus === 'error' ? 'text-amber-300' : 'text-zinc-600')}>
            <span className={cx('h-1.5 w-1.5 rounded-full', syncStatus === 'saved' ? 'bg-emerald-500/70' : syncStatus === 'saving' ? 'animate-pulse bg-zinc-400' : 'bg-amber-400')} />
            {t(`sync.${syncStatus}`)}
          </p>
        </div>
        <IconButton label={t('auth.signOut')} onClick={signOut}>
          <LogOut size={16} />
        </IconButton>
      </div>
    </>
  );
}

function Shell() {
  const { data, summary, today, notice, setNotice, completeSetup } = useBudget();
  const headline = summary.leftThisWeek ?? summary.weeklyAllowance;
  const { t } = useI18n();
  const [route, navigate] = useHashRoute();
  const [wizardOpen, setWizardOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  // Mobil menü açıkken: Escape ile kapanır, arka plan kaydırılmaz, masaüstü genişliğine geçilince kapanır.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    const mq = window.matchMedia('(min-width: 1024px)');
    const onMq = () => mq.matches && setMenuOpen(false);
    document.addEventListener('keydown', onKey);
    mq.addEventListener('change', onMq);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      mq.removeEventListener('change', onMq);
      document.body.style.overflow = prev;
    };
  }, [menuOpen]);

  if (!data.setupCompleted || wizardOpen) {
    return (
      <SetupWizard
        key={wizardOpen ? 'edit' : 'first'}
        initial={data}
        today={today}
        onCancel={data.setupCompleted ? () => setWizardOpen(false) : undefined}
        onComplete={(d) => {
          completeSetup(d);
          setWizardOpen(false);
          navigate('dashboard');
        }}
      />
    );
  }

  const page = {
    dashboard: <DashboardPage navigate={navigate} />,
    expenses: <ExpensesPage />,
    planned: <PlannedPage />,
    weekly: <WeeklyPage />,
    plan: <PlanPage />,
    settings: <SettingsPage onOpenWizard={() => setWizardOpen(true)} />,
  }[route];

  return (
    <div className="min-h-dvh bg-canvas lg:pl-64">
      {/* Masaüstü kenar çubuğu */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-white/[0.06] bg-surface/60 px-4 py-6 lg:flex">
        <SidebarContent route={route} onNavigate={navigate} />
      </aside>

      {/* Mobil yan menü (çekmece) */}
      <div className={cx('fixed inset-0 z-50 lg:hidden', !menuOpen && 'pointer-events-none')} aria-hidden={!menuOpen}>
        <div
          className={cx('absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity duration-200', menuOpen ? 'opacity-100' : 'opacity-0')}
          onClick={() => setMenuOpen(false)}
        />
        <aside
          id="mobile-menu"
          inert={!menuOpen}
          aria-label={t('app.sideMenu')}
          className={cx(
            'absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-white/[0.08] bg-surface px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-5 shadow-2xl transition-transform duration-200 ease-out',
            menuOpen ? 'translate-x-0' : '-translate-x-full',
          )}
        >
          <IconButton label={t('app.closeMenu')} onClick={() => setMenuOpen(false)} className="absolute right-3 top-4">
            <X size={18} />
          </IconButton>
          <SidebarContent
            route={route}
            onNavigate={(r) => {
              setMenuOpen(false);
              navigate(r);
            }}
          />
        </aside>
      </div>

      {/* Mobil üst çubuk */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-white/[0.06] bg-canvas/85 px-4 py-3 backdrop-blur lg:hidden">
        <div className="flex items-center gap-2">
          <IconButton
            label={t('app.openMenu')}
            onClick={() => setMenuOpen(true)}
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            className="-ml-1.5 h-9 w-9 text-zinc-300"
          >
            <Menu size={20} />
          </IconButton>
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500 text-emerald-950">
            <PiggyBank size={15} />
          </span>
          <span className="text-sm font-semibold text-zinc-50">{t('app.name')}</span>
        </div>
        <div className="text-right">
          <p className="text-[10px] uppercase tracking-wider text-zinc-500">{t(summary.leftThisWeek !== null ? 'app.leftThisWeek' : 'app.weeklyAllowance')}</p>
          <p className={cx('text-sm font-semibold tabular-nums', (headline ?? 0) < 0 ? 'text-rose-300' : 'text-emerald-300')}>
            {headline === null ? '—' : formatMoney(headline, data.settings.currency)}
          </p>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-40 pt-5 sm:px-6 lg:px-10 lg:pb-24 lg:pt-10">
        {notice && (
          <div
            role="status"
            className={cx(
              'mb-5 flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm',
              notice.tone === 'error' ? 'border-rose-500/25 bg-rose-500/10 text-rose-200' : notice.tone === 'warning' ? 'border-amber-500/20 bg-amber-500/10 text-amber-100' : 'border-emerald-500/20 bg-emerald-500/[0.08] text-emerald-100',
            )}
          >
            <p>{notice.messages.map((m) => translateMessage(t, m)).join(' ')}</p>
            <IconButton label={t('common.close')} onClick={() => setNotice(null)} className="-my-1 shrink-0">
              <X size={15} />
            </IconButton>
          </div>
        )}
        {page}
      </main>

      <FloatingCalculator />

      {/* Mobil alt menü */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-white/[0.06] bg-canvas/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label={t('app.mainMenu')}>
        {NAV.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => navigate(n.id)}
            aria-current={route === n.id ? 'page' : undefined}
            className={cx('flex flex-col items-center gap-1 py-2.5 text-[10px]', route === n.id ? 'text-emerald-300' : 'text-zinc-500')}
          >
            <n.icon size={19} strokeWidth={1.8} />
            {t(`nav.${n.id}.short`)}
          </button>
        ))}
      </nav>
    </div>
  );
}

/** Bu cihazda hesaplardan önce (yalnızca tarayıcıda) kaydedilmiş veri; yoksa null. */
function readLegacyData(): AppData | null {
  const { storage, persistent } = getBrowserStorage();
  if (!persistent) return null;
  const { data } = loadData(storage);
  return isUnconfigured(data) ? null : data;
}

/** Eski yerel veriyi hesaba aktardıktan sonra yedek anahtara taşır (bir daha aktarılmaz). */
function retireLegacyData(): void {
  const { storage } = getBrowserStorage();
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (raw !== null) storage.setItem(`${BACKUP_PREFIX}before-account`, raw);
    storage.removeItem(STORAGE_KEY);
  } catch {
    // yok say
  }
}

type LoadState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: AppData };

/** Oturum açıkken kullanıcının verisini sunucudan yükler, ardından uygulamayı gösterir. */
function BudgetLoader({ session, initialNotice, onSignOut }: { session: Session; initialNotice: Notice | null; onSignOut(expired: boolean): void }) {
  const { t } = useI18n();
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    fetchBudget(session.token).then(
      (data) => !cancelled && setState({ status: 'ready', data }),
      (e: unknown) => {
        if (cancelled) return;
        if (e instanceof ApiError && e.status === 401) onSignOut(true);
        else setState({ status: 'error' });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [session.token, attempt, onSignOut]);

  if (state.status !== 'ready') {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-canvas px-4 text-center">
        {state.status === 'loading' ? (
          <>
            <Loader2 size={22} className="animate-spin text-emerald-400" />
            <p className="text-sm text-zinc-400">{t('auth.loading')}</p>
          </>
        ) : (
          <>
            <p className="text-sm text-zinc-300">{t('auth.loadFailed')}</p>
            <div className="flex gap-2">
              <Button variant="primary" onClick={() => setAttempt((n) => n + 1)}>
                {t('auth.retry')}
              </Button>
              <Button variant="ghost" onClick={() => onSignOut(false)}>
                {t('auth.signOut')}
              </Button>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <BudgetProvider session={session} initialData={state.data} initialNotice={initialNotice} onSignOut={() => onSignOut(false)}>
      <Shell />
    </BudgetProvider>
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null>(loadSession);
  const [expired, setExpired] = useState(false);
  const [welcomeNotice, setWelcomeNotice] = useState<Notice | null>(null);

  const signOut = useCallback((sessionExpired: boolean) => {
    setSession((current) => {
      if (current && !sessionExpired) void logout(current.token);
      return null;
    });
    storeSession(null);
    // "Sıfırlamayı geri al" anlık görüntüsü cihaza özeldir; başka hesaba sızmasın.
    clearResetSnapshot(getBrowserStorage().storage);
    setExpired(sessionExpired);
    setWelcomeNotice(null);
  }, []);

  if (!session) {
    return (
      <AuthPage
        initialError={expired ? 'unauthorized' : undefined}
        onAuthenticated={async (s, isNew) => {
          let notice: Notice | null = null;
          // Yeni hesap: bu cihazda hesaplardan önce girilmiş veri varsa hesaba taşı.
          const legacy = isNew ? readLegacyData() : null;
          if (legacy) {
            try {
              await saveBudget(s.token, legacy);
              retireLegacyData();
              notice = { tone: 'info', messages: [msg('auth.legacyImported')] };
            } catch {
              // Aktarılamadıysa yerel veri yerinde kalır; hesap yine de açılır.
            }
          }
          clearResetSnapshot(getBrowserStorage().storage);
          storeSession(s);
          setExpired(false);
          setWelcomeNotice(notice);
          setSession(s);
        }}
      />
    );
  }

  return <BudgetLoader key={session.token} session={session} initialNotice={welcomeNotice} onSignOut={signOut} />;
}
