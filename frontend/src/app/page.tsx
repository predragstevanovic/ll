import { LabelLensApp } from "@/components/LabelLensApp";
import { KineticMarquee } from "@/components/motion/KineticMarquee";
import { HarnessPhases } from "@/components/sections/HarnessPhases";
import { Hero } from "@/components/sections/Hero";
import { SiteFooter } from "@/components/sections/SiteFooter";
import { SiteHeader } from "@/components/sections/SiteHeader";

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main>
        <Hero />
        <KineticMarquee />
        <LabelLensApp />
        <HarnessPhases />
      </main>
      <SiteFooter />
    </>
  );
}
