"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export const NAV = [
  { href: "/dashboard", label: "Overview", exact: true },
  { href: "/dashboard/rides", label: "Rides" },
  { href: "/dashboard/stats", label: "Stats" },
  { href: "/dashboard/predict", label: "Predictor" },
  { href: "/dashboard/routes", label: "Routes" },
  { href: "/dashboard/conditions", label: "Heat" },
  { href: "/dashboard/settings", label: "Rider model" },
];

export function Nav() {
  const path = usePathname();
  return (
    <nav className="nav" aria-label="Main">
      {NAV.map((n) => {
        const active = n.exact
          ? path === n.href
          : path.startsWith(n.href) || (n.href === "/dashboard/rides" && path.startsWith("/dashboard/activity"));
        return (
          <Link key={n.href} href={n.href} className={active ? "active" : undefined} aria-current={active ? "page" : undefined}>
            {n.label}
          </Link>
        );
      })}
    </nav>
  );
}
