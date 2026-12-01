import type { Metadata } from 'next';
import { Analytics } from '@vercel/analytics/next';
import '@/styles/globals.css';
import { Providers } from '@/providers';
import { ThemeProvider } from '@/components/theme-provider';
import ThemeToggle from '@/components/theme-toggle';
import VersionSyncGuard from '@/components/version-sync-guard';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Nesteir — Human Biology Foundation Model Assistant',
  description: 'Educational AI assistant for healthy human single-cell and multi-cell biology',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider defaultTheme="system">
          <Providers>
            <div className="fixed bottom-4 right-4 z-50">
              <ThemeToggle />
            </div>
            <VersionSyncGuard />
            {children}
          </Providers>
        </ThemeProvider>
        <Analytics />
      </body>
    </html>
  );
}