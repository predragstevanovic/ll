import type { Metadata } from "next";
import { CoachView } from "@/components/coach/CoachView";
import { SiteHeader } from "@/components/sections/SiteHeader";

export const metadata: Metadata = { title: "Nutricionista · LabelLens" };

export default function Page() {
  return (
    <>
      <SiteHeader />
      <main>
        <CoachView />
      </main>
    </>
  );
}
