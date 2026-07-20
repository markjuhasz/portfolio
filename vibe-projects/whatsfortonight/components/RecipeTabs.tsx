'use client';

interface RecipeTabsProps {
  activeTab: 'ingredients' | 'instructions';
  onTabChange: (tab: 'ingredients' | 'instructions') => void;
}

export default function RecipeTabs({
  activeTab,
  onTabChange,
}: RecipeTabsProps) {
  return (
    <div className="flex border-b border-gray-200 mb-4">
      <button
        onClick={() => onTabChange('ingredients')}
        className={`flex-1 py-3 px-4 text-center font-medium transition-colors ${
          activeTab === 'ingredients'
            ? 'border-b-2 border-blue-500 text-blue-600'
            : 'text-gray-600 hover:text-gray-900'
        }`}
      >
        Ingredients
      </button>
      <button
        onClick={() => onTabChange('instructions')}
        className={`flex-1 py-3 px-4 text-center font-medium transition-colors ${
          activeTab === 'instructions'
            ? 'border-b-2 border-blue-500 text-blue-600'
            : 'text-gray-600 hover:text-gray-900'
        }`}
      >
        Instructions
      </button>
    </div>
  );
}

