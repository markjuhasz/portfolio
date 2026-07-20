import type { ReactNode } from "react";
import { Inter, Manrope } from "next/font/google";

import { AppSidebarShell } from "@web/components/app-sidebar-shell";
import { ThemeProvider } from "@web/components/theme-provider";
import { TooltipProvider } from "@web/components/ui/tooltip";
import "../styles/globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap"
});

const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
  display: "swap"
});

function truthyEnv(v: string | undefined): boolean {
  const t = (v ?? "").toLowerCase().trim();
  return t === "true" || t === "1" || t === "yes";
}

/** Show OpenViking affordances when integration is on (see docs/openviking.md). */
const openVikingEnabled = truthyEnv(process.env.OPENVIKING_ENABLED);
const safeLocalMode = truthyEnv(process.env.SAFE_LOCAL_MODE);

export const metadata = {
  title: "UX Research Platform",
  description: "AI-first UX research operating system"
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body
        className={`${inter.variable} ${manrope.variable} min-h-screen bg-background font-sans text-foreground antialiased`}
        suppressHydrationWarning
      >
        <ThemeProvider>
          <TooltipProvider delay={0}>
            <div className="flex min-h-screen min-h-svh flex-col">
              <main className="flex min-h-0 min-w-0 flex-1 flex-col">
                <AppSidebarShell
                  openVikingEnabled={openVikingEnabled && !safeLocalMode}
                  safeLocalMode={safeLocalMode}
                >
                  {children}
                </AppSidebarShell>
              </main>
            </div>
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
