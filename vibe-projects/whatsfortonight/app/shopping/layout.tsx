import ShoppingHubTabs from '@/components/shopping/ShoppingHubTabs';

export default function ShoppingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 pb-10">
      <ShoppingHubTabs />
      {children}
    </div>
  );
}
