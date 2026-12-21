import { getAppStatus, setAppStatus } from './app-status';
import { throttledCheck } from './update-check';

/**
 * Registers the service worker under Trusted Types. The CSP allows exactly one
 * policy, "sw-url", and it only ever produces the fixed worker URL.
 */

interface TrustedTypePolicyLike {
  createScriptURL(input: string): unknown;
}
interface TrustedTypesLike {
  createPolicy(name: string, rules: { createScriptURL(input: string): string }): TrustedTypePolicyLike;
}

const SW_URL = './sw.js';

let policy: TrustedTypePolicyLike | null | undefined;

function scriptUrl(): string {
  if (policy === undefined) {
    const tt = (window as unknown as { trustedTypes?: TrustedTypesLike }).trustedTypes;
    policy = tt
      ? tt.createPolicy('sw-url', {
          createScriptURL(input) {
            if (input !== SW_URL) throw new TypeError('Blocked script URL');
            return input;
          },
        })
      : null;
  }
  // A TrustedScriptURL is accepted wherever a string URL is.
  return (policy ? policy.createScriptURL(SW_URL) : SW_URL) as string;
}

/** Set when the student chose to switch to the new version: its takeover reloads the page. */
let applying = false;

/**
 * Registers the service worker and keeps watch for new versions. Call it before the
 * app renders, so that even a version that crashes on start can still be updated.
 */
export async function registerServiceWorker(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  let controlled = sw.controller !== null;
  try {
    const reg = await sw.register(scriptUrl(), { scope: './' });
    const offer = (worker: ServiceWorker) => {
      setAppStatus({
        update: () => {
          applying = true;
          worker.postMessage('skip-waiting');
        },
      });
    };
    if (reg.waiting && sw.controller) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && sw.controller) offer(worker);
      });
    });
    sw.addEventListener('controllerchange', () => {
      const wasControlled = controlled;
      controlled = sw.controller !== null;
      if (applying) {
        applying = false;
        window.location.reload();
      } else if (wasControlled) {
        // A new version took over from another tab. Its files replaced this tab's, so
        // this tab must reload before it next needs one.
        setAppStatus({ update: null, reload: 'other-tab' });
      }
      // Otherwise this was the first visit, and the worker has just started: nothing to do.
    });
    watchForUpdates(reg);
  } catch {
    // Offline support is optional; the portal works without it.
  }
}

/**
 * The browser only looks for a new version when the page is opened. An installed app is
 * rarely opened afresh (phones and tablets freeze it and wake it where it was), and a tab
 * can stay open for days, so neither would notice one. So look again whenever the portal
 * wakes up or comes back into view (at most once a minute; devices differ in which of
 * these signals they give) and every 15 minutes while it is open.
 */
function watchForUpdates(reg: ServiceWorkerRegistration): void {
  const check = throttledCheck(() => reg.update(), 60_000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check();
  });
  for (const signal of ['pageshow', 'focus', 'online']) window.addEventListener(signal, check);
  window.setInterval(check, 15 * 60_000);
}

/** What "Check for updates" found. */
export type UpdateCheck = 'ready' | 'current' | 'failed' | 'unavailable';

/**
 * Looks for a new version right now, and waits for it to download. 'ready' means it can
 * be switched to (the app status has the way to do it); 'unavailable' means this browser
 * window has no service worker (private windows, some in-app browsers).
 */
export async function checkForUpdate(): Promise<UpdateCheck> {
  const sw = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
  const reg = await sw?.getRegistration().catch(() => undefined);
  if (!sw?.controller || !reg) return 'unavailable';
  try {
    await reg.update();
  } catch {
    return 'failed';
  }
  const worker = reg.waiting ?? reg.installing;
  if (!worker) return getAppStatus().update ? 'ready' : 'current';
  if (worker.state !== 'installed') {
    await new Promise<void>((resolve) => {
      worker.addEventListener('statechange', () => {
        if (worker.state !== 'installing') resolve();
      });
      window.setTimeout(resolve, 60_000);
    });
  }
  return worker.state === 'installed' && getAppStatus().update ? 'ready' : 'failed';
}

/**
 * "Reload" after a crash: switch to the newest version if there is one (a crash may be
 * fixed by it), otherwise just reload.
 */
export async function reloadToLatest(): Promise<void> {
  const sw = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
  const reg = await sw?.getRegistration().catch(() => undefined);
  if (sw?.controller && reg) {
    await reg.update().catch(() => undefined);
    const worker = reg.waiting ?? reg.installing;
    if (worker) {
      if (worker.state !== 'installed') {
        await new Promise<void>((resolve) => {
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed') resolve();
          });
          window.setTimeout(resolve, 10_000);
        });
      }
      applying = true;
      worker.postMessage('skip-waiting');
      // If the switch doesn't happen (the worker failed to install), reload anyway.
      window.setTimeout(() => {
        window.location.reload();
      }, 5_000);
      return;
    }
  }
  window.location.reload();
}
