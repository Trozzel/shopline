import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Shopline | Mechanics workflow",
  description: "Customer communication and job workflow for independent mechanics.",
  other: {
    "codex-preview": "development",
  },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
