import { PictogramLazy } from "@/components/animated/PictogramLazy";

export function Intro() {
  return (
    <section id="intro" className="section-shell flex flex-col justify-center">
      <PictogramLazy variant="intro" size="small" className="mb-8" />
      <h1 className="max-w-3xl font-serif text-4xl leading-tight text-[var(--text)] md:text-5xl lg:text-6xl">
        Hello there, I&apos;m a designer who cares about making clear, useful
        product work.
      </h1>
    </section>
  );
}
