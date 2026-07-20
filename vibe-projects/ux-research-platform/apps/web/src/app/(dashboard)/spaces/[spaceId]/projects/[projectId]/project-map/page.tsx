import { prisma } from "@web/lib/prisma";
import { loadProjectMapData } from "@web/lib/project-map-data";
import { ProjectMapLinkingInfoTip } from "@web/components/project-map/project-map-linking-info-tip";
import { ProjectMapView } from "@web/components/project-map/project-map-view";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function ProjectMapPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  const [project, mapData] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: { name: true }
    }),
    loadProjectMapData(projectId)
  ]);
  if (!project) return null;
  const base = `/spaces/${spaceId}/projects/${projectId}`;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Project Map</h1>
          <ProjectMapLinkingInfoTip />
        </div>
        <p className="text-sm text-muted-foreground">
          Evidence to observation to recommendation map with prove/disprove links and support scoring.
        </p>
      </header>
      <ProjectMapView spaceId={spaceId} projectId={projectId} initialData={mapData} />
    </div>
  );
}
