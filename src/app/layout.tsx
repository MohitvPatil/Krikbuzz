import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Krikbuzz Live — Live Cricket Match Centre",
  description:
    "Live ball-by-ball cricket scores, commentary, over predictions, fan chat, and match Q&A.",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  themeColor: "#007a5e",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased bg-[#f2f4f7] text-gray-900">
        {children}
      </body>
    </html>
  );
}
