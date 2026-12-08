import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Download, LogOut, Plus, Shield, Tag, Trash2, Users } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import { useMonth } from "@/contexts/MonthContext";
import { type ThemeMode, useTheme } from "@/contexts/ThemeContext";
import { useInvalidateFinance, useSettingsQuery } from "@/hooks/useAppQueries";
import { apiFetch } from "@/lib/api";
import { signOut } from "@/lib/auth-client";
import { AdminPage } from "./AdminPage";
import { FamilyPage } from "./FamilyPage";

const TIMEZONES = [
  { value: "America/Bahia", label: "America/Bahia (Bahia / Nordeste)" },
  { value: "America/Sao_Paulo", label: "America/Sao_Paulo (Brasília)" },
  { value: "America/Manaus", label: "America/Manaus (Amazonas)" },
  { value: "America/Belem", label: "America/Belem (Pará)" },
  { value: "America/Recife", label: "America/Recife (Pernambuco)" },
  { value: "America/Fortaleza", label: "America/Fortaleza (Ceará)" },
  { value: "America/Rio_Branco", label: "America/Rio_Branco (Acre)" },
];

const DEFAULT_GROUP_LABELS: Record<"self" | "mosa" | "other", string> = {
  self: "Meus gastos",
  mosa: "Gastos de Mozi",
  other: "Outras pessoas",
};

