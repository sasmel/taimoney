import { HeartHandshake, Lock, User, Users } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { usePanel } from "@/contexts/PanelContext";
import { useFamilyQuery } from "@/hooks/useAppQueries";

export function PanelBanner() {
  const { panel, setPanel } = usePanel();
  const { data: familyData } = useFamilyQuery();

  if (familyData?.state !== "ACTIVE" || !familyData.partner) {
    return null;
  }

  const partnerName = familyData.partner.name;

  return (
    <div className="no-print mb-4 flex flex-col justify-between gap-2 rounded-3xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3 sm:flex-row sm:items-center">
      <div className="flex flex-wrap items-center gap-2 px-1">
        {panel === "me" && (
          <>
            <Badge variant="lime">
              <User className="h-3 w-3" />
              Meu painel individual
            </Badge>
            <span className="text-xs text-[var(--color-text-muted)]">
              Suas movimentações pessoais
            </span>
          </>
        )}
        {panel === "shared" && (
          <>
            <Badge variant="pink">
              <HeartHandshake className="h-3 w-3" />
              Painel conjunto · {familyData.family?.name}
            </Badge>
            <span className="text-xs text-[var(--color-text-muted)]">
              Soma automática das receitas e despesas de você e {partnerName}
            </span>
          </>
        )}
        {panel === "partner" && (
          <>
            <Badge variant="navy">
              <Users className="h-3 w-3" />
              Painel de {partnerName}
            </Badge>
            <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--color-primary-strong)]">
              <Lock className="h-3 w-3" />
              Alterações exigem aprovação de {partnerName}
            </span>
          </>
        )}
      </div>

      <div className="flex items-center gap-1 rounded-2xl bg-[var(--color-pink-soft)] p-1">
        <button
          type="button"
          onClick={() => setPanel("me")}
          className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
            panel === "me"
              ? "bg-[var(--color-secondary)] text-[#352630] shadow-xs"
              : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
          }`}
        >
          Meu
        </button>
        <button
          type="button"
          onClick={() => setPanel("shared")}
          className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
            panel === "shared"
              ? "bg-[var(--color-primary)] text-[var(--color-primary-ink)] shadow-xs"
              : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
          }`}
        >
          Conjunto
        </button>
        <button
          type="button"
          onClick={() => setPanel("partner")}
          className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer truncate max-w-[140px] ${
            panel === "partner"
              ? "bg-[var(--color-text)] text-[var(--color-surface)] shadow-xs"
              : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
          }`}
        >
          {partnerName}
        </button>
      </div>
    </div>
  );
}
