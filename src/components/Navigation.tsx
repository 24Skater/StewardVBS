"use client";

import Link from "next/link";
import { useSession, signOut } from "next-auth/react";
import { usePathname } from "next/navigation";
import { ChevronDown, LogOut, UserRound } from "lucide-react";
import {
  AppBar,
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  cn,
} from "@steward-apps/ui";
import { useBranding } from "./BrandingProvider";
import PhoneBar from "./PhoneBar";
import { ADMIN, isCurrent, navLinksFor } from "./nav-links";

const BAR = "print:hidden sm:px-6 lg:px-8";

function Brand() {
  const { logoUrl, siteName } = useBranding();
  return (
    <Link href="/" className="flex min-h-11 items-center gap-3">
      {logoUrl && <img src={logoUrl} alt="" className="h-9 w-auto max-w-32 object-contain" />}
      {/* Below a wide desktop there is room for the logo or the name, not both. */}
      <span
        className={cn(
          "max-w-48 truncate text-lg md:max-w-32 lg:max-w-60",
          logoUrl && "max-xl:sr-only"
        )}
      >
        {siteName}
      </span>
    </Link>
  );
}

const handleSignOut = () => signOut({ callbackUrl: "/" });

function AccountMenu({ email, role }: { email?: string | null; role?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="min-h-11 gap-1" aria-label="Account">
          <UserRound className="size-5" aria-hidden />
          <ChevronDown className="size-4" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel className="flex items-center gap-2">
          {email}
          {role && <Badge variant="secondary">{role}</Badge>}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {role === "ADMIN" && (
          <DropdownMenuItem asChild className="min-h-11 lg:hidden">
            <Link href={ADMIN.href}>
              <ADMIN.icon className="mr-2 size-4" aria-hidden />
              {ADMIN.label}
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={handleSignOut} className="min-h-11">
          <LogOut className="mr-2 size-4" aria-hidden />
          Sign Out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default function Navigation() {
  const { data: session, status } = useSession();
  const pathname = usePathname();

  // Don't show navigation on auth pages or home page (home has its own nav)
  if (pathname?.startsWith("/auth") || pathname === "/") {
    return null;
  }

  if (!session?.user) {
    const signIn = (
      <Button asChild className="min-h-11">
        <Link href="/auth/signin">Sign In</Link>
      </Button>
    );
    return <AppBar brand={<Brand />} actions={status === "loading" ? null : signIn} className={BAR} />;
  }

  const { email, role } = session.user;
  const { main, more } = navLinksFor(role);

  return (
    <>
      <AppBar
        sticky
        brand={<Brand />}
        actions={
          <div className="hidden md:block">
            <AccountMenu email={email} role={role} />
          </div>
        }
        className={BAR}
      >
        <nav aria-label="Main" className="hidden md:flex">
          {[...main, ...more].map(({ href, label }) => {
            const current = isCurrent(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex min-h-14 items-center whitespace-nowrap border-b-2 px-1.5 text-sm font-medium lg:px-3",
                  current
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted hover:text-foreground",
                  // Seven links do not fit a tablet; the account menu has this one there.
                  href === ADMIN.href && "max-lg:hidden"
                )}
              >
                {label}
              </Link>
            );
          })}
        </nav>
      </AppBar>
      <PhoneBar main={main} more={more} pathname={pathname} email={email} onSignOut={handleSignOut} />
    </>
  );
}
