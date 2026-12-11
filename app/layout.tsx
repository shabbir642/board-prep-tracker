import type { Metadata, Viewport } from "next";
import { Nunito } from "next/font/google";
import { Offline } from "@/components/Pwa";
import "./globals.css";

const nunito = Nunito({
  variable: "--font-nunito",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Board Prep Tracker",
  description: "A calm daily plan and progress tracker for CBSE Class 12 board exams.",
  applicationName: "Board Prep",
  manifest: "/manifest.json",
  appleWebApp: { capable: true, title: "Board Prep", statusBarStyle: "default" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbf7ee" },
    { media: "(prefers-color-scheme: dark)", color: "#12151c" },
  ],
};

// Applies her saved theme before first paint so the page never flashes the wrong colours.
const themeScript = `try{var t=localStorage.getItem("bpt-theme");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${nunito.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full">
        {children}
        <Offline />
      </body>
    </html>
  );
}
