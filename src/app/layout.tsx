import type { Metadata } from "next";
import "@/styles/tokens.css";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "MediBridge — Healthcare Supply Chain Intelligence",
    template: "%s · MediBridge",
  },
  description:
    "Deterministic medicine stockout forecasting, expiry prevention, inter-facility redistribution, and human-approved procurement intelligence.",
};

export default function Layout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="mb-shell-root min-h-screen bg-[#F8FAFC] text-[#0F172A] antialiased selection:bg-[#CCFBF1] selection:text-[#0F172A]">
        {children}
      </body>
    </html>
  );
}
