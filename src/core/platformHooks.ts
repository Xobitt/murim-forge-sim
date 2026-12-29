import { useEffect, useRef } from 'react';
import type { TabId } from './types';

export const LOW_POWER_STORAGE_KEY = 'murim_forge_low_power_v1';

export function getLowPowerMode(): boolean {
  try {
    return localStorage.getItem(LOW_POWER_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setLowPowerMode(enabled: boolean): void {
  try {
    localStorage.setItem(LOW_POWER_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore restricted storage contexts
  }
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('low-power-mode', enabled);
  }
}

interface CapacitorAppPlugin {
  addListener?: (
    event: string,
    cb: (data: { isActive?: boolean; canGoBack?: boolean }) => void,
  ) => Promise<{ remove: () => void }> | { remove: () => void };
}

interface CapacitorGlobal {
  Plugins?: {
    App?: CapacitorAppPlugin;
  };
}

interface LifecycleOptions {
  onPersist: () => void;
  hasOpenModal: boolean;
  closeTopModal: () => void;
  activeTab: TabId;
  onReturnHome: () => void;
}

/**
 * Capacitor-ready Android & Web lifecycle hooks:
 * - Instant save on visibilitychange (hidden), pagehide, beforeunload, and Capacitor appStateChange.
 * - Back button closes open modal/drawer first, then returns to Home tab before allowing OS exit.
 */
export function useAndroidLifecycle({
  onPersist,
  hasOpenModal,
  closeTopModal,
  activeTab,
  onReturnHome,
}: LifecycleOptions): void {
  const ref = useRef({ onPersist, hasOpenModal, closeTopModal, activeTab, onReturnHome });
  ref.current = { onPersist, hasOpenModal, closeTopModal, activeTab, onReturnHome };

  useEffect(() => {
    setLowPowerMode(getLowPowerMode());
    const saveNow = () => ref.current.onPersist();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') saveNow();
    };
    const onPageHide = () => saveNow();

    window.addEventListener('beforeunload', saveNow);
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibility);

    // Seed history guard entry so browser/Android hardware back can be intercepted gracefully
    try {
      if (!window.history.state?.murimGuard) {
        window.history.pushState({ murimGuard: true }, '');
      }
    } catch {
      // Ignore restricted history contexts
    }

    const handleBackAction = (): boolean => {
      if (ref.current.hasOpenModal) {
        ref.current.closeTopModal();
        return true;
      }
      if (ref.current.activeTab !== 'home') {
        ref.current.onReturnHome();
        return true;
      }
      return false;
    };

    const onPopState = () => {
      const handled = handleBackAction();
      if (handled) {
        try {
          window.history.pushState({ murimGuard: true }, '');
        } catch {
          // Ignore
        }
      }
    };
    window.addEventListener('popstate', onPopState);

    // Optional Capacitor App plugin hooks (safe no-op on plain web)
    const capApp = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor?.Plugins?.App;
    const handles: ({ remove: () => void } | Promise<{ remove: () => void }>)[] = [];
    if (capApp?.addListener) {
      handles.push(
        capApp.addListener('appStateChange', (state) => {
          if (state && state.isActive === false) saveNow();
        }),
      );
      handles.push(
        capApp.addListener('backButton', () => {
          handleBackAction();
        }),
      );
    }

    return () => {
      window.removeEventListener('beforeunload', saveNow);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('popstate', onPopState);
      handles.forEach((h) => {
        if (h && typeof (h as Promise<{ remove: () => void }>).then === 'function') {
          (h as Promise<{ remove: () => void }>).then((res) => res?.remove?.()).catch(() => {});
        } else {
          (h as { remove?: () => void })?.remove?.();
        }
      });
    };
  }, []);
}
