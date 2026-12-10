import * as React from "react";
import { Link, useLocation } from "react-router-dom";
import { ChevronRight } from "lucide-react";

interface BreadcrumbItem {
  label: string;
  href?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function titleize(segment: string): string {
  if (UUID.test(segment)) return "Details";
  return segment
    .replace(/-/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

export function Breadcrumb() {
  // Derived from the location: the app uses the declarative router, so the
  // data-router-only useMatches hook is not available.
  const { pathname } = useLocation();
  const segments = pathname.split("/").filter(Boolean);

  const breadcrumbs: BreadcrumbItem[] = [
    { label: "Dashboard", href: "/dashboard" },
  ];
  segments.forEach((segment, index) => {
    breadcrumbs.push({
      label: titleize(segment),
      href: "/" + segments.slice(0, index + 1).join("/"),
    });
  });

  // Deduplicate
  const unique: BreadcrumbItem[] = [];
  breadcrumbs.forEach((b) => {
    if (!unique.find((u) => u.label === b.label)) unique.push(b);
  });

  return (
    <nav className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-4 border-b border-slate-200 mb-6">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {unique.map((item, index) => {
          const isLast = index === unique.length - 1;
          return (
            <React.Fragment key={item.label}>
              {index > 0 && <ChevronRight className="h-3 w-3 text-slate-400" />}
              {isLast || !item.href ? (
                <span className="text-slate-900 font-medium">{item.label}</span>
              ) : (
                <Link
                  to={item.href}
                  className="text-slate-500 hover:text-primary-600 transition-colors"
                >
                  {item.label}
                </Link>
              )}
            </React.Fragment>
          );
        })}
      </div>
      <div className="hidden md:block text-xs text-slate-400">
        {new Date().toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
      </div>
    </nav>
  );
}
