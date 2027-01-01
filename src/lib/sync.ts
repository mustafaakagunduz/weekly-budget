/**
 * Sunucuya kaydetme kuyruğu.
 *
 *  - Değişiklikler kısa bir gecikmeyle toplanır; aynı anda tek bir istek gider, en son hâl kazanır.
 *  - Kaydetme başarısız olursa (ağ/sunucu) en son hâl bekletilir ve `retryDelay` sonra yeniden denenir.
 *  - 401 gelirse oturum geçersizdir: `onUnauthorized` çağrılır, yeniden denenmez.
 */
export type SyncStatus = 'saved' | 'saving' | 'error';

export interface SyncerOptions<T> {
  save(data: T, opts?: { keepalive?: boolean }): Promise<void>;
  onStatus(status: SyncStatus): void;
  onUnauthorized(): void;
  isUnauthorized(error: unknown): boolean;
  delay?: number;
  retryDelay?: number;
}

export interface Syncer<T> {
  schedule(data: T): void;
  flush(): Promise<void>;
  /** Bekleyen ya da süren bir kayıt yoksa true. */
  idle(): boolean;
  /** Sayfa kapanırken: bekleyen veriyi `keepalive` ile gönderir (en iyi çaba). */
  flushOnExit(): void;
  dispose(): void;
}

export function createSyncer<T>(opts: SyncerOptions<T>): Syncer<T> {
  const delay = opts.delay ?? 600;
  const retryDelay = opts.retryDelay ?? 5000;
  let pending: { data: T } | null = null;
  let inFlight: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  const arm = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), ms);
  };

  async function flush(): Promise<void> {
    clearTimeout(timer);
    if (disposed) return;
    // Süren bir istek varsa onun bitmesini bekle; ardından biriken son hâli gönder.
    if (inFlight) {
      while (inFlight) await inFlight.catch(() => undefined);
      return flush();
    }
    if (!pending) return;
    const { data } = pending;
    pending = null;
    opts.onStatus('saving');
    const request = opts.save(data);
    inFlight = request;
    try {
      await request;
      inFlight = null;
      if (disposed) return;
      if (pending) await flush();
      else opts.onStatus('saved');
    } catch (e) {
      inFlight = null;
      if (disposed) return;
      if (opts.isUnauthorized(e)) {
        pending = null;
        opts.onUnauthorized();
        return;
      }
      pending ??= { data };
      opts.onStatus('error');
      arm(retryDelay);
    }
  }

  return {
    schedule(data) {
      if (disposed) return;
      pending = { data };
      if (!inFlight) arm(delay);
    },
    flush,
    idle: () => !pending && !inFlight,
    flushOnExit() {
      if (!pending || disposed) return;
      const { data } = pending;
      void opts.save(data, { keepalive: true }).catch(() => undefined);
    },
    dispose() {
      disposed = true;
      clearTimeout(timer);
    },
  };
}
