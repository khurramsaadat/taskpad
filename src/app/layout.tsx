import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Taskpad",
  description: "Sticky-note replacement with task tracking",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}