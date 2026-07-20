'use client';

import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { ProcessedRecipeInput, Ingredient, InstructionStep } from '@/lib/types/recipe';
import { fetchSessionUser } from '@/lib/auth/client';
import Link from 'next/link';
import IngredientInput from '@/components/IngredientInput';
import UnitInput from '@/components/UnitInput';

type NearbyStore = {
  id: string;
  name: string;
  chain: string | null;
  distance_m: number;
};

type ChainOption = {
  value: string;
  label: string;
  storeId: string;
};

type StoreSearchProduct = {
  store_id?: string | null;
  ean?: string;
  name: string;
  nutriscore_grade?: string | null;
  price_huf?: number | null;
};

type AddIngredientTab = 'manual' | 'shop';

const BUDAPEST_CENTER = { lat: 47.4979, lng: 19.0402 };

function normalizeInstructionIngredientUnits(
  steps: InstructionStep[],
  ingredients: Ingredient[]
): InstructionStep[] {
  const ingredientById = new Map(
    ingredients.map((ingredient) => [ingredient.id, ingredient] as const)
  );
  const inferIngredientIdsFromText = (text: string): string[] => {
    const normalizedText = text.toLowerCase();
    return ingredients
      .filter((ingredient) => {
        const name = ingredient.name.trim().toLowerCase();
        if (name.length < 3) return false;
        return normalizedText.includes(name);
      })
      .map((ingredient) => ingredient.id);
  };

  return steps.map((step, index) => {
    const explicitIds = Array.isArray(step.ingredients) ? step.ingredients : [];
    const inferredIds = inferIngredientIdsFromText(step.text || '');
    const mergedIds = [...new Set([...explicitIds, ...inferredIds])];
    const nextQuantities: NonNullable<InstructionStep['quantities']> = {
      ...(step.quantities || {}),
    };

    for (const ingredientId of mergedIds) {
      const ingredient = ingredientById.get(ingredientId);
      if (!ingredient) continue;
      const existing = nextQuantities[ingredientId];
      const fallbackUnit = (ingredient.unit || '').trim();
      if (!existing) {
        nextQuantities[ingredientId] = {
          quantity: Number.isFinite(ingredient.quantity) ? ingredient.quantity : 0,
          unit: fallbackUnit,
        };
        continue;
      }
      nextQuantities[ingredientId] = {
        quantity:
          Number.isFinite(existing.quantity) && existing.quantity > 0
            ? existing.quantity
            : Number.isFinite(ingredient.quantity)
              ? ingredient.quantity
              : 0,
        unit: (existing.unit || '').trim() || fallbackUnit,
      };
    }

    return {
      ...step,
      step: index + 1,
      ingredients: mergedIds,
      quantities: Object.keys(nextQuantities).length > 0 ? nextQuantities : undefined,
    };
  });
}

function normalizeInstructionsWithIngredientUnits(
  preview: ProcessedRecipeInput
): ProcessedRecipeInput['instructions'] {
  return {
    detailed: normalizeInstructionIngredientUnits(
      preview.instructions.detailed || [],
      preview.ingredients || []
    ),
    shortened: normalizeInstructionIngredientUnits(
      preview.instructions.shortened || [],
      preview.ingredients || []
    ),
  };
}

