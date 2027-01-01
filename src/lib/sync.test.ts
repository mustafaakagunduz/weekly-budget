import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSyncer } from './sync';
import type { SyncStatus } from './sync';

class Unauthorized extends Error {}

function setup(save: (d: number) => Promise<void>) {
  const statuses: SyncStatus[] = [];
  const onUnauthorized = vi.fn();
  const saveSpy = vi.fn(save);
  const syncer = createSyncer<number>({
    save: saveSpy,
    onStatus: (s) => statuses.push(s),
    onUnauthorized,
    isUnauthorized: (e) => e instanceof Unauthorized,
    delay: 100,
    retryDelay: 1000,
  });
  return { syncer, statuses, onUnauthorized, saveSpy };
}

describe('sunucu kaydetme kuyruğu', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('art arda değişiklikleri birleştirip yalnızca son hâli gönderir', async () => {
    const { syncer, saveSpy, statuses } = setup(async () => {});
    syncer.schedule(1);
    syncer.schedule(2);
    syncer.schedule(3);
    await vi.advanceTimersByTimeAsync(100);
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(saveSpy.mock.calls[0]?.[0]).toBe(3);
    expect(statuses).toEqual(['saving', 'saved']);
    expect(syncer.idle()).toBe(true);
  });

  it('istek sürerken gelen değişikliği istek bitince gönderir', async () => {
    let release!: () => void;
    const { syncer, saveSpy } = setup((d) => (d === 1 ? new Promise<void>((r) => (release = r)) : Promise.resolve()));
    syncer.schedule(1);
    await vi.advanceTimersByTimeAsync(100);
    syncer.schedule(2);
    expect(syncer.idle()).toBe(false);
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(saveSpy.mock.calls.map((c) => c[0])).toEqual([1, 2]);
    expect(syncer.idle()).toBe(true);
  });

  it('hata olursa son hâli tutar ve yeniden dener', async () => {
    let fail = true;
    const { syncer, saveSpy, statuses } = setup(async () => {
      if (fail) throw new Error('ağ');
    });
    syncer.schedule(7);
    await vi.advanceTimersByTimeAsync(100);
    expect(statuses.at(-1)).toBe('error');
    expect(syncer.idle()).toBe(false);
    fail = false;
    await vi.advanceTimersByTimeAsync(1000);
    expect(saveSpy).toHaveBeenCalledTimes(2);
    expect(saveSpy.mock.calls[1]?.[0]).toBe(7);
    expect(statuses.at(-1)).toBe('saved');
  });

  it('oturum geçersizse yeniden denemez ve çıkış ister', async () => {
    const { syncer, saveSpy, onUnauthorized } = setup(async () => {
      throw new Unauthorized();
    });
    syncer.schedule(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('flush süren isteği ve ardından biriken değişikliği bekler', async () => {
    let release!: () => void;
    const { syncer, saveSpy } = setup((d) => (d === 1 ? new Promise<void>((r) => (release = r)) : Promise.resolve()));
    syncer.schedule(1);
    await vi.advanceTimersByTimeAsync(100);
    syncer.schedule(2);
    const done = syncer.flush();
    release();
    await done;
    expect(saveSpy.mock.calls.map((c) => c[0])).toEqual([1, 2]);
    expect(syncer.idle()).toBe(true);
  });
});
