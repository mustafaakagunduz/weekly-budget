import { Languages } from 'lucide-react';
import type { LanguagePreference } from '../i18n';
import { useI18n, useLanguagePreference } from '../i18n/react';
import { SUPPORTED_LANGUAGES } from '../lib/locale';
import { Select, cx } from './ui';

const OPTIONS: readonly LanguagePreference[] = ['auto', ...SUPPORTED_LANGUAGES];

/** Dil seçimi: otomatik (tarayıcı dili), Türkçe veya İngilizce. */
export function LanguageSelect({ id, compact = false, className }: { id?: string; compact?: boolean; className?: string }) {
  const { t } = useI18n();
  const [pref, setPref] = useLanguagePreference();
  return (
    <div className={cx('relative', className)}>
      {compact && <Languages size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />}
      <Select
        id={id}
        value={pref}
        onChange={(e) => setPref(e.target.value as LanguagePreference)}
        aria-label={t('language.label')}
        className={cx(compact && 'h-8 w-auto pl-8 text-xs')}
      >
        {OPTIONS.map((o) => (
          <option key={o} value={o}>
            {t(`language.${o}`)}
          </option>
        ))}
      </Select>
    </div>
  );
}
