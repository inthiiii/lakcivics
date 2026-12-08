import type { Metadata } from "next";
import { Geist_Mono, Noto_Sans, Noto_Sans_Sinhala, Noto_Sans_Tamil, Outfit } from "next/font/google";
import "./globals.css";

const body = Noto_Sans({ variable: "--font-body", subsets: ["latin"] });
const sinhala = Noto_Sans_Sinhala({ variable: "--font-sinhala", subsets: ["sinhala"] });
const tamil = Noto_Sans_Tamil({ variable: "--font-tamil", subsets: ["tamil"] });
const display = Outfit({ variable: "--font-display", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "LakCivics",
  description: "Zero confusion. Zero wasted journeys. Check your application before you travel.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${body.variable} ${sinhala.variable} ${tamil.variable} ${display.variable} ${mono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