export default function EditRecipePage() {
  const router = useRouter();
  const params = useParams();
  const recipeId = params.id as string;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ProcessedRecipeInput | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [prepTimeInput, setPrepTimeInput] = useState<string>('');
  const [cookTimeInput, setCookTimeInput] = useState<string>('');
  const [imageUrl, setImageUrl] = useState<string>('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [originalImageUrl, setOriginalImageUrl] = useState<string | null>(null);
  const [isInstructionImportOpen, setIsInstructionImportOpen] = useState(false);
  const [instructionImportText, setInstructionImportText] = useState('');
  const [isParsingInstructions, setIsParsingInstructions] = useState(false);
  const [instructionImportMode, setInstructionImportMode] = useState<'replace' | 'append'>('replace');
  const [isAddIngredientOpen, setIsAddIngredientOpen] = useState(false);
  const [addIngredientTab, setAddIngredientTab] = useState<AddIngredientTab>('manual');
  const [manualIngredientName, setManualIngredientName] = useState('');
  const [manualIngredientQuantity, setManualIngredientQuantity] = useState('1');
  const [manualIngredientUnit, setManualIngredientUnit] = useState('g');
  const [addIngredientError, setAddIngredientError] = useState<string | null>(null);
  const [nearbyStores, setNearbyStores] = useState<NearbyStore[]>([]);
  const [loadingNearbyStores, setLoadingNearbyStores] = useState(false);
  const [selectedShopChain, setSelectedShopChain] = useState<string>('');
  const [shopSearchQuery, setShopSearchQuery] = useState('');
  const [shopSearchResults, setShopSearchResults] = useState<StoreSearchProduct[]>([]);
  const [shopSearchLoading, setShopSearchLoading] = useState(false);
  const [selectedShopProduct, setSelectedShopProduct] = useState<StoreSearchProduct | null>(null);
  const chainOptions: ChainOption[] = nearbyStores.reduce<ChainOption[]>((acc, store) => {
    const value = (store.chain || 'store').trim().toLowerCase();
    if (!value) return acc;
    if (acc.some((opt) => opt.value === value)) return acc;
    acc.push({
      value,
      label: store.chain ? store.chain : 'Store',
      storeId: store.id,
    });
    return acc;
  }, []);
  const selectedShopStoreId =
    chainOptions.find((opt) => opt.value === selectedShopChain)?.storeId ?? '';

  // Load recipe data
  useEffect(() => {
    loadRecipe();
  }, [recipeId]);

  const loadRecipe = async () => {
    try {
      setLoading(true);
      setError(null);

      const user = await fetchSessionUser();
      if (!user) {
        throw new Error('You must be logged in to edit recipes');
      }

      const ensureRes = await fetch(
        `/api/recipes/${encodeURIComponent(recipeId)}/ensure-editable`,
        {
          method: 'POST',
          credentials: 'include',
        }
      );
      const ensurePayload = await ensureRes.json();
      if (!ensureRes.ok || !ensurePayload.recipe_id) {
        throw new Error(ensurePayload.error || 'Could not prepare recipe for editing');
      }
      const editableRecipeId = ensurePayload.recipe_id as string;
      if (editableRecipeId !== recipeId) {
        router.replace(`/recipes/${editableRecipeId}/edit`);
        return;
      }

      const res = await fetch(`/api/recipes/${editableRecipeId}`, {
        credentials: 'include',
      });
      const payload = await res.json();

      if (!res.ok || !payload.recipe) {
        throw new Error('Recipe not found');
      }

      const recipe = payload.recipe;

      // Transform recipe to ProcessedRecipeInput format
      const recipeData = (recipe.recipe_data ?? {}) as Partial<ProcessedRecipeInput>;
      const transformed: ProcessedRecipeInput = {
        title: recipe.title,
        description: recipe.description || '',
        baseServings: recipe.base_servings,
        prepTime: recipe.prep_time || 1,
        cookTime: recipe.cook_time || 1,
        difficulty: (recipe.difficulty as 'easy' | 'medium' | 'hard') || 'medium',
        cuisine: recipe.cuisine || '',
        category: recipe.category || '',
        ingredients: recipeData?.ingredients || [],
        instructions: recipeData?.instructions || {
          detailed: [],
          shortened: [],
        },
        nutrition: recipeData?.nutrition || {
          perServing: {
            calories: 0,
            protein: 0,
            carbs: 0,
            fat: 0,
          },
        },
      };

      setPreview(transformed);
      setPrepTimeInput(recipe.prep_time?.toString() || '');
      setCookTimeInput(recipe.cook_time?.toString() || '');
      setImageUrl(recipe.image_url || '');
      setOriginalImageUrl(recipe.image_url);
      if (recipe.image_url) {
        setImagePreview(recipe.image_url);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load recipe'
      );
    } finally {
      setLoading(false);
    }
  };

  const resetAddIngredientModal = () => {
    setAddIngredientTab('manual');
    setManualIngredientName('');
    setManualIngredientQuantity('1');
    setManualIngredientUnit('g');
    setAddIngredientError(null);
    setShopSearchQuery('');
    setShopSearchResults([]);
    setSelectedShopProduct(null);
    setSelectedShopChain('');
  };

  const openAddIngredientModal = () => {
    resetAddIngredientModal();
    setIsAddIngredientOpen(true);
  };

  const closeAddIngredientModal = () => {
    setIsAddIngredientOpen(false);
    setAddIngredientError(null);
  };

  const addIngredientToPreview = (opts: {
    name: string;
    quantity: number;
    unit: string;
    notes?: string | null;
  }) => {
    if (!preview) return;
    const cleanName = opts.name.trim();
    if (!cleanName) {
      setAddIngredientError('Ingredient name is required.');
      return;
    }
    if (!Number.isFinite(opts.quantity) || opts.quantity <= 0) {
      setAddIngredientError('Quantity must be greater than 0.');
      return;
    }
    const cleanUnit = opts.unit.trim() || 'pcs';
    const newIngredient: Ingredient = {
      id: `ing-${Date.now()}`,
      name: cleanName,
      quantity: opts.quantity,
      unit: cleanUnit,
      notes: opts.notes ?? null,
      group: null,
    };
    setPreview({
      ...preview,
      ingredients: [...preview.ingredients, newIngredient],
    });
    closeAddIngredientModal();
  };

  const handleAddManualIngredient = () => {
    const quantity = parseFloat(manualIngredientQuantity);
    addIngredientToPreview({
      name: manualIngredientName,
      quantity: Number.isFinite(quantity) ? quantity : 0,
      unit: manualIngredientUnit,
    });
  };

  const handleAddShopIngredient = () => {
    if (!selectedShopProduct) {
      setAddIngredientError('Pick a product from the selected shop first.');
      return;
    }
    const quantity = parseFloat(manualIngredientQuantity);
    const noteParts = [
      selectedShopProduct.ean ? `EAN ${selectedShopProduct.ean}` : null,
      selectedShopProduct.nutriscore_grade
        ? `Nutri-Score ${selectedShopProduct.nutriscore_grade.toUpperCase()}`
        : null,
    ].filter(Boolean);
    addIngredientToPreview({
      name: selectedShopProduct.name,
      quantity: Number.isFinite(quantity) ? quantity : 0,
      unit: manualIngredientUnit || 'pcs',
      notes: noteParts.length > 0 ? noteParts.join(' · ') : null,
    });
  };

  useEffect(() => {
    if (!isAddIngredientOpen) return;
    let cancelled = false;
    const loadStores = async () => {
      setLoadingNearbyStores(true);
      let lat = BUDAPEST_CENTER.lat;
      let lng = BUDAPEST_CENTER.lng;
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        await new Promise<void>((resolve) => {
          navigator.geolocation.getCurrentPosition(
            (p) => {
              lat = p.coords.latitude;
              lng = p.coords.longitude;
              resolve();
            },
            () => resolve(),
            { maximumAge: 120_000, timeout: 6000 }
          );
        });
      }
      try {
        const res = await fetch(`/api/stores/nearby?lat=${lat}&lng=${lng}&limit=12`, {
          credentials: 'include',
        });
        if (!res.ok) throw new Error('Could not load stores');
        const data = await res.json();
        if (cancelled) return;
        const stores = (Array.isArray(data.stores) ? data.stores : []) as NearbyStore[];
        setNearbyStores(stores);
        const firstChain = stores.find((s) => (s.chain || '').trim())?.chain?.trim().toLowerCase();
        if (firstChain) {
          setSelectedShopChain((prev) => prev || firstChain);
        } else if (stores.length > 0) {
          setSelectedShopChain((prev) => prev || 'store');
        }
      } catch {
        if (!cancelled) {
          setNearbyStores([]);
          setSelectedShopChain('');
        }
      } finally {
        if (!cancelled) {
          setLoadingNearbyStores(false);
        }
      }
    };
    void loadStores();
    return () => {
      cancelled = true;
    };
  }, [isAddIngredientOpen]);

  useEffect(() => {
    if (!isAddIngredientOpen || addIngredientTab !== 'shop') return;
    const q = shopSearchQuery.trim();
    if (q.length < 2 || !selectedShopStoreId) {
      setShopSearchResults([]);
      setShopSearchLoading(false);
      return;
    }
    let cancelled = false;
    setShopSearchLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch('/api/recipes/ingredient-semantic-picks', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            store_id: selectedShopStoreId,
            query: q,
            limit: 24,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setShopSearchResults([]);
          return;
        }
        const products = Array.isArray(data.picks)
          ? (data.picks as StoreSearchProduct[])
          : [];
        setShopSearchResults(products);
      } catch {
        if (!cancelled) setShopSearchResults([]);
      } finally {
        if (!cancelled) setShopSearchLoading(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      setShopSearchLoading(false);
    };
  }, [isAddIngredientOpen, addIngredientTab, shopSearchQuery, selectedShopStoreId]);

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setImageFile(file);
      setImageUrl(''); // Clear URL if file is selected
      const reader = new FileReader();
      reader.onloadend = () => {
        setImagePreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleImageUrlChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const url = e.target.value;
    setImageUrl(url);
    if (url) {
      setImageFile(null); // Clear file if URL is entered
      setImagePreview(url);
    } else {
      setImagePreview(originalImageUrl);
    }
  };

  const uploadImage = async (): Promise<string | null> => {
    if (imageFile) {
      setIsUploadingImage(true);
      try {
        const formData = new FormData();
        formData.append('file', imageFile);

        const response = await fetch('/api/recipes/upload-image', {
          method: 'POST',
          credentials: 'include',
          body: formData,
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.error || 'Failed to upload image');
        }

        const data = await response.json();
        return data.url;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to upload image');
        return null;
      } finally {
        setIsUploadingImage(false);
      }
    }
    return imageUrl || originalImageUrl;
  };

  const handleSave = async () => {
    if (!preview) return;

    setIsSaving(true);
    setError(null);

    try {
      // Validate ingredients
      const invalidIngredients = preview.ingredients.filter(ing => !ing.name.trim());
      if (invalidIngredients.length > 0) {
        throw new Error('All ingredients must have a name');
      }

      // Validate instructions
      const invalidInstructions = preview.instructions.detailed.filter(inst => !inst.text.trim());
      if (invalidInstructions.length > 0) {
        throw new Error('All instruction steps must have text');
      }

      if (preview.ingredients.length === 0) {
        throw new Error('Recipe must have at least one ingredient');
      }

      const user = await fetchSessionUser();
      if (!user) {
        throw new Error('You must be logged in to save recipes');
      }

      // Upload image if file is selected
      const finalImageUrl = await uploadImage();

      const normalizedInstructions = normalizeInstructionsWithIngredientUnits(preview);

      // Update the recipe
      const response = await fetch(`/api/recipes/${recipeId}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: preview.title,
          description: preview.description,
          image_url: finalImageUrl,
          base_servings: preview.baseServings,
          prep_time: preview.prepTime || 1,
          cook_time: preview.cookTime || 1,
          difficulty: preview.difficulty,
          cuisine: preview.cuisine,
          category: preview.category,
          recipe_data: {
            ingredients: preview.ingredients,
            instructions: normalizedInstructions,
            nutrition: preview.nutrition,
          },
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to update recipe');
      }

      router.push(`/recipes/${recipeId}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save recipe'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleParseInstructionImport = async () => {
    if (!preview) return;
    const text = instructionImportText.trim();
    if (!text) {
      setError('Paste instruction text before importing.');
      return;
    }

    setIsParsingInstructions(true);
    setError(null);
    try {
      const response = await fetch('/api/recipes/parse-instructions', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          ingredients: preview.ingredients,
          baseServings: preview.baseServings,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to parse instructions');
      }

      const parsedDetailed = (data.instructions?.detailed || []) as InstructionStep[];
      const parsedShortened = (data.instructions?.shortened || []) as InstructionStep[];
      if (parsedDetailed.length === 0) {
        throw new Error('No instruction steps were found in that text.');
      }

      const detailed =
        instructionImportMode === 'append'
          ? [...preview.instructions.detailed, ...parsedDetailed]
          : parsedDetailed;
      const shortened =
        instructionImportMode === 'append'
          ? [...preview.instructions.shortened, ...parsedShortened]
          : parsedShortened;

      const nextPreview: ProcessedRecipeInput = {
        ...preview,
        instructions: {
          detailed: detailed.map((step, index) => ({ ...step, step: index + 1 })),
          shortened: shortened.map((step, index) => ({ ...step, step: index + 1 })),
        },
      };
      setPreview({
        ...nextPreview,
        instructions: normalizeInstructionsWithIngredientUnits(nextPreview),
      });
      setInstructionImportText('');
      setIsInstructionImportOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse instructions');
    } finally {
      setIsParsingInstructions(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <p className="text-gray-700 text-lg">Loading recipe...</p>
        </div>
      </div>
    );
  }

  if (error && !preview) {
    return (
      <div className="min-h-screen bg-gray-50">
        <div className="max-w-4xl mx-auto px-4 py-8">
          <Link
            href={`/recipes/${recipeId}`}
            className="inline-flex items-center text-blue-600 hover:text-blue-700 mb-6"
          >
            ← Back to Recipe
          </Link>
          <div className="bg-white rounded-lg shadow-md p-6">
            <div 
              className="mb-4 p-4 bg-red-50 border-2 border-red-300 rounded-lg"
              role="alert"
              aria-live="polite"
            >
              <p className="text-red-900 font-semibold mb-1">Error</p>
              <p className="text-red-800 text-sm">{error}</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!preview) {
    return null;
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-4xl mx-auto px-4 py-8">
        <Link
          href={`/recipes/${recipeId}`}
          className="inline-flex items-center text-blue-600 hover:text-blue-700 mb-6"
        >
          ← Back to Recipe
        </Link>
        <h1 className="text-3xl font-bold text-gray-900 mb-6">Edit Recipe</h1>

        <div className="space-y-6">
          <div className="bg-white rounded-lg shadow-md p-6">
            <h2 className="text-2xl font-bold text-gray-900 mb-4">
              Edit Recipe Details
            </h2>

            <div className="space-y-4 mb-6">
              <div>
                <label htmlFor="title" className="block text-sm font-medium text-gray-700 mb-1">
                  Title
                </label>
                <input
                  id="title"
                  type="text"
                  value={preview.title}
                  onChange={(e) =>
                    setPreview({ ...preview, title: e.target.value })
                  }
                  className="w-full p-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none text-gray-900"
                />
              </div>

              <div>
                <label htmlFor="description" className="block text-sm font-medium text-gray-900 mb-1">
                  Description
                </label>
                <textarea
                  id="description"
                  value={preview.description}
                  onChange={(e) =>
                    setPreview({ ...preview, description: e.target.value })
                  }
                  className="w-full p-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none h-24 text-gray-900"
                />
              </div>

              <div>
                <label htmlFor="image" className="block text-sm font-medium text-gray-900 mb-1">
                  Recipe Image
                </label>
                <div className="space-y-2">
                  <div>
                    <input
                      id="image-file"
                      type="file"
                      accept="image/jpeg,image/jpg,image/png,image/webp,image/gif"
                      onChange={handleImageFileChange}
                      className="w-full p-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none text-gray-900 text-sm"
                      aria-describedby="image-help"
                    />
                    <p id="image-help" className="mt-1 text-xs text-gray-600">
                      Upload an image file (JPEG, PNG, WebP, or GIF, max 5MB)
                    </p>
                  </div>
                  <div className="text-center text-gray-500 text-sm">OR</div>
                  <div>
                    <input
                      id="image-url"
                      type="url"
                      value={imageUrl}
                      onChange={handleImageUrlChange}
                      placeholder="Paste image URL here..."
                      className="w-full p-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none text-gray-900"
                      aria-describedby="image-url-help"
                    />
                    <p id="image-url-help" className="mt-1 text-xs text-gray-600">
                      Or paste a URL to an image
                    </p>
                  </div>
                  {imagePreview && (
                    <div className="mt-2">
                      <img
                        src={imagePreview}
                        alt="Recipe preview"
                        className="w-full h-48 object-cover rounded-lg border-2 border-gray-300"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setImagePreview(null);
                          setImageFile(null);
                          setImageUrl('');
                        }}
                        className="mt-2 text-sm text-red-600 hover:text-red-800 focus:outline-none focus:ring-2 focus:ring-red-600 rounded px-2 py-1"
                      >
                        Remove image
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="servings" className="block text-sm font-medium text-gray-900 mb-1">
                    Servings
                  </label>
                  <input
                    id="servings"
                    type="number"
                    value={preview.baseServings}
                    onChange={(e) =>
                      setPreview({
                        ...preview,
                        baseServings: parseInt(e.target.value, 10) || 1,
                      })
                    }
                    className="w-full p-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none text-gray-900"
                  />
                </div>
                <div>
                  <label htmlFor="difficulty" className="block text-sm font-medium text-gray-900 mb-1">
                    Difficulty
                  </label>
                  <select
                    id="difficulty"
                    value={preview.difficulty}
                    onChange={(e) =>
                      setPreview({
                        ...preview,
                        difficulty: e.target.value as 'easy' | 'medium' | 'hard',
                      })
                    }
                    className="w-full p-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none text-gray-900 bg-white"
                  >
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="prepTime" className="block text-sm font-medium text-gray-900 mb-1">
                    Prep Time (minutes)
                  </label>
                  <input
                    id="prepTime"
                    type="number"
                    min="1"
                    value={prepTimeInput}
                    onChange={(e) => {
                      setPrepTimeInput(e.target.value);
                    }}
                    onBlur={(e) => {
                      const value = e.target.value;
                      const numValue = parseInt(value, 10);
                      if (value === '' || isNaN(numValue) || numValue < 1) {
                        setPrepTimeInput('1');
                        setPreview({
                          ...preview,
                          prepTime: 1,
                        });
                      } else {
                        setPreview({
                          ...preview,
                          prepTime: numValue,
                        });
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.currentTarget.blur();
                      }
                    }}
                    className="w-full p-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none text-gray-900"
                  />
                </div>
                <div>
                  <label htmlFor="cookTime" className="block text-sm font-medium text-gray-900 mb-1">
                    Cook Time (minutes)
                  </label>
                  <input
                    id="cookTime"
                    type="number"
                    min="1"
                    value={cookTimeInput}
                    onChange={(e) => {
                      setCookTimeInput(e.target.value);
                    }}
                    onBlur={(e) => {
                      const value = e.target.value;
                      const numValue = parseInt(value, 10);
                      if (value === '' || isNaN(numValue) || numValue < 1) {
                        setCookTimeInput('1');
                        setPreview({
                          ...preview,
                          cookTime: 1,
                        });
                      } else {
                        setPreview({
                          ...preview,
                          cookTime: numValue,
                        });
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.currentTarget.blur();
                      }
                    }}
                    className="w-full p-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none text-gray-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="cuisine" className="block text-sm font-medium text-gray-900 mb-1">
                    Cuisine
                  </label>
                  <input
                    id="cuisine"
                    type="text"
                    value={preview.cuisine}
                    onChange={(e) =>
                      setPreview({ ...preview, cuisine: e.target.value })
                    }
                    className="w-full p-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none text-gray-900"
                  />
                </div>
                <div>
                  <label htmlFor="category" className="block text-sm font-medium text-gray-900 mb-1">
                    Category
                  </label>
                  <input
                    id="category"
                    type="text"
                    value={preview.category}
                    onChange={(e) =>
                      setPreview({ ...preview, category: e.target.value })
                    }
                    className="w-full p-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none text-gray-900"
                  />
                </div>
              </div>
            </div>

            {/* Ingredients Section */}
            <div className="bg-white rounded-lg shadow-md p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold text-gray-900">Ingredients</h2>
                <button
                  type="button"
                  onClick={openAddIngredientModal}
                  className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-600 focus:ring-offset-2 transition-colors font-medium text-sm"
                >
                  + Add Ingredient
                </button>
              </div>

              {isAddIngredientOpen && (
                <div className="mb-4 rounded-lg border-2 border-green-200 bg-green-50 p-4 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-base font-semibold text-gray-900">Add ingredient</h3>
                    <button
                      type="button"
                      onClick={closeAddIngredientModal}
                      className="text-sm text-gray-700 hover:text-gray-900"
                    >
                      Cancel
                    </button>
                  </div>
                  <div className="inline-flex rounded-lg border border-gray-300 bg-white p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAddIngredientTab('manual');
                        setAddIngredientError(null);
                      }}
                      className={`px-3 py-1.5 text-sm rounded-md transition-colors ${
                        addIngredientTab === 'manual'
                          ? 'bg-green-600 text-white'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      Manual
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddIngredientTab('shop');
                        setAddIngredientError(null);
                        setManualIngredientUnit((prev) => prev || 'pcs');
                      }}
                      className={`px-3 py-1.5 text-sm rounded-md transition-colors ${
                        addIngredientTab === 'shop'
                          ? 'bg-green-600 text-white'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      Shop
                    </button>
                  </div>

                  {addIngredientTab === 'manual' ? (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div className="md:col-span-2">
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          Ingredient Name
                        </label>
                        <IngredientInput
                          value={manualIngredientName}
                          onChange={setManualIngredientName}
                          id="add-ingredient-manual-name"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3 md:grid-cols-1 md:gap-3">
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            Quantity
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={manualIngredientQuantity}
                            onChange={(e) => setManualIngredientQuantity(e.target.value)}
                            className="w-full p-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none text-gray-900"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            Unit
                          </label>
                          <UnitInput
                            value={manualIngredientUnit}
                            onChange={setManualIngredientUnit}
                            id="add-ingredient-manual-unit"
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div>
                        <label
                          htmlFor="add-ingredient-shop-chain"
                          className="block text-sm font-medium text-gray-700 mb-1"
                        >
                          Chain
                        </label>
                        {loadingNearbyStores ? (
                          <p className="text-sm text-gray-600">Loading chains...</p>
                        ) : chainOptions.length === 0 ? (
                          <p className="text-sm text-red-700">
                            No chains found. Set up stores first.
                          </p>
                        ) : (
                          <select
                            id="add-ingredient-shop-chain"
                            value={selectedShopChain}
                            onChange={(e) => {
                              setSelectedShopChain(e.target.value);
                              setSelectedShopProduct(null);
                            }}
                            className="w-full p-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none text-gray-900 bg-white"
                          >
                            {chainOptions.map((chain) => (
                              <option key={chain.value} value={chain.value}>
                                {chain.label}
                              </option>
                            ))}
                          </select>
                        )}
                        <p className="mt-1 text-xs text-gray-600">
                          Search is chain-level. A representative store id is used for the API call.
                        </p>
                      </div>
                      <div>
                        <label
                          htmlFor="add-ingredient-shop-query"
                          className="block text-sm font-medium text-gray-700 mb-1"
                        >
                          Search products in this shop
                        </label>
                        <input
                          id="add-ingredient-shop-query"
                          type="search"
                          value={shopSearchQuery}
                          onChange={(e) => setShopSearchQuery(e.target.value)}
                          placeholder="e.g., tomato, pasta..."
                          disabled={!selectedShopStoreId}
                          className="w-full p-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none text-gray-900 disabled:opacity-60"
                        />
                      </div>
                      {shopSearchLoading ? (
                        <p className="text-sm text-gray-600">Searching products...</p>
                      ) : shopSearchQuery.trim().length >= 2 ? (
                        <ul className="max-h-52 overflow-y-auto rounded-lg border border-gray-300 divide-y divide-gray-200 bg-white">
                          {shopSearchResults.length > 0 ? (
                            shopSearchResults.map((product, idx) => {
                              const key = `${product.ean || 'no-ean'}-${product.name}-${idx}`;
                              const selected =
                                selectedShopProduct?.ean
                                  ? selectedShopProduct.ean === product.ean
                                  : selectedShopProduct?.name === product.name;
                              return (
                                <li key={key}>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedShopProduct(product);
                                      if (!manualIngredientUnit.trim()) {
                                        setManualIngredientUnit('pcs');
                                      }
                                    }}
                                    className={`w-full px-3 py-2 text-left hover:bg-green-50 ${
                                      selected ? 'bg-green-100' : ''
                                    }`}
                                  >
                                    <p className="font-medium text-gray-900">{product.name}</p>
                                    <p className="text-xs text-gray-600">
                                      {product.price_huf != null
                                        ? `~${Math.round(product.price_huf)} Ft`
                                        : 'No price'}
                                      {product.ean ? ` · EAN ${product.ean}` : ''}
                                      {product.nutriscore_grade
                                        ? ` · Nutri ${product.nutriscore_grade.toUpperCase()}`
                                        : ''}
                                    </p>
                                  </button>
                                </li>
                              );
                            })
                          ) : (
                            <li className="px-3 py-2 text-sm text-gray-600">
                              No products found for this shop.
                            </li>
                          )}
                        </ul>
                      ) : (
                        <p className="text-sm text-gray-600">
                          Type at least 2 characters to search this shop.
                        </p>
                      )}
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            Quantity
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={manualIngredientQuantity}
                            onChange={(e) => setManualIngredientQuantity(e.target.value)}
                            className="w-full p-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none text-gray-900"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            Unit
                          </label>
                          <UnitInput
                            value={manualIngredientUnit}
                            onChange={setManualIngredientUnit}
                            id="add-ingredient-shop-unit"
                          />
                        </div>
                      </div>
                      {selectedShopProduct ? (
                        <p className="text-xs text-gray-700">
                          Selected: <span className="font-medium">{selectedShopProduct.name}</span>
                        </p>
                      ) : null}
                    </div>
                  )}

                  {addIngredientError ? (
                    <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                      {addIngredientError}
                    </p>
                  ) : null}

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={
                        addIngredientTab === 'manual'
                          ? handleAddManualIngredient
                          : handleAddShopIngredient
                      }
                      className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-600 focus:ring-offset-2 transition-colors font-medium text-sm"
                    >
                      Add ingredient
                    </button>
                    <button
                      type="button"
                      onClick={closeAddIngredientModal}
                      className="px-4 py-2 bg-white border border-gray-300 text-gray-800 rounded-lg hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-gray-500 focus:ring-offset-2 transition-colors font-medium text-sm"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-4">
                {preview.ingredients.map((ingredient, index) => (
                  <div
                    key={ingredient.id}
                    className="p-4 border-2 border-gray-300 rounded-lg space-y-3"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                      <div className="md:col-span-2">
                        <label
                          htmlFor={`ingredient-name-${index}`}
                          className="block text-sm font-medium text-gray-700 mb-1"
                        >
                          Ingredient Name
                        </label>
                        <IngredientInput
                          value={ingredient.name}
                          onChange={(value) => {
                            const updated = [...preview.ingredients];
                            updated[index] = { ...ingredient, name: value };
                            setPreview({ ...preview, ingredients: updated });
                          }}
                          id={`ingredient-name-${index}`}
                          required
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`ingredient-quantity-${index}`}
                          className="block text-sm font-medium text-gray-700 mb-1"
                        >
                          Quantity
                        </label>
                        <input
                          id={`ingredient-quantity-${index}`}
                          type="number"
                          min="0"
                          step="0.01"
                          value={ingredient.quantity}
                          onChange={(e) => {
                            const updated = [...preview.ingredients];
                            updated[index] = {
                              ...ingredient,
                              quantity: parseFloat(e.target.value) || 0,
                            };
                            setPreview({ ...preview, ingredients: updated });
                          }}
                          className="w-full p-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none text-gray-900"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`ingredient-unit-${index}`}
                          className="block text-sm font-medium text-gray-700 mb-1"
                        >
                          Unit
                        </label>
                        <UnitInput
                          value={ingredient.unit}
                          onChange={(value) => {
                            const updated = [...preview.ingredients];
                            updated[index] = { ...ingredient, unit: value };
                            setPreview({ ...preview, ingredients: updated });
                          }}
                          id={`ingredient-unit-${index}`}
                          required
                        />
                      </div>
                      <div className="flex items-end">
                        <button
                          type="button"
                          onClick={() => {
                            const updated = preview.ingredients.filter(
                              (_, i) => i !== index
                            );
                            setPreview({ ...preview, ingredients: updated });
                          }}
                          className="w-full px-3 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-600 focus:ring-offset-2 transition-colors font-medium text-sm"
                          aria-label={`Remove ${ingredient.name || 'ingredient'}`}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor={`ingredient-notes-${index}`}
                          className="block text-sm font-medium text-gray-700 mb-1"
                        >
                          Notes (optional)
                        </label>
                        <input
                          id={`ingredient-notes-${index}`}
                          type="text"
                          value={ingredient.notes || ''}
                          onChange={(e) => {
                            const updated = [...preview.ingredients];
                            updated[index] = {
                              ...ingredient,
                              notes: e.target.value || null,
                            };
                            setPreview({ ...preview, ingredients: updated });
                          }}
                          placeholder="e.g., chopped, diced"
                          className="w-full p-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none text-gray-900"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`ingredient-group-${index}`}
                          className="block text-sm font-medium text-gray-700 mb-1"
                        >
                          Group (optional)
                        </label>
                        <input
                          id={`ingredient-group-${index}`}
                          type="text"
                          value={ingredient.group || ''}
                          onChange={(e) => {
                            const updated = [...preview.ingredients];
                            updated[index] = {
                              ...ingredient,
                              group: e.target.value || null,
                            };
                            setPreview({ ...preview, ingredients: updated });
                          }}
                          placeholder="e.g., Sauce, Topping"
                          className="w-full p-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none text-gray-900"
                        />
                      </div>
                    </div>
                  </div>
                ))}
                {preview.ingredients.length === 0 && (
                  <p className="text-gray-500 text-center py-4">
                    No ingredients yet. Click &quot;Add Ingredient&quot; to get started.
                  </p>
                )}
              </div>
            </div>

            {/* Instructions Section */}
            <div className="bg-white rounded-lg shadow-md p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold text-gray-900">Instructions</h2>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setInstructionImportMode(
                        preview.instructions.detailed.length > 0 ? 'append' : 'replace'
                      );
                      setIsInstructionImportOpen((open) => !open);
                    }}
                    className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 transition-colors font-medium text-sm"
                  >
                    Import from text
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!preview) return;
                      const newStep: InstructionStep = {
                        step: preview.instructions.detailed.length + 1,
                        text: '',
                        ingredients: [],
                        quantities: undefined,
                        duration: null,
                      };
                      setPreview({
                        ...preview,
                        instructions: {
                          ...preview.instructions,
                          detailed: [...preview.instructions.detailed, newStep],
                        },
                      });
                    }}
                    className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-600 focus:ring-offset-2 transition-colors font-medium text-sm"
                  >
                    + Add Step
                  </button>
                </div>
              </div>

              {isInstructionImportOpen ? (
                <div className="mb-5 rounded-lg border-2 border-blue-200 bg-blue-50 p-4">
                  <div className="mb-3">
                    <label
                      htmlFor="instruction-import-text"
                      className="block text-sm font-medium text-gray-900 mb-1"
                    >
                      Instruction text
                    </label>
                    <textarea
                      id="instruction-import-text"
                      value={instructionImportText}
                      onChange={(e) => setInstructionImportText(e.target.value)}
                      rows={7}
                      placeholder="Paste cooking directions here. Groq will split them into separate steps."
                      className="w-full p-3 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none text-gray-900"
                    />
                  </div>
                  {preview.instructions.detailed.length > 0 ? (
                    <div className="mb-3 flex flex-wrap gap-3 text-sm text-gray-900">
                      <label className="inline-flex items-center gap-2">
                        <input
                          type="radio"
                          name="instruction-import-mode"
                          checked={instructionImportMode === 'append'}
                          onChange={() => setInstructionImportMode('append')}
                        />
                        Append to existing steps
                      </label>
                      <label className="inline-flex items-center gap-2">
                        <input
                          type="radio"
                          name="instruction-import-mode"
                          checked={instructionImportMode === 'replace'}
                          onChange={() => setInstructionImportMode('replace')}
                        />
                        Replace existing steps
                      </label>
                    </div>
                  ) : null}
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => void handleParseInstructionImport()}
                      disabled={isParsingInstructions || !instructionImportText.trim()}
                      className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 transition-colors font-medium text-sm disabled:opacity-60"
                    >
                      {isParsingInstructions ? 'Parsing with Groq...' : 'Parse into steps'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsInstructionImportOpen(false)}
                      className="px-4 py-2 bg-white border border-gray-300 text-gray-800 rounded-lg hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-gray-500 focus:ring-offset-2 transition-colors font-medium text-sm"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : null}

              <div className="space-y-4">
                {preview.instructions.detailed.map((step, index) => (
                  <div
                    key={step.step}
                    className="p-4 border-2 border-gray-300 rounded-lg space-y-3"
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex-shrink-0 w-8 h-8 rounded-full bg-blue-500 text-white flex items-center justify-center font-semibold">
                        {index + 1}
                      </div>
                      <div className="flex-1 space-y-3">
                        <div>
                          <label
                            htmlFor={`instruction-step-${index}`}
                            className="block text-sm font-medium text-gray-700 mb-1"
                          >
                            Step Instructions
                          </label>
                          <textarea
                            id={`instruction-step-${index}`}
                            value={step.text}
                            onChange={(e) => {
                              const updated = [...preview.instructions.detailed];
                              updated[index] = { ...step, text: e.target.value };
                              setPreview({
                                ...preview,
                                instructions: {
                                  ...preview.instructions,
                                  detailed: updated,
                                },
                              });
                            }}
                            rows={3}
                            className="w-full p-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none text-gray-900"
                            placeholder="Describe this step..."
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`instruction-duration-${index}`}
                            className="block text-sm font-medium text-gray-700 mb-1"
                          >
                            Duration (minutes, optional)
                          </label>
                          <input
                            id={`instruction-duration-${index}`}
                            type="number"
                            min="0"
                            value={step.duration || ''}
                            onChange={(e) => {
                              const updated = [...preview.instructions.detailed];
                              updated[index] = {
                                ...step,
                                duration: e.target.value ? parseInt(e.target.value, 10) : null,
                              };
                              setPreview({
                                ...preview,
                                instructions: {
                                  ...preview.instructions,
                                  detailed: updated,
                                },
                              });
                            }}
                            placeholder="e.g., 15"
                            className="w-full p-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none text-gray-900"
                          />
                        </div>
                      </div>
                      <div className="flex-shrink-0 flex flex-col gap-2">
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              if (index === 0) return;
                              const updated = [...preview.instructions.detailed];
                              [updated[index - 1], updated[index]] = [updated[index], updated[index - 1]];
                              // Renumber steps
                              const renumbered = updated.map((s, i) => ({
                                ...s,
                                step: i + 1,
                              }));
                              setPreview({
                                ...preview,
                                instructions: {
                                  ...preview.instructions,
                                  detailed: renumbered,
                                },
                              });
                            }}
                            disabled={index === 0}
                            className="px-2 py-1 bg-gray-600 text-white rounded hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-600 focus:ring-offset-2 transition-colors text-xs disabled:opacity-50 disabled:cursor-not-allowed"
                            aria-label={`Move step ${index + 1} up`}
                            title="Move up"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (index === preview.instructions.detailed.length - 1) return;
                              const updated = [...preview.instructions.detailed];
                              [updated[index], updated[index + 1]] = [updated[index + 1], updated[index]];
                              // Renumber steps
                              const renumbered = updated.map((s, i) => ({
                                ...s,
                                step: i + 1,
                              }));
                              setPreview({
                                ...preview,
                                instructions: {
                                  ...preview.instructions,
                                  detailed: renumbered,
                                },
                              });
                            }}
                            disabled={index === preview.instructions.detailed.length - 1}
                            className="px-2 py-1 bg-gray-600 text-white rounded hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-600 focus:ring-offset-2 transition-colors text-xs disabled:opacity-50 disabled:cursor-not-allowed"
                            aria-label={`Move step ${index + 1} down`}
                            title="Move down"
                          >
                            ↓
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const updated = preview.instructions.detailed.filter(
                              (_, i) => i !== index
                            );
                            // Renumber steps
                            const renumbered = updated.map((s, i) => ({
                              ...s,
                              step: i + 1,
                            }));
                            setPreview({
                              ...preview,
                              instructions: {
                                ...preview.instructions,
                                detailed: renumbered,
                              },
                            });
                          }}
                          className="px-3 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-600 focus:ring-offset-2 transition-colors font-medium text-sm"
                          aria-label={`Remove step ${index + 1}`}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
                {preview.instructions.detailed.length === 0 && (
                  <p className="text-gray-500 text-center py-4">
                    No instructions yet. Click &quot;Add Step&quot; to get started.
                  </p>
                )}
              </div>
            </div>

            {error && (
              <div 
                className="mb-4 p-4 bg-red-50 border-2 border-red-300 rounded-lg"
                role="alert"
                aria-live="polite"
              >
                <p className="text-red-900 font-semibold mb-1">Error</p>
                <p className="text-red-800 text-sm">{error}</p>
              </div>
            )}

            <div className="flex gap-4">
              <Link
                href={`/recipes/${recipeId}`}
                className="flex-1 bg-gray-200 text-gray-700 px-6 py-3 rounded-lg hover:bg-gray-300 transition-colors font-medium text-center"
              >
                Cancel
              </Link>
              <button
                onClick={handleSave}
                disabled={isSaving || isUploadingImage}
                className="flex-1 bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 transition-colors font-medium disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isUploadingImage ? 'Uploading image...' : isSaving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

