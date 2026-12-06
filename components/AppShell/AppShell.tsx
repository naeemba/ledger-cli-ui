'use client';

import { isAuthPath } from './authPaths';
import { isCryptoPath } from './cryptoPaths';
import { isPublicPath } from './publicPaths';
import CommandPalette, {
  CommandPaletteProvider,
} from '@/components/CommandPalette';
import AppHeader from '@/components/Header/AppHeader';
import AppSidebar from '@/components/Sidebar';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { usePathname } from 'next/navigation';

type Props = {
  children: React.ReactNode;
  headerSlot?: React.ReactNode;
  // Server-rendered banner element, passed from the root layout so this client
  // shell never imports the server-only currency module directly. Rendered only
  // inside the app chrome — never on the landing or auth pages.
  bannerSlot?: React.ReactNode;
};

const AppShell = ({ children, headerSlot, bannerSlot }: Props) => {
  const pathname = usePathname();
  const isBare = isAuthPath(pathname) || isCryptoPath(pathname);

  // Public marketing pages own their own full-bleed chrome — no sidebar,
  // header, or app-only banners. Centralized in publicPaths.ts (tested) so the
  // bare-landing decision isn't a magic literal duplicated with the proxy.
  if (isPublicPath(pathname)) {
    return <>{children}</>;
  }

  // Auth and crypto pages own their own full-bleed chrome — they render their
  // own layouts and must not be wrapped in the app sidebar/header chrome.
  if (isBare) {
    return (
      <TooltipProvider>
        {children}
        <Toaster />
      </TooltipProvider>
    );
  }

  return (
    <TooltipProvider>
      <CommandPaletteProvider>
        <SidebarProvider>
          <AppSidebar />
          {/* min-w-0: a flex child never shrinks below its content by default,
              so one wide child would widen the whole page past the window. */}
          <SidebarInset className="min-w-0">
            <AppHeader slot={headerSlot} />
            <div className="app-content-box mx-auto w-full max-w-7xl px-4 pb-[max(3rem,env(safe-area-inset-bottom))] pt-8 sm:px-6 sm:pb-[max(5rem,env(safe-area-inset-bottom))] lg:px-8">
              {bannerSlot}
              {children}
            </div>
          </SidebarInset>
          <CommandPalette />
          <Toaster />
        </SidebarProvider>
      </CommandPaletteProvider>
    </TooltipProvider>
  );
};

export default AppShell;
