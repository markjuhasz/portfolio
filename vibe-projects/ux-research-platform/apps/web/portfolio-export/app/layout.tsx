import type { ReactNode } from 'react';
import { Inter, Manrope } from 'next/font/google';

import { AppSidebarShell } from '@web/components/app-sidebar-shell';
import { ThemeProvider } from '@web/components/theme-provider';
import { TooltipProvider } from '@web/components/ui/tooltip';
import '../../src/styles/globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const manrope = Manrope({
  subsets: ['latin'],
  variable: '--font-manrope',
  display: 'swap',
});

export const metadata = {
  title: 'UX Research Platform — Demo',
  description: 'Portfolio preview with synthetic project data',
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
                <AppSidebarShell openVikingEnabled={false} safeLocalMode>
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
