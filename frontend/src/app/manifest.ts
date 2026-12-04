import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "LabelLens AI",
    short_name: "LabelLens",
    description: "Scan product labels. Deterministic rules, explained by AI.",
    start_url: "/",
    display: "standalone",
    background_color: "#eceef1",
    theme_color: "#eceef1",
    orientation: "portrait",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
