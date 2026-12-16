import type { Metadata, Viewport } from "next";
import { Nunito_Sans } from "next/font/google";
import "../component-playground/theme.css";
import "./theme.css";

const appFont = Nunito_Sans({
  variable: "--font-playground-app",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Reformed Playground",
  description:
    "A lab for Reformed app prototypes — urge check-ins and other recovery experiments.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function ReformedLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div
      className={`component-playground-theme min-h-screen ${appFont.variable}`}
    >
      {children}
    </div>
  );
}