export function SettingsPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const invalidate = useInvalidateFinance();
  const { setTimezone: setContextTimezone } = useMonth();
  const { theme, setTheme } = useTheme();
  const { data } = useSettingsQuery();

  const [profileName, setProfileName] = useState("");
  const [mosaGroupLabel, setMosaGroupLabel] = useState("Gastos de Mozi");
  const [timezone, setTimezone] = useState("America/Bahia");
  const [selectedTheme, setSelectedTheme] = useState<ThemeMode>(theme);
  const [saving, setSaving] = useState(false);

  // Novo responsável
  const [personName, setPersonName] = useState("");
  const [personGroup, setPersonGroup] = useState<"self" | "mosa" | "other">("other");

  // Nova categoria
  const [catName, setCatName] = useState("");
  const [catColor, setCatColor] = useState("#FF5097");

  // Exclusão de conta
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [activeTab, setActiveTab] = useState<"settings" | "family" | "admin">("settings");
  const isAdmin = data?.user?.platformRole === "ADMIN";

  useEffect(() => {
    if (data?.profile) setProfileName(data.profile.name);
    if (data?.settings) {
      setTimezone(data.settings.timezone);
      if (data.settings.mosaGroupLabel) {
        setMosaGroupLabel(data.settings.mosaGroupLabel);
      }
      if (
        data.settings.theme === "light" ||
        data.settings.theme === "dark" ||
        data.settings.theme === "system"
      ) {
        setSelectedTheme(data.settings.theme);
      }
    }
  }, [data?.profile?.name, data?.settings?.timezone, data?.settings?.theme]);

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch("/api/settings", {
        method: "PATCH",
        body: JSON.stringify({
          timezone,
          theme: selectedTheme,
          profileName: profileName.trim() || undefined,
          mosaGroupLabel: mosaGroupLabel.trim() || undefined,
        }),
      });
      setContextTimezone(timezone);
      setTheme(selectedTheme);
      invalidate();
      toast.success("Preferências salvas.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar preferências.");
    } finally {
      setSaving(false);
    }
  };

  const handleAddPerson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!personName.trim()) return;
    setSaving(true);
    try {
      await apiFetch("/api/settings/people", {
        method: "POST",
        body: JSON.stringify({ name: personName.trim(), groupType: personGroup }),
      });
      setPersonName("");
      invalidate();
      toast.success("Responsável adicionado.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao adicionar responsável.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePerson = async (id: string) => {
    setSaving(true);
    try {
      await apiFetch(`/api/settings/people/${id}`, { method: "DELETE" });
      invalidate();
      toast.success("Responsável removido.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível remover.");
    } finally {
      setSaving(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    setSaving(true);
    try {
      await apiFetch("/api/settings/categories", {
        method: "POST",
        body: JSON.stringify({ name: catName.trim(), color: catColor }),
      });
      setCatName("");
      invalidate();
      toast.success("Categoria adicionada.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao adicionar categoria.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCategory = async (id: string) => {
    setSaving(true);
    try {
      await apiFetch(`/api/settings/categories/${id}`, { method: "DELETE" });
      invalidate();
      toast.success("Categoria removida.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível remover categoria.");
    } finally {
      setSaving(false);
    }
  };

  const handleExportLgpd = () => {
    window.location.href = "/api/account/export";
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deleteConfirmText.trim().toUpperCase() !== "EXCLUIR") {
      toast.error('Digite "EXCLUIR" para confirmar.');
      return;
    }
    setSaving(true);
    try {
      await apiFetch("/api/account", { method: "DELETE" });
      await signOut();
      toast.success("Conta e dados excluídos permanentemente.");
      navigate("/login");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao excluir conta.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-1.5 rounded-2xl bg-[var(--color-pink-soft)] p-1 w-fit">
        <button
          type="button"
          onClick={() => setActiveTab("settings")}
          className={`rounded-xl px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
            activeTab === "settings"
              ? "bg-[var(--color-primary)] text-[var(--color-primary-ink)] shadow-xs"
              : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
          }`}
        >
          Configurações
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("family")}
          className={`rounded-xl px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
            activeTab === "family"
              ? "bg-[var(--color-primary)] text-[var(--color-primary-ink)] shadow-xs"
              : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
          }`}
        >
          Família
        </button>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab("admin")}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
              activeTab === "admin"
                ? "bg-[var(--color-primary)] text-[var(--color-primary-ink)] shadow-xs"
                : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
            }`}
          >
            Admin
          </button>
        )}
      </div>

      {activeTab === "family" ? (
        <FamilyPage />
      ) : isAdmin && activeTab === "admin" ? (
        <AdminPage />
      ) : (
      <>
      <div>
        <h2 className="font-display text-xl text-[var(--color-text)]">Configurações</h2>
        <p className="text-xs text-[var(--color-text-muted)]">
          Personalize fuso horário, tema, responsáveis pelos gastos, categorias e privacidade.
        </p>
      </div>

      {/* Preferências Gerais */}
      <Card>
        <CardHeader>
          <CardTitle>Preferências gerais</CardTitle>
        </CardHeader>
        <form onSubmit={handleSavePrefs} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            label="Nome do perfil financeiro"
            value={profileName}
            onChange={(e) => setProfileName(e.target.value)}
          />
          <Input
            label="Nome do grupo do(a) parceiro(a)"
            placeholder="Ex: Gastos de Mozi"
            value={mosaGroupLabel}
            onChange={(e) => setMosaGroupLabel(e.target.value)}
          />
          <Select label="Fuso horário" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
            {TIMEZONES.map((tz) => (
              <option key={tz.value} value={tz.value}>
                {tz.label}
              </option>
            ))}
          </Select>
          <Select
            label="Tema da interface"
            value={selectedTheme}
            onChange={(e) => setSelectedTheme(e.target.value as ThemeMode)}
          >
            <option value="system">Automático (sistema)</option>
            <option value="light">Claro</option>
            <option value="dark">Escuro</option>
          </Select>

          <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
            <Button type="submit" disabled={saving}>
              Salvar preferências
            </Button>
          </div>
        </form>
      </Card>

      {/* Responsáveis pelos gastos */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[var(--color-primary)]" />
            Responsáveis por gastos no cartão
          </CardTitle>
        </CardHeader>

        <form onSubmit={handleAddPerson} className="mb-4 grid gap-3 sm:grid-cols-3">
          <Input
            placeholder="Nome (ex: Mozi, Mãe, Irmão)"
            value={personName}
            onChange={(e) => setPersonName(e.target.value)}
          />
          <Select
            value={personGroup}
            onChange={(e) => setPersonGroup(e.target.value as "self" | "mosa" | "other")}
          >
            <option value="self">Grupo: Meus gastos</option>
            <option value="mosa">Grupo: {mosaGroupLabel || "Gastos de Mozi"}</option>
            <option value="other">Grupo: Outras pessoas</option>
          </Select>
          <Button type="submit" variant="secondary" disabled={saving}>
            <Plus className="h-4 w-4" />
            Adicionar responsável
          </Button>
        </form>

        <div className="divide-y divide-[var(--color-border)]">
          {(data?.people || []).map((person) => (
            <div key={person.id} className="flex items-center justify-between py-2.5 text-sm">
              <div className="flex items-center gap-2">
                <span className="font-bold text-[var(--color-text)]">{person.name}</span>
                <Badge variant={person.groupType === "mosa" ? "pink" : "lime"}>
                  {person.groupType === "mosa"
                    ? mosaGroupLabel || DEFAULT_GROUP_LABELS.mosa
                    : DEFAULT_GROUP_LABELS[person.groupType]}
                </Badge>
              </div>
              <button
                type="button"
                onClick={() => handleDeletePerson(person.id)}
                className="text-[var(--color-text-muted)] hover:text-[var(--color-danger)] cursor-pointer"
                aria-label={`Remover ${person.name}`}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </Card>

      {/* Categorias */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Tag className="h-4 w-4 text-[var(--color-primary)]" />
            Categorias de despesas
          </CardTitle>
        </CardHeader>

        <form onSubmit={handleAddCategory} className="mb-4 flex flex-wrap gap-3">
          <div className="flex-1 min-w-[200px]">
            <Input
              placeholder="Nova categoria (ex: Educação, Pets)"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
            />
          </div>
          <input
            type="color"
            value={catColor}
            onChange={(e) => setCatColor(e.target.value)}
            aria-label="Cor da categoria"
            className="h-10 w-14 cursor-pointer rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-1"
          />
          <Button type="submit" variant="secondary" disabled={saving}>
            <Plus className="h-4 w-4" />
            Adicionar categoria
          </Button>
        </form>

        <div className="flex flex-wrap gap-2">
          {(data?.categories || []).map((cat) => (
            <span
              key={cat.id}
              className="inline-flex items-center gap-2 rounded-full border border-[var(--color-border)] bg-[var(--color-pink-soft)] px-3.5 py-1.5 text-xs font-bold text-[var(--color-text)]"
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: cat.color }} />
              {cat.name}
              {!cat.isDefault && (
                <button
                  type="button"
                  onClick={() => handleDeleteCategory(cat.id)}
                  className="text-[var(--color-text-muted)] hover:text-[var(--color-danger)] cursor-pointer"
                  aria-label={`Remover categoria ${cat.name}`}
                >
                  ×
                </button>
              )}
            </span>
          ))}
        </div>
      </Card>

      {/* Privacidade e LGPD */}
      <Card className="space-y-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[var(--color-primary)]" />
            Privacidade e Dados (LGPD)
          </CardTitle>
        </CardHeader>
        <p className="text-xs leading-relaxed text-[var(--color-text-muted)]">
          Seus lançamentos financeiros pertencem exclusivamente à sua conta. Você pode exportar
          todos os seus dados em JSON a qualquer momento ou solicitar a exclusão definitiva.{" "}
          <Link
            to="/privacidade"
            className="font-bold text-[var(--color-primary-strong)] underline"
          >
            Ler Política de Privacidade
          </Link>
        </p>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={handleExportLgpd}>
            <Download className="h-4 w-4" />
            Exportar todos os meus dados (JSON)
          </Button>
          <Button
            variant="outline"
            onClick={async () => {
              await signOut();
              navigate("/login");
            }}
          >
            <LogOut className="h-4 w-4" />
            Sair da sessão
          </Button>
          <Button variant="danger" onClick={() => setDeleteModalOpen(true)}>
            <Trash2 className="h-4 w-4" />
            Excluir minha conta
          </Button>
        </div>
      </Card>

      <Dialog
        open={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        title="Excluir conta permanentemente"
        description="Esta ação apaga sua conta, cartões, faturas, receitas, despesas e empréstimos sem possibilidade de recuperação."
      >
        <form onSubmit={handleDeleteAccount} className="space-y-4">
          <Input
            label='Digite "EXCLUIR" para confirmar'
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleteModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="danger" disabled={saving}>
              Confirmar exclusão definitiva
            </Button>
          </div>
        </form>
      </Dialog>
      </>
      )}
    </div>
  );
}
