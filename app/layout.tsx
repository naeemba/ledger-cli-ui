import type { Metadata, Viewport } from 'next';
import './globals.css';
import AppShell from '@/components/AppShell';
import ChromeRefresh from '@/components/AppShell/ChromeRefresh';
import { isPublicRequest } from '@/components/AppShell/isPublicRequest';
import BaseCurrencyBanner from '@/components/BaseCurrencyBanner';
import { BaseCurrencyPickerSlot } from '@/components/BaseCurrencyPicker';
import DecimalMarkProvider from '@/components/DecimalMark';
import { enforceCryptoGate } from '@/components/crypto/enforceCryptoGate';
import QuickEntrySlot from '@/features/transactions/QuickEntrySlot';
import { APP_NAME } from '@/lib/app';
import { getDecimalMark } from '@/lib/ledger/getDecimalMark';
import { cn } from '@/lib/utils';
import { Geist } from 'next/font/google';

const geist = Geist({ subsets: ['latin'], variable: '--font-sans' });

export const metadata: Metadata = {
  title: APP_NAME,
  description: 'NextJS reporting tool for ledger-cli journals',
  applicationName: APP_NAME,
  appleWebApp: {
    capable: true,
    title: APP_NAME,
    statusBarStyle: 'default',
  },
  // `mobile-web-app-capable` (the modern replacement for the deprecated
  // `apple-mobile-web-app-capable`) is emitted via the `other` map so the app
  // is installable as a standalone PWA shell.
  other: {
    'mobile-web-app-capable': 'yes',
  },
  // NOTE: no apple-touch-icon / manifest icon is referenced yet — none exists
  // in public/ or app/. Adding the meta below without the asset would 404, so
  // the icon is left as a follow-up (drop an app/apple-icon.png + app/icon.png
  // and Next will wire them automatically).
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Let content extend into the notch / home-indicator area; the sticky header
  // and scroll areas add their own env(safe-area-inset-*) padding to clear it.
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fbfaf7' },
    { media: '(prefers-color-scheme: dark)', color: '#0a1016' },
  ],
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Before anything else renders: a locked journal redirects to unlock here,
  // ahead of the chrome slots below that would throw reading it.
  await enforceCryptoGate();
  // Public pages render without chrome, so their slots are never built: no
  // per-user ledger runs or database reads for a visitor of a public page.
  const isPublic = await isPublicRequest();
  return (
    <html lang="en" className={cn('font-sans', geist.variable)}>
      <body>
        <ChromeRefresh renderedPublic={isPublic} />
        {/* Around the shell: the quick entry forms sit in its header slot. */}
        <DecimalMarkProvider mark={isPublic ? '.' : getDecimalMark()}>
          <AppShell
            headerSlot={
              isPublic ? null : (
                <>
                  <QuickEntrySlot />
                  <BaseCurrencyPickerSlot />
                </>
              )
            }
            bannerSlot={isPublic ? null : <BaseCurrencyBanner />}
          >
            {children}
          </AppShell>
        </DecimalMarkProvider>
      </body>
    </html>
  );
}
