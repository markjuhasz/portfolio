# Accessibility Guidelines

This document outlines accessibility standards and requirements for all code in this project. **Accessibility is a mandatory requirement, not optional.**

## Standards

We follow the [Web Content Accessibility Guidelines (WCAG) 2.1](https://www.w3.org/WAI/WCAG21/quickref/) at Level AA compliance.

## Required Practices

### 1. Semantic HTML
- Use semantic HTML elements (`<button>`, `<nav>`, `<main>`, `<form>`, etc.) instead of generic `<div>` elements
- Use proper heading hierarchy (`<h1>` → `<h2>` → `<h3>`, etc.)
- Use `<label>` elements for all form inputs

### 2. ARIA Attributes

#### Required for Interactive Components:
- `aria-label` or `aria-labelledby` - For elements without visible labels
- `aria-describedby` - For additional descriptive text
- `aria-required` - For required form fields
- `aria-invalid` - For form validation errors
- `aria-live` - For dynamic content updates
- `role` - When semantic HTML isn't sufficient

#### For Dropdowns/Comboboxes:
- `role="combobox"` or `role="listbox"`
- `aria-expanded` - Indicates if dropdown is open
- `aria-haspopup` - Indicates presence of popup
- `aria-controls` - Links input to dropdown list
- `aria-activedescendant` - Indicates highlighted option
- `aria-autocomplete` - Describes autocomplete behavior
- `aria-selected` - For selected options

#### For Buttons:
- `aria-label` - If button text isn't descriptive
- `aria-pressed` - For toggle buttons
- `aria-disabled` - For disabled buttons

### 3. Keyboard Navigation
- All interactive elements must be keyboard accessible
- Use `tabIndex={0}` for focusable elements (avoid `tabIndex={-1}` unless necessary)
- Implement keyboard event handlers:
  - `Enter` or `Space` - Activate buttons/links
  - `Arrow keys` - Navigate lists/dropdowns
  - `Escape` - Close modals/dropdowns
  - `Tab` - Navigate between elements

### 4. Focus Management
- Visible focus indicators (use `focus:ring` or `focus:outline`)
- Logical tab order
- Focus trap in modals
- Return focus after closing modals

### 5. Screen Reader Support
- Use `.sr-only` class for screen-reader-only text
- Provide status updates with `aria-live` regions
- Use `role="status"` or `role="alert"` for announcements
- Ensure all images have `alt` text

### 6. Form Accessibility
- Every input must have a `<label>` with `htmlFor` matching input `id`
- Use `aria-describedby` for help text
- Use `aria-required="true"` for required fields
- Display validation errors with `role="alert"` and `aria-live="polite"`

### 7. Color and Contrast
- Maintain WCAG AA contrast ratios (4.5:1 for text, 3:1 for UI components)
- Don't rely solely on color to convey information
- Use icons or text in addition to color

## Component Checklist

Before submitting any component, verify:

- [ ] All interactive elements are keyboard accessible
- [ ] All form inputs have associated `<label>` elements
- [ ] All images have descriptive `alt` attributes
- [ ] ARIA attributes are used appropriately
- [ ] Focus indicators are visible
- [ ] Color contrast meets WCAG AA standards
- [ ] Screen reader announcements work correctly
- [ ] Keyboard navigation works as expected
- [ ] No `console.log` or debugging code in production
- [ ] Component tested with keyboard-only navigation
- [ ] Component tested with screen reader (NVDA/JAWS/VoiceOver)

## Testing

### Automated Testing
- ESLint with `eslint-plugin-jsx-a11y` (configured in project)
- Run `npm run lint` before committing

### Manual Testing
1. **Keyboard Testing**: Navigate entire component using only keyboard
2. **Screen Reader Testing**: Test with NVDA (Windows), JAWS (Windows), or VoiceOver (Mac)
3. **Color Contrast**: Use browser DevTools or online tools

## Resources

- [WCAG 2.1 Guidelines](https://www.w3.org/WAI/WCAG21/quickref/)
- [WAI-ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/)
- [MDN Accessibility](https://developer.mozilla.org/en-US/docs/Web/Accessibility)
- [WebAIM Contrast Checker](https://webaim.org/resources/contrastchecker/)
- [A11y Project Checklist](https://www.a11yproject.com/checklist/)

## Enforcement

Accessibility violations will be caught by:
1. ESLint rules (automated)
2. Code review process (manual)
3. Pre-commit hooks (if configured)

**All accessibility issues must be fixed before code is merged.**

