import PantryItemDetailClient from '@/components/pantry/PantryItemDetailClient';

export default async function PantryItemPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PantryItemDetailClient id={id} />;
}
