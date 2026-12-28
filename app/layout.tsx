import localFont from "next/font/local";
import "./globals.css";
import Register from "../components/Register";
const title = localFont({
  src: "../node_modules/@fontsource/libre-caslon-display/files/libre-caslon-display-latin-400-normal.woff2",
  variable: "--title",
});
const body = localFont({
  src: "../node_modules/@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2",
  variable: "--body",
  weight: "400 900",
});
const mono = localFont({
  src: "../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2",
  variable: "--mono",
});
export const metadata = {
  title: "PassCrack: how fast would a password fall?",
  description: "Check password patterns and known breaches in your browser.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/p.svg" },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={[title.variable, body.variable, mono.variable].join(" ")}
    >
      <body>
        <header>
          <a href="/">PassCrack</a>
          <a href="https://akshatpandey.com">Akshat Pandey</a>
        </header>
        <main>{children}</main>
        <footer>
          <nav>
            <a href="/how-it-works/">How it works</a>
            <a href="/passphrase/">Make a passphrase</a>
            <a href="https://github.com/AkshatPandey1/passcrack">Read the code</a>
          </nav>
          <p>
            <code>lib/hibp.ts</code> is the only file that contacts another server. Breach data from{" "}
            <a href="https://haveibeenpwned.com/Passwords">Have I Been Pwned</a>. Made by Akshat Pandey. Only test
            passwords that are yours.
          </p>
        </footer>
        <Register />
      </body>
    </html>
  );
}
