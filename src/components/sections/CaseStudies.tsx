import { PictogramLazy } from "@/components/animated/PictogramLazy";
import { SurfaceCard } from "@/components/ui/SurfaceCard";
import { caseStudies } from "@/content/case-studies";

export function CaseStudies() {
  return (
    <section id="case-studies" className="section-shell">
      <PictogramLazy variant="tier-2" size="small" className="mb-6" />
      <h2 className="mb-3 font-serif text-3xl text-[var(--text)]">Case studies</h2>
      <p className="mb-12 max-w-xl text-[var(--muted)]">
        Selected product work—enterprise, mobile, and editorial.
      </p>
      <div className="grid gap-6 md:grid-cols-3">
        {caseStudies.map((study) => (
          <SurfaceCard
            key={study.slug}
            id={study.slug}
            title={study.title}
            body={study.summary}
            meta={study.meta}
            categories={study.categories}
            href={`/case-studies/${study.slug}`}
            pictogram={study.pictogram}
          />
        ))}
      </div>
    </section>
  );
}
