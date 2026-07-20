import { prisma } from "@web/lib/prisma";
import {
  HomeProjectsView,
  type HomeProjectItem
} from "@web/components/home-projects-view";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function HomePage() {
  let items: HomeProjectItem[] = [];
  let databaseUnavailable = false;

  try {
    const projects = await prisma.project.findMany({
      orderBy: { createdAt: "desc" },
      take: 20,
      include: {
        organization: { select: { slug: true } }
      }
    });
    items = projects.map(p => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      status: p.status,
      productArea: p.productArea,
      organizationSlug: p.organization.slug
    }));
  } catch (err) {
    databaseUnavailable = true;
    console.warn("[home] could not load projects (database unreachable or misconfigured)", err);
  }

  return (
    <HomeProjectsView projects={items} databaseUnavailable={databaseUnavailable} />
  );
}
