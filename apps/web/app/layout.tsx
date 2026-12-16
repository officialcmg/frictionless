import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { SessionProvider } from "../components/session.tsx";
import "./globals.css";

const inter = localFont({ src: "./fonts/inter.woff2", variable: "--font-inter", weight: "100 900", display: "swap" });
const display = localFont({ src: "./fonts/serif.woff2", variable: "--font-display", style: "italic", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Frictionless", template: "%s · Frictionless" },
  description: "Usability testing for payment apps. See where people hesitate, and reward their feedback.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#faf9f6" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${display.variable}`}>
      <body>
        <SessionProvider>
          <div className="frame">{children}</div>
        </SessionProvider>
      </body>
    </html>
  );
}
