export function displayPantryName(item: {
  ingredient_name?: string | null;
  custom_label?: string | null;
  store_product_name?: string | null;
}): string {
  return (
    item.ingredient_name ||
    item.custom_label ||
    item.store_product_name ||
    'Item'
  );
}
