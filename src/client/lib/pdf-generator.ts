import { jsPDF } from "jspdf";
import QRCode from "qrcode";
import {
  MODALITY_LABELS,
  MULTI_BILLING_LABEL,
  groupBillingItemsByDebtor,
} from "@shared/finance/billing-grouping";
import { formatBRL } from "@shared/finance/currency";
import { formatDateBR, formatMonthBR } from "@shared/finance/dates";
import { buildPixBrCode } from "@shared/finance/pix-brcode";
import type { BillingRecord, ReportsResponse } from "@/hooks/useAppQueries";

const PAGE_WIDTH = 210; // A4 mm
const PAGE_HEIGHT = 297; // A4 mm
const MARGIN_X = 14;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;
const MARGIN_TOP = 14;
const MARGIN_BOTTOM = 18;

const COLORS = {
  primary: [255, 80, 151] as const,
  primaryStrong: [184, 13, 87] as const,
  pinkSoft: [255, 240, 246] as const,
  limeSoft: [246, 250, 217] as const,
  limeBorder: [207, 227, 91] as const,
  limeText: [78, 97, 13] as const,
  text: [53, 38, 48] as const,
  muted: [121, 107, 116] as const,
  border: [240, 229, 235] as const,
  white: [255, 255, 255] as const,
};

let cachedLogo: { dataUrl: string; ratio: number } | null = null;

async function loadTaimoneyLogo(): Promise<{ dataUrl: string; ratio: number } | null> {
  if (cachedLogo) return cachedLogo;
  if (typeof window === "undefined" || typeof document === "undefined") return null;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const naturalW = img.naturalWidth || 320;
        const naturalH = img.naturalHeight || 110;
        const ratio = naturalW / naturalH;
        const targetW = 360;
        const targetH = Math.round(targetW / ratio);
        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        cachedLogo = {
          dataUrl: canvas.toDataURL("image/jpeg", 0.9),
          ratio,
        };
        resolve(cachedLogo);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = "/branding/taimoney-logo-light.svg";
  });
}

function slugifyFilename(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    .slice(0, 48);
}

function addFootersToAllPages(doc: jsPDF, rightText: string) {
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    const footerY = PAGE_HEIGHT - 9;
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.3);
    doc.line(MARGIN_X, footerY - 4, PAGE_WIDTH - MARGIN_X, footerY - 4);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.text);
    doc.text("Taimoney®", MARGIN_X, footerY);

    doc.setFont("helvetica", "normal");
    doc.setTextColor(...COLORS.muted);
    doc.text(" — Controle Financeiro Pessoal", MARGIN_X + 16, footerY);

    const pageInfo = totalPages > 1 ? ` · Página ${p}/${totalPages}` : "";
    doc.text(`${rightText}${pageInfo}`, PAGE_WIDTH - MARGIN_X, footerY, { align: "right" });
  }
}

export interface GeneratedPdfAsset {
  blob: Blob;
  filename: string;
  shareTitle: string;
  sizeBytes: number;
}

export function downloadPdfAsset(asset: GeneratedPdfAsset): void {
  const url = URL.createObjectURL(asset.blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = asset.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function sharePdfAsset(asset: GeneratedPdfAsset): Promise<"shared" | "downloaded"> {
  const file = new File([asset.blob], asset.filename, { type: "application/pdf" });

  // No iPhone (inclusive PWA na Tela de Início) e Android (HTTPS), abre o compartilhamento nativo
  if (
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        title: asset.shareTitle,
        files: [file],
      });
      return "shared";
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return "shared";
      }
    }
  }

  downloadPdfAsset(asset);
  return "downloaded";
}

function finalizePdfAsset(doc: jsPDF, filename: string, shareTitle: string): GeneratedPdfAsset {
  const blob = doc.output("blob");
  return {
    blob,
    filename,
    shareTitle,
    sizeBytes: blob.size,
  };
}

