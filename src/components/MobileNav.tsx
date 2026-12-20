import { Disc3, Download, Home, Search, Settings } from "lucide-react";
import { NavLink } from "react-router-dom";

const items = [
  { to: "/", label: "Home", icon: Home, end: true },
  { to: "/search", label: "Search", icon: Search },
  { to: "/downloads", label: "Downloads", icon: Download },
  { to: "/library", label: "Library", icon: Disc3 },
  { to: "/settings", label: "Settings", icon: Settings },
];

export default function MobileNav() {
  return (
    <nav className="grid h-[calc(4rem+env(safe-area-inset-bottom,0px))] shrink-0 grid-cols-5 border-t border-border bg-panel/95 px-1 pb-[env(safe-area-inset-bottom)] md:hidden">
      {items.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            `flex min-w-0 flex-col items-center justify-center gap-1 text-[10px] font-medium ${
              isActive ? "text-text-primary" : "text-text-subtle"
            }`
          }
        >
          <Icon className="h-5 w-5" />
          <span className="truncate">{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
