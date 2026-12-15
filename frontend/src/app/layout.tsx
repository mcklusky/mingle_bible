import type { Metadata, Viewport } from "next";
import { Inter, Montserrat } from "next/font/google";

import { Providers } from "@/components/Providers";
import { THEME_SCRIPT } from "@/lib/theme";

import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
const montserrat = Montserrat({ variable: "--font-montserrat", subsets: ["latin"], weight: ["700", "800"], display: "swap" });

export const metadata: Metadata = {
  title: { default: "Mingle Bible", template: "%s · Mingle Bible" },
  description: "Connect. Grow. Belong. Events, community and growth for Young Single Adults in Ghana.",
  icons: { icon: "/favicon-32.png", apple: "/icon-192.png" },
  // Link previews in WhatsApp, Facebook, X and SMS apps.
  metadataBase: new URL("https://minglebible.com"),
  openGraph: {
    type: "website",
    siteName: "Mingle Bible",
    title: "Mingle Bible",
    description: "Connect. Grow. Belong. Events, community and growth for Young Single Adults in Ghana.",
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "Mingle Bible: Connect. Grow. Belong." }],
  },
  twitter: { card: "summary_large_image" },
  appleWebApp: { capable: true, title: "Mingle Bible", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#0A2463",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-GH" data-theme="light" className={`${inter.variable} ${montserrat.variable}`} suppressHydrationWarning>
      <head>
        {/* Tiny static script: sets the theme before first paint so light-mode users see no dark flash. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-dvh antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
