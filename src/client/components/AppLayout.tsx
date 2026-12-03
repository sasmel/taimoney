import { useEffect } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowDownUp,
  BarChart3,
  Bell,
  CheckSquare,
  CreditCard,
  FileText,
  HandCoins,
  HeartHandshake,
  LayoutDashboard,
  LogOut,
  MessageCircleHeart,
  Moon,
  Plus,
  Settings,
  ShieldCheck,
  Sun,
  TrendingUp,
} from "lucide-react";
import { useTheme } from "@/contexts/ThemeContext";
import { useMonth } from "@/contexts/MonthContext";
import { usePanel } from "@/contexts/PanelContext";
import {
  useApprovalsQuery,
  useFamilyMessagesQuery,
  useFamilyQuery,
  useNotificationsQuery,
  useSettingsQuery,
} from "@/hooks/useAppQueries";
import { signOut, useSession } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { BrandLogo } from "./BrandLogo";
import { MonthNavigator } from "./MonthNavigator";
import { PanelBanner } from "./PanelBanner";
import { PWAUpdatePrompt } from "./PWAUpdatePrompt";
import { Button } from "./ui/Button";

const BASE_NAV = [
  { to: "/", label: "Resumo", icon: LayoutDashboard },
  { to: "/receitas", label: "Receitas", icon: TrendingUp },
  { to: "/despesas", label: "Débito e Pix", icon: ArrowDownUp },
  { to: "/cartoes", label: "Cartões", icon: CreditCard },
  { to: "/faturas", label: "Faturas", icon: FileText },
  { to: "/pix-emprestados", label: "Pix Emprestados", icon: HandCoins },
  { to: "/relatorios", label: "Relatórios", icon: BarChart3 },
  { to: "/familia", label: "Família", icon: HeartHandshake },
];

const MOBILE_NAV = [
  { to: "/", label: "Resumo", icon: LayoutDashboard },
  { to: "/despesas", label: "Débito/Pix", icon: ArrowDownUp },
  { to: "/cartoes", label: "Cartões", icon: CreditCard },
  { to: "/familia", label: "Família", icon: HeartHandshake },
  { to: "/configuracoes", label: "Mais", icon: Settings },
];

