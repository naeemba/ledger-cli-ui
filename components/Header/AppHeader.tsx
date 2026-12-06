'use client';

import { LogOutIcon, Settings as SettingsIcon } from 'lucide-react';
import * as React from 'react';
import { CommandPaletteTrigger } from '@/components/CommandPalette';
import { getNavSections } from '@/components/nav/config';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
} from '@/components/ui/navigation-menu';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { LockButton } from '@/features/crypto/LockButton';
import { authClient } from '@/lib/auth-client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

type Props = { slot?: React.ReactNode };

const AppHeader = ({ slot }: Props) => {
  const sections = React.useMemo(() => getNavSections(), []);
  const router = useRouter();
  const { data } = authClient.useSession();
  const user = data?.user ?? null;
  const userInitial = (user?.email?.[0] ?? 'U').toUpperCase();

  const signOut = async () => {
    // Drop DEK before signing out (best-effort; ignore failure)
    await fetch('/api/crypto/lock', { method: 'POST' }).catch(() => {});
    await authClient.signOut();
    router.push('/sign-in');
    router.refresh();
  };

  // The header is a size container: how much room it has depends on whether
  // the sidebar is open, not on the window, so what it shows is decided by its
  // own width. A viewport breakpoint kept the page menu at 1280px with the
  // sidebar open, where it no longer fit and pushed every page sideways.
  // The menu cutoff (68rem) sits above the worst-case header — including the
  // base-currency Reset button that appears on a session override — rather
  // than the measured 1008px, so switching currency cannot spill it again.
  // That bound holds for any commodity name only because BaseCurrencyPicker
  // caps its trigger at 8.5rem and truncates the rest: with the cap, the menu,
  // Reset and a truncated name measure exactly 68rem, so a wider cap spills.
  return (
    <header className="@container/header sticky top-0 z-30 flex h-[calc(3.5rem+env(safe-area-inset-top))] shrink-0 items-center gap-3 border-b border-border bg-bg/95 px-[max(1rem,env(safe-area-inset-left))] pt-[env(safe-area-inset-top)] backdrop-blur supports-[backdrop-filter]:bg-bg/60 sm:px-[max(1.5rem,env(safe-area-inset-left))] lg:px-[max(2rem,env(safe-area-inset-left))]">
      <SidebarTrigger />

      <NavigationMenu className="hidden @[68rem]/header:flex" align="start">
        <NavigationMenuList>
          {sections.map((section) => (
            <NavigationMenuItem key={section.id}>
              <NavigationMenuTrigger>{section.title}</NavigationMenuTrigger>
              <NavigationMenuContent>
                <ul className="grid w-[520px] gap-1 p-2 md:w-[600px] md:grid-cols-2">
                  {section.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <li key={item.id}>
                        <NavigationMenuLink render={<Link href={item.href} />}>
                          <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="text-sm font-medium leading-none">
                              {item.title}
                            </span>
                            <span className="line-clamp-2 text-xs text-muted-foreground">
                              {item.description}
                            </span>
                          </div>
                        </NavigationMenuLink>
                      </li>
                    );
                  })}
                </ul>
              </NavigationMenuContent>
            </NavigationMenuItem>
          ))}
        </NavigationMenuList>
      </NavigationMenu>

      <div className="ml-auto flex items-center gap-2">
        {slot}
        <CommandPaletteTrigger />
        {user && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="User menu"
                >
                  <span className="grid size-7 place-items-center rounded-full bg-muted text-xs font-semibold">
                    {userInitial}
                  </span>
                </Button>
              }
            />
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuGroup>
                <DropdownMenuLabel className="font-normal">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs text-muted-foreground">
                      Signed in as
                    </span>
                    <span className="truncate text-sm font-medium">
                      {user.email}
                    </span>
                  </div>
                </DropdownMenuLabel>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem render={<Link href="/settings" />}>
                <SettingsIcon /> Settings
              </DropdownMenuItem>
              <LockButton />
              <DropdownMenuItem onClick={signOut}>
                <LogOutIcon /> Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </header>
  );
};

export default AppHeader;
