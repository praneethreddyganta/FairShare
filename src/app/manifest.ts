import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "FairShare",
    short_name: "FairShare",
    description: "Shared flat stock tracker with fair cost splitting",
    id: "/",
    start_url: "/",
    display: "standalone",
    background_color: "#faf6f2",
    theme_color: "#faf6f2",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // long-press (phone) or right-click (desktop) on the app icon
    shortcuts: [
      { name: "Log eggs", url: "/?open=log", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "Add a purchase", url: "/?open=buy", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "Egg prices", url: "/?open=prices", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
