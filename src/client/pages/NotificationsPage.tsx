import { Bell, CheckCheck } from "lucide-react";
import { formatDateBR } from "@shared/finance/dates";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/Toast";
import { useInvalidateFinance, useNotificationsQuery } from "@/hooks/useAppQueries";
import { apiFetch } from "@/lib/api";

export function NotificationsPage() {
  const toast = useToast();
  const invalidate = useInvalidateFinance();
  const { data, isLoading } = useNotificationsQuery();

  const items = data?.items || [];
  const unreadCount = data?.unreadCount || 0;

  const markRead = async (id: string) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: "PATCH" });
    invalidate();
  };

  const markAllRead = async () => {
    await apiFetch("/api/notifications/read-all", { method: "POST" });
    toast.success("Todas as notificações marcadas como lidas.");
    invalidate();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl text-[var(--color-text)]">Notificações</h2>
          <p className="text-xs text-[var(--color-text-muted)]">
            Acompanhe convites familiares, solicitações de aprovação e novos recadinhos.
          </p>
        </div>

        {unreadCount > 0 && (
          <Button size="sm" variant="secondary" onClick={markAllRead}>
            <CheckCheck className="h-4 w-4" />
            Marcar todas como lidas ({unreadCount})
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="h-40 animate-pulse rounded-3xl bg-[var(--color-pink-soft)]" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="Nenhuma notificação por enquanto"
          description="Quando você receber um convite familiar, solicitação de aprovação ou recadinho, ele aparecerá aqui."
        />
      ) : (
        <div className="space-y-2.5">
          {items.map((n) => (
            <Card
              key={n.id}
              tone={!n.readAt ? "pink" : "default"}
              className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-[var(--color-text)]">{n.title}</span>
                  {!n.readAt && <Badge variant="pink">Nova</Badge>}
                </div>
                <p className="text-xs text-[var(--color-text)]">{n.body}</p>
                <p className="text-[11px] text-[var(--color-text-muted)]">
                  {formatDateBR(n.createdAt.slice(0, 10))} ·{" "}
                  {new Date(n.createdAt).toLocaleTimeString("pt-BR", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </p>
              </div>
              {!n.readAt && (
                <Button size="sm" variant="outline" onClick={() => markRead(n.id)}>
                  Marcar como lida
                </Button>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
