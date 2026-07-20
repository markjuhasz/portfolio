'use client';

import { useState, useRef, useEffect, KeyboardEvent } from 'react';

export interface DropdownOption {
  value: string;
  label: string;
}

interface SearchableDropdownProps {
  options: DropdownOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  allowCustom?: boolean;
  id?: string;
  required?: boolean;
  className?: string;
  'aria-label'?: string;
}

export default function SearchableDropdown({
  options,
  value,
  onChange,
  placeholder = 'Search...',
  allowCustom = false,
  id,
  required = false,
  className = '',
  'aria-label': ariaLabel,
}: SearchableDropdownProps) {
  // Initialize search term with current value's label
  const getInitialSearchTerm = () => {
    const currentOption = options.find(opt => opt.value === value);
    return currentOption ? currentOption.label : value;
  };

  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState(getInitialSearchTerm);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLUListElement>(null);
  const isSelectingRef = useRef(false);
  const isUserInputRef = useRef(false);

  // Filter options based on search term
  const filteredOptions = options.filter((option) =>
    option.label.toLowerCase().includes(searchTerm.toLowerCase()) ||
    option.value.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Limit displayed results
  const displayedOptions = filteredOptions.slice(0, 15);

  // Handle click outside to close dropdown
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      // Don't close if clicking on the dropdown list or its items
      if (containerRef.current && !containerRef.current.contains(target)) {
        setIsOpen(false);
        setHighlightedIndex(-1);
        // Reset search term to current value's label when closing
        // If allowCustom is true and value doesn't match any option, keep the typed value
        const currentOption = options.find(opt => opt.value === value);
        if (currentOption) {
          setSearchTerm(currentOption.label);
        } else if (allowCustom) {
          // Keep the custom value as-is
          setSearchTerm(value);
        } else {
          // For non-custom, reset to value (which should match an option)
          setSearchTerm(value);
        }
      }
    };

    // Use a slight delay to ensure list item clicks register first
    const timeoutId = setTimeout(() => {
      document.addEventListener('mousedown', handleClickOutside);
    }, 0);

    return () => {
      clearTimeout(timeoutId);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [value, options, allowCustom]);

  // Sync searchTerm when value changes externally (not from user typing)
  // This effect is necessary to sync the displayed search term with the value prop
  // when it changes from outside the component (e.g., form reset)
  useEffect(() => {
    // Only update if change came from outside (not user typing)
    if (!isUserInputRef.current && !isOpen) {
      const currentOption = options.find(opt => opt.value === value);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSearchTerm(currentOption ? currentOption.label : value);
    }
    // Reset the flag after processing
    isUserInputRef.current = false;
  }, [value, options, isOpen]);

  // Scroll highlighted item into view
  useEffect(() => {
    if (highlightedIndex >= 0 && dropdownRef.current) {
      const highlightedElement = dropdownRef.current.children[highlightedIndex] as HTMLElement;
      if (highlightedElement) {
        highlightedElement.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [highlightedIndex]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value;
    isUserInputRef.current = true;
    setSearchTerm(newValue);
    setIsOpen(true);
    setHighlightedIndex(-1);

    // If allowCustom is true, update the value immediately
    if (allowCustom) {
      onChange(newValue);
    }
  };

  const handleInputFocus = () => {
    setIsOpen(true);
    // Select all text when focusing
    inputRef.current?.select();
  };

  const handleInputBlur = () => {
    // Longer delay to allow option click to register before closing
    setTimeout(() => {
      // Skip validation if we're in the process of selecting an option
      if (isSelectingRef.current) {
        return;
      }
      
      if (!allowCustom) {
        // For non-custom inputs, validate that the search term matches an option
        const matchingOption = options.find(
          opt => opt.value.toLowerCase() === searchTerm.toLowerCase() ||
                 opt.label.toLowerCase() === searchTerm.toLowerCase()
        );
        if (matchingOption) {
          onChange(matchingOption.value);
          setSearchTerm(matchingOption.label);
        } else {
          // Reset to current value if no match
          const currentOption = options.find(opt => opt.value === value);
          setSearchTerm(currentOption ? currentOption.label : value);
        }
      }
      setIsOpen(false);
      setHighlightedIndex(-1);
    }, 250);
  };

  const handleSelectOption = (option: DropdownOption, event?: React.MouseEvent | React.KeyboardEvent) => {
    // Prevent any default behavior and stop propagation
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    
    isSelectingRef.current = true;
    onChange(option.value);
    setSearchTerm(option.label);
    setIsOpen(false);
    setHighlightedIndex(-1);
    
    // Don't blur immediately - let the click complete first
    setTimeout(() => {
      inputRef.current?.blur();
      isSelectingRef.current = false;
    }, 150);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter')) {
      setIsOpen(true);
      return;
    }

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setHighlightedIndex((prev) =>
          prev < displayedOptions.length - 1 ? prev + 1 : prev
        );
        break;
      case 'ArrowUp':
        e.preventDefault();
        setHighlightedIndex((prev) => (prev > 0 ? prev - 1 : -1));
        break;
      case 'Enter':
        e.preventDefault();
        if (highlightedIndex >= 0 && displayedOptions[highlightedIndex]) {
          handleSelectOption(displayedOptions[highlightedIndex]);
        } else if (displayedOptions.length === 1) {
          // If only one option, select it
          handleSelectOption(displayedOptions[0]);
        } else if (displayedOptions.length > 0 && !allowCustom) {
          // If not allowing custom and there are options, select the first one
          handleSelectOption(displayedOptions[0]);
        } else if (allowCustom && searchTerm.trim()) {
          // Allow custom value on Enter if allowCustom is true
          onChange(searchTerm.trim());
          setIsOpen(false);
        }
        break;
      case 'Escape':
        e.preventDefault();
        setIsOpen(false);
        setHighlightedIndex(-1);
        inputRef.current?.blur();
        break;
    }
  };

  // Highlight matching text in option label
  const highlightText = (text: string, search: string) => {
    if (!search.trim()) return text;
    const regex = new RegExp(`(${search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
    const parts = text.split(regex);
    return parts.map((part, index) =>
      regex.test(part) ? (
        <mark key={index} className="bg-yellow-300 text-gray-900 font-semibold">
          {part}
        </mark>
      ) : (
        part
      )
    );
  };

  const showNoResults = isOpen && searchTerm && displayedOptions.length === 0;
  const showCustomHint = allowCustom && searchTerm && !options.find(opt => opt.value.toLowerCase() === searchTerm.toLowerCase());
  const dropdownId = `${id}-dropdown`;
  const statusId = `${id}-status`;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <input
        ref={inputRef}
        type="text"
        id={id}
        value={searchTerm}
        onChange={handleInputChange}
        onFocus={handleInputFocus}
        onBlur={handleInputBlur}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        required={required}
        role="combobox"
        aria-label={ariaLabel || placeholder}
        aria-autocomplete="list"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-controls={dropdownId}
        aria-activedescendant={
          highlightedIndex >= 0 && isOpen ? `${id}-option-${highlightedIndex}` : undefined
        }
        aria-describedby={statusId}
        aria-required={required}
        className="w-full border-2 border-gray-400 rounded-lg px-4 py-2.5 text-gray-900 placeholder:text-gray-500 focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none transition-colors"
      />
      {/* Status region for screen readers */}
      <div
        id={statusId}
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {isOpen && displayedOptions.length > 0 && (
          <span>
            {displayedOptions.length} {displayedOptions.length === 1 ? 'option' : 'options'} available
            {highlightedIndex >= 0 && `, ${highlightedIndex + 1} of ${displayedOptions.length} highlighted`}
          </span>
        )}
        {isOpen && showNoResults && (
          <span>
            {allowCustom ? 'No matches found. Press Enter to use custom value.' : 'No matches found.'}
          </span>
        )}
      </div>
      {isOpen && (
        /* eslint-disable jsx-a11y/no-noninteractive-element-to-interactive-role */
        <ul
          ref={dropdownRef}
          id={dropdownId}
          role="listbox"
          aria-label={`${ariaLabel || placeholder} options`}
          className="absolute z-50 w-full mt-1 bg-white border-2 border-gray-300 rounded-lg shadow-lg max-h-60 overflow-auto"
        >
          {displayedOptions.length > 0 ? (
            displayedOptions.map((option, index) => (
              <li
                key={`${id}-option-${index}`}
                id={`${id}-option-${index}`}
                role="option"
                aria-selected={option.value === value}
                onMouseDown={(e) => {
                  // Use mousedown instead of click to fire before blur
                  e.preventDefault();
                  handleSelectOption(option, e);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleSelectOption(option, e);
                  }
                }}
                onMouseEnter={() => setHighlightedIndex(index)}
                className={`px-4 py-2 cursor-pointer text-gray-900 transition-colors select-none ${
                  index === highlightedIndex && option.value === value
                    ? 'bg-blue-300'
                    : index === highlightedIndex
                    ? 'bg-blue-200'
                    : option.value === value
                    ? 'bg-blue-100 font-semibold'
                    : 'bg-white'
                } hover:bg-blue-100`}
              >
                {highlightText(option.label, searchTerm)}
              </li>
            ))
          ) : showNoResults ? (
            <li className="px-4 py-2 text-gray-700 italic bg-white">
              {allowCustom ? 'No matches found. Press Enter to use custom value.' : 'No matches found.'}
            </li>
          ) : null}
          {showCustomHint && (
            <li className="px-4 py-2 text-sm text-gray-800 bg-gray-100 border-t-2 border-gray-300">
              Press Enter to use &quot;{searchTerm}&quot;
            </li>
          )}
        </ul>
        /* eslint-enable jsx-a11y/no-noninteractive-element-to-interactive-role */
      )}
    </div>
  );
}

