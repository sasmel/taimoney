import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowDownUp,
  BarChart3,
  Bell,
  CheckSquare,
  CreditCard,
  LayoutDashboard,
  LogOut,
  MessageCircleHeart,
  Moon,
  Plus,
  Settings,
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
import { getInitials, ProfileDrawer } from "./ProfileDrawer";
import { PWAUpdatePrompt } from "./PWAUpdatePrompt";
import { Button } from "./ui/Button";

const BASE_NAV = [
  { to: "/", label: "Resumo", icon: LayoutDashboard },
  { to: "/despesas", label: "Débito ou Pix", icon: ArrowDownUp },
  { to: "/cartoes", label: "Cartões", icon: CreditCard },
  { to: "/receitas", label: "Receitas", icon: TrendingUp },
  { to: "/relatorios", label: "Relatórios", icon: BarChart3 },
];

const MOBILE_NAV = [
  { to: "/", label: "Resumo", icon: LayoutDashboard },
  { to: "/despesas", label: "Débito/Pix", icon: ArrowDownUp },
  { to: "/cartoes", label: "Cartões", icon: CreditCard },
  { to: "/receitas", label: "Receitas", icon: TrendingUp },
  { to: "/relatorios", label: "Relatórios", icon: BarChart3 },
];

export function AppLayout() {
  const { data: session } = useSession();
  const { resolvedTheme, setTheme } = useTheme();
  const { setTimezone } = useMonth();
  const { setPanel } = usePanel();
  const { data: settingsData } = useSettingsQuery();
  const { data: familyData } = useFamilyQuery();
  const { data: notifData } = useNotificationsQuery();

  const [profileOpen, setProfileOpen] = useState(false);

  const isFamilyActive = familyData?.state === "ACTIVE";
  const userName = settingsData?.user?.name || session?.user?.name || "Usuário";
  const userEmail = settingsData?.user?.email || session?.user?.email || "";
  const userImage = settingsData?.user?.image ?? session?.user?.image ?? null;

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
  const profileBadgeCount = unreadNotifications + (isFamilyActive ? unreadMessages : 0);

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
  ];

  const currentNav =
    navItems.find((item) => item.to === location.pathname) ||
    (location.pathname === "/faturas"
      ? { label: "Faturas" }
      : location.pathname === "/familia"
        ? { label: "Família" }
        : location.pathname === "/cobrancas"
          ? { label: "Cobranças" }
          : location.pathname === "/pix-emprestados"
            ? { label: "Pix Emprestados" }
            : location.pathname === "/admin"
              ? { label: "Administração" }
              : undefined);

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
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--color-pink-soft)] px-3 py-2.5">
              <button
                type="button"
                onClick={() => setProfileOpen(true)}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                title="Abrir perfil"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--color-primary)]/40 bg-[var(--color-surface)] text-xs font-extrabold text-[var(--color-primary-strong)]">
                  {userImage ? (
                    <img src={userImage} alt={userName} className="h-full w-full object-cover" />
                  ) : (
                    getInitials(userName)
                  )}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-[var(--color-text)]">
                    {userName}
                  </p>
                  <p className="truncate text-[11px] text-[var(--color-text-muted)]">
                    {userEmail}
                  </p>
                </div>
              </button>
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
            <div className="flex w-full items-center justify-between gap-2.5 md:w-auto">
              <div className="flex items-center gap-2.5">
                <BrandLogo variant="symbol" className="h-9 md:hidden" />
                <div>
                  <h1 className="font-display text-xl text-[var(--color-text)] md:text-2xl">
                    {currentNav?.label || "Taimoney"}
                  </h1>
                </div>
              </div>

              <div className="flex items-center gap-2 md:hidden">
                <button
                  type="button"
                  onClick={() => setProfileOpen(true)}
                  className="relative flex h-9 w-9 items-center justify-center rounded-full border-2 border-[var(--color-primary)]/60 bg-[var(--color-pink-soft)] text-xs font-extrabold text-[var(--color-primary-strong)] cursor-pointer transition-transform active:scale-95"
                  aria-label="Abrir perfil do usuário"
                >
                  <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full">
                    {userImage ? (
                      <img src={userImage} alt={userName} className="h-full w-full object-cover" />
                    ) : (
                      getInitials(userName)
                    )}
                  </span>
                  {profileBadgeCount > 0 && (
                    <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--color-secondary)] px-1 text-[10px] font-extrabold text-[#352630] shadow-xs">
                      {profileBadgeCount}
                    </span>
                  )}
                </button>
              </div>
            </div>

            <div className="flex w-full items-center justify-between gap-2 md:w-auto md:justify-end">
              <MonthNavigator />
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
                onClick={() => setProfileOpen(true)}
                className="relative hidden h-9 w-9 items-center justify-center rounded-full border-2 border-[var(--color-primary)]/60 bg-[var(--color-pink-soft)] text-xs font-extrabold text-[var(--color-primary-strong)] cursor-pointer transition-transform hover:scale-105 md:inline-flex"
                aria-label="Abrir perfil do usuário"
                title="Perfil"
              >
                <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full">
                  {userImage ? (
                    <img src={userImage} alt={userName} className="h-full w-full object-cover" />
                  ) : (
                    getInitials(userName)
                  )}
                </span>
                {profileBadgeCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--color-secondary)] px-1 text-[10px] font-extrabold text-[#352630] shadow-xs">
                    {profileBadgeCount}
                  </span>
                )}
              </button>
            </div>
          </header>

          {/* Mini chip de Solicitações no mobile (quando família ativa) */}
          {isFamilyActive && (
            <div className="no-print flex items-center gap-2 overflow-x-auto px-4 pt-2.5 pb-1 md:hidden">
              <NavLink
                to="/solicitacoes"
                className={({ isActive }) =>
                  cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs transition-colors",
                    isActive
                      ? "border-[var(--color-primary)]/40 bg-[var(--color-pink-soft)] font-bold text-[var(--color-primary-strong)]"
                      : "border-[var(--color-border)] bg-transparent font-semibold text-[var(--color-text-muted)] hover:text-[var(--color-text)]",
                  )
                }
              >
                <span>Solicitações</span>
                {pendingReceivedApprovals > 0 && (
                  <span className="text-[11px] opacity-90">{pendingReceivedApprovals}</span>
                )}
              </NavLink>
            </div>
          )}

          <main className="mx-auto w-full max-w-7xl flex-1 p-4 md:p-6">
            <PanelBanner />
            <Outlet />
          </main>
        </div>
      </div>

      {/* Aba lateral de Perfil do Usuário */}
      <ProfileDrawer
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        userName={userName}
        userEmail={userEmail}
        userImage={userImage}
        isFamilyActive={isFamilyActive}
        unreadNotifications={unreadNotifications}
        unreadMessages={unreadMessages}
        pendingReceivedApprovals={pendingReceivedApprovals}
        onLogout={handleLogout}
      />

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
