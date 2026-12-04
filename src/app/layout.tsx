import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "โปรแกรมจัดทำหนังสือรับรองการอบรม e-Certificate",
  description: "ระบบจัดทำ พิมพ์ และตรวจสอบหนังสือรับรองการอบรมออนไลน์ (e-Certificate)",
  icons: {
    icon: "/logo.jpg",
    shortcut: "/logo.jpg",
    apple: "/logo.jpg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="font-sans antialiased bg-gdms-bg text-gdms-ink">{children}</body>
    </html>
  );
}
