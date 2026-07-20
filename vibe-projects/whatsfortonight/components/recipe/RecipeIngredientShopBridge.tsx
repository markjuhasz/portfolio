'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { ShoppingLine, ShoppingProductPick } from '@/lib/shopping/from-plan';

type RecipeIngredientShopBridgeValue = {
  /** Current recipe page scope (null when not on a recipe utility session). */
  activeRecipeId: string | null;
  /** Latest shopping preview lines for the active recipe (from RecipeShoppingPanel). */
  previewLines: ShoppingLine[] | null;
  setPreviewLines: (lines: ShoppingLine[] | null) => void;
  /**
   * Selected product per ingredient (`productPickKey` from `lib/shopping/product-pick-key`:
   * real EAN, or `__cat__:uuid` for catalog-only).
   */
  productEanByIngredientId: Record<string, string>;
  setProductPickForIngredient: (ingredientId: string, pickKey: string) => void;
  clearProductPickForIngredient: (ingredientId: string) => void;
  /** Extra semantic / catalog picks keyed by ingredient id (merged in shopping preview). */
  semanticAlternativesByIngredientId: Record<string, ShoppingProductPick[]>;
  setSemanticAlternativesForIngredient: (
    ingredientId: string,
    picks: ShoppingProductPick[]
  ) => void;
  clearAllSemanticAlternatives: () => void;
  /** User will buy this ingredient outside the store (merged in shopping preview). */
  offShopPickByIngredientId: Record<string, ShoppingProductPick | null>;
  setOffShopPickForIngredient: (ingredientId: string, pick: ShoppingProductPick | null) => void;
  clearAllOffShopPicks: () => void;
  /** Ask ingredient badge UI to open its picker for this ingredient. */
  requestedPickerIngredientId: string | null;
  requestOpenPickerForIngredient: (ingredientId: string | null) => void;
  /** Call when entering a recipe page utility session. */
  beginRecipeSession: (recipeId: string) => void;
  /** Call when leaving the recipe page. */
  endRecipeSession: () => void;
};

const RecipeIngredientShopBridgeContext =
  createContext<RecipeIngredientShopBridgeValue | null>(null);

const CACHE_KEY = 'recipe-shop-bridge-v1';
const CACHE_MAX_RECIPES = 20;

type RecipeShopSelectionCache = {
  byRecipeId: Record<
    string,
    {
      productEanByIngredientId: Record<string, string>;
      offShopPickByIngredientId: Record<string, ShoppingProductPick | null>;
      updatedAt: number;
    }
  >;
};

function readSelectionCache(): RecipeShopSelectionCache {
  if (typeof window === 'undefined') return { byRecipeId: {} };
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return { byRecipeId: {} };
    const parsed = JSON.parse(raw) as Partial<RecipeShopSelectionCache>;
    return {
      byRecipeId: parsed.byRecipeId ?? {},
    };
  } catch {
    return { byRecipeId: {} };
  }
}

function writeSelectionCache(cache: RecipeShopSelectionCache): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* ignore quota / serialization errors */
  }
}

function persistSelectionForRecipe(
  recipeId: string,
  productByIngredient: Record<string, string>,
  offShopByIngredient: Record<string, ShoppingProductPick | null>
): void {
  const cache = readSelectionCache();
  const nextByRecipeId = { ...cache.byRecipeId };
  nextByRecipeId[recipeId] = {
    productEanByIngredientId: productByIngredient,
    offShopPickByIngredientId: offShopByIngredient,
    updatedAt: Date.now(),
  };
  const entries = Object.entries(nextByRecipeId).sort(
    (a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0)
  );
  const trimmedEntries = entries.slice(0, CACHE_MAX_RECIPES);
  writeSelectionCache({ byRecipeId: Object.fromEntries(trimmedEntries) });
}

export function RecipeIngredientShopBridgeProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [activeRecipeId, setActiveRecipeId] = useState<string | null>(null);
  const [previewLines, setPreviewLinesState] = useState<ShoppingLine[] | null>(null);
  const [productEanByIngredientId, setProductEanByIngredientId] = useState<
    Record<string, string>
  >({});
  const [semanticAlternativesByIngredientId, setSemanticAlternativesByIngredientId] = useState<
    Record<string, ShoppingProductPick[]>
  >({});
  const [offShopPickByIngredientId, setOffShopPickByIngredientId] = useState<
    Record<string, ShoppingProductPick | null>
  >({});
  const [requestedPickerIngredientId, setRequestedPickerIngredientId] = useState<string | null>(
    null
  );
  const lastRecipeIdRef = useRef<string | null>(null);

  const setPreviewLines = useCallback((lines: ShoppingLine[] | null) => {
    setPreviewLinesState(lines);
  }, []);

  const setProductPickForIngredient = useCallback((ingredientId: string, pickKey: string) => {
    setProductEanByIngredientId((prev) => ({ ...prev, [ingredientId]: pickKey }));
  }, []);

  const setSemanticAlternativesForIngredient = useCallback(
    (ingredientId: string, picks: ShoppingProductPick[]) => {
      setSemanticAlternativesByIngredientId((prev) => ({ ...prev, [ingredientId]: picks }));
    },
    []
  );

  const clearAllSemanticAlternatives = useCallback(() => {
    setSemanticAlternativesByIngredientId({});
  }, []);

  const setOffShopPickForIngredient = useCallback(
    (ingredientId: string, pick: ShoppingProductPick | null) => {
      setOffShopPickByIngredientId((prev) => {
        const next = { ...prev };
        if (pick == null) delete next[ingredientId];
        else next[ingredientId] = pick;
        return next;
      });
    },
    []
  );

  const clearAllOffShopPicks = useCallback(() => {
    setOffShopPickByIngredientId({});
  }, []);

  const requestOpenPickerForIngredient = useCallback((ingredientId: string | null) => {
    setRequestedPickerIngredientId(ingredientId);
  }, []);

  const clearProductPickForIngredient = useCallback((ingredientId: string) => {
    setProductEanByIngredientId((prev) => {
      const next = { ...prev };
      delete next[ingredientId];
      return next;
    });
  }, []);

  const beginRecipeSession = useCallback((recipeId: string) => {
    setActiveRecipeId(recipeId);
    if (lastRecipeIdRef.current !== recipeId) {
      const cached = readSelectionCache().byRecipeId[recipeId];
      setProductEanByIngredientId(cached?.productEanByIngredientId ?? {});
      setSemanticAlternativesByIngredientId({});
      setOffShopPickByIngredientId(cached?.offShopPickByIngredientId ?? {});
      setPreviewLinesState(null);
      lastRecipeIdRef.current = recipeId;
    }
  }, []);

  const endRecipeSession = useCallback(() => {
    setActiveRecipeId(null);
    setPreviewLinesState(null);
    setProductEanByIngredientId({});
    setSemanticAlternativesByIngredientId({});
    setOffShopPickByIngredientId({});
    setRequestedPickerIngredientId(null);
    lastRecipeIdRef.current = null;
  }, []);

  useEffect(() => {
    if (!activeRecipeId) return;
    persistSelectionForRecipe(
      activeRecipeId,
      productEanByIngredientId,
      offShopPickByIngredientId
    );
  }, [activeRecipeId, productEanByIngredientId, offShopPickByIngredientId]);

  const value = useMemo(
    () => ({
      activeRecipeId,
      previewLines,
      setPreviewLines,
      productEanByIngredientId,
      setProductPickForIngredient,
      clearProductPickForIngredient,
      semanticAlternativesByIngredientId,
      setSemanticAlternativesForIngredient,
      clearAllSemanticAlternatives,
      offShopPickByIngredientId,
      setOffShopPickForIngredient,
      clearAllOffShopPicks,
      requestedPickerIngredientId,
      requestOpenPickerForIngredient,
      beginRecipeSession,
      endRecipeSession,
    }),
    [
      activeRecipeId,
      previewLines,
      setPreviewLines,
      productEanByIngredientId,
      setProductPickForIngredient,
      clearProductPickForIngredient,
      semanticAlternativesByIngredientId,
      setSemanticAlternativesForIngredient,
      clearAllSemanticAlternatives,
      offShopPickByIngredientId,
      setOffShopPickForIngredient,
      clearAllOffShopPicks,
      requestedPickerIngredientId,
      requestOpenPickerForIngredient,
      beginRecipeSession,
      endRecipeSession,
    ]
  );

  return (
    <RecipeIngredientShopBridgeContext.Provider value={value}>
      {children}
    </RecipeIngredientShopBridgeContext.Provider>
  );
}

export function useRecipeIngredientShopBridge(): RecipeIngredientShopBridgeValue {
  const ctx = useContext(RecipeIngredientShopBridgeContext);
  if (!ctx) {
    throw new Error(
      'useRecipeIngredientShopBridge must be used within RecipeIngredientShopBridgeProvider'
    );
  }
  return ctx;
}

export function useOptionalRecipeIngredientShopBridge(): RecipeIngredientShopBridgeValue | null {
  return useContext(RecipeIngredientShopBridgeContext);
}
