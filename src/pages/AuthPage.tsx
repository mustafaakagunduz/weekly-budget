import { useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowRight, Loader2, PiggyBank } from 'lucide-react';
import type { Session } from '../lib/api';
import { ApiError, authenticate } from '../lib/api';
import { useI18n } from '../i18n/react';
import { Button, Card, Field, Input, cx } from '../components/ui';
import { Callout } from '../components/forms';
import { LanguageSelect } from '../components/LanguageSelect';

type Mode = 'login' | 'register';

const USERNAME_PATTERN = /^[a-z0-9_.-]{3,30}$/;
const SHOWN_ERRORS = ['invalidUsername', 'usernameTaken', 'userNotFound', 'unauthorized', 'network'] as const;
type ShownError = (typeof SHOWN_ERRORS)[number] | 'server';

/** Şifresiz giriş ekranı: yalnızca kullanıcı adı. */
export function AuthPage({ onAuthenticated, initialError }: { onAuthenticated(session: Session, isNew: boolean): Promise<void> | void; initialError?: 'unauthorized' }) {
  const { t } = useI18n();
  const [mode, setMode] = useState<Mode>('login');
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ShownError | null>(initialError ?? null);

  const normalized = username.trim().toLowerCase();
  const invalid = normalized !== '' && !USERNAME_PATTERN.test(normalized);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!USERNAME_PATTERN.test(normalized)) {
      setError('invalidUsername');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const session = await authenticate(mode, normalized);
      await onAuthenticated(session, mode === 'register');
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'server';
      setError((SHOWN_ERRORS as readonly string[]).includes(code) ? (code as ShownError) : 'server');
      setBusy(false);
    }
  }

  const switchMode = (m: Mode) => {
    setMode(m);
    setError(null);
  };

  return (
    <div className="flex min-h-dvh flex-col bg-canvas px-4 pb-8 pt-5 sm:px-8">
      <div className="flex justify-end">
        <LanguageSelect compact />
      </div>
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
        <div className="mb-6 text-center">
          <span className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500 text-emerald-950">
            <PiggyBank size={24} />
          </span>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">{t('auth.title')}</h1>
          <p className="mt-2 text-sm leading-relaxed text-zinc-400">{t('auth.subtitle')}</p>
        </div>

        <Card className="p-5">
          <div role="tablist" aria-label={t('auth.modeLabel')} className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-black/30 p-1">
            {(['login', 'register'] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => switchMode(m)}
                className={cx(
                  'h-8 rounded-lg text-sm transition-colors',
                  mode === m ? 'bg-white/[0.09] font-medium text-zinc-50' : 'text-zinc-500 hover:text-zinc-300',
                )}
              >
                {t(`auth.${m}`)}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="space-y-4" noValidate>
            <Field label={t('auth.username')} htmlFor="username" hint={t('auth.usernameHint')}>
              <Input
                id="username"
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoFocus
                maxLength={30}
                placeholder={t('auth.usernamePlaceholder')}
                value={username}
                invalid={invalid}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (error) setError(null);
                }}
              />
            </Field>

            {error && <Callout tone="error">{t(`auth.errors.${error}`)}</Callout>}
            {mode === 'register' && !error && <Callout tone="info">{t('auth.warning')}</Callout>}

            <Button type="submit" variant="primary" className="w-full" disabled={busy || normalized === ''}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : null}
              {t(mode === 'login' ? 'auth.submitLogin' : 'auth.submitRegister')}
              {!busy && <ArrowRight size={16} />}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
