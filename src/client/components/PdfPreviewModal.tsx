import React, { useEffect, useState } from "react";
import { Download, Share2, X } from "lucide-react";
import {
  downloadPdfAsset,
  type GeneratedPdfAsset,
  sharePdfAsset,
} from "@/lib/pdf-generator";
import { Button } from "./ui/Button";
import { useToast } from "./ui/Toast";

interface PdfPreviewModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  asset: GeneratedPdfAsset | null;
  loading?: boolean;
  children: React.ReactNode;
}

export function PdfPreviewModal({
  open,
  onClose,
  title,
  asset,
  loading = false,
  children,
}: PdfPreviewModalProps) {
  const toast = useToast();
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const sizeKb = asset ? Math.max(1, Math.round(asset.sizeBytes / 1024)) : null;

  const handleShare = async () => {
    if (!asset) return;
    setSharing(true);
    try {
      const mode = await sharePdfAsset(asset);
      if (mode === "downloaded") {
        toast.success("PDF baixado!");
      }
    } catch {
      toast.error("Não foi possível compartilhar o PDF.");
    } finally {
      setSharing(false);
    }
  };

  const handleDownload = () => {
    if (!asset) return;
    downloadPdfAsset(asset);
    toast.success("PDF baixado!");
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Barra superior de ações */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 bg-[#241922] px-4 py-3 text-white">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/20 p-1.5 text-white/80 hover:bg-white/10 hover:text-white cursor-pointer"
            aria-label="Fechar prévia do PDF"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold">{title}</p>
            {sizeKb !== null && (
              <p className="text-[11px] text-white/65">Arquivo PDF · {sizeKb} KB</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={loading || !asset}
            onClick={handleDownload}
          >
            <Download className="h-4 w-4" />
            <span className="hidden sm:inline">Baixar PDF</span>
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={loading || !asset || sharing}
            onClick={() => void handleShare()}
          >
            <Share2 className="h-4 w-4" />
            {sharing ? "Abrindo..." : "Compartilhar / WhatsApp"}
          </Button>
        </div>
      </div>

      {/* Folha A4 sempre no tema claro */}
      <div
        className="flex-1 overflow-y-auto bg-[#e9e4e8] p-3 sm:p-6"
        onClick={onClose}
      >
        <div
          className="mx-auto w-full max-w-[794px] rounded-2xl border border-[#f0e5eb] bg-white p-5 text-[#352630] shadow-2xl sm:p-8"
          onClick={(e) => e.stopPropagation()}
        >
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
              <img
                src="/branding/taimoney-symbol.svg"
                alt="Taimoney"
                className="h-12 w-12 animate-pulse"
              />
              <p className="text-xs font-bold text-[#796b74]">Preparando prévia do PDF...</p>
            </div>
          ) : (
            children
          )}
        </div>
      </div>
    </div>
  );
}
