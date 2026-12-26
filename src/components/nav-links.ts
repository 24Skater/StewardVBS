import {
  CalendarDays,
  ClipboardCheck,
  FileText,
  LayoutDashboard,
  Settings,
  UserCheck,
  Users,
  type LucideIcon,
} from "lucide-react";

export type NavLink = { href: string; label: string; icon: LucideIcon };

const DASHBOARD: NavLink = { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard };
export const ADMIN: NavLink = { href: "/admin", label: "Admin", icon: Settings };

/** What volunteers use during VBS. These get their own place on the phone bar. */
const DAILY: NavLink[] = [
  { href: "/checkin", label: "Check-In", icon: UserCheck },
  { href: "/students", label: "Students", icon: Users },
  { href: "/attendance", label: "Attendance", icon: ClipboardCheck },
];

const PLANNING: NavLink[] = [
  { href: "/schedule", label: "Schedule", icon: CalendarDays },
  { href: "/reports", label: "Reports", icon: FileText },
];

/** The pages a role can open: `main` for the phone bar, `more` for its menu. */
export function navLinksFor(role: string | undefined): { main: NavLink[]; more: NavLink[] } {
  if (role === "ADMIN") return { main: DAILY, more: [DASHBOARD, ...PLANNING, ADMIN] };
  if (role === "STAFF") return { main: DAILY, more: [DASHBOARD, ...PLANNING] };
  return { main: [DASHBOARD], more: [] };
}

export function isCurrent(pathname: string | null, href: string): boolean {
  return pathname === href || Boolean(pathname?.startsWith(`${href}/`));
}
