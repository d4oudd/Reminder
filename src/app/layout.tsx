import "./globals.css";
import { basePath } from "@/lib/site";
export const metadata = { title: "Reminder", icons: `${basePath}/icon.svg` };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body><main className="mx-auto max-w-3xl p-4 pb-32 md:ml-56 md:p-8 lg:mx-auto lg:pl-64 lg:max-w-5xl lg:ml-auto">{children}</main></body></html>;
}
