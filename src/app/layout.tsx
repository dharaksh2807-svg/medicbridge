import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "MediBridge",
  description: "Synthetic medicine supply intelligence prototype",
};
export default function Layout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        {children}
      </body>
    </html>
  );
}
