import type { Metadata } from "next";
import { connection } from "next/server";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Cormorant_Garamond } from "next/font/google";
import "./globals.css";

const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-display",
});

export const metadata: Metadata = {
  title: "PassCrack: Password Audit Tool",
  description:
    "Audit a password against hashcat attack phases and Have I Been Pwned, in the browser, using k-anonymity.",
  authors: [{ name: "Akshat Pandey", url: "https://akshatpandey.com" }],
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Render per request so Next.js can attach the CSP nonce from proxy.ts
  // to its inline scripts. A statically prerendered page cannot carry a nonce.
  await connection();
  return (
    <html
      lang="en"
      className={`dark ${GeistSans.variable} ${GeistMono.variable} ${cormorant.variable}`}
    >
      <body className={GeistSans.className}>{children}</body>
    </html>
  );
}
