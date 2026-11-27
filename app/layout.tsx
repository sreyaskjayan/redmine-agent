import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Redmine Agent", template: "%s · Redmine Agent" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
