import type { Metadata } from "next";
import { SiteHeader } from "@/components/sections/SiteHeader";
import { WeeklyView } from "@/components/week/WeeklyView";

export const metadata: Metadata = { title: "Nedeljni pregled · LabelLens" };

export default function Page() {
  return (
    <>
      <SiteHeader />
      <main>
        <WeeklyView />
      </main>
    </>
  );
}
