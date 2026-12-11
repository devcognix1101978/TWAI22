import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { ToastProvider } from "@/components/ui/Toast";
import { DataRuntime } from "@/components/shell/DataRuntime";
import { LegalFooter } from "@/components/shell/LegalFooter";
import { MobileNav } from "@/components/shell/MobileNav";
import { Sidebar } from "@/components/shell/Sidebar";
import { Topbar } from "@/components/shell/Topbar";
import "./globals.css";

const display = Space_Grotesk({ subsets: ["latin"], variable: "--font-display", display: "swap", weight: ["500", "600", "700"] });
const ui = Inter({ subsets: ["latin"], variable: "--font-ui", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap", weight: ["400", "500", "600"] });

export const metadata: Metadata = {
  title: { default: "TradingWave AI — Command Centre", template: "%s · TradingWave AI" },
  description:
    "Multi-asset research, backtesting and paper trading on real market data. Live execution through your own broker.",
  applicationName: "TradingWave AI",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#06070E" },
    { media: "(prefers-color-scheme: light)", color: "#F4F5FA" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${display.variable} ${ui.variable} ${mono.variable}`}>
      <body>
        <a href="#main" className="skip-link">
          Skip to main content
        </a>
        <ThemeProvider attribute="data-theme" defaultTheme="dark" enableSystem={false} disableTransitionOnChange>
          <ToastProvider>
            <DataRuntime />
            <div id="app-root" className="relative flex min-h-dvh">
              <div className="aurora pointer-events-none fixed inset-0 -z-10" aria-hidden />
              <Sidebar />
              <div className="flex min-w-0 flex-1 flex-col">
                <Topbar />
                <main id="main" tabIndex={-1} className="flex-1 px-3 pb-6 pt-4 outline-none sm:px-5 lg:px-6">
                  {children}
                </main>
                <div className="pb-bottomnav md:pb-0">
                  <LegalFooter />
                </div>
              </div>
              <MobileNav />
            </div>
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
