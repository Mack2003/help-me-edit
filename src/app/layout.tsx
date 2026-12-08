import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import Script from "next/script";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import { DEFAULT_OG_IMAGE, ROUTE_SEO, SITE_NAME, SITE_URL } from "@/config/seo";
import "./globals.css";

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

const uiSans = Inter({
  subsets: ["latin"],
  variable: "--font-ui-sans",
  display: "swap",
});

const uiMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-ui-mono",
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#090d16" },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: SITE_NAME,
  authors: [{ name: SITE_NAME, url: SITE_URL }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  title: {
    default: ROUTE_SEO.home.title,
    template: `%s | ${SITE_NAME}`,
  },
  description: ROUTE_SEO.home.description,
  keywords: ROUTE_SEO.home.keywords,
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: ROUTE_SEO.home.title,
    description: ROUTE_SEO.home.description,
    url: SITE_URL,
    images: [DEFAULT_OG_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: ROUTE_SEO.home.title,
    description: ROUTE_SEO.home.description,
    images: [DEFAULT_OG_IMAGE.url],
  },
  robots: {
    index: true,
    follow: true,
  },
  verification: {
    google: "YuCXxv_QY3cnKK6jmRjR-eZuR6lbViUAzfS3aOQ3CLE",
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon.png", type: "image/png", sizes: "96x96" },
    ],
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
    shortcut: "/favicon.ico",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${uiSans.variable} ${uiMono.variable}`}>
      <body className="flex min-h-screen flex-col bg-background text-foreground antialiased">
        <AppHeader />
        <main className="flex-1">{children}</main>
        <AppFooter />
        <Script
          id="gtm-loader"
          src="https://www.googletagmanager.com/gtm.js?id=GTM-T9R8WHG6"
          strategy="afterInteractive"
        />
        <Script id="gtag-init" strategy="afterInteractive">
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){window.dataLayer.push(arguments);}
            gtag('js', new Date());
          `}
        </Script>
      </body>
    </html>
  );
}
