import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import QRCode from "qrcode";
import { Check, CheckCircle2, Copy, QrCode, Smartphone } from "lucide-react";
import {
  MODALITY_LABELS,
  MULTI_BILLING_LABEL,
  groupBillingItemsByDebtor,
} from "@shared/finance/billing-grouping";
import { formatBRL } from "@shared/finance/currency";
import { formatDateBR, formatMonthBR } from "@shared/finance/dates";
import { buildPixBrCode } from "@shared/finance/pix-brcode";
import type { BillingItemEntry } from "@/hooks/useAppQueries";
import { copyTextSafe } from "@/lib/clipboard";
import { BrandLogo } from "@/components/BrandLogo";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";

interface PublicBillingData {
  id: string;
  personName: string;
  referenceMonth: string;
  items: BillingItemEntry[];
  totalAmountCents: number;
  pixKey: string;
  pixReceiverName: string;
  pixBankName: string | null;
  status: string;
  notes: string | null;
  createdAt: string;
}

export function PublicPixPayPage() {
  const [params] = useSearchParams();
  const billingId = (params.get("id") || "").trim();

  // Fallback para links antigos sem ?id=
  const legacyPixKey = (params.get("chave") || "").trim();
  const legacyReceiverName = (params.get("titular") || "Taimoney").trim();
  const legacyBankName = (params.get("banco") || "").trim();
  const legacyPersonName = (params.get("para") || "").trim();
  const legacyRefLabel = (params.get("ref") || "").trim();
  const legacyAmountCents = Number(params.get("valor") || "0");

  const [billing, setBilling] = useState<PublicBillingData | null>(null);
  const [loadingBilling, setLoadingBilling] = useState(Boolean(billingId));
  const [billingError, setBillingError] = useState<string | null>(null);

  useEffect(() => {
    if (!billingId) {
      setBilling(null);
      setLoadingBilling(false);
      setBillingError(null);
      return;
    }

    let active = true;
    setLoadingBilling(true);
    setBillingError(null);

    fetch(`/api/public/billings/${encodeURIComponent(billingId)}`)
      .then(async (res) => {
        if (!res.ok) {
          throw new Error("Cobrança não encontrada ou removida.");
        }
        return (await res.json()) as { item: PublicBillingData };
      })
      .then((data) => {
        if (active) {
          setBilling(data.item);
        }
      })
      .catch((err) => {
        if (active) {
          setBillingError(
            err instanceof Error ? err.message : "Não foi possível carregar a cobrança.",
          );
        }
      })
      .finally(() => {
        if (active) setLoadingBilling(false);
      });

    return () => {
      active = false;
    };
  }, [billingId]);

  const pixKey = billing ? billing.pixKey : legacyPixKey;
  const receiverName = billing ? billing.pixReceiverName : legacyReceiverName;
  const bankName = billing ? billing.pixBankName || "" : legacyBankName;
  const amountCents = billing ? billing.totalAmountCents : legacyAmountCents;

  const brCode = useMemo(() => {
    if (!pixKey) return "";
    return buildPixBrCode({
      pixKey,
      receiverName,
      amountCents: Number.isFinite(amountCents) && amountCents > 0 ? amountCents : undefined,
      txid: "TAIMONEY",
    });
  }, [pixKey, receiverName, amountCents]);

  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copiedType, setCopiedType] = useState<"brcode" | "key" | null>(null);
  const [copyStatusMessage, setCopyStatusMessage] = useState<string>("");
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!brCode) {
      setQrDataUrl("");
      return;
    }
    let active = true;
    QRCode.toDataURL(brCode, {
      width: 240,
      margin: 1,
      color: { dark: "#352630", light: "#FFFFFF" },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl("");
      });
    return () => {
      active = false;
    };
  }, [brCode]);

  const grouped = useMemo(() => {
    if (!billing) return { groups: [], namedDebtorCount: 0, isMultiDebtor: false };
    return groupBillingItemsByDebtor(billing.items, billing.personName);
  }, [billing]);

  const handleCopy = async (type: "brcode" | "key", value: string) => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    const ok = await copyTextSafe(value);
    if (ok) {
      setCopiedType(type);
      setCopyStatusMessage(
        type === "brcode"
          ? "Pix Copia e Cola copiado para a área de transferência."
          : "Chave Pix copiada para a área de transferência.",
      );
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedType(null);
        setCopyStatusMessage("");
      }, 3000);
    } else {
      setCopiedType(null);
      setCopyStatusMessage("Não foi possível copiar automaticamente. Selecione o texto manualmente.");
    }
  };

  if (loadingBilling) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#fffbfd] p-4 text-[#352630]">
        <div className="w-full max-w-md space-y-4 rounded-3xl border border-[#f0e5eb] bg-white p-8 text-center text-[#352630] shadow-[0_2px_10px_-4px_rgba(53,38,48,0.06)]">
          <div className="flex justify-center">
            <img
              src="/branding/taimoney-symbol.svg"
              alt="Taimoney"
              className="h-12 w-12 animate-pulse"
            />
          </div>
          <h1 className="font-display text-lg text-[#352630]">Fatura de Cobrança</h1>
          <p className="text-sm font-bold text-[#796b74]">Carregando fatura de cobrança...</p>
        </div>
      </main>
    );
  }

  if (billingError || (!billing && !legacyPixKey)) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#fffbfd] p-4 text-[#352630]">
        <div className="w-full max-w-md space-y-4 rounded-3xl border border-[#f0e5eb] bg-white p-6 text-center text-[#352630] shadow-[0_2px_10px_-4px_rgba(53,38,48,0.06)]">
          <div className="flex justify-center">
            <BrandLogo variant="full" className="h-14" />
          </div>
          <h1 className="font-display text-lg text-[#352630]">Link indisponível</h1>
          <p className="text-sm font-bold text-[#796b74]">
            {billingError || "Link de pagamento inválido ou incompleto."}
          </p>
        </div>
      </main>
    );
  }

  // Modo completo: Fatura com todo o descritivo igual ao PDF
  if (billing) {
    const { groups: debtorGroups, namedDebtorCount, isMultiDebtor } = grouped;
    const isConfirmed = billing.status === "CONFIRMED";

    return (
      <main className="min-h-screen bg-[#f4eff2] px-3 py-5 text-[#352630] sm:px-6 sm:py-8">
        <div className="mx-auto w-full max-w-[794px] space-y-5 rounded-3xl border border-[#f0e5eb] bg-white p-5 shadow-xl sm:p-8">
          {/* Cabeçalho */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#FF5097] pb-4">
            <div className="flex items-center gap-3">
              <img
                src="/branding/taimoney-logo-light.svg"
                alt="Taimoney"
                className="h-11 w-auto object-contain sm:h-12"
              />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-xl text-[#352630]">Fatura de Cobrança</h1>
                  {isConfirmed && (
                    <Badge
                      variant="lime"
                      className="border-[#cfe35b] bg-[#f6fad9] text-[#4e610d] dark:border-[#cfe35b] dark:bg-[#f6fad9] dark:text-[#4e610d]"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      Paga
                    </Badge>
                  )}
                </div>
                <p className="text-xs font-semibold text-[#796B74]">
                  Referência: {formatMonthBR(billing.referenceMonth)}
                </p>
              </div>
            </div>
            <div className="text-right text-xs text-[#796B74]">
              <p className="font-bold text-[#352630]">Taimoney®</p>
              <p>Emitido em {formatDateBR(billing.createdAt.slice(0, 10))}</p>
            </div>
          </div>

          {isConfirmed && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-2xl border border-[#cfe35b] bg-[#f6fad9] px-4 py-3 text-xs font-bold text-[#4e610d]"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>Esta cobrança já foi confirmada como paga.</span>
            </div>
          )}

          {/* Grupos por pessoa + tabela de itens */}
          <div className="space-y-5">
            {debtorGroups.map((group) => (
              <section
                key={`${group.isNamedDebtor ? "named" : "other"}:${group.name}`}
                className="space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#FFF0F6] p-4">
                  <div>
                    <p className="text-[11px] font-bold uppercase text-[#796B74]">
                      {group.isNamedDebtor
                        ? isMultiDebtor
                          ? "Cobrança de"
                          : "Cobrança para"
                        : "Itens adicionais"}
                    </p>
                    <h2 className="font-display text-xl text-[#352630]">{group.name}</h2>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] font-bold uppercase text-[#796B74]">
                      {isMultiDebtor ? "Subtotal" : isConfirmed ? "Valor pago" : "Valor total a pagar"}
                    </p>
                    <p className="text-2xl font-extrabold tabular-nums text-[#B80D57]">
                      {formatBRL(group.totalCents)}
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs" aria-label={`Itens de ${group.name}`}>
                    <thead>
                      <tr className="border-b border-[#F0E5EB] text-left text-[#796B74]">
                        <th scope="col" className="py-2 pr-2">
                          Tipo
                        </th>
                        <th scope="col" className="py-2 pr-2">
                          Descrição
                        </th>
                        <th scope="col" className="py-2 text-right">
                          Valor
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.items.map((item, idx) => (
                        <tr key={idx} className="border-b border-[#F0E5EB]">
                          <td className="py-2 pr-2 font-bold text-[#B80D57] whitespace-nowrap">
                            {MODALITY_LABELS[item.modality]}
                          </td>
                          <td className="py-2 pr-2">
                            <p className="font-bold text-[#352630]">{item.description}</p>
                            {item.detail && (
                              <p className="text-[11px] text-[#796B74]">{item.detail}</p>
                            )}
                          </td>
                          <td className="py-2 text-right font-extrabold tabular-nums text-[#352630] whitespace-nowrap">
                            {formatBRL(item.amountCents)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}

            {isMultiDebtor && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#FF5097] bg-[#FFF0F6] p-4">
                <div>
                  <p className="text-[11px] font-bold uppercase text-[#796B74]">
                    Cobrança total ({namedDebtorCount || debtorGroups.length}{" "}
                    {(namedDebtorCount || debtorGroups.length) === 1 ? "pessoa" : "pessoas"})
                  </p>
                  <p className="text-sm font-extrabold text-[#352630]">{MULTI_BILLING_LABEL}</p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] font-bold uppercase text-[#796B74]">
                    {isConfirmed ? "Valor pago" : "Valor total a pagar"}
                  </p>
                  <p className="text-2xl font-extrabold tabular-nums text-[#B80D57]">
                    {formatBRL(billing.totalAmountCents)}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Bloco de Pagamento via Pix */}
          <section className="space-y-4 rounded-2xl border border-[#cfe35b] bg-[#F6FAD9] p-4 sm:p-5">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
              <div className="min-w-0 flex-1 space-y-2">
                <h2 className="text-xs font-bold uppercase text-[#4e610d]">
                  Dados para Pagamento via Pix
                </h2>
                <p className="text-sm font-extrabold text-[#352630] break-all">
                  Chave Pix: <span className="select-all">{billing.pixKey}</span>
                </p>
                <p className="text-xs text-[#352630]">
                  Titular: <strong>{billing.pixReceiverName}</strong>
                  {billing.pixBankName ? ` · Banco: ${billing.pixBankName}` : ""}
                </p>
                {billing.notes && (
                  <p className="text-xs text-[#796B74]">Observação: {billing.notes}</p>
                )}

                <div className="flex flex-col gap-2 pt-2 sm:flex-row sm:flex-wrap">
                  {brCode && (
                    <Button
                      type="button"
                      size="md"
                      className="h-auto min-h-10 py-2 whitespace-normal text-center focus-visible:outline-[#b80d57]"
                      onClick={() => void handleCopy("brcode", brCode)}
                    >
                      {copiedType === "brcode" ? (
                        <>
                          <Check className="h-4 w-4 shrink-0" />
                          Pix Copia e Cola copiado!
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4 shrink-0" />
                          Copiar Pix Copia e Cola (com valor)
                        </>
                      )}
                    </Button>
                  )}

                  <Button
                    type="button"
                    size="md"
                    variant="secondary"
                    className="h-auto min-h-10 py-2 whitespace-normal text-center focus-visible:outline-[#b80d57]"
                    onClick={() => void handleCopy("key", billing.pixKey)}
                  >
                    {copiedType === "key" ? (
                      <>
                        <Check className="h-4 w-4 shrink-0" />
                        Chave Pix copiada!
                      </>
                    ) : (
                      <>
                        <Smartphone className="h-4 w-4 shrink-0" />
                        Copiar chave Pix
                      </>
                    )}
                  </Button>
                </div>

                <div aria-live="polite" className="min-h-4 text-[11px] font-bold text-[#4e610d]">
                  {copyStatusMessage}
                </div>
              </div>

              {qrDataUrl && (
                <div className="shrink-0 flex flex-col items-center gap-1 self-center rounded-2xl border border-[#cfe35b] bg-white p-2.5 text-center sm:self-start">
                  <img
                    src={qrDataUrl}
                    alt="QR Code Pix com valor preenchido"
                    className="h-36 w-36"
                  />
                  <span className="max-w-[140px] text-[10px] font-bold leading-tight text-[#4e610d]">
                    Escaneie no app do banco (valor já preenchido)
                  </span>
                </div>
              )}
            </div>

            {brCode && (
              <div className="rounded-xl border border-[#cfe35b] bg-white p-3">
                <p className="mb-1 text-[10px] font-bold uppercase text-[#4e610d]">
                  Pix Copia e Cola (valor já preenchido):
                </p>
                <p className="break-all font-mono text-[10px] leading-relaxed text-[#352630] select-all">
                  {brCode}
                </p>
              </div>
            )}

            <p className="text-[11px] text-[#4e610d]">
              Abra o app do seu banco → <strong>Pix</strong> → <strong>Pix Copia e Cola</strong> e
              cole o código (ou copie apenas a chave Pix acima para digitar).
            </p>
          </section>

          {/* Rodapé */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F0E5EB] pt-3 text-[11px] text-[#796B74]">
            <div className="flex items-center gap-2">
              <img src="/branding/taimoney-symbol.svg" alt="" aria-hidden="true" className="h-5 w-5" />
              <span className="font-bold text-[#352630]">Taimoney®</span>
              <span>— Controle Financeiro Pessoal</span>
            </div>
            <span className="shrink-0 font-bold">Total: {formatBRL(billing.totalAmountCents)}</span>
          </div>
        </div>
      </main>
    );
  }

  // Fallback para links legados (?chave=...&valor=...)
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#fffbfd] p-4 text-[#352630]">
      <div className="w-full max-w-md space-y-4">
        <div className="flex flex-col items-center gap-1 text-center">
          <BrandLogo variant="full" className="h-14" />
          <h1 className="text-xs font-semibold text-[#796b74]">Pagamento rápido via Pix</h1>
        </div>

        <div className="space-y-5 rounded-3xl border-2 border-[#ff5097]/30 bg-white p-6 text-[#352630] shadow-lg">
          <div className="rounded-2xl bg-[#fff0f6] p-4 text-center">
            {legacyPersonName && (
              <p className="text-xs font-bold uppercase text-[#796b74]">
                Cobrança para {legacyPersonName}
                {legacyRefLabel ? ` · ${legacyRefLabel}` : ""}
              </p>
            )}
            {legacyAmountCents > 0 && (
              <p className="mt-1 font-display text-3xl tabular-nums text-[#b80d57]">
                {formatBRL(legacyAmountCents)}
              </p>
            )}
            <p className="mt-1 text-xs font-semibold text-[#352630]">
              Favorecido: <strong>{receiverName}</strong>
              {bankName ? ` · ${bankName}` : ""}
            </p>
          </div>

          {qrDataUrl && (
            <div className="flex flex-col items-center gap-2">
              <div className="rounded-2xl border border-[#f0e5eb] bg-white p-3 shadow-xs">
                <img
                  src={qrDataUrl}
                  alt="QR Code Pix com valor preenchido"
                  className="h-48 w-48"
                />
              </div>
              <p className="flex items-center gap-1 text-[11px] font-semibold text-[#796b74]">
                <QrCode className="h-3.5 w-3.5 text-[#ff5097]" />
                Escaneie no app do banco ou copie o código abaixo
              </p>
            </div>
          )}

          <div className="space-y-2.5">
            {brCode && (
              <Button
                type="button"
                size="lg"
                className="h-auto min-h-12 w-full py-2 whitespace-normal text-center focus-visible:outline-[#b80d57]"
                onClick={() => void handleCopy("brcode", brCode)}
              >
                {copiedType === "brcode" ? (
                  <>
                    <Check className="h-4 w-4 shrink-0" />
                    Pix Copia e Cola copiado!
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 shrink-0" />
                    Copiar Pix Copia e Cola (com valor)
                  </>
                )}
              </Button>
            )}

            <Button
              type="button"
              size="md"
              variant="secondary"
              className="h-auto min-h-10 w-full py-2 whitespace-normal text-center focus-visible:outline-[#b80d57]"
              onClick={() => void handleCopy("key", pixKey)}
            >
              {copiedType === "key" ? (
                <>
                  <Check className="h-4 w-4 shrink-0" />
                  Chave Pix copiada!
                </>
              ) : (
                <>
                  <Smartphone className="h-4 w-4 shrink-0" />
                  Copiar chave Pix
                </>
              )}
            </Button>

            <div aria-live="polite" className="min-h-4 text-center text-[11px] font-bold text-[#4e610d]">
              {copyStatusMessage}
            </div>
          </div>

          {brCode && (
            <div className="rounded-2xl border border-[#cfe35b] bg-[#f6fad9] p-3">
              <p className="mb-1 text-[11px] font-bold uppercase text-[#4e610d]">
                Código Pix Copia e Cola
              </p>
              <p className="break-all font-mono text-[10px] leading-relaxed text-[#352630] select-all">
                {brCode}
              </p>
            </div>
          )}

          <p className="text-center text-[11px] text-[#796b74]">
            Abra o app do seu banco → <strong>Pix</strong> → <strong>Pix Copia e Cola</strong> e
            cole o código. O valor já virá preenchido automaticamente.
          </p>
        </div>
      </div>
    </main>
  );
}
