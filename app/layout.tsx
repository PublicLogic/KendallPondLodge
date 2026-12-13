import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { ExperienceShell } from "./_components/ExperienceShell";
import { LodgeJsonLd } from "./_components/LodgeJsonLd";
import { directBookingEnabled } from "@/lib/booking-db";
import "./globals.css";
import "./experience.css";
import "./booking.css";
import "./a-plus.css";
import "./showcase.css";
import "./guest-ready.css";
import "./site-frame.css";

const plexSans = localFont({
  variable: "--font-sans",
  display: "swap",
  src: [
    { path: "./fonts/ibm-plex-sans-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-sans-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/ibm-plex-sans-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "./fonts/ibm-plex-sans-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
});

const plexSerif = localFont({
  variable: "--font-serif",
  display: "swap",
  src: [
    { path: "./fonts/ibm-plex-serif-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-serif-latin-400-italic.woff2", weight: "400", style: "italic" },
    { path: "./fonts/ibm-plex-serif-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/ibm-plex-serif-latin-600-normal.woff2", weight: "600", style: "normal" },
  ],
});

const plexMono = localFont({
  preload: false,
  variable: "--font-mono",
  display: "swap",
  src: [
    { path: "./fonts/ibm-plex-mono-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-mono-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/ibm-plex-mono-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "./fonts/ibm-plex-mono-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
});

const shareImageAlt = "Down by the pond at The Lodge at Kendall Pond in Gardner, Massachusetts. Hot tub, private dock, sleeps eight.";

export const metadata: Metadata = {
  metadataBase: new URL("https://kendallpondlodge.com"),
  title: { default: "The Lodge at Kendall Pond", template: "%s · The Lodge at Kendall Pond" },
  description:
    "The Lodge at Kendall Pond in Gardner, Massachusetts. Three bedrooms, private shoreline, dock, hot tub, and room for eight.",
  applicationName: "The Lodge at Kendall Pond",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon.png", type: "image/png", sizes: "512x512" },
    ],
    shortcut: ["/favicon.ico"],
    apple: [
      { url: "/apple-icon.png", type: "image/png", sizes: "180x180" },
    ],
  },
  openGraph: {
    title: "The Lodge at Kendall Pond",
    description:
      "A whole waterfront house on Kendall Pond in Gardner, Massachusetts. Hot tub, firepit, private dock and room for eight.",
    url: "https://kendallpondlodge.com",
    siteName: "The Lodge at Kendall Pond",
    images: [
      {
        url: "/opengraph-image.png?v=93ac50ffc022",
        width: 1200,
        height: 630,
        alt: shareImageAlt,
      },
    ],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "The Lodge at Kendall Pond",
    description:
      "A whole waterfront house on Kendall Pond. Hot tub, private dock and room for eight.",
    images: [{ url: "/twitter-image.png?v=93ac50ffc022", alt: shareImageAlt }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f5f0e8",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${plexSans.variable} ${plexSerif.variable} ${plexMono.variable}`}>
        <LodgeJsonLd />
        <ExperienceShell bookEnabled={directBookingEnabled()}>
          {children}
        </ExperienceShell>
      </body>
    </html>
  );
}
