// The theme owns only its root worker. Installation is reserved for standalone
// windows; an ordinary tab observes an existing worker without replacing it.
import { toast } from 'sonner';
import i18n from '../i18n';

const SW_PATH = '/sw.js';
const UPDATE_TOAST = 'theme-worker-update';
const CHECK_INTERVAL_MS = 60 * 60 * 1000;
const ACTIVATE_TIMEOUT_MS = 12_000;
let registered = false;

type NavigatorWithStandalone = Navigator & { standalone?: boolean };

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches
    || window.matchMedia('(display-mode: window-controls-overlay)').matches
    || Boolean((navigator as NavigatorWithStandalone).standalone);
}

function owns(worker: ServiceWorker | null | undefined): worker is ServiceWorker {
  return worker?.scriptURL === new URL(SW_PATH, location.origin).href;
}

function t(key: string, fallback: string): string {
  const value = i18n.t(key, { defaultValue: fallback });
  return typeof value === 'string' ? value : fallback;
}

function observe(registration: ServiceWorkerRegistration, workers: ServiceWorkerContainer) {
  let offered: ServiceWorker | null = null;
  let activating = false;
  let checking = false;
  let reloading = false;
  const seen = new WeakSet<ServiceWorker>();

  const reload = () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  };

  function applyUpdate(candidate: ServiceWorker) {
    if (activating || reloading) return;
    // Another tab may already have activated this exact worker after the prompt.
    if (registration.waiting !== candidate && registration.active !== candidate) {
      offered = null;
      notify();
      return;
    }
    activating = true;
    const stop = () => {
      clearTimeout(timer);
      workers.removeEventListener('controllerchange', finish);
      candidate.removeEventListener('statechange', finish);
      activating = false;
    };
    const finish = () => {
      // A prepared cache is not a new document. Wait for this worker to both
      // finish activation and control this document, then navigate exactly once.
      if (candidate.state !== 'activated' || workers.controller !== candidate) return;
      stop();
      reload();
    };
    const failed = () => {
      stop();
      toast.error(t('pwa.updateIncomplete', 'Update did not finish'), {
        id: UPDATE_TOAST,
        action: { label: t('pwa.updateAction', 'Reload'), onClick: () => {
          if (registration.waiting === candidate) applyUpdate(candidate);
          else reload();
        } },
      });
    };
    workers.addEventListener('controllerchange', finish);
    candidate.addEventListener('statechange', finish);
    const timer = setTimeout(failed, ACTIVATE_TIMEOUT_MS);
    try {
      if (registration.waiting === candidate) candidate.postMessage({ type: 'SKIP_WAITING' });
      finish();
    } catch {
      failed();
    }
  }

  function notify() {
    const pending = registration.waiting;
    // A worker's first install is not an update and must not ask for a reload.
    if (!owns(registration.active) || !owns(pending) || pending === offered || activating || reloading) return;
    offered = pending;
    toast(t('pwa.updateAvailable', 'New version available'), {
      id: UPDATE_TOAST,
      description: t('pwa.updateBody', 'Reload to switch to the latest build.'),
      duration: Infinity,
      action: { label: t('pwa.updateAction', 'Reload'), onClick: () => applyUpdate(pending) },
      cancel: { label: t('pwa.later', 'Later'), onClick: () => {} },
    });
  }

  const observeInstall = () => {
    const worker = registration.installing;
    if (!owns(worker) || seen.has(worker)) return;
    seen.add(worker);
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed') notify();
    });
  };
  const check = () => {
    if (document.hidden || checking || activating || reloading) return;
    checking = true;
    void registration.update().then(notify).catch(() => {}).finally(() => { checking = false; });
  };
  registration.addEventListener('updatefound', observeInstall);
  window.addEventListener('focus', check);
  document.addEventListener('visibilitychange', check);
  setInterval(check, CHECK_INTERVAL_MS);
  observeInstall();
  notify();
  check();
}

export function registerPwa(): void {
  if (registered || typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  registered = true;
  const workers = navigator.serviceWorker;
  void workers.getRegistration('/').then(async (existing) => {
    const rootScope = new URL('/', location.origin).href;
    if (existing) {
      // Never replace, activate or unregister some other app's worker.
      const stages = [existing.active, existing.waiting, existing.installing].filter(worker => worker !== null);
      if (existing.scope !== rootScope || !stages.length || !stages.every(owns)) return;
      observe(existing, workers);
    } else if (isStandalone()) {
      const owned = await workers.register(SW_PATH, { scope: '/', updateViaCache: 'none' });
      observe(owned, workers);
    }
  }).catch(() => {
    // If worker access is denied (private mode, policy), the website works normally.
  });
}
