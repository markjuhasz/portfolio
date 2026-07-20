import type { Metadata } from 'next';
import { Epilogue, Plus_Jakarta_Sans } from 'next/font/google';
import { RecipeIngredientShopBridgeProvider } from '@/components/recipe/RecipeIngredientShopBridge';
import { ShellProvider } from '@/lib/shell/context';
import '../../app/globals.css';

const epilogue = Epilogue({
  variable: '--font-epilogue',
  subsets: ['latin'],
  weight: ['400', '600', '700'],
});

const plusJakarta = Plus_Jakarta_Sans({
  variable: '--font-jakarta',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
});

export const metadata: Metadata = {
  title: "What's For Tonight — Demo",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body
        className={`${epilogue.variable} ${plusJakarta.variable} font-sans antialiased bg-paper text-ink`}
        suppressHydrationWarning
      >
        <ShellProvider>
          <RecipeIngredientShopBridgeProvider>
            <div className="min-h-dvh">{children}</div>
          </RecipeIngredientShopBridgeProvider>
        </ShellProvider>
      </body>
    </html>
  );
}
