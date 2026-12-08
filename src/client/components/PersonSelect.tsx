import React, { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import { useInvalidateFinance } from "@/hooks/useAppQueries";
import { apiFetch } from "@/lib/api";

const CREATE_NEW_VALUE = "__create_new_person__";

export interface PersonOption {
  id: string;
  name: string;
  groupType: "self" | "mosa" | "other";
  isDefault?: boolean;
}

interface PersonSelectProps {
  people: PersonOption[];
  value: string;
  onChange: (personId: string) => void;
  label?: string;
  required?: boolean;
}

export function PersonSelect({
  people,
  value,
  onChange,
  label = "Responsável pelo gasto",
  required = false,
}: PersonSelectProps) {
  const toast = useToast();
  const invalidate = useInvalidateFinance();
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [saving, setSaving] = useState(false);
  const [localAdded, setLocalAdded] = useState<PersonOption[]>([]);

  const mergedPeople = [
    ...people,
    ...localAdded.filter((loc) => !people.some((p) => p.id === loc.id)),
  ].filter((p) => {
    const isGenericOther =
      p.groupType === "other" && p.isDefault && p.name.trim().toLowerCase() === "outras pessoas";
    if (isGenericOther && p.id !== value) return false;
    return true;
  });

  const handleSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const next = e.target.value;
    if (next === CREATE_NEW_VALUE) {
      setCreating(true);
      setNewName("");
      return;
    }
    onChange(next);
  };

  const handleCreate = async () => {
    const trimmed = newName.trim();
    if (trimmed.length < 2) {
      toast.error("Informe um nome com pelo menos 2 caracteres.");
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch<{ item: PersonOption }>("/api/settings/people", {
        method: "POST",
        body: JSON.stringify({ name: trimmed, groupType: "other" }),
      });
      setLocalAdded((prev) => [...prev, res.item]);
      invalidate();
      onChange(res.item.id);
      setCreating(false);
      setNewName("");
      toast.success(`Pessoa "${res.item.name}" cadastrada e selecionada.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao cadastrar pessoa.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2">
      <Select
        label={label}
        value={value}
        onChange={handleSelectChange}
        required={required}
      >
        {mergedPeople.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
        <option value={CREATE_NEW_VALUE}>+ Cadastrar nova pessoa...</option>
      </Select>

      {creating && (
        <div className="space-y-2 rounded-2xl border border-[var(--color-border)] bg-[var(--color-pink-soft)] p-3">
          <p className="text-xs font-bold text-[var(--color-text)]">Cadastrar pessoa</p>
          <Input
            placeholder="Ex: Mãe, Irmão, João"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleCreate();
              }
            }}
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setCreating(false);
                setNewName("");
              }}
              disabled={saving}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => void handleCreate()}
              disabled={saving}
            >
              <Plus className="h-3.5 w-3.5" />
              {saving ? "Salvando..." : "Salvar pessoa"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
