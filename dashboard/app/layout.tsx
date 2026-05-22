import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "ESP8266 Human Sensing Dashboard",
  description:
    "Real-time wireless signal visualization — Hardware-Software Co-Design",
  icons: { icon: "/favicon.ico" },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="bg-void text-slate-200 antialiased bg-grid min-h-screen">
        {children}
      </body>
    </html>
  );
}
