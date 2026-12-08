import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import QRCode from "qrcode";
import { Check, Copy, QrCode, Smartphone } from "lucide-react";
import { formatBRL } from "@shared/finance/currency";
import { buildPixBrCode } from "@shared/finance/pix-brcode";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback abaixo
  }
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function PublicPixPayPage() {
  const [params] = useSearchParams();
  const pixKey = (params.get("chave") || "").trim();
  const receiverName = (params.get("titular") || "Taimoney").trim();
  const bankName = (params.get("banco") || "").trim();
  const personName = (params.get("para") || "").trim();
  const refLabel = (params.get("ref") || "").trim();
  const amountCents = Number(params.get("valor") || "0");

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

  const handleCopy = async (type: "brcode" | "key", value: string) => {
    const ok = await copyTextSafe(value);
    if (ok) {
      setCopiedType(type);
      window.setTimeout(() => setCopiedType(null), 3000);
    }
  };

  if (!pixKey) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#fffbfd] p-4 text-[#352630]">
        <Card className="w-full max-w-md space-y-4 p-6 text-center">
          <div className="flex justify-center">
            <BrandLogo variant="full" className="h-14" />
          </div>
          <p className="text-sm font-bold text-[#796b74]">
            Link de pagamento inválido ou incompleto.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#fffbfd] p-4 text-[#352630]">
      <div className="w-full max-w-md space-y-4">
        <div className="flex flex-col items-center gap-1 text-center">
          <BrandLogo variant="full" className="h-14" />
          <p className="text-xs font-semibold text-[#796b74]">Pagamento rápido via Pix</p>
        </div>

        <Card className="space-y-5 border-2 border-[#ff5097]/30 bg-white p-6 text-[#352630] shadow-lg">
          <div className="rounded-2xl bg-[#fff0f6] p-4 text-center">
            {personName && (
              <p className="text-xs font-bold uppercase text-[#796b74]">
                Cobrança para {personName}
                {refLabel ? ` · ${refLabel}` : ""}
              </p>
            )}
            {amountCents > 0 && (
              <p className="mt-1 font-display text-3xl tabular-nums text-[#b80d57]">
                {formatBRL(amountCents)}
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
                className="w-full"
                onClick={() => handleCopy("brcode", brCode)}
              >
                {copiedType === "brcode" ? (
                  <>
                    <Check className="h-4 w-4" />
                    Pix Copia e Cola copiado!
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    Copiar Pix Copia e Cola (com valor)
                  </>
                )}
              </Button>
            )}

            <Button
              type="button"
              size="md"
              variant="secondary"
              className="w-full"
              onClick={() => handleCopy("key", pixKey)}
            >
              {copiedType === "key" ? (
                <>
                  <Check className="h-4 w-4" />
                  Chave Pix copiada!
                </>
              ) : (
                <>
                  <Smartphone className="h-4 w-4" />
                  Copiar apenas a chave Pix ({pixKey})
                </>
              )}
            </Button>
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
        </Card>
      </div>
    </div>
  );
}
