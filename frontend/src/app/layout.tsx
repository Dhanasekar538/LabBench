import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LabBench",
  description: "Shared lab equipment booking and maintenance hub",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
