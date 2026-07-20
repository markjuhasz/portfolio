import BrowseHubTabs from '@/components/shell/BrowseHubTabs';

export default function BrowseLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 pb-10">
      <BrowseHubTabs />
      {children}
    </div>
  );
}
