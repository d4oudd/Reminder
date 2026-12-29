export default function manifest() {
  return { name: "Reminder", short_name: "Reminder", start_url: "/", display: "standalone" as const, background_color: "#F8FAFC", theme_color: "#2563EB", icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }] };
}