export function AppLayout() {
  const { data: session } = useSession();
  const { resolvedTheme, setTheme } = useTheme();
  const { setTimezone } = useMonth();
  const { setPanel } = usePanel();
  const { data: settingsData } = useSettingsQuery();
  const { data: familyData } = useFamilyQuery();
  const { data: notifData } = useNotificationsQuery();

  const isFamilyActive = familyData?.state === "ACTIVE";
  const isAdmin = settingsData?.user?.platformRole === "ADMIN";

  const { data: approvalsData } = useApprovalsQuery(isFamilyActive);
  const { data: messagesData } = useFamilyMessagesQuery(isFamilyActive);

  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (settingsData?.settings?.timezone) {
      setTimezone(settingsData.settings.timezone);
    }
  }, [settingsData?.settings?.timezone, setTimezone]);

  useEffect(() => {
    if (familyData && familyData.state !== "ACTIVE") {
      setPanel("me");
    }
  }, [familyData?.state, setPanel]);

  const handleLogout = async () => {
    await signOut();
    navigate("/login");
  };

  const toggleTheme = () => {
    setTheme(resolvedTheme === "dark" ? "light" : "dark");
  };

  const unreadNotifications = notifData?.unreadCount || 0;
  const pendingReceivedApprovals = (approvalsData?.items || []).filter(
    (a) => a.direction === "received" && a.status === "PENDING",
  ).length;
  const unreadMessages = messagesData?.unreadCount || 0;

  const navItems = [
    ...BASE_NAV,
    ...(isFamilyActive
      ? [
          {
            to: "/solicitacoes",
            label: "Solicitações",
            icon: CheckSquare,
            badge: pendingReceivedApprovals,
          },
          {
            to: "/recadinhos",
            label: "Recadinhos",
            icon: MessageCircleHeart,
            badge: unreadMessages,
          },
        ]
      : []),
    { to: "/notificacoes", label: "Notificações", icon: Bell, badge: unreadNotifications },
    { to: "/configuracoes", label: "Configurações", icon: Settings },
    ...(isAdmin ? [{ to: "/admin", label: "Administração", icon: ShieldCheck }] : []),
  ];

  const currentNav = navItems.find((item) => item.to === location.pathname);

  return (
    <div className="min-h-screen bg-[var(--color-background)] text-[var(--color-text)]">
      <PWAUpdatePrompt />

      <div className="flex min-h-screen">
        {/* Sidebar Desktop */}
        <aside className="no-print hidden w-64 shrink-0 flex-col border-r border-[var(--color-border)] bg-[var(--color-surface)] md:flex">
          <div className="flex h-18 items-center border-b border-[var(--color-border)] px-4">
            <BrandLogo variant="compact" className="h-11" />
          </div>

          <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="Navegação principal">
            {navItems.map((item) => {
              const Icon = item.icon;
              const badgeCount = "badge" in item ? item.badge : 0;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === "/"}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center justify-between rounded-2xl px-3.5 py-2.5 text-sm font-bold transition-all duration-150",
                      isActive
                        ? "bg-[var(--color-primary)] text-[var(--color-primary-ink)] shadow-[0_2px_0_0_rgba(184,13,87,0.2)]"
                        : "text-[var(--color-text-muted)] hover:bg-[var(--color-pink-soft)] hover:text-[var(--color-text)]",
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span className="flex items-center gap-3">
                        <Icon
                          className={cn(
                            "h-4 w-4 shrink-0",
                            isActive
                              ? "text-[var(--color-primary-ink)]"
                              : "text-[var(--color-primary)]",
                          )}
                        />
                        <span>{item.label}</span>
                      </span>
                      {badgeCount ? (
                        <span className="rounded-full bg-[var(--color-secondary)] px-2 py-0.5 text-[10px] font-extrabold text-[#352630]">
                          {badgeCount}
                        </span>
                      ) : null}
                    </>
                  )}
                </NavLink>
              );
            })}
          </nav>

          <div className="border-t border-[var(--color-border)] p-3 space-y-2">
            <div className="flex items-center justify-between rounded-2xl bg-[var(--color-pink-soft)] px-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[var(--color-text)]">
                  {session?.user?.name || "Usuário"}
                </p>
                <p className="truncate text-[11px] text-[var(--color-text-muted)]">
                  {session?.user?.email}
                </p>
              </div>
              <button
                type="button"
                onClick={toggleTheme}
                className="rounded-xl bg-[var(--color-surface)] p-1.5 text-[var(--color-text)] border border-[var(--color-border)] hover:border-[var(--color-primary)] cursor-pointer transition-colors"
                aria-label="Alternar tema claro/escuro"
                title="Alternar tema"
              >
                {resolvedTheme === "dark" ? (
                  <Sun className="h-4 w-4 text-[var(--color-secondary)]" />
                ) : (
                  <Moon className="h-4 w-4 text-[var(--color-primary)]" />
                )}
              </button>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="w-full justify-start"
              onClick={handleLogout}
            >
              <LogOut className="h-4 w-4" />
              Sair da conta
            </Button>
          </div>
        </aside>

        {/* Área Principal */}
        <div className="flex min-w-0 flex-1 flex-col pb-20 md:pb-0">
          {/* Header Superior */}
          <header className="no-print sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] bg-[var(--color-surface)]/95 px-4 py-3 backdrop-blur-xs md:px-6">
            <div className="flex items-center gap-2.5">
              <BrandLogo variant="symbol" className="h-9 md:hidden" />
              <div>
                <h1 className="font-display text-xl text-[var(--color-text)] md:text-2xl">
                  {currentNav?.label || "Taimoney"}
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <MonthNavigator />
              <Link
                to="/notificacoes"
                className="relative rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-2 text-[var(--color-text)] hover:bg-[var(--color-pink-soft)]"
                aria-label="Notificações"
              >
                <Bell className="h-4 w-4 text-[var(--color-primary)]" />
                {unreadNotifications > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--color-secondary)] px-1 text-[10px] font-extrabold text-[#352630]">
                    {unreadNotifications}
                  </span>
                )}
              </Link>
              <Button
                size="sm"
                className="hidden sm:inline-flex"
                onClick={() => navigate("/despesas?novo=1")}
              >
                <Plus className="h-4 w-4" />
                Nova despesa
              </Button>
              <button
                type="button"
                onClick={toggleTheme}
                className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-2 text-[var(--color-text)] hover:bg-[var(--color-pink-soft)] md:hidden cursor-pointer"
                aria-label="Alternar tema"
              >
                {resolvedTheme === "dark" ? (
                  <Sun className="h-4 w-4 text-[var(--color-secondary)]" />
                ) : (
                  <Moon className="h-4 w-4 text-[var(--color-primary)]" />
                )}
              </button>
            </div>
          </header>

          {/* Atalhos secundários no mobile */}
          <div className="no-print flex items-center gap-1.5 overflow-x-auto border-b border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 md:hidden">
            {[
              { to: "/receitas", label: "Receitas" },
              { to: "/faturas", label: "Faturas" },
              { to: "/pix-emprestados", label: "Pix Emprestados" },
              { to: "/relatorios", label: "Relatórios" },
              ...(isFamilyActive
                ? [
                    {
                      to: "/solicitacoes",
                      label: `Solicitações${pendingReceivedApprovals ? ` (${pendingReceivedApprovals})` : ""}`,
                    },
                    {
                      to: "/recadinhos",
                      label: `Recadinhos${unreadMessages ? ` (${unreadMessages})` : ""}`,
                    },
                  ]
                : []),
              ...(isAdmin ? [{ to: "/admin", label: "Admin" }] : []),
            ].map((sub) => (
              <NavLink
                key={sub.to}
                to={sub.to}
                className={({ isActive }) =>
                  cn(
                    "shrink-0 rounded-full px-3.5 py-1 text-xs font-bold transition-colors",
                    isActive
                      ? "bg-[var(--color-secondary)] text-[#352630] border border-[#cfe35b]"
                      : "bg-[var(--color-pink-soft)] text-[var(--color-text-muted)]",
                  )
                }
              >
                {sub.label}
              </NavLink>
            ))}
          </div>

          <main className="mx-auto w-full max-w-7xl flex-1 p-4 md:p-6">
            <PanelBanner />
            <Outlet />
          </main>
        </div>
      </div>

      {/* Navegação Inferior Mobile */}
      <nav
        className="no-print fixed right-0 bottom-0 left-0 z-40 grid grid-cols-5 border-t border-[var(--color-border)] bg-[var(--color-surface)]/95 pb-safe backdrop-blur-xs md:hidden"
        aria-label="Navegação inferior"
      >
        {MOBILE_NAV.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              className={({ isActive }) =>
                cn(
                  "flex flex-col items-center justify-center gap-1 py-2 text-[11px] font-bold transition-colors",
                  isActive
                    ? "text-[var(--color-primary-strong)]"
                    : "text-[var(--color-text-muted)]",
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={cn(
                      "flex h-7 w-11 items-center justify-center rounded-full transition-colors",
                      isActive ? "bg-[var(--color-primary)] text-[var(--color-primary-ink)]" : "",
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="truncate">{item.label}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
