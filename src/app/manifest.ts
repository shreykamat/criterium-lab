import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Criterium Lab",
    short_name: "Crit Lab",
    description: "Gradient, power, FTP, pacing and route predictions for your Strava rides.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0a0e13",
    theme_color: "#0a0e13",
    categories: ["sports", "health", "fitness"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Rides", url: "/dashboard/rides" },
      { name: "Route predictor", url: "/dashboard/routes" },
      { name: "Stats", url: "/dashboard/stats" },
    ],
  };
}
