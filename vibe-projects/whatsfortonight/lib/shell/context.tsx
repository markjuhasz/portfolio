'use client';

/** Shell `utility` slot: see WHA-9 ownership comment in `components/shell/AppShell.tsx`. */

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

type ShellContextValue = {
  utility: ReactNode;
  setUtility: (node: ReactNode) => void;
  /** xl right context column hidden when true; floating control expands again. */
  utilityPanelCollapsed: boolean;
  setUtilityPanelCollapsed: (collapsed: boolean) => void;
};

const ShellContext = createContext<ShellContextValue | null>(null);

export function ShellProvider({ children }: { children: ReactNode }) {
  const [utility, setUtilityState] = useState<ReactNode>(null);
  const [utilityPanelCollapsed, setUtilityPanelCollapsedState] = useState(false);

  const setUtility = useCallback((node: ReactNode) => {
    setUtilityState(node);
    if (node == null) {
      setUtilityPanelCollapsedState(false);
    }
  }, []);

  const setUtilityPanelCollapsed = useCallback((collapsed: boolean) => {
    setUtilityPanelCollapsedState(collapsed);
  }, []);

  const value = useMemo(
    () => ({
      utility,
      setUtility,
      utilityPanelCollapsed,
      setUtilityPanelCollapsed,
    }),
    [utility, setUtility, utilityPanelCollapsed, setUtilityPanelCollapsed]
  );

  return (
    <ShellContext.Provider value={value}>{children}</ShellContext.Provider>
  );
}

export function useShell() {
  const ctx = useContext(ShellContext);
  if (!ctx) {
    throw new Error('useShell must be used within ShellProvider');
  }
  return ctx;
}

export function useOptionalShell() {
  return useContext(ShellContext);
}
