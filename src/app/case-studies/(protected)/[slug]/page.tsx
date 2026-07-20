import { notFound } from "next/navigation";
import { CaseStudyPage as CaseStudyTemplate } from "@/components/templates/CaseStudyPage";
import { caseStudies, getCaseStudy } from "@/content/case-studies";

export const dynamic = "force-static";

export function generateStaticParams() {
  return caseStudies.map((c) => ({ slug: c.slug }));
}

export function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  return params.then((p) => {
    const study = getCaseStudy(p.slug);
    if (!study) return { title: "Case study" };
    return {
      title: `${study.title} — Case study`,
      robots: { index: false, follow: false },
    };
  });
}

export default async function CaseStudyPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const study = getCaseStudy(slug);
  if (!study) notFound();

  return (
    <CaseStudyTemplate
      study={study}
      backHref="/#case-studies"
      backLabel="Case studies"
    />
  );
}
