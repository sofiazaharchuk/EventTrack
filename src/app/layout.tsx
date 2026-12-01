import "./globals.css";
import type { Metadata, Viewport } from "next";
import { Onest } from "next/font/google";
import { PwaRegister } from "@/components/PwaRegister";

const sans = Onest({ subsets: ["cyrillic", "latin"], weight: ["400", "500", "600", "700"], variable: "--f-sans", display: "swap" });

export const metadata: Metadata = {
  title: "EventLog",
  description: "Трекер заходів, курсів і сертифікатів",
  applicationName: "EventLog",
  appleWebApp: { capable: true, title: "EventLog", statusBarStyle: "default" },
  icons: { icon: "/icons/favicon-64.png", apple: "/icons/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#4361ee" },
    { media: "(prefers-color-scheme: dark)", color: "#070a16" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="uk" className={sans.variable}>
      <body>
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
