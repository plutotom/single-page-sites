import type { Metadata, Viewport } from "next";
import { DM_Sans } from "next/font/google";
import "./theme.css";

const secretSantaFont = DM_Sans({
  variable: "--font-secret-santa",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Secret Santa · Siblings Exchange",
  description:
    "Interactive UI walkthrough for an 8-sibling blind Secret Santa draw.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function SecretSantaLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className={`secret-santa-theme min-h-screen ${secretSantaFont.variable}`}>
      {children}
    </div>
  );
}
