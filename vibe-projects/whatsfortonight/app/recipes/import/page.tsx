'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ProcessedRecipeInput } from '@/lib/types/recipe';
import { fetchSessionUser } from '@/lib/auth/client';
import Link from 'next/link';

function ImportRecipePageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ProcessedRecipeInput | null>(null);
  const [externalData, setExternalData] = useState<{
    provider: string;
    id: string;
    image?: string;
    sourceUrl?: string;
  } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [prepTimeInput, setPrepTimeInput] = useState<string>('');
  const [cookTimeInput, setCookTimeInput] = useState<string>('');
  const [imageUrl, setImageUrl] = useState<string>('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  useEffect(() => {
    const source = searchParams.get('source');
    const recipeId = searchParams.get('recipeId');

    if (!source || !recipeId) {
      setError('Missing source or recipeId parameters');
      setLoading(false);
      return;
    }

    loadRecipeData(source, recipeId);
  }, [searchParams]);

  const loadRecipeData = async (source: string, recipeId: string) => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch(
        `/api/recipes/prepare-import?source=${encodeURIComponent(source)}&recipeId=${encodeURIComponent(recipeId)}`
      );

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to load recipe data');
      }

      const data = await response.json();
      setPreview(data.recipe);
      setExternalData(data.external);
      // Initialize input values for prep and cook time
      setPrepTimeInput(data.recipe.prepTime?.toString() || '');
      setCookTimeInput(data.recipe.cookTime?.toString() || '');
      // Set image preview if external data has an image
      if (data.external?.image) {
        setImageUrl(data.external.image);
        setImagePreview(data.external.image);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load recipe');
    } finally {
      setLoading(false);
    }
  };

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
      setImagePreview(null);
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
    return imageUrl || externalData?.image || null;
  };

  const handleSave = async () => {
    if (!preview || !externalData) return;

    setIsSaving(true);
    setError(null);

    try {
      const user = await fetchSessionUser();
      if (!user) {
        throw new Error('You must be logged in to import recipes');
      }

      const finalImageUrl = await uploadImage();

      const res = await fetch('/api/recipes', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: preview.title,
          description: preview.description,
          image_url: finalImageUrl,
          source_url: externalData.sourceUrl || null,
          base_servings: preview.baseServings,
          prep_time: preview.prepTime || 1,
          cook_time: preview.cookTime || 1,
          difficulty: preview.difficulty,
          cuisine: preview.cuisine,
          category: preview.category,
          recipe_data: {
            ingredients: preview.ingredients,
            instructions: preview.instructions,
            nutrition: preview.nutrition,
          },
          source_provider: externalData.provider,
          source_id: String(externalData.id),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save recipe');
      }

      router.push(`/recipes/${data.recipe.id}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save recipe'
      );
    } finally {
      setIsSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <p className="text-gray-700">Loading recipe...</p>
        </div>
      </div>
    );
  }

  if (error && !preview) {
    return (
      <div className="min-h-screen bg-gray-50">
        <div className="max-w-4xl mx-auto px-4 py-8">
          <div className="bg-white rounded-lg shadow-md p-6">
            <div className="mb-4 p-4 bg-red-50 border-2 border-red-300 rounded-lg" role="alert">
              <p className="text-red-900 font-semibold mb-1">Error</p>
              <p className="text-red-800 text-sm">{error}</p>
            </div>
            <Link
              href="/browse/discovery"
              className="inline-block bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 transition-colors font-medium"
            >
              Back to Recipes
            </Link>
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
        <h1 className="text-3xl font-bold text-gray-900 mb-6">Import Recipe</h1>
        <p className="text-gray-700 mb-6">
          Review and edit the recipe details before importing.
        </p>
        {externalData?.sourceUrl ? (
          <p className="text-sm mb-6">
            <a
              href={externalData.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-700 font-medium hover:underline"
            >
              Open original recipe
            </a>
          </p>
        ) : null}

        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="space-y-4 mb-6">
            <div>
              <label htmlFor="title" className="block text-sm font-medium text-gray-900 mb-1">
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
                    Or paste a URL to an image (will override imported image if set)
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
                  min="1"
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
                  value={preview.prepTime || ''}
                  onChange={(e) => {
                    const value = e.target.value;
                    setPreview({
                      ...preview,
                      prepTime: value === '' ? ('' as any) : parseInt(value, 10) || 1,
                    });
                  }}
                  onBlur={(e) => {
                    const value = e.target.value;
                    if (value === '' || isNaN(parseInt(value, 10))) {
                      setPreview({
                        ...preview,
                        prepTime: 1,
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
                  value={preview.cookTime || ''}
                  onChange={(e) => {
                    const value = e.target.value;
                    setPreview({
                      ...preview,
                      cookTime: value === '' ? ('' as any) : parseInt(value, 10) || 1,
                    });
                  }}
                  onBlur={(e) => {
                    const value = e.target.value;
                    if (value === '' || isNaN(parseInt(value, 10))) {
                      setPreview({
                        ...preview,
                        cookTime: 1,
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

            {/* Preview Section */}
            <div className="mt-6 p-4 bg-gray-50 rounded-lg">
              <h3 className="text-lg font-semibold text-gray-900 mb-3">Recipe Preview</h3>
              <div className="space-y-2 text-sm text-gray-700">
                <p>
                  <span className="font-medium">Ingredients:</span> {preview.ingredients.length} items
                </p>
                <p>
                  <span className="font-medium">Instructions:</span> {preview.instructions.detailed.length} steps
                </p>
                {preview.nutrition.perServing.calories > 0 && (
                  <p>
                    <span className="font-medium">Nutrition:</span> {Math.round(preview.nutrition.perServing.calories)} cal/serving
                  </p>
                )}
              </div>
              <p className="mt-3 text-xs text-gray-600">
                Full ingredients and instructions will be available after import. You can edit the recipe details above before importing.
              </p>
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
              href="/browse/tonight"
              className="flex-1 bg-gray-300 text-gray-800 px-6 py-3 rounded-lg hover:bg-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-500 focus:ring-offset-2 transition-colors font-medium text-center"
            >
              Cancel
            </Link>
            <button
              onClick={handleSave}
              disabled={isSaving || isUploadingImage}
              className="flex-1 bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 transition-colors font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isUploadingImage ? 'Uploading image...' : isSaving ? 'Importing...' : 'Import Recipe'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ImportRecipePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gray-50 flex items-center justify-center">
          <p className="text-gray-700">Loading…</p>
        </div>
      }
    >
      <ImportRecipePageContent />
    </Suspense>
  );
}
