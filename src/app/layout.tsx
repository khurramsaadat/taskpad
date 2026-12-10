import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Handwritten font used on cards only. Bundled locally — no network request.
const shadows = localFont({
  src: "../../node_modules/@fontsource/shadows-into-light-two/files/shadows-into-light-two-latin-400-normal.woff2",
  weight: "400",
  style: "normal",
  display: "swap",
  variable: "--font-hand-local",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://taskpad-01.netlify.app"),
  title: "Taskpad",
  description: "Sticky notes that track themselves. Notes, tasks, stages and drawings — local-first, no account.",
  icons: {
    icon: [
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon.ico", sizes: "any" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    other: [
      { rel: "manifest", url: "/site.webmanifest" },
    ],
  },
  openGraph: {
    title: "Taskpad",
    description: "Sticky notes that track themselves. Local-first, no account, no cloud.",
    type: "website",
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "Taskpad" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Taskpad",
    description: "Sticky notes that track themselves. Local-first, no account, no cloud.",
    images: ["/og-image.png"],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={shadows.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html:
          `try{var t=localStorage.getItem('taskpad.setting.theme')||'system';if(t==='day'||t==='night')document.documentElement.setAttribute('data-theme',t);else document.documentElement.removeAttribute('data-theme')}catch(e){}` +
          `try{var f=localStorage.getItem('taskpad.setting.handFont');if(f){f=f.replace(/["';<>]/g,'').trim();if(f)document.documentElement.style.setProperty('--font-hand','"' + f + '", cursive')}}catch(e){}`
        }} />
      </head>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}