export async function createBillingPdfAsset(
  billing: BillingRecord,
  payUrl?: string,
): Promise<GeneratedPdfAsset> {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const logo = await loadTaimoneyLogo();

  const brCode = buildPixBrCode({
    pixKey: billing.pixKey,
    receiverName: billing.pixReceiverName,
    amountCents: billing.totalAmountCents,
    txid: "TAIMONEY",
  });

  let qrDataUrl = "";
  if (brCode) {
    try {
      qrDataUrl = await QRCode.toDataURL(brCode, {
        width: 240,
        margin: 1,
        color: { dark: "#352630", light: "#FFFFFF" },
      });
    } catch {
      qrDataUrl = "";
    }
  }

  let y = MARGIN_TOP;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > PAGE_HEIGHT - MARGIN_BOTTOM) {
      doc.addPage();
      y = MARGIN_TOP;
    }
  };

  // Cabeçalho com Logo Taimoney
  let titleX = MARGIN_X;
  if (logo) {
    const logoH = 13;
    const logoW = Math.min(38, logoH * logo.ratio);
    doc.addImage(logo.dataUrl, "JPEG", MARGIN_X, y, logoW, logoH);
    titleX = MARGIN_X + logoW + 4;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(...COLORS.text);
  doc.text("Fatura de Cobrança", titleX, y + 6);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...COLORS.muted);
  doc.text(`Referência: ${formatMonthBR(billing.referenceMonth)}`, titleX, y + 11);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...COLORS.text);
  doc.text("Taimoney®", PAGE_WIDTH - MARGIN_X, y + 5, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.muted);
  doc.text(
    `Emitido em ${formatDateBR(billing.createdAt.slice(0, 10))}`,
    PAGE_WIDTH - MARGIN_X,
    y + 10,
    { align: "right" },
  );

  y += 17;
  doc.setDrawColor(...COLORS.primary);
  doc.setLineWidth(0.7);
  doc.line(MARGIN_X, y, PAGE_WIDTH - MARGIN_X, y);
  y += 6;

  // Agrupa lançamentos por pessoa devedora (mantendo a ordem)
  const {
    groups: debtorGroups,
    namedDebtorCount,
    isMultiDebtor,
  } = groupBillingItemsByDebtor(billing.items, billing.personName);

  // Cabeçalho da tabela de itens de uma pessoa
  const drawTableHeader = () => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.muted);
    doc.text("Tipo", MARGIN_X + 1, y + 3.5);
    doc.text("Descrição", MARGIN_X + 36, y + 3.5);
    doc.text("Valor", PAGE_WIDTH - MARGIN_X - 1, y + 3.5, { align: "right" });
    y += 5.5;
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.35);
    doc.line(MARGIN_X, y, PAGE_WIDTH - MARGIN_X, y);
    y += 2;
  };

  for (const group of debtorGroups) {
    // Box Rosa da pessoa: Nome no topo + Subtotal (ou Total se for única)
    const personLines = doc.splitTextToSize(group.name, 110);
    const headerBoxH = Math.max(18, 9 + personLines.length * 5.2);
    ensureSpace(headerBoxH + 18);

    doc.setFillColor(...COLORS.pinkSoft);
    doc.roundedRect(MARGIN_X, y, CONTENT_WIDTH, headerBoxH, 4, 4, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.8);
    doc.setTextColor(...COLORS.muted);
    doc.text(
      group.isNamedDebtor
        ? isMultiDebtor
          ? "COBRANÇA DE"
          : "COBRANÇA PARA"
        : "ITENS ADICIONAIS",
      MARGIN_X + 5,
      y + 6,
    );
    doc.text(
      isMultiDebtor ? "SUBTOTAL" : "VALOR TOTAL A PAGAR",
      PAGE_WIDTH - MARGIN_X - 5,
      y + 6,
      { align: "right" },
    );

    doc.setFont("helvetica", "bold");
    doc.setFontSize(12.5);
    doc.setTextColor(...COLORS.text);
    doc.text(personLines, MARGIN_X + 5, y + 12.2);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(isMultiDebtor ? 14 : 16);
    doc.setTextColor(...COLORS.primaryStrong);
    doc.text(formatBRL(group.totalCents), PAGE_WIDTH - MARGIN_X - 5, y + 12.8, {
      align: "right",
    });

    y += headerBoxH + 5;

    drawTableHeader();

    for (const item of group.items) {
      const descLines = doc.splitTextToSize(item.description, 108);
      const detailLines = item.detail ? doc.splitTextToSize(item.detail, 108) : [];
      const rowH = Math.max(8, descLines.length * 4.2 + detailLines.length * 3.6 + 3.5);

      if (y + rowH > PAGE_HEIGHT - MARGIN_BOTTOM) {
        doc.addPage();
        y = MARGIN_TOP;
        drawTableHeader();
      }

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.2);
      doc.setTextColor(...COLORS.primaryStrong);
      doc.text(MODALITY_LABELS[item.modality], MARGIN_X + 1, y + 3.8);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(...COLORS.text);
      doc.text(descLines, MARGIN_X + 36, y + 3.8);

      if (detailLines.length > 0) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.5);
        doc.setTextColor(...COLORS.muted);
        doc.text(detailLines, MARGIN_X + 36, y + 3.8 + descLines.length * 4.2);
      }

      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(...COLORS.text);
      doc.text(formatBRL(item.amountCents), PAGE_WIDTH - MARGIN_X - 1, y + 3.8, { align: "right" });

      y += rowH;
      doc.setDrawColor(...COLORS.border);
      doc.setLineWidth(0.2);
      doc.line(MARGIN_X, y - 1, PAGE_WIDTH - MARGIN_X, y - 1);
    }

    y += 6;
  }

  // Quando há mais de uma pessoa, exibe o bloco de COBRANÇA TOTAL somando todo mundo
  if (isMultiDebtor) {
    const totalBoxH = 20;
    ensureSpace(totalBoxH + 6);

    doc.setFillColor(...COLORS.pinkSoft);
    doc.setDrawColor(...COLORS.primary);
    doc.setLineWidth(0.5);
    doc.roundedRect(MARGIN_X, y, CONTENT_WIDTH, totalBoxH, 4, 4, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.muted);
    const totalPeopleCount = namedDebtorCount || debtorGroups.length;
    doc.text(
      `COBRANÇA TOTAL (${totalPeopleCount} ${totalPeopleCount === 1 ? "PESSOA" : "PESSOAS"})`,
      MARGIN_X + 5,
      y + 6.5,
    );
    doc.text("VALOR TOTAL A PAGAR", PAGE_WIDTH - MARGIN_X - 5, y + 6.5, { align: "right" });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(...COLORS.text);
    doc.text(MULTI_BILLING_LABEL, MARGIN_X + 5, y + 13.8);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(16.5);
    doc.setTextColor(...COLORS.primaryStrong);
    doc.text(formatBRL(billing.totalAmountCents), PAGE_WIDTH - MARGIN_X - 5, y + 14.2, {
      align: "right",
    });

    y += totalBoxH + 6;
  }

  // Bloco Pix (com QR Code + Chave Pix isolada + Copia e Cola + botão de link)
  const leftWidth = qrDataUrl ? CONTENT_WIDTH - 48 : CONTENT_WIDTH - 10;
  doc.setFont("courier", "bold");
  doc.setFontSize(8.5);
  const pixKeyLines = doc.splitTextToSize(billing.pixKey, leftWidth - 4);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  const titularLine = `Titular: ${billing.pixReceiverName}${
    billing.pixBankName ? ` · Banco: ${billing.pixBankName}` : ""
  }`;
  const titularLines = doc.splitTextToSize(titularLine, leftWidth);
  doc.setFont("courier", "normal");
  doc.setFontSize(6.5);
  const brCodeLines = brCode ? doc.splitTextToSize(brCode, leftWidth - 4) : [];
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  const notesLines = billing.notes ? doc.splitTextToSize(`Observação: ${billing.notes}`, leftWidth) : [];

  const keyBoxH = pixKeyLines.length * 3.8 + 3;
  const codeBoxH = brCodeLines.length > 0 ? brCodeLines.length * 3.2 + 3 : 0;
  const pixBoxH = Math.max(
    qrDataUrl ? 56 : 40,
    17 +
      titularLines.length * 4.2 +
      (notesLines.length > 0 ? notesLines.length * 4 + 1 : 0) +
      (4 + keyBoxH + 3) +
      (brCodeLines.length > 0 ? 4 + codeBoxH + 3 : 0) +
      (payUrl ? 10 : 0),
  );

  ensureSpace(pixBoxH + 6);

  doc.setFillColor(...COLORS.limeSoft);
  doc.setDrawColor(...COLORS.limeBorder);
  doc.setLineWidth(0.45);
  doc.roundedRect(MARGIN_X, y, CONTENT_WIDTH, pixBoxH, 4, 4, "FD");

  let py = y + 6.5;
  const px = MARGIN_X + 5;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.limeText);
  doc.text("DADOS PARA PAGAMENTO VIA PIX", px, py);
  py += 5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.text);
  doc.text(titularLines, px, py);
  py += titularLines.length * 4.2 + 1;

  if (notesLines.length > 0) {
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.muted);
    doc.text(notesLines, px, py);
    py += notesLines.length * 4 + 1;
  }

  // Chave Pix em bloco limpo e isolado
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.setTextColor(...COLORS.limeText);
  doc.text("CHAVE PIX (PARA DIGITAR OU COPIAR):", px, py);
  py += 2;

  doc.setFillColor(...COLORS.white);
  doc.setDrawColor(...COLORS.limeBorder);
  doc.setLineWidth(0.25);
  doc.roundedRect(px, py, leftWidth, keyBoxH, 2, 2, "FD");

  doc.setFont("courier", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.text);
  doc.text(pixKeyLines, px + 2, py + 4);
  py += keyBoxH + 3.5;

  // Pix Copia e Cola em bloco limpo e isolado
  if (brCodeLines.length > 0) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(...COLORS.limeText);
    doc.text("PIX COPIA E COLA (VALOR JÁ PREENCHIDO):", px, py);
    py += 2;

    doc.setFillColor(...COLORS.white);
    doc.setDrawColor(...COLORS.limeBorder);
    doc.setLineWidth(0.25);
    doc.roundedRect(px, py, leftWidth, codeBoxH, 2, 2, "FD");

    doc.setFont("courier", "normal");
    doc.setFontSize(6.5);
    doc.setTextColor(...COLORS.text);
    doc.text(brCodeLines, px + 2, py + 3.4);
    py += codeBoxH + 3.5;
  }

  // Botão opcional para abrir o link de pagamento com 1 clique
  if (payUrl) {
    const btnText = "Abrir link para copiar Pix com 1 clique";
    const btnW = Math.min(leftWidth, 76);
    const btnH = 7;
    doc.setFillColor(...COLORS.primaryStrong);
    doc.roundedRect(px, py, btnW, btnH, 2.5, 2.5, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.8);
    doc.setTextColor(...COLORS.white);
    doc.text(btnText, px + 3, py + 4.7);
    doc.link(px, py, btnW, btnH, { url: payUrl });
  }

  // QR Code à direita
  if (qrDataUrl) {
    const qrBoxW = 38;
    const qrBoxH = 44;
    const qrBoxX = PAGE_WIDTH - MARGIN_X - qrBoxW - 4;
    const qrBoxY = y + 4;
    doc.setFillColor(...COLORS.white);
    doc.setDrawColor(...COLORS.limeBorder);
    doc.setLineWidth(0.3);
    doc.roundedRect(qrBoxX, qrBoxY, qrBoxW, qrBoxH, 3, 3, "FD");
    doc.addImage(qrDataUrl, "PNG", qrBoxX + 3, qrBoxY + 2.5, 32, 32);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.setTextColor(...COLORS.limeText);
    doc.text("Escaneie no app do banco", qrBoxX + qrBoxW / 2, qrBoxY + 38.2, { align: "center" });
    doc.text("(valor já preenchido)", qrBoxX + qrBoxW / 2, qrBoxY + 41.4, { align: "center" });
  }

  addFootersToAllPages(doc, `Total: ${formatBRL(billing.totalAmountCents)}`);

  const safePerson = slugifyFilename(billing.personName) || "cobranca";
  const filename = `taimoney-cobranca-${safePerson}-${billing.referenceMonth}.pdf`;
  return finalizePdfAsset(doc, filename, `Cobrança Taimoney - ${billing.personName}`);
}

