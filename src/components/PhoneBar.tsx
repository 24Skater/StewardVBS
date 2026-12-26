"use client";

import Link from "next/link";
import { LogOut, Menu } from "lucide-react";
import {
  Drawer,
  DrawerBody,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
  cn,
} from "@steward-apps/ui";
import { isCurrent, type NavLink } from "./nav-links";

type Props = {
  main: NavLink[];
  more: NavLink[];
  pathname: string | null;
  email: string | null | undefined;
  onSignOut: () => void;
};

const TAB = "flex min-h-16 flex-1 flex-col items-center justify-center gap-1 border-t-2 text-xs font-medium";
const ROW = "flex min-h-12 w-full items-center gap-3 rounded-md px-3 text-base font-medium hover:bg-surface-muted aria-[current=page]:bg-surface-muted";

const tabColors = (current: boolean) =>
  current ? "border-primary text-foreground" : "border-transparent text-muted";

export default function PhoneBar({ main, more, pathname, email, onSignOut }: Props) {
  const isInMore = more.some((link) => isCurrent(pathname, link.href));

  return (
    <nav
      aria-label="Phone"
      data-phone-bar
      className="fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-surface md:hidden print:hidden"
    >
      {main.map(({ href, label, icon: Icon }) => {
        const current = isCurrent(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={current ? "page" : undefined}
            className={cn(TAB, tabColors(current))}
          >
            <Icon className="size-5" aria-hidden />
            {label}
          </Link>
        );
      })}

      <Drawer>
        <DrawerTrigger className={cn(TAB, tabColors(isInMore))}>
          <Menu className="size-5" aria-hidden />
          More
        </DrawerTrigger>
        <DrawerContent side="bottom">
          <DrawerHeader>
            <DrawerTitle>More</DrawerTitle>
            <DrawerDescription className="break-all">{email}</DrawerDescription>
          </DrawerHeader>
          <DrawerBody className="space-y-1 p-3">
            {more.map(({ href, label, icon: Icon }) => (
              <DrawerClose asChild key={href}>
                <Link
                  href={href}
                  aria-current={isCurrent(pathname, href) ? "page" : undefined}
                  className={ROW}
                >
                  <Icon className="size-5" aria-hidden />
                  {label}
                </Link>
              </DrawerClose>
            ))}
            <button type="button" onClick={onSignOut} className={ROW}>
              <LogOut className="size-5" aria-hidden />
              Sign Out
            </button>
          </DrawerBody>
        </DrawerContent>
      </Drawer>
    </nav>
  );
}
