import type { Metadata } from "next";
import { ReportsList } from "@/components/report/ReportsList";
import { SiteHeader } from "@/components/sections/SiteHeader";

export const metadata: Metadata = { title: "Izveštaji · LabelLens" };

export default function Page() {
  return (
    <>
      <SiteHeader />
      <main>
        <ReportsList />
      </main>
    </>
  );
}
