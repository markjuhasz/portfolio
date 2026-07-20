import { ReportsSubnav } from "@web/components/reports-subnav";

type LayoutProps = {
  children: React.ReactNode;
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function ReportsLayout({ children, params }: LayoutProps) {
  const { spaceId, projectId } = await params;

  return (
    <div className="flex flex-1 flex-col gap-4">
      <ReportsSubnav spaceId={spaceId} projectId={projectId} />
      {children}
    </div>
  );
}
