'use client';

import SearchableDropdown, { DropdownOption } from './SearchableDropdown';
import { INGREDIENTS } from '@/lib/data/ingredients';

interface IngredientInputProps {
  value: string;
  onChange: (value: string) => void;
  id?: string;
  required?: boolean;
  className?: string;
}

export default function IngredientInput({
  value,
  onChange,
  id = 'ingredient-input',
  required = false,
  className = '',
}: IngredientInputProps) {
  // Convert ingredients array to dropdown options
  const options: DropdownOption[] = INGREDIENTS.map((ingredient) => ({
    value: ingredient,
    label: ingredient,
  }));

  return (
    <SearchableDropdown
      options={options}
      value={value}
      onChange={onChange}
      placeholder="e.g., Chicken breast"
      allowCustom={true}
      id={id}
      required={required}
      className={className}
      aria-label="Ingredient name"
    />
  );
}

