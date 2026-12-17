import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { SessionProvider } from "../components/session.tsx";
import "./globals.css";
import "./theme.css";

const inter = localFont({ src: "./fonts/inter.woff2", variable: "--font-inter", weight: "100 900", display: "swap" });
const head = localFont({ src: "./fonts/bricolage.woff2", variable: "--font-head", weight: "200 800", display: "swap" });
const display = localFont({ src: "./fonts/serif.woff2", variable: "--font-display", style: "italic", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Frictionless", template: "%s · Frictionless" },
  description: "Usability testing for payment apps. See where people hesitate, and reward their feedback.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f8f6f0" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${head.variable} ${display.variable}`}>
      <body>
        <SessionProvider>
          <div className="frame">{children}</div>
        </SessionProvider>
      </body>
    </html>
  );
}
