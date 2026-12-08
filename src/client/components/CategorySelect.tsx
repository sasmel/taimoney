import React, { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import { useInvalidateFinance } from "@/hooks/useAppQueries";
import { apiFetch } from "@/lib/api";

const CREATE_NEW_VALUE = "__create_new_category__";

export interface CategoryOption {
  id: string;
  name: string;
  color: string;
}

interface CategorySelectProps {
  categories: CategoryOption[];
  value: string;
  onChange: (categoryId: string) => void;
  label?: string;
  required?: boolean;
}

export function CategorySelect({
  categories,
  value,
  onChange,
  label = "Categoria",
  required = false,
}: CategorySelectProps) {
  const toast = useToast();
  const invalidate = useInvalidateFinance();
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState("#FF5097");
  const [saving, setSaving] = useState(false);
  const [localAdded, setLocalAdded] = useState<CategoryOption[]>([]);

  const mergedCategories = [
    ...categories,
    ...localAdded.filter((loc) => !categories.some((cat) => cat.id === loc.id)),
  ];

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
      const res = await apiFetch<{ item: CategoryOption }>("/api/settings/categories", {
        method: "POST",
        body: JSON.stringify({ name: trimmed, color: newColor }),
      });
      setLocalAdded((prev) => [...prev, res.item]);
      invalidate();
      onChange(res.item.id);
      setCreating(false);
      setNewName("");
      toast.success(`Categoria "${res.item.name}" criada e selecionada.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao criar categoria.");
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
        {mergedCategories.map((cat) => (
          <option key={cat.id} value={cat.id}>
            {cat.name}
          </option>
        ))}
        <option value={CREATE_NEW_VALUE}>+ Criar nova categoria...</option>
      </Select>

      {creating && (
        <div className="space-y-2 rounded-2xl border border-[var(--color-border)] bg-[var(--color-pink-soft)] p-3">
          <p className="text-xs font-bold text-[var(--color-text)]">Nova categoria</p>
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <Input
                placeholder="Ex: Pets, Farmácia, Educação"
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
            </div>
            <input
              type="color"
              value={newColor}
              onChange={(e) => setNewColor(e.target.value)}
              aria-label="Cor da nova categoria"
              className="h-10 w-12 shrink-0 cursor-pointer rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-1"
            />
          </div>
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
              {saving ? "Salvando..." : "Criar categoria"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
