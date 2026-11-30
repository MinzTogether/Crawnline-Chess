import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppState, GameMode } from '../types/chess';
import type { HubSection } from '../components/MainHub';
import { shouldConfirmExitMatch } from '../game/exitGuard';

export interface UseMatchExitGuardParams {
  appState: AppState;
  activeMode: GameMode;
  isGameOver: boolean;
  onReturnToHub: (targetSection: HubSection) => void;
}

export function useMatchExitGuard({
  appState,
  activeMode,
  isGameOver,
  onReturnToHub,
}: UseMatchExitGuardParams) {
  const [pendingExitTarget, setPendingExitTarget] = useState<HubSection | null>(null);
  const hasHistoryGuardRef = useRef<boolean>(false);
  const onReturnToHubRef = useRef(onReturnToHub);
  onReturnToHubRef.current = onReturnToHub;

  const isExitGuardActive = shouldConfirmExitMatch({
    appState,
    activeMode,
    isGameOver,
  });

  const requestExitToHub = useCallback(
    (targetSection: HubSection) => {
      if (isExitGuardActive) {
        setPendingExitTarget(targetSection);
        return;
      }
      onReturnToHubRef.current(targetSection);
    },
    [isExitGuardActive]
  );

  const cancelPendingExit = useCallback(() => {
    setPendingExitTarget(null);
  }, []);

  const clearExitGuard = useCallback(() => {
    hasHistoryGuardRef.current = false;
    setPendingExitTarget(null);
  }, []);

  // Intercept browser/device Back navigation while an unfinished match is active
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!isExitGuardActive) {
      hasHistoryGuardRef.current = false;
      return;
    }

    if (!hasHistoryGuardRef.current) {
      try {
        window.history.pushState({ crownlineMatchGuard: true }, '');
        hasHistoryGuardRef.current = true;
      } catch {
        // Ignore restricted history APIs in sandboxed iframes
      }
    }

    const handlePopState = () => {
      try {
        window.history.pushState({ crownlineMatchGuard: true }, '');
      } catch {
        // Ignore restricted history APIs
      }
      setPendingExitTarget('home');
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [isExitGuardActive]);

  return {
    pendingExitTarget,
    isExitGuardActive,
    requestExitToHub,
    cancelPendingExit,
    clearExitGuard,
  };
}
