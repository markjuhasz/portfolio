import { SiteShell } from "@/components/layout/SiteShell";
import { Intro } from "@/components/sections/Intro";
import { CaseStudies } from "@/components/sections/CaseStudies";
import { Background } from "@/components/sections/Background";
import { VibeCoding } from "@/components/sections/VibeCoding";
import { Contact } from "@/components/sections/Contact";

export const dynamic = "force-static";

export default function Home() {
  return (
    <SiteShell>
      <Intro />
      <CaseStudies />
      <Background />
      <VibeCoding />
      <Contact />
    </SiteShell>
  );
}
