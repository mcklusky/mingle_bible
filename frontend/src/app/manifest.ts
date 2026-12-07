import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Mingle Bible",
    short_name: "Mingle Bible",
    description: "Connect. Grow. Belong.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#111315",
    theme_color: "#111315",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/mingle-bible-app-icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
    shortcuts: [
      { name: "My QR code", url: "/qr", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "Events", url: "/events", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
