"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { NAV } from "./nav";

const KEY = "cl_nav_history";
const MAX = 30;

/** Human name for an in-app path, e.g. "/dashboard/routes" → "Routes". */
export function labelFor(path: string): string {
  if (path.startsWith("/dashboard/activity/")) return "Ride";
  if (/^\/dashboard\/routes\/[^/]+/.test(path)) return "Route";
  if (/^\/dashboard\/segments\/[^/]+/.test(path)) return "Segment";
  const tab = NAV.find((n) => n.href === path);
  return tab ? tab.label : "Back";
}

/** Where "back" goes when there's no history yet (e.g. a ride opened from a shared link). */
function parentOf(path: string): string | null {
  if (path.startsWith("/dashboard/activity/")) return "/dashboard/rides";
  if (/^\/dashboard\/routes\/[^/]+/.test(path)) return "/dashboard/routes";
  if (/^\/dashboard\/segments\/[^/]+/.test(path)) return "/dashboard/segments";
  return null;
}

function read(): string[] {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function write(stack: string[]) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(stack.slice(-MAX)));
  } catch {
    /* storage unavailable (private mode): back link just uses the parent fallback */
  }
}

/**
 * "← Routes": goes back to the previous page you visited in the app, named after it.
 * Keeps its own per-tab history in sessionStorage, so it works the same in the browser
 * and in the installed app (which has no browser back button).
 */
export function BackLink() {
  const path = usePathname();
  const [prev, setPrev] = useState<string | null>(null);

  useEffect(() => {
    const stack = read();
    const top = stack[stack.length - 1];
    if (top !== path) {
      // Returning to the page before this one (via this link or the browser) pops it;
      // anything else is a forward step.
      if (stack[stack.length - 2] === path) stack.pop();
      else stack.push(path);
      write(stack);
    }
    const before = stack.length >= 2 ? stack[stack.length - 2] : null;
    // Syncing from sessionStorage, an external store that only exists after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPrev(before ?? parentOf(path));
  }, [path]);

  if (!prev || prev === path) return <div className="back-link-spacer" aria-hidden />;
  return (
    <div className="back-link">
      <Link href={prev}>← {labelFor(prev)}</Link>
    </div>
  );
}
