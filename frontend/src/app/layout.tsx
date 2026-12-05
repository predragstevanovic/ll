import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import { ServiceWorker } from "@/components/ServiceWorker";
import { ActionDock } from "@/components/app/ActionDock";
import { CoachJoin } from "@/components/coach/CoachJoin";
import { JoinProgram } from "@/components/sync/JoinProgram";
import { AuthProvider } from "@/lib/auth";
import { Interactions } from "@/components/fx/Interactions";
import { ScrollProgress } from "@/components/fx/ScrollProgress";
import { ThemeProvider } from "@/components/fx/ThemeProvider";
import "./globals.css";

const display = Space_Grotesk({ variable: "--font-space-grotesk", subsets: ["latin"], weight: ["500", "700"] });
const sans = Inter({ variable: "--font-inter", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"], weight: ["400", "500"] });

const siteUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "LabelLens AI — Deterministically verified label intelligence",
  description:
    "Scan a food or supplement label. Hard rules decide the verdict; AI explains it with sources. Layered caching, human-in-the-loop, full telemetry.",
  applicationName: "LabelLens",
  openGraph: {
    title: "LabelLens AI",
    description: "Own your label data. Deterministically verified.",
    images: ["/og.png"],
  },
  appleWebApp: { capable: true, title: "LabelLens", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eceef1" },
    { media: "(prefers-color-scheme: dark)", color: "#08090b" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${display.variable} ${sans.variable} ${mono.variable} h-full antialiased`}>
      <body className="min-h-full">
        <ThemeProvider>
          <AuthProvider>
            <ScrollProgress />
            {children}
            <ActionDock />
            <JoinProgram />
          <CoachJoin />
            <Interactions />
          </AuthProvider>
        </ThemeProvider>
        <div aria-hidden className="grain" />
        <ServiceWorker />
      </body>
    </html>
  );
}
