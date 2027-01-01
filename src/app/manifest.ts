import { basePath } from "@/lib/site";

// Required by static export: write the manifest once, at build time.
export const dynamic = "force-static";

export default function manifest() {
  return {
    name: "Reminder",
    short_name: "Reminder",
    start_url: `${basePath}/`,
    scope: `${basePath}/`,
    display: "standalone" as const,
    background_color: "#F8FAFC",
    theme_color: "#2563EB",
    icons: [
      {
        src: `${basePath}/icon.svg`,
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}