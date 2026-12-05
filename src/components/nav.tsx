"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

interface NavItem {
  href: string;
  label: string;
  exact?: boolean;
  /** other path prefixes that belong to this tab */
  also?: string[];
  children?: NavItem[];
}

export const NAV_GROUPS: NavItem[] = [
  { href: "/dashboard", label: "Overview", exact: true },
  { href: "/dashboard/rides", label: "Rides", also: ["/dashboard/activity"] },
  { href: "/dashboard/racing", label: "Racing" },
  { href: "/dashboard/endurance", label: "Endurance" },
  {
    href: "/dashboard/profile",
    label: "Performance",
    children: [
      { href: "/dashboard/profile", label: "Profile" },
      { href: "/dashboard/power", label: "Power" },
      { href: "/dashboard/vo2max", label: "VO₂max" },
      { href: "/dashboard/fitness", label: "Fitness" },
    ],
  },
  {
    href: "/dashboard/predict",
    label: "Plan",
    children: [
      { href: "/dashboard/predict", label: "Predictor" },
      { href: "/dashboard/routes", label: "Routes" },
      { href: "/dashboard/segments", label: "Segments" },
    ],
  },
  { href: "/dashboard/stats", label: "Stats" },
  { href: "/dashboard/conditions", label: "Heat" },
  { href: "/dashboard/settings", label: "Rider model" },
];

/** Flat list of every page (used for back-link labels). */
export const NAV: NavItem[] = NAV_GROUPS.flatMap((g) => (g.children ? g.children : [g]));

const matches = (n: NavItem, path: string): boolean =>
  n.exact ? path === n.href : path.startsWith(n.href) || !!n.also?.some((a) => path.startsWith(a)) || !!n.children?.some((c) => matches(c, path));

export function Nav() {
  const path = usePathname();
  const group = NAV_GROUPS.find((g) => matches(g, path));
  return (
    <>
      <nav className="nav" aria-label="Main">
        {NAV_GROUPS.map((n) => {
          const active = n === group;
          return (
            <Link key={n.label} href={n.href} className={active ? "active" : undefined} aria-current={active ? "page" : undefined}>
              {n.label}
            </Link>
          );
        })}
      </nav>
      {group?.children && (
        <nav className="subnav" aria-label={group.label}>
          {group.children.map((c) => {
            const active = matches(c, path);
            return (
              <Link key={c.href} href={c.href} className={active ? "active" : undefined} aria-current={active ? "page" : undefined}>
                {c.label}
              </Link>
            );
          })}
        </nav>
      )}
    </>
  );
}
