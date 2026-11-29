import "./globals.css";
import type { Metadata, Viewport } from "next";

export const metadata: Metadata = { title: "EventLog", description: "Трекер заходів, курсів і сертифікатів" };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="uk">
      <body>{children}</body>
    </html>
  );
}
