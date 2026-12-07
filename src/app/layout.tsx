import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import "./globals.css";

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

export const metadata: Metadata = {
  title: {
    default: "Help me EDIT — Private On-Device Media Processing",
    template: "%s | Help me EDIT",
  },
  description:
    "Convert, compress, resize, trim, and process images, video, and audio locally in your browser with zero server uploads.",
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
      </body>
    </html>
  );
}
