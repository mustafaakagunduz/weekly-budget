/**
 * Sıfırlama mantığı — saf fonksiyonlar. Her sıfırlamadan önce mevcut veri bir anlık görüntü olarak
 * saklanır; böylece son sıfırlama geri alınabilir.
 */
import type { AppData } from '../types';
import { createInitialData } from './defaults';
import type { StorageLike } from './storage';
import { STORAGE_KEY, migrate, sanitizeData, serializeData } from './storage';
import type { Message } from './messages';
import { msg } from './messages';

export type ResetScope = 'expenses' | 'planned' | 'plan' | 'all';

/** Sıfırlama kapsamları (gösterim sırası). Ad, açıklama ve onay metni: reset.scopes.<kapsam>.* */
export const RESET_SCOPES: readonly ResetScope[] = ['expenses', 'planned', 'plan', 'all'];

export const isResetScope = (v: unknown): v is ResetScope => typeof v === 'string' && (RESET_SCOPES as readonly string[]).includes(v);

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
export function describeResetImpact(data: AppData, scope: ResetScope): Message {
  switch (scope) {
    case 'expenses':
      return msg('reset.impact.expenses', { count: data.expenses.length });
    case 'planned':
      return msg('reset.impact.planned', { count: data.planned.length });
    case 'plan':
      return msg('reset.impact.plan', { fixed: data.fixed.length, debts: data.debts.length });
    case 'all':
      return msg('reset.impact.all', { expenses: data.expenses.length, planned: data.planned.length, fixed: data.fixed.length, debts: data.debts.length });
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
    if (typeof parsed.scope !== 'string' || !isResetScope(parsed.scope)) return null;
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
