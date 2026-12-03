import React from "react";
import { Input } from "./Input";

interface CurrencyInputProps {
  label?: string;
  valueCents: number;
  onChangeCents: (cents: number) => void;
  error?: string;
  hint?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
}

function formatCentsToEditingString(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.max(0, Math.round(cents)) : 0;
  return (safe / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function CurrencyInput({
  label,
  valueCents,
  onChangeCents,
  error,
  hint,
  placeholder = "0,00",
  required,
  disabled,
}: CurrencyInputProps) {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/\D/g, "");
    if (!digits) {
      onChangeCents(0);
      return;
    }
    const cents = Math.min(Number(digits), 100_000_000_00);
    onChangeCents(cents);
  };

  return (
    <div className="space-y-1.5">
      <div className="relative">
        <Input
          label={label}
          type="text"
          inputMode="numeric"
          value={valueCents > 0 ? `R$ ${formatCentsToEditingString(valueCents)}` : ""}
          onChange={handleChange}
          placeholder={`R$ ${placeholder}`}
          error={error}
          hint={hint}
          required={required}
          disabled={disabled}
          className="tabular-nums font-medium"
        />
      </div>
    </div>
  );
}
