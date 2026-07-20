'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  getMergedMeasurementOverrides,
  getMeasurementPreferenceState,
  setMeasurementPreset,
  setMeasurementIngredientUnitOverride,
  setMeasurementUnitOverride,
  subscribePreferencesChanged,
  type MeasurementPreset,
} from '@/lib/app-preferences';

type Ctx = {
  version: number;
  mergedOverrides: Record<string, string>;
  ingredientUnitOverrides: Record<string, string>;
  preset: MeasurementPreset;
  setPreset: (p: MeasurementPreset) => void;
  setUnitOverride: (
    sourceUnitRaw: string,
    targetUnitRaw: string,
    ingredientName?: string
  ) => void;
};

const MeasurementPreferencesContext = createContext<Ctx | null>(null);

export function MeasurementPreferencesProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [version, setVersion] = useState(0);

  const bump = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => subscribePreferencesChanged(bump), [bump]);

  const mergedOverrides = useMemo(() => {
    void version;
    return getMergedMeasurementOverrides();
  }, [version]);

  const preset = useMemo(() => {
    void version;
    return getMeasurementPreferenceState().preset;
  }, [version]);

  const ingredientUnitOverrides = useMemo(() => {
    void version;
    return getMeasurementPreferenceState().ingredientUnitOverrides;
  }, [version]);

  const setPreset = useCallback((p: MeasurementPreset) => {
    setMeasurementPreset(p);
  }, []);

  const setUnitOverride = useCallback(
    (
      sourceUnitRaw: string,
      targetUnitRaw: string,
      ingredientName?: string
    ) => {
      if (ingredientName?.trim()) {
        setMeasurementIngredientUnitOverride(
          ingredientName,
          sourceUnitRaw,
          targetUnitRaw
        );
        return;
      }
      setMeasurementUnitOverride(sourceUnitRaw, targetUnitRaw);
    },
    []
  );

  const value = useMemo(
    () => ({
      version,
      mergedOverrides,
      ingredientUnitOverrides,
      preset,
      setPreset,
      setUnitOverride,
    }),
    [
      version,
      mergedOverrides,
      ingredientUnitOverrides,
      preset,
      setPreset,
      setUnitOverride,
    ]
  );

  return (
    <MeasurementPreferencesContext.Provider value={value}>
      {children}
    </MeasurementPreferencesContext.Provider>
  );
}

export function useMeasurementPreferences(): Ctx {
  const ctx = useContext(MeasurementPreferencesContext);
  if (!ctx) {
    throw new Error(
      'useMeasurementPreferences must be used within MeasurementPreferencesProvider'
    );
  }
  return ctx;
}
