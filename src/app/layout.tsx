import type { Metadata, Viewport } from "next";
import { Roboto, Source_Serif_4 } from "next/font/google";
import "./globals.css";

const roboto = Roboto({ subsets: ["latin"], variable: "--font-roboto" });
const serif = Source_Serif_4({ subsets: ["latin"], axes: ["opsz"], variable: "--font-source-serif" });

export const metadata: Metadata = {
  title: "FairShare",
  description: "Track shared stock and split costs by what each flatmate actually uses.",
  appleWebApp: { capable: true, title: "FairShare", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#faf6f2",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`h-full antialiased ${roboto.variable} ${serif.variable}`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