export async function createReportPdfAsset(
  report: ReportsResponse,
  monthLabel: string,
): Promise<GeneratedPdfAsset> {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const logo = await loadTaimoneyLogo();

  let y = MARGIN_TOP;
  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > PAGE_HEIGHT - MARGIN_BOTTOM) {
      doc.addPage();
      y = MARGIN_TOP;
    }
  };

  // Cabeçalho com Logo Taimoney
  let titleX = MARGIN_X;
  if (logo) {
    const logoH = 13;
    const logoW = Math.min(38, logoH * logo.ratio);
    doc.addImage(logo.dataUrl, "JPEG", MARGIN_X, y, logoW, logoH);
    titleX = MARGIN_X + logoW + 4;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(...COLORS.text);
  doc.text("Relatório Financeiro", titleX, y + 6);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...COLORS.muted);
  doc.text(`Referência: ${monthLabel}`, titleX, y + 11);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...COLORS.text);
  doc.text("Taimoney®", PAGE_WIDTH - MARGIN_X, y + 6, { align: "right" });

  y += 17;
  doc.setDrawColor(...COLORS.primary);
  doc.setLineWidth(0.7);
  doc.line(MARGIN_X, y, PAGE_WIDTH - MARGIN_X, y);
  y += 7;

  // Resumo principal (4 KPIs)
  const kpis = [
    { label: "Receitas", value: formatBRL(report.summary.incomeCents) },
    {
      label: "Débito ou Pix",
      value: formatBRL(report.summary.debitCents + report.summary.pixExpenseCents),
    },
    { label: "Cartão no mês", value: formatBRL(report.summary.creditCardDueCents) },
    { label: "Saldo projetado", value: formatBRL(report.summary.projectedBalanceCents) },
  ];
  const kpiGap = 3;
  const kpiW = (CONTENT_WIDTH - kpiGap * 3) / 4;
  kpis.forEach((kpi, i) => {
    const x = MARGIN_X + i * (kpiW + kpiGap);
    const bg = i === 0 ? COLORS.limeSoft : COLORS.pinkSoft;
    doc.setFillColor(bg[0], bg[1], bg[2]);
    doc.roundedRect(x, y, kpiW, 18, 3, 3, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.muted);
    doc.text(kpi.label, x + 3, y + 6);
    doc.setFontSize(11);
    doc.setTextColor(...COLORS.text);
    doc.text(kpi.value, x + 3, y + 13.5);
  });
  y += 24;

  // 1. Dívidas no cartão por responsável
  const creditDebts = report.creditDebtsByPerson || [];
  if (creditDebts.length > 0) {
    ensureSpace(16);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(...COLORS.primaryStrong);
    doc.text("Dívidas no cartão por responsável", MARGIN_X, y);
    y += 5;

    for (const group of creditDebts) {
      ensureSpace(12);
      doc.setFillColor(...COLORS.pinkSoft);
      doc.roundedRect(MARGIN_X, y, CONTENT_WIDTH, 7.5, 2, 2, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(...COLORS.text);
      doc.text(group.name, MARGIN_X + 3, y + 5.2);
      doc.setTextColor(...COLORS.primaryStrong);
      doc.text(formatBRL(group.totalCents), PAGE_WIDTH - MARGIN_X - 3, y + 5.2, { align: "right" });
      y += 9.5;

      for (const item of group.items) {
        const label = `${item.description}${
          item.totalInstallments > 1 ? ` (${item.installmentNumber}/${item.totalInstallments})` : ""
        }`;
        const lines = doc.splitTextToSize(`${label} — ${item.cardName}`, 140);
        const h = Math.max(5.5, lines.length * 4 + 1.5);
        ensureSpace(h);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8.5);
        doc.setTextColor(...COLORS.text);
        doc.text(lines, MARGIN_X + 4, y + 3.5);
        doc.setFont("helvetica", "bold");
        doc.text(formatBRL(item.amountCents), PAGE_WIDTH - MARGIN_X - 3, y + 3.5, {
          align: "right",
        });
        y += h;
      }
      y += 3;
    }
    y += 3;
  }

  // 2. Empréstimos de Pix por pessoa
  const pixLoans = report.pixLoansByPerson || [];
  if (pixLoans.length > 0) {
    ensureSpace(16);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(...COLORS.limeText);
    doc.text("Empréstimos de Pix por pessoa", MARGIN_X, y);
    y += 5;

    for (const group of pixLoans) {
      ensureSpace(12);
      doc.setFillColor(...COLORS.limeSoft);
      doc.roundedRect(MARGIN_X, y, CONTENT_WIDTH, 7.5, 2, 2, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(...COLORS.text);
      doc.text(group.personName, MARGIN_X + 3, y + 5.2);
      doc.setTextColor(...COLORS.limeText);
      doc.text(
        `Pendente: ${formatBRL(group.totalPendingCents)}`,
        PAGE_WIDTH - MARGIN_X - 3,
        y + 5.2,
        { align: "right" },
      );
      y += 9.5;

      for (const item of group.items) {
        const lines = doc.splitTextToSize(
          `${item.description} (${formatDateBR(item.transferDate)})`,
          135,
        );
        const h = Math.max(5.5, lines.length * 4 + 1.5);
        ensureSpace(h);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8.5);
        doc.setTextColor(...COLORS.text);
        doc.text(lines, MARGIN_X + 4, y + 3.5);
        doc.setFont("helvetica", "bold");
        doc.text(formatBRL(item.pendingCents), PAGE_WIDTH - MARGIN_X - 3, y + 3.5, {
          align: "right",
        });
        y += h;
      }
      y += 3;
    }
    y += 3;
  }

  // 3. Gastos por categoria
  if (report.byCategory.length > 0) {
    ensureSpace(16);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(...COLORS.text);
    doc.text("Gastos por categoria", MARGIN_X, y);
    y += 5.5;

    for (const cat of report.byCategory) {
      ensureSpace(6);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(...COLORS.text);
      doc.text(cat.name, MARGIN_X + 3, y + 3.5);
      doc.setFont("helvetica", "bold");
      doc.text(formatBRL(cat.totalCents), PAGE_WIDTH - MARGIN_X - 3, y + 3.5, { align: "right" });
      y += 5.5;
      doc.setDrawColor(...COLORS.border);
      doc.setLineWidth(0.2);
      doc.line(MARGIN_X, y - 0.5, PAGE_WIDTH - MARGIN_X, y - 0.5);
    }
  }

  addFootersToAllPages(doc, `Referência: ${monthLabel}`);

  const filename = `taimoney-relatorio-${report.month}.pdf`;
  return finalizePdfAsset(doc, filename, `Relatório Taimoney - ${monthLabel}`);
}
