// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Wallet } from "lucide-react";
import { groupBillingItemsByDebtor } from "../src/shared/finance/billing-grouping";
import { CurrencyInput } from "../src/client/components/ui/CurrencyInput";
import { EmptyState } from "../src/client/components/ui/EmptyState";
import { ToastProvider } from "../src/client/components/ui/Toast";
import { createBillingPdfAsset } from "../src/client/lib/pdf-generator";
import { PublicPixPayPage } from "../src/client/pages/PublicPixPayPage";
import { LoginPage } from "../src/client/pages/auth/LoginPage";

describe("Componentes de Interface — Taimoney", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  it("CurrencyInput formata centavos em R$ corretamente ao digitar", () => {
    const onChange = vi.fn();
    render(
      <CurrencyInput
        label="Valor da compra"
        valueCents={123456}
        onChangeCents={onChange}
      />,
    );

    const input = screen.getByLabelText("Valor da compra") as HTMLInputElement;
    expect(input.value).toBe("R$ 1.234,56");

    fireEvent.change(input, { target: { value: "R$ 50,00" } });
    expect(onChange).toHaveBeenCalledWith(5000);
  });

  it("EmptyState renderiza título, descrição e ação", () => {
    render(
      <EmptyState
        icon={Wallet}
        title="Sem despesas"
        description="Adicione sua primeira despesa."
        action={<button type="button">Adicionar</button>}
      />,
    );

    expect(screen.getByText("Sem despesas")).toBeInTheDocument();
    expect(screen.getByText("Adicione sua primeira despesa.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Adicionar" })).toBeInTheDocument();
  });

  it("LoginPage exibe campos de e-mail, senha e aviso de acesso por convite", () => {
    render(
      <MemoryRouter>
        <ToastProvider>
          <LoginPage />
        </ToastProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText("Entrar na conta")).toBeInTheDocument();
    expect(screen.getByLabelText("E-mail")).toBeInTheDocument();
    expect(screen.getByLabelText("Senha")).toBeInTheDocument();
    expect(screen.getByText("Esqueci minha senha")).toBeInTheDocument();
    expect(screen.getByText("O acesso ao Taimoney é exclusivo por convite.")).toBeInTheDocument();
  });

  it("groupBillingItemsByDebtor agrupa corretamente sem inflar contagem com item pontual sem devedor", () => {
    const res = groupBillingItemsByDebtor(
      [
        { modality: "card", description: "Mercado", amountCents: 10000, debtorName: "Vó Jak" },
        { modality: "pix_loan", description: "Globoplay", amountCents: 1690, debtorName: "Avô Luiz" },
        { modality: "one_off", description: "Taxa extra", amountCents: 500 },
      ],
      "Cobrança múltipla",
    );

    expect(res.namedDebtorCount).toBe(2);
    expect(res.isMultiDebtor).toBe(true);
    expect(res.groups.map((g) => g.name)).toEqual(["Vó Jak", "Avô Luiz", "Outros lançamentos"]);
  });

  it("createBillingPdfAsset gera PDF com blocos Pix, link de 1 clique e sem 'Responsável pagante'", async () => {
    const OriginalImage = globalThis.Image;
    class MockImage {
      crossOrigin = "";
      onerror: (() => void) | null = null;
      onload: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onerror?.());
      }
    }
    globalThis.Image = MockImage as unknown as typeof Image;
    try {
      const asset = await createBillingPdfAsset(
        {
          id: "11111111-1111-4111-8111-111111111111",
          personName: "Cobrança múltipla",
          referenceMonth: "2026-12",
          items: [
            { modality: "card", description: "Valegás", amountCents: 7297, debtorName: "Vó Jak" },
            { modality: "card", description: "Globoplay", amountCents: 1690, debtorName: "Avô Luiz" },
          ],
          totalAmountCents: 8987,
          pixKey: "tailane@pix.com",
          pixReceiverName: "Tailane",
          pixBankName: "Inter",
          status: "PENDING",
          confirmedAt: null,
          confirmedIncomeId: null,
          notes: null,
          createdAt: "2026-12-09T12:00:00.000Z",
        },
        "https://taimoney.s4muk4z.workers.dev/pagar?id=11111111-1111-4111-8111-111111111111",
      );

      expect(asset.sizeBytes).toBeGreaterThan(500);
      const rawPdf = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(asset.blob, "latin1");
      });
      expect(rawPdf).toContain("/URI (https://taimoney.s4muk4z.workers.dev/pagar?id=11111111-1111-4111-8111-111111111111)");
      expect(rawPdf).toContain("tailane@pix.com");
      expect(rawPdf).toContain("CHAVE PIX");
      expect(rawPdf).toContain("PIX COPIA E COLA");
      expect(rawPdf).toContain("Cobrança múltipla");
      expect(rawPdf).toContain("/Subtype /Image");
      expect(rawPdf).not.toContain("Responsável pagante");
    } finally {
      globalThis.Image = OriginalImage;
    }
  });

  it("PublicPixPayPage carrega fatura completa por ?id= com botões de cópia e banner de paga", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          item: {
            id: "11111111-1111-4111-8111-111111111111",
            personName: "Cobrança múltipla",
            referenceMonth: "2026-12",
            items: [
              { modality: "card", description: "Valegás", amountCents: 7297, debtorName: "Vó Jak" },
              { modality: "card", description: "Globoplay", amountCents: 1690, debtorName: "Avô Luiz" },
            ],
            totalAmountCents: 8987,
            pixKey: "tailane@pix.com",
            pixReceiverName: "Tailane",
            pixBankName: "Inter",
            status: "CONFIRMED",
            notes: "Combinado até dia 10",
            createdAt: "2026-12-09T12:00:00.000Z",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    try {
      render(
        <MemoryRouter initialEntries={["/pagar?id=11111111-1111-4111-8111-111111111111"]}>
          <PublicPixPayPage />
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(
          screen.getByText("Esta cobrança já foi confirmada como paga."),
        ).toBeInTheDocument();
      });
      expect(screen.getByRole("heading", { name: "Fatura de Cobrança" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Vó Jak" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Avô Luiz" })).toBeInTheDocument();
      expect(screen.getByText("Valegás")).toBeInTheDocument();
      expect(screen.getByText("Globoplay")).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /Copiar Pix Copia e Cola/i }),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Copiar chave Pix/i })).toBeInTheDocument();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("PublicPixPayPage exibe estado de erro quando cobrança ?id= retorna 404", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "Cobrança não encontrada." }), { status: 404 }),
    );
    try {
      render(
        <MemoryRouter initialEntries={["/pagar?id=00000000-0000-4000-8000-000000000000"]}>
          <PublicPixPayPage />
        </MemoryRouter>,
      );
      await waitFor(() => {
        expect(screen.getByRole("heading", { name: "Link indisponível" })).toBeInTheDocument();
      });
      expect(screen.getByText("Cobrança não encontrada ou removida.")).toBeInTheDocument();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("PublicPixPayPage mantém fallback legado por ?chave= e feedback acessível ao copiar", async () => {
    const originalExecCommand = document.execCommand;
    const execCommandMock = vi.fn().mockReturnValue(true);
    Object.defineProperty(document, "execCommand", {
      value: execCommandMock,
      configurable: true,
    });

    try {
      render(
        <MemoryRouter initialEntries={["/pagar?chave=pix@teste.com&titular=Maria&valor=5000&para=Joao"]}>
          <PublicPixPayPage />
        </MemoryRouter>,
      );

      expect(screen.getByText(/Cobrança para Joao/i)).toBeInTheDocument();
      expect(screen.getByText("R$ 50,00")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: /Copiar chave Pix/i }));
      await waitFor(() => {
        expect(
          screen.getByText("Chave Pix copiada para a área de transferência."),
        ).toBeInTheDocument();
      });
    } finally {
      Object.defineProperty(document, "execCommand", {
        value: originalExecCommand,
        configurable: true,
      });
    }
  });
});
