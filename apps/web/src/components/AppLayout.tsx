import {
  Armchair,
  BarChart3,
  Coffee,
  LayoutDashboard,
  LogOut,
  Menu as MenuIcon,
  ReceiptText,
  Settings,
  Users,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import type { Role } from "@cafe/shared";
import { useSettings } from "@/hooks/useSettings";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";

interface NavItem {
  to: string;
  labelKey: string;
  icon: ReactNode;
  roles?: Role[];
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: "/", labelKey: "nav.dashboard", icon: <LayoutDashboard />, end: true },
  { to: "/rooms", labelKey: "nav.roomsPos", icon: <Armchair /> },
  { to: "/invoices", labelKey: "nav.invoices", icon: <ReceiptText /> },
  { to: "/menu", labelKey: "nav.menu", icon: <UtensilsCrossed /> },
  { to: "/reports", labelKey: "nav.reports", icon: <BarChart3 />, roles: ["ADMIN", "MANAGER"] },
  { to: "/users", labelKey: "nav.users", icon: <Users />, roles: ["ADMIN"] },
  { to: "/settings", labelKey: "nav.settings", icon: <Settings /> },
];

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth();
  const { settings } = useSettings();
  const navigate = useNavigate();
  const { t } = useTranslation();

  const handleLogout = async () => {
    try {
      await logout();
    } catch {
      // even if the API call fails, clear local state and leave
    } finally {
      // Full navigation: resets every cached query and the React tree,
      // so no stale session state can bounce the user back from /login.
      window.location.assign("/login");
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-5 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <Coffee className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-white">{settings.cafeName}</p>
          <p className="text-xs text-sidebar-foreground/60">{t("common.appTagline")}</p>
        </div>
      </div>
      <Separator className="bg-white/10" />
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {NAV_ITEMS.filter((item) => !item.roles || (user && item.roles.includes(user.role))).map(
          (item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  "relative flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors [&_svg]:h-4 [&_svg]:w-4",
                  isActive
                    ? "bg-white/5 font-semibold text-white before:absolute before:-start-2.5 before:top-[15%] before:h-[70%] before:w-1 before:rounded-full before:bg-primary"
                    : "text-sidebar-foreground/80 hover:bg-white/5 hover:text-white"
                )
              }
            >
              {item.icon}
              {t(item.labelKey)}
            </NavLink>
          )
        )}
      </nav>
      <Separator className="bg-white/10" />
      <div className="px-4 pt-3">
        <LanguageSwitcher dark />
      </div>
      <div className="flex items-center gap-3 px-4 py-4">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm font-semibold text-white">
          {user?.name?.charAt(0).toUpperCase() ?? "?"}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-white">{user?.name}</p>
          <Badge variant="outline" className="mt-0.5 border-white/20 text-[10px] text-sidebar-foreground/80">
            {user?.role ? t(`role.${user.role}`) : ""}
          </Badge>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="text-sidebar-foreground/70 hover:bg-white/10 hover:text-white"
          onClick={handleLogout}
          title={t("common.logout")}
        >
          <LogOut />
        </Button>
      </div>
    </div>
  );
}

export function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex h-screen overflow-hidden">
      {/* Desktop sidebar */}
      <aside className="hidden w-60 shrink-0 bg-sidebar text-sidebar-foreground md:block">
        <SidebarContent />
      </aside>

      {/* Mobile sidebar overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setMobileOpen(false)} />
          <aside className="absolute start-0 top-0 h-full w-64 bg-sidebar text-sidebar-foreground shadow-xl">
            <div className="absolute end-2 top-2">
              <Button
                variant="ghost"
                size="icon"
                className="text-sidebar-foreground hover:bg-white/10"
                onClick={() => setMobileOpen(false)}
              >
                <X />
              </Button>
            </div>
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <div className="flex items-center gap-2 border-b bg-card px-4 py-2.5 md:hidden">
          <Button variant="ghost" size="icon" onClick={() => setMobileOpen(true)}>
            <MenuIcon />
          </Button>
          <MobileTitle />
        </div>
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-7xl p-4 md:p-6">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}

function MobileTitle() {
  const { settings } = useSettings();
  return <p className="truncate text-sm font-semibold">{settings.cafeName}</p>;
}
