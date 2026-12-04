import type { Metadata } from "next";
import { ReportView } from "@/components/report/ReportView";
import { SiteHeader } from "@/components/sections/SiteHeader";

export const metadata: Metadata = { title: "Izveštaj · LabelLens" };

export default function Page() {
  return (
    <>
      <SiteHeader />
      <main>
        <ReportView />
      </main>
    </>
  );
}
