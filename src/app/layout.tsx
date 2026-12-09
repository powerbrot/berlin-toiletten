import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { FARBSCHEMA_SKRIPT, THEME_FARBE } from "@/lib/farbschema";

import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Öffentliche Toiletten in Berlin",
  description:
    "Wo ist die nächste öffentliche Toilette, und hat sie jetzt geöffnet? Karte auf Basis offener Daten des Landes Berlin.",
};

// viewport-fit=cover für Safe Areas (Notch), Tastatur verkleinert das Layout auch unter Android.
// Zoom bleibt erlaubt; Eingabefelder haben auf Touch 16px, damit iOS nicht hineinzoomt.
export const viewport: Viewport = {
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_FARBE.hell },
    { media: "(prefers-color-scheme: dark)", color: THEME_FARBE.dunkel },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="de"
      data-theme="light"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        {/* setzt data-theme vor dem ersten Zeichnen, siehe src/lib/farbschema.ts */}
        <script dangerouslySetInnerHTML={{ __html: FARBSCHEMA_SKRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
