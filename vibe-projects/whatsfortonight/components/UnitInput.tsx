'use client';

import { useMemo } from 'react';
import SearchableDropdown, { DropdownOption } from './SearchableDropdown';
import { getUnitsSortedByFrequency } from '@/lib/data/units';

interface UnitInputProps {
  value: string;
  onChange: (value: string) => void;
  id?: string;
  required?: boolean;
  className?: string;
}

export default function UnitInput({
  value,
  onChange,
  id = 'unit-input',
  required = false,
  className = '',
}: UnitInputProps) {
  const options: DropdownOption[] = useMemo(() => {
    const units = getUnitsSortedByFrequency();
    const opts: DropdownOption[] = units.map((u) => ({
      value: u.value,
      label: u.label,
    }));
    const known = new Set(opts.map((o) => o.value));
    if (value.trim() && !known.has(value)) {
      opts.unshift({ value, label: `${value} (saved)` });
    }
    return opts;
  }, [value]);

  return (
    <SearchableDropdown
      options={options}
      value={value}
      onChange={onChange}
      placeholder="e.g., kg, pieces"
      allowCustom={false}
      id={id}
      required={required}
      className={className}
      aria-label="Unit of measurement"
    />
  );
}

