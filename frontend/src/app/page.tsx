import { LabelLensApp } from "@/components/LabelLensApp";
import { VelocityMarquee } from "@/components/motion/VelocityMarquee";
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
        <VelocityMarquee />
        <LabelLensApp howItWorks={<HarnessPhases />} />
      </main>
      <SiteFooter />
    </>
  );
}
