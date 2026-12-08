import React, { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { MessageCircleHeart, Send } from "lucide-react";
import { formatDateBR } from "@shared/finance/dates";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/Toast";
import {
  type FamilyMessagesResponse,
  useFamilyMessagesQuery,
  useFamilyQuery,
  useInvalidateFinance,
} from "@/hooks/useAppQueries";
import { apiFetch } from "@/lib/api";

export function ChatPage() {
  const toast = useToast();
  const qc = useQueryClient();
  const invalidate = useInvalidateFinance();
  const { data: familyData } = useFamilyQuery();
  const isFamilyActive = familyData?.state === "ACTIVE";
  const { data, isLoading } = useFamilyMessagesQuery(isFamilyActive);

  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isFamilyActive || !data) return;
    if (data.unreadCount > 0) {
      qc.setQueryData<FamilyMessagesResponse>(["family-messages"], (prev) =>
        prev ? { ...prev, unreadCount: 0 } : prev,
      );
      apiFetch("/api/family/messages/read", { method: "POST" })
        .then(() => invalidate(["notifications"]))
        .catch(() => {});
    }
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [isFamilyActive, data?.items.length, data?.unreadCount]);

  if (!isFamilyActive) {
    return (
      <EmptyState
        icon={MessageCircleHeart}
        title="Recadinhos indisponível"
        description="O chat privado fica disponível apenas quando o Modo Família está ativo."
      />
    );
  }

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;

    const tempId = `temp-${Date.now()}`;
    const optimisticItem: FamilyMessagesResponse["items"][number] = {
      id: tempId,
      familyId: data?.familyId || familyData?.family?.id || "",
      senderUserId: "me",
      senderName: "Você",
      isMine: true,
      message: trimmed,
      createdAt: new Date().toISOString(),
    };

    setText("");
    setSending(true);
    qc.setQueryData<FamilyMessagesResponse>(["family-messages"], (prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: [...prev.items, optimisticItem],
      };
    });
    setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth" }), 0);

    try {
      const res = await apiFetch<{ item: FamilyMessagesResponse["items"][number] }>(
        "/api/family/messages",
        {
          method: "POST",
          body: JSON.stringify({ message: trimmed }),
        },
      );
      qc.setQueryData<FamilyMessagesResponse>(["family-messages"], (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          items: prev.items.map((m) => (m.id === tempId ? res.item : m)),
        };
      });
    } catch (err) {
      qc.setQueryData<FamilyMessagesResponse>(["family-messages"], (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          items: prev.items.filter((m) => m.id !== tempId),
        };
      });
      setText(trimmed);
      toast.error(err instanceof Error ? err.message : "Erro ao enviar mensagem.");
    } finally {
      setSending(false);
    }
  };

  const partnerName = data?.partner?.name || familyData?.partner?.name || "Parceiro(a)";
  const messages = data?.items || [];

  return (
    <div className="flex h-[calc(100vh-11rem)] flex-col gap-3 md:h-[calc(100vh-8.5rem)]">
      {/* Cabeçalho do chat */}
      <Card tone="pink" className="flex items-center justify-between p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--color-secondary)] text-[#352630]">
            <MessageCircleHeart className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-lg text-[var(--color-text)]">
              Recadinhos com {partnerName}
            </h2>
            <p className="text-[11px] text-[var(--color-text-muted)]">
              Conversa privada exclusiva da sua família
            </p>
          </div>
        </div>
        <Badge variant="lime">Privado</Badge>
      </Card>

      {/* Histórico */}
      <Card className="flex-1 overflow-y-auto p-4 space-y-3">
        {isLoading ? (
          <div className="py-12 text-center text-xs text-[var(--color-text-muted)]">
            Carregando mensagens...
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center py-8">
            <MessageCircleHeart className="mb-2 h-8 w-8 text-[var(--color-primary)]" />
            <p className="font-display text-base text-[var(--color-text)]">
              Nenhum recadinho ainda!
            </p>
            <p className="mt-1 max-w-xs text-xs text-[var(--color-text-muted)]">
              Envie um lembrete amigável, avise sobre uma despesa ou combine metas com{" "}
              {partnerName}.
            </p>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.isMine ? "items-end" : "items-start"}`}
            >
              <span className="mb-1 px-1 text-[10px] font-bold text-[var(--color-text-muted)]">
                {m.senderName} · {formatDateBR(m.createdAt.slice(0, 10))}{" "}
                {new Date(m.createdAt).toLocaleTimeString("pt-BR", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
              <div
                className={`max-w-[82%] rounded-3xl px-4 py-2.5 text-sm shadow-xs ${
                  m.isMine
                    ? "bg-[var(--color-primary)] text-[var(--color-primary-ink)] font-semibold rounded-br-md"
                    : "border border-[#cfe35b] bg-[var(--color-lime-soft)] text-[var(--color-text)] font-medium rounded-bl-md dark:border-[#6a7f1f]"
                }`}
              >
                {m.message}
              </div>
            </div>
          ))
        )}
        <div ref={endRef} />
      </Card>

      {/* Campo de envio */}
      <form onSubmit={handleSend} className="flex items-center gap-2">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={`Escreva um recadinho para ${partnerName}...`}
          maxLength={1500}
          className="h-12 flex-1 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 text-sm text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-3 focus:ring-[var(--color-primary)]/20"
        />
        <Button type="submit" size="lg" disabled={sending || !text.trim()} aria-label="Enviar">
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">Enviar</span>
        </Button>
      </form>
    </div>
  );
}
