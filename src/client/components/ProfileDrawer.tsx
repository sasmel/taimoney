import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  Camera,
  Check,
  CheckSquare,
  LogOut,
  MessageCircle,
  Moon,
  Pencil,
  Settings,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { useTheme } from "@/contexts/ThemeContext";
import { type SettingsResponse } from "@/hooks/useAppQueries";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useToast } from "./ui/Toast";

interface ProfileDrawerProps {
  open: boolean;
  onClose: () => void;
  userName: string;
  userEmail: string;
  userImage: string | null;
  isFamilyActive: boolean;
  unreadNotifications: number;
  unreadMessages: number;
  pendingReceivedApprovals: number;
  onLogout: () => void;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

async function compressAvatarFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Não foi possível ler a imagem."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Arquivo de imagem inválido."));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Não foi possível processar a imagem."));
          return;
        }
        // Center-crop square
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function ProfileDrawer({
  open,
  onClose,
  userName,
  userEmail,
  userImage,
  isFamilyActive,
  unreadNotifications,
  unreadMessages,
  pendingReceivedApprovals,
  onLogout,
}: ProfileDrawerProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const toggleTheme = () => setTheme(resolvedTheme === "dark" ? "light" : "dark");
  const location = useLocation();
  const qc = useQueryClient();
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(userName);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [savingName, setSavingName] = useState(false);

  useEffect(() => {
    setNameDraft(userName);
  }, [userName]);

  useEffect(() => {
    if (!open) {
      setEditingName(false);
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const updateCachedUser = (patch: Partial<SettingsResponse["user"]>) => {
    qc.setQueryData<SettingsResponse>(["settings"], (prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        user: {
          ...prev.user,
          ...patch,
        },
      };
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Selecione um arquivo de imagem válido.");
      return;
    }

    setSavingPhoto(true);
    try {
      const dataUrl = await compressAvatarFile(file);
      updateCachedUser({ image: dataUrl });
      await apiFetch("/api/settings/profile", {
        method: "PATCH",
        body: JSON.stringify({ image: dataUrl }),
      });
      toast.success("Foto de perfil atualizada!");
      void qc.invalidateQueries({ queryKey: ["settings"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar foto.");
      void qc.invalidateQueries({ queryKey: ["settings"] });
    } finally {
      setSavingPhoto(false);
    }
  };

  const handleRemovePhoto = async () => {
    setSavingPhoto(true);
    try {
      updateCachedUser({ image: null });
      await apiFetch("/api/settings/profile", {
        method: "PATCH",
        body: JSON.stringify({ image: null }),
      });
      toast.success("Foto removida.");
      void qc.invalidateQueries({ queryKey: ["settings"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao remover foto.");
      void qc.invalidateQueries({ queryKey: ["settings"] });
    } finally {
      setSavingPhoto(false);
    }
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameDraft.trim();
    if (trimmed.length < 2) {
      toast.error("O nome deve ter pelo menos 2 caracteres.");
      return;
    }
    setSavingName(true);
    try {
      updateCachedUser({ name: trimmed });
      await apiFetch("/api/settings/profile", {
        method: "PATCH",
        body: JSON.stringify({ name: trimmed }),
      });
      setEditingName(false);
      toast.success("Nome atualizado!");
      void qc.invalidateQueries({ queryKey: ["settings"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar nome.");
      void qc.invalidateQueries({ queryKey: ["settings"] });
    } finally {
      setSavingName(false);
    }
  };

  const menuItems = [
    {
      to: "/notificacoes",
      label: "Notificações",
      icon: Bell,
      badge: unreadNotifications,
    },
    ...(isFamilyActive
      ? [
          {
            to: "/recadinhos",
            label: "Recadinhos",
            icon: MessageCircle,
            badge: unreadMessages,
          },
          {
            to: "/solicitacoes",
            label: "Solicitações",
            icon: CheckSquare,
            badge: pendingReceivedApprovals,
          },
        ]
      : []),
    {
      to: "/configuracoes",
      label: "Configurações",
      icon: Settings,
      badge: 0,
    },
  ];

  return (
    <div
      className="no-print fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Perfil do usuário"
    >
      <aside
        className="flex h-full w-full max-w-xs flex-col border-l border-[var(--color-border)] bg-[var(--color-surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho */}
        <div className="flex items-center justify-between border-b border-[var(--color-border)] px-5 py-4">
          <h2 className="font-display text-lg text-[var(--color-text)]">Perfil</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[var(--color-border)] p-1.5 text-[var(--color-text-muted)] hover:bg-[var(--color-pink-soft)] hover:text-[var(--color-text)] cursor-pointer transition-colors"
            aria-label="Fechar menu de perfil"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Foto e nome editáveis */}
        <div className="flex flex-col items-center gap-3 border-b border-[var(--color-border)] px-5 py-6">
          <div className="relative">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={savingPhoto}
              className="group relative flex h-22 w-22 items-center justify-center overflow-hidden rounded-full border-2 border-[var(--color-primary)] bg-[var(--color-pink-soft)] text-xl font-extrabold text-[var(--color-primary-strong)] shadow-sm cursor-pointer transition-transform hover:scale-[1.02]"
              title="Alterar foto de perfil"
            >
              {userImage ? (
                <img
                  src={userImage}
                  alt={userName}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span>{getInitials(userName)}</span>
              )}
              <span className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
                <Camera className="h-5 w-5 text-white" />
              </span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={savingPhoto}
              className="absolute right-0 bottom-0 flex h-7 w-7 items-center justify-center rounded-full border-2 border-[var(--color-surface)] bg-[var(--color-primary)] text-[var(--color-primary-ink)] shadow-sm cursor-pointer"
              aria-label="Trocar foto de perfil"
              title="Trocar foto"
            >
              <Camera className="h-3.5 w-3.5" />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileChange}
            />
          </div>

          {userImage && (
            <button
              type="button"
              onClick={handleRemovePhoto}
              disabled={savingPhoto}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--color-text-muted)] hover:text-[var(--color-danger)] cursor-pointer"
            >
              <Trash2 className="h-3 w-3" />
              Remover foto
            </button>
          )}

          {editingName ? (
            <form onSubmit={handleSaveName} className="flex w-full items-center gap-1.5">
              <input
                type="text"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                className="min-w-0 flex-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-1.5 text-center text-sm font-bold text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none"
                autoFocus
                disabled={savingName}
              />
              <button
                type="submit"
                disabled={savingName}
                className="rounded-xl bg-[var(--color-primary)] p-2 text-[var(--color-primary-ink)] cursor-pointer"
                aria-label="Salvar nome"
              >
                <Check className="h-4 w-4" />
              </button>
            </form>
          ) : (
            <div className="flex flex-col items-center gap-0.5 text-center">
              <button
                type="button"
                onClick={() => setEditingName(true)}
                className="inline-flex items-center gap-1.5 rounded-xl px-2 py-0.5 text-base font-extrabold text-[var(--color-text)] hover:bg-[var(--color-pink-soft)] cursor-pointer transition-colors"
                title="Editar nome"
              >
                <span>{userName || "Usuário"}</span>
                <Pencil className="h-3.5 w-3.5 text-[var(--color-text-muted)]" />
              </button>
              <p className="text-xs text-[var(--color-text-muted)]">{userEmail}</p>
            </div>
          )}
        </div>

        {/* Menu de ações do usuário */}
        <nav className="flex-1 space-y-1.5 overflow-y-auto p-4" aria-label="Menu do usuário">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={onClose}
                className={cn(
                  "flex items-center justify-between rounded-2xl px-4 py-3 text-sm font-bold transition-colors",
                  isActive
                    ? "bg-[var(--color-primary)] text-[var(--color-primary-ink)]"
                    : "bg-[var(--color-surface-subtle)] text-[var(--color-text)] hover:bg-[var(--color-pink-soft)]",
                )}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={cn(
                      "h-4 w-4",
                      isActive
                        ? "text-[var(--color-primary-ink)]"
                        : "text-[var(--color-primary)]",
                    )}
                  />
                  <span>{item.label}</span>
                </span>
                {item.badge > 0 && (
                  <span className="rounded-full bg-[var(--color-secondary)] px-2 py-0.5 text-[11px] font-extrabold text-[#352630]">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}

          <button
            type="button"
            onClick={toggleTheme}
            className="flex w-full items-center justify-between rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-subtle)] px-4 py-3 text-sm font-bold text-[var(--color-text)] hover:border-[var(--color-primary)] cursor-pointer transition-colors"
          >
            <span className="flex items-center gap-3">
              {resolvedTheme === "dark" ? (
                <Sun className="h-4 w-4 text-[var(--color-secondary)]" />
              ) : (
                <Moon className="h-4 w-4 text-[var(--color-primary)]" />
              )}
              <span>{resolvedTheme === "dark" ? "Tema claro" : "Tema escuro"}</span>
            </span>
          </button>
        </nav>

        {/* Rodapé: Sair */}
        <div className="border-t border-[var(--color-border)] p-4">
          <button
            type="button"
            onClick={() => {
              onClose();
              onLogout();
            }}
            className="flex w-full items-center gap-2.5 rounded-2xl px-4 py-2.5 text-sm font-bold text-[var(--color-danger)] hover:bg-[var(--color-pink-soft)] cursor-pointer transition-colors"
          >
            <LogOut className="h-4 w-4" />
            <span>Sair da conta</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
