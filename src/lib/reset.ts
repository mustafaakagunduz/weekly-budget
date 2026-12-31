/**
 * Sıfırlama mantığı — saf fonksiyonlar. Her sıfırlamadan önce mevcut veri bir anlık görüntü olarak
 * saklanır; böylece son sıfırlama geri alınabilir.
 */
import type { AppData } from '../types';
import { createInitialData } from './defaults';
import type { StorageLike } from './storage';
import { STORAGE_KEY, migrate, sanitizeData, serializeData } from './storage';

export type ResetScope = 'expenses' | 'planned' | 'plan' | 'all';

export const RESET_SCOPES: Record<ResetScope, { label: string; description: string; confirm: string }> = {
  expenses: {
    label: 'Harcamaları sil',
    description: 'Gerçekleşen tüm harcamalar silinir. Bütçe planı ve planlanan harcamalar korunur.',
    confirm: 'Harcamaları sil',
  },
  planned: {
    label: 'Planlanan harcamaları sil',
    description: 'Tüm planlanan harcamalar silinir. Gerçek harcamalar ve bütçe planı korunur.',
    confirm: 'Planları sil',
  },
  plan: {
    label: 'Bütçe planını temizle',
    description: 'Gelir, sabit giderler, borçlar ve birikim hedefi sıfırlanır; dönem varsayılana döner. Harcamalar ve planlar korunur.',
    confirm: 'Planı sıfırla',
  },
  all: {
    label: 'Her şeyi sıfırla',
    description: 'Tüm kayıtlar ve ayarlar silinir; uygulama ilk açılıştaki gibi boş başlar ve kurulum yeniden açılır.',
    confirm: 'Her şeyi sıfırla',
  },
};

export function applyReset(data: AppData, scope: ResetScope): AppData {
  const initial = createInitialData();
  switch (scope) {
    case 'expenses':
      return { ...data, expenses: [] };
    case 'planned':
      return { ...data, planned: [] };
    case 'plan':
      return { ...data, setupCompleted: true, settings: initial.settings, fixed: initial.fixed, debts: initial.debts };
    case 'all':
      return initial;
  }
}

/** Sıfırlamanın kaç kaydı etkileyeceği (onay penceresinde gösterilir). */
export function describeResetImpact(data: AppData, scope: ResetScope): string {
  switch (scope) {
    case 'expenses':
      return `${data.expenses.length} harcama silinecek.`;
    case 'planned':
      return `${data.planned.length} planlanan harcama silinecek.`;
    case 'plan':
      return `${data.fixed.length} sabit gider ve ${data.debts.length} borç kaydı, gelir ve birikim ayarlarıyla birlikte sıfırlanacak.`;
    case 'all':
      return `${data.expenses.length} harcama, ${data.planned.length} plan, ${data.fixed.length} sabit gider ve ${data.debts.length} borç silinecek; kurulum baştan başlayacak.`;
  }
}

// ---------------------------------------------------------------- Geri alma anlık görüntüsü

export const RESET_SNAPSHOT_KEY = `${STORAGE_KEY}:before-reset`;

export interface ResetSnapshot {
  scope: ResetScope;
  savedAt: string;
  data: AppData;
}

export function saveResetSnapshot(storage: StorageLike, data: AppData, scope: ResetScope): ResetSnapshot | null {
  const snapshot: ResetSnapshot = { scope, savedAt: new Date().toISOString(), data };
  try {
    storage.setItem(RESET_SNAPSHOT_KEY, JSON.stringify({ scope, savedAt: snapshot.savedAt, envelope: JSON.parse(serializeData(data)) }));
    return snapshot;
  } catch {
    return null;
  }
}

/** Kayıtlı anlık görüntüyü güvenle okur; bozuksa yok sayar. */
export function loadResetSnapshot(storage: StorageLike): ResetSnapshot | null {
  try {
    const raw = storage.getItem(RESET_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { scope?: unknown; savedAt?: unknown; envelope?: unknown };
    if (typeof parsed.scope !== 'string' || !(parsed.scope in RESET_SCOPES)) return null;
    if (typeof parsed.savedAt !== 'string' || typeof parsed.envelope !== 'object' || parsed.envelope === null) return null;
    const { data } = sanitizeData(migrate(parsed.envelope as Record<string, unknown>).data);
    return { scope: parsed.scope as ResetScope, savedAt: parsed.savedAt, data: { ...data, setupCompleted: true } };
  } catch {
    return null;
  }
}

export function clearResetSnapshot(storage: StorageLike): void {
  try {
    storage.removeItem(RESET_SNAPSHOT_KEY);
  } catch {
    /* yok say */
  }
}
