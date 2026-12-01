import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "EventLog — заходи й сертифікати",
    short_name: "EventLog",
    description: "Трекер заходів, курсів і сертифікатів",
    lang: "uk",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f4f6fc",
    theme_color: "#4361ee",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Новий захід", short_name: "Новий", url: "/events/new", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Календар", short_name: "Календар", url: "/calendar", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Портфоліо", short_name: "Портфоліо", url: "/portfolio", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
