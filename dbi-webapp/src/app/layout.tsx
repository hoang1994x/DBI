import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-plus-jakarta-sans",
  subsets: ["latin", "vietnamese"],
  weight: ["300", "400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: "DK.DBI - Hệ thống đánh giá năng lực chuyển đổi số",
  description: "Hệ thống đánh giá năng lực chuyển đổi số - DK Pharma",
  icons: {
    icon: "/dkpharmalogo.png",
    shortcut: "/dkpharmalogo.png",
    apple: "/dkpharmalogo.png",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="vi"
      suppressHydrationWarning
      className={`${plusJakartaSans.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
