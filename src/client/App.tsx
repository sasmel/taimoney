import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppLayout } from "@/components/AppLayout";
import { ToastProvider } from "@/components/ui/Toast";
import { MonthProvider } from "@/contexts/MonthContext";
import { PanelProvider } from "@/contexts/PanelContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { useSession } from "@/lib/auth-client";
import { AdminPage } from "@/pages/AdminPage";
import { ApprovalsPage } from "@/pages/ApprovalsPage";
import { BillingsPage } from "@/pages/BillingsPage";
import { CardsPage } from "@/pages/CardsPage";
import { CashExpensesPage } from "@/pages/CashExpensesPage";
import { ChatPage } from "@/pages/ChatPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { FamilyPage } from "@/pages/FamilyPage";
import { IncomesPage } from "@/pages/IncomesPage";
import { InvoicesPage } from "@/pages/InvoicesPage";
import { NotificationsPage } from "@/pages/NotificationsPage";
import { PixLoansPage } from "@/pages/PixLoansPage";
import { PublicPixPayPage } from "@/pages/PublicPixPayPage";
import { ReportsPage } from "@/pages/ReportsPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { AcceptInvitePage } from "@/pages/auth/AcceptInvitePage";
import { ForgotPasswordPage } from "@/pages/auth/ForgotPasswordPage";
import { LoginPage } from "@/pages/auth/LoginPage";
import { PrivacyPage } from "@/pages/auth/PrivacyPage";
import { ResetPasswordPage } from "@/pages/auth/ResetPasswordPage";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      retry: 1,
    },
  },
});

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { data: session, isPending } = useSession();

  if (isPending) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--color-background)]">
        <div className="flex flex-col items-center gap-3">
          <img
            src="/branding/taimoney-symbol.svg"
            alt="Taimoney"
            className="h-16 w-auto animate-pulse"
          />
          <p className="text-xs font-bold text-[var(--color-text-muted)]">
            Carregando Taimoney...
          </p>
        </div>
      </div>
    );
  }

  if (!session?.user) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

function PublicOnlyRoute({ children }: { children: React.ReactNode }) {
  const { data: session, isPending } = useSession();
  if (isPending) return null;
  if (session?.user) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <MonthProvider>
          <PanelProvider>
            <ToastProvider>
              <BrowserRouter>
                <Routes>
                  <Route
                    path="/login"
                    element={
                      <PublicOnlyRoute>
                        <LoginPage />
                      </PublicOnlyRoute>
                    }
                  />
                  <Route
                    path="/cadastro"
                    element={<AcceptInvitePage mode="platform" />}
                  />
                  <Route
                    path="/convite"
                    element={<AcceptInvitePage mode="platform" />}
                  />
                  <Route
                    path="/convite-familia"
                    element={<AcceptInvitePage mode="family" />}
                  />
                  <Route path="/recuperar-senha" element={<ForgotPasswordPage />} />
                  <Route path="/redefinir-senha" element={<ResetPasswordPage />} />
                  <Route path="/privacidade" element={<PrivacyPage />} />
                  <Route path="/pagar" element={<PublicPixPayPage />} />

                  <Route
                    element={
                      <ProtectedRoute>
                        <AppLayout />
                      </ProtectedRoute>
                    }
                  >
                    <Route path="/" element={<DashboardPage />} />
                    <Route path="/receitas" element={<IncomesPage />} />
                    <Route path="/despesas" element={<CashExpensesPage />} />
                    <Route path="/cartoes" element={<CardsPage />} />
                    <Route path="/faturas" element={<InvoicesPage />} />
                    <Route path="/pix-emprestados" element={<PixLoansPage />} />
                    <Route path="/cobrancas" element={<BillingsPage />} />
                    <Route path="/relatorios" element={<ReportsPage />} />
                    <Route path="/familia" element={<FamilyPage />} />
                    <Route path="/solicitacoes" element={<ApprovalsPage />} />
                    <Route path="/recadinhos" element={<ChatPage />} />
                    <Route path="/notificacoes" element={<NotificationsPage />} />
                    <Route path="/configuracoes" element={<SettingsPage />} />
                    <Route path="/admin" element={<AdminPage />} />
                  </Route>

                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </BrowserRouter>
            </ToastProvider>
          </PanelProvider>
        </MonthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
