import { notFound } from "next/navigation";
import { CaseStudyPage } from "@/components/templates/CaseStudyPage";
import { getProject, projects } from "@/content/projects";

export const dynamic = "force-static";

export function generateStaticParams() {
  return projects.map((p) => ({ slug: p.slug }));
}

export function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  return params.then((p) => {
    const project = getProject(p.slug);
    if (!project) return { title: "Project" };
    return {
      title: `${project.title} — Project`,
      robots: { index: false, follow: false },
    };
  });
}

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const project = getProject(slug);
  if (!project) notFound();

  return (
    <CaseStudyPage
      study={project}
      backHref="/#vibe-coding"
      backLabel="Vibe coding"
    />
  );
}
