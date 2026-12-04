import type { Metadata } from "next";
import { AdminView } from "@/components/admin/AdminView";
import { SiteHeader } from "@/components/sections/SiteHeader";

export const metadata: Metadata = { title: "Admin · LabelLens" };

export default function Page() {
  return (
    <>
      <SiteHeader />
      <main>
        <AdminView />
      </main>
    </>
  );
}
