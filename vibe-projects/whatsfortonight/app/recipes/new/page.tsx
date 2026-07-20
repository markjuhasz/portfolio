'use client';

import { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ProcessedRecipeInput } from '@/lib/types/recipe';
import { fetchSessionUser } from '@/lib/auth/client';
import { isUrl } from '@/lib/utils/url-extractor';

function NewRecipePageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlImportEnabled = searchParams.get('import') === 'url';
  const [input, setInput] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ProcessedRecipeInput | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [prepTimeInput, setPrepTimeInput] = useState<string>('');
  const [cookTimeInput, setCookTimeInput] = useState<string>('');
  const [imageUrl, setImageUrl] = useState<string>('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  const handleProcess = async () => {
    if (!input.trim()) {
      setError(
        urlImportEnabled
          ? 'Please paste a recipe page URL or recipe text'
          : 'Please enter recipe text'
      );
      return;
    }

    const trimmed = input.trim();
    if (!urlImportEnabled && isUrl(trimmed)) {
      setError(
        'Recipe links are imported from Saved → Import from link. Paste the recipe text here, or open that flow to use a URL.'
      );
      return;
    }

    setIsProcessing(true);
    setError(null);
    setPreview(null);

    try {
      const response = await fetch('/api/recipes/process', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          input: trimmed,
          allowUrl: urlImportEnabled,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        // Show more detailed error if available
        const errorMsg = data.message || data.error || 'Failed to process recipe';
        const details = data.details ? `\n\nDetails: ${JSON.stringify(data.details, null, 2)}` : '';
        throw new Error(errorMsg + details);
      }

      setPreview(data.recipe);
      // Initialize input values for prep and cook time
      setPrepTimeInput(data.recipe.prepTime?.toString() || '');
      setCookTimeInput(data.recipe.cookTime?.toString() || '');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to process recipe'
      );
    } finally {
      setIsProcessing(false);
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
    return imageUrl || null;
  };

  const handleSave = async () => {
    if (!preview) return;

    setIsSaving(true);
    setError(null);

    try {
      const user = await fetchSessionUser();
      if (!user) {
        throw new Error('You must be logged in to save recipes');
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
          source_url:
            urlImportEnabled && isUrl(input.trim()) ? input.trim() : null,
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

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-4xl mx-auto px-4 py-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-6">
          {urlImportEnabled ? 'Import recipe from link' : 'Add New Recipe'}
        </h1>
        {urlImportEnabled ? (
          <p className="-mt-4 mb-6">
            <Link
              href="/browse/saved"
              className="text-sm font-medium text-blue-800 hover:underline focus:outline-none focus:ring-2 focus:ring-blue-600 rounded"
            >
              ← Back to Saved
            </Link>
          </p>
        ) : null}

        {!preview ? (
          <div className="bg-white rounded-lg shadow-md p-6">
            <div className="mb-4">
              <label
                htmlFor="recipe-input"
                className="block text-sm font-medium text-gray-700 mb-2"
              >
                {urlImportEnabled ? 'Recipe page URL or text' : 'Recipe text'}
              </label>
              <textarea
                id="recipe-input"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  urlImportEnabled
                    ? 'Paste a public recipe page URL (https://…), or paste the full recipe text…'
                    : 'Paste recipe text from a blog, cookbook notes, or messaging app…'
                }
                className="w-full h-64 p-4 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none resize-none text-gray-900 placeholder:text-gray-500"
                disabled={isProcessing}
                aria-describedby="recipe-input-help"
              />
              <p id="recipe-input-help" className="mt-2 text-sm text-gray-700">
                {urlImportEnabled ? (
                  <>
                    We fetch the page and extract recipe content. Some sites block
                    automated access or hide recipes behind logins — if import fails,
                    paste the recipe text in this box instead.
                  </>
                ) : (
                  <>
                    Paste the ingredients and instructions as text. To import from
                    a website URL, use{' '}
                    <a
                      href="/browse/saved"
                      className="text-blue-700 underline font-medium focus:outline-none focus:ring-2 focus:ring-blue-600 rounded"
                    >
                      Saved → Import from link
                    </a>
                    .
                  </>
                )}
              </p>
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

            <button
              onClick={handleProcess}
              disabled={isProcessing || !input.trim()}
              className="w-full bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 transition-colors font-medium disabled:opacity-60 disabled:cursor-not-allowed disabled:bg-gray-400"
              aria-busy={isProcessing}
            >
              {isProcessing
                ? 'Processing...'
                : urlImportEnabled
                  ? 'Import recipe'
                  : 'Process recipe'}
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="bg-white rounded-lg shadow-md p-6">
              <h2 className="text-2xl font-bold text-gray-900 mb-4">
                Preview Recipe
              </h2>

              <div className="space-y-4 mb-6">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Title
                  </label>
                  <input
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
              </div>

              {error && (
                <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700">
                  {error}
                </div>
              )}

              <div className="flex gap-4">
                <button
                  onClick={() => {
                    setPreview(null);
                    setError(null);
                  }}
                  className="flex-1 bg-gray-200 text-gray-700 px-6 py-3 rounded-lg hover:bg-gray-300 transition-colors font-medium"
                >
                  Back to Edit
                </button>
                <button
                  onClick={handleSave}
                  disabled={isSaving || isUploadingImage}
                  className="flex-1 bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 transition-colors font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isUploadingImage ? 'Uploading image...' : isSaving ? 'Saving...' : 'Save Recipe'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function NewRecipePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gray-50 flex items-center justify-center">
          <p className="text-gray-700">Loading…</p>
        </div>
      }
    >
      <NewRecipePageContent />
    </Suspense>
  );
}

