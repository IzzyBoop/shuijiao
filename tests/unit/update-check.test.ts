import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppStatus } from '../../src/core/app-status';
import { checkForUpdate } from '../../src/core/sw-register';
import { throttledCheck } from '../../src/core/update-check';

const MINUTE = 60_000;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('looking for a new version', () => {
  it('looks at most once a minute, however often it is asked', async () => {
    let now = 0;
    let looks = 0;
    const check = throttledCheck(
      () => {
        looks++;
        return Promise.resolve();
      },
      MINUTE,
      () => now,
    );
    check(); // the page has only just opened, which looked already
    expect(looks).toBe(0);
    now = MINUTE;
    check();
    check();
    await settle();
    check();
    expect(looks).toBe(1);
    now = 2 * MINUTE;
    check();
    expect(looks).toBe(2);
  });

  it('tries again straight away after a look that failed', async () => {
    let now = MINUTE;
    let online = false;
    let looks = 0;
    const check = throttledCheck(
      () => {
        looks++;
        return online ? Promise.resolve() : Promise.reject(new Error('offline'));
      },
      MINUTE,
      () => now,
    );
    now = 2 * MINUTE;
    check();
    await settle();
    expect(looks).toBe(1);
    online = true;
    now += 1000; // a moment later, the device is back online
    check();
    await settle();
    expect(looks).toBe(2);
    now += 1000;
    check();
    expect(looks).toBe(2); // that one worked, so the minute's wait applies again
  });
});

describe('Check for updates', () => {
  /** A stand-in for the browser's service worker registration. */
  function browser({ controlled = true } = {}) {
    const listeners: (() => void)[] = [];
    const worker = {
      state: 'installing',
      addEventListener: (_: string, listener: () => void) => listeners.push(listener),
      become(state: string) {
        worker.state = state;
        for (const listener of listeners) listener();
      },
    };
    const reg = {
      installing: null as typeof worker | null,
      waiting: null as typeof worker | null,
      update: (): Promise<void> => Promise.resolve(),
    };
    vi.stubGlobal('navigator', {
      serviceWorker: { controller: controlled ? {} : null, getRegistration: () => Promise.resolve(reg) },
    });
    vi.stubGlobal('window', { setTimeout: () => 0 });
    return { reg, worker };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    setAppStatus({ update: null });
  });

  it('says so when there is nothing newer', async () => {
    browser();
    expect(await checkForUpdate()).toBe('current');
  });

  it('waits for a new version to download, then says it is ready', async () => {
    const { reg, worker } = browser();
    reg.update = () => {
      reg.installing = worker;
      return Promise.resolve();
    };
    const result = checkForUpdate();
    await settle();
    setAppStatus({ update: () => undefined }); // what the page does when the download finishes
    worker.become('installed');
    expect(await result).toBe('ready');
  });

  it('offers a version that was already waiting (after "Later")', async () => {
    const { reg, worker } = browser();
    worker.state = 'installed';
    reg.waiting = worker;
    setAppStatus({ update: () => undefined });
    expect(await checkForUpdate()).toBe('ready');
  });

  it('says it could not check when offline, or when the download fails', async () => {
    const { reg, worker } = browser();
    reg.update = () => Promise.reject(new Error('offline'));
    expect(await checkForUpdate()).toBe('failed');
    reg.update = () => {
      reg.installing = worker;
      return Promise.resolve();
    };
    const result = checkForUpdate();
    await settle();
    worker.become('redundant');
    expect(await result).toBe('failed');
  });

  it('says this window cannot update itself when no service worker runs it', async () => {
    browser({ controlled: false });
    expect(await checkForUpdate()).toBe('unavailable');
  });
});
