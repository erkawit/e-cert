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
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
